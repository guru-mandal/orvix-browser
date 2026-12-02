/**
 * Orvix Browser In-Built Native-Grade AdBlocker Engine
 *
 * High-speed network interception, anti-redirect/popup shield, cosmetic filtering,
 * and anti-adblock bypass controlled by the single `AdBlocker` toggle (default: ON):
 *  1. Network Blocking (EasyList, EasyPrivacy, AdGuard Base, Tracking Pixels, Crypto Miners)
 *  2. Anti-Redirect & Popup Shield (blocks unwanted window.open, third-party auto-redirects, click-jacking overlays)
 *  3. Layout-Safe Cosmetic Filtering & Anti-AdBlock Bypass (hides ad containers & defuses detection scripts without breaking page layouts)
 *  4. Video Player Pre-Roll / Mid-Roll Ad Skipper
 */

export const CRYPTO_MINER_DOMAINS: string[] = [
  'coinhive.com',
  'coin-hive.com',
  'authedmine.com',
  'crypto-loot.com',
  'cryptoloot.pro',
  'jsecoin.com',
  'load.jsecoin.com',
  'minero.cc',
  'webminepool.com',
  'coinimp.com',
  'browsermine.com',
  'mineralt.io',
  'deepminer.net',
  'monerominer.rocks',
  'ppoi.org',
  'cnhv.co',
  'minemytraffic.com',
  'webmine.cz',
];

export const AD_TRACKER_NETWORK_DOMAINS: string[] = [
  // Google AdSense / DoubleClick / Tag & Analytics (EasyList + EasyPrivacy)
  'doubleclick.net',
  'googlesyndication.com',
  'pagead2.googlesyndication.com',
  'tpc.googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'googletagservices.com',
  'googletagmanager.com',
  'google-analytics.com',
  'ssl.google-analytics.com',
  'imasdk.googleapis.com',

  // Content Recommendation & Native Ad Networks
  'taboola.com',
  'taboolasyndication.com',
  'outbrain.com',
  'outbrainimg.com',
  'mgid.com',
  'adskeeper.co.uk',
  'revcontent.com',
  'zergnet.com',
  'content.ad',
  'dianomi.com',
  'nativo.com',

  // Pop-Under, Interstitial & Aggressive Mobile Ad Networks (AdGuard Base)
  'propellerads.com',
  'propellerclick.com',
  'propu.sh',
  'popads.net',
  'popcash.net',
  'monetag.com',
  'alwingulla.com',
  'dolohen.com',
  'onclickalgo.com',
  'onclickmax.com',
  'exoclick.com',
  'exosrv.com',
  'realsrv.com',
  'exdynsrv.com',
  'adsterra.com',
  'highperformanceformat.com',
  'profitablegatecpm.com',
  'effectivegatecpm.com',
  'topcreativeformat.com',
  'hilltopads.com',
  'hilltopads.net',
  'juicyads.com',
  'trafficjunky.net',
  'trafficstars.com',
  'clickadu.com',
  'admaven.com',
  'adcash.com',
  'galaksion.com',
  'richads.com',
  'evadav.com',
  'pushground.com',
  'tsyndicate.com',
  'a-ads.com',
  'bidvertiser.com',
  'infolinks.com',
  'chitika.net',
  'adversal.com',

  // Programmatic, Header Bidding & Mobile Web Ad Networks
  'unityads.unity3d.com',
  'applovin.com',
  'applvn.com',
  'pubmatic.com',
  'ads.pubmatic.com',
  'adnxs.com',
  'criteo.com',
  'criteo.net',
  'rubiconproject.com',
  'openx.net',
  'casalemedia.com',
  'indexww.com',
  'amazon-adsystem.com',
  'media.net',
  'bidswitch.net',
  'sharethrough.com',
  'smartadserver.com',
  '33across.com',
  'adform.net',
  'adcolony.com',
  'vungle.com',
  'ironsrc.com',
  'chartboost.com',
  'inmobi.com',
  'adroll.com',
  'teads.tv',
  'yieldmo.com',
  '3lift.com',
  'gumgum.com',
  'lijit.com',
  'sovrn.com',
  'kargo.com',
  'undertone.com',
  'adthrive.com',
  'mediavine.com',
  'ezoic.net',
  'ezojs.com',
  'buysellads.com',
  'carbonads.net',

  // Tracking Pixels, Session Replay & Behavioral Trackers (EasyPrivacy)
  'scorecardresearch.com',
  'quantserve.com',
  'hotjar.com',
  'mixpanel.com',
  'amplitude.com',
  'segment.io',
  'segment.com',
  'mc.yandex.ru',
  'connect.facebook.net',
  'pixel.facebook.com',
  'tr.facebook.com',
  'analytics.tiktok.com',
  'bat.bing.com',
  'clarity.ms',
  'fullstory.com',
  'newrelic.com',
  'nr-data.net',
  'omtrdc.net',
  'demdex.net',
  'static.ads-twitter.com',
  'analytics.twitter.com',
  'snap.licdn.com',
  'px.ads.linkedin.com',
  'ct.pinterest.com',
  'tr.snapchat.com',
  'sc-static.net',
  'crazyegg.com',
  'mouseflow.com',
  'luckyorange.com',
  'heapanalytics.com',
  'branch.io',
  'app.link',
  'appsflyer.com',
  'adjust.com',
  'kochava.com',
  'bluekai.com',
  'krxd.net',
  'rlcdn.com',
  'tapad.com',
  'agkn.com',
  'adsrvr.org',
  'mathtag.com',
  'turn.com',
  'exelator.com',
  'crwdcntrl.net',

  // Crypto Miners
  ...CRYPTO_MINER_DOMAINS,
];

