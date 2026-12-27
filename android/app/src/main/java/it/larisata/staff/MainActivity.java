package it.larisata.staff;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import com.google.firebase.FirebaseApp;
import com.google.firebase.messaging.FirebaseMessaging;

import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String TAG = "LaRisataStaff";
    private static final String APP_URL = "https://larisatapescara.it/app?native=1";
    private static final String APP_HOST = "larisatapescara.it";
    static final String PUSH_CHANNEL_ID = "la_risata_bookings";
    private static final String PREFS = "la_risata_staff";
    private static final int NOTIFICATION_PERMISSION_REQUEST = 4201;

    private static volatile MainActivity current;
    private WebView webView;
    private boolean firebaseInitializationAttempted;
    private boolean webViewRestarted;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        current = this;

        Window window = getWindow();
        window.setStatusBarColor(Color.BLACK);
        window.setNavigationBarColor(Color.BLACK);
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

        try {
            createNotificationChannel();
        } catch (RuntimeException error) {
            LaRisataApplication.record(this, "Notification channel initialization failed", error);
        }
        setupWebView();
        new Handler(Looper.getMainLooper()).postDelayed(this::showPreviousCrashReport, 1500);
    }

    private void setupWebView() {
        try {
            setupWebViewInternal();
        } catch (RuntimeException | LinkageError error) {
            LaRisataApplication.record(this, "WebView setup failed", error);
            showBrowserFallback();
        }
    }

    private void setupWebViewInternal() {
        WebView nextWebView = new WebView(this);
        webView = nextWebView;
        nextWebView.setBackgroundColor(Color.BLACK);

        WebSettings settings = nextWebView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setLoadsImagesAutomatically(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(nextWebView, false);
        nextWebView.addJavascriptInterface(new StaffBridge(), "LaRisataNative");
        nextWebView.setWebChromeClient(new WebChromeClient());

        nextWebView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if ("https".equalsIgnoreCase(uri.getScheme()) && host != null &&
                    (APP_HOST.equalsIgnoreCase(host) || host.toLowerCase().endsWith("." + APP_HOST))) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (Exception error) {
                    Log.w(TAG, "Unable to open external link: " + uri, error);
                    Toast.makeText(MainActivity.this, "Link non disponibile", Toast.LENGTH_SHORT).show();
                }
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                String token = getFcmToken(MainActivity.this);
                if (!token.isEmpty()) dispatchFcmTokenToWeb(token);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
                if (request.isForMainFrame()) {
                    Log.e(TAG, "Main page load failed: " + error.getDescription());
                    LaRisataApplication.record(MainActivity.this, "Main page load failed: " + error.getDescription(), null);
                    Toast.makeText(MainActivity.this, "Connessione non disponibile. Controlla Internet e riprova.", Toast.LENGTH_LONG).show();
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                Log.e(TAG, "WebView renderer exited. crashed=" + detail.didCrash()
                    + ", priority=" + detail.rendererPriorityAtExit());
                LaRisataApplication.record(MainActivity.this,
                    "WebView renderer exited. crashed=" + detail.didCrash()
                        + ", priority=" + detail.rendererPriorityAtExit(), null);

                if (view != webView) return true;
                view.setWebChromeClient(null);
                view.setWebViewClient(null);
                view.removeJavascriptInterface("LaRisataNative");
                view.destroy();
                webView = null;

                if (!webViewRestarted && !isFinishing() && !isDestroyed()) {
                    webViewRestarted = true;
                    Toast.makeText(MainActivity.this, "La schermata si sta riavviando. Riprova tra un momento.", Toast.LENGTH_LONG).show();
                    setupWebView();
                } else {
                    Toast.makeText(MainActivity.this, "La schermata non è disponibile. Chiudi e riapri La Risata Staff.", Toast.LENGTH_LONG).show();
                }
                return true;
            }
        });

        setContentView(nextWebView);
        nextWebView.loadUrl(APP_URL);
    }

    private void showPreviousCrashReport() {
        String report = LaRisataApplication.readLastCrash(this);
        if (report.isEmpty() || isFinishing() || isDestroyed()) return;
        new AlertDialog.Builder(this)
            .setTitle("La Risata Staff ha registrato un errore")
            .setMessage(report)
            .setPositiveButton("COPIA DETTAGLI", (dialog, which) -> {
                ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (clipboard != null) {
                    clipboard.setPrimaryClip(ClipData.newPlainText("La Risata Staff crash report", report));
                    Toast.makeText(this, "Dettagli copiati. Incollali qui in chat.", Toast.LENGTH_LONG).show();
                    LaRisataApplication.clearLastCrash(this);
                }
            })
            .setNegativeButton("CHIUDI", (dialog, which) -> dialog.dismiss())
            .show();
    }

    private void showBrowserFallback() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        int padding = (int) (24 * getResources().getDisplayMetrics().density);
        layout.setPadding(padding, padding, padding, padding);
        layout.setBackgroundColor(Color.BLACK);

        TextView title = new TextView(this);
        title.setText("LA RISATA · STAFF");
        title.setTextColor(Color.WHITE);
        title.setTextSize(24);
        title.setGravity(Gravity.CENTER);
        layout.addView(title);

        TextView message = new TextView(this);
        message.setText("La schermata integrata non è disponibile. Puoi continuare ad accedere alla gestione sala dal browser.");
        message.setTextColor(Color.LTGRAY);
        message.setTextSize(16);
        message.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams messageParams = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        messageParams.setMargins(0, padding, 0, padding);
        layout.addView(message, messageParams);

        Button openBrowser = new Button(this);
        openBrowser.setText("APRI GESTIONE STAFF NEL BROWSER");
        openBrowser.setOnClickListener(view -> {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(APP_URL)));
            } catch (RuntimeException error) {
                LaRisataApplication.record(this, "Could not open staff page in browser", error);
                Toast.makeText(this, "Impossibile aprire il browser", Toast.LENGTH_LONG).show();
            }
        });
        layout.addView(openBrowser);
        setContentView(layout);
    }

    private void initializeFirebaseMessagingSafely() {
        if (firebaseInitializationAttempted) return;
        firebaseInitializationAttempted = true;

        try {
            FirebaseApp app = FirebaseApp.initializeApp(getApplicationContext());
            if (app == null) {
                Log.e(TAG, "Firebase default app is not configured; staff web app remains available.");
                return;
            }

            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(this, task -> {
                try {
                    if (!task.isSuccessful() || task.getResult() == null) {
                        Log.e(TAG, "Firebase registration token unavailable.", task.getException());
                        return;
                    }
                    String token = task.getResult();
                    saveFcmToken(MainActivity.this, token);
                    dispatchFcmTokenToWeb(token);
                    Log.i(TAG, "Firebase registration token acquired.");
                } catch (RuntimeException error) {
                    Log.e(TAG, "Unable to process Firebase registration token.", error);
                }
            });
        } catch (RuntimeException | LinkageError error) {
            // A Firebase configuration problem must never close the staff booking app.
            Log.e(TAG, "Firebase initialization failed; staff web app will stay available.", error);
        }
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(
            PUSH_CHANNEL_ID,
            "Nuove prenotazioni",
            NotificationManager.IMPORTANCE_HIGH
        );
        channel.setDescription("Avvisi quando arriva una nuova prenotazione a La Risata.");
        channel.enableVibration(true);
        manager.createNotificationChannel(channel);
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33 &&
            checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFICATION_PERMISSION_REQUEST);
        }
    }

    static void saveFcmToken(Context context, String token) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putString("fcm_token", token).apply();
    }

    static String getFcmToken(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getString("fcm_token", "");
    }

    static void dispatchFcmTokenToWeb(String token) {
        MainActivity activity = current;
        if (activity == null || activity.webView == null || token == null || token.isEmpty()) return;
        final String tokenJson = JSONObject.quote(token);
        activity.runOnUiThread(() -> {
            WebView target = activity.webView;
            if (target == null || activity.isFinishing() || activity.isDestroyed()) return;
            try {
                target.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('la-risata-native-push-token',{detail:{token:" + tokenJson + "}}));",
                    null
                );
            } catch (RuntimeException error) {
                LaRisataApplication.record(activity, "Could not deliver FCM token to WebView", error);
            }
        });
    }

    private final class StaffBridge {
        @JavascriptInterface
        public String getFcmToken() {
            // Start FCM only after the staff area asks for its token, which
            // happens after successful staff authentication. The login screen
            // must remain independent from Firebase initialization.
            runOnUiThread(() -> initializeFirebaseMessagingSafely());
            return MainActivity.getFcmToken(MainActivity.this);
        }

        @JavascriptInterface
        public void requestNotificationPermission() {
            runOnUiThread(() -> requestNotificationPermission());
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        if (webView != null) webView.saveState(outState);
        super.onSaveInstanceState(outState);
    }

    @Override
    public void onBackPressed() {
        try {
            if (webView != null && webView.canGoBack()) webView.goBack();
            else super.onBackPressed();
        } catch (RuntimeException error) {
            LaRisataApplication.record(this, "Back navigation failed", error);
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (current == this) current = null;
        if (webView != null) {
            webView.stopLoading();
            webView.setWebChromeClient(null);
            webView.setWebViewClient(null);
            webView.removeJavascriptInterface("LaRisataNative");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
