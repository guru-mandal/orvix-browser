package com.mandal.orvix;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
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
import android.widget.TextView;
import android.widget.Toast;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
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
 * bookmarks, Orvix's built-in ForegroundService downloader (with User-Agent,
 * Referer, Cookie, and blob:/data: bridge support), user-agent, force-dark,
 * and the native-grade In-Built AdBlocker (with first-party script protection
 * & per-site whitelist) active.
 */
@CapacitorPlugin(name = "OrvixWebView")
public class OrvixWebViewPlugin extends Plugin {

    private static final String DEFAULT_MOBILE_UA =
        "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";

    private static final String DESKTOP_CHROME_UA =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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

    /**
     * Lightweight media sniffer observer injected on webpages to detect playable `<video>` sources,
     * `<source>` tags, and passive XHR/Fetch `.mp4`/`.m3u8`/`.webm`/`.mpd` video streams.
     */
    private static final String VIDEO_SNIFFER_HELPER_JS =
        "(function(){" +
        "if(window.__ORVIX_VIDEO_SNIFFER__)return;window.__ORVIX_VIDEO_SNIFFER__=true;" +
        "var seen=new Set();" +
        "var mediaRe=/\\.(mp4|m3u8|webm|mpd|mov|mkv)(\\?|#|$)/i;" +
        "var skipRe=/\\.(ts|m4s|vtt|srt|jpg|jpeg|png|webp|gif|svg|css|js)(\\?|#|$)/i;" +
        "function detectFmt(u,m){" +
        "var l=(u||'').toLowerCase();var ml=(m||'').toLowerCase();" +
        "if(l.indexOf('.m3u8')!==-1||ml.indexOf('mpegurl')!==-1)return 'HLS/M3U8';" +
        "if(l.indexOf('.mpd')!==-1||ml.indexOf('dash+xml')!==-1)return 'DASH';" +
        "if(l.indexOf('.webm')!==-1||ml.indexOf('webm')!==-1)return 'WEBM';" +
        "if(l.indexOf('.mkv')!==-1||ml.indexOf('matroska')!==-1)return 'MKV';" +
        "return 'MP4';" +
        "}" +
        "function report(rawUrl,mime,quality){" +
        "if(!rawUrl||typeof rawUrl!=='string')return;" +
        "var u=rawUrl.trim();" +
        "if(!/^https?:\\/\\//i.test(u))return;" +
        "if(skipRe.test(u))return;" +
        "if(!mediaRe.test(u)&&(!mime||mime.toLowerCase().indexOf('video/')!==0&&mime.toLowerCase().indexOf('mpegurl')===-1))return;" +
        "if(seen.has(u))return;seen.add(u);" +
        "try{" +
        "if(window.OrvixMediaBridge&&window.OrvixMediaBridge.onVideoDetected){" +
        "window.OrvixMediaBridge.onVideoDetected(u,detectFmt(u,mime),quality||'',document.title||'',mime||'');" +
        "}" +
        "}catch(e){}" +
        "}" +
        "function scanNode(v){" +
        "if(!v||v.tagName!=='VIDEO')return;" +
        "var q=v.videoHeight?(v.videoHeight+'p'):'';" +
        "if(v.currentSrc&&/^https?:\\/\\//i.test(v.currentSrc))report(v.currentSrc,'video/mp4',q);" +
        "if(v.src&&/^https?:\\/\\//i.test(v.src))report(v.src,'video/mp4',q);" +
        "var srcs=v.querySelectorAll('source[src]');" +
        "for(var i=0;i<srcs.length;i++){" +
        "var s=srcs[i];" +
        "var su=s.src||s.getAttribute('src')||'';" +
        "var sq=s.getAttribute('label')||s.getAttribute('size')||s.getAttribute('res')||q;" +
        "report(su,s.getAttribute('type')||'video/mp4',sq);" +
        "}" +
        "}" +
        "function scanAll(){" +
        "try{var vs=document.querySelectorAll('video');for(var i=0;i<vs.length;i++)scanNode(vs[i]);}catch(e){}" +
        "}" +
        "document.addEventListener('loadedmetadata',function(e){if(e.target&&e.target.tagName==='VIDEO')scanNode(e.target);},true);" +
        "document.addEventListener('play',function(e){if(e.target&&e.target.tagName==='VIDEO')scanNode(e.target);},true);" +
        "try{" +
        "var mo=new MutationObserver(function(){scanAll();});" +
        "if(document.documentElement)mo.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});" +
        "}catch(e){}" +
        "try{" +
        "var origFetch=window.fetch;" +
        "if(typeof origFetch==='function'){" +
        "window.fetch=function(input,init){" +
        "try{" +
        "var fu=typeof input==='string'?input:(input&&input.url?input.url:'');" +
        "if(fu&&mediaRe.test(fu)&&!skipRe.test(fu))report(new URL(fu,location.href).href,'','');" +
        "}catch(e){}" +
        "return origFetch.apply(this,arguments);" +
        "};" +
        "}" +
        "}catch(e){}" +
        "try{" +
        "var origOpen=XMLHttpRequest.prototype.open;" +
        "XMLHttpRequest.prototype.open=function(method,url){" +
        "try{" +
        "if(typeof url==='string'&&mediaRe.test(url)&&!skipRe.test(url))report(new URL(url,location.href).href,'','');" +
        "}catch(e){}" +
        "return origOpen.apply(this,arguments);" +
        "};" +
        "}catch(e){}" +
        "scanAll();" +
        "setTimeout(scanAll,1200);" +
        "})();";

    private FrameLayout hostContainer;
    private FrameLayout fullscreenContainer;
    private TextView videoFabView;
    private View customFullscreenView;
    private WebChromeClient.CustomViewCallback customFullscreenCallback;

    private final Map<String, WebView> tabWebViews = new HashMap<>();
    private final Map<String, String> tabCurrentUrls = new ConcurrentHashMap<>();
    private final Map<String, String> tabCurrentHosts = new ConcurrentHashMap<>();
    private final Map<String, Boolean> tabDesktopModes = new ConcurrentHashMap<>();
    private final Map<String, Set<String>> tabSniffedVideos = new ConcurrentHashMap<>();
    private final Set<String> incognitoTabs = ConcurrentHashMap.newKeySet();
    private final ExecutorService ioExecutor = Executors.newCachedThreadPool();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private String activeTabId = null;