export const SUSPICIOUS_REDIRECT_DOMAINS: string[] = [
  // Betting / Gambling ad redirect chains
  '1xbet.com',
  '1xbit.com',
  '1win.pro',
  '1win.xyz',
  'mostbet.com',
  'melbet.com',
  'betwinner.com',
  'parimatch.com',
  'pin-up.casino',
  'dafabet.com',
  'fairplay.club',
  'lotus365.in',
  'cricbet99.com',
  'bc.game',
  'betway.com',
  'stake.com',
  '4rabet.com',
  'rajabets.com',
  'megapari.com',

  // Adult cam / pop-under redirect chains
  'chaturbate.com',
  'stripchat.com',
  'bongacams.com',
  'livejasmin.com',
  'cam4.com',
  'xhamsterlive.com',
  'adultfriendfinder.com',

  // Click-tracker / Popunder / CPA / Scam / Fake APK redirect chains
  'voluumtrk.com',
  'voluumtrk2.com',
  'bemobtracks.com',
  'clickdealer.com',
  'go2cloud.org',
  'hasoffers.com',
  'cpabuild.com',
  'ogads.com',
  'adbluemedia.com',
  'trk.click',
  'hai8g.com',
  'magsrv.com',
  'onclckds.com',
  'onclickperformance.com',
  'deloplen.com',
  'pushame.com',
  'pushwhy.com',
  'notix.io',
  'glizauvo.net',
  'whugesto.net',
  'thaudray.com',
  'trackwilltrk.com',
  'lucky-spin-win.com',
  'claim-reward-now.com',
  'update-android-apk.com',
  'free-virus-scan.net',
];

/**
 * EasyList / EasyPrivacy URL path & tracking pixel token signatures used for
 * high-speed sub-resource network interception (both JS and Android WebViewClient).
 */
export const AD_TRACKER_URL_TOKENS: string[] = [
  '/pagead/',
  '/adserver',
  '/adservice',
  '/popunder',
  '/clickunder',
  '/pixel.gif',
  '/tracking.gif',
  '/1x1.gif',
  '/adpixel',
  '/prebid',
  '/gpt/pubads',
  'coinhive.min.js',
  'cryptonight.wasm',
  'webminer',
  'adsense.js',
  'adsbygoogle.js',
];

const AD_TRACKER_URL_REGEX =
  /(\/pagead\/|\/adserver\b|\/adservice\b|\/ads\/(js|banner|iframe|vast)|\/popunder\b|\/clickunder\b|\/(pixel|track|beacon|1x1)\.gif\b|\/prebid(\.min)?\.js|adsbygoogle\.js|coinhive|cryptonight\.wasm|\/g\/collect\?)/i;

const SUSPICIOUS_REDIRECT_URL_REGEX =
  /([?&](clickid|subid|sub_id|aff_id|zoneid|bannerid|popunder|interstitial|pubid|offer_id)=|\/(popunder|clickunder|redirect-offer|download-apk-free|android-update\.apk|flash-player-update|cleaner-pro\.apk|claim-prize|lucky-winner|spin-to-win)\b)/i;

const SUSPICIOUS_HOST_KEYWORD_REGEX =
  /(^|\.)(popunder|clickunder|popads|popcash|adserver|adclick|adtrack|betting-promo|casino-bonus|fake-update|apk-installer|scam-alert|trk\d*|clk\d*)[.-]/i;

const BLOCKED_HOST_SET = new Set<string>(AD_TRACKER_NETWORK_DOMAINS);
const REDIRECT_HOST_SET = new Set<string>(SUSPICIOUS_REDIRECT_DOMAINS);

export type ShieldBlockReason = 'ad' | 'redirect' | null;

export function normalizeDomainToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(':')[0];
}

function hostMatchesSet(host: string, set: Set<string>): boolean {
  if (!host) return false;
  if (set.has(host)) return true;
  let dot = host.indexOf('.');
  while (dot > 0 && dot < host.length - 1) {
    if (set.has(host.slice(dot + 1))) return true;
    dot = host.indexOf('.', dot + 1);
  }
  return false;
}

export function getRegistrableBaseDomain(host: string): string {
  const clean = normalizeDomainToken(host);
  if (!clean) return '';
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(clean) || clean === 'localhost') {
    return clean;
  }
  const parts = clean.split('.').filter(Boolean);
  if (parts.length <= 2) return clean;
  const lastTwo = parts.slice(-2).join('.');
  const multiPartTlds = new Set([
    'co.uk',
    'org.uk',
    'ac.uk',
    'co.in',
    'org.in',
    'net.in',
    'com.au',
    'com.br',
    'co.jp',
    'com.sg',
    'com.my',
    'co.nz',
  ]);
  if (multiPartTlds.has(lastTwo) && parts.length >= 3) {
    return parts.slice(-3).join('.');
  }
  return lastTwo;
}

export function isDomainWhitelisted(
  urlOrHost: string,
  whitelistedDomains: string[] = []
): boolean {
  if (!urlOrHost || whitelistedDomains.length === 0) return false;
  const host = normalizeDomainToken(urlOrHost).replace(/^www\./, '');
  if (!host) return false;
  for (const raw of whitelistedDomains) {
    const allowed = normalizeDomainToken(raw).replace(/^www\./, '');
    if (!allowed) continue;
    if (host === allowed || host.endsWith(`.${allowed}`)) {
      return true;
    }
  }
  return false;
}

