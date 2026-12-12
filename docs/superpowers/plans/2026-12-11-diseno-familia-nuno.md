# Estilo Nuno-Baños en la app de caja — Plan de implementación

> **Para agentes:** SUB-SKILL REQUERIDA: usar superpowers:subagent-driven-development (recomendado) o superpowers:executing-plans para ejecutar este plan tarea por tarea. Los pasos usan casillas (`- [ ]`).

**Objetivo:** que la app de caja (React) use el mismo lenguaje visual que Nuno-Baños (colores, letras, formas, botón burbuja) sin cambiar su estructura, y que letras e íconos funcionen sin internet.

**Arquitectura:**
- Los tokens van en Tailwind 4 (`@theme` en `src/index.css`).
- Un script con tabla de equivalencias reemplaza los colores fijos de las clases.
- Unos pocos componentes compartidos viven en `src/components/ui/`.
- Después se repasa pantalla por pantalla, con una captura de antes y otra de después.
- Una prueba de "estilo antiguo" por archivo marca qué pantallas faltan.

**Tecnología:** React 19, Tailwind 4.3, `motion` 12, Electron 44. Pruebas con `node --test`.

**Especificación:** `docs/superpowers/specs/2026-12-11-diseno-familia-nuno-design.md`

## Restricciones globales

- **Fuente de verdad del estilo:** `C:\Users\ADMIN\Desktop\Nuno-Baños\lib\theme\app_theme.dart` y `lib/widgets/bubble_tap.dart`.
- **Colores:**
  - fondo `#F6F7FB`, carbon `#1C1C1E`, tinta-suave `#6E6E76`, blanco `#FFFFFF`, nube `#E8E9EF`;
  - lima `#A6DCD4`, lavanda `#B8B5E1`, teal `#489898`, rosa `#FADADD`, mantequilla `#F6D066`, error `#D9534F`.
- **Radios:** tarjeta 32 px, campo 28 px, ventana 36 px; píldoras y botones `rounded-full`.
- **Resorte burbuja:** rigidez 520, amortiguación 15, masa 1. Escala al presionar: 0,9 (botón) y 0,97 (tarjeta). Bajada en 110 ms.
- **Animaciones prohibidas:** sin apariciones al hacer scroll ni animaciones infinitas decorativas. Respetar `prefers-reduced-motion`.
- **No cambiar:**
  - textos, funciones, orden ni posición de elementos;
  - `src/mobile`;
  - `src/context`, `src/services` y `electron/`, salvo lo indicado.
- **Contraste:** texto `carbon` sobre pasteles; nunca texto blanco sobre pastel.
- **Sin internet:**
  - ninguna URL a `fonts.googleapis.com` ni `fonts.gstatic.com`;
  - fuentes en `src/assets/fonts/`;
  - íconos con el paquete npm `material-symbols` (solo `outlined`).
- **Comprobaciones:** al final de cada tarea, `npx tsc --noEmit` da 0 errores y `npm run -s test:db` queda todo en verde.
- **Commits** en la rama `sqlite-local`. Sin push.

## Focos de revisión

1. **Íconos sin internet:** con la red desconectada, la app empaquetada debe mostrar los íconos (no el texto `point_of_sale`). Se prueba en la Tarea 1 (sin URL externa y archivo de fuente presente) y a mano en la Tarea 9.
2. **`#006a61` mal mapeado:** un botón principal que quede `teal` con texto blanco, o un texto que quede `carbon` y pierda su acento. Regla: si es fondo de botón, pasa a `carbon`; si es texto, ícono o borde, pasa a `teal`. Se prueba en la Tarea 3 (casos de la tabla).
3. **Texto blanco sobre pastel**, por ejemplo `bg-lima text-white`: se vuelve ilegible. Se prueba en la Tarea 3: la regla marca `text-white` junto a un fondo pastel.
4. **El rebote al presionar dispara dos veces la acción o roba el foco** en campos y lector de código: la burbuja solo envuelve elementos clicables y nunca un `input`. Se revisa a mano en la Tarea 5 (cobrar con teclado).
5. **Rendimiento en el PC de la tienda:** no hay animaciones infinitas. Se prueba en la Tarea 3: la regla detecta `repeat: Infinity` y `animate-pulse` decorativos fuera de la carga.

