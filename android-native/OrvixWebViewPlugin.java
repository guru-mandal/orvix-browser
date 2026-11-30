package com.mandal.orvix;

import android.annotation.SuppressLint;
import android.app.DownloadManager;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;

/**
 * OrvixWebViewPlugin
 *
 * Renders external webpages inside a native Android WebView container positioned
 * directly below the Orvix top tab strip and URL toolbar so sites that send
 * X-Frame-Options or Cross-Origin-Resource-Policy (YouTube, Google, GitHub, etc.)
 * load natively without ERR_BLOCKED_BY_RESPONSE while keeping all Orvix tabs,
 * bookmarks, native Android DownloadManager (with User-Agent, Referer, Cookie,
 * and blob:/data: bridge support), user-agent, force-dark, and the native-grade
 * In-Built AdBlocker (with first-party script protection & per-site whitelist) active.
 */
@CapacitorPlugin(name = "OrvixWebView")
public class OrvixWebViewPlugin extends Plugin {

    private static final String DEFAULT_MOBILE_UA =
        "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

    private static final Set<String> MULTI_PART_TLDS = new HashSet<>(
        Arrays.asList(
            "co.uk",
            "org.uk",
            "ac.uk",
            "co.in",
            "org.in",
            "net.in",
            "com.au",
            "com.br",
            "co.jp",
            "com.sg",
            "com.my",
            "co.nz"
        )
    );

    /**
     * Lightweight bridge helper injected on every page (even when AdBlocker is OFF or site is
     * whitelisted) so synthetic `<a download href="blob:...">` or `data:` clicks always route
     * smoothly to `OrvixDownloadBridge.saveBase64File(...)`.
     */
    private static final String BLOB_DOWNLOAD_HELPER_JS =
        "(function(){" +
        "if(window.__ORVIX_DL_BRIDGE__)return;window.__ORVIX_DL_BRIDGE__=true;" +
        "function sendBlobOrData(href,filename){" +
        "if(!window.OrvixDownloadBridge||!href)return false;" +
        "if(/^data:/i.test(href)){" +
        "var m=href.match(/^data:([^;,]+)/i);" +
        "window.OrvixDownloadBridge.saveBase64File(href,filename||'',m?m[1]:'application/octet-stream');" +
        "return true;" +
        "}" +
        "if(/^blob:/i.test(href)){" +
        "fetch(href).then(function(r){return r.blob();}).then(function(b){" +
        "var reader=new FileReader();" +
        "reader.onloadend=function(){" +
        "if(typeof reader.result==='string'){" +
        "window.OrvixDownloadBridge.saveBase64File(reader.result,filename||'',b.type||'application/octet-stream');" +
        "}" +
        "};" +
        "reader.readAsDataURL(b);" +
        "}).catch(function(){});" +
        "return true;" +
        "}" +
        "return false;" +
        "}" +
        "document.addEventListener('click',function(e){" +
        "var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;" +
        "if(!a)return;" +
        "var href=a.getAttribute('href')||a.href||'';" +
        "if(/^(blob:|data:)/i.test(href)){" +
        "if(sendBlobOrData(href,a.getAttribute('download')||'')){" +
        "e.preventDefault();" +
        "}" +
        "}" +
        "},true);" +
        "})();";

    private FrameLayout hostContainer;
    private FrameLayout fullscreenContainer;
    private View customFullscreenView;
    private WebChromeClient.CustomViewCallback customFullscreenCallback;

    private final Map<String, WebView> tabWebViews = new HashMap<>();
    private final Map<String, String> tabCurrentUrls = new ConcurrentHashMap<>();
    private final Map<String, String> tabCurrentHosts = new ConcurrentHashMap<>();
    private final Set<String> incognitoTabs = ConcurrentHashMap.newKeySet();
    private final ExecutorService ioExecutor = Executors.newSingleThreadExecutor();
    private String activeTabId = null;

    private volatile boolean adBlockEnabled = true;
    private volatile boolean blockPopups = true;
    private volatile boolean redirectLock = true;
    private volatile boolean forceDarkMode = false;
    private volatile boolean allowCamera = false;
    private volatile boolean allowMicrophone = false;

    private volatile String activeUserAgent = DEFAULT_MOBILE_UA;
    private volatile boolean desktopMode = false;
    private volatile String customReferer = "";
    private volatile String cosmeticCss = "";
    private volatile String shieldScript = "";
    private volatile String forceDarkCss = "";

    private final Set<String> blockedDomains = ConcurrentHashMap.newKeySet();
    private final Set<String> redirectDomains = ConcurrentHashMap.newKeySet();
    private final Set<String> whitelistedDomains = ConcurrentHashMap.newKeySet();
    private final Set<String> urlTokens = ConcurrentHashMap.newKeySet();

    private static volatile OrvixWebViewPlugin activeInstance = null;
    private static volatile String pendingExternalUrl = null;

    private float lastX = 0f;
    private float lastY = 92f;
    private float lastWidth = 360f;
    private float lastHeight = 600f;
    private boolean isContainerVisible = false;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    public static void dispatchIncomingUrl(String url) {
        if (url == null || url.trim().isEmpty()) return;
        final String trimmed = url.trim();
        OrvixWebViewPlugin instance = activeInstance;
        if (instance != null && instance.hasListeners("externalUrl")) {
            pendingExternalUrl = null;
            JSObject payload = new JSObject();
            payload.put("url", trimmed);
            instance.notifyListeners("externalUrl", payload);
        } else {
            pendingExternalUrl = trimmed;
            if (instance != null) {
                JSObject payload = new JSObject();
                payload.put("url", trimmed);
                instance.notifyListeners("externalUrl", payload);
            }
        }
    }

    private void ensureHostContainerOnUiThread() {
        if (hostContainer != null) return;
        View bridgeWebView = getBridge().getWebView();
        if (bridgeWebView == null || !(bridgeWebView.getParent() instanceof ViewGroup)) {
            return;
        }
        ViewGroup parent = (ViewGroup) bridgeWebView.getParent();
        hostContainer = new FrameLayout(getContext());
        hostContainer.setBackgroundColor(Color.parseColor("#121516"));
        hostContainer.setVisibility(View.GONE);
        ViewGroup.MarginLayoutParams lp = new ViewGroup.MarginLayoutParams(1, 1);
        parent.addView(hostContainer, lp);
        applyBoundsOnUiThread(lastX, lastY, lastWidth, lastHeight);
    }

