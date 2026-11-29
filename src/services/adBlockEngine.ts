/**
 * Orvix Browser Zero-Ads Shield Engine
 *
 * Provides four coordinated protection layers controlled by the single
 * `Ads Block / Shield` toggle (ON by default):
 *  1. Zero-Ads Network & Cosmetic Blocker (major ad, pop-under, & tracker networks + strict CSS)
 *  2. 100% Auto-Redirect & Pop-Under Lock (blocks window.open, meta refresh, click-jacking overlays, scam/betting chains)
 *  3. Anti-AdBlock Detection Bypass (Defuser scriptlets + wall removal + scroll unlock)
 *  4. Video Player Pre-Roll / Mid-Roll Ad Skipper
 */

export const AD_TRACKER_NETWORK_DOMAINS: string[] = [
  // Google AdSense / DoubleClick / Tag & Analytics
  'doubleclick.net',
  'googlesyndication.com',
  'pagead2.googlesyndication.com',
  'tpc.googlesyndication.com',
  'googleadservices.com',
  'adservice.google.com',
  'googletagservices.com',
  'googletagmanager.com',
  'google-analytics.com',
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

  // Pop-Under, Interstitial & Aggressive Mobile Ad Networks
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

  // Mobile, Unity, AppLovin & Programmatic Web Ad Networks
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

  // Analytics & Behavioral Trackers
  'scorecardresearch.com',
  'quantserve.com',
  'hotjar.com',
  'mixpanel.com',
  'amplitude.com',
  'segment.io',
  'mc.yandex.ru',
  'connect.facebook.net',
  'analytics.tiktok.com',
  'bat.bing.com',
  'clarity.ms',
  'fullstory.com',
  'newrelic.com',
  'nr-data.net',
  'omtrdc.net',
  'demdex.net',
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

  // Adult cam / pop-under redirect chains
  'chaturbate.com',
  'stripchat.com',
  'bongacams.com',
  'livejasmin.com',
  'cam4.com',
  'xhamsterlive.com',
  'adultfriendfinder.com',

  // Click-tracker / CPA / Scam / Fake APK redirect chains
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
  'lucky-spin-win.com',
  'claim-reward-now.com',
  'update-android-apk.com',
  'free-virus-scan.net',
];

const SUSPICIOUS_REDIRECT_URL_REGEX =
  /([?&](clickid|subid|sub_id|aff_id|zoneid|bannerid|popunder|interstitial|pubid|offer_id)=|\/(popunder|clickunder|redirect-offer|download-apk-free|android-update\.apk|flash-player-update|cleaner-pro\.apk|claim-prize|lucky-winner|spin-to-win)\b)/i;

const SUSPICIOUS_HOST_KEYWORD_REGEX =
  /(^|\.)(popunder|clickunder|popads|popcash|adserver|adclick|adtrack|betting-promo|casino-bonus|fake-update|apk-installer|scam-alert|trk\d*|clk\d*)[.-]/i;

export type ShieldBlockReason = 'ad' | 'redirect' | null;

export function normalizeDomainToken(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    .split(':')[0];
}