---

### Task 1: Fundaciones (tokens, fuentes e íconos locales)

**Archivos:**
- Modificar: `src/index.css`, `index.html`, `package.json`
- Crear: `src/assets/fonts/` (copiar `BricolageGrotesque-{Medium,SemiBold,Bold}.ttf` y `Figtree-{Regular,Medium,SemiBold,Bold,ExtraBold}.ttf` desde `Nuno-Baños/assets/google_fonts/`)
- Prueba: `src/estilo.test.ts`

**Interfaces:**
- Produce las clases Tailwind:
  - `bg-fondo`, `bg-carbon`, `text-carbon`, `text-tinta-suave`, `bg-nube`, `bg-lima`, `bg-lavanda`, `text-teal`, `border-teal`, `bg-rosa`, `bg-mantequilla`, `text-error`, `bg-error`, con las variantes `/NN` de opacidad;
  - `rounded-tarjeta` (32 px), `rounded-campo` (28 px), `rounded-ventana` (36 px);
  - `shadow-flota` (sombra suave);
  - `font-display` (Bricolage Grotesque) y `font-body` (Figtree).
- Las clases antiguas `font-headline` y `font-mono` siguen existiendo:
  - `font-headline` pasa a Bricolage;
  - `font-mono` pasa a Figtree con `tnum`.

- [ ] **Paso 1: prueba que falla.** `src/estilo.test.ts`:
  - `test('index.html no carga nada de Google Fonts')`: el texto de `index.html` no contiene `fonts.googleapis` ni `fonts.gstatic`.
  - `test('las fuentes declaradas en index.css existen')`: cada `url(...)` de los `@font-face` de `src/index.css` apunta a un archivo existente.
  - `test('los íconos se cargan desde el paquete local')`: `src/main.tsx` o `src/index.css` importa `material-symbols/outlined.css`.
- [ ] **Paso 2:** correr `npm run -s test:db` (con `src/estilo.test.ts` agregado al script). Esperado: FALLAN las 3.
- [ ] **Paso 3: implementar.**
  - `npm i material-symbols --legacy-peer-deps`.
  - Copiar las fuentes.
  - En `src/index.css`:
    - agregar `@font-face` y `@theme` con los tokens;
    - poner `body` en `fondo`, `carbon` y Figtree;
    - cambiar `--nuno-shadow*` a sombras difusas con base carbon;
    - quitar los overrides globales que fingen el estilo anterior (`[class*="shadow-["]`, `.border-[3px]`…) **solo en la Tarea 8**, cuando ninguna pantalla los use; aquí se dejan.
  - En `index.html`: quitar los 3 `<link>` de Google.
  - Importar `material-symbols/outlined.css` en `src/main.tsx` y mantener la clase `.material-symbols-outlined` con `FILL` 0/1.
- [ ] **Paso 4:** pruebas en verde, `tsc` en 0.
- [ ] **Paso 5:** captura en Electron (ver "Capturas" al final) de login y caja. Esperado: letras nuevas y los íconos se ven.
- [ ] **Paso 6:** commit `feat(estilo): tokens Nuno-Baños y fuentes locales`.

### Task 2: Componentes compartidos

**Archivos:**
- Crear: `src/components/ui/burbuja.ts`, `src/components/ui/Burbuja.tsx`, `src/components/ui/Esqueleto.tsx`, `src/components/ui/ventana.ts`
- Prueba: `src/components/ui/burbuja.test.ts`

