package it.larisata.staff;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import com.google.firebase.messaging.FirebaseMessaging;

import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String APP_URL = "https://larisatapescara.it/app?native=1";
    private static final String APP_HOST = "larisatapescara.it";
    static final String PUSH_CHANNEL_ID = "la_risata_bookings";
    private static final String PREFS = "la_risata_staff";
    private static final int NOTIFICATION_PERMISSION_REQUEST = 4201;
    private static volatile MainActivity current;
    private WebView webView;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        current = this;

        Window window = getWindow();
        window.setStatusBarColor(Color.BLACK);
        window.setNavigationBarColor(Color.BLACK);
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.BLACK);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadsImagesAutomatically(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setDisplayZoomControls(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(true);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(webView, false);
        webView.addJavascriptInterface(new StaffBridge(), "LaRisataNative");

        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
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
                } catch (Exception ignored) {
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
                    Toast.makeText(MainActivity.this, "Connessione non disponibile. Controlla Internet e riprova.", Toast.LENGTH_LONG).show();
                }
            }
        });

        setContentView(webView);
        createNotificationChannel();
        initializeFirebaseMessaging();

        if (savedInstanceState == null) {
            webView.loadUrl(APP_URL);
        } else {
            webView.restoreState(savedInstanceState);
        }
    }

    private void initializeFirebaseMessaging() {
        try {
            FirebaseMessaging.getInstance().getToken().addOnCompleteListener(task -> {
                if (!task.isSuccessful() || task.getResult() == null) return;
                saveFcmToken(this, task.getResult());
                dispatchFcmTokenToWeb(task.getResult());
            });
        } catch (IllegalStateException ignored) {
            // Firebase config is added to the Android project when the Firebase project is ready.
        } catch (RuntimeException ignored) {
            // Keep the staff app usable even when push setup is not yet complete.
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
            if (activity.webView == null) return;
            activity.webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('la-risata-native-push-token',{detail:{token:" + tokenJson + "}}));",
                null
            );
        });
    }

    private final class StaffBridge {
        @JavascriptInterface
        public String getFcmToken() {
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
        if (webView != null && webView.canGoBack()) webView.goBack();
        else super.onBackPressed();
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
