# Base de datos local SQLite — Plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** que la app de escritorio NUNO Pet Shop guarde todos sus datos en un archivo SQLite local (`nuno.db`) y en una carpeta de imágenes, con cada acción de negocio atómica, migración automática del `localStorage` actual y sin Supabase.

**Arquitectura:**
- El proceso principal de Electron abre la base con `node:sqlite` (`DatabaseSync`) y expone por IPC tres operaciones: `cargarTodo`, `ejecutar(operaciones)` (una transacción) y las de imágenes y respaldo.
- El renderizador (React) mantiene el estado en memoria como hoy. Cada acción arma su lista de operaciones, la guarda de forma **síncrona** (`ipcRenderer.sendSync`) y solo si sale bien actualiza el estado.

**Tecnologías:** Electron 44.7.2 (Node 24.21, SQLite 3.53), React 19, TypeScript, Vite 8, `node:test`, `adm-zip`.

**Spec:** `docs/superpowers/specs/2026-12-11-sqlite-local-design.md`

## Restricciones globales

- Carpeta de datos: `app.getPath('userData')/datos/`, con `nuno.db`, `imagenes/productos/` e `imagenes/avatares/`. Se puede sobrescribir con la variable de entorno `NUNO_DATOS_DIR` (solo para pruebas).
- `nuno.db` en `journal_mode=WAL` y con `foreign_keys=ON`. La versión del esquema va en `PRAGMA user_version`.
- Todas las tablas tienen `actualizado_en TEXT` y `sincronizado INTEGER DEFAULT 0`. Los IDs son `TEXT` y se conservan los actuales.
- No se acepta SQL desde el renderizador: las tablas y columnas válidas están en una lista blanca.
- El `localStorage` antiguo **no se borra nunca**.
- La app móvil (`src/mobile/`) no se toca.
- Sin dependencias nativas nuevas. La única dependencia nueva es `adm-zip`. Se quita `@supabase/supabase-js` del `package.json` raíz.
- El nombre del producto sigue siendo `"NUNO Pet Shop"`, para conservar la misma carpeta `userData`.
- Textos visibles en español, con el tono actual de la app.
- Base de partida: `npx tsc --noEmit` da 0 errores. Debe seguir en 0 al terminar cada tarea.

## Focos de revisión

1. **IDs repetidos en el mismo milisegundo** (`aud-${Date.now()}` en dos registros de una misma acción): un upsert sobrescribiría en silencio otro registro. Se espera que todos los IDs nuevos sean únicos. Prueba en la Tarea 6 (`nuevoId`) y en la Tarea 9 (venta a fiado: los IDs de venta, fiado, auditoría y movimientos son todos distintos).
2. **Una clave del `localStorage` antiguo con JSON dañado** en el PC de la tienda: se espera que se importe todo lo demás, que esa clave se reporte en `omitidas` y que su texto original quede en el respaldo `.json`. Prueba en la Tarea 3.
3. **Segundo arranque después de migrar:** no debe volver a migrar ni duplicar, aunque luego se desactiven todos los empleados. Prueba en la Tarea 3 (idempotencia y bandera).
4. **Dos ventanas de la app abiertas a la vez:** se espera que la segunda no abra la base y que enfoque la ventana existente. Prueba manual en la Tarea 5 (`requestSingleInstanceLock`).
5. **Importar un respaldo con datos viejos mientras hay un turno abierto en memoria:** después de importar, todo el estado debe recargarse desde la base, sin mezclar datos. Prueba en la Tarea 4 (ida y vuelta) y en la Tarea 10 (recarga tras importar).

---

### Tarea 0: Punto de control con git (requiere OK del usuario)

El proyecto no está en git. Con autorización del usuario:

- [ ] **Paso 1:** en la raíz del proyecto (`nuno-pet-shop/nuno-pet-shop/`) ejecutar `git init`. El `.gitignore` actual ya excluye `.env*`, `dist*/`, `node_modules/` y los zip de respaldo; agregar `mobile/` (plantilla vacía con su propio `.git`).
- [ ] **Paso 2:** `git add -A && git commit -m "chore: estado inicial antes de SQLite"`. Revisar antes con `git status` que no entra `.env`.

Si el usuario no lo autoriza, se omiten todos los pasos "Commit" del plan.

