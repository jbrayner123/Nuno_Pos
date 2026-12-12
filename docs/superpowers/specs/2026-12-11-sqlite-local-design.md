# Diseño: base de datos local SQLite para NUNO Pet Shop (Fase 1)

Fecha: 2026-12-11 · Estado: borrador para aprobación

## 1. Intención y por qué

El proyecto de Supabase se pausó y su dirección ya no existe, así que la app de escritorio quedó sin sincronización y con datos guardados solo en `localStorage`, que tiene un límite de unos 5–10 MB, puede borrarse y ya está guardando fotos en base64. La revisión del 11-12-2026 también encontró errores de sincronización: ventas que pierden su turno y sus pagos, anulaciones y devoluciones que no se guardan, y cargos de fiado que pueden duplicarse.

Se quiere que los datos de la tienda vivan en **una base de datos real en el PC de la tienda**, sin depender de internet ni de un servicio externo. Más adelante (Fase 2) se agregará una copia en la nube para el celular y como respaldo ante cortes de luz.

## 2. Objetivos

1. Todos los datos de la app de escritorio se guardan en un archivo SQLite (`nuno.db`) en el PC donde está instalada.
2. Cada acción de negocio (venta, anulación, devolución, abono, apertura y cierre de turno, ajuste de stock…) se guarda **completa o no se guarda**: una sola transacción.
3. Las imágenes de productos y avatares se guardan como archivos en una carpeta `imagenes/`; la base de datos solo guarda el nombre del archivo.
4. La primera vez que se abre la nueva versión en un PC que ya tiene datos (el de la tienda), estos se pasan automáticamente de `localStorage` a SQLite, sin perder nada.
5. En Administración hay botones para **exportar** e **importar** la base de datos completa (un `.zip` con `nuno.db` + `imagenes/`).
6. Se elimina Supabase de la app de escritorio (cliente, sincronización, tiempo real, sondeo cada 6 s, tarjeta de nube).
7. El esquema queda preparado para la Fase 2: cada fila tiene `actualizado_en` y `sincronizado`.

## 3. No objetivos (Fase 1)

- App móvil (`src/mobile/`): no se toca. Seguirá apuntando a Supabase y sin funcionar hasta la Fase 2.
- Sincronización con la nube, acceso desde otro equipo o por la red local.
- Cambios de diseño visual o de flujos de las pantallas, más allá de quitar lo de la nube.
- Seguridad de contraseñas: hoy están en texto plano y siguen así. Se anota como pendiente.
- Corregir la numeración de ventas (`ventas.length + 41`): se conserva el comportamiento actual.

## 4. Anti-objetivos (sería un fracaso aunque "funcione")

- Que se pierda cualquier dato que la tienda tenga hoy en la app.
- Que el PC de la tienda necesite instalar algo aparte de la app.
- Que vender en Caja se sienta más lento.

## 5. Restricciones

- **PC de la tienda:** Windows 10 Pro, i5 de 4.ª generación, 8 GB de RAM, SSD.
- **Desarrollo y pruebas:** en el PC del usuario (Windows 11), con `npm run electron:dev`. Se lleva a la tienda con el instalador (`npm run dist:win`).
- **Electron 44.7.2, que trae Node 24.21 y SQLite 3.53.** Se verificó que `require('node:sqlite')` (`DatabaseSync`) funciona dentro de Electron sin instalar nada nativo.
- La app se carga con `loadFile` (origen `file://`), así que el `localStorage` actual de la tienda es legible desde la nueva versión. En desarrollo (`localhost:3000`) el origen es distinto y no hay datos antiguos.
- El proyecto no está en git.

## 6. Enfoques considerados

| Enfoque | Qué es | A favor | En contra |
|---|---|---|---|
| **A. SQLite en el proceso principal de Electron + IPC** ✅ elegido | `electron/` abre `nuno.db`; las pantallas piden y envían datos por el canal interno, como ya hace `preload.cjs` con los botones de la ventana | El más simple; no abre puertos; la Fase 2 vivirá en el mismo lugar | Para probar hay que usar la ventana de Electron, no un navegador |
| B. Servidor local Express | La app levanta un mini servidor HTTP en `127.0.0.1` | Funciona en un navegador normal; se podría abrir al wifi | Más piezas y un puerto que cuidar; la ventaja de red no se usará porque el celular irá por la nube |
| C. SQLite dentro del navegador (WASM) | La base vive en la memoria del renderizador | Sin cambios en Electron | No queda un archivo real fácil de respaldar; descartado |

El usuario eligió **A** (2026-12-11). También se consideró MongoDB, pero se descartó porque sus versiones 7.0 y posteriores no soportan oficialmente Windows 10 y exigen instalar un servicio aparte.

## 7. Diseño

