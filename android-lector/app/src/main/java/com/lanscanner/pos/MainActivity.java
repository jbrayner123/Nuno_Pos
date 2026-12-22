package com.lanscanner.pos;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Display;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

public class MainActivity extends AppCompatActivity {

    private WebView webView;
    private FrameLayout rootLayout;
    private static final String PAGINA = "file:///android_asset/index.html";
    // Algunos celulares (ColorOS, MIUI…) matan el navegador interno en segundo plano y la app
    // queda en blanco. Se revisa al volver y, si la página no responde, se vuelve a crear.
    private final Handler revisor = new Handler(Looper.getMainLooper());
    private int revision = 0;
    private static final int CAMERA_PERMISSION_REQUEST = 101;
    private PermissionRequest pendingPermissionRequest = null;

    // Insets actuales del sistema (en px CSS) que se inyectan en la WebView
    private float insetTop = 0f, insetBottom = 0f, insetLeft = 0f, insetRight = 0f;

    // Selector de imágenes para "Leer desde galería"
    private ValueCallback<Uri[]> filePathCallback = null;
    private final ActivityResultLauncher<Intent> fileChooserLauncher =
            registerForActivityResult(new ActivityResultContracts.StartActivityForResult(), result -> {
                if (filePathCallback == null) return;
                Uri[] uris = WebChromeClient.FileChooserParams.parseResult(result.getResultCode(), result.getData());
                filePathCallback.onReceiveValue(uris);
                filePathCallback = null;
            });

    /** Direcciones privadas (192.168.x, 10.x, 172.16-31.x) o este mismo celular (cable USB). */
    private static boolean esDeLaTienda(String host) {
        if (host == null) return false;
        return host.equals("localhost") || host.equals("127.0.0.1")
            || host.matches("192\\.168\\.\\d{1,3}\\.\\d{1,3}")
            || host.matches("10\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}")
            || host.matches("172\\.(1[6-9]|2\\d|3[01])\\.\\d{1,3}\\.\\d{1,3}");
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Mantener pantalla encendida permanentemente durante el turno de caja
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        // Borde a borde con barras del sistema VISIBLES y transparentes.
        // La interfaz web respeta las safe areas mediante variables CSS.
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().setStatusBarContrastEnforced(false);
            getWindow().setNavigationBarContrastEnforced(false);
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            getWindow().getAttributes().layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }

        // Cabecera oscura => iconos claros arriba; sheet blanco abajo => iconos oscuros
        setSystemBarAppearance(false, true);

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(0xFF0E1C2E);

        crearWebView();

        // Insets de barras + notch => variables CSS. Con teclado abierto, la WebView se reduce.
        ViewCompat.setOnApplyWindowInsetsListener(rootLayout, (view, windowInsets) -> {
            Insets bars = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            Insets ime = windowInsets.getInsets(WindowInsetsCompat.Type.ime());
            boolean imeVisible = windowInsets.isVisible(WindowInsetsCompat.Type.ime());

            float density = getResources().getDisplayMetrics().density;
            insetTop = bars.top / density;
            insetBottom = imeVisible ? 0f : bars.bottom / density;
            insetLeft = bars.left / density;
            insetRight = bars.right / density;

            view.setPadding(0, 0, 0, imeVisible ? ime.bottom : 0);
            injectSafeAreaInsets();
            return WindowInsetsCompat.CONSUMED;
        });

        setContentView(rootLayout);

        // Animaciones a la tasa de refresco nativa de la pantalla (90/120/144 Hz)
        requestHighestRefreshRate();
        checkAndRequestCameraPermission();

