package com.noonari.ai;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Noonari AI — Har Insaan Ke Liye AI
 * Lightweight native Android wrapper (Android 7.0 / API 24 through Android 17 / API 37).
 * API keys are NEVER stored in this app; all AI requests go through the configured HTTPS backend.
 */
public class MainActivity extends Activity implements VoiceHelper.Listener {
    private static final String PREFS_NAME = "noonari_prefs";
    private static final String PREF_SERVER_URL = "server_url";
    private static final int REQUEST_AUDIO_PERMISSION = 3001;

    private FrameLayout rootLayout;
    private WebView webView;
    private VoiceHelper voiceHelper;
    private SharedPreferences prefs;
    private ExecutorService networkExecutor;
    private String pendingVoiceLocale = null;
    private OnBackInvokedCallback backInvokedCallback;

    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        networkExecutor = Executors.newFixedThreadPool(3);
        voiceHelper = new VoiceHelper(this, this);

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.parseColor("#0B1220"));

        // Edge-to-edge safe inset handling for Android 7.0 through Android 17 (including IME & cutouts)
        rootLayout.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else {
                v.setPadding(
                        insets.getSystemWindowInsetLeft(),
                        insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(),
                        insets.getSystemWindowInsetBottom()
                );
            }
            return insets;
        });

        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.setBackgroundColor(Color.parseColor("#0B1220"));
        webView.addJavascriptInterface(new NoonariBridge(), "NoonariNative");

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> filePathCallback, FileChooserParams fileChooserParams) {
                // Handled directly via DocumentHelper.openPicker()
                filePathCallback.onReceiveValue(null);
                DocumentHelper.openPicker(MainActivity.this);
                return true;
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme();
                if ("file".equals(scheme)) return false;
                try {
                    Intent external = new Intent(Intent.ACTION_VIEW, uri);
                    startActivity(external);
                } catch (Exception ignored) {}
                return true;
            }
        });

        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));
        setContentView(rootLayout);

        registerPredictiveBack();
        applySystemBarTheme(false);
        webView.loadUrl("file:///android_asset/index.html");
    }

    /**
     * Registers Predictive Back callback required on Android 16 (API 36) and Android 17 (API 37),
     * where Activity.onBackPressed() is no longer invoked by default.
     */
    private void registerPredictiveBack() {
        if (Build.VERSION.SDK_INT >= 33) {
            backInvokedCallback = () -> {
                if (webView == null) {
                    finish();
                    return;
                }
                webView.evaluateJavascript(
                        "(window.__noonariBackPressed && window.__noonariBackPressed()) ? 'handled' : 'exit'",
                        result -> {
                            if (!"\"handled\"".equals(result)) {
                                finish();
                            }
                        }
                );
            };
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    OnBackInvokedDispatcher.PRIORITY_DEFAULT,
                    backInvokedCallback
            );
        }
    }

    private void applySystemBarTheme(boolean light) {
        int color = Color.parseColor(light ? "#F3F7FA" : "#0B1220");
        Window window = getWindow();
        if (rootLayout != null) {
            rootLayout.setBackgroundColor(color);
        }
        // On Android 15–17 edge-to-edge is enforced; rootLayout background paints behind transparent bars.
        if (Build.VERSION.SDK_INT < 35) {
            window.setStatusBarColor(color);
            window.setNavigationBarColor(color);
        }
        if (webView != null) {
            webView.setBackgroundColor(color);
        }
        View decor = window.getDecorView();
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController ctrl = window.getInsetsController();
            if (ctrl != null) {
                int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                ctrl.setSystemBarsAppearance(light ? mask : 0, mask);
            }
        } else {
            int flags = decor.getSystemUiVisibility();
            if (light) {
                flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            } else {
                flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= 26) flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            }
            decor.setSystemUiVisibility(flags);
        }
    }

    private void evalJs(String js) {
        if (webView == null) return;
        runOnUiThread(() -> webView.evaluateJavascript(js, null));
    }

    private static String q(String value) {
        return JSONObject.quote(value == null ? "" : value);
    }

    private boolean isAllowedBackendUrl(String urlStr) {
        if (urlStr == null) return false;
        String lower = urlStr.toLowerCase(Locale.ROOT);
        return lower.startsWith("https://")
                || lower.startsWith("http://localhost")
                || lower.startsWith("http://127.0.0.1")
                || lower.startsWith("http://10.0.2.2");
    }

    // VoiceHelper.Listener callbacks
    @Override
    public void onVoicePartial(String text) {
        evalJs("window.__noonariVoicePartial && window.__noonariVoicePartial(" + q(text) + ")");
    }

    @Override
    public void onVoiceResult(String text) {
        evalJs("window.__noonariVoiceResult && window.__noonariVoiceResult(" + q(text) + ")");
    }

    @Override
    public void onVoiceError(String message) {
        evalJs("window.__noonariVoiceError && window.__noonariVoiceError(" + q(message) + ")");
    }

    @Override
    public void onTtsDone() {
        evalJs("window.__noonariTtsDone && window.__noonariTtsDone()");
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_AUDIO_PERMISSION) {
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                String loc = pendingVoiceLocale != null ? pendingVoiceLocale : "ur-PK";
                pendingVoiceLocale = null;
                voiceHelper.startListening(loc);
            } else {
                pendingVoiceLocale = null;
                onVoiceError("Voice input ke liye Microphone permission zaroori hai.");
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == DocumentHelper.REQUEST_CODE_PICK_DOC) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                DocumentHelper.processPickedUri(this, data.getData(), new DocumentHelper.Callback() {
                    @Override
                    public void onDocumentReady(String jsonPayload) {
                        evalJs("window.__noonariDocumentPicked && window.__noonariDocumentPicked(" + q(jsonPayload) + ", '')");
                    }

                    @Override
                    public void onDocumentError(String errorMessage) {
                        evalJs("window.__noonariDocumentPicked && window.__noonariDocumentPicked('', " + q(errorMessage) + ")");
                    }
                });
            }
        } else if (requestCode == VoiceHelper.REQUEST_CODE_SPEECH_DIALOG) {
            voiceHelper.handleDialogResult(resultCode, data);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onStop() {
        // Respect Android 17 background audio hardening by stopping active voice/TTS when backgrounded
        if (voiceHelper != null) {
            voiceHelper.stopSpeaking();
            voiceHelper.stopListening();
        }
        super.onStop();
    }

    @Override
    @SuppressWarnings("deprecation")
    @SuppressLint("GestureBackNavigation")
    public void onBackPressed() {
        // Fallback for Android 7.0–12 (API 24–32)
        if (webView != null) {
            webView.evaluateJavascript(
                    "(window.__noonariBackPressed && window.__noonariBackPressed()) ? 'handled' : 'exit'",
                    result -> {
                        if (!"\"handled\"".equals(result)) {
                            MainActivity.super.onBackPressed();
                        }
                    }
            );
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 33 && backInvokedCallback != null) {
            try {
                getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backInvokedCallback);
            } catch (Exception ignored) {}
            backInvokedCallback = null;
        }
        if (voiceHelper != null) voiceHelper.release();
        if (networkExecutor != null) networkExecutor.shutdownNow();
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    public class NoonariBridge {
        @JavascriptInterface
        public String getServerUrl() {
            String saved = prefs.getString(PREF_SERVER_URL, "");
            if (saved != null && !saved.isEmpty()) return saved;
            return BuildConfig.DEFAULT_BACKEND_URL;
        }

        @JavascriptInterface
        public void setServerUrl(String url) {
            String clean = url == null ? "" : url.trim();
            if (clean.isEmpty() || isAllowedBackendUrl(clean)) {
                prefs.edit().putString(PREF_SERVER_URL, clean).apply();
            }
        }

        @JavascriptInterface
        public void setTheme(String mode) {
            boolean light = "light".equals(mode);
            runOnUiThread(() -> applySystemBarTheme(light));
        }

        @JavascriptInterface
        public void copyText(String text) {
            runOnUiThread(() -> {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null) {
                    cm.setPrimaryClip(ClipData.newPlainText("Noonari AI", text == null ? "" : text));
                }
            });
        }

        @JavascriptInterface
        public void shareText(String title, String text) {
            runOnUiThread(() -> {
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType("text/plain");
                send.putExtra(Intent.EXTRA_SUBJECT, title == null ? "Noonari AI" : title);
                send.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
                startActivity(Intent.createChooser(send, "Share via"));
            });
        }

        @JavascriptInterface
        public void pickDocument() {
            runOnUiThread(() -> DocumentHelper.openPicker(MainActivity.this));
        }

        @JavascriptInterface
        public void startVoiceInput(String locale) {
            runOnUiThread(() -> {
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                    pendingVoiceLocale = locale;
                    requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_AUDIO_PERMISSION);
                    return;
                }
                voiceHelper.startListening(locale);
            });
        }

        @JavascriptInterface
        public void stopVoiceInput() {
            runOnUiThread(() -> voiceHelper.stopListening());
        }

        @JavascriptInterface
        public void speakText(String text, String locale, float rate) {
            runOnUiThread(() -> voiceHelper.speak(text, locale, rate));
        }

        @JavascriptInterface
        public void stopSpeaking() {
            runOnUiThread(() -> voiceHelper.stopSpeaking());
        }

        @JavascriptInterface
        public void apiRequest(String reqId, String method, String urlStr, String jsonBody, String accessToken) {
            if (!isAllowedBackendUrl(urlStr)) {
                evalJs("window.__noonariApiCallback(" + q(reqId) + ", false, 0, '', " + q("Security ke liye sirf HTTPS backend URL allowed hai.") + ")");
                return;
            }
            networkExecutor.execute(() -> {
                HttpURLConnection conn = null;
                try {
                    URL url = new URL(urlStr);
                    conn = (HttpURLConnection) url.openConnection();
                    conn.setRequestMethod(method == null ? "GET" : method.toUpperCase(Locale.ROOT));
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(60000);
                    conn.setRequestProperty("Accept", "application/json");
                    if (accessToken != null && !accessToken.trim().isEmpty()) {
                        conn.setRequestProperty("Authorization", "Bearer " + accessToken.trim());
                    }
                    if ("POST".equalsIgnoreCase(method) && jsonBody != null && !jsonBody.isEmpty()) {
                        conn.setDoOutput(true);
                        conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                        byte[] payload = jsonBody.getBytes(StandardCharsets.UTF_8);
                        conn.setFixedLengthStreamingMode(payload.length);
                        try (OutputStream os = conn.getOutputStream()) {
                            os.write(payload);
                        }
                    }
                    int status = conn.getResponseCode();
                    InputStream stream = (status >= 200 && status < 400) ? conn.getInputStream() : conn.getErrorStream();
                    StringBuilder sb = new StringBuilder();
                    if (stream != null) {
                        try (BufferedReader br = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
                            String line;
                            while ((line = br.readLine()) != null) {
                                sb.append(line).append('\n');
                            }
                        }
                    }
                    boolean ok = status >= 200 && status < 300;
                    evalJs("window.__noonariApiCallback(" + q(reqId) + ", " + ok + ", " + status + ", " + q(sb.toString()) + ", '')");
                } catch (Exception e) {
                    String msg = e.getMessage() == null ? "Network error" : e.getMessage();
                    evalJs("window.__noonariApiCallback(" + q(reqId) + ", false, 0, '', " + q(msg) + ")");
                } finally {
                    if (conn != null) conn.disconnect();
                }
            });
        }
    }
}
