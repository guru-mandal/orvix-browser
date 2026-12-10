package com.mandal.orvix;

import android.Manifest;
import android.app.DownloadManager;
import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.media.MediaScannerConnection;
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
import android.os.SystemClock;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.ShortcutInfoCompat;
import androidx.core.content.pm.ShortcutManagerCompat;
import androidx.core.graphics.drawable.IconCompat;
import android.webkit.CookieManager;
import java.io.FileInputStream;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.util.Clock;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.transformer.Composition;
import androidx.media3.transformer.DefaultDecoderFactory;
import androidx.media3.transformer.ExoPlayerAssetLoader;
import androidx.media3.transformer.EditedMediaItem;
import androidx.media3.transformer.EditedMediaItemSequence;
import androidx.media3.transformer.ExportException;
import androidx.media3.transformer.ExportResult;
import androidx.media3.transformer.Transformer;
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
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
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
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONArray;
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
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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
        "var ext=['.apk','.xapk','.apks','.zip','.rar','.7z','.pdf','.mp3','.m4a','.aac','.wav','.mp4','.m4v','.mov','.mkv','.webm','.avi','.jpg','.jpeg','.png','.gif','.webp','.doc','.docx','.xls','.xlsx','.ppt','.pptx','.tar','.gz','.iso'];" +
        "function direct(u){var p=String(u||'').toLowerCase().split('?')[0].split('#')[0];return ext.some(function(x){return p.endsWith(x);});}" +
        "function bridge(){return window.OrvixDownloadBridge;}" +
        "function saveLocal(u,n,m){var b=bridge();if(!b||typeof b.saveBase64File!=='function')return false;if(/^data:/i.test(u)){b.saveBase64File(u,n||'',m||'');return true;}fetch(u).then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.blob();}).then(function(blob){if(blob.size>67108864)throw Error('Blob exceeds 64 MB bridge limit');var rd=new FileReader();rd.onload=function(){b.saveBase64File(String(rd.result||''),n||'',m||blob.type||'application/octet-stream');};rd.readAsDataURL(blob);}).catch(function(){});return true;}" +
        "var origOpen=window.open;window.open=function(url){var u=String(url||'');var b=bridge();if(b&&u){var low=u.toLowerCase();if(low.indexOf('blob:')===0||low.indexOf('data:')===0){saveLocal(u,'','');return null;}if(direct(u)&&typeof b.startDownload==='function'){b.startDownload(u,'','');return null;}}return origOpen.apply(this,arguments);};" +
        "document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;var href=a.href||a.getAttribute('href')||'';var low=href.toLowerCase();var b=bridge();if(!b)return;" +
        "if(low.indexOf('blob:')===0||low.indexOf('data:')===0){saveLocal(href,a.getAttribute('download')||'',a.getAttribute('type')||'');e.preventDefault();return;}" +
        "if((direct(href)||a.hasAttribute('download'))&&typeof b.startDownload==='function'){b.startDownload(href,a.getAttribute('download')||'',a.getAttribute('type')||'');e.preventDefault();}" +
        "},true);" +
        "})();";
    private static final String YOUTUBE_AD_CLEANER_JS =
        "(function(){if(window.__ORVIX_YT_CLEANER__)return;window.__ORVIX_YT_CLEANER__=true;" +
        "var host=(location.hostname||'').toLowerCase();if(host!=='youtube.com'&&!host.endsWith('.youtube.com'))return;" +
        "var css='ytd-ad-slot-renderer,ytm-promoted-sparkles-web-renderer,ytm-companion-slot-renderer,#player-ads,#masthead-ad,.video-ads,.ytp-ad-module,ytd-display-ad-renderer,ytd-promoted-sparkles-text-search-renderer{display:none!important;visibility:hidden!important;pointer-events:none!important;}';" +
        "function addCss(){if(!document.getElementById('orvix-yt-ad-css')){var s=document.createElement('style');s.id='orvix-yt-ad-css';s.textContent=css;(document.head||document.documentElement).appendChild(s);}}" +
        "function skip(){try{var p=document.querySelector('#movie_player');if(!p||(!p.classList.contains('ad-showing')&&!p.classList.contains('ad-interrupting')))return;" +
        "var v=p.querySelector('video');if(v){v.muted=true;v.volume=0;try{if(Number.isFinite(v.duration)&&v.duration>0&&v.currentTime<v.duration-0.1)v.currentTime=Math.max(0,v.duration-0.05);}catch(e){}}" +
        "var b=p.querySelector('.ytp-ad-skip-button,.ytp-skip-ad-button,.ytp-ad-skip-button-modern');if(b&&!b.disabled)b.click();" +
        "}catch(e){}}" +
        "function clean(){addCss();skip();}" +
        "if(window.MutationObserver&&document.documentElement){var mo=new MutationObserver(clean);mo.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});}" +
        "document.addEventListener('playing',skip,true);document.addEventListener('timeupdate',skip,true);document.addEventListener('loadeddata',skip,true);" +
        "clean();})();";

    /**
     * YouTube player-data filter, installed at document-start where WebView supports it.
     * MeeTube is a native InnerTube client, so its ad-free playback pipeline cannot be copied
     * into a browser WebView. This adapts the compatible part: remove known ad-only fields
     * from /youtubei/v1/player JSON before YouTube's page code consumes the response.
     * Never touches googlevideo media URLs, manifests, signatures, or track metadata.
     */
    private static final String YOUTUBE_PLAYER_FILTER_DOCUMENT_START_JS =
        "(function(){"
        + "if(window.__ORVIX_YT_PLAYER_FILTER__)return;"
        + "var h=(location.hostname||'').toLowerCase();if(h!=='youtube.com'&&!h.endsWith('.youtube.com'))return;"
        + "window.__ORVIX_YT_PLAYER_FILTER__=true;"
        + "var keys={adPlacements:1,adSlots:1,playerAds:1,adBreakHeartbeatParams:1};"
        + "function strip(v,d){if(!v||typeof v!=='object'||d>48)return v;if(Array.isArray(v)){for(var i=0;i<v.length;i++)strip(v[i],d+1);return v;}Object.keys(v).forEach(function(k){if(keys[k]){try{delete v[k];}catch(e){v[k]=undefined;}}else strip(v[k],d+1);});return v;}"
        + "function cleanText(t){try{return JSON.stringify(strip(JSON.parse(t),0));}catch(e){return t;}}"
        + "function isTarget(u){return /\\/youtubei\\/v1\\/(?:player|next)(?:[?/#]|$)/i.test(String(u||''));}"
        + "if(window.fetch){var nf=window.fetch;window.fetch=function(input,init){var u=typeof input==='string'?input:(input&&input.url)||'';var p=nf.apply(this,arguments);if(!isTarget(u))return p;return p.then(function(res){var ct='';try{ct=res.headers.get('content-type')||'';}catch(e){}if(ct.indexOf('json')<0)return res;return res.clone().text().then(function(body){var out=cleanText(body);if(out===body)return res;var headers=new Headers(res.headers);headers.delete('content-length');headers.delete('content-encoding');headers.delete('transfer-encoding');if(res.status===204||res.status===205||res.status===304)return res;return new Response(out,{status:res.status,statusText:res.statusText,headers:headers});}).catch(function(){return res;});});};}"
        + "if(window.XMLHttpRequest){var xo=XMLHttpRequest.prototype.open,xs=XMLHttpRequest.prototype.send;XMLHttpRequest.prototype.open=function(m,u){this.__orvixYTUrl=String(u||'');return xo.apply(this,arguments);};XMLHttpRequest.prototype.send=function(){var x=this;if(isTarget(x.__orvixYTUrl)){x.addEventListener('load',function(){try{if(x.responseType===''||x.responseType==='text'){var raw=x.responseText,out=cleanText(raw);if(out!==raw)Object.defineProperty(x,'responseText',{configurable:true,get:function(){return out;}});}else if(x.responseType==='json'){var obj=strip(x.response,0);Object.defineProperty(x,'response',{configurable:true,get:function(){return obj;}});}}catch(e){}},{once:true});}return xs.apply(this,arguments);};}"
        + "function patchInitial(){try{if(window.ytInitialPlayerResponse)strip(window.ytInitialPlayerResponse,0);if(window.ytInitialData)strip(window.ytInitialData,0);if(window.ytplayer&&window.ytplayer.config&&window.ytplayer.config.args&&window.ytplayer.config.args.player_response){var p=window.ytplayer.config.args.player_response;if(typeof p==='string')window.ytplayer.config.args.player_response=cleanText(p);else strip(p,0);}}catch(e){}}"
        + "function hookInitial(name){var value;try{var desc=Object.getOwnPropertyDescriptor(window,name);if(desc&&!desc.configurable)return;Object.defineProperty(window,name,{configurable:true,enumerable:true,get:function(){return value;},set:function(v){value=strip(v,0);}});}catch(e){}}hookInitial('ytInitialPlayerResponse');hookInitial('ytInitialData');patchInitial();var tries=0;var timer=setInterval(function(){patchInitial();if(++tries>8)clearInterval(timer);},250);"
        + "if(window.MutationObserver&&document.documentElement){var mo=new MutationObserver(patchInitial);mo.observe(document.documentElement,{childList:true,subtree:true});}"
        + "})();";

    // Baseline cross-site ad delivery domains. The live filter engine can add more
    // domains from EasyList/uBlock-compatible sources; keep analytics/essential services out.
    private static final String[] DEFAULT_AD_DOMAINS = new String[] {
        "doubleclick.net", "googlesyndication.com", "googleadservices.com",
        "adservice.google.com", "adservice.google.co.in", "amazon-adsystem.com",
        "adnxs.com", "adsrvr.org", "criteo.com", "taboola.com", "outbrain.com",
        "mgid.com", "pubmatic.com", "rubiconproject.com", "openx.net",
        "smartadserver.com", "casalemedia.com", " Indexww.com".trim(),
        " lijit.com".trim(), "33across.com", "sharethrough.com", "undertone.com",
        " triplelift.com".trim(), "yieldmo.com", "bidswitch.net", " adform.net".trim(),
        "adsterra.com", "highperformanceformat.com", "effectivegatecpm.com",
        "popads.net", "popcash.net", "propellerads.com", "monetag.com",
        "exoclick.com", "hilltopads.net", "admaven.com", "clickadu.com",
        "adcash.com", "juicyads.com", "trafficjunky.net", "revcontent.com",
        "zemanta.com", "shareasale.com", "impact.com"
    };

    private static final byte[] EMPTY_GIF_BYTES = new byte[] {
        71, 73, 70, 56, 57, 97, 1, 0, 1, 0, (byte) 128, 0, 0, 0, 0, 0,
        (byte) 255, (byte) 255, (byte) 255, 33, (byte) 249, 4, 1, 0, 0, 0, 0,
        44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0, 59
    };

    /**
     * Document-start Anti-Adblock Bypass shim injected via WebViewCompat.addDocumentStartJavaScript
     * before any inline <head> script runs:
     *  1. Spoofs common ad globals (adsbygoogle, canRunAds, isAdBlockActive, adblockEnabled, blockAdBlock, etc.)
     *  2. Preserves bait elements (.adsbox, .ad-banner, #ad-container) with offsetHeight > 0
     *  3. Intercepts fetch, XMLHttpRequest, and Image.prototype.src to return 200 OK empty/1x1 GIF stubs
     *     for known ad/tracker domains so onload succeeds and onerror anti-adblock checks never trigger
     *  4. Continuously removes "Ad Blocker Detected" / "Disable Adblock" / "whitelist this website"
     *     overlays via MutationObserver and restores documentElement/body scroll
     */
    private static final String ANTI_ADBLOCK_DOCUMENT_START_JS =
        "(function(){" +
        "try{" +
        "if(window.OrvixAdShield&&typeof window.OrvixAdShield.isEnabledForHost==='function'){" +
        "if(!window.OrvixAdShield.isEnabledForHost(location.hostname||''))return;" +
        "}" +
        "if(window.__ORVIX_ANTI_ADBLOCK_SHIM__)return;" +
        "window.__ORVIX_ANTI_ADBLOCK_SHIM__=true;" +
        "function def(obj,k,v){try{Object.defineProperty(obj,k,{configurable:true,enumerable:true,get:function(){return v;},set:function(){}});}catch(e){try{obj[k]=v;}catch(e2){}}}" +
        "var abg={loaded:true,length:0,push:function(){return 0;}};" +
        "try{window.adsbygoogle=abg;}catch(e){}" +
        "def(window,'canRunAds',true);" +
        "def(window,'isAdBlockActive',false);" +
        "def(window,'adblockEnabled',false);" +
        "def(window,'adBlockEnabled',false);" +
        "def(window,'adBlockDetected',false);" +
        "def(window,'isAdblockEnabled',false);" +
        "def(window,'isAdblockActive',false);" +
        "def(window,'hasAdBlock',false);" +
        "def(window,'abDetected',false);" +
        "def(window,'blockAdBlock',false);" +
        "def(window,'google_ad_status',1);" +
        "def(window,'noBlocker',true);" +
        "var fakeApi={on:function(d,fn){if(!d&&typeof fn==='function'){try{fn();}catch(e){}}return this;},onDetected:function(){return this;},onNotDetected:function(fn){if(typeof fn==='function'){try{fn();}catch(e){}}return this;},check:function(){return false;},emitEvent:function(){return this;},clearEvent:function(){return this;},setOption:function(){return this;}};" +
        "def(window,'FuckAdBlock',fakeApi);" +
        "def(window,'BlockAdBlock',fakeApi);" +
        "def(window,'fuckAdBlock',fakeApi);" +
        "def(window,'sniffAdBlock',fakeApi);" +
        "def(window,'adblockDetector',fakeApi);" +
        "def(window,'admiral',function(){});" +
        "var BAIT_SEL='.adsbox,.ad-banner,#ad-container,.pub_300x250,.pub_300x250m,.pub_728x90,.text-ad,.textAd';" +
        "function isBait(el){try{return Boolean(el&&el.nodeType===1&&el.matches&&el.matches(BAIT_SEL));}catch(e){return false;}}" +
        "if(!window.__ORVIX_BAIT_PATCHED__){" +
        "window.__ORVIX_BAIT_PATCHED__=true;" +
        "['offsetHeight','offsetWidth','clientHeight'].forEach(function(prop){" +
        "try{" +
        "var proto=prop==='clientHeight'?Element.prototype:HTMLElement.prototype;" +
        "var desc=Object.getOwnPropertyDescriptor(proto,prop);" +
        "if(desc&&typeof desc.get==='function'){" +
        "Object.defineProperty(proto,prop,{configurable:true,get:function(){var v=desc.get.call(this);if(v===0&&isBait(this))return 1;return v;}});" +
        "}" +
        "}catch(e){}" +
        "});" +
        "}" +
        "var AD_HOST_RE=/(^|\\.)(googlesyndication\\.com|doubleclick\\.net|googleadservices\\.com|adservice\\.google\\.|adsterra\\.com|highperformanceformat\\.com|effectivegatecpm\\.com|popads\\.net|popcash\\.net|propellerads\\.com|monetag\\.com|exoclick\\.com|taboola\\.com|outbrain\\.com|mgid\\.com|hilltopads\\.net|admaven\\.com|clickadu\\.com|adcash\\.com|juicyads\\.com|trafficjunky\\.net|adnxs\\.com|criteo\\.com|pubmatic\\.com|rubiconproject\\.com|openx\\.net|smartadserver\\.com|amazon-adsystem\\.com|scorecardresearch\\.com|quantserve\\.com|histats\\.com|statcounter\\.com|hotjar\\.com|clarity\\.ms|google-analytics\\.com|googletagmanager\\.com)$/i;" +
        "var AD_PATH_RE=/(\\/pagead\\/|adsbygoogle|pubads|prebid(\\.min)?\\.js|\\/adserver\\b|\\/adservice\\b|\\/popunder\\b|\\/clickunder\\b|invoke\\.js|\\/g\\/collect\\?)/i;" +
        "function baseDom(h){var s=(h||'').toLowerCase().replace(/^www\\./,'');var p=s.split('.');if(p.length<=2)return s;var l2=p.slice(-2).join('.');if(/^(co\\.uk|org\\.uk|co\\.in|org\\.in|com\\.au|com\\.br|co\\.jp)$/.test(l2)&&p.length>=3)return p.slice(-3).join('.');return l2;}" +
        "var PAGE_BASE=baseDom(location.hostname||'');" +
        "function isAdReq(raw){" +
        "try{" +
        "if(!raw||typeof raw!=='string')return false;" +
        "var t=raw.trim();if(!t||/^(data:|blob:|javascript:|mailto:|tel:|#)/i.test(t))return false;" +
        "var u=new URL(t,location.href);" +
        "var rh=(u.hostname||'').toLowerCase();" +
        "if(!rh||(PAGE_BASE&&baseDom(rh)===PAGE_BASE))return false;" +
        "if(window.OrvixAdShield&&typeof window.OrvixAdShield.isBlockedAdUrl==='function'){" +
        "if(window.OrvixAdShield.isBlockedAdUrl(u.href,location.hostname||''))return true;" +
        "}" +
        "return AD_HOST_RE.test(rh)||AD_PATH_RE.test(u.pathname+u.search);" +
        "}catch(e){return false;}" +
        "}" +
        "if(!window.__ORVIX_DOCSTART_NET_PATCHED__){" +
        "window.__ORVIX_DOCSTART_NET_PATCHED__=true;" +
        "var TINY_GIF='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';" +
        "var origFetch=window.fetch;" +
        "if(typeof origFetch==='function'){" +
        "window.fetch=function(input){" +
        "var u=typeof input==='string'?input:(input&&input.url)||'';" +
        "if(isAdReq(u)){" +
        "return Promise.resolve(new Response('',{status:200,statusText:'OK',headers:{'Content-Type':'application/javascript'}}));" +
        "}" +
        "return origFetch.apply(this,arguments);" +
        "};" +
        "}" +
        "var origOpen=XMLHttpRequest.prototype.open;" +
        "var origSend=XMLHttpRequest.prototype.send;" +
        "XMLHttpRequest.prototype.open=function(m,u){" +
        "var su=String(u||'');" +
        "if(isAdReq(su)){this.__orvixStubAd=true;this.__orvixStubUrl=su;return;}" +
        "this.__orvixStubAd=false;" +
        "return origOpen.apply(this,arguments);" +
        "};" +
        "XMLHttpRequest.prototype.send=function(){" +
        "if(this.__orvixStubAd){" +
        "var self=this;" +
        "setTimeout(function(){" +
        "try{" +
        "Object.defineProperty(self,'readyState',{configurable:true,value:4});" +
        "Object.defineProperty(self,'status',{configurable:true,value:200});" +
        "Object.defineProperty(self,'statusText',{configurable:true,value:'OK'});" +
        "Object.defineProperty(self,'responseText',{configurable:true,value:''});" +
        "Object.defineProperty(self,'response',{configurable:true,value:''});" +
        "try{self.dispatchEvent(new Event('readystatechange'));self.dispatchEvent(new ProgressEvent('load'));self.dispatchEvent(new ProgressEvent('loadend'));}catch(e2){" +
        "if(typeof self.onreadystatechange==='function')self.onreadystatechange();" +
        "if(typeof self.onload==='function')self.onload();" +
        "if(typeof self.onloadend==='function')self.onloadend();" +
        "}" +
        "}catch(e){}" +
        "},0);" +
        "return;" +
        "}" +
        "return origSend.apply(this,arguments);" +
        "};" +
        "try{" +
        "var imgDesc=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');" +
        "if(imgDesc&&typeof imgDesc.set==='function'){" +
        "Object.defineProperty(HTMLImageElement.prototype,'src',{" +
        "configurable:true," +
        "enumerable:true," +
        "get:function(){return imgDesc.get?imgDesc.get.call(this):'';}," +
        "set:function(v){" +
        "var sv=String(v||'');" +
        "if(isAdReq(sv)){imgDesc.set.call(this,TINY_GIF);return;}" +
        "imgDesc.set.call(this,v);" +
        "}" +
        "});" +
        "}" +
        "var origSetAttr=Element.prototype.setAttribute;" +
        "Element.prototype.setAttribute=function(name,val){" +
        "if(this&&this.tagName==='IMG'&&String(name||'').toLowerCase()==='src'&&isAdReq(String(val||''))){" +
        "return origSetAttr.call(this,name,TINY_GIF);" +
        "}" +
        "return origSetAttr.apply(this,arguments);" +
        "};" +
        "}catch(e){}" +
        "}" +
        "function injectBaitCss(){" +
        "try{" +
        "if(document.getElementById('orvix-bait-shim-css'))return;" +
        "var st=document.createElement('style');" +
        "st.id='orvix-bait-shim-css';" +
        "st.textContent='.adsbox,.ad-banner:empty,#ad-container:empty{display:block!important;visibility:visible!important;min-height:1px!important;height:1px!important;width:1px!important;opacity:0.01!important;pointer-events:none!important;overflow:hidden!important;position:absolute!important;left:-9999px!important;top:-9999px!important;}';" +
        "(document.head||document.documentElement).appendChild(st);" +
        "}catch(e){}" +
        "}" +
        "var WALL_RE=/(ad\\s*-?\\s*block(er)?\\s*(detected|enabled|active|found|warning|notice)|detected\\s*(an?\\s*)?ad\\s*-?\\s*block(er)?|disable\\s*(your\\s*)?ad\\s*-?\\s*block(er)?|turn\\s*off\\s*(your\\s*)?ad\\s*-?\\s*block(er)?|pause\\s*(your\\s*)?ad\\s*-?\\s*block(er)?|whitelist\\s*(this\\s*)?(site|website|domain|us)|using\\s*an?\\s*ad\\s*-?\\s*block(er)?|please\\s*disable\\s*(your\\s*)?ad\\s*-?\\s*block|ad\\s*-?\\s*block(er)?\\s*is\\s*(on|enabled|active|blocking))/i;" +
        "function restoreScroll(){" +
        "try{" +
        "var h=document.documentElement;var b=document.body;" +
        "if(h){h.style.setProperty('overflow','auto','important');h.style.setProperty('overflow-y','auto','important');h.style.setProperty('pointer-events','auto','important');}" +
        "if(b){b.style.setProperty('overflow','auto','important');b.style.setProperty('overflow-y','auto','important');b.style.setProperty('position','static','important');b.style.setProperty('pointer-events','auto','important');if(b.style.filter&&b.style.filter.indexOf('blur')!==-1){b.style.setProperty('filter','none','important');}}" +
        "}catch(e){}" +
        "}" +
        "function dismissWalls(){" +
        "try{" +
        "injectBaitCss();" +
        "var removed=false;" +
        "var vw=window.innerWidth||360;var vh=window.innerHeight||640;" +
        "var nodes=document.querySelectorAll('div,section,aside,dialog,[role=\"dialog\"],[aria-modal=\"true\"]');" +
        "for(var i=0;i<nodes.length;i++){" +
        "var el=nodes[i];if(!el||!el.isConnected)continue;" +
        "var cs=window.getComputedStyle(el);" +
        "var isModal=el.tagName==='DIALOG'||el.getAttribute('role')==='dialog'||el.getAttribute('aria-modal')==='true';" +
        "var pos=cs.position;" +
        "var z=parseInt(cs.zIndex,10)||0;" +
        "var rect=el.getBoundingClientRect();" +
        "var isOverlay=(pos==='fixed'||pos==='sticky'||(pos==='absolute'&&rect.width>=vw*0.6&&rect.height>=vh*0.45))&&(z>=10||isModal||(rect.width>=vw*0.7&&rect.height>=vh*0.5));" +
        "if(!isOverlay&&!isModal)continue;" +
        "var txt=(el.innerText||'').trim();" +
        "if(txt.length>0&&txt.length<1200&&WALL_RE.test(txt)&&!el.querySelector('a[download],button[id*=\"download\" i],a[id*=\"download\" i],a[href$=\".apk\" i],a[href$=\".zip\" i]')){" +
        "var parent=el.parentElement;" +
        "el.remove();removed=true;" +
        "if(parent&&parent!==document.body&&parent!==document.documentElement){" +
        "var pcs=window.getComputedStyle(parent);var prect=parent.getBoundingClientRect();" +
        "if((pcs.position==='fixed'||pcs.position==='absolute')&&prect.width>=vw*0.8&&prect.height>=vh*0.7&&((parent.innerText||'').trim().length<10)&&!parent.querySelector('a[download],button,input,video')){parent.remove();}" +
        "}" +
        "}" +
        "}" +
        "if(removed){" +
        "var backdrops=document.querySelectorAll('.modal-backdrop,.overlay-backdrop,[class*=\"adblock\" i],[id*=\"adblock\" i]');" +
        "for(var j=0;j<backdrops.length;j++){" +
        "var bd=backdrops[j];if(!bd||!bd.isConnected)continue;" +
        "var bcs=window.getComputedStyle(bd);" +
        "if((bcs.position==='fixed'||bcs.position==='absolute')&&!bd.querySelector('a[download],button[id*=\"download\" i],a[id*=\"download\" i]')){bd.remove();}" +
        "}" +
        "restoreScroll();" +
        "}" +
        "}catch(e){}" +
        "}" +
        "injectBaitCss();" +
        "if(document.readyState==='loading'){document.addEventListener('DOMContentLoaded',dismissWalls);}" +
        "else{dismissWalls();}" +
        "window.addEventListener('load',dismissWalls);" +
        "var sched=false;" +
        "var mo=new MutationObserver(function(){if(sched)return;sched=true;setTimeout(function(){sched=false;dismissWalls();},150);});" +
        "try{mo.observe(document.documentElement||document,{childList:true,subtree:true});}catch(e){}" +
        "setInterval(dismissWalls,1200);" +
        "}catch(e){}" +
        "})();";

    private static final long MIN_SNIFFED_VIDEO_BYTES = 100L * 1024L;

    /**
     * Universal 1DM-style media grabber observer injected across every webpage.
     * Hooks <audio>, <video>, new Audio(), fetch(), XMLHttpRequest, and Performance API
     * to detect playable audio & video streams (.mp4, .m4a, .mp3, .aac, .m3u8, .webm, .ogg,
     * googlevideo playback streams, and audio/* or video/* content types) as soon as media plays.
     */
    private static final String VIDEO_SNIFFER_HELPER_JS =
        "(function(){" +
        "if(window.__ORVIX_VIDEO_SNIFFER__)return;window.__ORVIX_VIDEO_SNIFFER__=true;" +
        "var seen=new Map();" +
        "var recentManifests=[];" +
        "var lastPushedTitle='';" +
        "var mediaRe=/\\.(mp4|m4a|mp3|aac|m3u8|mpd|webm|ogg|opus|m4v|mov|mkv|flac|wav)(\\?|#|$)/i;" +
        "var ytRe=/googlevideo\\.com\\/videoplayback/i;" +
        "function isAdUrl(u){var x=String(u||'').toLowerCase();return /doubleclick\\.net|googlesyndication\\.com|googleadservices\\.com|youtube\\.com\\/(?:pagead\\/|ptracking|api\\/stats\\/ads)/i.test(x)||(/googlevideo\\.com\\/videoplayback/i.test(x)&&/[?&](?:ctier=l|oad=)/i.test(x));}" +
        "var skipRe=/\\.(ts|m4s|vtt|srt|jpg|jpeg|png|webp|gif|svg|css|js|woff2?|ttf|ico)(\\?|#|$)/i;" +
        "var suffixRe=/\\s*(?:[-–—|•·:]\\s*(?:YouTube|JioSaavn|Listen\\s+on\\s+JioSaavn|Spotify|SoundCloud|Instagram|Facebook|X|Twitter|Gaana|Wynk\\s*Music?|Apple\\s*Music|Amazon\\s*Music|Vimeo|Dailymotion|Twitch|TikTok|Hungama|Watch\\s+Online|Free\\s+Download|Online\\s+Music|Songs?\\s+Download).*|\\s+on\\s+(?:JioSaavn|YouTube|Spotify|SoundCloud|Instagram|Facebook|X|Twitter))$/i;" +
        "function cleanTitle(raw){" +
        "if(!raw)return '';" +
        "var s=String(raw).replace(/[\\r\\n\\t]+/g,' ').replace(/\\s+/g,' ').trim();" +
        "for(var i=0;i<3;i++){var next=s.replace(suffixRe,'').trim();if(next===s)break;s=next;}" +
        "if(/^https?:\\/\\//i.test(s))return '';" +
        "if(/^(home|index|untitled|loading|jiosaavn|youtube|instagram|facebook|spotify|soundcloud|twitter|x)$/i.test(s))return '';" +
        "return s.slice(0,110);" +
        "}" +
        "function getBestMediaTitle(el){" +
        "try{" +
        "if(navigator.mediaSession&&navigator.mediaSession.metadata){" +
        "var md=navigator.mediaSession.metadata;" +
        "var mt=md.title?String(md.title).replace(/\\s+/g,' ').trim():'';" +
        "var ma=md.artist?String(md.artist).replace(/\\s+/g,' ').trim():'';" +
        "if(mt){" +
        "if(ma&&mt.toLowerCase().indexOf(ma.toLowerCase())===-1)return cleanTitle(mt+' - '+ma)||mt+' - '+ma;" +
        "return cleanTitle(mt)||mt;" +
        "}" +
        "}" +
        "}catch(e){}" +
        "try{" +
        "var target=el;" +
        "if(!target){" +
        "var nodes=document.querySelectorAll('video,audio');" +
        "for(var i=0;i<nodes.length;i++){if(!nodes[i].paused||nodes[i].currentSrc){target=nodes[i];break;}}" +
        "}" +
        "if(target){" +
        "var attr=target.getAttribute('title')||target.getAttribute('aria-label')||(target.dataset&&(target.dataset.title||target.dataset.song||target.dataset.name))||'';" +
        "var ct=cleanTitle(attr);" +
        "if(ct)return ct;" +
        "}" +
        "}catch(e){}" +
        "try{" +
        "var og=document.querySelector('meta[property=\"og:title\"]')||document.querySelector('meta[name=\"twitter:title\"]');" +
        "if(og&&og.content){var ogt=cleanTitle(og.content);if(ogt)return ogt;}" +
        "}catch(e){}" +
        "return cleanTitle(document.title||'');" +
        "}" +
        "function pushActiveTitle(el){" +
        "try{" +
        "var t=getBestMediaTitle(el);" +
        "if(t&&t!==lastPushedTitle&&window.OrvixMediaBridge&&window.OrvixMediaBridge.onMediaTitleUpdated){" +
        "lastPushedTitle=t;" +
        "window.OrvixMediaBridge.onMediaTitleUpdated(t);" +
        "}" +
        "}catch(e){}" +
        "}" +
        "function isMediaMime(m){" +
        "if(!m)return false;var ml=String(m).toLowerCase();" +
        "return ml.indexOf('audio/')===0||ml.indexOf('video/')===0||ml.indexOf('mpegurl')!==-1||ml.indexOf('x-mpegurl')!==-1;" +
        "}" +
        "function detectFmt(u,m){" +
        "var l=(u||'').toLowerCase();var p=l.split('?')[0].split('#')[0];var ml=(m||'').toLowerCase();" +
        "if(p.endsWith('.m3u8')||l.indexOf('format=m3u8')!==-1||ml.indexOf('mpegurl')!==-1)return 'M3U8';" +
        "if(p.endsWith('.mpd')||ml.indexOf('dash+xml')!==-1)return 'DASH';" +
        "if(p.endsWith('.m4a')||ml.indexOf('audio/mp4')!==-1||ml.indexOf('audio/x-m4a')!==-1)return 'M4A';" +
        "if(p.endsWith('.mp3')||ml.indexOf('audio/mpeg')!==-1)return 'MP3';" +
        "if(p.endsWith('.aac')||ml.indexOf('audio/aac')!==-1)return 'AAC';" +
        "if(p.endsWith('.ogg')||p.endsWith('.opus')||ml.indexOf('audio/ogg')!==-1||ml.indexOf('audio/opus')!==-1)return 'OGG';" +
        "if(p.endsWith('.webm')||ml.indexOf('webm')!==-1)return 'WEBM';" +
        "if(p.endsWith('.mkv')||ml.indexOf('matroska')!==-1)return 'MKV';" +
        "if(ml.indexOf('audio/')===0||l.indexOf('mime=audio')!==-1)return 'M4A';" +
        "return 'MP4';" +
        "}" +
        "function report(rawUrl,mime,quality,el){" +
        "if(!rawUrl||typeof rawUrl!=='string')return;" +
        "var u=rawUrl.trim();" +
        "try{u=new URL(u,location.href).href;}catch(e){}" +
        "if(!/^https?:\\/\\//i.test(u))return;" +
        "if(isAdUrl(u)||skipRe.test(u))return;" +
        "if(/\\.mpd(?:[?#]|$)|\\.m3u8(?:[?#]|$)|format=m3u8/i.test(u)){recentManifests=recentManifests.filter(function(x){return Date.now()-x.at<15000;});if(!recentManifests.some(function(x){return x.url===u;}))recentManifests.push({url:u,at:Date.now()});}" +
        "var isYt=ytRe.test(u);" +
        "if(!isYt&&!mediaRe.test(u)&&!isMediaMime(mime))return;" +
        "var bestTitle=getBestMediaTitle(el);" +
        "var key=isYt?u.replace(/([?&])(range|rn|rbuf|alr|cpn|ump|srfvp)=[^&]*/gi,''):u;" +
        "var prevTitle=seen.get(key);" +
        "if(prevTitle!==undefined&&(prevTitle===bestTitle||!bestTitle))return;" +
        "seen.set(key,bestTitle||'');" +
        "pushActiveTitle(el);" +
        "try{" +
        "if(window.OrvixMediaBridge&&window.OrvixMediaBridge.onVideoDetected){" +
        "window.OrvixMediaBridge.onVideoDetected(u,detectFmt(u,mime),quality||'',bestTitle||'',mime||'');" +
        "}" +
        "}catch(e){}" +
        "}" +
        "function scanNode(v){" +
        "if(!v||(v.tagName!=='VIDEO'&&v.tagName!=='AUDIO'))return;" +
        "pushActiveTitle(v);" +
        "var isAudio=v.tagName==='AUDIO';" +
        "var q=!isAudio&&v.videoHeight?(v.videoHeight+'p'):'';" +
        "var defMime=isAudio?'audio/mp4':'video/mp4';" +
        "if(v.currentSrc&&/^https?:\\/\\//i.test(v.currentSrc))report(v.currentSrc,defMime,q,v);" +
        "if(v.src&&/^https?:\\/\\//i.test(v.src))report(v.src,defMime,q,v);" +
        "var srcs=v.querySelectorAll('source[src]');" +
        "for(var i=0;i<srcs.length;i++){" +
        "var s=srcs[i];" +
        "var su=s.src||s.getAttribute('src')||'';" +
        "var sq=s.getAttribute('label')||s.getAttribute('size')||s.getAttribute('res')||q;" +
        "report(su,s.getAttribute('type')||defMime,sq,v);" +
        "}" +
        "}" +
        "function scanPerf(){" +
        "try{" +
        "if(!performance||!performance.getEntriesByType)return;" +
        "var entries=performance.getEntriesByType('resource');" +
        "for(var i=Math.max(0,entries.length-80);i<entries.length;i++){" +
        "var name=entries[i]&&entries[i].name;" +
        "if(name&&(ytRe.test(name)||mediaRe.test(name))&&!skipRe.test(name))report(name,'','',null);" +
        "}" +
        "}catch(e){}" +
        "}" +
        "function scanAll(){" +
        "try{" +
        "pushActiveTitle(null);" +
        "var vs=document.querySelectorAll('video,audio');" +
        "for(var i=0;i<vs.length;i++)scanNode(vs[i]);" +
        "scanPerf();" +
        "}catch(e){}" +
        "}" +
        "try{" +
        "if(window.URL&&typeof window.URL.createObjectURL==='function'&&!window.__ORVIX_MSE_URL_HOOK__){window.__ORVIX_MSE_URL_HOOK__=true;var originalCreateObjectURL=window.URL.createObjectURL;window.URL.createObjectURL=function(obj){var blobUrl=originalCreateObjectURL.apply(this,arguments);try{if(typeof MediaSource!=='undefined'&&obj instanceof MediaSource){recentManifests=recentManifests.filter(function(x){return Date.now()-x.at<15000;});var unique=Array.from(new Set(recentManifests.map(function(x){return x.url;})));if(unique.length===1&&window.OrvixMediaBridge&&window.OrvixMediaBridge.onBlobMediaDetected){var isDash=/\\.mpd(?:[?#]|$)/i.test(unique[0]);window.OrvixMediaBridge.onBlobMediaDetected(blobUrl,unique[0],isDash?'DASH':'M3U8',getBestMediaTitle(null)||'',isDash?'application/dash+xml':'application/vnd.apple.mpegurl');}}}catch(e){}return blobUrl;};}" +
        "var OrigAudio=window.Audio;" +
        "if(typeof OrigAudio==='function'){" +
        "window.Audio=function(src){" +
        "var inst=new OrigAudio(src);" +
        "try{if(src)report(String(src),'audio/mp4','',inst);}catch(e){}" +
        "try{" +
        "inst.addEventListener('play',function(){pushActiveTitle(inst);if(inst.currentSrc||inst.src)report(inst.currentSrc||inst.src,'audio/mp4','',inst);});" +
        "inst.addEventListener('playing',function(){pushActiveTitle(inst);if(inst.currentSrc||inst.src)report(inst.currentSrc||inst.src,'audio/mp4','',inst);});" +
        "inst.addEventListener('loadedmetadata',function(){pushActiveTitle(inst);if(inst.currentSrc||inst.src)report(inst.currentSrc||inst.src,'audio/mp4','',inst);});" +
        "}catch(e){}" +
        "return inst;" +
        "};" +
        "window.Audio.prototype=OrigAudio.prototype;" +
        "}" +
        "}catch(e){}" +
        "try{" +
        "var origPlay=HTMLMediaElement.prototype.play;" +
        "if(typeof origPlay==='function'){" +
        "HTMLMediaElement.prototype.play=function(){" +
        "try{scanNode(this);scanPerf();}catch(e){}" +
        "return origPlay.apply(this,arguments);" +
        "};" +
        "}" +
        "}catch(e){}" +
        "['loadedmetadata','loadeddata','canplay','play','playing'].forEach(function(ev){" +
        "document.addEventListener(ev,function(e){if(e.target&&(e.target.tagName==='VIDEO'||e.target.tagName==='AUDIO')){scanNode(e.target);scanPerf();}},true);" +
        "});" +
        "try{" +
        "var scanPending=false;var mo=new MutationObserver(function(){if(scanPending)return;scanPending=true;setTimeout(function(){scanPending=false;scanAll();},500);});" +
        "if(document.documentElement)mo.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});" +
        "}catch(e){}" +
        "try{" +
        "var origFetch=window.fetch;" +
        "if(typeof origFetch==='function'){" +
        "window.fetch=function(input,init){" +
        "var reqUrl='';" +
        "try{" +
        "reqUrl=typeof input==='string'?input:(input&&input.url?input.url:'');" +
        "if(reqUrl&&!isAdUrl(reqUrl)&&(ytRe.test(reqUrl)||mediaRe.test(reqUrl))&&!skipRe.test(reqUrl))report(reqUrl,'','',null);" +
        "}catch(e){}" +
        "var p=origFetch.apply(this,arguments);" +
        "try{" +
        "if(p&&typeof p.then==='function'){" +
        "p.then(function(resp){" +
        "try{" +
        "if(!resp||!resp.headers)return;" +
        "var ct=resp.headers.get('content-type')||'';" +
        "var ru=resp.url||reqUrl;" +
        "if(ru&&isMediaMime(ct)&&!skipRe.test(ru))report(ru,ct.split(';')[0].trim(),'',null);" +
        "}catch(e){}" +
        "}).catch(function(){});" +
        "}" +
        "}catch(e){}" +
        "return p;" +
        "};" +
        "}" +
        "}catch(e){}" +
        "try{" +
        "var origOpen=XMLHttpRequest.prototype.open;" +
        "var origSend=XMLHttpRequest.prototype.send;" +
        "XMLHttpRequest.prototype.open=function(method,url){" +
        "try{" +
        "this.__orvixUrl=typeof url==='string'?url:'';" +
        "if(this.__orvixUrl&&!isAdUrl(this.__orvixUrl)&&(ytRe.test(this.__orvixUrl)||mediaRe.test(this.__orvixUrl))&&!skipRe.test(this.__orvixUrl))report(this.__orvixUrl,'','',null);" +
        "}catch(e){}" +
        "return origOpen.apply(this,arguments);" +
        "};" +
        "XMLHttpRequest.prototype.send=function(){" +
        "try{" +
        "this.addEventListener('readystatechange',function(){" +
        "try{" +
        "if(this.readyState>=2){" +
        "var ct=this.getResponseHeader('content-type')||'';" +
        "var ru=this.responseURL||this.__orvixUrl||'';" +
        "if(ru&&isMediaMime(ct)&&!skipRe.test(ru))report(ru,ct.split(';')[0].trim(),'',null);" +
        "}" +
        "}catch(e){}" +
        "});" +
        "}catch(e){}" +
        "return origSend.apply(this,arguments);" +
        "};" +
        "}catch(e){}" +
        "scanAll();" +
        "setTimeout(scanAll,1200);" +
        "setInterval(function(){try{pushActiveTitle(null);}catch(e){}},1500);" +
        "})();";

    /**
     * Lightweight inner-container scroll listener for SPAs that scroll an overflow container
     * instead of the root WebView window. Root WebView scrolling is tracked natively via
     * OrvixTabWebView.onScrollChanged.
     */
    private static final String SCROLL_DIRECTION_HELPER_JS =
        "(function(){" +
        "if(window.__ORVIX_SCROLL_OBSERVER__)return;window.__ORVIX_SCROLL_OBSERVER__=true;" +
        "var lastYMap=typeof WeakMap==='function'?new WeakMap():null;" +
        "document.addEventListener('scroll',function(e){" +
        "try{" +
        "if(!window.OrvixScrollBridge||typeof window.OrvixScrollBridge.onInnerScroll!=='function')return;" +
        "var t=e&&e.target;" +
        "if(!t||t===document||t===document.documentElement||t===document.body||t.nodeType!==1)return;" +
        "var ch=t.clientHeight||0;var sh=t.scrollHeight||0;" +
        "var vh=window.innerHeight||600;" +
        "if(ch<vh*0.65||sh-ch<=120)return;" +
        "var st=t.scrollTop||0;" +
        "var prev=lastYMap&&lastYMap.has(t)?lastYMap.get(t):st;" +
        "if(lastYMap)lastYMap.set(t,st);" +
        "var dy=st-prev;" +
        "window.OrvixScrollBridge.onInnerScroll(st,Math.max(0,sh-ch),dy);" +
        "}catch(err){}" +
        "},{passive:true,capture:true});" +
        "})();";

    /**
     * Document-start long-press image drag detector (300ms hold) for <img>, <picture>,
     * and CSS background-image elements. As soon as the 300ms hold triggers, locks
     * touch-action & callout selection on the page, suppresses native long-click context menus,
     * and streams screen coordinates on every touchmove/touchend to the React overlay.
     */
    private static final String IMAGE_DRAG_HELPER_JS =
        "(function(){" +
        "if(window.__ORVIX_IMAGE_DRAG__)return;window.__ORVIX_IMAGE_DRAG__=true;" +
        "var HOLD_MS=300;var CANCEL_MOVE_PX=10;" +
        "var timer=null;var dragging=false;var suppressUntil=0;" +
        "var startX=0,startY=0,lastX=0,lastY=0,lastVw=0,lastVh=0;" +
        "var activeUrl='',activeTitle='';" +
        "var savedStyles=null;" +
        "function readMetrics(t){" +
        "var vv=window.visualViewport;" +
        "var vx=vv?(t.clientX-(vv.offsetLeft||0)):t.clientX;" +
        "var vy=vv?(t.clientY-(vv.offsetTop||0)):t.clientY;" +
        "var vw=(vv&&vv.width)?vv.width:(window.innerWidth||0);" +
        "var vh=(vv&&vv.height)?vv.height:(window.innerHeight||0);" +
        "return{x:vx,y:vy,vw:vw,vh:vh};" +
        "}" +
        "function extractTargetImage(el){" +
        "var cur=el;" +
        "for(var depth=0;depth<5&&cur&&cur.nodeType===1;depth++,cur=cur.parentElement){" +
        "if(cur.tagName==='IMG'){" +
        "var src=cur.currentSrc||cur.src||cur.getAttribute('data-src')||cur.getAttribute('src')||'';" +
        "if(src&&!/^about:/i.test(src)){" +
        "var r=cur.getBoundingClientRect();" +
        "if(r.width>=16&&r.height>=16){return{url:src,title:(cur.alt||cur.title||'').trim()};}" +
        "}" +
        "}" +
        "if(cur.tagName==='PICTURE'){" +
        "var pi=cur.querySelector('img');" +
        "if(pi){" +
        "var ps=pi.currentSrc||pi.src||pi.getAttribute('data-src')||pi.getAttribute('src')||'';" +
        "if(ps){return{url:ps,title:(pi.alt||pi.title||'').trim()};}" +
        "}" +
        "}" +
        "try{" +
        "var cs=window.getComputedStyle(cur);" +
        "var bg=cs&&cs.backgroundImage;" +
        "if(bg&&bg!=='none'&&bg.indexOf('url(')!==-1){" +
        "var m=bg.match(/url\\(\\s*(['\"]?)(.*?)\\1\\s*\\)/i);" +
        "if(m&&m[2]&&!/^about:/i.test(m[2])){" +
        "var br=cur.getBoundingClientRect();" +
        "if(br.width>=24&&br.height>=24){" +
        "return{url:m[2],title:(cur.getAttribute('aria-label')||cur.getAttribute('title')||'').trim()};" +
        "}" +
        "}" +
        "}" +
        "}catch(e){}" +
        "}" +
        "return null;" +
        "}" +
        "function resolveUrl(raw){try{return new URL(raw,location.href).href;}catch(e){return raw;}}" +
        "function lockPageTouch(){" +
        "if(savedStyles)return;" +
        "var html=document.documentElement;var body=document.body;" +
        "savedStyles={" +
        "ht:html?html.style.touchAction:'',hc:html?html.style.webkitTouchCallout:''," +
        "hu:html?html.style.userSelect:'',hwu:html?html.style.webkitUserSelect:''," +
        "bt:body?body.style.touchAction:'',bc:body?body.style.webkitTouchCallout:''," +
        "bu:body?body.style.userSelect:'',bwu:body?body.style.webkitUserSelect:''" +
        "};" +
        "if(html){html.style.touchAction='none';html.style.webkitTouchCallout='none';html.style.userSelect='none';html.style.webkitUserSelect='none';}" +
        "if(body){body.style.touchAction='none';body.style.webkitTouchCallout='none';body.style.userSelect='none';body.style.webkitUserSelect='none';}" +
        "try{var sel=window.getSelection();if(sel&&sel.removeAllRanges)sel.removeAllRanges();}catch(err){}" +
        "}" +
        "function unlockPageTouch(){" +
        "if(!savedStyles)return;" +
        "var html=document.documentElement;var body=document.body;" +
        "if(html){html.style.touchAction=savedStyles.ht;html.style.webkitTouchCallout=savedStyles.hc;html.style.userSelect=savedStyles.hu;html.style.webkitUserSelect=savedStyles.hwu;}" +
        "if(body){body.style.touchAction=savedStyles.bt;body.style.webkitTouchCallout=savedStyles.bc;body.style.userSelect=savedStyles.bu;body.style.webkitUserSelect=savedStyles.bwu;}" +
        "savedStyles=null;" +
        "}" +
        "function resetState(){" +
        "if(timer){clearTimeout(timer);timer=null;}" +
        "dragging=false;activeUrl='';activeTitle='';" +
        "unlockPageTouch();" +
        "}" +
        "function finishDrag(e,commit){" +
        "if(dragging){" +
        "if(e&&e.cancelable)e.preventDefault();" +
        "if(e)e.stopPropagation();" +
        "if(e&&e.changedTouches&&e.changedTouches.length>0){" +
        "var ct=readMetrics(e.changedTouches[0]);" +
        "lastX=ct.x;lastY=ct.y;lastVw=ct.vw;lastVh=ct.vh;" +
        "}" +
        "if(commit)suppressUntil=Date.now()+450;" +
        "try{" +
        "if(window.OrvixImageDragBridge&&typeof window.OrvixImageDragBridge.onImageDragEnd==='function'){" +
        "window.OrvixImageDragBridge.onImageDragEnd(lastX,lastY,lastVw,lastVh,activeUrl,!!commit);" +
        "}" +
        "}catch(err){}" +
        "}" +
        "resetState();" +
        "}" +
        "document.addEventListener('touchstart',function(e){" +
        "resetState();if(!e.touches||e.touches.length!==1)return;" +
        "var t=e.touches[0];var info=extractTargetImage(e.target);" +
        "if(!info||!info.url)return;" +
        "var resolved=resolveUrl(info.url);" +
        "if(!resolved||!/^(https?:|data:|blob:)/i.test(resolved))return;" +
        "var m=readMetrics(t);" +
        "activeUrl=resolved;activeTitle=info.title||'';" +
        "startX=lastX=m.x;startY=lastY=m.y;lastVw=m.vw;lastVh=m.vh;" +
        "timer=setTimeout(function(){" +
        "timer=null;if(!activeUrl)return;" +
        "dragging=true;lockPageTouch();" +
        "try{" +
        "if(window.OrvixImageDragBridge&&typeof window.OrvixImageDragBridge.onImageDragStart==='function'){" +
        "window.OrvixImageDragBridge.onImageDragStart(activeUrl,activeTitle,lastX,lastY,lastVw,lastVh);" +
        "}" +
        "}catch(err){}" +
        "},HOLD_MS);" +
        "},true);" +
        "document.addEventListener('touchmove',function(e){" +
        "if(!activeUrl)return;" +
        "if(!e.touches||e.touches.length!==1){if(dragging)finishDrag(e,false);else resetState();return;}" +
        "var m=readMetrics(e.touches[0]);" +
        "lastX=m.x;lastY=m.y;lastVw=m.vw;lastVh=m.vh;" +
        "if(!dragging){if(Math.hypot(lastX-startX,lastY-startY)>CANCEL_MOVE_PX)resetState();return;}" +
        "if(e.cancelable)e.preventDefault();e.stopPropagation();" +
        "try{" +
        "if(window.OrvixImageDragBridge&&typeof window.OrvixImageDragBridge.onImageDragMove==='function'){" +
        "window.OrvixImageDragBridge.onImageDragMove(lastX,lastY,lastVw,lastVh);" +
        "}" +
        "}catch(err){}" +
        "},{passive:false,capture:true});" +
        "document.addEventListener('touchend',function(e){finishDrag(e,true);},{passive:false,capture:true});" +
        "document.addEventListener('touchcancel',function(e){finishDrag(e,false);},{passive:false,capture:true});" +
        "document.addEventListener('dragstart',function(e){if(dragging||Date.now()<suppressUntil){e.preventDefault();e.stopPropagation();}},true);" +
        "document.addEventListener('contextmenu',function(e){if(dragging||Date.now()<suppressUntil){e.preventDefault();e.stopPropagation();}},true);" +
        "document.addEventListener('selectstart',function(e){if(dragging){e.preventDefault();}},true);" +
        "document.addEventListener('click',function(e){if(Date.now()<suppressUntil){e.preventDefault();e.stopPropagation();}},true);" +
        "window.addEventListener('blur',function(){if(dragging)finishDrag(null,false);},true);" +
        "})();";

    private static final String DYNAMIC_LAYOUT_SHIMMER_JS =
        "(function(){try{" +
        "if(!/^https?:\\/\\//i.test(location.href||''))return;" +
        "if(window.__ORVIX_IMAGE_SHIMMER__)return;window.__ORVIX_IMAGE_SHIMMER__=true;" +
        "var css='@keyframes orvixImageShimmer{0%{background-position:-200% 0}100%{background-position:200% 0}}.orvix-image-shimmer{background-image:linear-gradient(90deg,rgba(255,255,255,0.03) 25%,rgba(255,255,255,0.09) 50%,rgba(255,255,255,0.03) 75%)!important;background-size:200% 100%!important;background-repeat:no-repeat!important;animation:orvixImageShimmer 1.2s linear infinite!important;}';" +
        "var st=document.createElement('style');st.id='orvix-image-shimmer-css';st.textContent=css;(document.head||document.documentElement).appendChild(st);" +
        "var finished=false,observer=null,timer=null;var cls='orvix-image-shimmer';" +
        "function clearImg(img){if(img&&img.classList)img.classList.remove(cls);}" +
        "function watch(img){if(!img||finished||img.tagName!=='IMG'||img.getAttribute('src')==='')return;if(img.complete){clearImg(img);return;}if(img.__orvixImageShimmerWatching){if(!img.classList.contains(cls))img.classList.add(cls);return;}img.__orvixImageShimmerWatching=true;img.classList.add(cls);var done=function(){img.__orvixImageShimmerWatching=false;clearImg(img);};img.addEventListener('load',done,{once:true});img.addEventListener('error',done,{once:true});}" +
        "function scan(root){if(finished||!root)return;if(root.nodeType===1&&root.tagName==='IMG')watch(root);if(root.querySelectorAll){var imgs=root.querySelectorAll('img:not([src=\"\"])');for(var i=0;i<imgs.length;i++)watch(imgs[i]);}}" +
        "function cleanup(){if(finished)return;finished=true;if(timer)clearTimeout(timer);if(observer)observer.disconnect();var imgs=document.querySelectorAll('.'+cls);for(var i=0;i<imgs.length;i++)clearImg(imgs[i]);}" +
        "function start(){if(finished)return;scan(document);if(window.MutationObserver){observer=new MutationObserver(function(records){for(var i=0;i<records.length;i++){var r=records[i];if(r.type==='attributes'&&r.attributeName==='src'){r.target.__orvixImageShimmerWatching=false;clearImg(r.target);watch(r.target);}else{for(var j=0;j<r.addedNodes.length;j++)scan(r.addedNodes[j]);}}});observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:['src']});}window.addEventListener('load',cleanup,{once:true});timer=setTimeout(cleanup,3500);if(document.readyState==='complete')setTimeout(cleanup,0);}" +
        "if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();" +
        "}catch(e){}})();";
    private FrameLayout hostContainer;
    private final Map<String, Boolean> tabShimmerInjected = new ConcurrentHashMap<>();
    private FrameLayout fullscreenContainer;
    private View customFullscreenView;
    private WebChromeClient.CustomViewCallback customFullscreenCallback;

    // Floating Drag-and-Drop Image Action Bar bridge state
    private volatile String activeImageDragTabId = null;
    private volatile String activeImageDragUrl = null;
    private volatile String activeImageDragTitle = null;
    private volatile String activeImageDragPageUrl = null;
    private volatile long lastImageDragEndedAtMs = 0L;
    private volatile boolean touchPointerDownInActiveWebView = false;
    private volatile float lastTouchRawX = 0f;
    private volatile float lastTouchRawY = 0f;

    private static final long USER_GESTURE_WINDOW_MS = 1100L;
    private static final long DOWNLOAD_POPUP_GESTURE_WINDOW_MS = 15000L;
    private static final long EXTERNAL_APP_GESTURE_WINDOW_MS = 1000L;
    private static final float SCROLL_HIDE_THRESHOLD_DP = 12f;
    private static final float SCROLL_SHOW_THRESHOLD_DP = 4f;
    private static final float TOP_PINNED_SCROLL_DP = 10f;
    private static final float DEFAULT_TOP_CHROME_DP = 94f;
    private static final long SCROLL_RESIZE_COOLDOWN_MS = 320L;

    private static final class TabScrollState {
        float downAccumDp = 0f;
        float upAccumDp = 0f;
        boolean hidden = false;
        long ignoreUntilMs = 0L;
    }

    private static final Pattern SUSPICIOUS_REDIRECT_URL_PATTERN = Pattern.compile(
        "([?&](clickid|subid|sub_id|aff_id|zoneid|bannerid|popunder|interstitial|pubid|offer_id)=|/(popunder|clickunder|redirect-offer|download-apk-free|android-update\\.apk|flash-player-update|cleaner-pro\\.apk|claim-prize|lucky-winner|spin-to-win)\\b)",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern SUSPICIOUS_HOST_KEYWORD_PATTERN = Pattern.compile(
        "(^|\\.)(popunder|clickunder|popads|popcash|adserver|adclick|adtrack|betting-promo|casino-bonus|fake-update|apk-installer|scam-alert|trk\\d*|clk\\d*)[.-]",
        Pattern.CASE_INSENSITIVE
    );
    private static final Pattern BLOCKED_EXTERNAL_PACKAGE_PATTERN = Pattern.compile(
        "(casino|betting|1xbet|bet365|betway|melbet|parimatch|mostbet|pinup|rummy|teenpatti|poker|slots|jackpot|roulette|gambl|popads|popcash|adsterra|propeller|monetag|exoclick|admaven|hilltopads|clickadu|adcash|popunder|clickunder|cleanerpro|phonecleaner|rambooster|fakeupdate|scam|adult|xxx|porn|hookup)",
        Pattern.CASE_INSENSITIVE
    );

    private final Map<String, WebView> tabWebViews = new HashMap<>();
    private final Map<String, String> tabCurrentUrls = new ConcurrentHashMap<>();
    private final Map<String, String> tabCurrentHosts = new ConcurrentHashMap<>();
    private final Map<String, String> tabCurrentTitles = new ConcurrentHashMap<>();
    private final Map<String, String> tabActiveMediaTitles = new ConcurrentHashMap<>();
    private final Map<String, Boolean> tabDesktopModes = new ConcurrentHashMap<>();
    private final Map<String, Set<String>> tabSniffedVideos = new ConcurrentHashMap<>();
    private final Map<String, Map<String, String>> tabSniffedTitles = new ConcurrentHashMap<>();
    private final Map<String, Long> tabLastUserTouchAt = new ConcurrentHashMap<>();
    private final Map<String, Integer> tabNavigationSeq = new ConcurrentHashMap<>();
    private final Map<String, TabScrollState> tabScrollStates = new ConcurrentHashMap<>();
    private final Set<String> incognitoTabs = ConcurrentHashMap.newKeySet();
    private final OrvixStreamProxy streamProxy = new OrvixStreamProxy();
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
    private volatile float lastVisibleTopChromeDp = DEFAULT_TOP_CHROME_DP;
    private boolean isContainerVisible = false;
    private volatile boolean overlayOpen = false;

    @Override
    public void load() {
        super.load();
        activeInstance = this;
        ioExecutor.execute(streamProxy::ensureStarted);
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

    private boolean isSkeletonEligibleUrl(String url) {
        if (url == null) return false;
        String lower = url.trim().toLowerCase(Locale.ROOT);
        return lower.startsWith("http://") || lower.startsWith("https://");
    }

    private void injectDynamicLayoutShimmer(WebView view) {
        if (view == null) return;
        String currentUrl = view.getUrl();
        if (!isSkeletonEligibleUrl(currentUrl)) return;
        String tabId = activeTabIdFor(view);
        if (tabId == null || Boolean.TRUE.equals(tabShimmerInjected.get(tabId))) return;
        tabShimmerInjected.put(tabId, true);
        view.evaluateJavascript(DYNAMIC_LAYOUT_SHIMMER_JS, null);
    }

    private String activeTabIdFor(WebView view) {
        for (Map.Entry<String, WebView> entry : tabWebViews.entrySet()) {
            if (entry.getValue() == view) return entry.getKey();
        }
        return null;
    }

    private void ensureHostContainerOnUiThread() {
        if (hostContainer != null) return;
        View bridgeWebView = getBridge().getWebView();
        if (bridgeWebView == null || !(bridgeWebView.getParent() instanceof ViewGroup)) {
            return;
        }
        bridgeWebView.setBackgroundColor(Color.TRANSPARENT);
        ViewGroup parent = (ViewGroup) bridgeWebView.getParent();
        hostContainer = new FrameLayout(getContext());
        hostContainer.setBackgroundColor(Color.parseColor("#0F0F0F"));
        hostContainer.setVisibility(View.GONE);
        ViewGroup.MarginLayoutParams lp = new ViewGroup.MarginLayoutParams(1, 1);
        parent.addView(hostContainer, lp);
        applyBoundsOnUiThread(lastX, lastY, lastWidth, lastHeight);
    }

    private void updateVideoFabVisibilityOnUiThread() {
        // 1DM-style live red toolbar badge replaces the floating pill overlay
    }

    private void applyBoundsOnUiThread(float x, float y, float width, float height) {
        lastX = x;
        lastY = y;
        lastWidth = width;
        lastHeight = height;
        if (y >= 40f && y <= 180f) {
            lastVisibleTopChromeDp = y;
        }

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
            if (
                lp.width == pxWidth &&
                lp.height == pxHeight &&
                lp.leftMargin == pxLeft &&
                lp.topMargin == pxTop
            ) {
                return;
            }
            boolean heightOrTopChanged =
                Math.abs(lp.topMargin - pxTop) > 2 || Math.abs(lp.height - pxHeight) > 2;
            if (heightOrTopChanged && activeTabId != null) {
                TabScrollState scrollState = tabScrollStates.get(activeTabId);
                if (scrollState != null) {
                    scrollState.ignoreUntilMs =
                        SystemClock.uptimeMillis() + SCROLL_RESIZE_COOLDOWN_MS;
                }
            }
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

    private final class OrvixTabWebView extends WebView {

        private final String tabId;

        OrvixTabWebView(Context context, String tabId) {
            super(context);
            this.tabId = tabId;
        }

        @Override
        public boolean dispatchTouchEvent(MotionEvent event) {
            if (event != null) {
                int action = event.getActionMasked();
                if (action == MotionEvent.ACTION_DOWN) {
                    touchPointerDownInActiveWebView = true;
                    lastTouchRawX = event.getRawX();
                    lastTouchRawY = event.getRawY();
                    if (tabId.equals(activeImageDragTabId)) {
                        clearActiveImageDragOnUiThread(true);
                    }
                } else if (action == MotionEvent.ACTION_MOVE) {
                    lastTouchRawX = event.getRawX();
                    lastTouchRawY = event.getRawY();
                    if (tabId.equals(activeImageDragTabId) && getParent() != null) {
                        getParent().requestDisallowInterceptTouchEvent(true);
                    }
                } else if (
                    action == MotionEvent.ACTION_UP ||
                    action == MotionEvent.ACTION_CANCEL
                ) {
                    touchPointerDownInActiveWebView = false;
                    lastTouchRawX = event.getRawX();
                    lastTouchRawY = event.getRawY();
                    if (tabId.equals(activeImageDragTabId)) {
                        if (getParent() != null) {
                            getParent().requestDisallowInterceptTouchEvent(false);
                        }
                        mainHandler.postDelayed(() -> {
                            if (tabId.equals(activeImageDragTabId)) {
                                clearActiveImageDragOnUiThread(true);
                            }
                        }, 140L);
                    }
                }
            }
            return super.dispatchTouchEvent(event);
        }

        @Override
        public boolean onTouchEvent(MotionEvent event) {
            if (event != null && event.getActionMasked() == MotionEvent.ACTION_DOWN) {
                TabScrollState state = tabScrollStates.get(tabId);
                if (state != null) {
                    state.downAccumDp = 0f;
                    state.upAccumDp = 0f;
                }
            }
            return super.onTouchEvent(event);
        }

        @Override
        protected void onScrollChanged(int l, int t, int oldl, int oldt) {
            super.onScrollChanged(l, t, oldl, oldt);
            float density = getResources().getDisplayMetrics().density;
            if (density <= 0f) density = 1f;
            float scrollYDp = Math.max(0f, t / density);
            float deltaYDp = (t - oldt) / density;
            int range = computeVerticalScrollRange();
            int extent = computeVerticalScrollExtent();
            float maxScrollDp = Math.max(0f, (range - extent) / density);
            handleTabScrollDelta(tabId, scrollYDp, maxScrollDp, deltaYDp);
        }
    }

    @SuppressLint({"SetJavaScriptEnabled", "ClickableViewAccessibility"})
    private WebView createTabWebViewOnUiThread(final String tabId, final boolean isIncognito) {
        WebView webView = new OrvixTabWebView(getContext(), tabId);
        webView.setLayoutParams(
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );
        webView.setBackgroundColor(Color.parseColor("#0F0F0F"));
        // Keep Chromium compositing on the GPU for scrolling and video surfaces.
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        applyDesktopWebSettings(webView, Boolean.TRUE.equals(tabDesktopModes.get(tabId)));
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        // Enable multi-window routing so popup/window.open requests are inspected in
        // WebChromeClient.onCreateWindow (which strictly enforces recent user gesture + ad/scam checks).
        settings.setSupportMultipleWindows(true);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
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

        // Track genuine user touches per tab (within ~1000ms) so legitimate user-clicked download
        // buttons and multi-step pages open smoothly while background popups/redirects stay blocked.
        webView.setOnTouchListener((v, event) -> {
            if (event != null) {
                int action = event.getActionMasked();
                if (action == MotionEvent.ACTION_DOWN || action == MotionEvent.ACTION_UP) {
                    tabLastUserTouchAt.put(tabId, System.currentTimeMillis());
                }
            }
            return false;
        });

        // Attach JS bridges for blob:/data: downloads, live video stream sniffing, scroll tracking, image drag, and anti-adblock state
        webView.addJavascriptInterface(new OrvixAdShieldBridge(), "OrvixAdShield");
        webView.addJavascriptInterface(new OrvixDownloadBridge(tabId), "OrvixDownloadBridge");
        webView.addJavascriptInterface(new OrvixMediaBridge(tabId), "OrvixMediaBridge");
        webView.addJavascriptInterface(new OrvixScrollBridge(tabId), "OrvixScrollBridge");
        webView.addJavascriptInterface(new OrvixImageDragBridge(tabId), "OrvixImageDragBridge");
        attachDocumentStartAntiAdblockShim(webView);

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
                        if (isKnownYouTubeAdNetworkRequest(reqUrl) || isYouTubeAdRequest(reqUrl, pageHost)) {
                            emitShieldBlocked(tabId, "ad", reqUrl);
                            return buildBlockedStubResponse(reqUrl, request.getRequestHeaders());
                        }
                        boolean pageWhitelisted =
                            pageHost != null && isHostInSet(pageHost, whitelistedDomains);
                        boolean sameSite =
                            reqHost != null && pageHost != null && isSameSiteHost(reqHost, pageHost);

                        // YouTube serves ad measurements from youtube.com itself. Block
                        // only known ad endpoints before applying the normal same-site exemption.
                        boolean youtubeAdRequest =
                            !pageWhitelisted && isYouTubeAdRequest(reqUrl, pageHost);
                        // Preserve legitimate first-party scripts, timers, XHR and media streams.
                        if (youtubeAdRequest || (!pageWhitelisted && !sameSite && (
                            (reqHost != null &&
                                (isHostInSet(reqHost, blockedDomains) ||
                                    isHostInSet(reqHost, redirectDomains))) ||
                            matchesUrlToken(reqUrl)
                        ))) {
                            emitShieldBlocked(tabId, "ad", reqUrl);
                            return buildBlockedStubResponse(reqUrl, request.getRequestHeaders());
                        }
                    }

                    // Passive Smart Video Sniffer on allowed media requests (captures headers too)
                    if (streamSnifferEnabled && !request.isForMainFrame() &&
                        !isKnownYouTubeAdNetworkRequest(reqUrl) && !isYouTubeAdRequest(reqUrl, tabCurrentHosts.get(tabId))) {
                        inspectNetworkVideoRequest(tabId, reqUrl, request.getRequestHeaders());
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
                String pageHost = tabCurrentHosts.get(tabId);
                boolean pageWhitelisted =
                    pageHost != null && isHostInSet(pageHost, whitelistedDomains);
                boolean userInitiated = hasRecentUserGesture(tabId, request.hasGesture());

                // For http:// and https:// URLs: block only known ad/popunder/scam domains and
                // unrequested background Play Store redirects, while returning false for all
                // legitimate navigations so 301/302 download redirect chains follow naturally.
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    if (isDirectDownloadUrl(urlStr) && hasRecentDownloadGesture(tabId, request.hasGesture())) {
                        enqueueNativeDownload(tabId, urlStr, activeUserAgent, null, null,
                            tabCurrentUrls.get(tabId), -1);
                        return true;
                    }
                    if (adBlockEnabled && !pageWhitelisted) {
                        if (isAdOrPopunderUrl(urlStr, pageHost)) {
                            emitShieldBlocked(tabId, "redirect", urlStr);
                            return true;
                        }
                        if (!userInitiated && isPlayStoreOrAppStoreUrl(urlStr)) {
                            String targetHost = uri.getHost();
                            boolean sameSite =
                                targetHost != null &&
                                pageHost != null &&
                                isSameSiteHost(targetHost, pageHost);
                            if (!sameSite) {
                                emitShieldBlocked(tabId, "redirect", urlStr);
                                return true;
                            }
                        }
                    }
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

                // Smart External App Link Handler for non-HTTP schemes (tg://, intent://, upi://,
                // whatsapp://, mailto:, tel:, etc.) with user-gesture gating, blocked ad/casino/popunder
                // filtering, safe Intent.parseUri handling, and browser_fallback_url support.
                return handleExternalAppScheme(view, tabId, urlStr, pageHost, request.hasGesture());
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                if (url == null || url.isEmpty() || "about:blank".equalsIgnoreCase(url)) {
                    return;
                }
                tabShimmerInjected.put(tabId, false);
                view.setBackgroundColor(Color.parseColor("#0F0F0F"));
                injectViewportMeta(view, Boolean.TRUE.equals(tabDesktopModes.get(tabId)));
                if (adBlockEnabled && isYouTubeHost(Uri.parse(url).getHost())) {
                    view.evaluateJavascript(YOUTUBE_PLAYER_FILTER_DOCUMENT_START_JS, null);
                    view.evaluateJavascript(YOUTUBE_AD_CLEANER_JS, null);
                }
                resetTabScrollHideState(tabId, true);
                tabNavigationSeq.put(tabId, tabNavigationSeq.getOrDefault(tabId, 0) + 1);
                String prevUrl = tabCurrentUrls.get(tabId);
                if (prevUrl != null && !prevUrl.equals(url)) {
                    String prevHost = tabCurrentHosts.get(tabId);
                    String nextHost = null;
                    try {
                        nextHost = Uri.parse(url).getHost();
                    } catch (Exception ignored) {
                        nextHost = null;
                    }
                    if (prevHost != null && nextHost != null && !isSameSiteHost(prevHost, nextHost)) {
                        tabSniffedVideos.remove(tabId);
                        tabSniffedTitles.remove(tabId);
                        tabActiveMediaTitles.remove(tabId);
                    }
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
            public void onReceivedError(WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame()) {

                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                if (url == null || url.isEmpty() || "about:blank".equalsIgnoreCase(url)) {
                    return;
                }

                injectViewportMeta(view, Boolean.TRUE.equals(tabDesktopModes.get(tabId)));
                injectResponsiveTableOptimization(view);
                recordTabUrl(tabId, url);
                injectActiveScripts(tabId, view);
                updateVideoFabVisibilityOnUiThread();
                JSObject payload = new JSObject();
                payload.put("tabId", tabId);
                payload.put("url", url);
                payload.put("title", view.getTitle() != null ? view.getTitle() : "");
                payload.put("canGoBack", view.canGoBack());
                payload.put("canGoForward", view.canGoForward());
                injectDynamicLayoutShimmer(view);
                notifyListeners("pageFinished", payload);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public Bitmap getDefaultVideoPoster() {
                Bitmap transparent = Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
                transparent.eraseColor(Color.TRANSPARENT);
                return transparent;
            }

            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                super.onProgressChanged(view, newProgress);
                if (newProgress >= 25 && !Boolean.TRUE.equals(tabShimmerInjected.get(tabId))) {
                    injectDynamicLayoutShimmer(view);
                }
                JSObject progressPayload = new JSObject();
                progressPayload.put("tabId", tabId);
                progressPayload.put("progress", newProgress);
                notifyListeners("pageProgress", progressPayload);
            }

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
                final boolean userInitiated = hasRecentUserGesture(tabId, isUserGesture);
                final int navSeqAtOpen = tabNavigationSeq.getOrDefault(tabId, 0);

                // Immediately reject automatic background / non-gesture popups when AdBlocker is ON
                if (!hasRecentDownloadGesture(tabId, isUserGesture) &&
                    adBlockEnabled && blockPopups && !pageWhitelisted) {
                    emitShieldBlocked(tabId, "redirect", "popup-window");
                    return false;
                }

                // Capture the exact anchor href the user touched (if any) before async transport fires.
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

                // Route resultMsg to a headless inspector WebView to evaluate the destination URL:
                // - Direct binary downloads (.apk/.zip/.mkv/etc.) or blob:/data: -> Orvix downloader
                // - Known ad/popunder/betting/casino/adult/scam URLs -> silently discarded
                // - Legitimate user-initiated links/buttons (including cross-domain download &
                //   countdown/verification pages) -> loaded cleanly in the active tab
                final WebView transportWebView = new WebView(getContext());
                WebSettings transportSettings = transportWebView.getSettings();
                transportSettings.setJavaScriptEnabled(true);
                transportSettings.setDomStorageEnabled(true);
                transportSettings.setDatabaseEnabled(true);
                transportSettings.setUserAgentString(view.getSettings().getUserAgentString());
                CookieManager transportCookies = CookieManager.getInstance();
                transportCookies.setAcceptCookie(!isIncognito);
                transportCookies.setAcceptThirdPartyCookies(transportWebView, !isIncognito);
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
                                Uri parsed = Uri.parse(trimmed);
                                String targetHost = parsed.getHost();
                                boolean sameSite =
                                    targetHost != null &&
                                    pageHost != null &&
                                    isSameSiteHost(targetHost, pageHost);
                                if (isDirectDownloadUrl(trimmed) &&
                                    hasRecentDownloadGesture(tabId, isUserGesture)) {
                                    enqueueNativeDownload(tabId, trimmed, activeUserAgent, null, null,
                                        currentRefererUrl, -1);
                                    return;
                                }
                                boolean knownAdOrPopunder = isAdOrPopunderUrl(trimmed, pageHost);
                                boolean matchesTouchedAnchor =
                                    !hitAnchorUrl.isEmpty() && hitAnchorUrl.equalsIgnoreCase(trimmed);
                                boolean parentAlreadyNavigated =
                                    tabNavigationSeq.getOrDefault(tabId, 0) != navSeqAtOpen;

                                // 1. Block known ad networks, popunder trackers, betting/casino/adult/scam URLs
                                if (adBlockEnabled && !pageWhitelisted && knownAdOrPopunder) {
                                    emitShieldBlocked(tabId, "redirect", trimmed);
                                    return;
                                }

                                // 3. Block forced Play Store / App Store popups that weren't an explicit anchor tap
                                if (
                                    adBlockEnabled &&
                                    !pageWhitelisted &&
                                    !sameSite &&
                                    !matchesTouchedAnchor &&
                                    isPlayStoreOrAppStoreUrl(trimmed)
                                ) {
                                    emitShieldBlocked(tabId, "redirect", trimmed);
                                    return;
                                }

                                // 4. Dual-action protection: if the user's tap ALREADY triggered a
                                //    real navigation in the main tab (e.g., Download button navigating
                                //    main tab + script firing a secondary cross-domain popunder),
                                //    silently discard the secondary popup so the main download page
                                //    is never overwritten.
                                if (!sameSite && !matchesTouchedAnchor && parentAlreadyNavigated) {
                                    if (adBlockEnabled && !pageWhitelisted) {
                                        emitShieldBlocked(tabId, "redirect", trimmed);
                                    }
                                    return;
                                }

                                // 5. Allow legitimate user-initiated target="_blank" links & window.open
                                //    download/countdown/verification pages (same-site or cross-domain)
                                //    to load smoothly in the current tab just like Chrome.
                                if (currentRefererUrl != null && !currentRefererUrl.isEmpty()) {
                                    Map<String, String> headers = new HashMap<>();
                                    headers.put("Referer", currentRefererUrl);
                                    view.loadUrl(trimmed, headers);
                                } else {
                                    view.loadUrl(trimmed);
                                }
                            } else {
                                // Route non-HTTP external schemes from target="_blank"/window.open
                                // through the same gesture-gated External App Link Handler.
                                handleExternalAppScheme(view, tabId, trimmed, pageHost, isUserGesture);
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
                if (title != null && !title.trim().isEmpty()) {
                    tabCurrentTitles.put(tabId, title.trim());
                }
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
            if (
                tabId.equals(activeImageDragTabId) ||
                (SystemClock.uptimeMillis() - lastImageDragEndedAtMs) < 450L
            ) {
                return true;
            }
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
     * Lightweight JavaScript interface queried synchronously by the document-start Anti-Adblock
     * shim so user-whitelisted sites and paused AdBlocker state are always respected.
     */
    private final class OrvixAdShieldBridge {

        @JavascriptInterface
        public boolean isEnabledForHost(final String host) {
            if (!adBlockEnabled) return false;
            if (host != null && !host.trim().isEmpty()) {
                return !isHostInSet(host.trim().toLowerCase(Locale.ROOT), whitelistedDomains);
            }
            return true;
        }

        @JavascriptInterface
        public boolean isBlockedAdUrl(final String rawUrl, final String pageHost) {
            if (!adBlockEnabled || rawUrl == null || rawUrl.trim().isEmpty()) return false;
            try {
                String cleanPage = pageHost != null ? pageHost.trim().toLowerCase(Locale.ROOT) : "";
                if (!cleanPage.isEmpty() && isHostInSet(cleanPage, whitelistedDomains)) {
                    return false;
                }
                Uri uri = Uri.parse(rawUrl.trim());
                String reqHost = uri != null ? uri.getHost() : null;
                if (reqHost != null && !cleanPage.isEmpty() && isSameSiteHost(reqHost, cleanPage)) {
                    return false;
                }
                return (
                    (reqHost != null &&
                        (isHostInSet(reqHost, blockedDomains) ||
                            isHostInSet(reqHost, redirectDomains))) ||
                    matchesUrlToken(rawUrl)
                );
            } catch (Exception ignored) {
                return false;
            }
        }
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

        @JavascriptInterface
        public void startDownload(
            final String url,
            final String suggestedFilename,
            final String mimeType
        ) {
            if (url == null || url.trim().isEmpty()) return;
            final String requestedUrl = url.trim();
            getActivity().runOnUiThread(() -> {
                WebView page = tabWebViews.get(tabId);
                String referer = page != null ? page.getUrl() : tabCurrentUrls.get(tabId);
                String ua = page != null ? page.getSettings().getUserAgentString() : activeUserAgent;
                String disposition = null;
                if (suggestedFilename != null && !suggestedFilename.trim().isEmpty()) {
                    String safeName = sanitizeFilename(suggestedFilename.trim());
                    if (!safeName.isEmpty()) {
                        disposition = "attachment; filename=\"" + safeName.replace("\\", "_").replace("\"", "_") + "\"";
                    }
                }
                enqueueNativeDownload(tabId, requestedUrl, ua, disposition, mimeType, referer, -1);
            });
        }

        @JavascriptInterface
        public void requestDownload(final String url, final String suggestedFilename, final String mimeType) {
            if (url == null || url.trim().isEmpty()) return;
            final String requestedUrl = url.trim();
            getActivity().runOnUiThread(() -> {
                WebView page = tabWebViews.get(tabId);
                String referer = page != null ? page.getUrl() : tabCurrentUrls.get(tabId);
                String ua = page != null ? page.getSettings().getUserAgentString() : activeUserAgent;
                String cookies = requestedUrl.startsWith("http://") || requestedUrl.startsWith("https://")
                    ? CookieManager.getInstance().getCookie(requestedUrl) : "";
                JSObject event = new JSObject();
                event.put("id", "dl-" + System.currentTimeMillis() + "-" + Math.abs(requestedUrl.hashCode() % 10000));
                event.put("tabId", tabId);
                event.put("url", requestedUrl);
                event.put("filename", suggestedFilename != null ? suggestedFilename.trim() : "");
                event.put("mimetype", mimeType != null ? mimeType.trim() : "");
                event.put("contentLength", 0);
                event.put("nativeHandled", false);
                event.put("referer", referer != null ? referer : "");
                event.put("userAgent", ua != null ? ua : DEFAULT_MOBILE_UA);
                event.put("cookies", cookies != null ? cookies : "");
                notifyListeners("downloadRequested", event);
            });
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
        public void onMediaTitleUpdated(final String title) {
            if (!streamSnifferEnabled || title == null) return;
            String cleaned = stripSiteSuffixes(title);
            if (!cleaned.isEmpty()) {
                tabActiveMediaTitles.put(tabId, cleaned);
            }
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
            if (title != null && !title.trim().isEmpty()) {
                String cleaned = stripSiteSuffixes(title);
                if (!cleaned.isEmpty()) {
                    tabActiveMediaTitles.put(tabId, cleaned);
                }
            }
            inspectAndRegisterMediaStream(
                tabId,
                url.trim(),
                format,
                quality,
                title,
                mimeType,
                null,
                false
            );
        }

        @JavascriptInterface
        public void onBlobMediaDetected(
            final String blobUrl,
            final String recoveredManifestUrl,
            final String format,
            final String title,
            final String mimeType
        ) {
            if (!streamSnifferEnabled || blobUrl == null || !blobUrl.startsWith("blob:")) return;
            if (recoveredManifestUrl == null ||
                !(recoveredManifestUrl.startsWith("http://") || recoveredManifestUrl.startsWith("https://"))) return;
            // Blob MediaSource URLs are in-memory handles, not downloadable URLs. Register
            // only a uniquely associated HTTP manifest as the recoverable source.
            inspectAndRegisterMediaStream(
                tabId,
                recoveredManifestUrl,
                format,
                "",
                title,
                mimeType,
                null,
                false
            );
        }    }

    /**
     * JavaScript interface exposed as `window.OrvixScrollBridge` inside every WebView tab
     * for single-page apps that scroll an inner full-viewport container instead of the root WebView.
     */
    private final class OrvixScrollBridge {

        private final String tabId;

        OrvixScrollBridge(String tabId) {
            this.tabId = tabId;
        }

        @JavascriptInterface
        public void onInnerScroll(
            final float scrollYDp,
            final float maxScrollDp,
            final float deltaYDp
        ) {
            mainHandler.post(() -> handleTabScrollDelta(tabId, scrollYDp, maxScrollDp, deltaYDp));
        }
    }

    /**
     * JavaScript interface invoked when the user long-presses (~300ms) and drags an image
     * or background-image element in the active WebView. Streams converted React screen
     * coordinates to the React ImageDragActionBar overlay on start, touchmove, and touchend.
     */
    private final class OrvixImageDragBridge {

        private final String tabId;

        OrvixImageDragBridge(String tabId) {
            this.tabId = tabId;
        }

        @JavascriptInterface
        public void onImageDragStart(
            final String imageUrl,
            final String title,
            final float clientX,
            final float clientY,
            final float viewportW,
            final float viewportH
        ) {
            if (imageUrl == null || imageUrl.trim().isEmpty()) return;
            final String cleanUrl = imageUrl.trim();
            final String cleanTitle = title != null ? title.trim() : "";
            mainHandler.post(() ->
                handleImageDragStartOnUiThread(
                    tabId,
                    cleanUrl,
                    cleanTitle,
                    clientX,
                    clientY,
                    viewportW,
                    viewportH
                )
            );
        }

        @JavascriptInterface
        public void onImageDragMove(
            final float clientX,
            final float clientY,
            final float viewportW,
            final float viewportH
        ) {
            mainHandler.post(() ->
                handleImageDragMoveOnUiThread(tabId, clientX, clientY, viewportW, viewportH)
            );
        }

        @JavascriptInterface
        public void onImageDragEnd(
            final float clientX,
            final float clientY,
            final float viewportW,
            final float viewportH,
            final String imageUrl,
            final boolean commit
        ) {
            final String cleanUrl = imageUrl != null ? imageUrl.trim() : "";
            mainHandler.post(() ->
                handleImageDragEndOnUiThread(
                    tabId,
                    clientX,
                    clientY,
                    viewportW,
                    viewportH,
                    cleanUrl,
                    commit
                )
            );
        }
    }

    private float[] convertWebViewCoordsToScreenDp(
        WebView wv,
        float clientX,
        float clientY,
        float viewportW,
        float viewportH
    ) {
        Context ctx = getContext();
        float density = ctx != null ? ctx.getResources().getDisplayMetrics().density : 1f;
        if (density <= 0f) density = 1f;
        View bridgeView = getBridge() != null ? getBridge().getWebView() : null;

        int[] childLoc = new int[2];
        int[] bridgeLoc = new int[2];
        wv.getLocationInWindow(childLoc);
        if (bridgeView != null) {
            bridgeView.getLocationInWindow(bridgeLoc);
        }

        float webViewLeftOffset = (childLoc[0] - bridgeLoc[0]) / density;
        float webViewTopOffset = (childLoc[1] - bridgeLoc[1]) / density;
        float wvWidthDp = wv.getWidth() / density;
        float wvHeightDp = wv.getHeight() / density;
        float scaleX = (viewportW > 0f && wvWidthDp > 0f) ? (wvWidthDp / viewportW) : 1f;
        float scaleY = (viewportH > 0f && wvHeightDp > 0f) ? (wvHeightDp / viewportH) : 1f;

        float screenX = webViewLeftOffset + clientX * scaleX;
        float screenY = webViewTopOffset + clientY * scaleY;
        return new float[] { screenX, screenY };
    }

    private void handleImageDragStartOnUiThread(
        final String tabId,
        final String imageUrl,
        final String title,
        final float clientX,
        final float clientY,
        final float viewportW,
        final float viewportH
    ) {
        if (
            tabId == null ||
            !tabId.equals(activeTabId) ||
            overlayOpen ||
            !isContainerVisible ||
            !touchPointerDownInActiveWebView ||
            getActivity() == null
        ) {
            return;
        }
        WebView wv = tabWebViews.get(tabId);
        View bridgeRaw = getBridge() != null ? getBridge().getWebView() : null;
        if (wv == null || !(bridgeRaw instanceof WebView)) return;

        final WebView bridgeWv = (WebView) bridgeRaw;
        bridgeWv.setBackgroundColor(Color.TRANSPARENT);

        activeImageDragTabId = tabId;
        activeImageDragUrl = imageUrl;
        activeImageDragTitle = title;
        activeImageDragPageUrl = wv.getUrl() != null && !wv.getUrl().isEmpty()
            ? wv.getUrl()
            : tabCurrentUrls.get(tabId);

        if (wv.getParent() != null) {
            wv.getParent().requestDisallowInterceptTouchEvent(true);
        }
        wv.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);

        float[] coords = convertWebViewCoordsToScreenDp(wv, clientX, clientY, viewportW, viewportH);
        String pageUrl = activeImageDragPageUrl != null ? activeImageDragPageUrl : "";
        String js =
            "(function(){" +
            "try{document.documentElement.classList.add('orvix-image-drag-active');" +
            "window.dispatchEvent(new CustomEvent('orvix:imageDrag',{detail:{" +
            "phase:'start'," +
            "imageUrl:" + JSONObjectQuote(imageUrl) + "," +
            "title:" + JSONObjectQuote(title) + "," +
            "pageUrl:" + JSONObjectQuote(pageUrl) + "," +
            "x:" + String.format(Locale.US, "%.2f", coords[0]) + "," +
            "y:" + String.format(Locale.US, "%.2f", coords[1]) +
            "}}));}catch(e){}" +
            "})();";

        bridgeWv.evaluateJavascript(js, value ->
            bridgeWv.postOnAnimation(() -> {
                if (tabId.equals(activeImageDragTabId) && isContainerVisible && !overlayOpen) {
                    bridgeWv.bringToFront();
                }
            })
        );
    }

    private void handleImageDragMoveOnUiThread(
        final String tabId,
        final float clientX,
        final float clientY,
        final float viewportW,
        final float viewportH
    ) {
        if (tabId == null || !tabId.equals(activeImageDragTabId)) return;
        WebView wv = tabWebViews.get(tabId);
        View bridgeRaw = getBridge() != null ? getBridge().getWebView() : null;
        if (wv == null || !(bridgeRaw instanceof WebView)) return;

        float[] coords = convertWebViewCoordsToScreenDp(wv, clientX, clientY, viewportW, viewportH);
        String js =
            "window.dispatchEvent(new CustomEvent('orvix:imageDrag',{detail:{" +
            "phase:'move'," +
            "x:" + String.format(Locale.US, "%.2f", coords[0]) + "," +
            "y:" + String.format(Locale.US, "%.2f", coords[1]) +
            "}}));";
        ((WebView) bridgeRaw).evaluateJavascript(js, null);
    }

    private void handleImageDragEndOnUiThread(
        final String tabId,
        final float clientX,
        final float clientY,
        final float viewportW,
        final float viewportH,
        final String imageUrl,
        final boolean commit
    ) {
        if (tabId == null || !tabId.equals(activeImageDragTabId)) return;
        WebView wv = tabWebViews.get(tabId);
        View bridgeRaw = getBridge() != null ? getBridge().getWebView() : null;

        float[] coords = wv != null
            ? convertWebViewCoordsToScreenDp(wv, clientX, clientY, viewportW, viewportH)
            : new float[] { 0f, 0f };
        String resolvedUrl = (imageUrl != null && !imageUrl.isEmpty())
            ? imageUrl
            : (activeImageDragUrl != null ? activeImageDragUrl : "");

        lastImageDragEndedAtMs = SystemClock.uptimeMillis();
        activeImageDragTabId = null;
        activeImageDragUrl = null;
        activeImageDragTitle = null;
        activeImageDragPageUrl = null;

        if (wv != null && wv.getParent() != null) {
            wv.getParent().requestDisallowInterceptTouchEvent(false);
        }
        if (hostContainer != null && isContainerVisible) {
            hostContainer.bringToFront();
        }

        if (bridgeRaw instanceof WebView) {
            String js =
                "(function(){" +
                "try{document.documentElement.classList.remove('orvix-image-drag-active');" +
                "window.dispatchEvent(new CustomEvent('orvix:imageDrag',{detail:{" +
                "phase:'end'," +
                "x:" + String.format(Locale.US, "%.2f", coords[0]) + "," +
                "y:" + String.format(Locale.US, "%.2f", coords[1]) + "," +
                "imageUrl:" + JSONObjectQuote(resolvedUrl) + "," +
                "commit:" + (commit ? "true" : "false") +
                "}}));}catch(e){}" +
                "})();";
            ((WebView) bridgeRaw).evaluateJavascript(js, null);
        }
    }

    private void clearActiveImageDragOnUiThread(boolean dispatchCancelToReact) {
        String prevTabId = activeImageDragTabId;
        if (prevTabId != null) {
            lastImageDragEndedAtMs = SystemClock.uptimeMillis();
            WebView wv = tabWebViews.get(prevTabId);
            if (wv != null && wv.getParent() != null) {
                wv.getParent().requestDisallowInterceptTouchEvent(false);
            }
        }
        activeImageDragTabId = null;
        activeImageDragUrl = null;
        activeImageDragTitle = null;
        activeImageDragPageUrl = null;

        if (hostContainer != null && isContainerVisible) {
            hostContainer.bringToFront();
        }

        if (dispatchCancelToReact) {
            View bridgeRaw = getBridge() != null ? getBridge().getWebView() : null;
            if (bridgeRaw instanceof WebView) {
                String js =
                    "(function(){" +
                    "try{document.documentElement.classList.remove('orvix-image-drag-active');" +
                    "window.dispatchEvent(new CustomEvent('orvix:imageDrag',{detail:{phase:'end',x:0,y:0,commit:false}}));" +
                    "}catch(e){}})();";
                ((WebView) bridgeRaw).evaluateJavascript(js, null);
            }
        }
    }

    private void resetTabScrollHideState(String tabId, boolean notifyIfNeeded) {
        if (tabId == null) return;
        TabScrollState state = tabScrollStates.get(tabId);
        boolean wasHidden = state != null && state.hidden;
        if (state != null) {
            state.downAccumDp = 0f;
            state.upAccumDp = 0f;
            state.hidden = false;
            state.ignoreUntilMs = SystemClock.uptimeMillis() + SCROLL_RESIZE_COOLDOWN_MS;
        }
        if (notifyIfNeeded && wasHidden && tabId.equals(activeTabId)) {
            emitScrollDirection(tabId, false, 0f, 0f);
        }
    }

    private void handleTabScrollDelta(
        String tabId,
        float scrollYDp,
        float maxScrollDp,
        float deltaYDp
    ) {
        if (tabId == null || !tabId.equals(activeTabId) || overlayOpen) return;
        TabScrollState state = tabScrollStates.computeIfAbsent(tabId, k -> new TabScrollState());
        long now = SystemClock.uptimeMillis();

        // Always keep top bar visible at the very top of a page (scrollY <= 10)
        if (scrollYDp <= TOP_PINNED_SCROLL_DP) {
            state.downAccumDp = 0f;
            state.upAccumDp = 0f;
            if (state.hidden) {
                state.hidden = false;
                state.ignoreUntilMs = now + SCROLL_RESIZE_COOLDOWN_MS;
                emitScrollDirection(tabId, false, scrollYDp, maxScrollDp);
            }
            return;
        }

        // Keep top bar permanently visible if the page is too short to scroll past the top chrome
        float minScrollableWhenShownDp = Math.max(64f, lastVisibleTopChromeDp) + 24f;
        boolean tooShortToScroll = state.hidden
            ? maxScrollDp <= 8f
            : maxScrollDp <= minScrollableWhenShownDp;
        if (tooShortToScroll) {
            state.downAccumDp = 0f;
            state.upAccumDp = 0f;
            if (state.hidden) {
                state.hidden = false;
                state.ignoreUntilMs = now + SCROLL_RESIZE_COOLDOWN_MS;
                emitScrollDirection(tabId, false, scrollYDp, maxScrollDp);
            }
            return;
        }

        if (now < state.ignoreUntilMs) {
            return;
        }

        if (deltaYDp > 0f) {
            state.downAccumDp += deltaYDp;
            state.upAccumDp = 0f;
            if (!state.hidden && state.downAccumDp >= SCROLL_HIDE_THRESHOLD_DP) {
                state.hidden = true;
                state.downAccumDp = 0f;
                state.ignoreUntilMs = now + SCROLL_RESIZE_COOLDOWN_MS;
                emitScrollDirection(tabId, true, scrollYDp, maxScrollDp);
            }
        } else if (deltaYDp < 0f) {
            state.upAccumDp += (-deltaYDp);
            state.downAccumDp = 0f;
            if (state.hidden && state.upAccumDp >= SCROLL_SHOW_THRESHOLD_DP) {
                state.hidden = false;
                state.upAccumDp = 0f;
                state.ignoreUntilMs = now + SCROLL_RESIZE_COOLDOWN_MS;
                emitScrollDirection(tabId, false, scrollYDp, maxScrollDp);
            }
        }
    }

    private void emitScrollDirection(
        String tabId,
        boolean hidden,
        float scrollYDp,
        float maxScrollDp
    ) {
        JSObject payload = new JSObject();
        payload.put("tabId", tabId != null ? tabId : "");
        payload.put("hidden", hidden);
        payload.put("scrollY", Math.round(scrollYDp));
        payload.put("maxScrollY", Math.round(maxScrollDp));
        notifyListeners("scrollDirection", payload);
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

    private void inspectNetworkVideoRequest(
        final String tabId,
        final String reqUrl,
        final Map<String, String> requestHeaders
    ) {
        if (reqUrl == null || reqUrl.isEmpty()) return;
        String lower = reqUrl.toLowerCase(Locale.ROOT);
        if (!lower.startsWith("http://") && !lower.startsWith("https://")) return;

        // Strip query/fragment for extension matching
        String pathPart = lower;
        int qIdx = pathPart.indexOf('?');
        if (qIdx >= 0) pathPart = pathPart.substring(0, qIdx);
        int hIdx = pathPart.indexOf('#');
        if (hIdx >= 0) pathPart = pathPart.substring(0, hIdx);

        // Ignore small HLS/DASH segment chunks and non-media web assets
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
            pathPart.endsWith(".gif") ||
            pathPart.endsWith(".svg") ||
            pathPart.endsWith(".woff") ||
            pathPart.endsWith(".woff2") ||
            pathPart.endsWith(".ttf") ||
            pathPart.endsWith(".ico") ||
            pathPart.endsWith(".json") ||
            pathPart.endsWith(".html") ||
            pathPart.endsWith(".htm") ||
            pathPart.endsWith(".xml")
        ) {
            return;
        }

        boolean isGoogleVideoPlayback =
            lower.contains("googlevideo.com/videoplayback") ||
            (pathPart.endsWith("/videoplayback") &&
                (lower.contains("itag=") || lower.contains("mime=")));

        if (isGoogleVideoPlayback) {
            if (isKnownYouTubeAdNetworkRequest(reqUrl)) return;
            inspectAndRegisterMediaStream(tabId, reqUrl, "", "", "", "", requestHeaders, false);
            return;
        }

        String format = null;
        String mimeType = "";
        boolean requiresContentTypeConfirm = false;

        if (pathPart.endsWith(".m3u8") || lower.contains("format=m3u8")) {
            format = "M3U8";
            mimeType = "application/vnd.apple.mpegurl";
        } else if (pathPart.endsWith(".mpd") || lower.contains("dash+xml")) {
            format = "DASH";
            mimeType = "application/dash+xml";
        } else if (pathPart.endsWith(".m4a")) {
            format = "M4A";
            mimeType = "audio/mp4";
        } else if (pathPart.endsWith(".mp3")) {
            format = "MP3";
            mimeType = "audio/mpeg";
        } else if (pathPart.endsWith(".aac")) {
            format = "AAC";
            mimeType = "audio/aac";
        } else if (pathPart.endsWith(".ogg") || pathPart.endsWith(".opus")) {
            format = "OGG";
            mimeType = "audio/ogg";
        } else if (pathPart.endsWith(".flac") || pathPart.endsWith(".wav")) {
            format = "AUDIO";
            mimeType = pathPart.endsWith(".flac") ? "audio/flac" : "audio/wav";
        } else if (lower.contains("mime=audio%2f") || lower.contains("mime=audio/")) {
            format = "M4A";
            mimeType = "audio/mp4";
        } else if (
            pathPart.endsWith(".mp4") ||
            pathPart.endsWith(".m4v") ||
            pathPart.endsWith(".mov") ||
            lower.contains("mime=video%2fmp4") ||
            lower.contains("mime=video/mp4")
        ) {
            format = "MP4";
            mimeType = "video/mp4";
        } else if (
            pathPart.endsWith(".webm") ||
            lower.contains("mime=video%2fwebm") ||
            lower.contains("mime=video/webm")
        ) {
            format = "WEBM";
            mimeType = "video/webm";
        } else if (pathPart.endsWith(".mkv")) {
            format = "MKV";
            mimeType = "video/x-matroska";
        } else {
            // 1DM technique: HTML5 <audio>/<video> always send a Range header even for extensionless CDN URLs
            String rangeHeader = findHeaderCaseInsensitive(requestHeaders, "Range");
            if (rangeHeader != null && rangeHeader.toLowerCase(Locale.ROOT).startsWith("bytes=")) {
                format = "";
                requiresContentTypeConfirm = true;
            }
        }

        if (format == null) return;
        inspectAndRegisterMediaStream(
            tabId,
            reqUrl,
            format,
            guessQualityFromUrl(reqUrl),
            "",
            mimeType,
            requestHeaders,
            requiresContentTypeConfirm
        );
    }

    private static String stripRangeQueryParams(String rawUrl) {
        if (rawUrl == null || rawUrl.isEmpty()) return "";
        try {
            Uri uri = Uri.parse(rawUrl);
            Set<String> names = uri.getQueryParameterNames();
            if (names == null || names.isEmpty()) return rawUrl;
            Uri.Builder builder = uri.buildUpon().clearQuery();
            for (String key : names) {
                if (key == null) continue;
                String lk = key.toLowerCase(Locale.ROOT);
                // Remove chunk-range params so OrvixDownloadService downloads the full stream
                if (
                    "range".equals(lk) ||
                    "rn".equals(lk) ||
                    "rbuf".equals(lk) ||
                    "alr".equals(lk) ||
                    "ump".equals(lk) ||
                    "srfvp".equals(lk)
                ) {
                    continue;
                }
                List<String> values = uri.getQueryParameters(key);
                if (values != null) {
                    for (String val : values) {
                        builder.appendQueryParameter(key, val);
                    }
                }
            }
            return builder.build().toString();
        } catch (Exception e) {
            return rawUrl;
        }
    }

    private static String guessQualityFromYouTubeItag(String itag) {
        if (itag == null || itag.isEmpty()) return "";
        switch (itag) {
            case "18":
                return "360p MP4";
            case "22":
                return "720p MP4";
            case "37":
                return "1080p MP4";
            case "137":
            case "299":
            case "399":
            case "248":
            case "303":
                return "1080p";
            case "136":
            case "298":
            case "398":
            case "247":
            case "302":
                return "720p";
            case "135":
            case "397":
            case "244":
                return "480p";
            case "134":
            case "396":
            case "243":
                return "360p";
            case "133":
            case "395":
            case "242":
                return "240p";
            case "271":
            case "400":
                return "1440p";
            case "313":
            case "401":
                return "2160p 4K";
            case "140":
                return "128k M4A";
            case "141":
                return "256k M4A";
            case "139":
                return "48k M4A";
            case "251":
                return "160k Opus";
            case "250":
                return "70k Opus";
            case "249":
                return "50k Opus";
            default:
                return "";
        }
    }

    private static boolean isYouTubeAudioItag(String itag) {
        return (
            "139".equals(itag) ||
            "140".equals(itag) ||
            "141".equals(itag) ||
            "249".equals(itag) ||
            "250".equals(itag) ||
            "251".equals(itag)
        );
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

    private static String findHeaderCaseInsensitive(Map<String, String> headers, String key) {
        if (headers == null || key == null) return null;
        for (Map.Entry<String, String> e : headers.entrySet()) {
            if (e.getKey() != null && e.getKey().equalsIgnoreCase(key)) {
                return e.getValue();
            }
        }
        return null;
    }

    private static final class MediaProbeResult {
        final long sizeBytes;
        final String contentType;
        final String contentDisposition;

        MediaProbeResult(long sizeBytes, String contentType, String contentDisposition) {
            this.sizeBytes = sizeBytes;
            this.contentType = contentType;
            this.contentDisposition = contentDisposition;
        }
    }

    private static String normalizeMediaFormatBadge(String url, String rawFormat, String mimeType) {
        String lowerUrl = url != null ? url.toLowerCase(Locale.ROOT) : "";
        String pathOnly = lowerUrl;
        int q = pathOnly.indexOf('?');
        if (q >= 0) pathOnly = pathOnly.substring(0, q);
        String lowerMime = mimeType != null ? mimeType.toLowerCase(Locale.ROOT) : "";
        String upperFmt = rawFormat != null ? rawFormat.trim().toUpperCase(Locale.ROOT) : "";

        if ("DASH".equals(upperFmt) || pathOnly.endsWith(".mpd") || lowerMime.contains("dash+xml")) {
            return "DASH";
        }
        if (
            "M3U8".equals(upperFmt) ||
            "HLS/M3U8".equals(upperFmt) ||
            pathOnly.endsWith(".m3u8") ||
            lowerMime.contains("mpegurl")
        ) {
            return "M3U8";
        }
        if ("M4A".equals(upperFmt) || pathOnly.endsWith(".m4a") || lowerMime.contains("audio/mp4") || lowerMime.contains("audio/x-m4a")) {
            return "M4A";
        }
        if ("MP3".equals(upperFmt) || pathOnly.endsWith(".mp3") || lowerMime.contains("audio/mpeg")) {
            return "MP3";
        }
        if ("AAC".equals(upperFmt) || pathOnly.endsWith(".aac") || lowerMime.contains("audio/aac")) {
            return "AAC";
        }
        if ("OGG".equals(upperFmt) || pathOnly.endsWith(".ogg") || pathOnly.endsWith(".opus") || lowerMime.contains("audio/ogg") || lowerMime.contains("audio/opus")) {
            return "OGG";
        }
        if ("WEBM".equals(upperFmt) || pathOnly.endsWith(".webm") || lowerMime.contains("webm")) {
            return "WEBM";
        }
        if ("MKV".equals(upperFmt) || pathOnly.endsWith(".mkv") || lowerMime.contains("matroska")) {
            return "MKV";
        }
        if (lowerMime.startsWith("audio/") || "AUDIO STREAM".equals(upperFmt) || "AUDIO".equals(upperFmt)) {
            return "M4A";
        }
        return "MP4";
    }

    private static final Pattern SITE_SUFFIX_PATTERN = Pattern.compile(
        "\\s*(?:[-–—|•·:]\\s*(?:YouTube|JioSaavn|Listen\\s+on\\s+JioSaavn|Spotify|SoundCloud|Instagram|Facebook|X|Twitter|Gaana|Wynk\\s*Music?|Apple\\s*Music|Amazon\\s*Music|Vimeo|Dailymotion|Twitch|TikTok|Hungama|Watch\\s+Online|Free\\s+Download|Online\\s+Music|Songs?\\s+Download).*|\\s+on\\s+(?:JioSaavn|YouTube|Spotify|SoundCloud|Instagram|Facebook|X|Twitter))$",
        Pattern.CASE_INSENSITIVE
    );

    private static final Pattern CONTENT_RANGE_TOTAL_PATTERN = Pattern.compile(
        "bytes\\s+\\d+-\\d+/(\\d+)",
        Pattern.CASE_INSENSITIVE
    );

    private static String stripSiteSuffixes(String raw) {
        if (raw == null) return "";
        String s = raw.replaceAll("[\\r\\n\\t]+", " ").replaceAll("\\s+", " ").trim();
        for (int i = 0; i < 3; i++) {
            String next = SITE_SUFFIX_PATTERN.matcher(s).replaceFirst("").trim();
            if (next.equals(s)) break;
            s = next;
        }
        if (s.toLowerCase(Locale.ROOT).startsWith("http://") || s.toLowerCase(Locale.ROOT).startsWith("https://")) {
            return "";
        }
        String low = s.toLowerCase(Locale.ROOT);
        if (
            low.isEmpty() ||
            low.equals("home") ||
            low.equals("index") ||
            low.equals("untitled") ||
            low.equals("loading") ||
            low.equals("jiosaavn") ||
            low.equals("youtube") ||
            low.equals("instagram") ||
            low.equals("facebook") ||
            low.equals("spotify") ||
            low.equals("soundcloud") ||
            low.equals("twitter") ||
            low.equals("x")
        ) {
            return "";
        }
        return s;
    }

    private static boolean isObfuscatedMediaFilename(String rawName) {
        if (rawName == null || rawName.trim().isEmpty()) return true;
        String base = rawName.trim();
        int slash = base.lastIndexOf('/');
        if (slash >= 0) base = base.substring(slash + 1);
        int dot = base.lastIndexOf('.');
        if (dot > 0) base = base.substring(0, dot);
        String lower = base.toLowerCase(Locale.ROOT).trim();
        if (lower.isEmpty() || lower.length() <= 2) return true;

        // Generic manifest/stream placeholder names
        if (
            lower.equals("videoplayback") ||
            lower.equals("index") ||
            lower.equals("master") ||
            lower.equals("playlist") ||
            lower.equals("manifest") ||
            lower.equals("chunklist") ||
            lower.equals("stream") ||
            lower.equals("media") ||
            lower.equals("audio") ||
            lower.equals("video") ||
            lower.equals("file") ||
            lower.equals("download") ||
            lower.equals("track") ||
            lower.equals("clip") ||
            lower.equals("source") ||
            lower.equals("playback") ||
            lower.equals("segment") ||
            lower.equals("init") ||
            lower.startsWith("index_") ||
            lower.startsWith("master_") ||
            lower.startsWith("playlist_") ||
            lower.startsWith("chunklist_") ||
            lower.startsWith("videoplayback")
        ) {
            return true;
        }

        // Pure numeric/CDN bitrate IDs such as 89432_96, 1029384_320, 482910-128
        if (lower.matches("^[0-9_\\-]+$")) {
            return true;
        }
        // UUIDs or hex hashes (>= 10 hex/hyphen chars)
        if (lower.matches("^[0-9a-f\\-]{10,}$")) {
            return true;
        }
        // Long random CDN tokens with no spaces/separators (e.g. aB9xQ3mN7kP2wL8r_96)
        if (!lower.contains(" ") && lower.matches("^[a-z0-9]{12,}(?:_[0-9]{2,4})?$")) {
            int digits = 0;
            for (int i = 0; i < lower.length(); i++) {
                if (Character.isDigit(lower.charAt(i))) digits++;
            }
            if (digits >= 3) {
                return true;
            }
        }
        return false;
    }

    private static String resolveTrueMediaExtension(String url, String formatBadge, String mimeType) {
        if ("DASH".equals(formatBadge)) return "mpd";
        if ("M3U8".equals(formatBadge)) return "m3u8";
        if ("M4A".equals(formatBadge)) return "m4a";
        if ("MP3".equals(formatBadge)) return "mp3";
        if ("AAC".equals(formatBadge)) return "aac";
        if ("OGG".equals(formatBadge)) return "ogg";
        if ("WEBM".equals(formatBadge)) return "webm";
        if ("MKV".equals(formatBadge)) return "mkv";

        String lowerMime = mimeType != null ? mimeType.toLowerCase(Locale.ROOT) : "";
        if (lowerMime.contains("mpegurl")) return "m3u8";
        if (lowerMime.contains("audio/mp4") || lowerMime.contains("x-m4a")) return "m4a";
        if (lowerMime.contains("audio/mpeg")) return "mp3";
        if (lowerMime.contains("audio/aac")) return "aac";
        if (lowerMime.contains("audio/ogg") || lowerMime.contains("audio/opus")) return "ogg";
        if (lowerMime.contains("webm")) return "webm";
        if (lowerMime.contains("matroska")) return "mkv";
        if (lowerMime.startsWith("audio/")) return "m4a";

        if (url != null) {
            String path = url.toLowerCase(Locale.ROOT);
            int q = path.indexOf('?');
            if (q >= 0) path = path.substring(0, q);
            if (path.endsWith(".m3u8")) return "m3u8";
            if (path.endsWith(".m4a")) return "m4a";
            if (path.endsWith(".mp3")) return "mp3";
            if (path.endsWith(".aac")) return "aac";
            if (path.endsWith(".ogg") || path.endsWith(".opus")) return "ogg";
            if (path.endsWith(".webm")) return "webm";
            if (path.endsWith(".mkv")) return "mkv";
        }
        return "mp4";
    }

    private static String deriveCleanMediaFilename(
        String url,
        String layer1Title,
        String quality,
        String formatBadge,
        String mimeType,
        String contentDisposition
    ) {
        String ext = resolveTrueMediaExtension(url, formatBadge, mimeType);
        boolean isAudio =
            "m4a".equals(ext) ||
            "mp3".equals(ext) ||
            "aac".equals(ext) ||
            "ogg".equals(ext) ||
            (mimeType != null && mimeType.toLowerCase(Locale.ROOT).startsWith("audio/"));

        // Layer 2: Content-Disposition header (use when server supplies a human-readable filename)
        if (contentDisposition != null && !contentDisposition.trim().isEmpty()) {
            String fromDisp = extractFilenameFromDisposition(contentDisposition, mimeType);
            if (
                fromDisp != null &&
                !fromDisp.trim().isEmpty() &&
                !fromDisp.startsWith("orvix_file_") &&
                !isObfuscatedMediaFilename(fromDisp)
            ) {
                String cleanDisp = sanitizeFilename(fromDisp.trim());
                if (!cleanDisp.toLowerCase(Locale.ROOT).matches(".*\\.[a-z0-9]{2,5}$")) {
                    cleanDisp = cleanDisp + "." + ext;
                }
                return cleanDisp;
            }
        }

        // Layer 1: Active MediaSession (Title - Artist), DOM <video>/<audio> title, og:title, or cleaned page title
        String cleanedTitle = stripSiteSuffixes(layer1Title);
        if (!cleanedTitle.isEmpty() && !isObfuscatedMediaFilename(cleanedTitle)) {
            String base = cleanedTitle.replaceAll("[\\\\/:*?\"<>|]+", " ").replaceAll("\\s+", " ").trim();
            String cleanQuality = quality != null ? quality.trim() : "";
            if (
                !cleanQuality.isEmpty() &&
                !base.toLowerCase(Locale.ROOT).contains(cleanQuality.toLowerCase(Locale.ROOT))
            ) {
                String qToken = cleanQuality.replaceAll("[\\\\/:*?\"<>|]+", "").replaceAll("\\s+", "_");
                if (base.length() > 70) {
                    base = base.substring(0, 70).trim();
                }
                base = base + "_" + qToken;
            } else if (base.length() > 84) {
                base = base.substring(0, 84).trim();
            }
            if (!base.toLowerCase(Locale.ROOT).endsWith("." + ext)) {
                base = base + "." + ext;
            }
            return sanitizeFilename(base);
        }

        // Layer 3: Meaningful URL path segment (rejecting raw numeric/obfuscated CDN IDs)
        try {
            Uri uri = Uri.parse(url);
            String lastSeg = uri.getLastPathSegment();
            if (
                lastSeg != null &&
                !lastSeg.trim().isEmpty() &&
                !isObfuscatedMediaFilename(lastSeg.trim())
            ) {
                String cleanSeg = sanitizeFilename(lastSeg.trim());
                if (!cleanSeg.toLowerCase(Locale.ROOT).endsWith("." + ext)) {
                    int dot = cleanSeg.lastIndexOf('.');
                    cleanSeg = (dot > 0 ? cleanSeg.substring(0, dot) : cleanSeg) + "." + ext;
                }
                return cleanSeg;
            }
        } catch (Exception ignored) {
            // Fall through to clean fallback name
        }

        String fallbackBase = isAudio ? "Orvix_Audio" : "Orvix_Video";
        if (quality != null && !quality.trim().isEmpty()) {
            fallbackBase = fallbackBase + "_" + quality.trim().replaceAll("\\s+", "_");
        }
        return sanitizeFilename(fallbackBase + "." + ext);
    }

    private void inspectAndRegisterMediaStream(
        final String tabId,
        final String rawVideoUrl,
        final String rawFormat,
        final String rawQuality,
        final String rawTitle,
        final String rawMime,
        final Map<String, String> requestHeaders,
        final boolean requiresContentTypeConfirm
    ) {
        if (tabId == null || rawVideoUrl == null || rawVideoUrl.isEmpty()) return;

        String lower = rawVideoUrl.toLowerCase(Locale.ROOT);
        boolean isGoogleVideo =
            lower.contains("googlevideo.com/videoplayback") ||
            lower.contains("/videoplayback?");

        String cleanUrl = isGoogleVideo ? stripRangeQueryParams(rawVideoUrl) : rawVideoUrl;
        String format = rawFormat != null ? rawFormat : "";
        String quality = rawQuality != null ? rawQuality : "";
        String mimeType = rawMime != null ? rawMime : "";
        long knownSizeBytes = -1L;
        String dedupKey = cleanUrl;

        if (isGoogleVideo) {
            try {
                Uri parsed = Uri.parse(rawVideoUrl);
                String itag = parsed.getQueryParameter("itag");
                String qMime = parsed.getQueryParameter("mime");
                String clen = parsed.getQueryParameter("clen");
                String idParam = parsed.getQueryParameter("id");

                if (clen != null && !clen.isEmpty()) {
                    try {
                        knownSizeBytes = Long.parseLong(clen.trim());
                    } catch (NumberFormatException ignored) {
                        // Ignore malformed clen
                    }
                }

                // Filter out tiny ad/tracking segments (< 100 KB) immediately when clen is present
                if (knownSizeBytes > 0 && knownSizeBytes < MIN_SNIFFED_VIDEO_BYTES) {
                    return;
                }

                if (qMime != null && !qMime.isEmpty()) {
                    mimeType = qMime;
                }
                boolean isAudio =
                    (mimeType != null && mimeType.toLowerCase(Locale.ROOT).startsWith("audio/")) ||
                    isYouTubeAudioItag(itag);

                if (quality.isEmpty()) {
                    String itagQ = guessQualityFromYouTubeItag(itag);
                    quality = !itagQ.isEmpty() ? itagQ : (isAudio ? "Audio" : "Video");
                }
                if (mimeType.isEmpty()) {
                    mimeType = isAudio ? "audio/mp4" : "video/mp4";
                }
                format = normalizeMediaFormatBadge(cleanUrl, isAudio ? "M4A" : "MP4", mimeType);
                if (idParam != null && !idParam.isEmpty() && itag != null && !itag.isEmpty()) {
                    dedupKey = "yt:" + idParam + ":" + itag;
                }
            } catch (Exception ignored) {
                // Keep cleanUrl fallback
            }
        }

        if (!requiresContentTypeConfirm) {
            format = normalizeMediaFormatBadge(cleanUrl, format, mimeType);
            if (mimeType.isEmpty()) {
                if ("M3U8".equals(format)) mimeType = "application/vnd.apple.mpegurl";
                else if ("MP3".equals(format)) mimeType = "audio/mpeg";
                else if ("M4A".equals(format)) mimeType = "audio/mp4";
                else if ("AAC".equals(format)) mimeType = "audio/aac";
                else if ("OGG".equals(format)) mimeType = "audio/ogg";
                else if ("WEBM".equals(format)) mimeType = "video/webm";
                else if ("MKV".equals(format)) mimeType = "video/x-matroska";
                else mimeType = "video/mp4";
            }
        }

        if (quality.isEmpty()) {
            quality = guessQualityFromUrl(cleanUrl);
        }

        // Layer 1 best title: JS MediaSession/DOM title -> cached active media title -> tab page title
        String resolvedLayer1Title = stripSiteSuffixes(rawTitle);
        if (resolvedLayer1Title.isEmpty()) {
            resolvedLayer1Title = stripSiteSuffixes(tabActiveMediaTitles.get(tabId));
        }
        if (resolvedLayer1Title.isEmpty()) {
            resolvedLayer1Title = stripSiteSuffixes(tabCurrentTitles.get(tabId));
        }

        final String initialFormat = format;
        final String finalQuality = quality;
        final String initialMime = mimeType;
        final String finalUrl = cleanUrl;
        final String finalDedupKey = dedupKey;
        final String finalLayer1Title = resolvedLayer1Title;
        final String capturedReferer = findHeaderCaseInsensitive(requestHeaders, "Referer");
        final String capturedUa = findHeaderCaseInsensitive(requestHeaders, "User-Agent");
        final String pageUrl = (capturedReferer != null && !capturedReferer.isEmpty())
            ? capturedReferer
            : tabCurrentUrls.getOrDefault(tabId, "");
        final String effectiveUa = (capturedUa != null && !capturedUa.trim().isEmpty())
            ? capturedUa.trim()
            : resolveUserAgentForTab(tabId);
        String cookies = CookieManager.getInstance().getCookie(finalUrl);
        if ((cookies == null || cookies.isEmpty()) && pageUrl != null && !pageUrl.isEmpty()) {
            cookies = CookieManager.getInstance().getCookie(pageUrl);
        }
        final String capturedCookies = cookies != null ? cookies : "";

        Set<String> set = tabSniffedVideos.computeIfAbsent(
            tabId,
            k -> ConcurrentHashMap.newKeySet()
        );
        Map<String, String> titleMap = tabSniffedTitles.computeIfAbsent(
            tabId,
            k -> new ConcurrentHashMap<>()
        );

        boolean isNewEntry = set.size() < 40 && set.add(finalDedupKey);
        if (!isNewEntry) {
            // Allow enriching an already-detected stream if MediaSession/DOM produced a better title
            String previousTitle = titleMap.get(finalDedupKey);
            boolean hasBetterTitle =
                !finalLayer1Title.isEmpty() &&
                !finalLayer1Title.equals(previousTitle) &&
                (previousTitle == null || previousTitle.isEmpty() || finalLayer1Title.contains(" - "));
            if (!hasBetterTitle || requiresContentTypeConfirm) {
                return;
            }
            titleMap.put(finalDedupKey, finalLayer1Title);
            String mediaType =
                (initialMime.toLowerCase(Locale.ROOT).startsWith("audio/") ||
                    "M4A".equals(initialFormat) ||
                    "MP3".equals(initialFormat) ||
                    "AAC".equals(initialFormat) ||
                    "OGG".equals(initialFormat))
                    ? "audio"
                    : "video";
            String enrichedName = deriveCleanMediaFilename(
                finalUrl,
                finalLayer1Title,
                finalQuality,
                initialFormat,
                initialMime,
                null
            );
            emitVideoDetected(
                tabId,
                finalUrl,
                pageUrl,
                finalLayer1Title,
                enrichedName,
                mediaType,
                initialFormat,
                finalQuality,
                initialMime,
                knownSizeBytes,
                pageUrl,
                effectiveUa,
                capturedCookies
            );
            return;
        }
        titleMap.put(finalDedupKey, finalLayer1Title);

        // HLS/M3U8 manifests are small text playlists — emit immediately without 100KB rejection
        if (!requiresContentTypeConfirm && "M3U8".equals(initialFormat)) {
            String filename = deriveCleanMediaFilename(
                finalUrl,
                finalLayer1Title,
                finalQuality,
                initialFormat,
                initialMime,
                null
            );
            emitVideoDetected(
                tabId,
                finalUrl,
                pageUrl,
                finalLayer1Title,
                filename,
                "video",
                initialFormat,
                finalQuality,
                initialMime,
                -1L,
                pageUrl,
                effectiveUa,
                capturedCookies
            );
            return;
        }

        // If we already know the exact size (>= 100 KB), emit immediately
        if (!requiresContentTypeConfirm && knownSizeBytes >= MIN_SNIFFED_VIDEO_BYTES) {
            String mediaType =
                (initialMime.toLowerCase(Locale.ROOT).startsWith("audio/") ||
                    "M4A".equals(initialFormat) ||
                    "MP3".equals(initialFormat) ||
                    "AAC".equals(initialFormat) ||
                    "OGG".equals(initialFormat))
                    ? "audio"
                    : "video";
            String filename = deriveCleanMediaFilename(
                finalUrl,
                finalLayer1Title,
                finalQuality,
                initialFormat,
                initialMime,
                null
            );
            emitVideoDetected(
                tabId,
                finalUrl,
                pageUrl,
                finalLayer1Title,
                filename,
                mediaType,
                initialFormat,
                finalQuality,
                initialMime,
                knownSizeBytes,
                pageUrl,
                effectiveUa,
                capturedCookies
            );
            return;
        }

        // Probe Content-Length, Content-Type & Content-Disposition asynchronously to filter < 100 KB
        ioExecutor.execute(() -> {
            MediaProbeResult probe = probeMediaMetadata(finalUrl, pageUrl, effectiveUa, capturedCookies);
            String resolvedMime = (probe.contentType != null && !probe.contentType.isEmpty())
                ? probe.contentType
                : initialMime;
            String lowerResolvedMime = resolvedMime != null ? resolvedMime.toLowerCase(Locale.ROOT) : "";

            if (requiresContentTypeConfirm) {
                boolean confirmedMedia =
                    lowerResolvedMime.startsWith("audio/") ||
                    lowerResolvedMime.startsWith("video/") ||
                    lowerResolvedMime.contains("mpegurl");
                if (!confirmedMedia) {
                    set.remove(finalDedupKey);
                    titleMap.remove(finalDedupKey);
                    return;
                }
            }

            String resolvedFormat = normalizeMediaFormatBadge(finalUrl, initialFormat, resolvedMime);
            boolean isHls = "M3U8".equals(resolvedFormat);

            if (!isHls && probe.sizeBytes > 0 && probe.sizeBytes < MIN_SNIFFED_VIDEO_BYTES) {
                set.remove(finalDedupKey);
                titleMap.remove(finalDedupKey);
                return;
            }

            String mediaType =
                (lowerResolvedMime.startsWith("audio/") ||
                    "M4A".equals(resolvedFormat) ||
                    "MP3".equals(resolvedFormat) ||
                    "AAC".equals(resolvedFormat) ||
                    "OGG".equals(resolvedFormat))
                    ? "audio"
                    : "video";

            // Re-check latest active media title in case MediaSession finished populating during probe
            String latestTitle = finalLayer1Title;
            String freshActive = stripSiteSuffixes(tabActiveMediaTitles.get(tabId));
            if (!freshActive.isEmpty() && (latestTitle.isEmpty() || freshActive.contains(" - "))) {
                latestTitle = freshActive;
            }
            if (latestTitle.isEmpty()) {
                latestTitle = stripSiteSuffixes(tabCurrentTitles.get(tabId));
            }
            if (!latestTitle.isEmpty()) {
                titleMap.put(finalDedupKey, latestTitle);
            }

            String filename = deriveCleanMediaFilename(
                finalUrl,
                latestTitle,
                finalQuality,
                resolvedFormat,
                resolvedMime,
                probe.contentDisposition
            );

            emitVideoDetected(
                tabId,
                finalUrl,
                pageUrl,
                latestTitle,
                filename,
                mediaType,
                resolvedFormat,
                finalQuality,
                resolvedMime,
                probe.sizeBytes,
                pageUrl,
                effectiveUa,
                capturedCookies
            );
        });
    }

    private MediaProbeResult probeMediaMetadata(
        String targetUrl,
        String refererUrl,
        String userAgent,
        String cookies
    ) {
        MediaProbeResult headResult = executeSingleMediaProbe(
            targetUrl,
            refererUrl,
            userAgent,
            cookies,
            true
        );
        if (headResult.sizeBytes > 0 || (headResult.contentType != null && !headResult.contentType.isEmpty())) {
            return headResult;
        }
        // Fallback for CDNs that reject HEAD (405/403): request first 2 bytes via Range GET
        return executeSingleMediaProbe(targetUrl, refererUrl, userAgent, cookies, false);
    }

    private MediaProbeResult executeSingleMediaProbe(
        String targetUrl,
        String refererUrl,
        String userAgent,
        String cookies,
        boolean useHead
    ) {
        HttpURLConnection conn = null;
        try {
            conn = (HttpURLConnection) new URL(targetUrl).openConnection();
            conn.setRequestMethod(useHead ? "HEAD" : "GET");
            conn.setConnectTimeout(5000);
            conn.setReadTimeout(5000);
            conn.setInstanceFollowRedirects(true);
            conn.setRequestProperty("Accept", "*/*");
            if (!useHead) {
                conn.setRequestProperty("Range", "bytes=0-1");
            }
            if (userAgent != null && !userAgent.isEmpty()) {
                conn.setRequestProperty("User-Agent", userAgent);
            }
            if (cookies != null && !cookies.isEmpty()) {
                conn.setRequestProperty("Cookie", cookies);
            }
            if (refererUrl != null && !refererUrl.isEmpty()) {
                conn.setRequestProperty("Referer", refererUrl);
                try {
                    Uri refUri = Uri.parse(refererUrl);
                    if (refUri.getScheme() != null && refUri.getHost() != null) {
                        conn.setRequestProperty("Origin", refUri.getScheme() + "://" + refUri.getHost());
                    }
                } catch (Exception ignored) {
                    // Ignore malformed referer
                }
            }
            int code = conn.getResponseCode();
            if (code >= 200 && code < 400) {
                long len = -1L;
                String contentRange = conn.getHeaderField("Content-Range");
                if (contentRange != null && !contentRange.isEmpty()) {
                    Matcher m = CONTENT_RANGE_TOTAL_PATTERN.matcher(contentRange);
                    if (m.find()) {
                        try {
                            len = Long.parseLong(m.group(1));
                        } catch (NumberFormatException ignored) {
                            len = -1L;
                        }
                    }
                }
                if (len <= 0 && code != 206) {
                    len = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                        ? conn.getContentLengthLong()
                        : conn.getContentLength();
                }
                String ct = conn.getContentType();
                if (ct != null) {
                    int semi = ct.indexOf(';');
                    if (semi > 0) ct = ct.substring(0, semi);
                    ct = ct.trim();
                }
                String disp = conn.getHeaderField("Content-Disposition");
                return new MediaProbeResult(len > 0 ? len : -1L, ct != null ? ct : "", disp);
            }
        } catch (Exception ignored) {
            // Optional metadata probe
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
        return new MediaProbeResult(-1L, "", null);
    }

    private void emitVideoDetected(
        String tabId,
        String url,
        String pageUrl,
        String title,
        String filename,
        String mediaType,
        String format,
        String quality,
        String mimeType,
        long sizeBytes,
        String referer,
        String userAgent,
        String cookies
    ) {
        JSObject payload = new JSObject();
        payload.put("tabId", tabId != null ? tabId : "");
        payload.put("url", url != null ? url : "");
        payload.put("pageUrl", pageUrl != null ? pageUrl : "");
        payload.put("title", title != null ? title : "");
        payload.put("filename", filename != null ? filename : "");
        payload.put("mediaType", mediaType != null ? mediaType : "video");
        payload.put("format", format != null ? format : "MP4");
        payload.put("quality", quality != null ? quality : "");
        payload.put("mimeType", mimeType != null ? mimeType : "video/mp4");
        payload.put("sizeBytes", sizeBytes);
        payload.put("referer", referer != null ? referer : "");
        payload.put("userAgent", userAgent != null ? userAgent : "");
        payload.put("cookies", cookies != null ? cookies : "");
        notifyListeners("videoDetected", payload);
    }

    private void applyDesktopWebSettings(WebView webView, boolean desktopMode) {
        if (webView == null) return;
        WebSettings settings = webView.getSettings();
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(desktopMode);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setLayoutAlgorithm(WebSettings.LayoutAlgorithm.NORMAL);
    }

    private void injectViewportMeta(WebView webView, boolean desktopMode) {
        if (webView == null) return;
        String viewport = desktopMode
            ? "width=1024, initial-scale=0.38"
            : "width=device-width, initial-scale=1.0";
        String script =
            "(function(){try{" +
            "var content='" + viewport + "';" +
            "document.querySelectorAll('meta[name=viewport]').forEach(function(e){e.remove();});" +
            "var meta=document.createElement('meta');meta.name='viewport';meta.content=content;" +
            "var head=document.head||document.getElementsByTagName('head')[0];" +
            "if(head){head.appendChild(meta);}else{var observer=new MutationObserver(function(){if(document.head){document.head.appendChild(meta);observer.disconnect();}});observer.observe(document.documentElement,{childList:true,subtree:true});}" +
            "}catch(e){}})();";
        webView.evaluateJavascript(script, null);
    }

    /**
     * Makes data tables usable on narrow mobile screens without crushing wide spreadsheets.
     * Small tables fit the viewport; genuinely wide tables get a touch-friendly horizontal
     * scroller while retaining their natural column widths. Re-applies when dynamic pages
     * add rows/columns or the device orientation changes.
     */
    private void injectResponsiveTableOptimization(WebView webView) {
        if (webView == null) return;
        String script =
            "(function(){try{" +
            "if(window.__ORVIX_TABLE_FIT__)return;window.__ORVIX_TABLE_FIT__=true;" +
            "var STYLE=' .orvix-table-scroll{display:block!important;max-width:100%!important;overflow-x:auto!important;overflow-y:hidden!important;-webkit-overflow-scrolling:touch!important;overscroll-behavior-x:contain!important;margin:8px 0!important;}'+ " +
            " 'table{max-width:100%;border-collapse:collapse;}'+ " +
            " 'th,td{overflow-wrap:anywhere;word-break:normal;}'+ " +
            " '.orvix-table-scroll table{max-width:none!important;margin:0!important;}'+ " +
            " '@media(max-width:600px){table:not(.orvix-wide-table){font-size:clamp(11px,2.8vw,14px)!important;}table:not(.orvix-wide-table) th,table:not(.orvix-wide-table) td{padding:4px 6px!important;}}';" +
            "var style=document.createElement('style');style.id='orvix-responsive-table-style';style.textContent=STYLE;(document.head||document.documentElement).appendChild(style);" +
            "function fitTables(){var tables=document.querySelectorAll('table');for(var i=0;i<tables.length;i++){" +
            "var t=tables[i];if(!t||!t.isConnected)continue;" +
            "var parent=t.parentElement;" +
            "if(!parent||!parent.classList.contains('orvix-table-scroll')){" +
            "var wrap=document.createElement('div');wrap.className='orvix-table-scroll';" +
            "if(parent){parent.insertBefore(wrap,t);wrap.appendChild(t);}else{continue;}" +
            "}" +
            "var box=t.parentElement;var available=Math.max(240,(box.clientWidth||document.documentElement.clientWidth||window.innerWidth)-2);" +
            "t.classList.remove('orvix-wide-table');" +
            "t.style.width='auto';t.style.minWidth='0';" +
            "var natural=Math.max(t.scrollWidth,t.getBoundingClientRect().width);" +
            "var columns=t.rows&&t.rows.length?t.rows[0].cells.length:0;" +
            "if(columns>0&&columns<=5&&natural<=available*1.35){t.style.width='100%';t.style.tableLayout='auto';}" +
            "else if(natural>available*1.05||columns>5){t.classList.add('orvix-wide-table');t.style.width='max-content';t.style.minWidth='100%';}" +
            "else{t.style.width='100%';}" +
            "box.style.overflowX='auto';box.style.maxWidth='100%';" +
            "}}}" +
            "var scheduled=false;function schedule(){if(scheduled)return;scheduled=true;requestAnimationFrame(function(){scheduled=false;fitTables();});}" +
            "if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',schedule,{once:true});else schedule();" +
            "if(window.MutationObserver){var mo=new MutationObserver(schedule);mo.observe(document.documentElement,{childList:true,subtree:true});}" +
            "window.addEventListener('resize',schedule,{passive:true});window.addEventListener('orientationchange',schedule,{passive:true});" +
            "}catch(e){}})();";
        webView.evaluateJavascript(script, null);
    }

    private String resolveUserAgentForTab(String tabId) {
        if (tabId != null) {
            Boolean tabOverride = tabDesktopModes.get(tabId);
            if (tabOverride != null) {
                if (tabOverride) return DESKTOP_CHROME_UA;
                // A per-tab mobile override must not inherit a global desktop UA,
                // but should still respect an explicitly selected custom/mobile UA.
                if (activeUserAgent != null &&
                    !activeUserAgent.isEmpty() &&
                    !DESKTOP_CHROME_UA.equals(activeUserAgent)) {
                    return activeUserAgent;
                }
                return DEFAULT_MOBILE_UA;
            }
        }
        if (desktopMode) {
            return DESKTOP_CHROME_UA;
        }
        return (activeUserAgent != null && !activeUserAgent.isEmpty())
            ? activeUserAgent
            : DEFAULT_MOBILE_UA;
    }

    /**
     * Last-resort platform downloader used only when Android refuses to start
     * OrvixDownloadService. Keeps authentication headers and writes to Downloads.
     */
    private long enqueuePlatformDownloadFallback(
        String url,
        String filename,
        String mimeType,
        String userAgent,
        String cookies,
        String referer
    ) throws Exception {
        DownloadManager manager = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        if (manager == null) throw new IllegalStateException("Android DownloadManager unavailable");
        DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
        request.setTitle(filename);
        request.setDescription("Downloading with Orvix Browser");
        request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
        request.setAllowedOverMetered(true);
        request.setAllowedOverRoaming(true);
        if (mimeType != null && !mimeType.trim().isEmpty()) request.setMimeType(mimeType.trim());
        if (userAgent != null && !userAgent.trim().isEmpty()) request.addRequestHeader("User-Agent", userAgent.trim());
        if (cookies != null && !cookies.trim().isEmpty()) request.addRequestHeader("Cookie", cookies.trim());
        if (referer != null && !referer.trim().isEmpty()) request.addRequestHeader("Referer", referer.trim());
        request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
        return manager.enqueue(request);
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
        enqueueNativeDownload(
            tabId,
            providedDownloadId,
            url,
            userAgent,
            contentDisposition,
            mimetype,
            refererUrl,
            contentLength,
            null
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
        final long contentLength,
        final String explicitCookies
    ) {
        enqueueNativeDownload(
            tabId, providedDownloadId, url, userAgent, contentDisposition,
            mimetype, refererUrl, contentLength, explicitCookies, false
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
        final long contentLength,
        final String explicitCookies,
        final boolean startImmediately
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

        // Collect session cookies (captured stream cookies > CookieManager for download host > referring page host)
        String cookies = (explicitCookies != null && !explicitCookies.trim().isEmpty())
            ? explicitCookies.trim()
            : null;
        if (cookies == null || cookies.isEmpty()) {
            CookieManager cookieManager = CookieManager.getInstance();
            cookies = cookieManager.getCookie(trimmedUrl);
            if ((cookies == null || cookies.isEmpty()) && refererUrl != null && !refererUrl.isEmpty()) {
                cookies = cookieManager.getCookie(refererUrl);
            }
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

        if (!startImmediately) {
            JSObject request = new JSObject();
            request.put("id", downloadId);
            request.put("tabId", tabId != null ? tabId : "");
            request.put("url", trimmedUrl);
            request.put("filename", filename);
            request.put("mimetype", resolvedMime);
            request.put("contentLength", contentLength);
            request.put("nativeHandled", false);
            request.put("referer", effectiveReferer);
            request.put("userAgent", effectiveUa);
            request.put("cookies", cookies != null ? cookies : "");
            notifyListeners("downloadRequested", request);
            return;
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

        boolean serviceStarted = false;
        try {
            ContextCompat.startForegroundService(getContext(), serviceIntent);
            serviceStarted = true;
        } catch (Exception startErr) {
            // startService() is not a valid fallback for foreground services on Android 8+.
            // Use the platform DownloadManager instead of silently losing the download.
            try {
                long platformId = enqueuePlatformDownloadFallback(
                    trimmedUrl, filename, resolvedMime, effectiveUa, cookies, effectiveReferer
                );
                serviceStarted = platformId >= 0;
                if (serviceStarted) {
                    showNativeToast("Downloading with Android Download Manager");
                }
            } catch (Exception fallbackErr) {
                showNativeToast("Download failed to start: " +
                    (fallbackErr.getMessage() != null ? fallbackErr.getMessage() : startErr.getMessage()));
                dispatchDownloadProgress(
                    downloadId, trimmedUrl, filename, resolvedMime, "failed", 0L,
                    contentLength, 0L, 0
                );
                return;
            }
        }

        if (!serviceStarted) {
            dispatchDownloadProgress(downloadId, trimmedUrl, filename, resolvedMime, "failed", 0L, contentLength, 0L, 0);
            return;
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

    /**
     * Registers ANTI_ADBLOCK_DOCUMENT_START_JS and IMAGE_DRAG_HELPER_JS at true document-start
     * via AndroidX WebViewCompat when available at runtime, so ad-global spoofs, bait-element
     * shims, and 300ms image drag detection are active before any page script executes.
     */
    private void attachDocumentStartAntiAdblockShim(WebView webView) {
        if (webView == null) return;
        try {
            Class<?> featureClass = Class.forName("androidx.webkit.WebViewFeature");
            java.lang.reflect.Method isSupported = featureClass.getMethod(
                "isFeatureSupported",
                String.class
            );
            Object supported = isSupported.invoke(null, "DOCUMENT_START_SCRIPT");
            if (Boolean.TRUE.equals(supported)) {
                Class<?> compatClass = Class.forName("androidx.webkit.WebViewCompat");
                java.lang.reflect.Method addDocStart = compatClass.getMethod(
                    "addDocumentStartJavaScript",
                    WebView.class,
                    String.class,
                    Set.class
                );
                addDocStart.invoke(
                    null,
                    webView,
                    ANTI_ADBLOCK_DOCUMENT_START_JS,
                    Collections.singleton("*")
                );
                addDocStart.invoke(
                    null,
                    webView,
                    IMAGE_DRAG_HELPER_JS,
                    Collections.singleton("*")
                );
                // Install the YouTube player-data filter before page scripts can consume player JSON.
                addDocStart.invoke(
                    null,
                    webView,
                    YOUTUBE_PLAYER_FILTER_DOCUMENT_START_JS,
                    Collections.singleton("*")
                );
            }
        } catch (Throwable ignored) {
            // Fallback: onPageStarted & injectActiveScripts also evaluate both helpers
        }
    }

    /**
     * Returns a clean HTTP 200 OK empty stub with matching MIME type (especially
     * `application/javascript` for blocked ad-network `.js` scripts like googlesyndication,
     * doubleclick, adsterra, popads) so `<script onload>` succeeds without firing `onerror`
     * anti-adblock locks.
     */
    private WebResourceResponse buildBlockedStubResponse(
        String reqUrl,
        Map<String, String> reqHeaders
    ) {
        String lowerUrl = reqUrl != null ? reqUrl.toLowerCase(Locale.ROOT) : "";
        String pathOnly = lowerUrl;
        int qIdx = pathOnly.indexOf('?');
        if (qIdx >= 0) pathOnly = pathOnly.substring(0, qIdx);
        int hashIdx = pathOnly.indexOf('#');
        if (hashIdx >= 0) pathOnly = pathOnly.substring(0, hashIdx);

        String secFetchDest = "";
        String accept = "";
        if (reqHeaders != null) {
            for (Map.Entry<String, String> entry : reqHeaders.entrySet()) {
                if (entry.getKey() == null || entry.getValue() == null) continue;
                String k = entry.getKey().toLowerCase(Locale.ROOT);
                if ("sec-fetch-dest".equals(k)) {
                    secFetchDest = entry.getValue().toLowerCase(Locale.ROOT);
                } else if ("accept".equals(k)) {
                    accept = entry.getValue().toLowerCase(Locale.ROOT);
                }
            }
        }

        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Cache-Control", "no-store");

        if ("style".equals(secFetchDest) || pathOnly.endsWith(".css")) {
            headers.put("Content-Type", "text/css; charset=utf-8");
            return new WebResourceResponse(
                "text/css",
                "utf-8",
                200,
                "OK",
                headers,
                new ByteArrayInputStream(new byte[0])
            );
        }

        if (
            "image".equals(secFetchDest) ||
            pathOnly.endsWith(".gif") ||
            pathOnly.endsWith(".png") ||
            pathOnly.endsWith(".jpg") ||
            pathOnly.endsWith(".jpeg") ||
            pathOnly.endsWith(".webp") ||
            pathOnly.endsWith(".svg") ||
            pathOnly.endsWith(".ico")
        ) {
            headers.put("Content-Type", "image/gif");
            return new WebResourceResponse(
                "image/gif",
                null,
                200,
                "OK",
                headers,
                new ByteArrayInputStream(EMPTY_GIF_BYTES)
            );
        }

        boolean isScript =
            "script".equals(secFetchDest) ||
            pathOnly.endsWith(".js") ||
            pathOnly.endsWith(".mjs") ||
            accept.contains("javascript") ||
            lowerUrl.contains("googlesyndication") ||
            lowerUrl.contains("doubleclick") ||
            lowerUrl.contains("adsterra") ||
            lowerUrl.contains("popads") ||
            lowerUrl.contains("popcash") ||
            lowerUrl.contains("propeller") ||
            lowerUrl.contains("monetag") ||
            lowerUrl.contains("hilltopads") ||
            lowerUrl.contains("exoclick") ||
            lowerUrl.contains("admaven") ||
            lowerUrl.contains("clickadu") ||
            lowerUrl.contains("adcash") ||
            lowerUrl.contains("taboola") ||
            lowerUrl.contains("outbrain") ||
            lowerUrl.contains("mgid") ||
            lowerUrl.contains("adsbygoogle") ||
            lowerUrl.contains("/pagead/") ||
            lowerUrl.contains("pubads") ||
            lowerUrl.contains("prebid") ||
            lowerUrl.contains("gtag/js") ||
            lowerUrl.contains("gtm.js") ||
            lowerUrl.contains("invoke.js");

        if (isScript) {
            headers.put("Content-Type", "application/javascript; charset=utf-8");
            return new WebResourceResponse(
                "application/javascript",
                "utf-8",
                200,
                "OK",
                headers,
                new ByteArrayInputStream(new byte[0])
            );
        }

        if (
            "iframe".equals(secFetchDest) ||
            "document".equals(secFetchDest) ||
            pathOnly.endsWith(".html") ||
            pathOnly.endsWith(".htm")
        ) {
            headers.put("Content-Type", "text/html; charset=utf-8");
            return new WebResourceResponse(
                "text/html",
                "utf-8",
                200,
                "OK",
                headers,
                new ByteArrayInputStream(
                    "<!doctype html><html><head></head><body></body></html>".getBytes(
                        StandardCharsets.UTF_8
                    )
                )
            );
        }

        if (pathOnly.endsWith(".json") || accept.contains("application/json")) {
            headers.put("Content-Type", "application/json; charset=utf-8");
            return new WebResourceResponse(
                "application/json",
                "utf-8",
                200,
                "OK",
                headers,
                new ByteArrayInputStream("{}".getBytes(StandardCharsets.UTF_8))
            );
        }

        headers.put("Content-Type", "text/plain; charset=utf-8");
        return new WebResourceResponse(
            "text/plain",
            "utf-8",
            200,
            "OK",
            headers,
            new ByteArrayInputStream(new byte[0])
        );
    }

    private void injectActiveScripts(String tabId, WebView view) {
        if (view == null) return;

        String activeUrl = tabCurrentUrls.get(tabId);
        if (adBlockEnabled && activeUrl != null && isYouTubeHost(Uri.parse(activeUrl).getHost())) {
            view.evaluateJavascript(YOUTUBE_PLAYER_FILTER_DOCUMENT_START_JS, null);
            view.evaluateJavascript(YOUTUBE_AD_CLEANER_JS, null);
        }

        // Always attach lightweight blob:/data: anchor download bridge, SPA scroll helper, and image drag detector on every page
        view.evaluateJavascript(BLOB_DOWNLOAD_HELPER_JS, null);
        view.evaluateJavascript(SCROLL_DIRECTION_HELPER_JS, null);
        view.evaluateJavascript(IMAGE_DRAG_HELPER_JS, null);

        // Attach Smart Video Sniffer DOM/Media observer when enabled
        if (streamSnifferEnabled) {
            view.evaluateJavascript(VIDEO_SNIFFER_HELPER_JS, null);
        }

        String pageHost = tabCurrentHosts.get(tabId);
        boolean isWhitelisted = pageHost != null && isHostInSet(pageHost, whitelistedDomains);

        if (adBlockEnabled && !isWhitelisted) {
            // Ensure Anti-Adblock Bypass shim is active even if document-start hook was unavailable
            view.evaluateJavascript(ANTI_ADBLOCK_DOCUMENT_START_JS, null);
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
                "(function(){var s=document.getElementById('orvix-shield-css');if(s)s.remove();var b=document.getElementById('orvix-bait-shim-css');if(b)b.remove();})();",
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

    private boolean hasRecentUserGesture(String tabId, boolean webViewGesture) {
        if (webViewGesture) return true;
        if (tabId == null) return false;
        Long lastTouch = tabLastUserTouchAt.get(tabId);
        return lastTouch != null && (System.currentTimeMillis() - lastTouch) <= USER_GESTURE_WINDOW_MS;
    }

    private boolean hasRecentDownloadGesture(String tabId, boolean webViewGesture) {
        if (webViewGesture) return true;
        if (tabId == null) return false;
        Long lastTouch = tabLastUserTouchAt.get(tabId);
        return lastTouch != null &&
            (System.currentTimeMillis() - lastTouch) <= DOWNLOAD_POPUP_GESTURE_WINDOW_MS;
    }

    private static boolean isDownloadFriendlyHost(String host) {
        if (host == null || host.trim().isEmpty()) return false;
        String lower = host.toLowerCase(Locale.ROOT);
        String[] suffixes = {
            "workers.dev", "r2.dev", "googleusercontent.com", "pixeldrain.com",
            "vglist.lol", "nexdrive.beer", "hubcloud", "gdflix"
        };
        for (String suffix : suffixes) {
            if (lower.equals(suffix) || lower.endsWith("." + suffix) ||
                (lower.contains(suffix) && (suffix.equals("hubcloud") || suffix.equals("gdflix")))) {
                return true;
            }
        }
        return false;
    }

    /**
     * YouTube serves several ad and ad-measurement requests from youtube.com itself.
     * The generic same-site exemption intentionally preserves first-party app scripts,
     * but must not exempt these known ad-only endpoints. Do not block googlevideo
     * videoplayback URLs here: those can be the actual video/audio stream.
     */
    private boolean isYouTubeHost(String host) {
        if (host == null) return false;
        String h = host.toLowerCase(Locale.ROOT);
        return h.equals("youtube.com") || h.endsWith(".youtube.com");
    }

    private boolean isKnownYouTubeAdNetworkRequest(String url) {
        if (url == null) return false;
        try {
            Uri uri = Uri.parse(url);
            String host = uri.getHost();
            if (host == null) return false;
            String h = host.toLowerCase(Locale.ROOT);
            if (h.equals("doubleclick.net") || h.endsWith(".doubleclick.net") ||
                h.equals("googlesyndication.com") || h.endsWith(".googlesyndication.com") ||
                h.equals("googleadservices.com") || h.endsWith(".googleadservices.com")) return true;

            return false;
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean isYouTubeAdRequest(String url, String pageHost) {
        if (url == null || pageHost == null) return false;
        String page = pageHost.toLowerCase(Locale.ROOT);
        if (!(page.equals("youtube.com") || page.endsWith(".youtube.com"))) return false;
        try {
            Uri uri = Uri.parse(url);
            String host = uri.getHost();
            if (host == null) return false;
            String h = host.toLowerCase(Locale.ROOT);
            String path = uri.getPath() != null ? uri.getPath().toLowerCase(Locale.ROOT) : "";
            if (!(h.equals("youtube.com") || h.endsWith(".youtube.com"))) return false;
            return isKnownYouTubeAdNetworkRequest(url) || path.startsWith("/pagead/") ||
                path.equals("/ptracking") ||
                path.startsWith("/ptracking/") ||
                path.equals("/api/stats/ads") ||
                path.startsWith("/api/stats/ads/") ||
                path.equals("/get_midroll_info") ||
                path.startsWith("/get_midroll_info/");
        } catch (Exception ignored) {
            return false;
        }
    }

    private boolean isAdOrPopunderUrl(String url, String pageHost) {
        if (url == null || url.trim().isEmpty()) return false;
        try {
            Uri parsed = Uri.parse(url.trim());
            String targetHost = parsed.getHost();
            if (targetHost != null && pageHost != null && isSameSiteHost(targetHost, pageHost)) {
                return false;
            }
            if (isDownloadFriendlyHost(targetHost)) return false;
            if (
                targetHost != null &&
                (isHostInSet(targetHost, blockedDomains) ||
                    isHostInSet(targetHost, redirectDomains) ||
                    SUSPICIOUS_HOST_KEYWORD_PATTERN.matcher(targetHost).find())
            ) {
                return true;
            }
            if (matchesUrlToken(url)) {
                return true;
            }
            if (SUSPICIOUS_REDIRECT_URL_PATTERN.matcher(url).find()) {
                return true;
            }
        } catch (Exception ignored) {
            return false;
        }
        return false;
    }

    private static boolean isPlayStoreOrAppStoreUrl(String url) {
        if (url == null || url.isEmpty()) return false;
        String lower = url.toLowerCase(Locale.ROOT);
        return (
            lower.contains("play.google.com/store/apps") ||
            lower.contains("market.android.com/") ||
            lower.contains("apps.apple.com/")
        );
    }

    private boolean hasExternalAppUserGesture(String tabId, boolean webViewGesture) {
        if (webViewGesture) return true;
        if (tabId == null) return false;
        Long lastTouch = tabLastUserTouchAt.get(tabId);
        return (
            lastTouch != null &&
            (System.currentTimeMillis() - lastTouch) <= EXTERNAL_APP_GESTURE_WINDOW_MS
        );
    }

    private boolean isBlockedExternalPackage(String packageName) {
        if (packageName == null || packageName.trim().isEmpty()) return false;
        String lowerPkg = packageName.trim().toLowerCase(Locale.ROOT);
        if (BLOCKED_EXTERNAL_PACKAGE_PATTERN.matcher(lowerPkg).find()) {
            return true;
        }
        return isHostInSet(lowerPkg, blockedDomains) || isHostInSet(lowerPkg, redirectDomains);
    }

    private boolean isBlockedExternalAppUrl(String rawUrl, Intent parsedIntent, String pageHost) {
        if (rawUrl == null || rawUrl.trim().isEmpty()) return true;
        String lowerRaw = rawUrl.toLowerCase(Locale.ROOT);
        if (parsedIntent != null) {
            if (isBlockedExternalPackage(parsedIntent.getPackage())) {
                return true;
            }
            String dataStr = parsedIntent.getDataString();
            if (dataStr != null && !dataStr.isEmpty()) {
                String lowerData = dataStr.toLowerCase(Locale.ROOT);
                if (
                    (lowerData.startsWith("http://") || lowerData.startsWith("https://")) &&
                    isAdOrPopunderUrl(dataStr, pageHost)
                ) {
                    return true;
                }
            }
        }
        try {
            Uri uri = Uri.parse(rawUrl.trim());
            if ("market".equalsIgnoreCase(uri.getScheme())) {
                String marketId = uri.getQueryParameter("id");
                if (isBlockedExternalPackage(marketId)) {
                    return true;
                }
            }
        } catch (Exception ignored) {
            // Fall through to raw pattern checks
        }
        int pkgIdx = lowerRaw.indexOf(";package=");
        if (pkgIdx >= 0) {
            int endIdx = lowerRaw.indexOf(';', pkgIdx + 9);
            String pkgToken = endIdx > pkgIdx + 9
                ? lowerRaw.substring(pkgIdx + 9, endIdx)
                : lowerRaw.substring(pkgIdx + 9);
            if (isBlockedExternalPackage(pkgToken)) {
                return true;
            }
        }
        return isAdOrPopunderUrl(rawUrl, pageHost);
    }

    private static String getFriendlyExternalAppLabel(String scheme) {
        if (scheme == null || scheme.isEmpty()) return "this";
        switch (scheme.toLowerCase(Locale.ROOT)) {
            case "tg":
                return "Telegram";
            case "whatsapp":
                return "WhatsApp";
            case "upi":
                return "UPI";
            case "mailto":
                return "email";
            case "tel":
                return "phone";
            case "market":
                return "Play Store";
            case "intent":
                return "this app";
            default:
                return scheme.toUpperCase(Locale.ROOT);
        }
    }

    private void showNoAppInstalledToast(final String scheme) {
        final Context ctx = getContext();
        if (ctx == null) return;
        final String label = getFriendlyExternalAppLabel(scheme);
        final String message = "this".equals(label) || "this app".equals(label)
            ? "No installed app found to open this link"
            : "No installed app found to open " + label + " link";
        mainHandler.post(() -> Toast.makeText(ctx, message, Toast.LENGTH_SHORT).show());
    }

    /**
     * Smart External App Link Handler:
     * - Allows non-HTTP schemes (tg://, intent://, upi://, whatsapp://, mailto:, tel:, etc.)
     *   ONLY when triggered by a genuine user tap (hasGesture or touch within 1000ms) and not
     *   targeting blocked ad/casino/popunder packages.
     * - Parses intent:// safely via Intent.parseUri(URI_INTENT_SCHEME), strips unsafe flags and
     *   explicit internal components, and falls back to browser_fallback_url in the WebView when
     *   the target app is not installed (without auto-redirecting to Play Store).
     * - Launches custom schemes via ACTION_VIEW inside a safe try-catch and returns true so the
     *   WebView never displays net::ERR_UNKNOWN_URL_SCHEME.
     */
    private boolean handleExternalAppScheme(
        final WebView view,
        final String tabId,
        final String urlStr,
        final String pageHost,
        final boolean webViewGesture
    ) {
        if (urlStr == null || urlStr.trim().isEmpty()) return true;
        final String trimmed = urlStr.trim();
        Uri uri;
        try {
            uri = Uri.parse(trimmed);
        } catch (Exception ignored) {
            return true;
        }
        String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.ROOT) : "";
        if (scheme.isEmpty() || "about".equals(scheme) || "javascript".equals(scheme)) {
            return false;
        }
        // Never allow untrusted web pages to launch local file:// or content:// URIs externally
        if ("file".equals(scheme) || "content".equals(scheme)) {
            return true;
        }

        boolean userInitiated = hasExternalAppUserGesture(tabId, webViewGesture);
        if (!userInitiated) {
            // Silently block automatic background script redirects (intent://, market://, etc.)
            emitShieldBlocked(tabId, "redirect", trimmed);
            return true;
        }

        Context ctx = getContext();
        if (ctx == null) return true;
        String ownPackage = ctx.getPackageName();

        if ("intent".equals(scheme)) {
            Intent intent;
            try {
                intent = Intent.parseUri(trimmed, Intent.URI_INTENT_SCHEME);
            } catch (Exception ignored) {
                showNoAppInstalledToast(scheme);
                return true;
            }
            if (intent == null) return true;

            // Harden parsed intent against component/selector redirection, unsafe inner schemes/actions,
            // and URI permission leaks
            Uri intentData = intent.getData();
            String innerScheme = (intentData != null && intentData.getScheme() != null)
                ? intentData.getScheme().toLowerCase(Locale.ROOT)
                : "";
            if ("file".equals(innerScheme) || "content".equals(innerScheme)) {
                return true;
            }
            String intentAction = intent.getAction();
            if (
                intentAction != null &&
                !Intent.ACTION_VIEW.equals(intentAction) &&
                !Intent.ACTION_DIAL.equals(intentAction) &&
                !Intent.ACTION_SENDTO.equals(intentAction)
            ) {
                intent.setAction(Intent.ACTION_VIEW);
            }
            intent.addCategory(Intent.CATEGORY_BROWSABLE);
            intent.setComponent(null);
            intent.setSelector(null);
            intent.setFlags(
                (intent.getFlags() &
                    ~(Intent.FLAG_GRANT_READ_URI_PERMISSION |
                        Intent.FLAG_GRANT_WRITE_URI_PERMISSION |
                        Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION |
                        Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)) |
                Intent.FLAG_ACTIVITY_NEW_TASK
            );

            String targetPkg = intent.getPackage();
            if (targetPkg != null && targetPkg.equalsIgnoreCase(ownPackage)) {
                return true;
            }
            if (isBlockedExternalAppUrl(trimmed, intent, pageHost)) {
                emitShieldBlocked(tabId, "redirect", trimmed);
                return true;
            }

            try {
                ctx.startActivity(intent);
                return true;
            } catch (ActivityNotFoundException notFound) {
                String fallbackUrl = intent.getStringExtra("browser_fallback_url");
                if (fallbackUrl != null && !fallbackUrl.trim().isEmpty()) {
                    final String cleanFallback = fallbackUrl.trim();
                    String lowerFallback = cleanFallback.toLowerCase(Locale.ROOT);
                    if (
                        (lowerFallback.startsWith("http://") ||
                            lowerFallback.startsWith("https://")) &&
                        !isAdOrPopunderUrl(cleanFallback, pageHost) &&
                        (!isPlayStoreOrAppStoreUrl(cleanFallback) ||
                            "com.android.vending".equalsIgnoreCase(targetPkg))
                    ) {
                        if (view != null) {
                            mainHandler.post(() -> view.loadUrl(cleanFallback));
                        }
                        return true;
                    }
                    if (isAdOrPopunderUrl(cleanFallback, pageHost)) {
                        emitShieldBlocked(tabId, "redirect", cleanFallback);
                        return true;
                    }
                }
                // Do not auto-redirect to Play Store unless explicitly requested; inform user cleanly
                showNoAppInstalledToast(scheme);
                return true;
            } catch (Exception ignored) {
                showNoAppInstalledToast(scheme);
                return true;
            }
        }

        if (isBlockedExternalAppUrl(trimmed, null, pageHost)) {
            emitShieldBlocked(tabId, "redirect", trimmed);
            return true;
        }

        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.setComponent(null);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
        } catch (ActivityNotFoundException notFound) {
            showNoAppInstalledToast(scheme);
        } catch (Exception ignored) {
            showNoAppInstalledToast(scheme);
        }
        return true;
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
        resetTabScrollHideState(tabId, false);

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
            if (!visible) {
                clearActiveImageDragOnUiThread(true);
            }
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
        tabCurrentTitles.remove(tabId);
        tabActiveMediaTitles.remove(tabId);
        tabDesktopModes.remove(tabId);
        tabSniffedVideos.remove(tabId);
        tabSniffedTitles.remove(tabId);
        tabLastUserTouchAt.remove(tabId);
        tabNavigationSeq.remove(tabId);
        tabScrollStates.remove(tabId);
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
        if (tabId.equals(activeImageDragTabId)) {
            clearActiveImageDragOnUiThread(true);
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
                applyDesktopWebSettings(wv, Boolean.TRUE.equals(tabDesktopModes.get(entry.getKey())));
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
                applyDesktopWebSettings(wv, enabled);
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
    public void clearDetectedMedia(PluginCall call) {
        final String tabId = call.getString("tabId", activeTabId);
        if (tabId != null && !tabId.isEmpty()) {
            tabSniffedVideos.remove(tabId);
            tabSniffedTitles.remove(tabId);
        }
        call.resolve();
    }

    @PluginMethod
    public void removeDetectedMedia(PluginCall call) {
        final String tabId = call.getString("tabId", activeTabId);
        final String url = call.getString("url", "");
        if (tabId != null && !tabId.isEmpty() && url != null && !url.isEmpty()) {
            Set<String> set = tabSniffedVideos.get(tabId);
            if (set != null) {
                set.remove(url);
            }
            Map<String, String> titles = tabSniffedTitles.get(tabId);
            if (titles != null) {
                titles.remove(url);
            }
        }
        call.resolve();
    }


    /**
     * Export an unencrypted MPEG-DASH presentation to a single MP4 file.
     * Media3 selects the available audio/video representations and muxes them
     * into one output. DRM-protected sources are intentionally not exported.
     */
    @UnstableApi
    @PluginMethod
    public void mergeDashToMp4(PluginCall call) {
        final String sourceUrl = call.getString("url", "").trim();
        final String requestedName = call.getString("filename", "orvix_dash_export.mp4");
        final String referer = call.getString("referer", "").trim();
        final String userAgent = call.getString("userAgent", "").trim();
        final String cookies = call.getString("cookies", "").trim();
        if (!(sourceUrl.startsWith("https://") || sourceUrl.startsWith("http://"))) {
            call.reject("A valid HTTP(S) DASH manifest URL is required");
            return;
        }
        if (sourceUrl.toLowerCase(Locale.ROOT).contains(".m3u8")) {
            call.reject("This export action requires an MPEG-DASH MPD manifest");
            return;
        }

        final String safeName = sanitizeFilename(requestedName);
        final String outputName = (safeName.toLowerCase(Locale.ROOT).endsWith(".mp4")
            ? safeName
            : safeName + ".mp4");
        final File tempFile = new File(
            getContext().getCacheDir(),
            "orvix_dash_export_" + System.currentTimeMillis() + ".mp4"
        );

        getActivity().runOnUiThread(() -> {
            try {
                MediaItem mediaItem = new MediaItem.Builder()
                    .setUri(sourceUrl)
                    .setMimeType("application/dash+xml")
                    .build();
                EditedMediaItem editedItem = new EditedMediaItem.Builder(mediaItem).build();
                EditedMediaItemSequence sequence =
                    new EditedMediaItemSequence(editedItem);
                Composition composition = new Composition.Builder(sequence).build();

                Map<String, String> requestHeaders = new HashMap<>();
                if (!referer.isEmpty() && !referer.contains("\r") && !referer.contains("\n")) {
                    requestHeaders.put("Referer", referer);
                    try {
                        Uri refererUri = Uri.parse(referer);
                        String origin = refererUri.getScheme() + "://" + refererUri.getAuthority();
                        if (origin.startsWith("http://") || origin.startsWith("https://")) {
                            requestHeaders.put("Origin", origin);
                        }
                    } catch (Exception ignored) {
                        // Referer remains usable even if Origin cannot be derived.
                    }
                }
                if (!cookies.isEmpty() && !cookies.contains("\r") && !cookies.contains("\n")) {
                    requestHeaders.put("Cookie", cookies);
                }
                DefaultHttpDataSource.Factory httpDataSourceFactory =
                    new DefaultHttpDataSource.Factory()
                        .setAllowCrossProtocolRedirects(true)
                        .setDefaultRequestProperties(requestHeaders);
                if (!userAgent.isEmpty() && !userAgent.contains("\r") && !userAgent.contains("\n")) {
                    httpDataSourceFactory.setUserAgent(userAgent);
                }
                DefaultMediaSourceFactory mediaSourceFactory =
                    new DefaultMediaSourceFactory(getContext())
                        .setDataSourceFactory(httpDataSourceFactory);

                Transformer transformer = new Transformer.Builder(getContext())
                    .setAssetLoaderFactory(new ExoPlayerAssetLoader.Factory(
                        getContext(),
                        new DefaultDecoderFactory(getContext()),
                        Clock.DEFAULT,
                        mediaSourceFactory
                    ))
                    .addListener(new Transformer.Listener() {
                        @Override
                        public void onCompleted(Composition completedComposition, ExportResult exportResult) {
                            ioExecutor.execute(() -> {
                                try {
                                    if (!tempFile.exists() || tempFile.length() <= 0) {
                                        call.reject("MP4 export produced an empty file");
                                        return;
                                    }
                                    String savedUri = publishOrvixMp4(tempFile, outputName);
                                    if (savedUri == null || savedUri.isEmpty()) {
                                        call.reject("Could not save the exported MP4");
                                        return;
                                    }
                                    JSObject result = new JSObject();
                                    result.put("success", true);
                                    result.put("filename", outputName);
                                    result.put("uri", savedUri);
                                    result.put("sizeBytes", tempFile.length());
                                    call.resolve(result);
                                } catch (Exception e) {
                                    call.reject("Could not publish the exported MP4: " + e.getMessage());
                                } finally {
                                    if (tempFile.exists()) tempFile.delete();
                                }
                            });
                        }

                        @Override
                        public void onError(
                            Composition failedComposition,
                            ExportResult exportResult,
                            ExportException exportException
                        ) {
                            if (tempFile.exists()) tempFile.delete();
                            String message = exportException != null
                                ? exportException.getMessage()
                                : "Unsupported or protected DASH stream";
                            call.reject("DASH MP4 export failed: " + message);
                        }
                    })
                    .build();

                transformer.start(composition, tempFile.getAbsolutePath());
            } catch (Exception e) {
                if (tempFile.exists()) tempFile.delete();
                call.reject("Could not start DASH MP4 export: " + e.getMessage());
            }
        });
    }

    private String publishOrvixMp4(File source, String filename) throws Exception {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, filename);
            values.put(MediaStore.MediaColumns.MIME_TYPE, "video/mp4");
            values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Orvix");
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri collection = MediaStore.Downloads.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
            Uri destination = getContext().getContentResolver().insert(collection, values);
            if (destination == null) return null;
            try (
                InputStream input = new FileInputStream(source);
                OutputStream output = getContext().getContentResolver().openOutputStream(destination)
            ) {
                if (output == null) throw new IllegalStateException("Download destination is unavailable");
                byte[] buffer = new byte[64 * 1024];
                int count;
                while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
                output.flush();
            } catch (Exception e) {
                getContext().getContentResolver().delete(destination, null, null);
                throw e;
            }
            ContentValues ready = new ContentValues();
            ready.put(MediaStore.MediaColumns.IS_PENDING, 0);
            getContext().getContentResolver().update(destination, ready, null, null);
            return destination.toString();
        }

        @SuppressWarnings("deprecation")
        File downloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
        File folder = new File(downloads, "Orvix");
        if (!folder.exists() && !folder.mkdirs()) return null;
        File destination = new File(folder, filename);
        try (InputStream input = new FileInputStream(source); OutputStream output = new FileOutputStream(destination)) {
            byte[] buffer = new byte[64 * 1024];
            int count;
            while ((count = input.read(buffer)) != -1) output.write(buffer, 0, count);
            output.flush();
        }
        MediaScannerConnection.scanFile(getContext(), new String[] { destination.getAbsolutePath() },
            new String[] { "video/mp4" }, null);
        return Uri.fromFile(destination).toString();
    }

    @PluginMethod
    public void createPreviewProxyUrl(PluginCall call) {
        final String url = call.getString("url", "");
        if (url == null || url.trim().isEmpty()) {
            call.reject("URL is required");
            return;
        }
        final String referer = call.getString("referer", "");
        final String providedUa = call.getString("userAgent", "");
        final String cookies = call.getString("cookies", "");
        final String mimeType = call.getString("mimeType", "");
        final String format = call.getString("format", "");

        String fallbackReferer = activeTabId != null
            ? tabCurrentUrls.getOrDefault(activeTabId, "")
            : "";
        if ((fallbackReferer == null || fallbackReferer.trim().isEmpty()) && customReferer != null) {
            fallbackReferer = customReferer.trim();
        }
        final String effectiveReferer = (referer != null && !referer.trim().isEmpty())
            ? referer.trim()
            : fallbackReferer;
        final String effectiveUa = (providedUa != null && !providedUa.trim().isEmpty())
            ? providedUa.trim()
            : resolveUserAgentForTab(activeTabId);
        final boolean isHls =
            "M3U8".equalsIgnoreCase(format != null ? format.trim() : "") ||
            (mimeType != null && mimeType.toLowerCase(Locale.ROOT).contains("mpegurl"));

        ioExecutor.execute(() -> {
            String proxyUrl = streamProxy.registerStream(
                url.trim(),
                effectiveReferer,
                effectiveUa,
                cookies,
                mimeType,
                isHls
            );
            JSObject res = new JSObject();
            res.put("proxyUrl", proxyUrl != null ? proxyUrl : "");
            call.resolve(res);
        });
    }

    @PluginMethod
    public void releasePreviewProxyUrl(PluginCall call) {
        final String proxyUrl = call.getString("proxyUrl", "");
        if (proxyUrl != null && !proxyUrl.isEmpty()) {
            streamProxy.releaseProxyUrl(proxyUrl);
        }
        call.resolve();
    }

    @PluginMethod
    public void fetchSearchSuggestions(PluginCall call) {
        final String rawQuery = call.getString("query", "");
        final String trimmed = rawQuery != null ? rawQuery.trim() : "";
        if (trimmed.isEmpty()) {
            JSObject emptyRes = new JSObject();
            emptyRes.put("suggestions", new JSArray());
            call.resolve(emptyRes);
            return;
        }

        ioExecutor.execute(() -> {
            JSArray out = new JSArray();
            HttpURLConnection conn = null;
            try {
                String encoded = URLEncoder.encode(trimmed, "UTF-8");
                String endpoint =
                    "https://suggestqueries.google.com/complete/search?client=firefox&q=" + encoded;
                conn = (HttpURLConnection) new URL(endpoint).openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(4000);
                conn.setReadTimeout(4000);
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("Accept", "application/json, text/plain, */*");
                conn.setRequestProperty("User-Agent", DEFAULT_MOBILE_UA);

                int status = conn.getResponseCode();
                if (status >= 200 && status < 300) {
                    try (
                        InputStream in = conn.getInputStream();
                        ByteArrayOutputStream baos = new ByteArrayOutputStream()
                    ) {
                        byte[] buf = new byte[4096];
                        int n;
                        int total = 0;
                        int maxBytes = 256 * 1024;
                        while ((n = in.read(buf)) != -1) {
                            total += n;
                            if (total > maxBytes) break;
                            baos.write(buf, 0, n);
                        }
                        String body = baos.toString(StandardCharsets.UTF_8.name());
                        JSONArray root = new JSONArray(body);
                        JSONArray list = root.optJSONArray(1);
                        if (list != null) {
                            Set<String> seen = new HashSet<>();
                            for (int i = 0; i < list.length() && out.length() < 10; i++) {
                                String item = list.optString(i, "").trim();
                                if (!item.isEmpty()) {
                                    String key = item.toLowerCase(Locale.ROOT);
                                    if (seen.add(key)) {
                                        out.put(item);
                                    }
                                }
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
                // Fail gracefully offline or on transient network errors
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }

            JSObject res = new JSObject();
            res.put("suggestions", out);
            call.resolve(res);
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
        // Keep a useful baseline even when the frontend's custom filter list is empty.
        // User-provided domains are merged below instead of replacing these defaults.
        Collections.addAll(blockedDomains, DEFAULT_AD_DOMAINS);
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
                // popups with strict recent-gesture & ad/scam filtering while allowing legitimate
                // user-clicked download links and multi-step pages.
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
        final String id = call.getString("id", "");
        final String url = call.getString("url", "");
        final String filename = call.getString("filename", "");
        final String referer = call.getString(
            "referer",
            activeTabId != null ? tabCurrentUrls.get(activeTabId) : ""
        );
        final String mimeType = call.getString("mimeType", "");
        final String userAgent = call.getString("userAgent", "");
        final String cookies = call.getString("cookies", "");
        if (url == null || url.trim().isEmpty()) {
            call.resolve();
            return;
        }
        final String disposition = (filename != null && !filename.trim().isEmpty())
            ? "attachment; filename=\"" + filename.trim() + "\""
            : null;
        final String effectiveUa = (userAgent != null && !userAgent.trim().isEmpty())
            ? userAgent.trim()
            : resolveUserAgentForTab(activeTabId);
        enqueueNativeDownload(
            activeTabId,
            id,
            url,
            effectiveUa,
            disposition,
            mimeType,
            referer,
            -1,
            cookies,
            true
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
     * ClipData.newUri(...) with plain image URL fallback if fetching/decoding fails.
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
        performCopyImageWithFallback(imageUrl.trim(), referer, call);
    }

    private void performCopyImageWithFallback(
        final String trimmed,
        final String referer,
        final PluginCall call
    ) {
        ioExecutor.execute(() -> {
            Uri imageUri = null;
            try {
                byte[] imageBytes = fetchImageBytes(trimmed, referer);
                if (imageBytes != null && imageBytes.length > 0) {
                    Bitmap bitmap = BitmapFactory.decodeByteArray(imageBytes, 0, imageBytes.length);
                    if (bitmap != null) {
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

                        File outFile = new File(
                            clipDir,
                            "orvix_copied_" + System.currentTimeMillis() + ".png"
                        );
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            bitmap.compress(Bitmap.CompressFormat.PNG, 100, fos);
                            fos.flush();
                        } finally {
                            bitmap.recycle();
                        }

                        imageUri = FileProvider.getUriForFile(
                            getContext(),
                            getContext().getPackageName() + ".fileprovider",
                            outFile
                        );
                    }
                }
            } catch (Exception ignored) {
                imageUri = null;
            }

            if (getActivity() == null) {
                if (call != null) resolveBooleanResult(call, "copied", false);
                return;
            }

            final Uri resolvedUri = imageUri;
            getActivity().runOnUiThread(() -> {
                boolean copiedOk = false;
                try {
                    ClipboardManager clipboard = (ClipboardManager) getContext().getSystemService(
                        Context.CLIPBOARD_SERVICE
                    );
                    if (clipboard != null) {
                        ClipData clip = resolvedUri != null
                            ? ClipData.newUri(
                                getContext().getContentResolver(),
                                "Image",
                                resolvedUri
                            )
                            : ClipData.newPlainText("Image URL", trimmed);
                        clipboard.setPrimaryClip(clip);
                        copiedOk = true;
                    }
                } catch (Exception ignored) {
                    copiedOk = false;
                }
                if (copiedOk && (call == null || (isContainerVisible && !overlayOpen))) {
                    showNativeToast("Image copied");
                }
                if (call != null) {
                    resolveBooleanResult(call, "copied", copiedOk);
                }
            });
        });
    }

    /**
     * Caches the image temporarily using FileProvider and opens the native Android
     * Intent.ACTION_SEND share sheet (`image/*`).
     */
    @PluginMethod
    public void shareImage(PluginCall call) {
        final String imageUrl = call.getString("imageUrl", "");
        final String referer = call.getString("referer", "");
        final String title = call.getString("title", "Share image");
        if (imageUrl == null || imageUrl.trim().isEmpty()) {
            resolveBooleanResult(call, "shared", false);
            return;
        }
        performShareImage(imageUrl.trim(), referer, title, call);
    }

    private void performShareImage(
        final String imageUrl,
        final String referer,
        final String title,
        final PluginCall call
    ) {
        ioExecutor.execute(() -> {
            Uri shareUri = null;
            String shareMime = "image/*";
            try {
                byte[] imageBytes = fetchImageBytes(imageUrl, referer);
                if (imageBytes != null && imageBytes.length > 0) {
                    File shareDir = new File(getContext().getCacheDir(), "orvix_share");
                    if (!shareDir.exists()) {
                        //noinspection ResultOfMethodCallIgnored
                        shareDir.mkdirs();
                    }
                    File[] oldFiles = shareDir.listFiles();
                    if (oldFiles != null) {
                        for (File old : oldFiles) {
                            //noinspection ResultOfMethodCallIgnored
                            old.delete();
                        }
                    }

                    String ext = "png";
                    String lowerUrl = imageUrl.toLowerCase(Locale.ROOT);
                    if (lowerUrl.contains(".gif")) {
                        ext = "gif";
                        shareMime = "image/gif";
                    } else if (lowerUrl.contains(".webp")) {
                        ext = "webp";
                        shareMime = "image/webp";
                    } else if (lowerUrl.contains(".jpg") || lowerUrl.contains(".jpeg")) {
                        ext = "jpg";
                        shareMime = "image/jpeg";
                    } else {
                        shareMime = "image/png";
                    }

                    File outFile = new File(
                        shareDir,
                        "orvix_shared_" + System.currentTimeMillis() + "." + ext
                    );
                    if ("gif".equals(ext) || "webp".equals(ext) || "jpg".equals(ext)) {
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            fos.write(imageBytes);
                            fos.flush();
                        }
                    } else {
                        Bitmap bitmap = BitmapFactory.decodeByteArray(
                            imageBytes,
                            0,
                            imageBytes.length
                        );
                        if (bitmap != null) {
                            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                                bitmap.compress(Bitmap.CompressFormat.PNG, 100, fos);
                                fos.flush();
                            } finally {
                                bitmap.recycle();
                            }
                        } else {
                            outFile = null;
                        }
                    }

                    if (outFile != null && outFile.exists()) {
                        shareUri = FileProvider.getUriForFile(
                            getContext(),
                            getContext().getPackageName() + ".fileprovider",
                            outFile
                        );
                    }
                }
            } catch (Exception ignored) {
                shareUri = null;
            }

            if (getActivity() == null) {
                if (call != null) resolveBooleanResult(call, "shared", false);
                return;
            }

            final Uri resolvedShareUri = shareUri;
            final String resolvedMime = shareMime;
            getActivity().runOnUiThread(() -> {
                boolean launched = false;
                try {
                    Intent sendIntent = new Intent(Intent.ACTION_SEND);
                    if (resolvedShareUri != null) {
                        sendIntent.setType("image/*");
                        sendIntent.putExtra(Intent.EXTRA_STREAM, resolvedShareUri);
                        sendIntent.setClipData(
                            ClipData.newRawUri("Shared Image", resolvedShareUri)
                        );
                        sendIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    } else {
                        sendIntent.setType("text/plain");
                        sendIntent.putExtra(Intent.EXTRA_TEXT, imageUrl);
                    }
                    if (title != null && !title.trim().isEmpty()) {
                        sendIntent.putExtra(Intent.EXTRA_SUBJECT, title.trim());
                    }
                    Intent chooser = Intent.createChooser(
                        sendIntent,
                        (title != null && !title.trim().isEmpty()) ? title.trim() : "Share image"
                    );
                    chooser.addFlags(
                        Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION
                    );
                    getContext().startActivity(chooser);
                    launched = true;
                } catch (Exception ignored) {
                    launched = false;
                }
                if (call != null) {
                    resolveBooleanResult(call, "shared", launched);
                }
            });
        });
    }

    /**
     * Opens a downloaded file cleanly via MainActivity.installApk (for .apk packages) or
     * Intent.ACTION_VIEW with FileProvider / MediaStore content:// URI and
     * FLAG_GRANT_READ_URI_PERMISSION.
     */
    @PluginMethod
    public void readDownloadedFileForViewer(PluginCall call) {
        final String localUriStr = call.getString("localUri", "");
        final String filename = call.getString("filename", "file");
        final String providedMime = call.getString("mimeType", "");
        ioExecutor.execute(() -> {
            try {
                Uri uri = resolveDownloadedContentUri(localUriStr, filename);
                if (uri == null) { call.reject("Downloaded file could not be found"); return; }
                try (InputStream in = getContext().getContentResolver().openInputStream(uri);
                     ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    if (in == null) { call.reject("Downloaded file could not be read"); return; }
                    byte[] buffer = new byte[16 * 1024];
                    int count;
                    int total = 0;
                    while ((count = in.read(buffer)) != -1) {
                        total += count;
                        if (total > 32 * 1024 * 1024) { call.reject("File exceeds 32 MB preview limit"); return; }
                        out.write(buffer, 0, count);
                    }
                    String mime = providedMime;
                    if (mime == null || mime.trim().isEmpty()) mime = getContext().getContentResolver().getType(uri);
                    if (mime == null || mime.trim().isEmpty()) mime = "application/octet-stream";
                    JSObject result = new JSObject();
                    result.put("dataUrl", "data:" + mime + ";base64," + Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP));
                    result.put("mimeType", mime);
                    result.put("size", total);
                    result.put("filename", filename);
                    call.resolve(result);
                }
            } catch (Exception e) { call.reject("Unable to read downloaded file", e); }
        });
    }

    @PluginMethod
    public void installApkFromBase64(PluginCall call) {
        final String encoded = call.getString("base64", "");
        final String filename = sanitizeFilename(call.getString("filename", "selected.apk"));
        ioExecutor.execute(() -> {
            try {
                byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
                if (bytes.length == 0 || bytes.length > 128 * 1024 * 1024) { call.reject("APK is empty or too large"); return; }
                File dir = new File(getContext().getCacheDir(), "orvix_apks");
                if (!dir.exists()) dir.mkdirs();
                String safeName = filename.toLowerCase(Locale.ROOT).endsWith(".apk") ? filename : filename + ".apk";
                File apk = new File(dir, safeName);
                try (FileOutputStream out = new FileOutputStream(apk)) { out.write(bytes); out.flush(); }
                if (getActivity() == null) { call.reject("Activity unavailable"); return; }
                getActivity().runOnUiThread(() -> {
                    JSObject result = new JSObject();
                    result.put("opened", MainActivity.installApk(apk));
                    call.resolve(result);
                });
            } catch (Exception e) { call.reject("Unable to prepare APK installer", e); }
        });
    }

    @PluginMethod
    public void openSelectedFileFromBase64(PluginCall call) {
        final String encoded = call.getString("base64", "");
        final String filename = sanitizeFilename(call.getString("filename", "selected-file"));
        final String mimeType = call.getString("mimeType", "application/octet-stream");
        ioExecutor.execute(() -> {
            try {
                byte[] bytes = Base64.decode(encoded, Base64.DEFAULT);
                if (bytes.length == 0 || bytes.length > 128 * 1024 * 1024) { call.reject("File is empty or too large"); return; }
                File dir = new File(getContext().getCacheDir(), "orvix_open_files");
                if (!dir.exists()) dir.mkdirs();
                File file = new File(dir, filename);
                try (FileOutputStream out = new FileOutputStream(file)) { out.write(bytes); out.flush(); }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
                if (getActivity() == null) { call.reject("Activity unavailable"); return; }
                getActivity().runOnUiThread(() -> {
                    boolean opened = launchViewIntent(uri, mimeType);
                    if (!opened) opened = launchViewIntent(uri, "*/*");
                    JSObject result = new JSObject();
                    result.put("opened", opened);
                    call.resolve(result);
                });
            } catch (Exception e) { call.reject("Unable to open selected file", e); }
        });
    }

    @PluginMethod
    public void pinHomeScreenShortcut(PluginCall call) {
        final String title = call.getString("title", "Website");
        final String targetUrl = call.getString("url", "");
        final String faviconUrl = call.getString("faviconUrl", "");
        if (targetUrl == null || !targetUrl.matches("(?i)^https?://.+")) {
            JSObject invalid = new JSObject();
            invalid.put("pinned", false);
            invalid.put("supported", false);
            call.resolve(invalid);
            return;
        }

        ioExecutor.execute(() -> {
            try {
                android.content.Context context = getContext();
                if (context == null || !ShortcutManagerCompat.isRequestPinShortcutSupported(context)) {
                    JSObject unsupported = new JSObject();
                    unsupported.put("pinned", false);
                    unsupported.put("supported", false);
                    call.resolve(unsupported);
                    return;
                }

                IconCompat shortcutIcon = IconCompat.createWithResource(
                    context,
                    context.getApplicationInfo().icon
                );
                if (faviconUrl != null && !faviconUrl.trim().isEmpty()) {
                    try {
                        byte[] imageBytes = fetchImageBytes(faviconUrl.trim(), targetUrl);
                        if (imageBytes != null && imageBytes.length > 0) {
                            Bitmap bitmap = BitmapFactory.decodeByteArray(imageBytes, 0, imageBytes.length);
                            if (bitmap != null) {
                                shortcutIcon = IconCompat.createWithBitmap(bitmap);
                            }
                        }
                    } catch (Exception ignored) {
                        // Keep Orvix app icon when the website favicon is unavailable.
                    }
                }

                String safeTitle = title == null || title.trim().isEmpty() ? "Website" : title.trim();
                String shortcutId = "orvix-site-" + Integer.toHexString(targetUrl.hashCode());
                Intent launchIntent = new Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse(targetUrl),
                    context,
                    MainActivity.class
                );
                launchIntent.setFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK |
                    Intent.FLAG_ACTIVITY_CLEAR_TOP |
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
                );

                ShortcutInfoCompat shortcut = new ShortcutInfoCompat.Builder(context, shortcutId)
                    .setShortLabel(safeTitle.length() > 25 ? safeTitle.substring(0, 25) : safeTitle)
                    .setLongLabel(safeTitle)
                    .setIcon(shortcutIcon)
                    .setIntent(launchIntent)
                    .build();

                boolean pinned = ShortcutManagerCompat.requestPinShortcut(context, shortcut, null);
                JSObject result = new JSObject();
                result.put("pinned", pinned);
                result.put("supported", true);
                call.resolve(result);
            } catch (Exception e) {
                JSObject result = new JSObject();
                result.put("pinned", false);
                result.put("supported", false);
                call.resolve(result);
            }
        });
    }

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
        streamProxy.stop();
        ioExecutor.shutdownNow();
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                clearActiveImageDragOnUiThread(false);
                for (WebView wv : tabWebViews.values()) {
                    wv.stopLoading();
                    wv.destroy();
                }
                tabWebViews.clear();
                tabCurrentUrls.clear();
                tabCurrentHosts.clear();
                tabCurrentTitles.clear();
                tabActiveMediaTitles.clear();
                tabDesktopModes.clear();
                tabSniffedVideos.clear();
                tabSniffedTitles.clear();
                tabLastUserTouchAt.clear();
                tabNavigationSeq.clear();
                incognitoTabs.clear();
            });
        }
    }
}
