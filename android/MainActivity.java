package app.chalkpost.mobile;

import android.app.Activity;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import java.io.IOException;

public final class MainActivity extends Activity {
    private static final String ORIGIN = "https://appassets.androidplatform.net";
    private WebView page;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        page = new WebView(this);
        WebSettings settings = page.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        page.setWebChromeClient(new WebChromeClient());
        page.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !url.startsWith(ORIGIN + "/");
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (!uri.toString().startsWith(ORIGIN + "/")) return null;
                String path = uri.getPath().substring(1);
                if (path.isEmpty()) path = "index.html";
                if (!path.contains("..")) {
                    try {
                        return new WebResourceResponse(mime(path), null, getAssets().open(path));
                    } catch (IOException missing) {
                        // Keep missing local assets offline.
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Missing", null, null);
            }
        });
        setContentView(page);
        if (state == null || page.restoreState(state) == null) page.loadUrl(ORIGIN + "/");
    }

    private static String mime(String path) {
        if (path.endsWith(".js") || path.endsWith(".mjs")) return "application/javascript";
        if (path.endsWith(".woff2")) return "font/woff2";
        if (path.endsWith(".webmanifest")) return "application/manifest+json";
        if (path.endsWith(".svg")) return "image/svg+xml";
        return MimeTypeMap.getSingleton().getMimeTypeFromExtension(MimeTypeMap.getFileExtensionFromUrl(path));
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        page.saveState(state);
    }

    @Override public void onBackPressed() {
        page.evaluateJavascript(
            "(function(){const dialog=document.querySelector('dialog[open]');" +
            "if(!dialog)return false;dialog.close();return true;})()",
            new ValueCallback<String>() {
                @Override public void onReceiveValue(String closed) {
                    if ("true".equals(closed) || isFinishing() || isDestroyed()) return;
                    if (page.canGoBack()) page.goBack();
                    else MainActivity.super.onBackPressed();
                }
            });
    }
}