export function isSuspiciousRedirectUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (hostMatchesSet(host, REDIRECT_HOST_SET)) {
      return true;
    }
    if (SUSPICIOUS_HOST_KEYWORD_REGEX.test(host)) {
      return true;
    }
    if (SUSPICIOUS_REDIRECT_URL_REGEX.test(parsed.pathname + parsed.search)) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function classifyBlockedUrl(
  url: string,
  customDomains: string[] = [],
  whitelistedDomains: string[] = []
): ShieldBlockReason {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();

    if (isDomainWhitelisted(host, whitelistedDomains)) {
      return null;
    }

    if (isSuspiciousRedirectUrl(url)) {
      return 'redirect';
    }

    if (hostMatchesSet(host, BLOCKED_HOST_SET)) {
      return 'ad';
    }

    if (AD_TRACKER_URL_REGEX.test(parsed.pathname + parsed.search)) {
      return 'ad';
    }

    if (customDomains.length > 0) {
      const normalized = customDomains.map(normalizeDomainToken).filter(Boolean);
      if (normalized.some((adHost) => host === adHost || host.endsWith(`.${adHost}`))) {
        return 'ad';
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Layer 3: Layout-Safe Cosmetic CSS rules (EasyList + AdGuard Base selectors)
 * Collapses ad containers, sticky banners, native ad widgets, and video ad overlays
 * without matching legitimate page structure or breaking responsive layouts.
 */
export const COSMETIC_ADBLOCK_CSS = `
/* Orvix In-Built AdBlocker Cosmetic Filter */
ins.adsbygoogle,
.adsbygoogle,
[id^="div-gpt-ad"],
[id^="google_ads_iframe"],
[id^="ad-slot"],
[id^="ad_slot"],
[id^="ad_banner"],
[id^="ad_container"],
[id*="taboola"],
[id*="outbrain"],
[id*="mgid"],
.ad_banner,
.ad_container,
.ad-wrapper,
.ad-slot,
.ad-unit,
.ad-placeholder,
.sticky-ad,
.bottom-ad,
.top-ad,
.floating-ad,
.interstitial-ad,
.popup-ad,
.popunder,
.sponsored-ad,
[data-ad-slot],
[data-ad-client],
[data-ad-unit],
[data-google-query-id],
[data-ad-status],
[aria-label="Advertisement"],
[aria-label="Sponsored"],
iframe[src*="doubleclick"],
iframe[src*="googlesyndication"],
iframe[src*="googleadservices"],
iframe[src*="taboola"],
iframe[src*="outbrain"],
iframe[src*="propeller"],
iframe[src*="popads"],
iframe[src*="popcash"],
iframe[src*="monetag"],
iframe[src*="exoclick"],
iframe[src*="mgid"],
iframe[src*="adsterra"],
iframe[src*="hilltopads"],
iframe[src*="applovin"],
iframe[src*="unityads"],
iframe[src*="/pagead/"],
.OUTBRAIN,
.trc_rbox_container,
.mgbox,
.exo-native-widget,
/* Video player ad overlays */
.ytp-ad-module,
.ytp-ad-overlay-container,
.ytp-ad-text-overlay,
.ytp-ad-player-overlay-layout,
.ytp-ad-player-overlay,
.ytp-ad-preview-container,
.ytp-ad-skip-button-slot,
.ytp-ad-message-container,
.ytp-ad-overlay-slot,
.ytp-ad-overlay-image,
.ytp-ad-overlay-close-button,
#player-ads,
#masthead-ad,
ytd-display-ad-renderer,
ytd-promoted-sparkles-web-renderer,
ytd-in-feed-ad-layout-renderer,
ytd-ad-slot-renderer,
ytd-banner-promo-renderer,
.video-ads,
.ima-ad-container,
.vjs-ad-overlay,
.jw-flag-ads .jw-overlays {
  display: none !important;
  visibility: hidden !important;
  opacity: 0 !important;
  pointer-events: none !important;
  height: 0 !important;
  max-height: 0 !important;
  min-height: 0 !important;
  overflow: hidden !important;
}

/* Preserve anti-adblock bait elements with offsetHeight > 0 while keeping them visually out of the way */
.adsbox,
.ad-banner:empty,
#ad-container:empty {
  display: block !important;
  visibility: visible !important;
  position: absolute !important;
  left: -9999px !important;
  top: -9999px !important;
  width: 1px !important;
  height: 1px !important;
  min-height: 1px !important;
  opacity: 0.01 !important;
  pointer-events: none !important;
  overflow: hidden !important;
}
`;

/**
 * Generates the early-load (`document_start`) In-Built AdBlocker scriptlet bundle:
 *  - Layer 1: Network interception (fetch / XHR / Beacon / Image pixel) returning clean 200 OK stubs
 *  - Layer 2: Anti-Redirect & Popup Shield (blocks unwanted window.open, auto-redirects, click-jacking overlays)
 *  - Layer 3: Cosmetic CSS + Anti-AdBlock Detection Bypass (defusers + wall removal + scroll unlock)
 *  - Layer 4: Video Player Pre-Roll / Mid-Roll Ad Skipper
 */
export function buildShieldInjectionScript(
  customBlockedDomains: string[] = [],
  whitelistedDomains: string[] = []
): string {
  const allBlockedDomains = Array.from(
    new Set([
      ...AD_TRACKER_NETWORK_DOMAINS,
      ...SUSPICIOUS_REDIRECT_DOMAINS,
      ...customBlockedDomains.map(normalizeDomainToken).filter(Boolean),
    ])
  );
  const normalizedWhitelist = Array.from(
    new Set(
      whitelistedDomains
        .map((d) => normalizeDomainToken(d).replace(/^www\./, ''))
        .filter(Boolean)
    )
  );

  return `(function(){
  if (window.__ORVIX_ADBLOCK_ACTIVE__) return;

  var WHITELIST_HOSTS = Object.create(null);
  var rawWhitelist = ${JSON.stringify(normalizedWhitelist)};
  for (var wi = 0; wi < rawWhitelist.length; wi++) WHITELIST_HOSTS[rawWhitelist[wi]] = 1;

  function hostInMap(hostname, map) {
    var h = (hostname || '').toLowerCase().replace(/^www\\./, '');
    if (!h) return false;
    if (map[h]) return true;
    var dot = h.indexOf('.');
    while (dot > 0 && dot < h.length - 1) {
      if (map[h.slice(dot + 1)]) return true;
      dot = h.indexOf('.', dot + 1);
    }
    return false;
  }

  // Respect user-whitelisted sites immediately — leave all page scripts, timers & XHR untouched
  if (hostInMap(location.hostname, WHITELIST_HOSTS)) {
    return;
  }

  window.__ORVIX_ADBLOCK_ACTIVE__ = true;

  var BLOCKED_HOSTS = Object.create(null);
  var rawBlocked = ${JSON.stringify(allBlockedDomains)};
  for (var bi = 0; bi < rawBlocked.length; bi++) BLOCKED_HOSTS[rawBlocked[bi]] = 1;

  var REDIRECT_HOSTS = Object.create(null);
  var rawRedirect = ${JSON.stringify(SUSPICIOUS_REDIRECT_DOMAINS)};
  for (var ri = 0; ri < rawRedirect.length; ri++) REDIRECT_HOSTS[rawRedirect[ri]] = 1;

  var COSMETIC_CSS = ${JSON.stringify(COSMETIC_ADBLOCK_CSS)};
  var AD_URL_RE = /(\\/pagead\\/|\\/adserver\\b|\\/adservice\\b|\\/ads\\/(js|banner|iframe|vast)|\\/popunder\\b|\\/clickunder\\b|\\/(pixel|track|beacon|1x1)\\.gif\\b|\\/prebid(\\.min)?\\.js|adsbygoogle\\.js|coinhive|cryptonight\\.wasm|\\/g\\/collect\\?)/i;
  var REDIRECT_URL_RE = /([?&](clickid|subid|sub_id|aff_id|zoneid|bannerid|popunder|interstitial|pubid|offer_id)=|\\/(popunder|clickunder|redirect-offer|download-apk-free|android-update\\.apk|flash-player-update|cleaner-pro\\.apk|claim-prize|lucky-winner|spin-to-win)\\b)/i;
  var SUSPICIOUS_HOST_RE = /(^|\\.)(popunder|clickunder|popads|popcash|adserver|adclick|adtrack|betting-promo|casino-bonus|fake-update|apk-installer|scam-alert|trk\\d*|clk\\d*)[.-]/i;
  var FORCED_APP_SCHEME_RE = /^(intent:|market:|upi:|itms-apps:|itms-appss:)/i;
  var ANTI_ADBLOCK_RE = /(ad\\s*-?\\s*block(er)?\\s*(detected|enabled|active|found|warning|notice)|detected\\s*(an?\\s*)?ad\\s*-?\\s*block(er)?|disable\\s*(your\\s*)?ad\\s*-?\\s*block(er)?|turn\\s*off\\s*(your\\s*)?ad\\s*-?\\s*block(er)?|pause\\s*(your\\s*)?ad\\s*-?\\s*block(er)?|whitelist\\s*(this\\s*)?(site|website|domain|us)|using\\s*an?\\s*ad\\s*-?\\s*block(er)?|please\\s*disable\\s*(your\\s*)?ad\\s*-?\\s*block|ad\\s*-?\\s*block(er)?\\s*is\\s*(on|enabled|active|blocking))/i;
  var DIRECT_FILE_RE = /\\.(apk|xapk|apks|obb|mp4|mkv|webm|avi|mov|m4v|mp3|flac|aac|wav|m4a|ogg|zip|rar|7z|tar|gz|bz2|xz|pdf|docx?|xlsx?|pptx?|epub|iso|exe|dmg|msi|deb|bin)(\\?|$)/i;

  function getBaseDomain(hostname) {
    var h = (hostname || '').toLowerCase().replace(/^www\\./, '');
    if (!h) return '';
    if (/^\\d{1,3}(\\.\\d{1,3}){3}$/.test(h) || h === 'localhost') return h;
    var parts = h.split('.');
    if (parts.length <= 2) return h;
    var lastTwo = parts.slice(-2).join('.');
    if (/^(co\\.uk|org\\.uk|co\\.in|org\\.in|com\\.au|com\\.br|co\\.jp|com\\.sg|co\\.nz)$/.test(lastTwo) && parts.length >= 3) {
      return parts.slice(-3).join('.');
    }
    return lastTwo;
  }

  var PAGE_HOST = (location.hostname || '').toLowerCase();
  var PAGE_BASE_DOMAIN = getBaseDomain(PAGE_HOST);

  function isSameSiteHostname(hostname) {
    var h = (hostname || '').toLowerCase();
    if (!h || !PAGE_HOST) return true;
    if (h === PAGE_HOST) return true;
    return Boolean(PAGE_BASE_DOMAIN && getBaseDomain(h) === PAGE_BASE_DOMAIN);
  }

  function notifyHost(kind, targetUrl) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'ORVIX_SHIELD_EVENT', kind: kind, url: targetUrl || '' }, '*');
      }
      var nativePlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.OrvixWebView;
      if (nativePlugin && nativePlugin.reportShieldBlock) {
        nativePlugin.reportShieldBlock({ kind: kind, url: targetUrl || '' });
      }
    } catch (e) {}
  }

  // Never block first-party (same-domain) XHR/Fetch/scripts so countdown timers & Download button generators always work
  function isBlockedThirdPartyUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    var trimmed = rawUrl.trim();
    if (/^(blob:|data:|javascript:|mailto:|tel:|#)/i.test(trimmed)) return false;
    try {
      var u = new URL(trimmed, location.href);
      if (isSameSiteHostname(u.hostname)) return false;
      if (hostInMap(u.hostname, BLOCKED_HOSTS)) return true;
      if (SUSPICIOUS_HOST_RE.test(u.hostname)) return true;
      if (AD_URL_RE.test(u.pathname + u.search)) return true;
      if (REDIRECT_URL_RE.test(u.pathname + u.search)) return true;
    } catch (e) {}
    return false;
  }

  function isSuspiciousRedirect(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    var trimmed = rawUrl.trim();
    if (/^(blob:|data:|javascript:|#)/i.test(trimmed)) return false;
    try {
      var u = new URL(trimmed, location.href);
      if (isSameSiteHostname(u.hostname)) return false;
      if (hostInMap(u.hostname, REDIRECT_HOSTS)) return true;
      if (hostInMap(u.hostname, BLOCKED_HOSTS)) return true;
      if (SUSPICIOUS_HOST_RE.test(u.hostname)) return true;
      if (AD_URL_RE.test(u.pathname + u.search)) return true;
      if (REDIRECT_URL_RE.test(u.pathname + u.search)) return true;
    } catch (e) {}
    return false;
  }

  /* === 3. ANTI-ADBLOCK DETECTION BYPASS (EARLY DEFUSER) === */
  function defineStub(obj, key, val) {
    try {
      Object.defineProperty(obj, key, {
        configurable: true,
        enumerable: true,
        get: function() { return val; },
        set: function() {}
      });
    } catch (e) {
      try { obj[key] = val; } catch (e2) {}
    }
  }

  defineStub(window, 'canRunAds', true);
  defineStub(window, 'isAdBlockActive', false);
  defineStub(window, 'adblockEnabled', false);
  defineStub(window, 'adBlockDetected', false);
  defineStub(window, 'adBlockEnabled', false);
  defineStub(window, 'hasAdBlock', false);
  defineStub(window, 'abDetected', false);
  defineStub(window, 'google_ad_status', 1);
  defineStub(window, 'noBlocker', true);

  var fakeAdBlockApi = {
    on: function(detected, fn) { if (!detected && typeof fn === 'function') { try { fn(); } catch (e) {} } return this; },
    onDetected: function() { return this; },
    onNotDetected: function(fn) { if (typeof fn === 'function') { try { fn(); } catch (e) {} } return this; },
    check: function() { return false; },
    emitEvent: function() { return this; },
    clearEvent: function() { return this; },
    setOption: function() { return this; }
  };
  defineStub(window, 'blockAdBlock', false);
  defineStub(window, 'fuckAdBlock', fakeAdBlockApi);
  defineStub(window, 'sniffAdBlock', fakeAdBlockApi);
  defineStub(window, 'adblockDetector', fakeAdBlockApi);
  defineStub(window, 'admiral', function() {});

  var dummyAdsByGoogle = {
    loaded: true,
    length: 0,
    push: function() { return 0; }
  };
  try {
    window.adsbygoogle = dummyAdsByGoogle;
  } catch (e) {}

  // Preserve anti-adblock bait elements (.adsbox, .ad-banner, #ad-container) with offsetHeight > 0
  if (!window.__ORVIX_BAIT_PATCHED__) {
    window.__ORVIX_BAIT_PATCHED__ = true;
    var BAIT_SELECTOR = '.adsbox, .ad-banner, #ad-container, .pub_300x250, .pub_300x250m, .pub_728x90, .text-ad, .textAd';
    var isBaitEl = function(el) {
      try {
        return Boolean(el && el.nodeType === 1 && el.matches && el.matches(BAIT_SELECTOR));
      } catch (e) {
        return false;
      }
    };
    ['offsetHeight', 'offsetWidth', 'clientHeight'].forEach(function(prop) {
      try {
        var proto = prop === 'clientHeight' ? Element.prototype : HTMLElement.prototype;
        var desc = Object.getOwnPropertyDescriptor(proto, prop);
        if (desc && typeof desc.get === 'function') {
          Object.defineProperty(proto, prop, {
            configurable: true,
            get: function() {
              var val = desc.get.call(this);
              if (val === 0 && isBaitEl(this)) return 1;
              return val;
            }
          });
        }
      } catch (e) {}
    });
  }

  if (!window.googletag) {
    defineStub(window, 'googletag', {
      apiReady: true,
      pubadsReady: true,
      cmd: { push: function(fn) { if (typeof fn === 'function') { try { fn(); } catch (e) {} } } },
      pubads: function() {
        return {
          addEventListener: function() {},
          enableSingleRequest: function() {},
          collapseEmptyDivs: function() {},
          refresh: function() {},
          setTargeting: function() { return this; }
        };
      },
      defineSlot: function() { return { addService: function() { return this; }, setTargeting: function() { return this; } }; },
      enableServices: function() {},
      display: function() {}
    });
  }

  /* === 1. NETWORK INTERCEPTION (THIRD-PARTY AD/TRACKER ONLY — NEVER BLOCKS FIRST-PARTY API/TIMERS) === */
  var TINY_TRANSPARENT_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  var origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function(input) {
      var reqUrl = typeof input === 'string' ? input : (input && input.url) || '';
      if (isBlockedThirdPartyUrl(reqUrl)) {
        notifyHost('ad', reqUrl);
        return Promise.resolve(
          new Response('', {
            status: 200,
            statusText: 'OK',
            headers: { 'Content-Type': 'application/javascript' }
          })
        );
      }
      return origFetch.apply(this, arguments);
    };
  }

  if (navigator && typeof navigator.sendBeacon === 'function') {
    var origBeacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = function(url, data) {
      if (isBlockedThirdPartyUrl(String(url || ''))) {
        notifyHost('ad', String(url || ''));
        return true;
      }
      return origBeacon(url, data);
    };
  }

  var origXhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url) {
    if (isBlockedThirdPartyUrl(String(url || ''))) {
      this.__orvixBlocked = true;
      notifyHost('ad', String(url || ''));
      return;
    }
    this.__orvixBlocked = false;
    return origXhrOpen.apply(this, arguments);
  };
  var origXhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function() {
    if (this.__orvixBlocked) {
      var self = this;
      window.setTimeout(function() {
        try {
          Object.defineProperty(self, 'status', { configurable: true, value: 200 });
          Object.defineProperty(self, 'statusText', { configurable: true, value: 'OK' });
          Object.defineProperty(self, 'readyState', { configurable: true, value: 4 });
          Object.defineProperty(self, 'responseText', { configurable: true, value: '' });
          Object.defineProperty(self, 'response', { configurable: true, value: '' });
          try {
            self.dispatchEvent(new Event('readystatechange'));
            self.dispatchEvent(new ProgressEvent('load'));
            self.dispatchEvent(new ProgressEvent('loadend'));
          } catch (e2) {
            if (typeof self.onreadystatechange === 'function') self.onreadystatechange();
            if (typeof self.onload === 'function') self.onload();
            if (typeof self.onloadend === 'function') self.onloadend();
          }
        } catch (e) {}
      }, 0);
      return;
    }
    return origXhrSend.apply(this, arguments);
  };

  if (!window.__ORVIX_DOCSTART_NET_PATCHED__) {
    try {
      var imgSrcDesc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
      if (imgSrcDesc && typeof imgSrcDesc.set === 'function') {
        Object.defineProperty(HTMLImageElement.prototype, 'src', {
          configurable: true,
          enumerable: true,
          get: function() { return imgSrcDesc.get ? imgSrcDesc.get.call(this) : ''; },
          set: function(val) {
            var strVal = String(val || '');
            if (isBlockedThirdPartyUrl(strVal)) {
              notifyHost('ad', strVal);
              imgSrcDesc.set.call(this, TINY_TRANSPARENT_GIF);
              return;
            }
            imgSrcDesc.set.call(this, val);
          }
        });
      }
    } catch (e) {}
  }

  function isExplicitAdOrScamHost(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    var trimmed = rawUrl.trim();
    if (/^(blob:|data:|javascript:|mailto:|tel:|#)/i.test(trimmed)) return false;
    try {
      var u = new URL(trimmed, location.href);
      if (isSameSiteHostname(u.hostname)) return false;
      if (hostInMap(u.hostname, REDIRECT_HOSTS)) return true;
      if (hostInMap(u.hostname, BLOCKED_HOSTS)) return true;
    } catch (e) {}
    return false;
  }

  /* === 2. SMART POPUP & REDIRECT SHIELD (BLOCKS ADS/TRAPS, ALLOWS USER-INITIATED DOWNLOADS) === */
  var USER_GESTURE_WINDOW_MS = 1050;
  var lastTrustedInteractionTime = 0;
  var lastOverlayTrapTime = 0;

  function hasActiveUserGesture() {
    var now = Date.now();
    return (now - lastTrustedInteractionTime) <= USER_GESTURE_WINDOW_MS && (now - lastOverlayTrapTime) > 450;
  }

  function isInvisibleOverlayTrap(el) {
    if (!el || el.nodeType !== 1) return false;
    try {
      var tag = (el.tagName || '').toUpperCase();
      if (tag === 'HTML' || tag === 'BODY') return false;
      var cs = window.getComputedStyle(el);
      if (!cs || cs.display === 'none' || cs.visibility === 'hidden' || cs.pointerEvents === 'none') return false;
      var pos = cs.position;
      if (pos !== 'fixed' && pos !== 'absolute' && pos !== 'sticky') return false;
      var rect = el.getBoundingClientRect();
      var vw = window.innerWidth || 360;
      var vh = window.innerHeight || 640;
      var opacity = parseFloat(cs.opacity);
      var isTransparentBg = cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent';
      var z = parseInt(cs.zIndex, 10) || 0;
      var textLen = (el.innerText || '').trim().length;
      var hasRealVisualControl = Boolean(el.querySelector('video, img, input, button, canvas, svg'));
      if (hasRealVisualControl) return false;

      // Full-screen or large transparent/invisible click-hijack layer (div, a, section, iframe)
      var coversLargeViewport = rect.width >= vw * 0.65 && rect.height >= vh * 0.50;
      var coversMediumInvisible = !isNaN(opacity) && opacity < 0.08 && rect.width >= vw * 0.45 && rect.height >= vh * 0.40;
      var isOffscreenHighZ = z >= 9999 && textLen < 4 && (rect.right <= 0 || rect.bottom <= 0 || rect.left >= vw || rect.top >= vh);

      if ((coversLargeViewport && ((!isNaN(opacity) && opacity < 0.08) || isTransparentBg) && textLen < 4) || coversMediumInvisible || isOffscreenHighZ) {
        if (tag === 'A') {
          var anchorHref = el.getAttribute('href') || el.href || '';
          if (anchorHref && !isExplicitAdOrScamHost(anchorHref) && !isSuspiciousRedirect(anchorHref) && textLen >= 2) {
            return false;
          }
        }
        return true;
      }
    } catch (e) {}
    return false;
  }

  function recordTrustedTouch(e) {
    if (!e || !e.isTrusted) return;
    var el = e.target;
    var anchor = el && el.closest ? el.closest('a[href]') : null;
    if (isInvisibleOverlayTrap(el) || (anchor && isInvisibleOverlayTrap(anchor))) {
      lastOverlayTrapTime = Date.now();
      e.preventDefault();
      e.stopImmediatePropagation();
      try { (isInvisibleOverlayTrap(el) ? el : anchor).remove(); } catch (err) {}
      notifyHost('redirect', 'clickjack-overlay');
      return;
    }
    lastTrustedInteractionTime = Date.now();
  }

  document.addEventListener('pointerdown', recordTrustedTouch, true);
  document.addEventListener('touchstart', recordTrustedTouch, true);

  document.addEventListener('click', function(e) {
    if (!e.isTrusted) return;
    var el = e.target;
    var anchor = el && el.closest ? el.closest('a[href]') : null;

    if (isInvisibleOverlayTrap(el) || (anchor && isInvisibleOverlayTrap(anchor))) {
      lastOverlayTrapTime = Date.now();
      e.preventDefault();
      e.stopImmediatePropagation();
      try { (isInvisibleOverlayTrap(el) ? el : anchor).remove(); } catch (err) {}
      notifyHost('redirect', 'clickjack-overlay');
      return;
    }

    lastTrustedInteractionTime = Date.now();

    if (anchor) {
      var href = anchor.href || '';
      if (isExplicitAdOrScamHost(href) || isSuspiciousRedirect(href)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        notifyHost('redirect', href);
        return;
      }
    }
  }, true);

  function createBlockedWindowStub() {
    var fakeLocation = {
      href: '',
      assign: function() {},
      replace: function() {},
      reload: function() {}
    };
    return {
      closed: true,
      opener: null,
      focus: function() {},
      blur: function() {},
      close: function() {},
      postMessage: function() {},
      location: fakeLocation,
      document: {
        open: function() { return this; },
        write: function() {},
        writeln: function() {},
        close: function() {}
      }
    };
  }

  function isDirectDownloadHref(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    var trimmed = rawUrl.trim();
    if (/^(blob:|data:)/i.test(trimmed)) return true;
    try {
      var u = new URL(trimmed, location.href);
      return DIRECT_FILE_RE.test(u.pathname || '');
    } catch (e) {
      return DIRECT_FILE_RE.test(trimmed);
    }
  }

  // Smart gesture-aware window.open shield:
  // - Blocks background/automatic popups without a genuine user tap (~1000ms window)
  // - Blocks blank popunders, ad/tracker/betting/casino/adult domains, and overlay traps
  // - Allows legitimate user-initiated cross-domain download buttons & multi-step pages
  var origWindowOpen = window.open;
  window.open = function(url) {
    var targetUrl = String(url || '').trim();
    var recentlyInteracted = hasActiveUserGesture();

    // Block empty / about:blank popunder patterns (var w = window.open(''); w.location = adUrl)
    if (!targetUrl || /^about:blank$/i.test(targetUrl)) {
      notifyHost('redirect', targetUrl || 'popup-blank-blocked');
      return createBlockedWindowStub();
    }

    // Allow direct binary download files (e.g., .apk, .zip, .mkv, blob:, data:) so native
    // onCreateWindow routes them to Orvix's built-in downloader without overwriting the page
    if (isDirectDownloadHref(targetUrl) && !isExplicitAdOrScamHost(targetUrl) && !isSuspiciousRedirect(targetUrl)) {
      try {
        if (typeof origWindowOpen === 'function') {
          return origWindowOpen.apply(window, arguments);
        }
      } catch (e) {}
      return createBlockedWindowStub();
    }

    // Block forced app-store / intent redirects unless triggered by a real user tap
    if (FORCED_APP_SCHEME_RE.test(targetUrl) && !recentlyInteracted) {
      notifyHost('redirect', targetUrl);
      return createBlockedWindowStub();
    }

    // Block automatic background popups (no genuine user tap) and any known ad/tracker/scam/popunder URL
    if (
      !recentlyInteracted ||
      isExplicitAdOrScamHost(targetUrl) ||
      isSuspiciousRedirect(targetUrl)
    ) {
      notifyHost('redirect', targetUrl || 'popup-blocked');
      return createBlockedWindowStub();
    }

    // Legitimate user-initiated window.open (same-site or clean cross-domain download/verification page)
    try {
      if (typeof origWindowOpen === 'function') {
        var opened = origWindowOpen.apply(window, arguments);
        if (opened) return opened;
      }
    } catch (e) {}
    return createBlockedWindowStub();
  };

  // Guard programmatic anchor clicks: block background popunders and ad/scam/forced-intent URLs,
  // while allowing legitimate user-initiated download buttons & target="_blank" next-step links.
  var origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function() {
    var href = this.href || '';
    var recentlyInteracted = hasActiveUserGesture();
    var isBlobOrData = /^(blob:|data:)/i.test(href);
    var isExplicitDownload = this.hasAttribute('download') || isDirectDownloadHref(href);
    if ((isBlobOrData || isExplicitDownload) && !isExplicitAdOrScamHost(href) && !isSuspiciousRedirect(href)) {
      return origAnchorClick.apply(this, arguments);
    }
    if (isExplicitAdOrScamHost(href) || isSuspiciousRedirect(href)) {
      notifyHost('redirect', href);
      return;
    }
    if (FORCED_APP_SCHEME_RE.test(href) && !recentlyInteracted) {
      notifyHost('redirect', href);
      return;
    }
    var targetAttr = (this.getAttribute('target') || this.target || '').toLowerCase();
    if (targetAttr === '_blank' && !recentlyInteracted) {
      notifyHost('redirect', href || 'popup-anchor-blocked');
      return;
    }
    return origAnchorClick.apply(this, arguments);
  };

  function stripMetaRedirects() {
    var metas = document.querySelectorAll('meta[http-equiv="refresh" i]');
    for (var i = 0; i < metas.length; i++) {
      var content = metas[i].getAttribute('content') || '';
      var match = content.match(/url\\s*=\\s*['"]?([^'"\\s;]+)/i);
      if (match && match[1]) {
        var redirectTarget = match[1];
        if (isExplicitAdOrScamHost(redirectTarget)) {
          metas[i].remove();
          notifyHost('redirect', redirectTarget);
        }
      }
    }
  }

  /* === 3. COSMETIC CSS & ANTI-ADBLOCK WALL CLEANER === */
  function injectCosmeticCss() {
    if (document.getElementById('orvix-shield-css')) return;
    var style = document.createElement('style');
    style.id = 'orvix-shield-css';
    style.textContent = COSMETIC_CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function unlockScroll() {
    try {
      var html = document.documentElement;
      var body = document.body;
      if (html) {
        html.style.setProperty('overflow', 'auto', 'important');
        html.style.setProperty('overflow-y', 'auto', 'important');
        html.style.setProperty('pointer-events', 'auto', 'important');
      }
      if (body) {
        body.style.setProperty('overflow', 'auto', 'important');
        body.style.setProperty('overflow-y', 'auto', 'important');
        body.style.setProperty('position', 'static', 'important');
        body.style.setProperty('pointer-events', 'auto', 'important');
        if (body.style.filter && body.style.filter.indexOf('blur') !== -1) {
          body.style.setProperty('filter', 'none', 'important');
        }
      }
    } catch (e) {}
  }

  function cleanAntiAdblockWallsAndOverlays() {
    stripMetaRedirects();
    var removedWall = false;
    var vw = window.innerWidth || 360;
    var vh = window.innerHeight || 640;
    var nodes = document.querySelectorAll('div, section, aside, dialog, [role="dialog"], [aria-modal="true"], a');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el || !el.isConnected) continue;
      if (isInvisibleOverlayTrap(el)) {
        el.remove();
        notifyHost('redirect', 'clickjack-overlay');
        continue;
      }
      var cs = window.getComputedStyle(el);
      var z = parseInt(cs.zIndex, 10) || 0;
      var isModal =
        el.tagName === 'DIALOG' ||
        el.getAttribute('role') === 'dialog' ||
        el.getAttribute('aria-modal') === 'true';
      var rect = el.getBoundingClientRect();
      var isBlockingOverlay =
        isModal ||
        ((cs.position === 'fixed' || cs.position === 'sticky') && (z >= 10 || (rect.width >= vw * 0.6 && rect.height >= vh * 0.35))) ||
        (cs.position === 'absolute' && rect.width >= vw * 0.65 && rect.height >= vh * 0.45 && z >= 10);

      if (isBlockingOverlay) {
        var text = (el.innerText || '').trim();
        if (
          text.length > 0 &&
          text.length < 1200 &&
          ANTI_ADBLOCK_RE.test(text) &&
          !el.querySelector('a[download], button[id*="download" i], a[id*="download" i], a[href$=".apk" i], a[href$=".zip" i]')
        ) {
          var parent = el.parentElement;
          el.remove();
          removedWall = true;
          notifyHost('ad', 'anti-adblock-wall');
          if (parent && parent !== document.body && parent !== document.documentElement) {
            var pcs = window.getComputedStyle(parent);
            var prect = parent.getBoundingClientRect();
            if (
              (pcs.position === 'fixed' || pcs.position === 'absolute') &&
              prect.width >= vw * 0.8 &&
              prect.height >= vh * 0.7 &&
              (parent.innerText || '').trim().length < 10 &&
              !parent.querySelector('a[download], button, input, video')
            ) {
              parent.remove();
            }
          }
          continue;
        }
      }
    }
    if (removedWall) {
      var backdrops = document.querySelectorAll('.modal-backdrop, .overlay-backdrop, [class*="adblock" i], [id*="adblock" i]');
      for (var j = 0; j < backdrops.length; j++) {
        var bd = backdrops[j];
        if (!bd || !bd.isConnected) continue;
        var bcs = window.getComputedStyle(bd);
        if (
          (bcs.position === 'fixed' || bcs.position === 'absolute') &&
          !bd.querySelector('a[download], button[id*="download" i], a[id*="download" i]')
        ) {
          bd.remove();
        }
      }
      unlockScroll();
    }
  }

  /* === 4. VIDEO PLAYER PRE-ROLL / MID-ROLL AD SKIPPER === */
  var SKIP_SELECTORS = [
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-ad-skip-button-slot button',
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button-container button',
    'button.ytp-ad-skip-button-modern',
    '.vjs-skip-button',
    '.jw-skip',
    '.ima-skip-button',
    '[class*="skip-ad"]',
    '[id*="skip-ad"]',
    'button[aria-label*="Skip ad" i]'
  ].join(',');

  function skipVideoAds() {
    try {
      var skipBtns = document.querySelectorAll(SKIP_SELECTORS);
      for (var i = 0; i < skipBtns.length; i++) {
        var btn = skipBtns[i];
        if (btn && typeof btn.click === 'function') {
          btn.click();
          notifyHost('ad', 'video-skip-btn');
        }
      }

      var isPlayerInAd = Boolean(
        document.querySelector(
          '#movie_player.ad-showing, .html5-video-player.ad-showing, .ad-interrupting, ' +
          '.vjs-ad-playing, .jw-flag-ads, .ima-ad-container, ' +
          '.ytp-ad-player-overlay, .ytp-ad-preview-container, .ytp-ad-text-overlay'
        )
      );
      var videos = document.querySelectorAll('video');
      for (var j = 0; j < videos.length; j++) {
        var v = videos[j];
        var adSrc = isBlockedThirdPartyUrl(v.currentSrc || v.src || '');
        if (isPlayerInAd || adSrc) {
          v.muted = true;
          if (isFinite(v.duration) && v.duration > 0 && v.currentTime < v.duration - 0.15) {
            v.currentTime = v.duration - 0.1;
          } else {
            try { v.playbackRate = 16; } catch (e) {}
          }
          notifyHost('ad', 'video-preroll-skip');
        }
      }
    } catch (e) {}
  }

  injectCosmeticCss();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
      injectCosmeticCss();
      cleanAntiAdblockWallsAndOverlays();
      skipVideoAds();
    });
  } else {
    cleanAntiAdblockWallsAndOverlays();
    skipVideoAds();
  }

  // Debounced MutationObserver so countdown timers & dynamic button scripts stay 100% smooth
  var cleanScheduled = false;
  var observer = new MutationObserver(function() {
    if (cleanScheduled) return;
    cleanScheduled = true;
    window.setTimeout(function() {
      cleanScheduled = false;
      injectCosmeticCss();
      cleanAntiAdblockWallsAndOverlays();
      skipVideoAds();
    }, 250);
  });
  try {
    observer.observe(document.documentElement || document, { childList: true, subtree: true });
  } catch (e) {}

  window.setInterval(function() {
    if (document.querySelector('video')) {
      skipVideoAds();
    }
  }, 600);
})();`;
}