---

### Tarea 1: Esquema y conexión SQLite

**Archivos:**
- Crear: `electron/db/esquema.cjs`, `electron/db/conexion.cjs`
- Crear prueba: `electron/db/test/conexion.test.cjs`
- Modificar: `package.json` (script `"test:db": "node --test electron/db/test/"`)

**Interfaces:**
- Produce `esquema.cjs`:
  - `TABLAS`: objeto `{ [tabla]: { columnas: string[], booleanas: string[] } }` para `empleados`, `categorias`, `unidades_medida` (PK `nombre`), `productos`, `clientes`, `mascotas`, `citas`, `turnos_caja`, `ventas`, `venta_items`, `venta_pagos`, `devoluciones`, `devolucion_items`, `movimientos_fiado`, `movimientos_inventario`, `auditoria`.
    - Los nombres de columna son **los mismos campos** de `src/types/index.ts`.
    - Más `configuracion(clave TEXT PK, valor TEXT JSON)`.
  - `MIGRACIONES: string[]` (SQL de cada versión).
  - `aplicarMigraciones(db): void`.
  - Índices: `ventas(turno_id)`, `ventas(fecha_hora)`, `movimientos_fiado(cliente_id)`, `venta_items(venta_id)`, `venta_pagos(venta_id)`, `mascotas(cliente_id)`.
- Produce `conexion.cjs`:
  - `abrirBase(rutaArchivo: string): DatabaseSync`. Crea la carpeta, aplica los PRAGMA y las migraciones.
  - `cargarTodo(db): Datos`, donde `Datos = { empleados, categorias, unidadesMedida: string[], productos, clientes, mascotas, citas, turnos, ventas, devoluciones, movimientosFiado, movimientosInventario, auditoria, configuracion: object|null, meta: { migracion_localstorage?: string } }`.
    - Las `ventas` llegan con `items` y `pagos` anidados; las `devoluciones`, con `items`.
    - Los booleanos vuelven como `true`/`false`.
    - Las columnas `NULL` se omiten del objeto.
    - `configuracion` es el objeto armado a partir de las claves de negocio. `migracion_localstorage` va en `meta`.
  - `ejecutar(db, operaciones: Operacion[]): { ok: true } | { ok: false, error: string }`, con `Operacion = { tipo:'upsert', tabla, fila } | { tipo:'borrar', tabla, id } | { tipo:'config', clave, valor }`.
    - Todo dentro de `BEGIN IMMEDIATE`/`COMMIT`, con `ROLLBACK` si algo falla.
    - Un upsert de `ventas` reemplaza sus `venta_items` y `venta_pagos` (borra e inserta). Lo mismo con `devoluciones` y `devolucion_items`.
    - Pone `actualizado_en = now` y `sincronizado = 0`.
    - Ignora campos que no estén en la lista blanca. Una tabla desconocida provoca error.

- [ ] **Paso 1: escribir las pruebas que fallan** (`node:test` + `assert/strict`, base en carpeta temporal `fs.mkdtempSync`)
  - `crea todas las tablas y user_version = MIGRACIONES.length`
  - `upsert de venta mixta y cargarTodo la devuelve igual`: venta `{id:'v-1', numero:'V-0042', turno_id:'turno-103', total:50000, domicilio:0, estado:'completada', items:[1 item], pagos:[{metodo:'efectivo',monto:20000},{metodo:'transferencia',monto:30000}]}`. Se comprueba `deepEqual` de `turno_id`, `numero` y `pagos`.
  - `upsert repetido de la misma venta no duplica items ni pagos` (siguen siendo 1 y 2).
  - `si una operación falla no se guarda ninguna`: `[upsert producto válido, upsert en tabla 'inexistente']` da `ok:false`, y `cargarTodo().productos.length === 0`.
  - `booleanos ida y vuelta`: producto `activo:false` vuelve `false`; cita `urgente:true` vuelve `true`.
  - `borrar elimina la fila` (mascota).
  - `config guarda y devuelve objetos y arreglos`: `correos_alerta:['a@x.com']` y `pin_fiados:'4321'` vuelven en `configuracion`.