### 7.1 Ubicación de los datos
- Carpeta: `app.getPath('userData')/datos/`, que en Windows es `C:\Users\<usuario>\AppData\Roaming\NUNO Pet Shop\datos\`.
  - `nuno.db`: la base de datos, en modo `journal_mode=WAL` y con `foreign_keys=ON`.
  - `imagenes/productos/`, `imagenes/avatares/`: archivos `.jpg` o `.png`.
- Avatares por defecto (Milena y Katherin): siguen empaquetados en la app (`src/assets`). Solo los avatares subidos por el usuario van a `imagenes/avatares/`.

### 7.2 Esquema (tablas)
Los IDs son los mismos `TEXT` que usa hoy la app (`v-…`, `fia-…`, `turno-103`…). Todas las tablas tienen además `actualizado_en TEXT` (ISO) y `sincronizado INTEGER DEFAULT 0`.

- `empleados` (campos de `Empleado`)
- `categorias`
- `unidades_medida` (`nombre` PK). Hoy no se guarda y se pierde al reiniciar; queda corregido.
- `productos` (todos los campos de `Producto`; `imagen` = nombre de archivo o URL externa)
- `clientes`, `mascotas` (FK `cliente_id`)
- `citas`
- `turnos_caja`
- `ventas` (encabezado: `numero`, `fecha_hora`, `empleado_id`, `cliente_id`, `turno_id`, `total`, `subtotal`, `descuento`, `domicilio`, `estado`, `anulada_por`, `motivo_anulacion`, `anulada_en`)
- `venta_items` (FK `venta_id`), `venta_pagos` (FK `venta_id`)
- `devoluciones`, `devolucion_items`. Hoy las devoluciones no quedan registradas; se empiezan a guardar.
- `movimientos_fiado`
- `movimientos_inventario` (tipo ya definido en `types`; se registra en cada ajuste, venta, anulación y devolución)
- `auditoria`
- `configuracion` (clave/valor JSON: `nombre_negocio`, `pin_fiados`, `correos_alerta`…)
- `turno_actual`: se deriva del turno con `estado='abierto'`; no hay tabla aparte.

Las versiones del esquema se controlan con `PRAGMA user_version`: un arreglo de migraciones numeradas en `electron/db/migraciones.cjs`.

### 7.3 Proceso principal (`electron/`)
Archivos nuevos, en CommonJS como los actuales:
- `electron/db/conexion.cjs`: abre la base, aplica migraciones y expone `cargarTodo()` y `ejecutar(operaciones)`.
- `electron/db/imagenes.cjs`: guarda un dataURL como archivo y devuelve su nombre; borra archivos huérfanos solo bajo demanda.
- `electron/db/respaldo.cjs`: exportar `.zip` (copia consistente con `VACUUM INTO` + carpeta `imagenes/`) e importar `.zip` (valida, guarda una copia de seguridad del actual y reemplaza).
- Protocolo `nuno-img://` registrado en `main.cjs` para mostrar las imágenes de la carpeta en `<img src>`.

**`ejecutar(operaciones)`**: recibe una lista `[{tipo:'upsert'|'borrar', tabla, fila|id}]` y la aplica dentro de **una transacción** (`BEGIN`/`COMMIT`; ante cualquier error, `ROLLBACK`). Las tablas y columnas permitidas están en una lista blanca; no se acepta SQL desde la pantalla.

### 7.4 Puente (`preload.cjs`)
Se agrega `window.electronAPI.db`:
- `cargarTodo(): Promise<Datos>`, al arrancar.
- `ejecutar(operaciones): {ok, error?}`, **síncrono** (`ipcRenderer.sendSync`). Así las funciones de `AppContext`, que hoy devuelven `{success}` de forma síncrona y las usan Caja, Fiados, etc., no cambian de forma, y una acción solo se da por buena cuando ya quedó escrita en disco. Una transacción local tarda milisegundos, así que el bloqueo no se nota.
- `guardarImagen(dataUrl, carpeta): string`, `exportarRespaldo()`, `importarRespaldo()`, `importarLegado(datos)`.

### 7.5 Cambios en la app (renderizador)
- `AppContext.tsx`:
  - Al iniciar llama a `cargarTodo()` y, mientras carga, muestra una pantalla de "Cargando datos…".
  - Se eliminan todos los `useEffect` que guardan en `localStorage`, el reinicio `nuno_zero_clean_install_v2` (que hace `localStorage.clear()`), y todo Supabase: `pullAndMergeCloud`, `syncLocalToCloudNow`, tiempo real, sondeo, `isOnline`/`cloudSyncStatus`.
  - Cada acción arma su lista de operaciones, llama a `ejecutar`, y **solo si sale bien** actualiza el estado en memoria. Si falla, devuelve `{success:false, error}` y no cambia nada.
  - `registrarVenta`: el encabezado, los ítems, los pagos, el descuento de stock, los movimientos de inventario, el cargo de fiado (con un único ID) y la auditoría van en una sola transacción.
  - `anularVenta` y `registrarDevolucion`: igual, incluyendo el reverso de stock y de fiado.
