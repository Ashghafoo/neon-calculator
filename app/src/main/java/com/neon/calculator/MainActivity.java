package com.neon.calculator;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.window.BackEvent;
import android.window.OnBackAnimationCallback;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Hosts the neon Calculator interface (bundled in assets, no remote code) and provides
 * the Android features it needs: system palette, insets, clipboard, haptics,
 * exchange rates and handwriting recognition.
 */
public class MainActivity extends Activity {

    private static final String HOME = "file:///android_asset/www/index.html";
    private static final String RATES = "https://open.er-api.com/v6/latest/USD";
    private static final String RATES_CREDIT = "https://www.exchangerate-api.com";

    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private WebView web;
    private InkEngine ink;
    private volatile boolean destroyed;
    private volatile int insetTop, insetBottom, insetLeft, insetRight;
    // Predictive back: registered only while the page has something to go back to.
    private OnBackInvokedCallback backCallback;
    private boolean backRegistered;

    @Override
    @SuppressWarnings("deprecation")
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }

        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.neon_bg));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setVerticalScrollBarEnabled(false);
        web.setHorizontalScrollBarEnabled(false);
        web.setLongClickable(false);
        web.setOnLongClickListener(v -> true);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true); // the page itself never touches the network
        settings.setTextZoom(100);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true; // never navigate away from the bundled page
            }
        });
        ink = new InkEngine(this::script);
        web.addJavascriptInterface(new Bridge(), "NeonAndroid");
        web.setOnApplyWindowInsetsListener((view, insets) -> {
            readInsets(insets);
            pushSystem();
            return insets;
        });
        setContentView(web);
        web.loadUrl(HOME);
    }

    @SuppressWarnings("deprecation")
    private void readInsets(WindowInsets insets) {
        float density = getResources().getDisplayMetrics().density;
        int left, top, right, bottom;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            left = bars.left;
            top = bars.top;
            right = bars.right;
            bottom = bars.bottom;
        } else {
            left = insets.getSystemWindowInsetLeft();
            top = insets.getSystemWindowInsetTop();
            right = insets.getSystemWindowInsetRight();
            bottom = insets.getSystemWindowInsetBottom();
        }
        insetLeft = Math.round(left / density);
        insetTop = Math.round(top / density);
        insetRight = Math.round(right / density);
        insetBottom = Math.round(bottom / density);
    }

    private String hex(int colorRes) {
        return String.format("#%06x", getColor(colorRes) & 0xFFFFFF);
    }

    /**
     * Whether the system colours should tint the app. Other Android 12+ phones always
     * theme from the wallpaper. Samsung has its own "Color palette" switch; there is no
     * public API for it, so this reads the setting One UI keeps and otherwise stays teal.
     */
    private boolean systemColorsOn() {
        if (!"samsung".equalsIgnoreCase(Build.MANUFACTURER)) {
            return true;
        }
        try {
            return Settings.System.getInt(getContentResolver(), "wallpapertheme_state", 0) == 1;
        } catch (SecurityException e) {
            return false;
        }
    }

    /** Dark mode, wallpaper-derived palette (Android 12+) and system bar sizes. */
    private String systemJson() {
        JSONObject info = new JSONObject();
        try {
            int night = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            info.put("dark", night == Configuration.UI_MODE_NIGHT_YES);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                JSONObject p = new JSONObject();
                p.put("a100", hex(android.R.color.system_accent1_100));
                p.put("a200", hex(android.R.color.system_accent1_200));
                p.put("a300", hex(android.R.color.system_accent1_300));
                p.put("a500", hex(android.R.color.system_accent1_500));
                p.put("a600", hex(android.R.color.system_accent1_600));
                p.put("a700", hex(android.R.color.system_accent1_700));
                p.put("a800", hex(android.R.color.system_accent1_800));
                p.put("b200", hex(android.R.color.system_accent2_200));
                p.put("b500", hex(android.R.color.system_accent2_500));
                p.put("b700", hex(android.R.color.system_accent2_700));
                info.put("palette", p);
                info.put("tinted", systemColorsOn());
            } else {
                info.put("palette", JSONObject.NULL);
            }
            JSONObject insets = new JSONObject();
            insets.put("top", insetTop);
            insets.put("bottom", insetBottom);
            insets.put("left", insetLeft);
            insets.put("right", insetRight);
            info.put("insets", insets);
        } catch (JSONException e) {
            return "{}";
        }
        return info.toString();
    }

    private void pushSystem() {
        script("NeonNative.emit('system'," + systemJson() + ")");
    }

    /** Runs a call in the page, from any thread. */
    private void script(String code) {
        runOnUiThread(() -> {
            if (!destroyed) {
                web.evaluateJavascript("window.NeonNative&&" + code, null);
            }
        });
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        web.setBackgroundColor(getColor(R.color.neon_bg));
        pushSystem();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        pushSystem(); // the palette may have changed while we were away
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        web.evaluateJavascript("window.neonBack?(window.neonBack(),true):false", handled -> {
            if (!"true".equals(handled)) {
                moveTaskToBack(true);
            }
        });
    }

    /**
     * Registers (or removes) the predictive back callback. It exists only while the page has
     * something to close or return to; otherwise the system keeps the back-to-home animation
     * and the activity's normal back handling (onBackPressed) runs unchanged.
     */
    private void setBackEnabled(boolean enabled) {
        if (destroyed || Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            return;
        }
        OnBackInvokedDispatcher dispatcher = getOnBackInvokedDispatcher();
        if (enabled && !backRegistered) {
            if (backCallback == null) {
                backCallback = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE
                        ? new ProgressiveBack() : new PlainBack();
            }
            dispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCallback);
            backRegistered = true;
        } else if (!enabled && backRegistered) {
            dispatcher.unregisterOnBackInvokedCallback(backCallback);
            backRegistered = false;
        }
    }

    private void backGesture(String call) {
        web.evaluateJavascript("window.NeonNative&&NeonNative.back." + call, null);
    }

    /** Android 13: the system only tells us when the gesture is committed. */
    @android.annotation.TargetApi(Build.VERSION_CODES.TIRAMISU)
    private final class PlainBack implements OnBackInvokedCallback {
        @Override
        public void onBackInvoked() {
            onBackPressed();
        }
    }

    /** Android 14+: the gesture's progress drives the page's own animation as the finger moves. */
    @android.annotation.TargetApi(Build.VERSION_CODES.UPSIDE_DOWN_CAKE)
    private final class ProgressiveBack implements OnBackAnimationCallback {
        @Override
        public void onBackStarted(BackEvent event) {
            backGesture("start(" + event.getSwipeEdge() + ")");
        }

        @Override
        public void onBackProgressed(BackEvent event) {
            backGesture("progress(" + event.getProgress() + ")");
        }

        @Override
        public void onBackCancelled() {
            backGesture("cancel()");
        }

        @Override
        public void onBackInvoked() {
            backGesture("commit()");
        }
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        ink.close();
        network.shutdownNow();
        web.destroy();
        super.onDestroy();
    }

    private void downloadRates() {
        String body = null;
        String error = null;
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) new URL(RATES).openConnection();
            connection.setConnectTimeout(10000);
            connection.setReadTimeout(10000);
            if (connection.getResponseCode() != 200) {
                throw new IOException("HTTP " + connection.getResponseCode());
            }
            try (InputStream in = connection.getInputStream();
                 ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[4096];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    out.write(buffer, 0, read);
                    if (out.size() > 200_000) {
                        throw new IOException("Response too large");
                    }
                }
                body = new String(out.toByteArray(), StandardCharsets.UTF_8);
            }
        } catch (IOException e) {
            error = "Offline";
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
        script("NeonNative.emit('rates'," + (body == null ? "null" : JSONObject.quote(body)) + ","
                + (error == null ? "null" : JSONObject.quote(error)) + ")");
    }

    /** Methods callable from the bundled page. */
    private final class Bridge {
        @JavascriptInterface
        public String systemInfo() {
            return systemJson();
        }

        @JavascriptInterface
        public void copy(String text) {
            runOnUiThread(() -> {
                ClipboardManager clipboard = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                clipboard.setPrimaryClip(ClipData.newPlainText("neon Calculator", text));
            });
        }

        @JavascriptInterface
        public void haptic(String kind) {
            runOnUiThread(() -> web.performHapticFeedback("error".equals(kind)
                    ? HapticFeedbackConstants.LONG_PRESS
                    : HapticFeedbackConstants.KEYBOARD_TAP));
        }

        @JavascriptInterface
        @SuppressWarnings("deprecation")
        public void setBars(boolean dark) {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    WindowInsetsController controller = getWindow().getInsetsController();
                    if (controller != null) {
                        int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                                | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                        controller.setSystemBarsAppearance(dark ? 0 : mask, mask);
                    }
                } else {
                    View decor = getWindow().getDecorView();
                    int light = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    int flags = decor.getSystemUiVisibility();
                    decor.setSystemUiVisibility(dark ? flags & ~light : flags | light);
                }
            });
        }

        @JavascriptInterface
        public void openUrl(String url) {
            if (RATES_CREDIT.equals(url)) {
                runOnUiThread(() -> {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                    } catch (android.content.ActivityNotFoundException ignored) {
                        // No browser installed.
                    }
                });
            }
        }

        @JavascriptInterface
        public void canGoBack(boolean can) {
            runOnUiThread(() -> setBackEnabled(can));
        }

        @JavascriptInterface
        public void leave() {
            runOnUiThread(() -> moveTaskToBack(true));
        }

        @JavascriptInterface
        public void fetchRates() {
            network.execute(MainActivity.this::downloadRates);
        }

        @JavascriptInterface
        public void inkPrepare() {
            runOnUiThread(ink::prepare);
        }

        @JavascriptInterface
        public void recognize(int id, String strokes, float width, float height, String before) {
            runOnUiThread(() -> ink.recognize(id, strokes, width, height, before));
        }
    }
}