- [ ] **Paso 2:** `npm run test:db`. Esperado: FALLA (`Cannot find module '../conexion.cjs'`).
- [ ] **Paso 3:** implementar `esquema.cjs` y `conexion.cjs` con las firmas de arriba.
- [ ] **Paso 4:** `npm run test:db`. Esperado: PASA, 7 pruebas.
- [ ] **Paso 5:** commit `feat(db): esquema SQLite y transacciones`.

---

### Tarea 2: Imágenes en archivos

**Archivos:**
- Crear: `electron/db/imagenes.cjs`
- Prueba: `electron/db/test/imagenes.test.cjs`

**Interfaces:**
- Produce:
  - `guardarDataUrl(carpetaDatos: string, sub: 'productos'|'avatares', dataUrl: string): string`. Devuelve `nuno-img://<sub>/<nombre>.<ext>`, con nombre `${Date.now()}-${aleatorio6}`. Extensión según el MIME (`jpeg`→`jpg`, `png`, `webp`). Si `dataUrl` no empieza por `data:image/`, lo devuelve sin cambios (URL externa o ruta de asset).
  - `rutaDesdeUrl(carpetaDatos: string, url: string): string | null`. Convierte `nuno-img://productos/x.jpg` en una ruta absoluta dentro de `carpetaDatos/imagenes/`. Devuelve `null` si la ruta resultante sale de esa carpeta.

- [ ] **Paso 1: pruebas que fallan**
  - `guarda un PNG base64 y el archivo existe con los mismos bytes`
  - `deja intacta una URL https y una ruta ./assets/...`
  - `rutaDesdeUrl rechaza nuno-img://productos/../../nuno.db` (devuelve `null`)
- [ ] **Paso 2:** `npm run test:db`. Esperado: FALLA solo `imagenes.test.cjs`.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** `npm run test:db`. Esperado: PASA todo.
- [ ] **Paso 5:** commit `feat(db): imágenes como archivos`.

---

### Tarea 3: Migración del `localStorage` antiguo y semilla inicial

**Archivos:**
- Crear: `electron/db/legado.cjs`
- Prueba: `electron/db/test/legado.test.cjs`
- Fixture: `electron/db/test/fixtures/localstorage-tienda.json` (claves antiguas como **strings JSON**, igual que en `localStorage`)

**Interfaces:**
- Consume: `ejecutar`, `cargarTodo` (Tarea 1) y `guardarDataUrl` (Tarea 2).
- Produce:
  - `importarLegado(db, carpetaDatos, crudo: Record<string,string>, opciones: { reemplazar: boolean, respaldoJson: boolean }): { ok, conteos: Record<string,number>, omitidas: string[], error? }`.
    - Claves reconocidas: `nuno_empleados_v2`, `nuno_productos_clean`, `nuno_categorias_v2`, `nuno_clientes_clean`, `nuno_mascotas_clean`, `nuno_ventas_prod`, `nuno_historial_turnos_prod`, `nuno_turno_actual_prod`, `nuno_movimientos_fiado_prod`, `nuno_citas_prod`, `nuno_auditoria_v2`, `nuno_configuracion_v2`, `nuno_unidades_medida_v1`.
    - Una clave con JSON inválido va a `omitidas` y no detiene el resto.
    - El turno actual se une al historial sin duplicar.
    - Convierte `productos[].imagen_url` y `empleados[].avatar_url` en base64 a archivos.
    - Con `respaldoJson`, escribe `carpetaDatos/respaldo-migracion-<YYYY-MM-DD>.json` con `crudo` tal cual, **antes** de tocar la base.
    - Con `reemplazar`, vacía las tablas de negocio en la misma transacción.
    - Al final pone `config migracion_localstorage = ISO`, todo en **una** transacción.
  - `importarRespaldoJson(db, carpetaDatos, json: object)`: acepta el formato de `exportarCopiaSeguridad` actual (`{datos:{empleados,…,turnoActual,…}}`). Lo convierte a `crudo` y llama a `importarLegado` con `reemplazar:true`.
  - `sembrarInicial(db, semilla: { empleados, categorias, unidadesMedida, configuracion })`: inserta la semilla y pone `migracion_localstorage = 'sin-datos-previos'`.

