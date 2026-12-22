# Instalar la nueva versión en el computador de la tienda

Esta versión guarda todo en una base de datos dentro del mismo computador (SQLite).
No necesita internet. La primera vez que se abre, pasa sola los datos de la versión anterior.

## Antes de empezar

- Cierra NUNO Pet Shop en el computador de la tienda.
- Lleva en una memoria USB el instalador: `NUNO Pet Shop Setup 1.1.0.exe`.

## Pasos

1. **Respaldo con la versión antigua.** Abre la versión que tienes hoy, entra a
   *Administración → Copia de seguridad → Descargar copia* y guarda el archivo `.json`
   en la memoria USB. Cierra la aplicación.
2. **Instala la nueva versión.** Abre `NUNO Pet Shop Setup 1.1.0.exe` y sigue los pasos.
   No hace falta desinstalar la anterior.
3. **Ábrela y revisa los datos.** Verás "Cargando datos…" unos segundos y luego la
   pantalla de entrada. Ahora se entra con **usuario + PIN de 4 números**:
   - Milena: usuario `mileadmin`
   - Katherin: usuario `katheadmin`

   El PIN inicial te lo da quien instala. **Cámbialo apenas entres**, en *Administración → Equipo*.

   Revisa que estén los productos, clientes, ventas y fiados de siempre.
4. **Otras cuentas.** Si hay más empleados (por ejemplo, una cuenta creada antes), no podrán entrar
   hasta tener PIN. Una administradora los edita en *Administración* y les pone un PIN
   de 4 números.
5. **Primer respaldo nuevo.** Entra a *Administración → Copia de seguridad → Guardar copia*
   y guarda el `.zip` en la memoria USB. Ese archivo trae todos los datos **y las fotos**.

## Dónde quedan los datos

`C:\Users\<usuario>\AppData\Roaming\nuno-pet-shop\datos\`

- `nuno.db`: la base de datos.
- `imagenes\`: fotos de productos y de perfil.
- `respaldo-migracion-….json`: copia de lo que había en la versión anterior, guardada al migrar.
- `antes-de-importar-…\`: se crea cada vez que se recupera una copia; guarda los datos que había justo antes.

## Si algo sale mal

- **"No se pudieron cargar los datos"**: pulsa *Reintentar*. Si sigue, reinicia el computador.
- **Para volver a un respaldo**: *Administración → Recuperar desde una copia* y elige el `.zip`
  (o el `.json` antiguo). Los datos actuales se guardan antes en `antes-de-importar-…`.
- La versión anterior no borra nada: sus datos siguen intactos aunque instales la nueva.

## Recomendación

En *Administración → Copias automáticas* elige una carpeta (ojalá la de Google Drive): se hace una copia cada día y otra
al cerrar la caja. No compartas esa carpeta: las copias traen los datos de los clientes y los PIN.
Si el computador se daña, con ese archivo se recupera todo en otro equipo.
