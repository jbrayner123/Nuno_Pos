# Copias de seguridad en Google Drive

NUNO sube las copias solo. No hay que instalar Google Drive en el computador.

## Preparación (una sola vez, gratis)

Google necesita saber qué programa es NUNO. Hazlo en un computador, con la cuenta de Google **del negocio** (ojalá con
verificación en dos pasos). Google cambia sus páginas a veces: si un botón se llama distinto, busca el más parecido.

1. **Crea el proyecto.** Abre <https://console.cloud.google.com/projectcreate>. Nombre: `NUNO Copias`. Toca **Crear**.
   No hace falta poner tarjeta.
2. **Activa Google Drive API.** Abre <https://console.cloud.google.com/apis/library/drive.googleapis.com>. Revisa que
   arriba diga `NUNO Copias` y toca **Habilitar**.
3. **Llena los datos del programa.** Abre <https://console.cloud.google.com/auth/overview> y toca **Comenzar**.
   - Nombre de la aplicación: `NUNO Copias`
   - Correo de asistencia: el tuyo
   - Público: **Usuarios externos**
   - Contacto: tu correo
   - Acepta y toca **Crear**. No subas un logo: con logo Google pide una revisión.
4. **Déjalo publicado.** Abre <https://console.cloud.google.com/auth/audience>, toca **Publicar aplicación** y confirma.
   Debe decir **En producción**. Si se queda en "Prueba", Google desconecta NUNO cada 7 días. Esto **no** publica tus copias.
5. **Saca el ID y el secreto.** Abre <https://console.cloud.google.com/auth/clients> y toca **Crear cliente**.
   - Tipo de aplicación: **App de escritorio**
   - Nombre: `Caja`
   - Toca **Crear** y copia el **ID de cliente** y el **secreto del cliente**. El secreto no se vuelve a mostrar.

No mandes esos dos datos por chat ni por correo.

## Conectar la caja

1. En NUNO, entra como administradora: *Administración → Copias en Google Drive → Empezar: ver la guía*.
2. En el paso 6 pega el ID y el secreto y toca **Guardar y seguir**.
3. Se abre tu navegador: elige la cuenta del negocio y toca **Permitir** (o **Continuar**).
4. El navegador dice **¡Listo!** y NUNO sube la primera copia.

## Qué pasa después

- Sube una copia cada día y otra al cerrar la caja, a la carpeta `NUNO Copias`. Quedan las 5 más nuevas de cada computador.
- Sin internet, la copia espera en el computador y sube sola. Si cierras el programa antes de que termine, sube al volver a abrirlo.
- Si pasan 3 días sin subir, o Drive está lleno, sale un aviso arriba en el programa.
- NUNO solo ve los archivos que él creó. No ve el resto de tu Drive ni tu contraseña.
- No compartas la carpeta: las copias traen los datos de los clientes y los PIN.

## Si el computador se daña

1. Instala NUNO en el otro computador y entra como administradora.
2. Pega el mismo ID y secreto, y conecta **la misma cuenta**. Si perdiste el secreto, en *Clientes → Caja* crea uno nuevo;
   tiene que ser en el mismo proyecto, porque con otro proyecto NUNO no ve las copias.
3. Toca **Recuperar desde Drive** y elige la copia que dice "Otro computador".

## Si algo falla

| Dice | Qué hacer |
|---|---|
| Falta activar "Google Drive API" | Paso 2. Espera un par de minutos e intenta otra vez. |
| El ID o el secreto no son correctos | Vuelve a copiarlos (paso 5), sin espacios. |
| Google pide que vuelvas a dar el permiso | Toca **Conectar con Google Drive**. Si pasa cada semana, revisa el paso 4. |
| Google no verificó esta aplicación | Es tu propio programa: **Configuración avanzada → Ir a NUNO Copias**. |
| Tu Google Drive está lleno | Libera espacio o conecta otra cuenta. |

Para quitarle el permiso del todo: <https://myaccount.google.com/permissions>.