        // Cargar la interfaz empaquetada localmente en assets
        webView.loadUrl(PAGINA);
        revisarPagina(8000);
    }

    /** Crea la WebView (también para reemplazar una que el sistema mató). */
    private void crearWebView() {
        if (webView != null) {
            rootLayout.removeView(webView);
            try {
                webView.destroy();
            } catch (Exception ignored) {
            }
        }
        webView = new WebView(this);
        webView.setBackgroundColor(0xFF0E1C2E);
        FrameLayout.LayoutParams layoutParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        );
        rootLayout.addView(webView, 0, layoutParams);
        if (Build.VERSION.SDK_INT >= 35) {
            webView.setRequestedFrameRate(View.REQUESTED_FRAME_RATE_CATEGORY_HIGH);
        }
        setupWebView();
    }

    /** Vuelve a crear la WebView y carga la página otra vez. */
    private void recargarTodo() {
        crearWebView();
        webView.loadUrl(PAGINA);
        ViewCompat.requestApplyInsets(rootLayout);
        revisarPagina(8000);
    }

    /**
     * Pregunta a la página si está viva (tiene su pantalla puesta). Si no contesta
     * en el tiempo dado, o está vacía, se recarga todo.
     */
    private void revisarPagina(long esperaMs) {
        if (webView == null) return;
        final int esta = ++revision;
        final boolean[] contesto = {false};
        try {
            webView.evaluateJavascript(
                    "(function(){return document.body && document.body.children.length > 0 && document.readyState !== 'loading' ? 'ok' : 'vacia';})()",
                    valor -> {
                        if (esta != revision) return;
                        if (valor != null && valor.contains("ok")) contesto[0] = true;
                        else if (valor != null && valor.contains("vacia")) return; // aún cargando: se espera
                    });
        } catch (Exception ignored) {
        }
        revisor.postDelayed(() -> {
            if (esta != revision || isFinishing()) return;
            if (!contesto[0]) {
                // Segunda pregunta antes de recargar, por si solo estaba cargando
                final boolean[] segunda = {false};
                try {
                    webView.evaluateJavascript("(function(){return document.body && document.body.children.length > 0 ? 'ok' : 'vacia';})()",
                            valor -> { if (valor != null && valor.contains("ok")) segunda[0] = true; });
                } catch (Exception ignored) {
                }
                revisor.postDelayed(() -> {
                    if (esta == revision && !isFinishing() && !segunda[0]) recargarTodo();
                }, 1500);
            }
        }, esperaMs);
    }

    /**
     * Muchos fabricantes limitan las apps a 60 Hz si no piden otra cosa.
     * Selecciona el modo de pantalla con mayor refresco a la resolución actual.
     */
    private void requestHighestRefreshRate() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        try {
            Display display = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? getDisplay()
                    : getWindowManager().getDefaultDisplay();
            if (display == null) return;

            Display.Mode current = display.getMode();
            Display.Mode best = current;
            for (Display.Mode mode : display.getSupportedModes()) {
                boolean sameResolution = mode.getPhysicalWidth() == current.getPhysicalWidth()
                        && mode.getPhysicalHeight() == current.getPhysicalHeight();
                if (sameResolution && mode.getRefreshRate() > best.getRefreshRate()) {
                    best = mode;
                }
            }

            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.preferredDisplayModeId = best.getModeId();
            lp.preferredRefreshRate = best.getRefreshRate();
            getWindow().setAttributes(lp);
        } catch (Exception ignored) {
        }
    }

    /** Ajusta el contraste de iconos de las barras del sistema (true = iconos oscuros). */
    private void setSystemBarAppearance(boolean darkStatusIcons, boolean darkNavIcons) {
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.show(WindowInsetsCompat.Type.systemBars());
        controller.setAppearanceLightStatusBars(darkStatusIcons);
        controller.setAppearanceLightNavigationBars(darkNavIcons);
    }

    /** Publica los insets como variables CSS --native-safe-* en el documento. */
    private void injectSafeAreaInsets() {
        if (webView == null) return;
        String js = "(function(){var s=document.documentElement.style;"
                + "s.setProperty('--native-safe-top','" + insetTop + "px');"
                + "s.setProperty('--native-safe-bottom','" + insetBottom + "px');"
                + "s.setProperty('--native-safe-left','" + insetLeft + "px');"
                + "s.setProperty('--native-safe-right','" + insetRight + "px');})();";
        webView.evaluateJavascript(js, null);
    }

    /** Puente JS: window.NativeUI.setSystemBars(darkStatusIcons, darkNavIcons) */
    private class NativeUIBridge {
        @JavascriptInterface
        public void setSystemBars(final boolean darkStatusIcons, final boolean darkNavIcons) {
            runOnUiThread(() -> setSystemBarAppearance(darkStatusIcons, darkNavIcons));
        }
    }

    private void setupWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setDatabaseEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.addJavascriptInterface(new NativeUIBridge(), "NativeUI");

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                // Auto-conceder permiso de cámara a getUserMedia / WebRTC
                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.CAMERA)
                        == PackageManager.PERMISSION_GRANTED) {
                    request.grant(request.getResources());
                } else {
                    pendingPermissionRequest = request;
                    ActivityCompat.requestPermissions(MainActivity.this,
                            new String[]{Manifest.permission.CAMERA}, CAMERA_PERMISSION_REQUEST);
                }
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    fileChooserLauncher.launch(params.createIntent());
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
                return true;
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedSslError(WebView view, SslErrorHandler handler, SslError error) {
                // El certificado propio de la caja solo se acepta en la red de la tienda o por cable.
                // En Internet el certificado tiene que ser de verdad.
                Uri direccion = Uri.parse(error.getUrl() == null ? "" : error.getUrl());
                if (esDeLaTienda(direccion.getHost())) handler.proceed();
                else handler.cancel();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                injectSafeAreaInsets();
            }

            // El sistema mató el proceso que dibuja la página (pasa en segundo plano en algunos
            // celulares): sin esto la app queda en azul. Se crea otra WebView y se carga de nuevo.
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view != webView) return true;
                runOnUiThread(MainActivity.this::recargarTodo);
                return true;
            }
        });
    }

    private void checkAndRequestCameraPermission() {
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA)
                != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(this,
                    new String[]{Manifest.permission.CAMERA}, CAMERA_PERMISSION_REQUEST);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == CAMERA_PERMISSION_REQUEST) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                if (pendingPermissionRequest != null) {
                    pendingPermissionRequest.grant(pendingPermissionRequest.getResources());
                    pendingPermissionRequest = null;
                }
                webView.reload();
            }
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) {
            webView.evaluateJavascript("if (window.onAppBackground) { window.onAppBackground(); }", null);
            webView.onPause();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        requestHighestRefreshRate();
        if (webView != null) {
            webView.onResume();
            webView.evaluateJavascript("if (window.onAppForeground) { window.onAppForeground(); }", null);
            revisarPagina(2500);
        }
    }

    @Override
    protected void onDestroy() {
        revisor.removeCallbacksAndMessages(null);
        if (webView != null) {
            webView.evaluateJavascript("if (window.onAppBackground) { window.onAppBackground(); }", null);
            webView.destroy();
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