export function isSuspiciousRedirectUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    if (
      SUSPICIOUS_REDIRECT_DOMAINS.some(
        (d) => host === d || host.endsWith(`.${d}`)
      )
    ) {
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
  customDomains: string[] = []
): ShieldBlockReason {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();

    if (isSuspiciousRedirectUrl(url)) {
      return 'redirect';
    }

    const blockedList = [...AD_TRACKER_NETWORK_DOMAINS, ...customDomains]
      .map(normalizeDomainToken)
      .filter(Boolean);

    if (blockedList.some((adHost) => host === adHost || host.endsWith(`.${adHost}`))) {
      return 'ad';
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Layer 1: Strict Cosmetic CSS rules injected onto every loaded webpage
 * to hide ad containers, sticky banners, floating interstitials, empty placeholders,
 * and video ad overlays.
 */
export const COSMETIC_ADBLOCK_CSS = `
/* Orvix Zero-Ads Cosmetic Filter */
ins.adsbygoogle,
.adsbygoogle,
[id*="ad-"],
[id^="ad_"],
[id*="-ad-"],
[id*="google_ads"],
[id*="taboola"],
[id*="outbrain"],
[id*="mgid"],
[class*="adsbox"],
[class*="ad-banner"],
[class*="ad_banner"],
[class*="ad-container"],
[class*="ad_container"],
[class*="ad-wrapper"],
[class*="ad-slot"],
[class*="ad-unit"],
[class*="ad-placeholder"],
[class*="sticky-ad"],
[class*="bottom-ad"],
[class*="top-ad"],
[class*="floating-ad"],
[class*="interstitial-ad"],
[class*="popup-ad"],
[class*="popunder"],
[class*="sponsored-ad"],
[data-ad-slot],
[data-ad-client],
[data-ad-unit],
[data-google-query-id],
[data-ad-status],
[aria-label="Advertisement"],
[aria-label="Sponsored"],
iframe[src*="ads"],
iframe[src*="doubleclick"],
iframe[src*="googlesyndication"],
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
.OUTBRAIN,
.trc_rbox_container,
.mgbox,
.exo-native-widget,
/* Video player ad overlays */
.ytp-ad-module,
.ytp-ad-overlay-container,
.ytp-ad-text-overlay,
.ytp-ad-player-overlay-layout,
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
`;

/**
 * Generates the early-load (`document_start`) shield scriptlet bundle combining:
 *  - Layer 1: Cosmetic CSS + fetch/XHR/script network interception
 *  - Layer 2: 100% Auto-Redirect & Pop-Under Lock (window.open, meta refresh, click-jacking overlays)
 *  - Layer 3: Anti-AdBlock Detection Bypass (Defuser globals + wall removal + scroll unlock)
 *  - Layer 4: Video Player Pre-Roll / Mid-Roll Ad Skipper
 */
export function buildShieldInjectionScript(
  customBlockedDomains: string[] = []
): string {
  const allBlockedDomains = Array.from(
    new Set([
      ...AD_TRACKER_NETWORK_DOMAINS,
      ...SUSPICIOUS_REDIRECT_DOMAINS,
      ...customBlockedDomains.map(normalizeDomainToken).filter(Boolean),
    ])
  );

  return `(function(){
  if (window.__ORVIX_SHIELD_ACTIVE__) return;
  window.__ORVIX_SHIELD_ACTIVE__ = true;

  var BLOCKED_HOSTS = ${JSON.stringify(allBlockedDomains)};
  var REDIRECT_HOSTS = ${JSON.stringify(SUSPICIOUS_REDIRECT_DOMAINS)};
  var COSMETIC_CSS = ${JSON.stringify(COSMETIC_ADBLOCK_CSS)};
  var REDIRECT_URL_RE = /([?&](clickid|subid|sub_id|aff_id|zoneid|bannerid|popunder|interstitial|pubid|offer_id)=|\\/(popunder|clickunder|redirect-offer|download-apk-free|android-update\\.apk|flash-player-update|cleaner-pro\\.apk|claim-prize|lucky-winner|spin-to-win)\\b)/i;
  var ANTI_ADBLOCK_RE = /(adblock(er)?\\s*(detected|enabled|active)|disable\\s*(your\\s*)?ad\\s*block|turn\\s*off\\s*(your\\s*)?ad\\s*block|whitelist\\s*(this\\s*)?(site|us)|using\\s*an?\\s*ad\\s*block|please\\s*disable\\s*ad)/i;

  function notifyHost(kind, targetUrl) {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: 'ORVIX_SHIELD_EVENT', kind: kind, url: targetUrl || '' }, '*');
      }
      var nativePlugin = window.Capacitor && window.Capacitor.Plugins && (window.Capacitor.Plugins.OrvixWebView || window.Capacitor.Plugins.MandalWebView);
      if (nativePlugin && nativePlugin.reportShieldBlock) {
        nativePlugin.reportShieldBlock({ kind: kind, url: targetUrl || '' });
      }
    } catch (e) {}
  }

  function hostMatches(hostname, list) {
    var h = (hostname || '').toLowerCase();
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if (h === d || h.slice(-(d.length + 1)) === '.' + d) return true;
    }
    return false;
  }

  function isBlockedUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
      var u = new URL(rawUrl, location.href);
      if (hostMatches(u.hostname, BLOCKED_HOSTS)) return true;
      if (REDIRECT_URL_RE.test(u.pathname + u.search)) return true;
    } catch (e) {}
    return false;
  }

  function isSuspiciousRedirect(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
      var u = new URL(rawUrl, location.href);
      if (hostMatches(u.hostname, REDIRECT_HOSTS)) return true;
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

  var fakeAdBlockApi = {
    on: function(detected, fn) { if (!detected && typeof fn === 'function') { try { fn(); } catch (e) {} } return this; },
    onDetected: function() { return this; },
    onNotDetected: function(fn) { if (typeof fn === 'function') { try { fn(); } catch (e) {} } return this; },
    check: function() { return false; },
    emitEvent: function() { return this; },
    clearEvent: function() { return this; },
    setOption: function() { return this; }
  };
  defineStub(window, 'blockAdBlock', fakeAdBlockApi);
  defineStub(window, 'fuckAdBlock', fakeAdBlockApi);
  defineStub(window, 'sniffAdBlock', fakeAdBlockApi);

  var dummyAdsByGoogle = [];
  dummyAdsByGoogle.loaded = true;
  dummyAdsByGoogle.push = function() { return dummyAdsByGoogle.length; };
  defineStub(window, 'adsbygoogle', dummyAdsByGoogle);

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

  /* === 1. NETWORK INTERCEPTION (FETCH / XHR / SCRIPT) === */
  var origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function(input, init) {
      var reqUrl = typeof input === 'string' ? input : (input && input.url) || '';
      if (isBlockedUrl(reqUrl)) {
        notifyHost('ad', reqUrl);
        return Promise.resolve(new Response('', { status: 204, statusText: 'Blocked by Orvix Shield' }));
      }
      return origFetch.apply(this, arguments);
    };
  }

  var origXhrOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function(method, url) {
    if (isBlockedUrl(String(url || ''))) {
      this.__orvixBlocked = true;
      notifyHost('ad', String(url || ''));
      return;
    }
    this.__orvixBlocked = false;
    return origXhrOpen.apply(this, arguments);
  };
  var origXhrSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function() {
    if (this.__orvixBlocked) return;
    return origXhrSend.apply(this, arguments);
  };

  /* === 2. 100% AUTO-REDIRECT & POP-UNDER LOCK === */
  var lastTrustedLinkTime = 0;
  var lastTrustedHref = '';

  document.addEventListener('click', function(e) {
    if (!e.isTrusted) return;
    var el = e.target;
    if (el && el.nodeType === 1) {
      // Detect & neutralize invisible full-screen click-jacking overlay divs
      var cs = window.getComputedStyle(el);
      var rect = el.getBoundingClientRect();
      var isFullOverlay =
        (cs.position === 'fixed' || cs.position === 'absolute') &&
        rect.width >= window.innerWidth * 0.72 &&
        rect.height >= window.innerHeight * 0.62 &&
        (parseFloat(cs.opacity) < 0.08 || cs.backgroundColor === 'rgba(0, 0, 0, 0)' || cs.backgroundColor === 'transparent') &&
        (el.innerText || '').trim().length < 4 &&
        !el.querySelector('video, img, input, button');
      if (isFullOverlay) {
        e.preventDefault();
        e.stopImmediatePropagation();
        el.remove();
        notifyHost('redirect', 'clickjack-overlay');
        return;
      }
    }

    var anchor = el && el.closest ? el.closest('a[href]') : null;
    if (anchor) {
      var href = anchor.href || '';
      if (isBlockedUrl(href) || isSuspiciousRedirect(href)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        notifyHost('redirect', href);
        return;
      }
      lastTrustedLinkTime = Date.now();
      lastTrustedHref = href;
    }
  }, true);

  // Block unrequested window.open() pop-unders
  window.open = function(url) {
    notifyHost('redirect', String(url || 'popunder'));
    return {
      closed: true,
      focus: function() {},
      blur: function() {},
      close: function() {},
      postMessage: function() {},
      location: { href: '' }
    };
  };

  // Block programmatic anchor click() pop-unders and ad redirects
  var origAnchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function() {
    var href = this.href || '';
    var recentlyClicked = Date.now() - lastTrustedLinkTime < 600 && href === lastTrustedHref;
    if (!recentlyClicked && (this.target === '_blank' || isBlockedUrl(href) || isSuspiciousRedirect(href))) {
      notifyHost('redirect', href);
      return;
    }
    return origAnchorClick.apply(this, arguments);
  };

  function stripMetaRedirects() {
    var metas = document.querySelectorAll('meta[http-equiv="refresh" i]');
    for (var i = 0; i < metas.length; i++) {
      var content = metas[i].getAttribute('content') || '';
      if (/url\\s*=/i.test(content)) {
        metas[i].remove();
        notifyHost('redirect', content);
      }
    }
  }

  /* === COSMETIC CSS & ANTI-ADBLOCK WALL CLEANER === */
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
      }
      if (body) {
        body.style.setProperty('overflow', 'auto', 'important');
        body.style.setProperty('overflow-y', 'auto', 'important');
        body.style.setProperty('position', 'static', 'important');
      }
    } catch (e) {}
  }

  function cleanAntiAdblockWallsAndOverlays() {
    stripMetaRedirects();
    var removedWall = false;
    var nodes = document.querySelectorAll('div, section, aside, dialog');
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      if (!el || !el.isConnected) continue;
      var cs = window.getComputedStyle(el);
      var z = parseInt(cs.zIndex, 10) || 0;
      if ((cs.position === 'fixed' || cs.position === 'sticky') && z >= 900) {
        var text = (el.innerText || '').trim();
        if (text.length > 0 && text.length < 700 && ANTI_ADBLOCK_RE.test(text)) {
          el.remove();
          removedWall = true;
          notifyHost('ad', 'anti-adblock-wall');
          continue;
        }
        var rect = el.getBoundingClientRect();
        if (
          rect.width >= window.innerWidth * 0.78 &&
          rect.height >= window.innerHeight * 0.68 &&
          (parseFloat(cs.opacity) < 0.08 || cs.backgroundColor === 'rgba(0, 0, 0, 0)') &&
          text.length < 4 &&
          !el.querySelector('video, img, input, button')
        ) {
          el.remove();
          notifyHost('redirect', 'clickjack-div');
        }
      }
    }
    if (removedWall) unlockScroll();
  }

  /* === 4. VIDEO PLAYER PRE-ROLL / MID-ROLL AD SKIPPER === */
  var SKIP_SELECTORS = [
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-skip-ad-button',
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
        document.querySelector('.ad-showing, .ad-interrupting, .vjs-ad-playing, .jw-flag-ads, .ima-ad-container')
      );
      var videos = document.querySelectorAll('video');
      for (var j = 0; j < videos.length; j++) {
        var v = videos[j];
        var adSrc = isBlockedUrl(v.currentSrc || v.src || '');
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

  var observer = new MutationObserver(function() {
    injectCosmeticCss();
    cleanAntiAdblockWallsAndOverlays();
    skipVideoAds();
  });
  try {
    observer.observe(document.documentElement || document, { childList: true, subtree: true });
  } catch (e) {}

  window.setInterval(function() {
    if (document.querySelector('video')) {
      skipVideoAds();
    }
  }, 450);
})();`;
}
