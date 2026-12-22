package app.chaze.journal;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.graphics.Color;
import android.net.ConnectivityManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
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

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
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

    private WebView web;
    private String bridge = "";
    private ValueCallback<Uri[]> photoReply;
    private volatile boolean packedCopy;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        bridge = new String(asset("bridge.js"));
        packedCopy = !online();
        openWeb();
    }

    private void openWeb() {
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#F3E9D2"));
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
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
        setContentView(web, new ViewGroup.LayoutParams(-1, -1));
        web.loadUrl(HOME);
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

        @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) { inject(view, url); }
        @Override public void onPageCommitVisible(WebView view, String url) { inject(view, url); }
        @Override public void onPageFinished(WebView view, String url) { inject(view, url); }

        private void inject(WebView view, String url) {
            if (url != null && ours(Uri.parse(url))) view.evaluateJavascript(bridge, null);
        }

        @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
            if (request.isForMainFrame()) usePackedCopy(view);
        }

        @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
            if (request.isForMainFrame()) usePackedCopy(view);
        }

        private void usePackedCopy(final WebView view) {
            if (packedCopy) return;
            packedCopy = true;
            view.post(new Runnable() {
                @Override public void run() { view.loadUrl(HOME); }
            });
        }

        @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            // Android closed the page to free memory: open it again instead of crashing
            ((ViewGroup) view.getParent()).removeView(view);
            view.destroy();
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

    /** Back closes whatever is open, then returns to Today, then leaves the app. */
    @Override public void onBackPressed() {
        web.evaluateJavascript("!!(window.chazeBack && window.chazeBack())", new ValueCallback<String>() {
            @Override public void onReceiveValue(String handled) {
                if (!"true".equals(handled)) moveTaskToBack(true);
            }
        });
    }

    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onPause() { web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    /** What the page can ask the phone to do. */
    private class Bridge {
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