- [ ] **Paso 1: pruebas que fallan** (fixture con 2 empleados, 3 productos (uno con foto base64 PNG), 2 clientes, 1 mascota, 1 venta mixta, 1 venta a fiado, turno abierto `turno-104` + 1 cerrado `turno-103`, 2 movimientos de fiado, 1 cita, 3 auditorías, configuración con `pin_fiados`, unidades extra `['bulto']`)
  - `importa todo con los conteos esperados` (productos 3, ventas 2, turnos 2, fiados 2…)
  - `la foto base64 queda como nuno-img://productos/... y el archivo existe`
  - `la venta mixta conserva turno_id y sus 2 pagos`
  - `una clave dañada se omite y el resto se importa` (`nuno_citas_prod: '{roto'` ⇒ `omitidas` incluye `nuno_citas_prod`, `ventas.length === 2`)
  - `segunda importación sin reemplazar no duplica` (conteos iguales)
  - `escribe respaldo-migracion-<fecha>.json idéntico al crudo`
  - `meta.migracion_localstorage queda definido`
  - `importarRespaldoJson con el formato actual reemplaza los datos`
  - `sembrarInicial crea 2 empleados y las categorías`
- [ ] **Paso 2:** `npm run test:db`. Esperado: FALLA en `legado.test.cjs`.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** `npm run test:db`. Esperado: PASA todo.
- [ ] **Paso 5:** commit `feat(db): migración del localStorage y semilla`.

---

### Tarea 4: Respaldo `.zip` (exportar / importar)

**Archivos:**
- Crear: `electron/db/respaldo.cjs`
- Prueba: `electron/db/test/respaldo.test.cjs`
- Modificar: `package.json` (`npm install adm-zip`)

**Interfaces:**
- Produce:
  - `exportarZip(db, carpetaDatos: string, destinoZip: string): void`. Hace `VACUUM INTO` a un temporal y arma un zip con `nuno.db` + `imagenes/**`.
  - `validarZip(origenZip): { ok, error? }`. Exige `nuno.db`, que se pueda abrir y que `user_version <= MIGRACIONES.length`.
  - `importarZip(origenZip, carpetaDatos): { ok, error? }`. Valida y luego mueve los `nuno.db*` e `imagenes/` actuales a `carpetaDatos/antes-de-importar-<YYYY-MM-DD-HHmmss>/` y extrae el zip. **El llamador debe cerrar la base antes y volver a abrirla después.**

- [ ] **Paso 1: pruebas que fallan**
  - `exportar e importar devuelve exactamente los mismos datos e imágenes` (`cargarTodo` deepEqual)
  - `un zip sin nuno.db se rechaza y los datos actuales quedan intactos`
  - `importar deja copia en antes-de-importar-*`
- [ ] **Paso 2:** `npm run test:db`. Esperado: FALLA en `respaldo.test.cjs`.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** `npm run test:db`. Esperado: PASA todo.
- [ ] **Paso 5:** commit `feat(db): respaldo zip`.

---

### Tarea 5: Integración en Electron (IPC, protocolo, instancia única)

**Archivos:**
- Crear: `electron/db/ipc.cjs`
- Modificar: `electron/main.cjs`, `electron/preload.cjs`

**Interfaces:**
- Consume: Tareas 1 a 4.
- Produce los canales IPC. Los marcados con `on` son síncronos (`event.returnValue`); los marcados con `handle` son asíncronos:
  - `db:cargarTodo` (handle) → `Datos`
  - `db:ejecutar` (on) → `{ok,error?}`
  - `db:guardarImagen` (on, args `sub, dataUrl`) → `string`
  - `db:importarLegado` (handle, args `crudo`) → resultado de la Tarea 3, con `{reemplazar:false, respaldoJson:true}`
  - `db:sembrar` (handle, `semilla`)
  - `db:exportarRespaldo` (handle) → `dialog.showSaveDialog` con nombre por defecto `nuno-respaldo-<YYYY-MM-DD>.zip`; devuelve `{ok, ruta?|cancelado?}`
  - `db:importarRespaldo` (handle) → `dialog.showOpenDialog` con filtros `.zip` y `.json`. Si es `.zip`: cierra la base, `importarZip`, la reabre. Si es `.json`: `importarRespaldoJson`. Devuelve `{ok, error?, cancelado?}`.
