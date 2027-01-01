package app.chaze.journal;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;

/**
 * Shows Chaze full screen. The live site is opened, so changes published there arrive through the
 * app's own Update button. A complete copy of the site is also packed inside the app and used
 * whenever the site can't be reached and the phone has no saved copy of it yet. Both run under the
 * same address, so the journal on the phone is the same one either way.
 */
public class MainActivity extends Activity {
    static final String HOST = "quietude05-source.github.io";
    static final String PATH = "/workouts/";
    static final String HOME = "https://" + HOST + PATH + "?source=pwa";
    private static final int PICK_PHOTO = 1;
    private static final int ASK_NOTIFY = 2;

    private static final Map<String, String> TYPES = new HashMap<String, String>();
    static {
        TYPES.put("html", "text/html");
        TYPES.put("js", "text/javascript");
        TYPES.put("css", "text/css");
        TYPES.put("svg", "image/svg+xml");
        TYPES.put("png", "image/png");
        TYPES.put("jpg", "image/jpeg");
        TYPES.put("ico", "image/x-icon");
        TYPES.put("webmanifest", "application/manifest+json");
    }

    private static final long SLOW_MS = 10000; // how long the site gets to answer before the packed copy opens

    private WebView web;
    private FrameLayout cover; // the logo, shown while the page loads
    private Keep keep;
    private String bridge = "";
    private boolean bridgeFirst; // the bridge runs before the page's own code
    private ValueCallback<Uri[]> photoReply;
    private volatile boolean packedCopy;
    private volatile boolean loaded;
    private final Runnable tooSlow = new Runnable() {
        @Override public void run() { usePackedCopy(); }
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        keep = new Keep(this);
        bridge = new String(asset("bridge.js"), StandardCharsets.UTF_8);
        packedCopy = !online() && !keep.siteSaved();
        openWeb();
    }

