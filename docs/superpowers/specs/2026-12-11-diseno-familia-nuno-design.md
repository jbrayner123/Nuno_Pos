# Diseño: la app de caja con el mismo estilo que Nuno-Baños

Fecha: 2026-12-11 · Estado: borrador para aprobar

## Intención

NUNO Pet Shop (caja, escritorio, React) y Nuno-Baños (baños y citas, Flutter) deben sentirse
**una sola familia de aplicaciones**. Hoy la caja usa otra línea visual: rosa intenso, verde
`#006a61`, bordes negros gruesos y sombras duras ("neo-brutalista"). Se cambia al lenguaje de
Nuno-Baños, tomando como fuente de verdad `Nuno-Baños/lib/theme/app_theme.dart` y sus widgets.

## Alcance elegido: opción A

Se cambia el **estilo** (colores, letras, formas, sombras, botones, campos, ventanas y
animaciones) y se **mantiene la estructura** de la caja: barra lateral, pantallas y su
distribución, atajos y flujo de cobro.

- **No-objetivos:** barra de navegación flotante, hojas que suben desde abajo, reorganizar
  pantallas, cambiar textos o funciones, tocar `src/mobile`.
- **Anti-objetivos (sería un fracaso aunque "funcione"):**
  - la caja se siente más lenta en el PC de la tienda (i5 de 4.ª generación, 8 GB);
  - se pierde información o un botón cambia de lugar;
  - los íconos o las letras fallan sin internet;
  - el texto queda con poco contraste sobre los pasteles.

## Enfoques considerados

1. **Fichas de diseño + reemplazo guiado + componentes compartidos** (elegido). Se definen los
   colores, radios y sombras como tokens de Tailwind 4 (`@theme`) y se cambian los colores fijos
   de cada pantalla por esos tokens con una tabla de equivalencias. Después se repasa pantalla por
   pantalla a mano, y se crean unos pocos componentes comunes (botón burbuja, tarjeta, píldora,
   campo, ventana). Es rápido y coherente, y cada pantalla se revisa con captura.
2. **Rehacer cada pantalla a mano.** Es más fino, pero mucho más lento y con más riesgo de
   cambiar comportamiento sin querer.
3. **Solo redefinir variables CSS.** Es muy rápido, pero los ~2.000 colores fijos (`#0e1c2e`,
   `#006a61`…) escritos en las clases no cambiarían. Insuficiente.

## Lenguaje visual (copiado de Nuno-Baños)

### Colores

| Token | Valor | Uso |
|---|---|---|
| `fondo` | `#F6F7FB` | fondo de la app |
| `carbon` | `#1C1C1E` | texto principal, botón principal, elemento seleccionado |
| `tinta-suave` | `#6E6E76` | texto secundario, ayudas |
| `blanco` | `#FFFFFF` | tarjetas y campos |
| `nube` | `#E8E9EF` | píldoras grises, separadores, fondos de grupo |
| `lima` | `#A6DCD4` | acento principal (verde-azulado pastel) |
| `lavanda` | `#B8B5E1` | acento secundario |
| `teal` | `#489898` | marca, foco de campos, íconos destacados |
| `rosa` | `#FADADD` | avisos suaves, fiados |
| `mantequilla` | `#F6D066` | alertas de stock, pendientes |
| `error` | `#D9534F` | errores y anular |

Equivalencias para el reemplazo (las más usadas hoy):

- `#0e1c2e` y `#00201d` → `carbon`
- `#006a61`:
  - en botones principales → `carbon`;
  - en títulos, íconos y acentos → `teal`.
- `#86f2e4` → `lima`
- `#fbcfe8` → `rosa`
- `#f8db42` → `mantequilla`
- `#765469` → `tinta-suave`
- `#e5bad3` → `lavanda`
- `#FBFBF9`, `#f5f7fb`, `#f0f3ff`, `#f9f9ff` → `fondo` o `nube`, según si es la página o un grupo
- `#e6e9f0` → `nube`
- `#ba1a1a` → `error`
- `#ffdad6` → `rosa`