**Interfaces:**
- Produce:
  - `resorteBurbuja = { type: 'spring', stiffness: 520, damping: 15, mass: 1 } as const`
  - `escalaPresion = { boton: 0.9, tarjeta: 0.97 } as const`
  - `propsBurbuja(tipo: 'boton' | 'tarjeta', reducir: boolean)`, que devuelve `{ whileTap, transition }`; con `reducir = true` devuelve `{}`.
  - `<Burbuja as="button" | "div" tipo>`, un wrapper de `motion` que usa `useReducedMotion()`.
  - `<Esqueleto className>`: caja `nube` con brillo CSS (`@keyframes brillo` en `index.css`, 1,4 s, solo en pantallas de carga).
  - `animVentana = { initial: { opacity: 0, scale: 0.96 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.96 }, transition: { duration: 0.18 } }`.
  - `animFondo`: el mismo fundido para el oscurecido detrás de la ventana.

- [ ] **Paso 1: prueba que falla.** `burbuja.test.ts`:
  - el resorte vale exactamente 520/15/1;
  - `propsBurbuja('boton', false).whileTap` vale `{ scale: 0.9 }`;
  - `propsBurbuja('tarjeta', false).whileTap` vale `{ scale: 0.97 }`;
  - `propsBurbuja('boton', true)` vale `{}`.
- [ ] **Paso 2:** correr. Esperado: FALLA (no existe el módulo).
- [ ] **Paso 3:** implementar. `burbuja.ts` no importa React, para que la prueba corra en `node`.
- [ ] **Paso 4:** verde y `tsc` en 0.
- [ ] **Paso 5:** commit `feat(estilo): burbuja, esqueleto y animación de ventanas`.

### Task 3: Script de reemplazo de colores y regla de estilo antiguo

**Archivos:**
- Crear: `scripts/estilo/tabla.mjs`, `scripts/estilo/migrar.mjs`, `scripts/estilo/regla.mjs`
- Prueba: `scripts/estilo/estilo.test.mjs`

**Interfaces:**
- Produce:
  - `migrarClases(texto: string): string`, que aplica la tabla de equivalencias.
  - `problemasDeEstilo(texto: string): string[]`, que da la lista de motivos.
  - CLI: `node scripts/estilo/migrar.mjs <archivo>`, que reescribe el archivo en el sitio.
- Tabla:
  - `*-[#0e1c2e]` y `*-[#0E1C2E]` y `*-[#00201d]` → `*-carbon`;
  - `bg-[#006a61]` → `bg-carbon`;
  - `hover:bg-[#005049]` y `hover:bg-[#00504a]` → `hover:bg-carbon/85`;
  - `text-`, `border-`, `ring-`, `from-` y `to-` `[#006a61]` → `-teal`;
  - `[#86f2e4]` → `lima`, `[#fbcfe8]` → `rosa`, `[#f8db42]` → `mantequilla`, `[#765469]` → `tinta-suave`, `[#e5bad3]` → `lavanda`;
  - `[#FBFBF9]`, `[#f9f9ff]` y `[#f5f7fb]` → `fondo`; `[#f0f3ff]` y `[#e6e9f0]` → `nube`;
  - `[#ba1a1a]` → `error`, `[#ffdad6]` → `rosa`;
  - se conservan los sufijos de opacidad `/40`;
  - `neo-shadow-xl`, `-lg` y `-2xl` → `shadow-flota`; `neo-shadow`, `-md`, `-sm` y `-xs` → se quitan;
  - `border-[3px]`, `border-[2.5px]` y `border-2` **cuando van junto a** `border-[#0e1c2e]` → se quitan las dos clases.
- Regla `problemasDeEstilo`, que marca:
  - cualquier color de la lista anterior que siga presente;
  - `neo-shadow`;
  - `border-[3px]`;
  - `text-white` en la misma lista de clases que `bg-lima`, `bg-rosa`, `bg-mantequilla`, `bg-lavanda` o `bg-nube`;
  - `repeat: Infinity`.