    private void openWeb() {
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#F3E9D2"));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        if (Build.VERSION.SDK_INT >= 29) web.setForceDarkAllowed(false); // Chaze has its own dark theme
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setTextZoom(100); // same sizes as the web app, whatever the phone's font size
        // without the "wv" mark the site would treat this as another app's built-in browser
        s.setUserAgentString(s.getUserAgentString().replace("; wv)", ")") + " ChazeAndroid/1");
        web.addJavascriptInterface(new Bridge(), "ChazeAndroid");
        web.setWebViewClient(new Pages());
        web.setWebChromeClient(new Photos());
        bridgeFirst = WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT);
        if (bridgeFirst) WebViewCompat.addDocumentStartJavaScript(web, bridge, Collections.singleton("https://" + HOST));
        FrameLayout screen = new FrameLayout(this);
        screen.addView(web, new FrameLayout.LayoutParams(-1, -1));
        cover = new FrameLayout(this);
        cover.setBackgroundColor(getColor(R.color.cream));
        cover.setClickable(true); // nothing under it should be tapped by accident
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.logo);
        int size = Math.round(160 * getResources().getDisplayMetrics().density);
        cover.addView(logo, new FrameLayout.LayoutParams(size, size, Gravity.CENTER));
        screen.addView(cover, new FrameLayout.LayoutParams(-1, -1));
        setContentView(screen);
        open();
    }

    /** Takes the logo away once the app has drawn its first screen. */
    private void uncover() {
        if (cover == null) return;
        final View old = cover;
        cover = null;
        old.animate().alpha(0).setDuration(180).withEndAction(new Runnable() {
            @Override public void run() { ((ViewGroup) old.getParent()).removeView(old); }
        });
    }

    private void open() {
        loaded = false;
        web.removeCallbacks(tooSlow);
        if (!packedCopy) web.postDelayed(tooSlow, SLOW_MS);
        web.loadUrl(HOME);
    }

    private void usePackedCopy() {
        if (packedCopy) return;
        packedCopy = true;
        web.stopLoading();
        open();
    }

    private boolean online() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        return cm != null && cm.getActiveNetwork() != null;
    }

    private byte[] asset(String name) {
        try (InputStream in = getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            int n;
            while ((n = in.read(buffer)) > 0) out.write(buffer, 0, n);
            return out.toByteArray();
        } catch (IOException e) {
            return null;
        }
    }

    private static boolean ours(Uri url) {
        return "https".equals(url.getScheme()) && HOST.equals(url.getHost())
                && url.getPath() != null && url.getPath().startsWith(PATH);
    }

    private class Pages extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!packedCopy || !ours(url) || !"GET".equals(request.getMethod())) return null;
            String name = url.getPath().substring(PATH.length());
            if (name.isEmpty()) name = "index.html";
            byte[] body = asset("web/" + name);
            if (body == null) return null;
            String type = TYPES.get(name.substring(name.lastIndexOf('.') + 1));
            boolean text = type != null && (type.startsWith("text/") || type.startsWith("application/"));
            return new WebResourceResponse(type, text ? "utf-8" : null, new ByteArrayInputStream(body));
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (ours(request.getUrl())) return false;
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
            } catch (ActivityNotFoundException e) { /* nothing on the phone opens it */ }
            return true;
        }

        @Override public void onPageStarted(WebView view, String url, Bitmap icon) { inject(view, url); }

        @Override public void onPageCommitVisible(WebView view, String url) {
            view.removeCallbacks(tooSlow);
            inject(view, url);
        }

        @Override public void onPageFinished(WebView view, String url) {
            loaded = true;
            uncover();
            inject(view, url);
        }

        /** Older page views can't run the bridge first, so it is added as soon as they allow it. */
        private void inject(WebView view, String url) {
            if (!bridgeFirst && url != null && ours(Uri.parse(url))) view.evaluateJavascript(bridge, null);
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            failed(view, request);
        }

        @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            failed(view, request);
        }

        /** The app needs every one of its code files: if one is missing, open the packed copy instead. */
        private void failed(WebView view, WebResourceRequest request) {
            String path = String.valueOf(request.getUrl().getPath());
            boolean code = !loaded && ours(request.getUrl()) && (path.endsWith(".js") || path.endsWith(".css"));
            if (!request.isForMainFrame() && !code) return;
            view.post(new Runnable() {
                @Override public void run() { usePackedCopy(); }
            });
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // Android closed the page to free memory: open it again instead of crashing
            closeWeb();
            openWeb();
            return true;
        }
    }

    private class Photos extends WebChromeClient {
        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> reply, FileChooserParams params) {
            if (photoReply != null) photoReply.onReceiveValue(null);
            photoReply = reply;
            Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
            try {
                startActivityForResult(pick, PICK_PHOTO);
            } catch (ActivityNotFoundException e) {
                photoReply = null;
                return false;
            }
            return true;
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK_PHOTO || photoReply == null) return;
        photoReply.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        photoReply = null;
    }

    @Override public void onRequestPermissionsResult(int request, String[] names, int[] results) {
        if (request == ASK_NOTIFY) answerNotify();
    }

    private void answerNotify() {
        web.evaluateJavascript("window.chazeNotifyAnswer && window.chazeNotifyAnswer(" + Reminder.allowed(this) + ")", null);
    }

    /** Back closes whatever is open, then returns to Today, then leaves the app. */
    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.chazeBack && window.chazeBack())", new ValueCallback<String>() {
            @Override public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) moveTaskToBack(true);
            }
        });
    }

    @Override protected void onResume() { super.onResume(); web.onResume(); Reminder.clear(this); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { closeWeb(); super.onDestroy(); }

    private void closeWeb() {
        web.removeCallbacks(tooSlow);
        ViewGroup parent = (ViewGroup) web.getParent();
        if (parent != null) parent.removeView(web);
        web.destroy();
    }

    /** What the page can ask the phone to do. */
    private class Bridge {
        @JavascriptInterface public boolean keeping() { return keep.on(); }
        @JavascriptInterface public String keptKeys() { return keep.keys(); }
        @JavascriptInterface public String kept(String key) { return keep.get(key); }
        @JavascriptInterface public void keep(String key, String value) { keep.set(key, value); }
        @JavascriptInterface public void stopKeeping() { keep.clear(); }
        @JavascriptInterface public void siteSaved() { keep.setSiteSaved(); }
        @JavascriptInterface public void remind(String plan) { Reminder.plan(MainActivity.this, plan); }
        @JavascriptInterface public boolean canNotify() { return Reminder.allowed(MainActivity.this); }
        /** Android 13 and newer ask the person; the answer goes to window.chazeNotifyAnswer. */
        @JavascriptInterface public void askNotify() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] {"android.permission.POST_NOTIFICATIONS"}, ASK_NOTIFY);
                    else answerNotify();
                }
            });
        }
        @JavascriptInterface public void notifySettings() {
            Intent open = Build.VERSION.SDK_INT >= 26
                    ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())
                    : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
            try { startActivity(open); } catch (ActivityNotFoundException e) { /* no such screen on this phone */ }
        }
        @JavascriptInterface public void ready() {
            runOnUiThread(new Runnable() {
                @Override public void run() { uncover(); }
            });
        }

        /** Opens Android's share menu with a card picture. */
        @JavascriptInterface public boolean share(String name, String base64) {
            try {
                File folder = CardProvider.folder(MainActivity.this);
                folder.mkdirs();
                File[] old = folder.listFiles();
                if (old != null) for (File f : old) if (System.currentTimeMillis() - f.lastModified() > 3600000L) f.delete();
                File file = new File(folder, new File(name).getName());
                try (FileOutputStream out = new FileOutputStream(file)) {
                    out.write(Base64.decode(base64, Base64.DEFAULT));
                }
                Uri uri = CardProvider.uriFor(file);
                Intent send = new Intent(Intent.ACTION_SEND)
                        .setType(name.endsWith(".jpg") ? "image/jpeg" : "image/png")
                        .putExtra(Intent.EXTRA_STREAM, uri)
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                send.setClipData(ClipData.newRawUri(null, uri)); // lets the share menu show a preview
                startActivity(Intent.createChooser(send, null));
                return true;
            } catch (IOException | RuntimeException e) {
                return false;
            }
        }

        /** Matches the bars above and below the app to its theme. */
        @JavascriptInterface public void bars(String hex) {
            final int color;
            try { color = Color.parseColor(hex); } catch (RuntimeException e) { return; }
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    boolean light = Color.red(color) * 299 + Color.green(color) * 587 + Color.blue(color) * 114 > 140000;
                    int flags = light ? View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : 0;
                    getWindow().setStatusBarColor(color);
                    if (Build.VERSION.SDK_INT >= 26) {
                        getWindow().setNavigationBarColor(color);
                        if (light) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    }
                    getWindow().getDecorView().setSystemUiVisibility(flags);
                }
            });
        }
    }
}