    private void applyBoundsOnUiThread(float x, float y, float width, float height) {
        lastX = x;
        lastY = y;
        lastWidth = width;
        lastHeight = height;

        if (hostContainer == null) return;
        View bridgeWebView = getBridge().getWebView();
        float density = getContext().getResources().getDisplayMetrics().density;

        int offsetLeft = bridgeWebView != null ? bridgeWebView.getLeft() : 0;
        int offsetTop = bridgeWebView != null ? bridgeWebView.getTop() : 0;

        int pxLeft = offsetLeft + Math.round(x * density);
        int pxTop = offsetTop + Math.round(y * density);
        int pxWidth = Math.max(1, Math.round(width * density));
        int pxHeight = Math.max(1, Math.round(height * density));

        ViewGroup.LayoutParams rawLp = hostContainer.getLayoutParams();
        if (rawLp instanceof ViewGroup.MarginLayoutParams) {
            ViewGroup.MarginLayoutParams lp = (ViewGroup.MarginLayoutParams) rawLp;
            lp.width = pxWidth;
            lp.height = pxHeight;
            lp.leftMargin = pxLeft;
            lp.topMargin = pxTop;
            hostContainer.setLayoutParams(lp);
        }
    }

    private void recordTabUrl(String tabId, String url) {
        if (tabId == null || url == null || url.isEmpty() || "about:blank".equalsIgnoreCase(url)) {
            return;
        }
        tabCurrentUrls.put(tabId, url);
        try {
            Uri parsed = Uri.parse(url);
            String host = parsed.getHost();
            if (host != null && !host.isEmpty()) {
                tabCurrentHosts.put(tabId, host.toLowerCase(Locale.ROOT));
            }
        } catch (Exception ignored) {
            // Keep previous host if URL cannot be parsed
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private WebView createTabWebViewOnUiThread(final String tabId, final boolean isIncognito) {
        WebView webView = new WebView(getContext());
        webView.setLayoutParams(
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );
        webView.setBackgroundColor(Color.parseColor("#121516"));

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        // Enable multi-window routing so target="_blank" & window.open() download triggers
        // are captured cleanly in WebChromeClient.onCreateWindow and loaded in the current tab
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setUserAgentString(activeUserAgent);
        if (isIncognito) {
            settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
            settings.setSaveFormData(false);
        } else {
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(!isIncognito);
        cookieManager.setAcceptThirdPartyCookies(webView, !isIncognito);

        // Attach JS bridge for smooth blob: and data: downloads into Android Downloads folder
        webView.addJavascriptInterface(new OrvixDownloadBridge(tabId), "OrvixDownloadBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(
                WebView view,
                WebResourceRequest request
            ) {
                if (
                    adBlockEnabled &&
                    request != null &&
                    !request.isForMainFrame() &&
                    request.getUrl() != null
                ) {
                    String pageHost = tabCurrentHosts.get(tabId);
                    // Skip all filtering if the user whitelisted the current site
                    if (pageHost != null && isHostInSet(pageHost, whitelistedDomains)) {
                        return super.shouldInterceptRequest(view, request);
                    }

                    String reqUrl = request.getUrl().toString();
                    String reqHost = request.getUrl().getHost();

                    // NEVER block first-party (same-domain / subdomain) scripts, timers, or XHR/Fetch calls
                    // so file-hosting countdowns & dynamic "Download Now" button generators always work
                    if (reqHost != null && pageHost != null && isSameSiteHost(reqHost, pageHost)) {
                        return super.shouldInterceptRequest(view, request);
                    }

                    if (
                        (reqHost != null && isHostInSet(reqHost, blockedDomains)) ||
                        matchesUrlToken(reqUrl)
                    ) {
                        emitShieldBlocked(tabId, "ad", reqUrl);
                        Map<String, String> headers = new HashMap<>();
                        headers.put("Access-Control-Allow-Origin", "*");
                        headers.put("Cache-Control", "no-store");
                        return new WebResourceResponse(
                            "text/plain",
                            "utf-8",
                            200,
                            "OK",
                            headers,
                            new ByteArrayInputStream(new byte[0])
                        );
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(
                WebView view,
                WebResourceRequest request
            ) {
                if (request == null || request.getUrl() == null) return false;
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() != null
                    ? uri.getScheme().toLowerCase(Locale.ROOT)
                    : "";
                String urlStr = uri.toString();

                // Always return false for http:// and https:// URLs so WebView follows the full
                // 301/302 redirect chain (e.g., fast-dl.one -> nexdrive.you -> final file stream)
                // naturally without cancelling navigation or snapping the URL bar back.
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    return false;
                }

                // Route blob: and data: navigation URLs directly through native download handler
                if ("blob".equals(scheme) || "data".equals(scheme)) {
                    enqueueNativeDownload(
                        tabId,
                        urlStr,
                        activeUserAgent,
                        null,
                        null,
                        tabCurrentUrls.get(tabId),
                        -1
                    );
                    return true;
                }

                // Dispatch non-HTTP external schemes (tg://, upi://, intent://, mailto:, tel:, whatsapp://, magnet:)
                try {
                    Intent intent = "intent".equals(scheme)
                        ? Intent.parseUri(urlStr, Intent.URI_INTENT_SCHEME)
                        : new Intent(Intent.ACTION_VIEW, uri);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(intent);
                } catch (Exception ignored) {
                    // Ignore unsupported external schemes
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                if (url == null || url.isEmpty() || "about:blank".equalsIgnoreCase(url)) {
                    return;
                }
                recordTabUrl(tabId, url);
                JSObject payload = new JSObject();
                payload.put("tabId", tabId);
                payload.put("url", url);
                payload.put("canGoBack", view.canGoBack());
                payload.put("canGoForward", view.canGoForward());
                notifyListeners("pageStarted", payload);
            }

            @Override
            public void doUpdateVisitedHistory(WebView view, String url, boolean isReload) {
                super.doUpdateVisitedHistory(view, url, isReload);
                if (url == null || url.isEmpty() || "about:blank".equalsIgnoreCase(url)) {
                    return;
                }
                recordTabUrl(tabId, url);
                JSObject payload = new JSObject();
                payload.put("tabId", tabId);
                payload.put("url", url);
                payload.put("canGoBack", view.canGoBack());
                payload.put("canGoForward", view.canGoForward());
                notifyListeners("urlUpdated", payload);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (url == null || url.isEmpty() || "about:blank".equalsIgnoreCase(url)) {
                    return;
                }
                recordTabUrl(tabId, url);
                injectActiveScripts(tabId, view);
                JSObject payload = new JSObject();
                payload.put("tabId", tabId);
                payload.put("url", url);
                payload.put("title", view.getTitle() != null ? view.getTitle() : "");
                payload.put("canGoBack", view.canGoBack());
                payload.put("canGoForward", view.canGoForward());
                notifyListeners("pageFinished", payload);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onCreateWindow(
                final WebView view,
                boolean isDialog,
                final boolean isUserGesture,
                Message resultMsg
            ) {
                if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
                    return false;
                }

                final String pageHost = tabCurrentHosts.get(tabId);
                final String currentRefererUrl = tabCurrentUrls.get(tabId);
                final boolean pageWhitelisted =
                    pageHost != null && isHostInSet(pageHost, whitelistedDomains);

                // Block unrequested background popups when AdBlocker is ON & site is not whitelisted
                if (!isUserGesture && adBlockEnabled && blockPopups && !pageWhitelisted) {
                    emitShieldBlocked(tabId, "redirect", "popup-window");
                    return false;
                }

                // Capture target="_blank" / window.open() URL via a lightweight transport WebView
                // and load legitimate URLs directly in the current tab so redirect chains never drop.
                final WebView transportWebView = new WebView(getContext());
                transportWebView.setWebViewClient(new WebViewClient() {
                    private boolean handled = false;

                    private void handlePopupTarget(String targetUrl) {
                        if (handled) return;
                        handled = true;

                        try {
                            if (targetUrl != null && !targetUrl.trim().isEmpty()) {
                                String trimmed = targetUrl.trim();
                                String lower = trimmed.toLowerCase(Locale.ROOT);
                                if (lower.startsWith("blob:") || lower.startsWith("data:")) {
                                    enqueueNativeDownload(
                                        tabId,
                                        trimmed,
                                        activeUserAgent,
                                        null,
                                        null,
                                        currentRefererUrl,
                                        -1
                                    );
                                } else if (lower.startsWith("http://") || lower.startsWith("https://")) {
                                    Uri parsed = Uri.parse(trimmed);
                                    String targetHost = parsed.getHost();
                                    boolean sameSite =
                                        targetHost != null &&
                                        pageHost != null &&
                                        isSameSiteHost(targetHost, pageHost);
                                    boolean knownAdOrScam =
                                        targetHost != null &&
                                        !sameSite &&
                                        (isHostInSet(targetHost, blockedDomains) ||
                                            isHostInSet(targetHost, redirectDomains));

                                    if (adBlockEnabled && !pageWhitelisted && knownAdOrScam) {
                                        emitShieldBlocked(tabId, "redirect", trimmed);
                                    } else {
                                        if (currentRefererUrl != null && !currentRefererUrl.isEmpty()) {
                                            Map<String, String> headers = new HashMap<>();
                                            headers.put("Referer", currentRefererUrl);
                                            view.loadUrl(trimmed, headers);
                                        } else {
                                            view.loadUrl(trimmed);
                                        }
                                    }
                                } else {
                                    try {
                                        Intent intent = lower.startsWith("intent:")
                                            ? Intent.parseUri(trimmed, Intent.URI_INTENT_SCHEME)
                                            : new Intent(Intent.ACTION_VIEW, Uri.parse(trimmed));
                                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                                        getContext().startActivity(intent);
                                    } catch (Exception ignored) {
                                        // Ignore unsupported scheme
                                    }
                                }
                            }
                        } finally {
                            transportWebView.stopLoading();
                            transportWebView.destroy();
                        }
                    }

                    @Override
                    public boolean shouldOverrideUrlLoading(
                        WebView tempView,
                        WebResourceRequest request
                    ) {
                        if (request != null && request.getUrl() != null) {
                            handlePopupTarget(request.getUrl().toString());
                        }
                        return true;
                    }

                    @Override
                    public void onPageStarted(WebView tempView, String url, Bitmap favicon) {
                        if (url != null && !url.isEmpty() && !"about:blank".equalsIgnoreCase(url)) {
                            handlePopupTarget(url);
                        }
                    }
                });

                transportWebView.setDownloadListener(new DownloadListener() {
                    @Override
                    public void onDownloadStart(
                        String url,
                        String userAgent,
                        String contentDisposition,
                        String mimetype,
                        long contentLength
                    ) {
                        enqueueNativeDownload(
                            tabId,
                            url,
                            userAgent,
                            contentDisposition,
                            mimetype,
                            currentRefererUrl,
                            contentLength
                        );
                        transportWebView.stopLoading();
                        transportWebView.destroy();
                    }
                });

                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(transportWebView);
                resultMsg.sendToTarget();
                return true;
            }

            @Override
            public void onReceivedTitle(WebView view, String title) {
                super.onReceivedTitle(view, title);
                JSObject payload = new JSObject();
                payload.put("tabId", tabId);
                payload.put("title", title != null ? title : "");
                payload.put("url", view.getUrl() != null ? view.getUrl() : "");
                notifyListeners("titleChanged", payload);
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                if (request == null) return;
                List<String> granted = new ArrayList<>();
                for (String res : request.getResources()) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) && allowCamera) {
                        granted.add(res);
                    } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) && allowMicrophone) {
                        granted.add(res);
                    } else if (PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID.equals(res)) {
                        granted.add(res);
                    }
                }
                if (!granted.isEmpty()) {
                    request.grant(granted.toArray(new String[0]));
                } else {
                    request.deny();
                }
            }

            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customFullscreenView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customFullscreenView = view;
                customFullscreenCallback = callback;
                ViewGroup decor = (ViewGroup) getActivity().getWindow().getDecorView();
                fullscreenContainer = new FrameLayout(getContext());
                fullscreenContainer.setBackgroundColor(Color.BLACK);
                fullscreenContainer.addView(
                    view,
                    new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                );
                decor.addView(
                    fullscreenContainer,
                    new ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                );
            }

            @Override
            public void onHideCustomView() {
                if (customFullscreenView == null) return;
                ViewGroup decor = (ViewGroup) getActivity().getWindow().getDecorView();
                if (fullscreenContainer != null) {
                    decor.removeView(fullscreenContainer);
                    fullscreenContainer = null;
                }
                customFullscreenView = null;
                if (customFullscreenCallback != null) {
                    customFullscreenCallback.onCustomViewHidden();
                    customFullscreenCallback = null;
                }
            }
        });

        // Full native Android DownloadManager integration with User-Agent, Referer, Cookie & blob/data support
        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(
                String url,
                String userAgent,
                String contentDisposition,
                String mimetype,
                long contentLength
            ) {
                String currentPageUrl = webView.getUrl();
                if (currentPageUrl == null || currentPageUrl.isEmpty()) {
                    currentPageUrl = tabCurrentUrls.get(tabId);
                }
                enqueueNativeDownload(
                    tabId,
                    url,
                    userAgent,
                    contentDisposition,
                    mimetype,
                    currentPageUrl,
                    contentLength
                );
            }
        });

        // Chrome-style long-press context menu for images, linked images, and links
        webView.setLongClickable(true);
        webView.setOnLongClickListener(v -> {
            WebView.HitTestResult hit = webView.getHitTestResult();
            if (hit == null) return false;
            final int type = hit.getType();
            final String extra = hit.getExtra();
            final String pageUrl = webView.getUrl() != null
                ? webView.getUrl()
                : tabCurrentUrls.get(tabId);

            if (type == WebView.HitTestResult.IMAGE_TYPE) {
                if (extra == null || extra.trim().isEmpty()) return false;
                v.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
                emitContextMenuEvent(tabId, "image", extra.trim(), "", "", pageUrl);
                return true;
            }

            if (
                type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE ||
                type == WebView.HitTestResult.SRC_ANCHOR_TYPE
            ) {
                v.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
                final boolean isImageAnchor =
                    (type == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE);
                Handler handler = new Handler(Looper.getMainLooper()) {
                    @Override
                    public void handleMessage(Message msg) {
                        Bundle data = msg != null ? msg.getData() : null;
                        String href = data != null ? data.getString("url", "") : "";
                        String src = data != null ? data.getString("src", "") : "";
                        String title = data != null ? data.getString("title", "") : "";

                        if (isImageAnchor) {
                            String resolvedImage = (src != null && !src.trim().isEmpty())
                                ? src.trim()
                                : (extra != null ? extra.trim() : "");
                            String resolvedLink = href != null ? href.trim() : "";
                            if (!resolvedImage.isEmpty()) {
                                emitContextMenuEvent(
                                    tabId,
                                    "image",
                                    resolvedImage,
                                    resolvedLink,
                                    title,
                                    pageUrl
                                );
                            } else if (!resolvedLink.isEmpty()) {
                                emitContextMenuEvent(
                                    tabId,
                                    "link",
                                    "",
                                    resolvedLink,
                                    title,
                                    pageUrl
                                );
                            }
                        } else {
                            String resolvedLink = (href != null && !href.trim().isEmpty())
                                ? href.trim()
                                : (extra != null ? extra.trim() : "");
                            if (!resolvedLink.isEmpty()) {
                                emitContextMenuEvent(
                                    tabId,
                                    "link",
                                    "",
                                    resolvedLink,
                                    title,
                                    pageUrl
                                );
                            }
                        }
                    }
                };
                Message msg = handler.obtainMessage();
                webView.requestFocusNodeHref(msg);
                return true;
            }

            return false;
        });

        return webView;
    }

    private void emitContextMenuEvent(
        String tabId,
        String kind,
        String imageUrl,
        String linkUrl,
        String title,
        String pageUrl
    ) {
        JSObject payload = new JSObject();
        payload.put("tabId", tabId != null ? tabId : "");
        payload.put("kind", kind != null ? kind : "link");
        payload.put("imageUrl", imageUrl != null ? imageUrl : "");
        payload.put("linkUrl", linkUrl != null ? linkUrl : "");
        payload.put("title", title != null ? title : "");
        payload.put("pageUrl", pageUrl != null ? pageUrl : "");
        notifyListeners("contextMenu", payload);
    }

    /**
     * JavaScript interface exposed as `window.OrvixDownloadBridge` inside every WebView tab
     * to save client-generated `blob:` and `data:` files directly into Android's Downloads folder.
     */
    private final class OrvixDownloadBridge {

        private final String tabId;

        OrvixDownloadBridge(String tabId) {
            this.tabId = tabId;
        }

        @JavascriptInterface
        public void saveBase64File(
            final String base64OrDataUrl,
            final String suggestedFilename,
            final String mimeType
        ) {
            if (base64OrDataUrl == null || base64OrDataUrl.isEmpty()) return;
            ioExecutor.execute(() ->
                writeBase64PayloadToDownloads(tabId, base64OrDataUrl, suggestedFilename, mimeType)
            );
        }
    }

    private void enqueueNativeDownload(
        final String tabId,
        final String url,
        final String userAgent,
        final String contentDisposition,
        final String mimetype,
        final String refererUrl,
        final long contentLength
    ) {
        if (url == null || url.trim().isEmpty()) return;
        final String trimmedUrl = url.trim();
        final String lowerUrl = trimmedUrl.toLowerCase(Locale.ROOT);

        // 1. Handle blob: URLs via WebView JS fetch -> FileReader -> OrvixDownloadBridge
        if (lowerUrl.startsWith("blob:")) {
            final String suggested = extractFilenameFromDisposition(contentDisposition, mimetype);
            getActivity().runOnUiThread(() -> {
                WebView targetWv = tabId != null ? tabWebViews.get(tabId) : null;
                if (targetWv == null && activeTabId != null) {
                    targetWv = tabWebViews.get(activeTabId);
                }
                if (targetWv != null) {
                    String js =
                        "(function(){try{" +
                        "fetch(" + JSONObjectQuote(trimmedUrl) + ").then(function(r){return r.blob();}).then(function(b){" +
                        "var reader=new FileReader();" +
                        "reader.onloadend=function(){" +
                        "if(typeof reader.result==='string'&&window.OrvixDownloadBridge){" +
                        "window.OrvixDownloadBridge.saveBase64File(reader.result," +
                        JSONObjectQuote(suggested) + ",b.type||" + JSONObjectQuote(mimetype != null ? mimetype : "application/octet-stream") + ");" +
                        "}" +
                        "};" +
                        "reader.readAsDataURL(b);" +
                        "}).catch(function(){});" +
                        "}catch(e){}})();";
                    targetWv.evaluateJavascript(js, null);
                }
            });
            return;
        }

        // 2. Handle data: URLs directly on background executor
        if (lowerUrl.startsWith("data:")) {
            final String suggested = extractFilenameFromDisposition(contentDisposition, mimetype);
            ioExecutor.execute(() ->
                writeBase64PayloadToDownloads(tabId, trimmedUrl, suggested, mimetype)
            );
            return;
        }

        // 3. Handle http:/https: direct downloads via Android's native DownloadManager
        if (!lowerUrl.startsWith("http://") && !lowerUrl.startsWith("https://")) {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(trimmedUrl));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
            } catch (Exception ignored) {
                // Ignore unsupported non-HTTP download schemes
            }
            return;
        }

        final String resolvedMime = resolveMimeType(trimmedUrl, mimetype);
        final String filename = sanitizeFilename(
            URLUtil.guessFileName(trimmedUrl, contentDisposition, resolvedMime)
        );
        final String effectiveUa = (userAgent != null && !userAgent.trim().isEmpty())
            ? userAgent.trim()
            : activeUserAgent;

        // Collect session cookies for both the download host and the referring page host (G-Direct / Fast-DL / NexDrive)
        CookieManager cookieManager = CookieManager.getInstance();
        String cookies = cookieManager.getCookie(trimmedUrl);
        if ((cookies == null || cookies.isEmpty()) && refererUrl != null && !refererUrl.isEmpty()) {
            cookies = cookieManager.getCookie(refererUrl);
        }

        // Attach Referer header (custom referer override > current page URL > target origin)
        String effectiveReferer = (customReferer != null && !customReferer.trim().isEmpty())
            ? customReferer.trim()
            : (refererUrl != null && !refererUrl.trim().isEmpty() ? refererUrl.trim() : "");
        if (effectiveReferer.isEmpty()) {
            try {
                Uri targetUri = Uri.parse(trimmedUrl);
                if (targetUri.getScheme() != null && targetUri.getHost() != null) {
                    effectiveReferer = targetUri.getScheme() + "://" + targetUri.getHost() + "/";
                }
            } catch (Exception ignored) {
                // Leave empty if unparseable
            }
        }

        try {
            DownloadManager.Request dmRequest = new DownloadManager.Request(Uri.parse(trimmedUrl));
            dmRequest.setTitle(filename);
            dmRequest.setDescription("Downloading via Orvix Browser");
            if (resolvedMime != null && !resolvedMime.isEmpty()) {
                dmRequest.setMimeType(resolvedMime);
            }
            dmRequest.addRequestHeader("User-Agent", effectiveUa);
            if (cookies != null && !cookies.isEmpty()) {
                dmRequest.addRequestHeader("Cookie", cookies);
            }
            if (!effectiveReferer.isEmpty()) {
                dmRequest.addRequestHeader("Referer", effectiveReferer);
            }
            dmRequest.addRequestHeader("Accept", "*/*");
            dmRequest.setNotificationVisibility(
                DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED
            );
            dmRequest.setAllowedOverMetered(true);
            dmRequest.setAllowedOverRoaming(true);

            try {
                dmRequest.setDestinationInExternalPublicDir(
                    Environment.DIRECTORY_DOWNLOADS,
                    filename
                );
            } catch (Exception storageFallbackEx) {
                dmRequest.setDestinationInExternalFilesDir(
                    getContext(),
                    Environment.DIRECTORY_DOWNLOADS,
                    filename
                );
            }

            DownloadManager dm = (DownloadManager) getContext().getSystemService(
                Context.DOWNLOAD_SERVICE
            );
            if (dm != null) {
                dm.enqueue(dmRequest);
                showNativeToast("Downloading " + filename + "...");
                emitDownloadEvent(tabId, trimmedUrl, filename, resolvedMime, contentLength, true);
                return;
            }
        } catch (Exception dmError) {
            // Fallback to system handler if DownloadManager rejects the URI
            try {
                Intent fallbackIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(trimmedUrl));
                fallbackIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(fallbackIntent);
            } catch (Exception ignored) {
                // Safe fallback
            }
        }

        emitDownloadEvent(tabId, trimmedUrl, filename, resolvedMime, contentLength, true);
    }

    @SuppressWarnings("deprecation")
    private void writeBase64PayloadToDownloads(
        String tabId,
        String base64OrDataUrl,
        String suggestedFilename,
        String fallbackMime
    ) {
        try {
            String resolvedMime = (fallbackMime != null && !fallbackMime.isEmpty())
                ? fallbackMime
                : "application/octet-stream";
            String base64Part = base64OrDataUrl;
            if (base64Part.startsWith("data:")) {
                int commaIdx = base64Part.indexOf(',');
                if (commaIdx > 5) {
                    String header = base64Part.substring(5, commaIdx);
                    int semiIdx = header.indexOf(';');
                    String parsedMime = semiIdx > 0 ? header.substring(0, semiIdx) : header;
                    if (!parsedMime.isEmpty()) {
                        resolvedMime = parsedMime;
                    }
                    base64Part = base64Part.substring(commaIdx + 1);
                }
            }

            byte[] fileBytes = Base64.decode(base64Part, Base64.DEFAULT);
            String filename = sanitizeFilename(
                buildFilenameWithExtension(suggestedFilename, resolvedMime)
            );

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                ContentResolver resolver = getContext().getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
                values.put(MediaStore.MediaColumns.MIME_TYPE, resolvedMime);
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                values.put(MediaStore.MediaColumns.IS_PENDING, 1);

                Uri itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (itemUri != null) {
                    try (OutputStream out = resolver.openOutputStream(itemUri)) {
                        if (out != null) {
                            out.write(fileBytes);
                            out.flush();
                        }
                    }
                    ContentValues done = new ContentValues();
                    done.put(MediaStore.MediaColumns.IS_PENDING, 0);
                    resolver.update(itemUri, done, null, null);
                }
            } else {
                File downloadsDir = Environment.getExternalStoragePublicDirectory(
                    Environment.DIRECTORY_DOWNLOADS
                );
                if (downloadsDir != null && !downloadsDir.exists()) {
                    downloadsDir.mkdirs();
                }
                File outFile = new File(downloadsDir, filename);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(fileBytes);
                    fos.flush();
                }
                DownloadManager dm = (DownloadManager) getContext().getSystemService(
                    Context.DOWNLOAD_SERVICE
                );
                if (dm != null) {
                    dm.addCompletedDownload(
                        filename,
                        "Downloaded via Orvix Browser",
                        true,
                        resolvedMime,
                        outFile.getAbsolutePath(),
                        fileBytes.length,
                        true
                    );
                }
            }

            showNativeToast("Saved to Downloads: " + filename);
            emitDownloadEvent(
                tabId,
                "downloads://" + filename,
                filename,
                resolvedMime,
                fileBytes.length,
                true
            );
        } catch (Exception e) {
            showNativeToast("Failed to save downloaded file");
        }
    }

    private void emitDownloadEvent(
        String tabId,
        String url,
        String filename,
        String mimetype,
        long contentLength,
        boolean nativeHandled
    ) {
        JSObject payload = new JSObject();
        payload.put("tabId", tabId != null ? tabId : "");
        payload.put("url", url != null ? url : "");
        payload.put("filename", filename != null ? filename : "");
        payload.put("mimetype", mimetype != null ? mimetype : "");
        payload.put("contentLength", contentLength);
        payload.put("nativeHandled", nativeHandled);
        notifyListeners("downloadRequested", payload);
    }

    private void showNativeToast(final String message) {
        if (getActivity() == null) return;
        getActivity().runOnUiThread(() ->
            Toast.makeText(getContext(), message, Toast.LENGTH_SHORT).show()
        );
    }

    private static String resolveMimeType(String url, String providedMime) {
        if (
            providedMime != null &&
            !providedMime.trim().isEmpty() &&
            !"application/octet-stream".equalsIgnoreCase(providedMime.trim())
        ) {
            return providedMime.trim();
        }
        String ext = MimeTypeMap.getFileExtensionFromUrl(url);
        if (ext != null && !ext.isEmpty()) {
            String guessed = MimeTypeMap.getSingleton().getMimeTypeFromExtension(
                ext.toLowerCase(Locale.ROOT)
            );
            if (guessed != null && !guessed.isEmpty()) {
                return guessed;
            }
        }
        return providedMime != null && !providedMime.trim().isEmpty()
            ? providedMime.trim()
            : "application/octet-stream";
    }

    private static String extractFilenameFromDisposition(
        String contentDisposition,
        String mimeType
    ) {
        if (contentDisposition != null && !contentDisposition.isEmpty()) {
            String lower = contentDisposition.toLowerCase(Locale.ROOT);
            int idx = lower.indexOf("filename=");
            if (idx >= 0) {
                String candidate = contentDisposition.substring(idx + 9).trim();
                int semi = candidate.indexOf(';');
                if (semi >= 0) {
                    candidate = candidate.substring(0, semi).trim();
                }
                candidate = candidate.replace("\"", "").replace("'", "").trim();
                if (!candidate.isEmpty()) {
                    return candidate;
                }
            }
        }
        return buildFilenameWithExtension("", mimeType);
    }

    private static String buildFilenameWithExtension(String rawName, String mimeType) {
        String base = (rawName != null && !rawName.trim().isEmpty())
            ? rawName.trim()
            : "orvix_download_" + System.currentTimeMillis();
        if (base.contains(".")) {
            return base;
        }
        String ext = null;
        if (mimeType != null && !mimeType.isEmpty()) {
            ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(mimeType);
        }
        return (ext != null && !ext.isEmpty()) ? base + "." + ext : base + ".bin";
    }

    private static String sanitizeFilename(String raw) {
        String name = (raw != null ? raw.trim() : "");
        if (name.isEmpty()) {
            return "orvix_download_" + System.currentTimeMillis();
        }
        name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
        if (name.length() > 140) {
            name = name.substring(0, 140);
        }
        return name;
    }

    private void injectActiveScripts(String tabId, WebView view) {
        if (view == null) return;

        // Always attach lightweight blob:/data: anchor download bridge on every page
        view.evaluateJavascript(BLOB_DOWNLOAD_HELPER_JS, null);

        String pageHost = tabCurrentHosts.get(tabId);
        boolean isWhitelisted = pageHost != null && isHostInSet(pageHost, whitelistedDomains);

        if (adBlockEnabled && !isWhitelisted) {
            if (cosmeticCss != null && !cosmeticCss.isEmpty()) {
                String cssJs =
                    "(function(){try{var id='orvix-shield-css';var s=document.getElementById(id);" +
                    "if(!s){s=document.createElement('style');s.id=id;(document.head||document.documentElement).appendChild(s);}" +
                    "s.textContent=" + JSONObjectQuote(cosmeticCss) + ";}catch(e){}})();";
                view.evaluateJavascript(cssJs, null);
            }
            if (shieldScript != null && !shieldScript.isEmpty()) {
                view.evaluateJavascript(shieldScript, null);
            }
        } else {
            view.evaluateJavascript(
                "(function(){var s=document.getElementById('orvix-shield-css');if(s)s.remove();})();",
                null
            );
        }

        if (forceDarkMode && forceDarkCss != null && !forceDarkCss.isEmpty()) {
            String darkJs =
                "(function(){try{var id='orvix-force-dark';var s=document.getElementById(id);" +
                "if(!s){s=document.createElement('style');s.id=id;(document.head||document.documentElement).appendChild(s);}" +
                "s.textContent=" + JSONObjectQuote(forceDarkCss) + ";}catch(e){}})();";
            view.evaluateJavascript(darkJs, null);
        }
    }

    private static String JSONObjectQuote(String value) {
        return org.json.JSONObject.quote(value != null ? value : "");
    }

    private static String getRegistrableBaseDomain(String host) {
        if (host == null || host.isEmpty()) return "";
        String lower = host.toLowerCase(Locale.ROOT);
        if (lower.startsWith("www.")) {
            lower = lower.substring(4);
        }
        if ("localhost".equals(lower) || lower.matches("^\\d{1,3}(\\.\\d{1,3}){3}$")) {
            return lower;
        }
        String[] parts = lower.split("\\.");
        if (parts.length <= 2) return lower;
        String lastTwo = parts[parts.length - 2] + "." + parts[parts.length - 1];
        if (MULTI_PART_TLDS.contains(lastTwo) && parts.length >= 3) {
            return parts[parts.length - 3] + "." + lastTwo;
        }
        return lastTwo;
    }

    private static boolean isSameSiteHost(String hostA, String hostB) {
        if (hostA == null || hostB == null || hostA.isEmpty() || hostB.isEmpty()) return false;
        String a = hostA.toLowerCase(Locale.ROOT);
        String b = hostB.toLowerCase(Locale.ROOT);
        if (a.equals(b)) return true;
        String baseA = getRegistrableBaseDomain(a);
        String baseB = getRegistrableBaseDomain(b);
        return !baseA.isEmpty() && baseA.equals(baseB);
    }

    private boolean isHostInSet(String host, Set<String> domains) {
        if (host == null || host.isEmpty() || domains.isEmpty()) return false;
        String lower = host.toLowerCase(Locale.ROOT);
        if (domains.contains(lower)) return true;
        if (lower.startsWith("www.") && domains.contains(lower.substring(4))) return true;
        int dot = lower.indexOf('.');
        while (dot > 0 && dot < lower.length() - 1) {
            String parent = lower.substring(dot + 1);
            if (domains.contains(parent)) return true;
            dot = lower.indexOf('.', dot + 1);
        }
        return false;
    }

    private boolean matchesUrlToken(String url) {
        if (url == null || url.isEmpty() || urlTokens.isEmpty()) return false;
        String lower = url.toLowerCase(Locale.ROOT);
        for (String token : urlTokens) {
            if (token != null && !token.isEmpty() && lower.contains(token)) {
                return true;
            }
        }
        return false;
    }

    private void emitShieldBlocked(String tabId, String kind, String url) {
        JSObject payload = new JSObject();
        payload.put("tabId", tabId != null ? tabId : "");
        payload.put("kind", kind);
        payload.put("url", url != null ? url : "");
        notifyListeners("shieldBlocked", payload);
    }

    private void showTabWebViewOnUiThread(String tabId) {
        if (hostContainer == null) return;
        for (Map.Entry<String, WebView> entry : tabWebViews.entrySet()) {
            entry.getValue().setVisibility(
                entry.getKey().equals(tabId) ? View.VISIBLE : View.GONE
            );
        }
        activeTabId = tabId;
    }

    @PluginMethod
    public void openOrNavigate(PluginCall call) {
        final String tabId = call.getString("tabId", "default");
        final String url = call.getString("url", "");
        final boolean isIncognito = Boolean.TRUE.equals(call.getBoolean("isIncognito", false));
        final float x = call.getFloat("x", lastX);
        final float y = call.getFloat("y", lastY);
        final float width = call.getFloat("width", lastWidth);
        final float height = call.getFloat("height", lastHeight);
        final boolean visible = Boolean.TRUE.equals(call.getBoolean("visible", true));
        final boolean shouldLoad = Boolean.TRUE.equals(call.getBoolean("shouldLoad", false));
        final boolean forceReload = Boolean.TRUE.equals(call.getBoolean("forceReload", false));
        final String ua = call.getString("userAgent", activeUserAgent);
        final String referer = call.getString("referer", customReferer);

        if (ua != null && !ua.isEmpty()) {
            activeUserAgent = ua;
        }
        if (referer != null) {
            customReferer = referer;
        }

        getActivity().runOnUiThread(() -> {
            ensureHostContainerOnUiThread();
            if (hostContainer == null) {
                call.reject("Native container unavailable");
                return;
            }
            applyBoundsOnUiThread(x, y, width, height);

            WebView wv = tabWebViews.get(tabId);
            boolean isNewWebView = (wv == null);
            if (isNewWebView) {
                wv = createTabWebViewOnUiThread(tabId, isIncognito);
                tabWebViews.put(tabId, wv);
                if (isIncognito) {
                    incognitoTabs.add(tabId);
                }
                hostContainer.addView(wv);
            } else {
                WebSettings ws = wv.getSettings();
                if (!activeUserAgent.equals(ws.getUserAgentString())) {
                    ws.setUserAgentString(activeUserAgent);
                }
            }

            showTabWebViewOnUiThread(tabId);
            isContainerVisible = visible;
            hostContainer.setVisibility(visible ? View.VISIBLE : View.GONE);

            // Strictly load ONLY for newly created WebViews or explicit UI navigations/reloads —
            // NEVER re-call loadUrl() during live HTTP 301/302 redirect chains!
            boolean needsLoad = isNewWebView || forceReload || shouldLoad;
            if (url != null && !url.isEmpty() && needsLoad) {
                recordTabUrl(tabId, url);
                if (customReferer != null && !customReferer.isEmpty()) {
                    Map<String, String> headers = new HashMap<>();
                    headers.put("Referer", customReferer);
                    wv.loadUrl(url, headers);
                } else {
                    wv.loadUrl(url);
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setBounds(PluginCall call) {
        final float x = call.getFloat("x", lastX);
        final float y = call.getFloat("y", lastY);
        final float width = call.getFloat("width", lastWidth);
        final float height = call.getFloat("height", lastHeight);

        getActivity().runOnUiThread(() -> {
            applyBoundsOnUiThread(x, y, width, height);
            call.resolve();
        });
    }

    @PluginMethod
    public void setVisible(PluginCall call) {
        final boolean visible = Boolean.TRUE.equals(call.getBoolean("visible", false));
        getActivity().runOnUiThread(() -> {
            isContainerVisible = visible;
            if (hostContainer != null) {
                hostContainer.setVisibility(visible ? View.VISIBLE : View.GONE);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void goBack(PluginCall call) {
        final String tabId = call.getString("tabId", activeTabId);
        getActivity().runOnUiThread(() -> {
            WebView wv = tabId != null ? tabWebViews.get(tabId) : null;
            boolean handled = false;
            if (wv != null && wv.canGoBack()) {
                wv.goBack();
                handled = true;
            }
            JSObject result = new JSObject();
            result.put("handled", handled);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void goForward(PluginCall call) {
        final String tabId = call.getString("tabId", activeTabId);
        getActivity().runOnUiThread(() -> {
            WebView wv = tabId != null ? tabWebViews.get(tabId) : null;
            boolean handled = false;
            if (wv != null && wv.canGoForward()) {
                wv.goForward();
                handled = true;
            }
            JSObject result = new JSObject();
            result.put("handled", handled);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void reload(PluginCall call) {
        final String tabId = call.getString("tabId", activeTabId);
        getActivity().runOnUiThread(() -> {
            WebView wv = tabId != null ? tabWebViews.get(tabId) : null;
            if (wv != null) {
                wv.reload();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void stopLoading(PluginCall call) {
        final String tabId = call.getString("tabId", activeTabId);
        getActivity().runOnUiThread(() -> {
            WebView wv = tabId != null ? tabWebViews.get(tabId) : null;
            if (wv != null) {
                wv.stopLoading();
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void closeTab(PluginCall call) {
        final String tabId = call.getString("tabId", "");
        getActivity().runOnUiThread(() -> {
            destroyTabWebViewOnUiThread(tabId);
            call.resolve();
        });
    }

    @PluginMethod
    public void closeAllIncognitoTabs(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            List<String> toClose = new ArrayList<>(incognitoTabs);
            for (String tabId : toClose) {
                destroyTabWebViewOnUiThread(tabId);
            }
            incognitoTabs.clear();
            clearCookiesAndCacheOnUiThread(true, true);
            call.resolve();
        });
    }

    private void destroyTabWebViewOnUiThread(String tabId) {
        if (tabId == null || tabId.isEmpty()) return;
        WebView wv = tabWebViews.remove(tabId);
        tabCurrentUrls.remove(tabId);
        tabCurrentHosts.remove(tabId);
        boolean wasIncognito = incognitoTabs.remove(tabId);
        if (wv != null) {
            wv.stopLoading();
            wv.loadUrl("about:blank");
            if (hostContainer != null) {
                hostContainer.removeView(wv);
            }
            wv.clearHistory();
            if (wasIncognito) {
                wv.clearCache(true);
            }
            wv.destroy();
        }
        if (tabId.equals(activeTabId)) {
            activeTabId = null;
            if (hostContainer != null) {
                hostContainer.setVisibility(View.GONE);
            }
        }
    }

    @PluginMethod
    public void setUserAgent(PluginCall call) {
        final String ua = call.getString("userAgent", DEFAULT_MOBILE_UA);
        desktopMode = Boolean.TRUE.equals(call.getBoolean("desktopMode", false));
        if (ua != null && !ua.isEmpty()) {
            activeUserAgent = ua;
        }
        getActivity().runOnUiThread(() -> {
            for (WebView wv : tabWebViews.values()) {
                wv.getSettings().setUserAgentString(activeUserAgent);
                wv.getSettings().setUseWideViewPort(true);
                wv.getSettings().setLoadWithOverviewMode(true);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setAdBlockEnabled(PluginCall call) {
        adBlockEnabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        blockPopups = Boolean.TRUE.equals(call.getBoolean("blockPopups", adBlockEnabled));
        redirectLock = Boolean.TRUE.equals(call.getBoolean("redirectLock", adBlockEnabled));
        cosmeticCss = call.getString("cosmeticCss", "");
        shieldScript = call.getString("shieldScript", "");

        blockedDomains.clear();
        JSArray blockedArr = call.getArray("blockedDomains");
        if (blockedArr != null) {
            try {
                for (int i = 0; i < blockedArr.length(); i++) {
                    String d = blockedArr.getString(i);
                    if (d != null && !d.trim().isEmpty()) {
                        blockedDomains.add(d.trim().toLowerCase(Locale.ROOT));
                    }
                }
            } catch (JSONException ignored) {
                // Ignore malformed item
            }
        }

        redirectDomains.clear();
        JSArray redirectArr = call.getArray("redirectDomains");
        if (redirectArr != null) {
            try {
                for (int i = 0; i < redirectArr.length(); i++) {
                    String d = redirectArr.getString(i);
                    if (d != null && !d.trim().isEmpty()) {
                        redirectDomains.add(d.trim().toLowerCase(Locale.ROOT));
                    }
                }
            } catch (JSONException ignored) {
                // Ignore malformed item
            }
        }

        whitelistedDomains.clear();
        JSArray whitelistArr = call.getArray("whitelistedDomains");
        if (whitelistArr != null) {
            try {
                for (int i = 0; i < whitelistArr.length(); i++) {
                    String d = whitelistArr.getString(i);
                    if (d != null && !d.trim().isEmpty()) {
                        String normalized = d.trim().toLowerCase(Locale.ROOT);
                        if (normalized.startsWith("www.")) {
                            normalized = normalized.substring(4);
                        }
                        whitelistedDomains.add(normalized);
                    }
                }
            } catch (JSONException ignored) {
                // Ignore malformed item
            }
        }

        urlTokens.clear();
        JSArray tokenArr = call.getArray("urlTokens");
        if (tokenArr != null) {
            try {
                for (int i = 0; i < tokenArr.length(); i++) {
                    String token = tokenArr.getString(i);
                    if (token != null && !token.trim().isEmpty()) {
                        urlTokens.add(token.trim().toLowerCase(Locale.ROOT));
                    }
                }
            } catch (JSONException ignored) {
                // Ignore malformed item
            }
        }

        getActivity().runOnUiThread(() -> {
            for (Map.Entry<String, WebView> entry : tabWebViews.entrySet()) {
                String tid = entry.getKey();
                WebView wv = entry.getValue();
                // Keep multi-window routing active so WebChromeClient.onCreateWindow cleanly
                // gates background ad popups while loading user-tapped target="_blank" links
                wv.getSettings().setSupportMultipleWindows(true);
                wv.getSettings().setJavaScriptCanOpenWindowsAutomatically(true);
                injectActiveScripts(tid, wv);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setForceDarkMode(PluginCall call) {
        forceDarkMode = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        forceDarkCss = call.getString("css", "");
        getActivity().runOnUiThread(() -> {
            for (Map.Entry<String, WebView> entry : tabWebViews.entrySet()) {
                WebView wv = entry.getValue();
                if (forceDarkMode) {
                    injectActiveScripts(entry.getKey(), wv);
                } else {
                    wv.evaluateJavascript(
                        "(function(){var s=document.getElementById('orvix-force-dark');if(s)s.remove();})();",
                        null
                    );
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setSitePermissions(PluginCall call) {
        allowCamera = Boolean.TRUE.equals(call.getBoolean("camera", false));
        allowMicrophone = Boolean.TRUE.equals(call.getBoolean("microphone", false));
        call.resolve();
    }

    @PluginMethod
    public void setCustomHeaders(PluginCall call) {
        customReferer = call.getString("referer", "");
        call.resolve();
    }

    @PluginMethod
    public void clearBrowsingData(PluginCall call) {
        final boolean cookies = Boolean.TRUE.equals(call.getBoolean("cookies", true));
        final boolean cache = Boolean.TRUE.equals(call.getBoolean("cache", true));
        getActivity().runOnUiThread(() -> {
            clearCookiesAndCacheOnUiThread(cookies, cache);
            call.resolve();
        });
    }

    private void clearCookiesAndCacheOnUiThread(boolean cookies, boolean cache) {
        if (cookies) {
            CookieManager cm = CookieManager.getInstance();
            cm.removeAllCookies(null);
            cm.flush();
            WebStorage.getInstance().deleteAllData();
        }
        if (cache) {
            for (WebView wv : tabWebViews.values()) {
                wv.clearCache(true);
            }
        }
    }

    @PluginMethod
    public void findInPage(PluginCall call) {
        final String query = call.getString("query", "");
        getActivity().runOnUiThread(() -> {
            WebView wv = activeTabId != null ? tabWebViews.get(activeTabId) : null;
            if (wv != null) {
                if (query == null || query.isEmpty()) {
                    wv.clearMatches();
                } else {
                    wv.findAllAsync(query);
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void downloadFile(PluginCall call) {
        final String url = call.getString("url", "");
        final String filename = call.getString("filename", "");
        final String referer = call.getString(
            "referer",
            activeTabId != null ? tabCurrentUrls.get(activeTabId) : ""
        );
        final String mimeType = call.getString("mimeType", "");
        if (url == null || url.trim().isEmpty()) {
            call.resolve();
            return;
        }
        final String disposition = (filename != null && !filename.trim().isEmpty())
            ? "attachment; filename=\"" + filename.trim() + "\""
            : null;
        enqueueNativeDownload(
            activeTabId,
            url,
            activeUserAgent,
            disposition,
            mimeType,
            referer,
            -1
        );
        call.resolve();
    }

    @PluginMethod
    public void savePageOffline(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void consumePendingExternalUrl(PluginCall call) {
        String url = pendingExternalUrl;
        pendingExternalUrl = null;
        JSObject result = new JSObject();
        result.put("url", url != null ? url : "");
        call.resolve(result);
    }

    @PluginMethod
    public void shareContent(PluginCall call) {
        final String url = call.getString("url", "");
        final String title = call.getString("title", "Orvix Browser");
        if (url == null || url.trim().isEmpty()) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Intent sendIntent = new Intent(Intent.ACTION_SEND);
                sendIntent.setType("text/plain");
                if (title != null && !title.trim().isEmpty()) {
                    sendIntent.putExtra(Intent.EXTRA_SUBJECT, title.trim());
                }
                sendIntent.putExtra(Intent.EXTRA_TEXT, url.trim());
                Intent chooser = Intent.createChooser(
                    sendIntent,
                    (title != null && !title.trim().isEmpty()) ? title.trim() : "Share"
                );
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(chooser);
            } catch (Exception ignored) {
                // Safe fallback
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void copyToClipboard(PluginCall call) {
        final String text = call.getString("text", "");
        if (text == null || text.isEmpty()) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(
                    Context.CLIPBOARD_SERVICE
                );
                if (clipboard != null) {
                    ClipData clip = ClipData.newPlainText("Orvix Browser", text);
                    clipboard.setPrimaryClip(clip);
                }
            } catch (Exception ignored) {
                // Safe fallback
            }
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        if (activeInstance == this) {
            activeInstance = null;
        }
        ioExecutor.shutdownNow();
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                for (WebView wv : tabWebViews.values()) {
                    wv.stopLoading();
                    wv.destroy();
                }
                tabWebViews.clear();
                tabCurrentUrls.clear();
                tabCurrentHosts.clear();
                incognitoTabs.clear();
            });
        }
    }
}
