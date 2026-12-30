(() => {
  'use strict';

  const DEFAULT_ACTIVE_BG = {
    source: 'asset',
    filename: 'bg.mp4'
  };

  const DEFAULT_SETTINGS = {
    enabled: true,
    overlayOpacity: 0.45,
    overlayBlur: 0,
    glassOpacity: 0.68,
    activeBg: null
  };

  const IDS = {
    bgVideo: 'custom-gemini-bg-video',
    bgImg: 'custom-gemini-bg-img',
    overlay: 'custom-gemini-overlay'
  };

  const ROOT_CLASS = 'gemini-bg-ui-enabled';
  const VIDEO_EXTENSIONS = ['.mp4', '.webm'];

  let currentSettings = { ...DEFAULT_SETTINGS };
  let storageLoaded = false;
  let currentBgBlobUrl = null;
  let triedDefaultGifFallback = false;

  let mediaPort = null;
  let reqSeq = 0;
  let activeRequestId = 0;
  const pendingTransfers = new Map();

  let lastUrl = location.href;
  let bodyReadyBound = false;

  function clamp(value, min, max, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, num));
  }

  function isVideoFilename(name = '') {
    const lower = String(name).toLowerCase();
    return VIDEO_EXTENSIONS.some((ext) => lower.endsWith(ext));
  }

  function normalizeActiveBg(rawActiveBg, legacyActiveBgId) {
    if (rawActiveBg && typeof rawActiveBg === 'object') {
      if (rawActiveBg.source === 'asset' && typeof rawActiveBg.filename === 'string') {
        const cleanName = rawActiveBg.filename.trim();
        if (cleanName && !cleanName.includes('..') && !cleanName.includes('/') && !cleanName.includes('\\')) {
          return { source: 'asset', filename: cleanName };
        }
      }
      if (rawActiveBg.source === 'idb' && typeof rawActiveBg.id === 'string' && rawActiveBg.id.trim()) {
        return { source: 'idb', id: rawActiveBg.id.trim() };
      }
    }

    if (typeof legacyActiveBgId === 'string' && legacyActiveBgId.trim() && legacyActiveBgId !== 'default') {
      return { source: 'idb', id: legacyActiveBgId.trim() };
    }

    return { ...DEFAULT_ACTIVE_BG };
  }

  function getActiveBgKey(activeBg) {
    if (!activeBg) return '';
    if (activeBg.source === 'idb') return `idb:${activeBg.id}`;
    return `asset:${activeBg.filename}`;
  }

  function getAssetUrl(filename) {
    return chrome.runtime.getURL(`assets/${encodeURIComponent(filename)}`);
  }

  function normalizeSettings(raw = {}) {
    return {
      enabled: typeof raw.enabled === 'boolean' ? raw.enabled : DEFAULT_SETTINGS.enabled,
      overlayOpacity: clamp(raw.overlayOpacity, 0, 0.9, DEFAULT_SETTINGS.overlayOpacity),
      overlayBlur: clamp(raw.overlayBlur, 0, 15, DEFAULT_SETTINGS.overlayBlur),
      glassOpacity: clamp(raw.glassOpacity, 0.2, 0.95, DEFAULT_SETTINGS.glassOpacity),
      activeBg: normalizeActiveBg(raw.activeBg, raw.activeBgId)
    };
  }

  function base64ToUint8Array(base64) {
    const binary = atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  function revokeBgBlobUrl() {
    if (currentBgBlobUrl) {
      URL.revokeObjectURL(currentBgBlobUrl);
      currentBgBlobUrl = null;
    }
  }

  function removeOldBgElements() {
    const oldVideo = document.getElementById(IDS.bgVideo);
    if (oldVideo) {
      oldVideo.pause();
      oldVideo.removeAttribute('src');
      oldVideo.load();
      oldVideo.remove();
    }

    const oldImg = document.getElementById(IDS.bgImg);
    if (oldImg) {
      oldImg.removeAttribute('src');
      oldImg.remove();
    }
  }

  function getCurrentMountedBgKey() {
    const video = document.getElementById(IDS.bgVideo);
    if (video && video.dataset.bgKey && video.dataset.missing !== 'true') {
      return video.dataset.bgKey;
    }
    const img = document.getElementById(IDS.bgImg);
    if (img && img.dataset.bgKey && img.dataset.missing !== 'true') {
      return img.dataset.bgKey;
    }
    return '';
  }

  function ensureOverlay() {
    if (!document.body) return null;
    let overlay = document.getElementById(IDS.overlay);
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = IDS.overlay;
      overlay.setAttribute('aria-hidden', 'true');
      document.body.prepend(overlay);
    }
    return overlay;
  }

  function applySettingsToRoot(settings) {
    const root = document.documentElement;
    if (!root) return;

    root.classList.toggle(ROOT_CLASS, settings.enabled);

    const bubbleOpacity = Math.max(0.16, Number((settings.glassOpacity - 0.14).toFixed(2)));
    root.style.setProperty('--gemini-ui-overlay-opacity', String(settings.overlayOpacity));
    root.style.setProperty(
      '--gemini-ui-overlay-backdrop',
      settings.overlayBlur > 0 ? `blur(${settings.overlayBlur}px)` : 'none'
    );
    root.style.setProperty('--gemini-ui-glass-opacity', String(settings.glassOpacity));
    root.style.setProperty('--gemini-ui-glass-bubble-opacity', String(bubbleOpacity));

    const video = document.getElementById(IDS.bgVideo);
    if (video) {
      if (settings.enabled && video.dataset.missing !== 'true') {
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    }
  }

  function mountVideoBackground(srcUrl, bgKey, sourceType, filename = '') {
    if (!document.body) return;

    ensureOverlay();
    removeOldBgElements();

    const video = document.createElement('video');
    video.id = IDS.bgVideo;
    video.autoplay = true;
    video.loop = true;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('autoplay', '');
    video.setAttribute('loop', '');
    video.setAttribute('muted', '');
    video.setAttribute('playsinline', '');
    video.setAttribute('aria-hidden', 'true');
    video.dataset.bgKey = bgKey;
    video.dataset.source = sourceType;
    video.dataset.filename = filename;
    video.dataset.missing = 'false';

    video.addEventListener('error', () => {
      // Ignore errors if this element was already replaced
      if (video.parentNode === null) return;
      video.dataset.missing = 'true';
      video.classList.add('is-hidden');

      // Only try bg.gif fallback when the user's selected bg is literally default bg.mp4
      if (
        sourceType === 'asset' &&
        filename === 'bg.mp4' &&
        currentSettings.activeBg &&
        currentSettings.activeBg.source === 'asset' &&
        currentSettings.activeBg.filename === 'bg.mp4' &&
        !triedDefaultGifFallback
      ) {
        triedDefaultGifFallback = true;
        mountImageBackground(getAssetUrl('bg.gif'), 'asset:bg.gif', 'asset', 'bg.gif');
      }
    });

    video.addEventListener('loadeddata', () => {
      if (video.parentNode === null) return;
      video.dataset.missing = 'false';
      video.classList.remove('is-hidden');
      if (currentSettings.enabled) {
        video.play().catch(() => {});
      }
    });

    document.body.prepend(video);
    video.src = srcUrl;
    video.load();
    if (currentSettings.enabled) {
      video.play().catch(() => {});
    }
  }

  function mountImageBackground(srcUrl, bgKey, sourceType, filename = '') {
    if (!document.body) return;

    ensureOverlay();
    removeOldBgElements();

    const img = document.createElement('img');
    img.id = IDS.bgImg;
    img.alt = '';
    img.decoding = 'async';
    img.setAttribute('aria-hidden', 'true');
    img.dataset.bgKey = bgKey;
    img.dataset.source = sourceType;
    img.dataset.filename = filename;
    img.dataset.missing = 'false';

    img.addEventListener('error', () => {
      if (img.parentNode === null) return;
      img.dataset.missing = 'true';
      img.classList.add('is-hidden');
    });

    img.addEventListener('load', () => {
      if (img.parentNode === null) return;
      img.dataset.missing = 'false';
      img.classList.remove('is-hidden');
    });

    document.body.prepend(img);
    img.src = srcUrl;
  }

  function applyAssetBg(filename) {
    triedDefaultGifFallback = false;
    const url = getAssetUrl(filename);
    const bgKey = `asset:${filename}`;

    if (isVideoFilename(filename)) {
      mountVideoBackground(url, bgKey, 'asset', filename);
    } else {
      mountImageBackground(url, bgKey, 'asset', filename);
    }

    revokeBgBlobUrl();
  }

  function applyIdbBlobBg(blobUrl, isVideo, id) {
    if (!document.body) {
      URL.revokeObjectURL(blobUrl);
      return;
    }

    const oldUrl = currentBgBlobUrl;
    currentBgBlobUrl = blobUrl;
    const bgKey = `idb:${id}`;

    if (isVideo) {
      mountVideoBackground(blobUrl, bgKey, 'idb', '');
    } else {
      mountImageBackground(blobUrl, bgKey, 'idb', '');
    }

    if (oldUrl && oldUrl !== blobUrl) {
      URL.revokeObjectURL(oldUrl);
    }
  }

  function ensureMediaPort() {
    if (mediaPort) return mediaPort;

    try {
      mediaPort = chrome.runtime.connect({ name: 'gemini-bg-stream' });
    } catch {
      mediaPort = null;
      return null;
    }

    mediaPort.onDisconnect.addListener(() => {
      mediaPort = null;
      pendingTransfers.clear();
    });

    mediaPort.onMessage.addListener((msg) => {
      if (!msg || !msg.action) return;

      const { action, requestId } = msg;
      if (requestId !== activeRequestId) {
        pendingTransfers.delete(requestId);
        return;
      }

      if (action === 'bg-start') {
        pendingTransfers.set(requestId, {
          id: msg.id,
          mimeType: msg.mimeType || 'application/octet-stream',
          isVideo: Boolean(msg.isVideo),
          chunks: new Array(msg.totalChunks || 1)
        });
        return;
      }

      if (action === 'bg-chunk') {
        const transfer = pendingTransfers.get(requestId);
        if (!transfer) return;
        transfer.chunks[msg.index] = base64ToUint8Array(msg.data);
        return;
      }

      if (action === 'bg-end') {
        const transfer = pendingTransfers.get(requestId);
        pendingTransfers.delete(requestId);
        if (!transfer) return;

        const parts = transfer.chunks.filter(Boolean);
        const blob = new Blob(parts, { type: transfer.mimeType });
        transfer.chunks = [];

        const blobUrl = URL.createObjectURL(blob);
        applyIdbBlobBg(blobUrl, transfer.isVideo, transfer.id);
        return;
      }

      if (action === 'bg-error') {
        pendingTransfers.delete(requestId);
        // Only clear mounted media without overwriting user's saved selection
        removeOldBgElements();
        revokeBgBlobUrl();
      }
    });

    return mediaPort;
  }

  function requestIdbBackground(id) {
    const port = ensureMediaPort();
    if (!port) return;

    const requestId = ++reqSeq;
    activeRequestId = requestId;

    try {
      port.postMessage({
        action: 'getBackground',
        requestId,
        id
      });
    } catch {
      mediaPort = null;
    }
  }

  function syncActiveBackground(force = false) {
    if (!storageLoaded || !document.body) return;

    const nextBg = currentSettings.activeBg || DEFAULT_ACTIVE_BG;
    const nextKey = getActiveBgKey(nextBg);
    if (!force && getCurrentMountedBgKey() === nextKey) return;

    activeRequestId = ++reqSeq;
    if (nextBg.source === 'idb') {
      requestIdbBackground(nextBg.id);
    } else {
      applyAssetBg(nextBg.filename);
    }
  }

  function ensureElementsInjected() {
    if (!document.body) {
      if (!bodyReadyBound) {
        bodyReadyBound = true;
        document.addEventListener('DOMContentLoaded', ensureElementsInjected, { once: true });
      }
      return;
    }

    ensureOverlay();
    applySettingsToRoot(currentSettings);
    if (storageLoaded) {
      syncActiveBackground(false);
    }
  }

  function hookSpaNavigation() {
    const onNavigate = () => {
      if (location.href !== lastUrl) {
        lastUrl = location.href;
        ensureElementsInjected();
      }
    };

    window.addEventListener('popstate', onNavigate);
    window.addEventListener('hashchange', onNavigate);

    const origPush = history.pushState;
    const origReplace = history.replaceState;

    if (typeof origPush === 'function') {
      history.pushState = function (...args) {
        const res = origPush.apply(this, args);
        onNavigate();
        return res;
      };
    }

    if (typeof origReplace === 'function') {
      history.replaceState = function (...args) {
        const res = origReplace.apply(this, args);
        onNavigate();
        return res;
      };
    }
  }

  function listenForStorageChanges() {
    chrome.storage.onChanged.addListener((changes, areaName) => {
      if (areaName !== 'local') return;

      const updated = { ...currentSettings };
      let changed = false;

      if (Object.prototype.hasOwnProperty.call(changes, 'enabled')) {
        updated.enabled = changes.enabled.newValue;
        changed = true;
      }
      if (Object.prototype.hasOwnProperty.call(changes, 'overlayOpacity')) {
        updated.overlayOpacity = changes.overlayOpacity.newValue;
        changed = true;
      }
      if (Object.prototype.hasOwnProperty.call(changes, 'overlayBlur')) {
        updated.overlayBlur = changes.overlayBlur.newValue;
        changed = true;
      }
      if (Object.prototype.hasOwnProperty.call(changes, 'glassOpacity')) {
        updated.glassOpacity = changes.glassOpacity.newValue;
        changed = true;
      }
      if (Object.prototype.hasOwnProperty.call(changes, 'activeBg')) {
        updated.activeBg = changes.activeBg.newValue;
        changed = true;
      }

      if (changed) {
        storageLoaded = true;
        currentSettings = normalizeSettings(updated);
        applySettingsToRoot(currentSettings);
        syncActiveBackground(false);
      }
    });
  }

  function listenForRuntimeMessages() {
    chrome.runtime.onMessage.addListener((msg, sender) => {
      if (!sender || sender.id !== chrome.runtime.id) return;
      if (!msg) return;
      if (msg.action !== 'UPDATE_BG' && msg.action !== 'applyActiveBg') return;

      const payload = msg.activeBg || { source: msg.source, filename: msg.filename, id: msg.id };
      storageLoaded = true;
      currentSettings = {
        ...currentSettings,
        activeBg: normalizeActiveBg(payload, null)
      };
      syncActiveBackground(false);
    });
  }

  function bindCleanup() {
    window.addEventListener('pagehide', () => {
      revokeBgBlobUrl();
      if (mediaPort) {
        try {
          mediaPort.disconnect();
        } catch {}
        mediaPort = null;
      }
    });
  }

  function init() {
    if (window.__geminiBgUiInitialized) {
      ensureElementsInjected();
      return;
    }
    window.__geminiBgUiInitialized = true;

    applySettingsToRoot(currentSettings);
    ensureElementsInjected();
    hookSpaNavigation();
    listenForStorageChanges();
    listenForRuntimeMessages();
    bindCleanup();

    chrome.storage.local.get(
      {
        enabled: DEFAULT_SETTINGS.enabled,
        overlayOpacity: DEFAULT_SETTINGS.overlayOpacity,
        overlayBlur: DEFAULT_SETTINGS.overlayBlur,
        glassOpacity: DEFAULT_SETTINGS.glassOpacity,
        activeBg: null,
        activeBgId: null
      },
      (stored) => {
        storageLoaded = true;
        currentSettings = normalizeSettings(stored);
        ensureElementsInjected();
        syncActiveBackground(false);
      }
    );
  }

  init();
})();
