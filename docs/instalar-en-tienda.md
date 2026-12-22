# Pasar la tienda a la 2.0

La 2.0 usa **los mismos datos** que la versión que ya tienes: no hay que exportar ni importar nada.

1. **Haz una copia.** En la versión de hoy: *Administración → Copia de seguridad → Guardar copia*. Guárdala en una USB.
2. **Cierra** la versión de hoy (las dos no pueden estar abiertas a la vez).
3. Descomprime el `.zip` de la 2.0 en una carpeta fija, por ejemplo `C:\NUNO`, y abre **NUNO-Pet-Shop.exe**.
   Windows puede decir que no lo conoce: *Más información → Ejecutar de todas formas*.
4. Revisa productos, clientes, ventas y fiados. En *Administración* mira que siga elegida la impresora y la carpeta de copias.
5. Para dejarlo a mano: clic derecho en `NUNO-Pet-Shop.exe` → *Mostrar más opciones → Enviar a → Escritorio*.

Si dice que falta **WebView2** (casi todos los Windows ya lo traen), toca *Aceptar*: abre la página gratis de Microsoft.

## Para volver a la anterior

Cierra la 2.0 y abre la 1.1.0: sirve con los mismos datos.


## Dónde quedan los datos

`C:\Users\<usuario>\AppData\Roaming\nuno-pet-shop\datos\`

- `nuno.db`: la base de datos. `imagenes\`: fotos.
- `antes-de-importar-…\`: lo que había justo antes de recuperar una copia.

## Recomendación

En *Administración → Copias en Google Drive* conecta la cuenta de Google del negocio (la guía sale ahí mismo y está en
[google-drive.md](google-drive.md)). Se sube una copia cada día y otra al cerrar la caja. También puedes elegir una
carpeta, por ejemplo una USB. No compartas esas copias: traen los datos de los clientes y los PIN.