- En `preload.cjs` se agrega `electronAPI.db = { cargarTodo, ejecutar, guardarImagen, importarLegado, sembrar, exportarRespaldo, importarRespaldo }`, cada uno envolviendo su canal.
- En `main.cjs`:
  - `app.requestSingleInstanceLock()`; si no se obtiene, `app.quit()`. En `second-instance`, restaurar y enfocar `mainWindow`.
  - Antes de crear la ventana, abrir la base en `process.env.NUNO_DATOS_DIR || path.join(app.getPath('userData'),'datos')`.
  - Registrar el protocolo `nuno-img` (`protocol.registerSchemesAsPrivileged` antes de `ready` + `protocol.handle`), que sirve archivos vía `rutaDesdeUrl`, con 404 si es `null`.
  - Cerrar la base en `will-quit`.

- [ ] **Paso 1:** implementar.
- [ ] **Paso 2: verificación manual.** `$env:NUNO_DATOS_DIR="$env:TEMP\nuno-prueba"; npm run electron:dev`. En DevTools: `await window.electronAPI.db.cargarTodo()` devuelve un objeto con arreglos vacíos, y existe `$env:TEMP\nuno-prueba\nuno.db`.
- [ ] **Paso 3: verificación manual.** Con la app abierta, ejecutar de nuevo `npx electron .`: no aparece una segunda ventana y la primera pasa al frente.
- [ ] **Paso 4:** `npm run test:db` y `npx tsc --noEmit` siguen en verde.
- [ ] **Paso 5:** commit `feat(electron): IPC de base de datos y protocolo de imágenes`.

---

### Tarea 6: Capa de datos del renderizador

**Archivos:**
- Crear: `src/services/db.ts`, `src/services/legado.ts`, `src/utils/ids.ts`, `src/types/electron.d.ts`
- Modificar: `src/types/index.ts` (agregar `Datos`, `Operacion`, `TablaDB`)
- Prueba: `src/utils/ids.test.ts`, que se ejecuta con `node --test src/utils/ids.test.ts` (Node 24 ejecuta TypeScript simple sin configuración). Se agrega al script: `"test:db": "node --test electron/db/test/ src/utils/ids.test.ts"`.

**Interfaces:**
- Produce:
  - `nuevoId(prefijo: string): string`, con formato `${prefijo}-${Date.now()}-${aleatorio de 4 caracteres base36}`.
  - `db.ts`:
    - `hayElectron(): boolean`
    - `cargarTodo(): Promise<Datos>`
    - `guardar(ops: Operacion[]): { ok: boolean; error?: string }`. Si no hay Electron, devuelve `{ok:false,error:'Sin base de datos'}`.
    - `guardarImagen(sub, dataUrl): string`
    - `migrarLegado(crudo)`, `sembrar(semilla)`, `exportarRespaldo()`, `importarRespaldo()`
  - `legado.ts`: `leerLocalStorageLegado(): Record<string,string> | null`. Devuelve las 13 claves de la Tarea 3 que existan, o `null` si no hay ninguna.

- [ ] **Paso 1: prueba que falla.** `nuevoId genera 10.000 IDs distintos en un bucle síncrono` y `empieza por el prefijo`.
- [ ] **Paso 2:** ejecutarla. Esperado: FALLA.
- [ ] **Paso 3:** implementar los cuatro archivos.
- [ ] **Paso 4:** la prueba PASA y `npx tsc --noEmit` da 0 errores.
- [ ] **Paso 5:** commit `feat: capa de datos del renderizador`.

---

### Tarea 7: Arranque de la app desde SQLite (sin `localStorage` ni Supabase)

**Archivos:**
- Modificar: `src/context/AppContext.tsx` (inicialización, efectos y valor del contexto), `src/App.tsx`

**Interfaces:**
- Consume: `db.ts`, `legado.ts`, y `INITIAL_*` de `mockData.ts` como semilla.
- Produce:
  - En el contexto se agrega `estadoDatos: 'cargando' | 'listo' | 'sin-electron' | 'error'` y `recargarDatos(): Promise<void>`.
  - Se quitan del contexto `isOnline`, `isCloudSyncing`, `cloudSyncStatus`, `lastCloudSyncTime`, `syncLocalToCloudNow` y `pullAndMergeCloud`.