    private volatile boolean adBlockEnabled = true;
    private volatile boolean blockPopups = true;
    private volatile boolean redirectLock = true;
    private volatile boolean forceDarkMode = false;
    private volatile boolean streamSnifferEnabled = true;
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
    private volatile boolean overlayOpen = false;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
    }

    public static boolean handleFullscreenBack() {
        final OrvixWebViewPlugin instance = activeInstance;
        if (instance == null || instance.customFullscreenView == null) {
            return false;
        }
        if (instance.getActivity() != null) {
            instance.getActivity().runOnUiThread(instance::hideCustomFullscreenViewOnUiThread);
        }
        return true;
    }

    public static boolean hasOpenOverlay() {
        OrvixWebViewPlugin instance = activeInstance;
        return instance != null && instance.overlayOpen;
    }

    public static boolean tryActiveWebViewGoBack() {
        OrvixWebViewPlugin instance = activeInstance;
        if (instance == null || instance.overlayOpen) {
            return false;
        }
        if (
            !instance.isContainerVisible ||
            instance.hostContainer == null ||
            instance.hostContainer.getVisibility() != View.VISIBLE
        ) {
            return false;
        }
        String tabId = instance.activeTabId;
        if (tabId == null) return false;
        WebView wv = instance.tabWebViews.get(tabId);
        if (wv != null && wv.canGoBack()) {
            wv.goBack();
            return true;
        }
        return false;
    }

    public static boolean dispatchHardwareBack() {
        OrvixWebViewPlugin instance = activeInstance;
        if (instance == null || !instance.hasListeners("hardwareBack")) {
            return false;
        }
        instance.notifyListeners("hardwareBack", new JSObject());
        return true;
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

    public static void dispatchDownloadProgress(
        String id,
        String url,
        String filename,
        String mimetype,
        String status,
        long downloadedBytes,
        long totalBytes,
        long speedBps,
        int progress
    ) {
        dispatchDownloadProgress(
            id,
            url,
            filename,
            mimetype,
            status,
            downloadedBytes,
            totalBytes,
            speedBps,
            progress,
            ""
        );
    }

    public static void dispatchDownloadProgress(
        String id,
        String url,
        String filename,
        String mimetype,
        String status,
        long downloadedBytes,
        long totalBytes,
        long speedBps,
        int progress,
        String localUri
    ) {
        OrvixWebViewPlugin instance = activeInstance;
        if (instance == null) return;
        JSObject payload = new JSObject();
        payload.put("id", id != null ? id : "");
        payload.put("url", url != null ? url : "");
        payload.put("filename", filename != null ? filename : "");
        payload.put("mimetype", mimetype != null ? mimetype : "");
        payload.put("status", status != null ? status : "active");
        payload.put("downloadedBytes", downloadedBytes);
        payload.put("totalBytes", totalBytes);
        payload.put("speedBps", speedBps);
        payload.put("progress", progress);
        payload.put("localUri", localUri != null ? localUri : "");
        instance.notifyListeners("downloadProgress", payload);
    }

    private void ensureNotificationPermissionOnUiThread() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU || getActivity() == null) {
            return;
        }
        if (
            ContextCompat.checkSelfPermission(
                getContext(),
                Manifest.permission.POST_NOTIFICATIONS
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            getActivity().runOnUiThread(() -> {
                try {
                    ActivityCompat.requestPermissions(
                        getActivity(),
                        new String[] { Manifest.permission.POST_NOTIFICATIONS },
                        9104
                    );
                } catch (Exception ignored) {
                    // Safe fallback if activity is finishing
                }
            });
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
        ensureVideoFabOnUiThread();
        applyBoundsOnUiThread(lastX, lastY, lastWidth, lastHeight);
    }

    private void ensureVideoFabOnUiThread() {
        if (hostContainer == null || videoFabView != null) return;
        float density = getContext().getResources().getDisplayMetrics().density;
        TextView pill = new TextView(getContext());
        pill.setText("\u2193 Download Video");
        pill.setTextColor(Color.parseColor("#F1F5F9"));
        pill.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13f);
        pill.setTypeface(Typeface.DEFAULT_BOLD);
        int padH = Math.round(16f * density);
        int padV = Math.round(10f * density);
        pill.setPadding(padH, padV, padH, padV);

        GradientDrawable bg = new GradientDrawable();
        bg.setShape(GradientDrawable.RECTANGLE);
        bg.setCornerRadius(24f * density);
        bg.setColor(Color.parseColor("#EE161B1F"));
        bg.setStroke(Math.max(1, Math.round(1.2f * density)), Color.parseColor("#10B981"));
        pill.setBackground(bg);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            pill.setElevation(10f * density);
        }
        pill.setClickable(true);
        pill.setFocusable(true);
        pill.setVisibility(View.GONE);
        pill.setOnClickListener(v -> {
            v.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY);
            String tid = activeTabId != null ? activeTabId : "";
            String pageUrl = tid.isEmpty() ? "" : tabCurrentUrls.getOrDefault(tid, "");
            JSObject payload = new JSObject();
            payload.put("tabId", tid);
            payload.put("pageUrl", pageUrl != null ? pageUrl : "");
            notifyListeners("videoFabClicked", payload);
        });

        FrameLayout.LayoutParams fabLp = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT,
            ViewGroup.LayoutParams.WRAP_CONTENT
        );
        fabLp.gravity = Gravity.BOTTOM | Gravity.END;
        fabLp.rightMargin = Math.round(16f * density);
        fabLp.bottomMargin = Math.round(18f * density);
        hostContainer.addView(pill, fabLp);
        videoFabView = pill;
    }

    private void updateVideoFabVisibilityOnUiThread() {
        if (videoFabView == null || hostContainer == null) return;
        boolean shouldShow = false;
        if (streamSnifferEnabled && !overlayOpen && isContainerVisible && activeTabId != null) {
            Set<String> sniffed = tabSniffedVideos.get(activeTabId);
            String currentUrl = tabCurrentUrls.get(activeTabId);
            if ((sniffed != null && !sniffed.isEmpty()) || isSupportedVideoPlatformUrl(currentUrl)) {
                shouldShow = true;
            }
        }
        videoFabView.setVisibility(shouldShow ? View.VISIBLE : View.GONE);
        if (shouldShow) {
            hostContainer.bringChildToFront(videoFabView);
        }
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
        // Enable multi-window routing so popup/window.open requests are inspected in
        // WebChromeClient.onCreateWindow without overwriting the active main WebView.
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(!(adBlockEnabled && blockPopups));
        settings.setUserAgentString(resolveUserAgentForTab(tabId));
        if (isIncognito) {
            settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
            settings.setSaveFormData(false);
        } else {
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        }

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(!isIncognito);
        cookieManager.setAcceptThirdPartyCookies(webView, !isIncognito);

        // Attach JS bridges for blob:/data: downloads and live video stream sniffing
        webView.addJavascriptInterface(new OrvixDownloadBridge(tabId), "OrvixDownloadBridge");
        webView.addJavascriptInterface(new OrvixMediaBridge(tabId), "OrvixMediaBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(
                WebView view,
                WebResourceRequest request
            ) {
                if (request != null && request.getUrl() != null) {
                    String reqUrl = request.getUrl().toString();
                    String reqHost = request.getUrl().getHost();

                    if (adBlockEnabled && !request.isForMainFrame()) {
                        String pageHost = tabCurrentHosts.get(tabId);
                        boolean pageWhitelisted =
                            pageHost != null && isHostInSet(pageHost, whitelistedDomains);
                        boolean sameSite =
                            reqHost != null && pageHost != null && isSameSiteHost(reqHost, pageHost);

                        // NEVER block whitelisted sites or first-party scripts/timers/XHR
                        if (!pageWhitelisted && !sameSite) {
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
                    }

                    // Passive Smart Video Sniffer on allowed media requests
                    if (streamSnifferEnabled && !request.isForMainFrame()) {
                        inspectNetworkVideoRequest(tabId, reqUrl);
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
                String prevUrl = tabCurrentUrls.get(tabId);
                if (prevUrl != null && !prevUrl.equals(url)) {
                    tabSniffedVideos.remove(tabId);
                }
                recordTabUrl(tabId, url);
                updateVideoFabVisibilityOnUiThread();
                // Early-inject AdBlock / window.open popup shield before slow page resources finish
                injectActiveScripts(tabId, view);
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
                String prevUrl = tabCurrentUrls.get(tabId);
                if (prevUrl != null && !prevUrl.equals(url)) {
                    tabSniffedVideos.remove(tabId);
                }
                recordTabUrl(tabId, url);
                updateVideoFabVisibilityOnUiThread();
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
                updateVideoFabVisibilityOnUiThread();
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

                // Immediately reject background / non-gesture popups when AdBlocker is ON
                if (!isUserGesture && adBlockEnabled && blockPopups && !pageWhitelisted) {
                    emitShieldBlocked(tabId, "redirect", "popup-window");
                    return false;
                }

                // Capture the exact anchor href the user touched (if any) before async transport fires.
                // On sites like getmodsapk.com, clicking Download fires BOTH:
                //   (A) window.open('https://hai8g.com/...') -> onCreateWindow
                //   (B) main WebView navigation to getmodsapk.com/.../download/
                // We NEVER load third-party popup requests into the active main WebView so action (B)
                // is never overwritten.
                String touchedAnchorHref = null;
                try {
                    WebView.HitTestResult hit = view.getHitTestResult();
                    if (
                        hit != null &&
                        (hit.getType() == WebView.HitTestResult.SRC_ANCHOR_TYPE ||
                            hit.getType() == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE)
                    ) {
                        touchedAnchorHref = hit.getExtra();
                    }
                } catch (Exception ignored) {
                    // Ignore hit-test unavailability
                }
                final String hitAnchorUrl = touchedAnchorHref != null ? touchedAnchorHref.trim() : "";

                // Route resultMsg to a headless dummy WebView strictly to inspect the target URL:
                // - Direct binary downloads (.apk/.zip/.mkv/etc.) or blob:/data: -> Orvix downloader
                // - Third-party popup ads (e.g., hai8g.com) -> silently discarded & dummy destroyed
                final WebView transportWebView = new WebView(getContext());
                final boolean[] destroyed = new boolean[] { false };
                final Runnable cleanupTransport = new Runnable() {
                    @Override
                    public void run() {
                        if (destroyed[0]) return;
                        destroyed[0] = true;
                        try {
                            transportWebView.stopLoading();
                            transportWebView.setDownloadListener(null);
                            transportWebView.destroy();
                        } catch (Exception ignored) {
                            // Safe cleanup
                        }
                    }
                };
                // Safety net: guarantee dummy WebView is destroyed even if no navigation fires
                mainHandler.postDelayed(cleanupTransport, 4000L);

                transportWebView.setWebViewClient(new WebViewClient() {
                    private boolean handled = false;

                    private void handlePopupTarget(String targetUrl) {
                        if (handled) return;
                        handled = true;
                        mainHandler.removeCallbacks(cleanupTransport);

                        try {
                            if (targetUrl == null || targetUrl.trim().isEmpty()) {
                                return;
                            }
                            String trimmed = targetUrl.trim();
                            String lower = trimmed.toLowerCase(Locale.ROOT);
                            if ("about:blank".equals(lower)) {
                                return;
                            }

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
                                return;
                            }

                            if (lower.startsWith("http://") || lower.startsWith("https://")) {
                                // 1. Direct binary file download (.apk, .zip, .mkv, .mp4, etc.) ->
                                //    hand off to Orvix's built-in downloader without touching active WebView
                                if (isDirectDownloadUrl(trimmed)) {
                                    enqueueNativeDownload(
                                        tabId,
                                        trimmed,
                                        activeUserAgent,
                                        null,
                                        null,
                                        currentRefererUrl,
                                        -1
                                    );
                                    return;
                                }

                                Uri parsed = Uri.parse(trimmed);
                                String targetHost = parsed.getHost();
                                boolean sameSite =
                                    targetHost != null &&
                                    pageHost != null &&
                                    isSameSiteHost(targetHost, pageHost);
                                boolean knownAdOrScam =
                                    (targetHost != null &&
                                        !sameSite &&
                                        (isHostInSet(targetHost, blockedDomains) ||
                                            isHostInSet(targetHost, redirectDomains))) ||
                                    matchesUrlToken(trimmed);
                                boolean matchesTouchedAnchor =
                                    !hitAnchorUrl.isEmpty() && hitAnchorUrl.equalsIgnoreCase(trimmed);

                                // 2. Cromite-style popup blocking:
                                //    Silently discard ALL third-party popup windows (like hai8g.com)
                                //    and any known ad/scam popup without ever calling view.loadUrl().
                                if (adBlockEnabled && !pageWhitelisted) {
                                    if (!sameSite || knownAdOrScam) {
                                        emitShieldBlocked(tabId, "redirect", trimmed);
                                        return;
                                    }
                                    // For same-site targets, ONLY follow an explicit user-tapped
                                    // same-site <a target="_blank"> link; discard simultaneous JS popups
                                    if (!matchesTouchedAnchor) {
                                        emitShieldBlocked(tabId, "redirect", trimmed);
                                        return;
                                    }
                                } else {
                                    // Even when AdBlocker is OFF or site is whitelisted, never let a
                                    // non-anchor third-party popup overwrite a simultaneous main navigation
                                    if (!sameSite && !matchesTouchedAnchor) {
                                        return;
                                    }
                                }

                                if (currentRefererUrl != null && !currentRefererUrl.isEmpty()) {
                                    Map<String, String> headers = new HashMap<>();
                                    headers.put("Referer", currentRefererUrl);
                                    view.loadUrl(trimmed, headers);
                                } else {
                                    view.loadUrl(trimmed);
                                }
                            } else {
                                // Block external intent schemes launched from background/third-party popups
                                if (adBlockEnabled && !pageWhitelisted && hitAnchorUrl.isEmpty()) {
                                    emitShieldBlocked(tabId, "redirect", trimmed);
                                    return;
                                }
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
                        } finally {
                            cleanupTransport.run();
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
                        mainHandler.removeCallbacks(cleanupTransport);
                        enqueueNativeDownload(
                            tabId,
                            url,
                            userAgent,
                            contentDisposition,
                            mimetype,
                            currentRefererUrl,
                            contentLength
                        );
                        cleanupTransport.run();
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
                if (request == null || request.getResources() == null) return;
                final String[] resources = request.getResources();
                boolean wantsAudio = false;
                for (String res : resources) {
                    if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                        wantsAudio = true;
                        break;
                    }
                }

                if (wantsAudio) {
                    MainActivity.requestAudioPermission(granted -> {
                        if (getActivity() == null) return;
                        getActivity().runOnUiThread(() -> {
                            try {
                                if (granted) {
                                    request.grant(resources);
                                } else {
                                    request.deny();
                                }
                            } catch (Exception ignored) {
                                // Request may have already been canceled by page navigation
                            }
                        });
                    });
                    return;
                }

                List<String> granted = new ArrayList<>();
                for (String res : resources) {
                    if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) && allowCamera) {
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
                hideCustomFullscreenViewOnUiThread();
            }
        });

        // Built-in Orvix ForegroundService download listener (User-Agent, Referer, Cookie & blob/data support)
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
                    null,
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

    private void hideCustomFullscreenViewOnUiThread() {
        if (customFullscreenView == null || getActivity() == null) return;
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

    /**
     * JavaScript interface exposed as `window.OrvixMediaBridge` inside every WebView tab
     * so detected `<video>` / `<source>` / XHR / Fetch playable video streams are reported
     * to Orvix's Smart Video Sniffer and trigger the floating `↓ Download Video` pill.
     */
    private final class OrvixMediaBridge {

        private final String tabId;

        OrvixMediaBridge(String tabId) {
            this.tabId = tabId;
        }

        @JavascriptInterface
        public void onVideoDetected(
            final String url,
            final String format,
            final String quality,
            final String title,
            final String mimeType
        ) {
            if (!streamSnifferEnabled || url == null || url.trim().isEmpty()) return;
            registerDetectedVideoStream(tabId, url.trim(), format, quality, title, mimeType);
        }
    }

    private static boolean isSupportedVideoPlatformUrl(String url) {
        if (url == null || url.trim().isEmpty()) return false;
        try {
            Uri uri = Uri.parse(url.trim());
            String host = uri.getHost();
            if (host == null || host.isEmpty()) return false;
            String h = host.toLowerCase(Locale.ROOT);
            return (
                h.equals("youtube.com") ||
                h.endsWith(".youtube.com") ||
                h.equals("youtu.be") ||
                h.equals("instagram.com") ||
                h.endsWith(".instagram.com") ||
                h.equals("facebook.com") ||
                h.endsWith(".facebook.com") ||
                h.equals("fb.watch") ||
                h.equals("x.com") ||
                h.endsWith(".x.com") ||
                h.equals("twitter.com") ||
                h.endsWith(".twitter.com")
            );
        } catch (Exception e) {
            return false;
        }
    }

    private void inspectNetworkVideoRequest(final String tabId, final String reqUrl) {
        if (reqUrl == null || reqUrl.isEmpty()) return;
        String lower = reqUrl.toLowerCase(Locale.ROOT);
        if (!lower.startsWith("http://") && !lower.startsWith("https://")) return;

        // Strip query/fragment for extension matching
        String pathPart = lower;
        int qIdx = pathPart.indexOf('?');
        if (qIdx >= 0) pathPart = pathPart.substring(0, qIdx);
        int hIdx = pathPart.indexOf('#');
        if (hIdx >= 0) pathPart = pathPart.substring(0, hIdx);

        // Ignore small HLS/DASH segment chunks and non-video assets
        if (
            pathPart.endsWith(".ts") ||
            pathPart.endsWith(".m4s") ||
            pathPart.endsWith(".vtt") ||
            pathPart.endsWith(".srt") ||
            pathPart.endsWith(".js") ||
            pathPart.endsWith(".css") ||
            pathPart.endsWith(".png") ||
            pathPart.endsWith(".jpg") ||
            pathPart.endsWith(".jpeg") ||
            pathPart.endsWith(".webp") ||
            pathPart.endsWith(".gif")
        ) {
            return;
        }

        String format = null;
        String mimeType = "video/mp4";
        if (pathPart.endsWith(".mp4") || pathPart.endsWith(".m4v") || lower.contains("mime=video%2fmp4")) {
            format = "MP4";
            mimeType = "video/mp4";
        } else if (pathPart.endsWith(".m3u8") || lower.contains("format=m3u8")) {
            format = "HLS/M3U8";
            mimeType = "application/vnd.apple.mpegurl";
        } else if (pathPart.endsWith(".webm") || lower.contains("mime=video%2fwebm")) {
            format = "WEBM";
            mimeType = "video/webm";
        } else if (pathPart.endsWith(".mpd")) {
            format = "DASH";
            mimeType = "application/dash+xml";
        } else if (pathPart.endsWith(".mkv")) {
            format = "MKV";
            mimeType = "video/x-matroska";
        } else if (pathPart.endsWith(".mov")) {
            format = "MP4";
            mimeType = "video/quicktime";
        }

        if (format == null) return;
        registerDetectedVideoStream(tabId, reqUrl, format, guessQualityFromUrl(reqUrl), "", mimeType);
    }

    private static String guessQualityFromUrl(String url) {
        if (url == null) return "";
        String lower = url.toLowerCase(Locale.ROOT);
        if (lower.contains("2160p") || lower.contains("4k")) return "2160p";
        if (lower.contains("1440p")) return "1440p";
        if (lower.contains("1080p") || lower.contains("_1080") || lower.contains("-1080")) return "1080p";
        if (lower.contains("720p") || lower.contains("_720") || lower.contains("-720")) return "720p";
        if (lower.contains("480p") || lower.contains("_480") || lower.contains("-480")) return "480p";
        if (lower.contains("360p") || lower.contains("_360") || lower.contains("-360")) return "360p";
        return "";
    }

    private void registerDetectedVideoStream(
        final String tabId,
        final String videoUrl,
        final String rawFormat,
        final String rawQuality,
        final String rawTitle,
        final String rawMime
    ) {
        if (tabId == null || videoUrl == null || videoUrl.isEmpty()) return;
        Set<String> set = tabSniffedVideos.computeIfAbsent(
            tabId,
            k -> ConcurrentHashMap.newKeySet()
        );
        if (set.size() >= 30 || !set.add(videoUrl)) {
            return;
        }

        final String format = (rawFormat != null && !rawFormat.isEmpty()) ? rawFormat : "MP4";
        final String quality = (rawQuality != null && !rawQuality.isEmpty())
            ? rawQuality
            : guessQualityFromUrl(videoUrl);
        final String pageUrl = tabCurrentUrls.getOrDefault(tabId, "");
        final String mimeType = (rawMime != null && !rawMime.isEmpty())
            ? rawMime
            : ("HLS/M3U8".equals(format) ? "application/vnd.apple.mpegurl" : "video/mp4");

        emitVideoDetected(tabId, videoUrl, pageUrl, rawTitle, format, quality, mimeType, -1L);
        mainHandler.post(this::updateVideoFabVisibilityOnUiThread);

        // Probe file size asynchronously for direct video files (skip HLS/DASH playlists)
        if (!"HLS/M3U8".equals(format) && !"DASH".equals(format)) {
            ioExecutor.execute(() -> {
                long sizeBytes = probeContentLength(videoUrl, pageUrl, tabId);
                if (sizeBytes > 0) {
                    emitVideoDetected(
                        tabId,
                        videoUrl,
                        pageUrl,
                        rawTitle,
                        format,
                        quality,
                        mimeType,
                        sizeBytes
                    );
                }
            });
        }
    }

    private long probeContentLength(String targetUrl, String refererUrl, String tabId) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(targetUrl).openConnection();
            conn.setRequestMethod("HEAD");
            conn.setConnectTimeout(4500);
            conn.setReadTimeout(4500);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("User-Agent", resolveUserAgentForTab(tabId));
            String cookies = CookieManager.getInstance().getCookie(targetUrl);
            if (cookies != null && !cookies.isEmpty()) {
                conn.setRequestProperty("Cookie", cookies);
            }
            if (refererUrl != null && !refererUrl.isEmpty()) {
                conn.setRequestProperty("Referer", refererUrl);
            }
            int code = conn.getResponseCode();
            if (code >= 200 && code < 400) {
                long len = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                    ? conn.getContentLengthLong()
                    : conn.getContentLength();
                return len > 0 ? len : -1L;
            }
        } catch (Exception ignored) {
            // Optional metadata probe
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
        return -1L;
    }

    private void emitVideoDetected(
        String tabId,
        String url,
        String pageUrl,
        String title,
        String format,
        String quality,
        String mimeType,
        long sizeBytes
    ) {
        JSObject payload = new JSObject();
        payload.put("tabId", tabId != null ? tabId : "");
        payload.put("url", url != null ? url : "");
        payload.put("pageUrl", pageUrl != null ? pageUrl : "");
        payload.put("title", title != null ? title : "");
        payload.put("format", format != null ? format : "MP4");
        payload.put("quality", quality != null ? quality : "");
        payload.put("mimeType", mimeType != null ? mimeType : "video/mp4");
        payload.put("sizeBytes", sizeBytes);
        notifyListeners("videoDetected", payload);
    }

    private String resolveUserAgentForTab(String tabId) {
        if (tabId != null) {
            Boolean tabOverride = tabDesktopModes.get(tabId);
            if (tabOverride != null) {
                return tabOverride ? DESKTOP_CHROME_UA : DEFAULT_MOBILE_UA;
            }
        }
        if (desktopMode) {
            return DESKTOP_CHROME_UA;
        }
        return (activeUserAgent != null && !activeUserAgent.isEmpty())
            ? activeUserAgent
            : DEFAULT_MOBILE_UA;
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
        enqueueNativeDownload(
            tabId,
            null,
            url,
            userAgent,
            contentDisposition,
            mimetype,
            refererUrl,
            contentLength
        );
    }

    private void enqueueNativeDownload(
        final String tabId,
        final String providedDownloadId,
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

        ensureNotificationPermissionOnUiThread();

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

        // 3. Handle http:/https: direct downloads strictly via Orvix's built-in ForegroundService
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

        final String downloadId = (providedDownloadId != null && !providedDownloadId.trim().isEmpty())
            ? providedDownloadId.trim()
            : "dl-" + System.currentTimeMillis() + "-" + Math.abs(trimmedUrl.hashCode() % 10000);
        final String resolvedMime = resolveMimeType(trimmedUrl, mimetype);
        final String filename = sanitizeFilename(
            URLUtil.guessFileName(trimmedUrl, contentDisposition, resolvedMime)
        );
        final String effectiveUa = (userAgent != null && !userAgent.trim().isEmpty())
            ? userAgent.trim()
            : activeUserAgent;

        // Collect session cookies for both the download host and the referring page host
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

        Intent serviceIntent = new Intent(getContext(), OrvixDownloadService.class);
        serviceIntent.setAction(OrvixDownloadService.ACTION_START);
        serviceIntent.putExtra(OrvixDownloadService.EXTRA_ID, downloadId);
        serviceIntent.putExtra(OrvixDownloadService.EXTRA_URL, trimmedUrl);
        serviceIntent.putExtra(OrvixDownloadService.EXTRA_FILENAME, filename);
        serviceIntent.putExtra(OrvixDownloadService.EXTRA_MIME_TYPE, resolvedMime);
        serviceIntent.putExtra(OrvixDownloadService.EXTRA_USER_AGENT, effectiveUa);
        serviceIntent.putExtra(OrvixDownloadService.EXTRA_COOKIE, cookies != null ? cookies : "");
        serviceIntent.putExtra(OrvixDownloadService.EXTRA_REFERER, effectiveReferer);
        serviceIntent.putExtra(OrvixDownloadService.EXTRA_CONTENT_LENGTH, contentLength);

        try {
            ContextCompat.startForegroundService(getContext(), serviceIntent);
        } catch (Exception startErr) {
            try {
                getContext().startService(serviceIntent);
            } catch (Exception ignored) {
                showNativeToast("Unable to start download service");
            }
        }

        emitDownloadEvent(
            downloadId,
            tabId,
            trimmedUrl,
            filename,
            resolvedMime,
            contentLength,
            true
        );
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

            Uri savedUri = null;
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
                    savedUri = itemUri;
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
                savedUri = Uri.fromFile(outFile);
            }

            // Show Orvix Browser's own branded completion notification (no system DownloadManager)
            Intent notifyIntent = new Intent(getContext(), OrvixDownloadService.class);
            notifyIntent.setAction(OrvixDownloadService.ACTION_NOTIFY_COMPLETED);
            notifyIntent.putExtra(OrvixDownloadService.EXTRA_FILENAME, filename);
            notifyIntent.putExtra(OrvixDownloadService.EXTRA_MIME_TYPE, resolvedMime);
            if (savedUri != null) {
                notifyIntent.putExtra(OrvixDownloadService.EXTRA_CONTENT_URI, savedUri.toString());
            }
            try {
                getContext().startService(notifyIntent);
            } catch (Exception ignored) {
                // Safe fallback
            }

            String downloadId = "dl-blob-" + System.currentTimeMillis();
            showNativeToast("Saved to Downloads: " + filename);
            emitDownloadEvent(
                downloadId,
                tabId,
                "downloads://" + filename,
                filename,
                resolvedMime,
                fileBytes.length,
                true
            );
            dispatchDownloadProgress(
                downloadId,
                "downloads://" + filename,
                filename,
                resolvedMime,
                "completed",
                fileBytes.length,
                fileBytes.length,
                0L,
                100,
                savedUri != null ? savedUri.toString() : ""
            );
        } catch (Exception e) {
            showNativeToast("Failed to save downloaded file");
        }
    }

    private void emitDownloadEvent(
        String downloadId,
        String tabId,
        String url,
        String filename,
        String mimetype,
        long contentLength,
        boolean nativeHandled
    ) {
        JSObject payload = new JSObject();
        payload.put("id", downloadId != null ? downloadId : "");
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

        // Attach Smart Video Sniffer DOM/Media observer when enabled
        if (streamSnifferEnabled) {
            view.evaluateJavascript(VIDEO_SNIFFER_HELPER_JS, null);
        }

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

    private static boolean isDirectDownloadUrl(String url) {
        if (url == null || url.trim().isEmpty()) return false;
        try {
            Uri uri = Uri.parse(url.trim());
            String path = uri.getPath();
            if (path == null || path.isEmpty()) return false;
            String lowerPath = path.toLowerCase(Locale.ROOT);
            int lastSlash = lowerPath.lastIndexOf('/');
            String segment = lastSlash >= 0 ? lowerPath.substring(lastSlash + 1) : lowerPath;
            int dot = segment.lastIndexOf('.');
            if (dot <= 0 || dot >= segment.length() - 1) return false;
            String ext = segment.substring(dot + 1);
            return (
                "apk".equals(ext) ||
                "xapk".equals(ext) ||
                "apks".equals(ext) ||
                "obb".equals(ext) ||
                "zip".equals(ext) ||
                "rar".equals(ext) ||
                "7z".equals(ext) ||
                "tar".equals(ext) ||
                "gz".equals(ext) ||
                "bz2".equals(ext) ||
                "xz".equals(ext) ||
                "mp4".equals(ext) ||
                "mkv".equals(ext) ||
                "webm".equals(ext) ||
                "avi".equals(ext) ||
                "mov".equals(ext) ||
                "m4v".equals(ext) ||
                "mp3".equals(ext) ||
                "flac".equals(ext) ||
                "aac".equals(ext) ||
                "wav".equals(ext) ||
                "m4a".equals(ext) ||
                "ogg".equals(ext) ||
                "pdf".equals(ext) ||
                "doc".equals(ext) ||
                "docx".equals(ext) ||
                "xls".equals(ext) ||
                "xlsx".equals(ext) ||
                "ppt".equals(ext) ||
                "pptx".equals(ext) ||
                "epub".equals(ext) ||
                "iso".equals(ext) ||
                "exe".equals(ext) ||
                "dmg".equals(ext) ||
                "msi".equals(ext) ||
                "deb".equals(ext) ||
                "bin".equals(ext)
            );
        } catch (Exception e) {
            return false;
        }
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
        updateVideoFabVisibilityOnUiThread();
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
                String expectedUa = resolveUserAgentForTab(tabId);
                if (!expectedUa.equals(ws.getUserAgentString())) {
                    ws.setUserAgentString(expectedUa);
                }
            }

            isContainerVisible = visible;
            hostContainer.setVisibility(visible ? View.VISIBLE : View.GONE);
            showTabWebViewOnUiThread(tabId);

            // Strictly load ONLY for newly created WebViews or explicit UI navigations/reloads —
            // NEVER re-call loadUrl() during live HTTP 301/302 redirect chains or when switching back
            // to an existing tab WebView (calling loadUrl overwrites Chromium's back/forward stack!).
            String existingUrl = wv.getUrl();
            String trackedUrl = tabCurrentUrls.get(tabId);
            boolean alreadyLoadedSameUrl =
                url != null &&
                !url.isEmpty() &&
                (url.equals(existingUrl) || url.equals(trackedUrl));
            boolean needsLoad =
                isNewWebView ||
                forceReload ||
                (shouldLoad && !alreadyLoadedSameUrl);
            if (url != null && !url.isEmpty() && needsLoad) {
                recordTabUrl(tabId, url);
                if (customReferer != null && !customReferer.isEmpty()) {
                    Map<String, String> headers = new HashMap<>();
                    headers.put("Referer", customReferer);
                    wv.loadUrl(url, headers);
                } else {
                    wv.loadUrl(url);
                }
            } else if (!isNewWebView && existingUrl != null && !existingUrl.isEmpty() && !"about:blank".equalsIgnoreCase(existingUrl)) {
                recordTabUrl(tabId, existingUrl);
                JSObject payload = new JSObject();
                payload.put("tabId", tabId);
                payload.put("url", existingUrl);
                payload.put("canGoBack", wv.canGoBack());
                payload.put("canGoForward", wv.canGoForward());
                notifyListeners("urlUpdated", payload);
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
            updateVideoFabVisibilityOnUiThread();
            call.resolve();
        });
    }

    @PluginMethod
    public void setOverlayOpen(PluginCall call) {
        overlayOpen = Boolean.TRUE.equals(call.getBoolean("open", false));
        getActivity().runOnUiThread(this::updateVideoFabVisibilityOnUiThread);
        call.resolve();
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
        tabDesktopModes.remove(tabId);
        tabSniffedVideos.remove(tabId);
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
            updateVideoFabVisibilityOnUiThread();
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
            for (Map.Entry<String, WebView> entry : tabWebViews.entrySet()) {
                WebView wv = entry.getValue();
                wv.getSettings().setUserAgentString(resolveUserAgentForTab(entry.getKey()));
                wv.getSettings().setUseWideViewPort(true);
                wv.getSettings().setLoadWithOverviewMode(true);
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setTabDesktopMode(PluginCall call) {
        final String tabId = call.getString("tabId", activeTabId);
        final boolean enabled = Boolean.TRUE.equals(call.getBoolean("desktopMode", false));
        final boolean shouldReload = Boolean.TRUE.equals(call.getBoolean("reload", true));
        if (tabId == null || tabId.isEmpty()) {
            call.resolve();
            return;
        }
        tabDesktopModes.put(tabId, enabled);
        getActivity().runOnUiThread(() -> {
            WebView wv = tabWebViews.get(tabId);
            if (wv != null) {
                WebSettings ws = wv.getSettings();
                ws.setUserAgentString(enabled ? DESKTOP_CHROME_UA : DEFAULT_MOBILE_UA);
                ws.setUseWideViewPort(true);
                ws.setLoadWithOverviewMode(true);
                if (shouldReload) {
                    String currentUrl = wv.getUrl();
                    if (currentUrl != null && !currentUrl.isEmpty() && !"about:blank".equalsIgnoreCase(currentUrl)) {
                        wv.reload();
                    }
                }
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setStreamSnifferEnabled(PluginCall call) {
        streamSnifferEnabled = Boolean.TRUE.equals(call.getBoolean("enabled", true));
        getActivity().runOnUiThread(() -> {
            if (streamSnifferEnabled) {
                for (WebView wv : tabWebViews.values()) {
                    wv.evaluateJavascript(VIDEO_SNIFFER_HELPER_JS, null);
                }
            }
            updateVideoFabVisibilityOnUiThread();
            call.resolve();
        });
    }

    @PluginMethod
    public void resolveVideoApi(PluginCall call) {
        final String endpoint = call.getString("endpoint", "");
        final String body = call.getString("body", "{}");
        final String apiKey = call.getString("apiKey", "");
        if (endpoint == null || endpoint.trim().isEmpty()) {
            call.reject("Missing resolver endpoint URL");
            return;
        }

        ioExecutor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                conn = (HttpURLConnection) new URL(endpoint.trim()).openConnection();
                conn.setRequestMethod("POST");
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(20000);
                conn.setDoOutput(true);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("Accept", "application/json");
                conn.setRequestProperty("Content-Type", "application/json");
                conn.setRequestProperty("User-Agent", DESKTOP_CHROME_UA);
                if (apiKey != null && !apiKey.trim().isEmpty()) {
                    String trimmedKey = apiKey.trim();
                    if (trimmedKey.contains(" ")) {
                        conn.setRequestProperty("Authorization", trimmedKey);
                    } else {
                        conn.setRequestProperty("Authorization", "Api-Key " + trimmedKey);
                    }
                }

                byte[] payloadBytes = (body != null ? body : "{}").getBytes(StandardCharsets.UTF_8);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(payloadBytes);
                    os.flush();
                }

                int status = conn.getResponseCode();
                InputStream stream = (status >= 200 && status < 400)
                    ? conn.getInputStream()
                    : conn.getErrorStream();
                String responseBody = "";
                if (stream != null) {
                    try (
                        InputStream in = stream;
                        ByteArrayOutputStream baos = new ByteArrayOutputStream()
                    ) {
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n = in.read(buf)) != -1) {
                            baos.write(buf, 0, n);
                        }
                        responseBody = new String(baos.toByteArray(), StandardCharsets.UTF_8);
                    }
                }

                JSObject res = new JSObject();
                res.put("status", status);
                res.put("ok", status >= 200 && status < 300);
                res.put("body", responseBody);
                call.resolve(res);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Resolver request failed");
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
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
                // Keep multi-window routing active so WebChromeClient.onCreateWindow inspects
                // and silently discards third-party ad popups without overwriting the main WebView
                wv.getSettings().setSupportMultipleWindows(true);
                wv.getSettings().setJavaScriptCanOpenWindowsAutomatically(!(adBlockEnabled && blockPopups));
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
        final String id = call.getString("id", "");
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
            id,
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
    public void pauseDownload(PluginCall call) {
        final String id = call.getString("id", "");
        if (id != null && !id.trim().isEmpty()) {
            Intent intent = new Intent(getContext(), OrvixDownloadService.class);
            intent.setAction(OrvixDownloadService.ACTION_PAUSE);
            intent.putExtra(OrvixDownloadService.EXTRA_ID, id.trim());
            try {
                getContext().startService(intent);
            } catch (Exception ignored) {
                // Safe fallback
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void resumeDownload(PluginCall call) {
        final String id = call.getString("id", "");
        if (id != null && !id.trim().isEmpty()) {
            Intent intent = new Intent(getContext(), OrvixDownloadService.class);
            intent.setAction(OrvixDownloadService.ACTION_RESUME);
            intent.putExtra(OrvixDownloadService.EXTRA_ID, id.trim());
            try {
                ContextCompat.startForegroundService(getContext(), intent);
            } catch (Exception e) {
                try {
                    getContext().startService(intent);
                } catch (Exception ignored) {
                    // Safe fallback
                }
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        final String id = call.getString("id", "");
        if (id != null && !id.trim().isEmpty()) {
            Intent intent = new Intent(getContext(), OrvixDownloadService.class);
            intent.setAction(OrvixDownloadService.ACTION_CANCEL);
            intent.putExtra(OrvixDownloadService.EXTRA_ID, id.trim());
            try {
                getContext().startService(intent);
            } catch (Exception ignored) {
                // Safe fallback
            }
        }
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

    @PluginMethod
    public void requestMicrophonePermission(PluginCall call) {
        MainActivity.requestAudioPermission(granted -> {
            JSObject result = new JSObject();
            result.put("granted", granted);
            call.resolve(result);
        });
    }

    @PluginMethod
    public void startVoiceSearch(PluginCall call) {
        MainActivity.startNativeVoiceSearch((transcript, error) -> {
            JSObject result = new JSObject();
            result.put("transcript", transcript != null ? transcript : "");
            if (error != null) {
                result.put("error", error);
            }
            call.resolve(result);
        });
    }

    /**
     * Downloads and decodes the image into an Android Bitmap, writes a PNG file to
     * app cache, and places a FileProvider content:// URI into ClipboardManager via
     * ClipData.newUri(...) so pasting into WhatsApp, Telegram, or any app pastes the
     * actual image (never the URL text).
     */
    @PluginMethod
    public void copyImageToClipboard(PluginCall call) {
        final String imageUrl = call.getString("imageUrl", "");
        final String referer = call.getString("referer", "");
        if (imageUrl == null || imageUrl.trim().isEmpty()) {
            JSObject res = new JSObject();
            res.put("copied", false);
            call.resolve(res);
            return;
        }

        final String trimmed = imageUrl.trim();
        ioExecutor.execute(() -> {
            try {
                byte[] imageBytes = fetchImageBytes(trimmed, referer);
                if (imageBytes == null || imageBytes.length == 0) {
                    resolveBooleanResult(call, "copied", false);
                    return;
                }

                Bitmap bitmap = BitmapFactory.decodeByteArray(imageBytes, 0, imageBytes.length);
                if (bitmap == null) {
                    resolveBooleanResult(call, "copied", false);
                    return;
                }

                File clipDir = new File(getContext().getCacheDir(), "orvix_clipboard");
                if (!clipDir.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    clipDir.mkdirs();
                }
                File[] oldFiles = clipDir.listFiles();
                if (oldFiles != null) {
                    for (File old : oldFiles) {
                        //noinspection ResultOfMethodCallIgnored
                        old.delete();
                    }
                }

                File outFile = new File(clipDir, "orvix_copied_" + System.currentTimeMillis() + ".png");
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    bitmap.compress(Bitmap.CompressFormat.PNG, 100, fos);
                    fos.flush();
                } finally {
                    bitmap.recycle();
                }

                final Uri imageUri = FileProvider.getUriForFile(
                    getContext(),
                    getContext().getPackageName() + ".fileprovider",
                    outFile
                );

                if (getActivity() == null) {
                    resolveBooleanResult(call, "copied", false);
                    return;
                }

                getActivity().runOnUiThread(() -> {
                    try {
                        ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(
                            Context.CLIPBOARD_SERVICE
                        );
                        if (clipboard != null) {
                            ClipData clip = ClipData.newUri(
                                getContext().getContentResolver(),
                                "Image",
                                imageUri
                            );
                            clipboard.setPrimaryClip(clip);
                            resolveBooleanResult(call, "copied", true);
                            return;
                        }
                    } catch (Exception ignored) {
                        // Fall through
                    }
                    resolveBooleanResult(call, "copied", false);
                });
            } catch (Exception e) {
                resolveBooleanResult(call, "copied", false);
            }
        });
    }

    /**
     * Opens a downloaded file cleanly via MainActivity.installApk (for .apk packages) or
     * Intent.ACTION_VIEW with FileProvider / MediaStore content:// URI and
     * FLAG_GRANT_READ_URI_PERMISSION.
     */
    @PluginMethod
    public void openDownloadedFile(PluginCall call) {
        final String localUriStr = call.getString("localUri", "");
        final String filename = call.getString("filename", "");
        final String providedMime = call.getString("mimeType", "");

        ioExecutor.execute(() -> {
            try {
                if (isApkDownload(filename, providedMime, localUriStr)) {
                    final File apkFile = resolveApkFileForInstall(localUriStr, filename);
                    if (apkFile == null || !apkFile.exists() || getActivity() == null) {
                        resolveBooleanResult(call, "opened", false);
                        return;
                    }
                    getActivity().runOnUiThread(() -> {
                        boolean launched = MainActivity.installApk(apkFile);
                        resolveBooleanResult(call, "opened", launched);
                    });
                    return;
                }

                Uri targetUri = resolveDownloadedContentUri(localUriStr, filename);
                if (targetUri == null) {
                    resolveBooleanResult(call, "opened", false);
                    return;
                }

                String resolvedMime = resolveOpenMimeType(filename, providedMime, targetUri);
                final Uri finalUri = targetUri;
                final String finalMime = resolvedMime;

                if (getActivity() == null) {
                    resolveBooleanResult(call, "opened", false);
                    return;
                }

                getActivity().runOnUiThread(() -> {
                    boolean launched = launchViewIntent(finalUri, finalMime);
                    if (!launched && finalMime.startsWith("image/") && !"image/*".equals(finalMime)) {
                        launched = launchViewIntent(finalUri, "image/*");
                    }
                    if (!launched && !"*/*".equals(finalMime)) {
                        launched = launchViewIntent(finalUri, "*/*");
                    }
                    resolveBooleanResult(call, "opened", launched);
                });
            } catch (Exception e) {
                resolveBooleanResult(call, "opened", false);
            }
        });
    }

    private static boolean isApkDownload(String filename, String mimeType, String localUriStr) {
        if (
            mimeType != null &&
            "application/vnd.android.package-archive".equalsIgnoreCase(mimeType.trim())
        ) {
            return true;
        }
        if (filename != null && filename.trim().toLowerCase(Locale.ROOT).endsWith(".apk")) {
            return true;
        }
        if (localUriStr != null && localUriStr.trim().toLowerCase(Locale.ROOT).endsWith(".apk")) {
            return true;
        }
        return false;
    }

    @SuppressWarnings("deprecation")
    private File resolveApkFileForInstall(String localUriStr, String filename) {
        // 1. Direct file:// URI if readable
        if (localUriStr != null && !localUriStr.trim().isEmpty()) {
            try {
                Uri parsed = Uri.parse(localUriStr.trim());
                if ("file".equalsIgnoreCase(parsed.getScheme()) && parsed.getPath() != null) {
                    File direct = new File(parsed.getPath());
                    if (direct.exists() && direct.canRead() && direct.length() > 0) {
                        return direct;
                    }
                }
            } catch (Exception ignored) {
                // Fall through
            }
        }

        String cleanName = sanitizeFilename(
            (filename != null && !filename.trim().isEmpty())
                ? filename
                : "orvix_install_" + System.currentTimeMillis() + ".apk"
        );
        if (!cleanName.toLowerCase(Locale.ROOT).endsWith(".apk")) {
            cleanName = cleanName + ".apk";
        }

        // 2. Public Downloads directory File if directly readable
        try {
            File downloadsDir = Environment.getExternalStoragePublicDirectory(
                Environment.DIRECTORY_DOWNLOADS
            );
            if (downloadsDir != null) {
                File candidate = new File(downloadsDir, cleanName);
                if (candidate.exists() && candidate.canRead() && candidate.length() > 0) {
                    return candidate;
                }
            }
        } catch (Exception ignored) {
            // Fall through to MediaStore content:// stream copy
        }

        // 3. Copy MediaStore content:// URI into app cache/orvix_apks so FileProvider.getUriForFile
        //    produces a reliable content:// URI accepted by Package Installer on Android 8-15
        Uri contentUri = resolveDownloadedContentUri(localUriStr, filename);
        if (contentUri == null) {
            return null;
        }

        try {
            File apkCacheDir = new File(getContext().getCacheDir(), "orvix_apks");
            if (!apkCacheDir.exists()) {
                //noinspection ResultOfMethodCallIgnored
                apkCacheDir.mkdirs();
            }
            File[] staleFiles = apkCacheDir.listFiles();
            if (staleFiles != null) {
                for (File stale : staleFiles) {
                    if (!stale.getName().equals(cleanName)) {
                        //noinspection ResultOfMethodCallIgnored
                        stale.delete();
                    }
                }
            }

            File cachedApk = new File(apkCacheDir, cleanName);
            try (
                InputStream in = getContext().getContentResolver().openInputStream(contentUri);
                FileOutputStream out = new FileOutputStream(cachedApk)
            ) {
                if (in == null) {
                    return null;
                }
                byte[] buf = new byte[16 * 1024];
                int n;
                while ((n = in.read(buf)) != -1) {
                    out.write(buf, 0, n);
                }
                out.flush();
            }
            return (cachedApk.exists() && cachedApk.length() > 0) ? cachedApk : null;
        } catch (Exception e) {
            return null;
        }
    }

    private void resolveBooleanResult(PluginCall call, String key, boolean value) {
        JSObject res = new JSObject();
        res.put(key, value);
        call.resolve(res);
    }

    private boolean launchViewIntent(Uri uri, String mimeType) {
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, mimeType);
            intent.addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION
            );
            getContext().startActivity(intent);
            return true;
        } catch (Exception e) {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri, mimeType);
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                Intent chooser = Intent.createChooser(intent, "Open with");
                chooser.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION
                );
                getContext().startActivity(chooser);
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    @SuppressWarnings("deprecation")
    private Uri resolveDownloadedContentUri(String localUriStr, String filename) {
        // 1. Try stored localUri first (MediaStore content:// or file:// wrapped in FileProvider)
        if (localUriStr != null && !localUriStr.trim().isEmpty()) {
            try {
                Uri parsed = Uri.parse(localUriStr.trim());
                if ("content".equalsIgnoreCase(parsed.getScheme())) {
                    return parsed;
                }
                if ("file".equalsIgnoreCase(parsed.getScheme()) && parsed.getPath() != null) {
                    File f = new File(parsed.getPath());
                    if (f.exists()) {
                        return FileProvider.getUriForFile(
                            getContext(),
                            getContext().getPackageName() + ".fileprovider",
                            f
                        );
                    }
                }
            } catch (Exception ignored) {
                // Fall through to lookup by filename
            }
        }

        if (filename == null || filename.trim().isEmpty()) {
            return null;
        }
        String cleanName = sanitizeFilename(filename);

        // 2. Query MediaStore.Downloads by DISPLAY_NAME on Android 10+
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            String[] projection = new String[] { MediaStore.Downloads._ID };
            String selection = MediaStore.MediaColumns.DISPLAY_NAME + " = ?";
            String[] selectionArgs = new String[] { cleanName };
            try (
                Cursor cursor = getContext()
                    .getContentResolver()
                    .query(
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                        projection,
                        selection,
                        selectionArgs,
                        MediaStore.MediaColumns.DATE_ADDED + " DESC"
                    )
            ) {
                if (cursor != null && cursor.moveToFirst()) {
                    long rowId = cursor.getLong(0);
                    return Uri.withAppendedPath(
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                        String.valueOf(rowId)
                    );
                }
            } catch (Exception ignored) {
                // Fall through to public Downloads directory lookup
            }
        }

        // 3. Fallback to Environment.DIRECTORY_DOWNLOADS file wrapped via FileProvider
        try {
            File downloadsDir = Environment.getExternalStoragePublicDirectory(
                Environment.DIRECTORY_DOWNLOADS
            );
            if (downloadsDir != null) {
                File candidate = new File(downloadsDir, cleanName);
                if (candidate.exists()) {
                    return FileProvider.getUriForFile(
                        getContext(),
                        getContext().getPackageName() + ".fileprovider",
                        candidate
                    );
                }
            }
        } catch (Exception ignored) {
            // Unable to locate file
        }
        return null;
    }

    private String resolveOpenMimeType(String filename, String providedMime, Uri uri) {
        if (
            providedMime != null &&
            !providedMime.trim().isEmpty() &&
            !"application/octet-stream".equalsIgnoreCase(providedMime.trim())
        ) {
            return providedMime.trim();
        }
        if (filename != null && !filename.isEmpty()) {
            String lower = filename.toLowerCase(Locale.ROOT);
            if (lower.endsWith(".apk")) {
                return "application/vnd.android.package-archive";
            }
            if (
                lower.endsWith(".jpg") ||
                lower.endsWith(".jpeg") ||
                lower.endsWith(".png") ||
                lower.endsWith(".gif") ||
                lower.endsWith(".webp") ||
                lower.endsWith(".bmp") ||
                lower.endsWith(".avif")
            ) {
                return "image/*";
            }
            int dot = lower.lastIndexOf('.');
            if (dot >= 0 && dot < lower.length() - 1) {
                String ext = lower.substring(dot + 1);
                String guessed = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                if (guessed != null && !guessed.isEmpty()) {
                    return guessed;
                }
            }
        }
        try {
            String crType = getContext().getContentResolver().getType(uri);
            if (crType != null && !crType.isEmpty()) {
                return crType;
            }
        } catch (Exception ignored) {
            // Fallback below
        }
        return "*/*";
    }

    private byte[] fetchImageBytes(String imageUrl, String referer) throws Exception {
        if (imageUrl.regionMatches(true, 0, "data:", 0, 5)) {
            int commaIdx = imageUrl.indexOf(',');
            if (commaIdx < 0) return null;
            String base64Part = imageUrl.substring(commaIdx + 1);
            return Base64.decode(base64Part, Base64.DEFAULT);
        }

        if (!imageUrl.regionMatches(true, 0, "http://", 0, 7) &&
            !imageUrl.regionMatches(true, 0, "https://", 0, 8)) {
            return null;
        }

        String currentUrl = imageUrl;
        for (int hops = 0; hops < 6; hops++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(currentUrl).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(20000);
            conn.setRequestMethod("GET");
            if (activeUserAgent != null && !activeUserAgent.isEmpty()) {
                conn.setRequestProperty("User-Agent", activeUserAgent);
            }
            String cookies = CookieManager.getInstance().getCookie(currentUrl);
            if (cookies != null && !cookies.isEmpty()) {
                conn.setRequestProperty("Cookie", cookies);
            }
            if (referer != null && !referer.trim().isEmpty()) {
                conn.setRequestProperty("Referer", referer.trim());
            }
            conn.setRequestProperty("Accept", "image/avif,image/webp,image/apng,image/*,*/*;q=0.8");

            int status = conn.getResponseCode();
            if (
                status == HttpURLConnection.HTTP_MOVED_PERM ||
                status == HttpURLConnection.HTTP_MOVED_TEMP ||
                status == HttpURLConnection.HTTP_SEE_OTHER ||
                status == 307 ||
                status == 308
            ) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) return null;
                currentUrl = new URL(new URL(currentUrl), location.trim()).toString();
                continue;
            }

            if (status < 200 || status >= 300) {
                conn.disconnect();
                return null;
            }

            try (
                InputStream in = conn.getInputStream();
                ByteArrayOutputStream baos = new ByteArrayOutputStream()
            ) {
                byte[] buf = new byte[16 * 1024];
                int n;
                int total = 0;
                int maxBytes = 20 * 1024 * 1024; // 20 MB safety cap
                while ((n = in.read(buf)) != -1) {
                    total += n;
                    if (total > maxBytes) {
                        return null;
                    }
                    baos.write(buf, 0, n);
                }
                return baos.toByteArray();
            } finally {
                conn.disconnect();
            }
        }
        return null;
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
                tabDesktopModes.clear();
                tabSniffedVideos.clear();
                incognitoTabs.clear();
            });
        }
    }
}
