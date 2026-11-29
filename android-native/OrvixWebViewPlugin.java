package com.mandal.orvix;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayInputStream;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.json.JSONException;

/**
 * OrvixWebViewPlugin
 *
 * Renders external webpages inside a native Android WebView container positioned
 * directly below the Orvix top tab strip and URL toolbar so sites that send
 * X-Frame-Options or Cross-Origin-Resource-Policy (YouTube, Google, GitHub, etc.)
 * load natively without ERR_BLOCKED_BY_RESPONSE while keeping all Orvix tabs,
 * bookmarks, downloads, user-agent, force-dark, extensions, and ad-block/anti-redirect
 * shields active.
 */
@CapacitorPlugin(name = "OrvixWebView")
public class OrvixWebViewPlugin extends Plugin {

    private static final String DEFAULT_MOBILE_UA =
        "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

    private FrameLayout hostContainer;
    private FrameLayout fullscreenContainer;
    private View customFullscreenView;
    private WebChromeClient.CustomViewCallback customFullscreenCallback;

    private final Map<String, WebView> tabWebViews = new HashMap<>();
    private final Set<String> incognitoTabs = ConcurrentHashMap.newKeySet();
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
    private final List<String> extensionScripts = new ArrayList<>();

    private float lastX = 0f;
    private float lastY = 92f;
    private float lastWidth = 360f;
    private float lastHeight = 600f;
    private boolean isContainerVisible = false;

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
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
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

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(
                WebView view,
                WebResourceRequest request
            ) {
                if (adBlockEnabled && request != null && request.getUrl() != null) {
                    String reqUrl = request.getUrl().toString();
                    String host = request.getUrl().getHost();
                    if (host != null && isHostInSet(host, blockedDomains)) {
                        emitShieldBlocked("ad", reqUrl);
                        return new WebResourceResponse(
                            "text/plain",
                            "utf-8",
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

                // Dispatch non-HTTP external schemes (tg://, upi://, intent://, mailto:, tel:, whatsapp://)
                if (!"http".equals(scheme) && !"https".equals(scheme)) {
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

                // Block unrequested ad/scam redirect chains when Shield is active
                String host = uri.getHost();
                if (
                    adBlockEnabled &&
                    redirectLock &&
                    host != null &&
                    (isHostInSet(host, redirectDomains) || isHostInSet(host, blockedDomains))
                ) {
                    emitShieldBlocked("redirect", urlStr);
                    return true;
                }

                // Keep standard http/https navigation inside Orvix's native WebView
                return false;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                JSObject payload = new JSObject();
                payload.put("tabId", tabId);
                payload.put("url", url != null ? url : "");
                payload.put("canGoBack", view.canGoBack());
                payload.put("canGoForward", view.canGoForward());
                notifyListeners("pageStarted", payload);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                injectActiveScripts(view);
                JSObject payload = new JSObject();
                payload.put("tabId", tabId);
                payload.put("url", url != null ? url : "");
                payload.put("title", view.getTitle() != null ? view.getTitle() : "");
                payload.put("canGoBack", view.canGoBack());
                payload.put("canGoForward", view.canGoForward());
                notifyListeners("pageFinished", payload);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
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

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(
                String url,
                String userAgent,
                String contentDisposition,
                String mimetype,
                long contentLength
            ) {
                JSObject payload = new JSObject();
                payload.put("tabId", tabId);
                payload.put("url", url != null ? url : "");
                payload.put("mimetype", mimetype != null ? mimetype : "");
                payload.put("contentLength", contentLength);
                notifyListeners("downloadRequested", payload);
            }
        });

        return webView;
    }

    private void injectActiveScripts(WebView view) {
        if (view == null) return;
        if (adBlockEnabled) {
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
        }
        if (forceDarkMode && forceDarkCss != null && !forceDarkCss.isEmpty()) {
            String darkJs =
                "(function(){try{var id='orvix-force-dark';var s=document.getElementById(id);" +
                "if(!s){s=document.createElement('style');s.id=id;(document.head||document.documentElement).appendChild(s);}" +
                "s.textContent=" + JSONObjectQuote(forceDarkCss) + ";}catch(e){}})();";
            view.evaluateJavascript(darkJs, null);
        }
        synchronized (extensionScripts) {
            for (String script : extensionScripts) {
                if (script != null && !script.isEmpty()) {
                    view.evaluateJavascript(script, null);
                }
            }
        }
    }

    private static String JSONObjectQuote(String value) {
        return org.json.JSONObject.quote(value != null ? value : "");
    }

    private boolean isHostInSet(String host, Set<String> domains) {
        if (host == null || host.isEmpty() || domains.isEmpty()) return false;
        String lower = host.toLowerCase(Locale.ROOT);
        if (domains.contains(lower)) return true;
        int dot = lower.indexOf('.');
        while (dot > 0 && dot < lower.length() - 1) {
            String parent = lower.substring(dot + 1);
            if (domains.contains(parent)) return true;
            dot = lower.indexOf('.', dot + 1);
        }
        return false;
    }

    private void emitShieldBlocked(String kind, String url) {
        JSObject payload = new JSObject();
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
            if (wv == null) {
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

            String currentUrl = wv.getUrl();
            boolean needsLoad = forceReload || currentUrl == null || !currentUrl.equals(url);
            if (url != null && !url.isEmpty() && needsLoad) {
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

        getActivity().runOnUiThread(() -> {
            for (WebView wv : tabWebViews.values()) {
                wv.getSettings().setJavaScriptCanOpenWindowsAutomatically(!blockPopups);
                if (adBlockEnabled) {
                    injectActiveScripts(wv);
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setForceDarkMode(PluginCall call) {
        forceDarkMode = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        forceDarkCss = call.getString("css", "");
        getActivity().runOnUiThread(() -> {
            for (WebView wv : tabWebViews.values()) {
                if (forceDarkMode) {
                    injectActiveScripts(wv);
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
    public void injectUserscripts(PluginCall call) {
        JSArray scriptsArr = call.getArray("scripts");
        synchronized (extensionScripts) {
            extensionScripts.clear();
            if (scriptsArr != null) {
                try {
                    for (int i = 0; i < scriptsArr.length(); i++) {
                        String code = scriptsArr.getString(i);
                        if (code != null && !code.trim().isEmpty()) {
                            extensionScripts.add(code);
                        }
                    }
                } catch (JSONException ignored) {
                    // Ignore malformed item
                }
            }
        }
        getActivity().runOnUiThread(() -> {
            for (WebView wv : tabWebViews.values()) {
                injectActiveScripts(wv);
            }
            call.resolve();
        });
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
        if (url == null || url.isEmpty()) {
            call.resolve();
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
        } catch (Exception ignored) {
            // Safe fallback
        }
        call.resolve();
    }

    @PluginMethod
    public void savePageOffline(PluginCall call) {
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        super.handleOnDestroy();
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                for (WebView wv : tabWebViews.values()) {
                    wv.stopLoading();
                    wv.destroy();
                }
                tabWebViews.clear();
                incognitoTabs.clear();
            });
        }
    }
}