- [ ] **Paso 1: prueba que falla**, con casos:
  - `'bg-[#006a61] text-white'` → `'bg-carbon text-white'`;
  - `'text-[#006a61]'` → `'text-teal'`;
  - `'bg-[#86f2e4]/40'` → `'bg-lima/40'`;
  - `'border-[3px] border-[#0e1c2e] p-3'` → `'p-3'`;
  - `'neo-shadow-sm rounded-xl'` → `'rounded-xl'`;
  - `'neo-shadow-xl'` → `'shadow-flota'`;
  - `problemasDeEstilo('bg-lima text-white')` no está vacío;
  - `problemasDeEstilo('bg-carbon text-white')` está vacío;
  - `problemasDeEstilo("transition={{ repeat: Infinity }}")` no está vacío.
- [ ] **Paso 2:** FALLA.
- [ ] **Paso 3:** implementar.
- [ ] **Paso 4:** en `src/estilo.test.ts`, agregar una prueba por archivo de pantalla: `test('<archivo> no tiene estilo antiguo')`, que lee el archivo y verifica que `problemasDeEstilo` devuelve `[]`.
  - Lista de archivos: todos los `.tsx` de `src` salvo `src/mobile`, `src/context` y `src/main.tsx`.
  - Esperado: estas pruebas FALLAN ahora; cada tarea siguiente pone en verde las suyas.
  - Para no bloquear `task-done`, las de archivos aún no migrados se marcan con `{ todo: 'Tarea N' }`, y cada tarea quita el `todo` de sus archivos.
- [ ] **Paso 5:** `tsc` en 0 y suite en verde (con `todo`).
- [ ] **Paso 6:** commit `feat(estilo): migrador de colores y regla de estilo antiguo`.

### Task 4: Marco de la app (login, barra lateral, encabezado, comunes)

**Archivos:**
- Modificar:
  - `src/App.tsx` (incluye `EstadoDatosView`: el estado de carga usa `Esqueleto`);
  - `src/components/common/{Sidebar,Header,WindowControls,PinGate,NeoSelect,NeoDatePicker,NeoTimePicker,MascotBadge,AvatarModal,AvatarCropper,ResizableSplit}.tsx`;
  - `src/components/login/LoginView.tsx`.

- [ ] **Paso 1:** quitar el `todo` de estos archivos en `src/estilo.test.ts` y correr. Esperado: FALLAN.
- [ ] **Paso 2:** captura "antes" de login, de la barra lateral y del encabezado.
- [ ] **Paso 3:** `node scripts/estilo/migrar.mjs` sobre cada archivo. Luego repaso a mano:
  - **Barra lateral:** fondo blanco; el elemento activo es una píldora `carbon` con texto blanco; los demás, `tinta-suave`.
  - **Encabezado:** fondo `fondo`; el título en `font-display carbon`; las píldoras de turno usan `lima` (abierta) y `rosa` (abrir), con texto `carbon`.
  - **Login:** tarjeta blanca `rounded-ventana` sobre `fondo` con acentos pastel; el botón "Entrar" es una píldora `carbon`; los campos son blancos `rounded-campo` con `focus:border-teal`.
  - **Campana de alertas:** se quita su sacudida infinita.
  - **Botones:** se envuelven con `Burbuja` (`tipo="boton"`). Las ventanas usan `animVentana`.
- [ ] **Paso 4:** pruebas verdes y `tsc` en 0. Captura "después": nada cambió de lugar.
- [ ] **Paso 5:** commit `feat(estilo): marco, login y componentes comunes`.

### Task 5: Caja

**Archivos:** `src/components/caja/CajaView.tsx`, `src/components/common/TurnoModal.tsx`

- [ ] **Paso 1:** quitar los `todo` y correr. Esperado: FALLAN.
- [ ] **Paso 2:** captura "antes": caja vacía, caja con 2 productos en el ticket y modal de turno.
- [ ] **Paso 3:** migrar y repasar:
  - **Tarjetas de producto:** blancas `rounded-tarjeta` con `Burbuja tipo="tarjeta"`.
  - **Categorías:** píldoras `nube`; la seleccionada, `carbon`.
  - **Cobrar:** píldora `carbon` grande.
  - **Métodos de pago:** píldoras pastel.
  - Los `input` (buscador, lector, montos) **no** se envuelven en `Burbuja`.