- [ ] **Paso 1:** eliminar de `AppContext`:
  - las lecturas de `localStorage` en los `useState`, que pasan a arrancar vacíos o con la configuración por defecto;
  - todos los `useEffect` que escriben en `localStorage`;
  - el efecto `nuno_zero_clean_install_v2`;
  - todo el bloque de nube: estados, `syncLocalToCloudNow`, `pullAndMergeCloud`, tiempo real, sondeo, eventos online/focus y `markRecentSelfWrite`;
  - el import de `supabaseClient`.
- [ ] **Paso 2:** agregar el arranque en un `useEffect`:
  1. si no hay Electron, `sin-electron`;
  2. `cargarTodo()`;
  3. si no hay `meta.migracion_localstorage`: si `leerLocalStorageLegado()` devuelve algo, llamar a `migrarLegado`; si no, `sembrar` con `{INITIAL_EMPLEADOS, INITIAL_CATEGORIAS, unidades por defecto, INITIAL_CONFIGURACION}`. Luego volver a `cargarTodo()`;
  4. repartir en los estados. `turnoActual` = turno con `estado === 'abierto'`. `empleados` pasan por `resolveAvatarUrl`. `auditoria` se ordena descendente;
  5. `listo`. Si hay excepción, `error`.
- [ ] **Paso 3:** en `App.tsx`, antes del login:
  - con `cargando`, una pantalla con el logo y el texto "Cargando datos…";
  - con `sin-electron`, "Esta aplicación debe abrirse desde NUNO Pet Shop. Para desarrollo usa `npm run electron:dev`.";
  - con `error`, "No se pudieron cargar los datos." y un botón "Reintentar" que llama a `recargarDatos`.
  - Estilo: el mismo de `LoginView`.
- [ ] **Paso 4: verificación manual.**
  - Con `NUNO_DATOS_DIR` apuntando a una carpeta temporal nueva y `npm run electron:dev`, aparece el login, entra `mileadmin`, y `nuno.db` tiene 2 empleados.
  - Con otra carpeta nueva, en DevTools: `localStorage.setItem('nuno_productos_clean', JSON.stringify([...]))` con 1 producto. Cerrar y reabrir: el producto aparece en Inventario y existe `respaldo-migracion-*.json`.
- [ ] **Paso 5:** `npx tsc --noEmit` da 0 errores (Header todavía usa los campos quitados: corregirlo en la Tarea 10 o comentar temporalmente su indicador en esta tarea).
- [ ] **Paso 6:** commit `feat: la app carga desde SQLite y migra el localStorage`.

---

### Tarea 8: Acciones de catálogo, clientes y agenda guardan en SQLite

**Archivos:**
- Modificar: `src/context/AppContext.tsx`

**Interfaces:**
- Consume: `guardar`, `guardarImagen`, `nuevoId`.
- Produce: las mismas firmas públicas de hoy (sin cambios para las pantallas). Regla para cada acción: **armar `ops`, `guardar(ops)`, y solo con `ok` aplicar los `set…`**. Si falla, mostrar `console.error` y devolver el valor de error que ya tenga la firma, o no cambiar nada si devuelve `void`.

Acciones y sus operaciones (cada una en **un** `guardar`):
- `addEmpleado`, `updateEmpleado`, `toggleEmpleadoActivo`: upsert `empleados` + `auditoria` donde hoy se audita.
- `updateEmpleadoAvatar`: `guardarImagen('avatares', dataUrl)` y luego upsert `empleados`.
- `addCategoria`, `toggleCategoria`: upsert `categorias`.
- `addUnidadMedida`: upsert `unidades_medida {nombre}`.
- `addProducto`, `updateProducto`: si `imagen_url` es `data:image/…`, primero `guardarImagen('productos', …)`. Luego upsert `productos` + `auditoria`.
- `toggleProductoActivo`: upsert `productos`.
- `ajustarStock`: upsert `productos` + `movimientos_inventario {tipo, cantidad, stock_resultante, motivo, empleado_id}` + `auditoria`.
- `addCliente`, `updateCliente`, `addMascota`, `updateMascota`, `deleteMascota` (borrar), `addCita`, `updateCita`: upsert o borrar en su tabla.
- `updateConfiguracion`: una op `config` por clave cambiada.
- Todos los IDs nuevos se crean con `nuevoId` (prefijos actuales: `emp`, `cat`, `prod`, `cli`, `masc`, `cita`, `aud`, `movinv`).
- Los cálculos que hoy dependen de `setX(prev => …)` pasan a calcular el nuevo valor a partir del estado actual del cierre antes de guardar.