### Letras

- **Títulos:** Bricolage Grotesque (500–700), interlineado 1,08, espaciado −2 %.
- **Texto:** Figtree (400–800), interlineado 1,35.
- Los números de dinero y cantidades usan cifras tabulares (`tnum`), como hoy.

### Formas y profundidad

- Radios: tarjeta 32 px, campo 28 px, ventana 36 px, píldoras y botones totalmente redondos.
- Sin bordes negros gruesos. Las tarjetas son blancas sobre `fondo`, sin borde.
- Sombra solo donde algo "flota" (ventanas, menús): suave y difusa. Se eliminan las sombras
  duras `neo-shadow`.
- Campos: fondo blanco, sin borde; al enfocar, borde `teal` de 1,6 px. Si hay error, borde `error`.
- Botón principal: píldora `carbon` con texto blanco. Botón secundario: píldora `nube` o
  blanca con texto `carbon`.
- Seleccionado (pestaña, categoría, día): fondo `carbon` con texto blanco. Las secciones usan
  píldoras de color pastel como en el panel de Nuno-Baños.
- Avisos flotantes: píldora `carbon` con texto blanco.

### Movimiento

- **Toque burbuja** en botones, píldoras y tarjetas que se pueden tocar:
  - al presionar se encoge (0,9 en botones pequeños, 0,97 en tarjetas grandes) en 110 ms;
  - al soltar vuelve con un resorte que rebota (`motion`: rigidez 520, amortiguación 15, masa 1),
    igual que `bubbleSpring`.
- **Ventanas y menús:** aparecen con un fundido y una escala de 0,96 a 1. Al cerrar, lo inverso,
  rápido (≤ 200 ms).
- **Carga:** el "Cargando datos…" pasa a esqueletos con brillo suave, como `skeleton.dart`.
- **Sin** apariciones al hacer scroll ni animaciones que se repiten solas (por ejemplo, la
  campana que se sacude). Nuno-Baños ya las quitó porque distraían y hacían lento el PC.
- Con "reducir movimiento" de Windows activado, no hay rebotes: solo cambios directos.

### Fuentes e íconos sin internet

- Se quita el enlace a Google Fonts de `index.html`.
- Bricolage Grotesque y Figtree se empaquetan desde `Nuno-Baños/assets/google_fonts/*.ttf`.
- Los íconos Material Symbols se empaquetan en local (archivo de fuente dentro de la app), para
  que se vean sin conexión.

## Lo que decide quien construye

- Nombres exactos de los componentes compartidos y dónde viven (`src/components/ui/`).
- En cada uso de `#006a61`, si pasa a `carbon` o a `teal`, siguiendo la regla de arriba.
- Pequeños ajustes de espaciado para que las esquinas redondeadas respiren, sin mover elementos
  de lugar.
- Qué pastel usa cada sección (caja, inventario, agenda, clientes, fiados, administración),
  mientras cada una sea constante en toda la app.

## Cómo se verifica

- Captura de cada pantalla antes y después: login, caja, inventario, agenda, clientes, fiados,
  administración, turno y modales principales. Nada cambia de lugar.
- Con la red desconectada, la app empaquetada muestra bien letras e íconos.
- `npx tsc --noEmit` da 0 errores y las 37 pruebas siguen pasando.
- No quedan restos del estilo anterior. Al buscar `#006a61`, `#0e1c2e`, `neo-shadow` y
  `border-[3px]` en `src` (sin contar `src/mobile`), no aparece ninguno.
- El contraste del texto sobre los pasteles es legible (texto `carbon` sobre pastel; nunca blanco
  sobre pastel).

## Rama

El trabajo va encima de `sqlite-local`. Después se decide si se integra todo junto en `main`.
