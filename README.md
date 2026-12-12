# NUNO Pet Shop

Aplicación de escritorio (Windows) para la tienda: caja, inventario, agenda, clientes, fiados y administración.
Hecha con React, Tailwind y Electron. Los datos se guardan en una base SQLite **local**: cada computador
crea la suya, así que puedes probar y borrar sin afectar los datos de nadie.

## Empezar

Necesitas [Git](https://git-scm.com) y [Node.js 24](https://nodejs.org).

```powershell
git clone https://github.com/jbrayner123/Nuno_Pos.git
cd Nuno_Pos
npm install --legacy-peer-deps
npm run electron:dev
```

La primera vez tarda un poco más, porque descarga Electron (necesita internet).

Usa la ventana de NUNO que se abre. En el navegador (`localhost:3000`) solo sale un aviso, porque ahí no hay base de datos.

Si tienes instalada la app de NUNO, ciérrala antes: solo puede haber una abierta a la vez y las dos usan los mismos datos.

Usuarios iniciales: `mileadmin` y `katheadmin`, con PIN de 4 números (pídelo al equipo).

## Trabajar sin pisarnos

La rama común es `desarrollo`. Cada persona trabaja en la suya:

```powershell
git switch desarrollo
git pull
git switch -c diseno
```

Para guardar y subir tu trabajo:

```powershell
git add -A
git commit -m "Describe el cambio"
git push -u origin diseno
```

Luego abre un *pull request* hacia `desarrollo` en GitHub.

| Quién | Carpetas |
|---|---|
| Diseño | `src/components`, `src/index.css`, `src/App.tsx` |
| Base de datos | `electron`, `src/services`, `src/context` |

## Diseño: en qué va

El objetivo es que la app tenga el mismo estilo que Nuno-Baños, sin mover botones ni cambiar funciones.

- Diseño aprobado: [docs/superpowers/specs/2026-12-11-diseno-familia-nuno-design.md](docs/superpowers/specs/2026-12-11-diseno-familia-nuno-design.md)
- Plan por tareas: [docs/superpowers/plans/2026-12-11-diseno-familia-nuno.md](docs/superpowers/plans/2026-12-11-diseno-familia-nuno.md)

Listas las tareas 1 a 3: colores, letras e íconos locales, botón burbuja y un script que cambia los colores viejos.
Faltan las tareas 4 a 9: pasar cada pantalla al nuevo estilo.

## Comprobar antes de subir

```powershell
npm run lint
npm run test:db
```

## Dónde están los datos

En `%APPDATA%\nuno-pet-shop`. Para empezar de cero, cierra la app y borra esa carpeta completa (no se puede deshacer).

**No subas** copias de seguridad, bases de datos ni archivos `.env`: pueden tener datos de clientes o claves.

Para instalar en la tienda: [docs/instalar-en-tienda.md](docs/instalar-en-tienda.md)