- [ ] **Paso 1:** implementar.
- [ ] **Paso 2:** `npx tsc --noEmit` da 0 errores.
- [ ] **Paso 3: verificación manual** en `electron:dev` con una carpeta temporal:
  - crear un producto con foto, editar su precio, ajustar stock +5;
  - crear un cliente con 2 mascotas y borrar una;
  - crear una cita;
  - cambiar el PIN de fiados.
  
  Cerrar y reabrir la app: todo persiste, la foto se ve y existe en `imagenes/productos/`.
- [ ] **Paso 4:** commit `feat: catálogo, clientes y agenda guardan en SQLite`.

---

### Tarea 9: Acciones de dinero atómicas (ventas, anulaciones, devoluciones, turnos, fiados)

**Archivos:**
- Modificar: `src/context/AppContext.tsx`

**Interfaces:**
- Consume: lo mismo que la Tarea 8.
- Produce: las mismas firmas. Cada acción hace **un solo** `guardar` con todas sus operaciones. Si falla, devuelve `{success:false, error:'No se pudo guardar. Intenta de nuevo.'}` sin cambiar el estado.

Contenido de cada transacción:
- `registrarVenta`:
  - upsert `ventas`, con `items` y `pagos` completos, `turno_id`, `numero`, `domicilio`, `subtotal` y `descuento`, igual que el objeto `nuevaVenta` actual;
  - upsert de cada `productos` con el stock descontado;
  - `movimientos_inventario` tipo `venta` por cada ítem de inventario (se omiten los `comun-`);
  - si hay pago a fiado, `movimientos_fiado` tipo `cargo` con **un único ID** que se usa tanto en el estado como en la base;
  - `auditoria`.
- `anularVenta`:
  - upsert `ventas` con `estado:'anulada'`, `anulada_por`, `motivo_anulacion` y `anulada_en`;
  - productos con stock repuesto y `movimientos_inventario` tipo `devolucion`;
  - si tuvo fiado, `movimientos_fiado` tipo `devolucion`;
  - `auditoria`.
- `registrarDevolucion`:
  - upsert `devoluciones`, con `items`, `turno_id`, `empleado_id`, `metodo_reembolso` y `total`;
  - productos con `destino:'reingresa'` y su movimiento de inventario; los de `merma`, con movimiento tipo `merma` sin cambio de stock;
  - `movimientos_fiado` si el reembolso es `descuento_fiado`;
  - `auditoria`.
- `abrirTurno`: upsert del nuevo turno + upsert de cualquier turno que estuviera `abierto` (queda `cerrado`) + `auditoria`.
- `cerrarTurno`: upsert del turno cerrado + `auditoria`.
- `registrarAbonoFiado`: `movimientos_fiado` tipo `abono` + `auditoria`.
- `registrarDeudor`:
  - cliente nuevo (si aplica), mascota (si aplica), cargo y auditoría, todo en **una** transacción;
  - para esto, extraer de `addCliente` y `addMascota` constructores puros `construirCliente(data): Cliente` y `construirMascota(data): Mascota`, usados tanto por esas acciones como por `registrarDeudor`.

- [ ] **Paso 1:** implementar.
- [ ] **Paso 2:** `npx tsc --noEmit` da 0 errores.
- [ ] **Paso 3: verificación manual** en `electron:dev` con una carpeta temporal:
  1. Abrir un turno con base 100.000.
  2. Vender en efectivo 10.000, mixta (20.000 en efectivo + 30.000 en transferencia) y a fiado 15.000 a un cliente.
  3. Anular la venta en efectivo.
  4. Devolver 1 ítem de la mixta en efectivo.
  5. Abonar 5.000 al fiado.
  6. Cerrar y reabrir la app.
  
  Esperado tras reabrir:
  - las 3 ventas siguen con su turno y pagos, y la anulada aparece anulada;
  - el saldo de fiado del cliente es 10.000;
  - el cierre de turno muestra efectivo esperado = 120.000 (100.000 + 20.000 de la mixta; la anulada no cuenta);
  - el stock está correcto.
  
  Consultar en DevTools `await window.electronAPI.db.cargarTodo()` y verificar que todos los IDs de `auditoria` y `movimientosFiado` son distintos.
