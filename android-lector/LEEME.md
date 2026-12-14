# NUNO Lector (app Android)

App del celular que lee códigos de barras con la cámara y los manda a la caja.
Es una WebView: las pantallas son las mismas de `electron/lector/web` (las que sirve la caja),
y se copian solas a `app/src/main/assets` al armar el APK.

## Armar el APK

Requiere Android SDK (API 35) y Java 17.

```
echo "sdk.dir=/ruta/al/android-sdk" > local.properties
gradle assembleRelease
```

El APK queda en `app/build/outputs/apk/release/app-release.apk`.

Nota: se firma con la llave de pruebas (debug) del computador donde se arma.
Si en el celular ya hay una versión firmada en otro computador, hay que desinstalarla primero.