- Las fotos nuevas (`NuevoProductoModal`, `AvatarModal`/`AvatarCropper`) pasan por `guardarImagen` y se guardan como `nuno-img://productos/<archivo>`.
- `Header.tsx`: se quita el indicador y los botones de nube.
- `AdminView.tsx`: se elimina `CloudSyncCard`. "Exportar copia" e "Importar copia" pasan a usar el `.zip`. Se mantiene la posibilidad de importar los respaldos `.json` antiguos.
- Se borran `services/supabaseClient.ts`, `services/supabaseSchema.ts`, `components/admin/CloudSyncCard.tsx`, y la dependencia `@supabase/supabase-js` del `package.json` de escritorio.
- Si la app se abre fuera de Electron (navegador en `localhost:3000`), muestra un aviso: "Esta app debe abrirse desde NUNO Pet Shop (o `npm run electron:dev`)".

### 7.6 Paso de los datos actuales (migración del legado)
1. Al arrancar, si la base está vacía (sin empleados) y `configuracion.migracion_localstorage` no existe, el renderizador lee las claves antiguas: `nuno_empleados_v2`, `nuno_productos_clean`, `nuno_categorias_v2`, `nuno_clientes_clean`, `nuno_mascotas_clean`, `nuno_ventas_prod`, `nuno_historial_turnos_prod`, `nuno_turno_actual_prod`, `nuno_movimientos_fiado_prod`, `nuno_citas_prod`, `nuno_auditoria_v2`, `nuno_configuracion_v2`, `nuno_unidades_medida_v1`.
2. Las envía a `importarLegado`, que en **una transacción**:
   - convierte las fotos base64 en archivos;
   - reparte cada venta en encabezado, ítems y pagos;
   - une el turno actual con el historial;
   - marca `migracion_localstorage = fecha`.
3. Si no hay datos antiguos, siembra los valores iniciales: Milena, Katherin, categorías por defecto y configuración.
   **Condición para que funcione:** la nueva versión debe tener el mismo nombre de producto ("NUNO Pet Shop"), para usar la misma carpeta `userData` donde Chromium guarda el `localStorage`, y debe cargar la app desde `file://`. Antes de instalar en la tienda se verifica que esa carpeta contiene `Local Storage/` con datos.
   **Datos que solo estén en Supabase** (por ejemplo, ventas hechas desde el celular) no se recuperan con este paso. Si importan, hay que restaurar el proyecto pausado y exportarlos aparte.
4. **El `localStorage` antiguo no se borra.** Queda como respaldo; se podrá limpiar en una versión futura.
5. Antes de migrar se exporta automáticamente un `.json` con lo que había, en `datos/respaldo-migracion-<fecha>.json`.

### 7.7 Pruebas
- Pruebas automáticas del módulo `electron/db/` con `node --test` (Node 24 del sistema trae `node:sqlite`), sobre una base en memoria o en una carpeta temporal:
  - migraciones del esquema;
  - `ejecutar` es atómico (si una operación falla, no se guarda ninguna);
  - `importarLegado` con un `localStorage` de ejemplo, incluida una venta mixta, un fiado, un turno abierto y una foto base64;
  - exportar e importar un respaldo y comprobar que todo queda igual.
- Prueba manual en `electron:dev`: abrir turno, vender (efectivo, mixta, fiado), anular, devolver, abonar, cerrar turno, reiniciar la app y comprobar que todo sigue ahí y que el cierre de caja cuadra.
- Prueba de migración: copiar el `localStorage` real del PC de la tienda (o un respaldo `.json` suyo) y verificar los conteos antes y después.

## 8. Decisiones tomadas por el asistente (revisar)
- `node:sqlite` integrado en lugar de `better-sqlite3`: no requiere compilación nativa ni recompilar para Electron.
- `ipcRenderer.sendSync` para escribir, para no cambiar la forma de las funciones de `AppContext`.
- Imágenes servidas con el protocolo propio `nuno-img://`.
- Respaldo en `.zip` usando la librería `adm-zip` (sin dependencias nativas).
- Se empiezan a registrar devoluciones y movimientos de inventario, que ya tenían tipos definidos pero no se guardaban.
- La app móvil y las contraseñas en texto plano quedan fuera de esta fase.

## 9. Lo que queda a criterio de quien lo construya
- Nombres exactos de columnas y de índices (al menos por `venta.turno_id`, `venta.fecha_hora`, `movimientos_fiado.cliente_id`).
- Diseño visual de la pantalla de "Cargando datos…" y del aviso fuera de Electron, siguiendo el estilo actual de la app.
- Cómo se generan internamente los instaladores: `dist-desktop/` parece hecho con `electron-packager` y `dist:win` usa `electron-builder`. Basta con que el instalador final incluya `electron/db/`.