- [ ] **Paso 4:** commit `feat: ventas, turnos y fiados atómicos en SQLite`.

---

### Tarea 10: Interfaz sin nube y respaldo `.zip`

**Archivos:**
- Modificar: `src/components/common/Header.tsx`, `src/components/admin/AdminView.tsx`, `src/context/AppContext.tsx` (`exportarCopiaSeguridad`, `importarCopiaSeguridad`), `package.json`
- Eliminar: `src/services/supabaseClient.ts`, `src/services/supabaseSchema.ts`, `src/components/admin/CloudSyncCard.tsx`

**Interfaces:**
- Produce:
  - `exportarCopiaSeguridad(): Promise<{success, error?}>`: llama a `exportarRespaldo()`, audita `copia_seguridad` y devuelve el resultado.
  - `importarCopiaSeguridad(): Promise<{success, error?}>`, **sin parámetro `File`**: llama a `importarRespaldo()` y, si sale bien, `recargarDatos()` y cierra la sesión (`logout`), para que el usuario vuelva a entrar con los datos importados.

- [ ] **Paso 1:** `Header.tsx`: quitar el botón e indicador de nube, `handleManualSync` y el aviso flotante de sincronización. No se agrega nada en su lugar.
- [ ] **Paso 2:** `AdminView.tsx`:
  - "Exportar copia" llama a la nueva función. Mensaje de éxito: "Copia de seguridad guardada (.zip con datos e imágenes)."; si se cancela, no se muestra nada.
  - "Importar copia" llama a `importarCopiaSeguridad()` directamente, sin `<input type=file>`. Antes, `window.confirm('Esto reemplazará todos los datos de este equipo por los del respaldo. Se guardará una copia de los actuales. ¿Continuar?')`.
  - Quitar `fileInputRef` y `handleBackupFileSelect`.
- [ ] **Paso 3:** eliminar los 3 archivos de Supabase y `npm uninstall @supabase/supabase-js` (solo en la raíz, no en `src/mobile`).
- [ ] **Paso 4:** `npx tsc --noEmit` da 0 errores. `grep -rn "supabase" src --include=*.ts --include=*.tsx | grep -v src/mobile` no devuelve nada.
- [ ] **Paso 5: verificación manual.**
  - Exportar un respaldo.
  - Crear un producto nuevo.
  - Importar el respaldo: el producto nuevo desaparece, se pide iniciar sesión y existe la carpeta `antes-de-importar-*`.
  - Importar un `.json` antiguo, generado con la versión actual antes de los cambios: sus datos aparecen.
- [ ] **Paso 6:** commit `feat: respaldo zip y sin Supabase en escritorio`.

---

### Tarea 11: Verificación final y paquete para la tienda

- [ ] **Paso 1:** `npm run test:db` da todo verde. `npx tsc --noEmit` da 0 errores.
- [ ] **Paso 2:** `npm run dist:win`. Verificar que el instalador se genera en `dist-electron/` y que `app.asar` contiene `electron/db/*.cjs` y `node_modules/adm-zip` (comprobar con `npx asar list`).
- [ ] **Paso 3:** instalar en este PC con `NUNO_DATOS_DIR` **sin definir**, en una cuenta o máquina de prueba. Repetir el escenario de la Tarea 9 contra la carpeta real `AppData\Roaming\NUNO Pet Shop\datos\`.
- [ ] **Paso 4: prueba de migración real.** En el PC de prueba, abrir primero la versión antigua (`dist-desktop/…/NUNO Pet Shop.exe`), cargar algunos datos y cerrar. Instalar la nueva y abrirla: los datos aparecen, y existen `respaldo-migracion-*.json` y `nuno.db`.
- [ ] **Paso 5:** dejar en `docs/` una guía corta para la tienda, `docs/instalar-en-tienda.md`:
  1. Hacer un respaldo `.json` con la versión antigua.
  2. Instalar la nueva versión.
  3. Abrirla y comprobar los datos.
  4. Hacer el primer respaldo `.zip`.
- [ ] **Paso 6:** commit `chore: verificación final y guía de instalación`.
