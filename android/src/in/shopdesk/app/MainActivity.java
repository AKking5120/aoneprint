package in.shopdesk.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;
import java.util.Map;

public class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final int FILE_REQUEST = 42;
    private static final int PDF_REQUEST = 43;
    private static final Map<String, String> ASSETS = Map.of(
        "/index.html", "text/html",
        "/app.js", "application/javascript",
        "/style.css", "text/css",
        "/icon.svg", "image/svg+xml"
    );
    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private byte[] pendingPdf;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        setContentView(web);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setMixedContentMode(android.webkit.WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.addJavascriptInterface(new PrintBridge(), "ShopdeskAndroid");
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                Intent chooser = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                chooser.setType("image/*");
                chooser.addCategory(Intent.CATEGORY_OPENABLE);
                try {
                    startActivityForResult(chooser, FILE_REQUEST);
                } catch (ActivityNotFoundException e) {
                    fileCallback.onReceiveValue(null);
                    fileCallback = null;
                }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!HOST.equals(url.getHost())) return null;
                String kind = ASSETS.get(url.getPath());
                if (kind != null) {
                    try {
                        WebResourceResponse response = new WebResourceResponse(kind, "UTF-8",
                            getAssets().open("web" + url.getPath()));
                        if ("/index.html".equals(url.getPath())) {
                            response.setResponseHeaders(Map.of("Content-Security-Policy",
                                "frame-src 'none'; object-src 'none'; base-uri 'none'"));
                        }
                        return response;
                    } catch (IOException ignored) {}
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", Map.of(), null);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if ("https".equals(url.getScheme()) && HOST.equals(url.getHost())) return false;
                if (request.isForMainFrame() && "https".equals(url.getScheme())
                    && ("wa.me".equals(url.getHost()) || "shopdesk-gst-2026.gentletapir513.chatgpt.site".equals(url.getHost()))) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (ActivityNotFoundException e) {
                        Toast.makeText(MainActivity.this, "No app can open this link.", Toast.LENGTH_LONG).show();
                    }
                }
                return true;
            }
        });
        if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        web.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("Boolean(window.shopdeskBack && window.shopdeskBack())", handled -> {
            if ("true".equals(handled)) return;
            if (web.canGoBack()) web.goBack();
            else super.onBackPressed();
        });
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == PDF_REQUEST && pendingPdf != null) {
            byte[] pdf = pendingPdf;
            pendingPdf = null;
            if (result == RESULT_OK && data != null && data.getData() != null) {
                try (OutputStream stream = getContentResolver().openOutputStream(data.getData())) {
                    if (stream == null) throw new IOException("No output stream");
                    stream.write(pdf);
                    Toast.makeText(this, "PDF saved", Toast.LENGTH_SHORT).show();
                } catch (IOException | SecurityException e) {
                    Toast.makeText(this, "PDF could not be saved", Toast.LENGTH_LONG).show();
                }
            }
        }
        if (request == FILE_REQUEST && fileCallback != null) {
            fileCallback.onReceiveValue(result == RESULT_OK && data != null && data.getData() != null
                ? new Uri[]{data.getData()} : null);
            fileCallback = null;
        }
    }

    private final class PrintBridge {
        @JavascriptInterface public void savePdf(String filename, String base64) {
            runOnUiThread(() -> {
                try {
                    pendingPdf = android.util.Base64.decode(base64, android.util.Base64.DEFAULT);
                    Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    save.setType("application/pdf");
                    save.addCategory(Intent.CATEGORY_OPENABLE);
                    save.putExtra(Intent.EXTRA_TITLE, filename);
                    startActivityForResult(save, PDF_REQUEST);
                } catch (IllegalArgumentException | ActivityNotFoundException e) {
                    pendingPdf = null;
                    Toast.makeText(MainActivity.this, "Could not open PDF save dialog", Toast.LENGTH_LONG).show();
                }
            });
        }

        @JavascriptInterface public void printDocument() {
            runOnUiThread(() -> {
                PrintManager manager = getSystemService(PrintManager.class);
                PrintAttributes attributes = new PrintAttributes.Builder()
                    .setMediaSize(PrintAttributes.MediaSize.ISO_A4).build();
                try {
                    if (manager == null) throw new IllegalStateException("Print service unavailable");
                    manager.print("Shopdesk", web.createPrintDocumentAdapter("Shopdesk"), attributes);
                } catch (IllegalStateException | SecurityException e) {
                    Toast.makeText(MainActivity.this, "Printing unavailable. Use Save PDF.", Toast.LENGTH_LONG).show();
                }
            });
        }
    }
}