- [ ] **Paso 4:** prueba manual por CDP:
  - abrir turno;
  - escribir en el buscador y agregar con Enter;
  - cobrar en efectivo.
  
  Esperado: igual que antes. La venta queda registrada una sola vez y el foco sigue en el buscador.
- [ ] **Paso 5:** verde y `tsc` en 0. Captura "después".
- [ ] **Paso 6:** commit `feat(estilo): caja`.

### Task 6: Inventario

**Archivos:** `src/components/inventario/{InventarioView,NuevoProductoModal}.tsx`, `src/components/common/EmailAlertModal.tsx`

- [ ] Mismos pasos que la Tarea 5. En "antes" y "después": lista de inventario, modal de nuevo producto y alerta de stock bajo.
- [ ] Colores de estado del stock:
  - óptimo: `lima`;
  - alerta: `mantequilla`;
  - agotado: `rosa`, con texto `error`.
- [ ] Commit `feat(estilo): inventario`.

### Task 7: Agenda y clientes

**Archivos:** `src/components/agenda/AgendaView.tsx`, `src/components/clientes/ClientesView.tsx`

- [ ] Mismos pasos. Las citas usan los colores de `DashboardSection` de Nuno-Baños:
  - en curso o baño: `lima`;
  - por confirmar: `mantequilla`;
  - pendiente: `lavanda`;
  - cancelada: `rosa`.
- [ ] Commit `feat(estilo): agenda y clientes`.

### Task 8: Fiados, administración y limpieza

**Archivos:** `src/components/fiados/FiadosView.tsx`, `src/components/admin/AdminView.tsx`, `src/index.css`

- [ ] Mismos pasos. Fiados usa `rosa` como color de sección.
- [ ] En `src/estilo.test.ts` no queda ningún `todo`.
- [ ] En `index.css`, quitar los overrides del estilo anterior:
  - `[class*="shadow-["]`;
  - `.border-2`, `.border-[3px]` y similares;
  - `.neo-btn`;
  - `--nuno-frame` y los colores `--color-*` antiguos.
- [ ] Hacer capturas de todas las pantallas otra vez, para ver que nada se rompió al quitar los overrides.
- [ ] Commit `feat(estilo): fiados, administración y limpieza`.

### Task 9: Verificación final e instalador

- [ ] `npx tsc --noEmit` da 0 y `npm run -s test:db` queda todo verde, sin ningún `todo`.
- [ ] Al buscar `#006a61|#0e1c2e|neo-shadow|border-\[3px\]|fonts.googleapis` en `src` (sin `src/mobile`) e `index.html`, no aparece nada.
- [ ] Compilar el instalador fuera del Escritorio, con `--config.directories.output` en `%TEMP%\nuno-dist`.
- [ ] Abrir el `win-unpacked` con `--user-data-dir` propio, `NUNO_DATOS_DIR` temporal y el proxy de red cortado: `--proxy-server=127.0.0.1:9`. Captura: los íconos y las letras se ven.
- [ ] Copiar el instalador a `C:\Users\ADMIN\Desktop\nuno-pet-shop\instalador\`.
- [ ] Commit `chore(estilo): verificación final`.

---

## Capturas (procedimiento para todas las tareas)

Sin ventanas de diálogo ni teclado simulado:

1. Abrir `node_modules/.bin/electron .`, con `NUNO_DATOS_DIR` temporal, `--user-data-dir` temporal propio y `--remote-debugging-port=9223`.
2. Llevar la app a cada pantalla por CDP, con `Runtime.evaluate`: iniciar sesión con `mileadmin`/`0112` y usar `setActiveTab`. Para llegar a esas funciones, buscar el contexto en el árbol de React desde `root[__reactContainer$].stateNode.current`.
3. Guardar la imagen con `Page.captureScreenshot`.

Nunca se usa SendKeys ni AppActivate.
