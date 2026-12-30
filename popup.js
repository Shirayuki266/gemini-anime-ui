(() => {
  'use strict';

  const DEFAULT_EFFECTS = {
    enabled: true,
    overlayOpacity: 0.45,
    overlayBlur: 0,
    glassOpacity: 0.68
  };

  const DEFAULT_ACTIVE_BG = {
    source: 'asset',
    filename: 'bg.mp4'
  };

  const DEFAULT_STORAGE = {
    ...DEFAULT_EFFECTS,
    activeBg: null,
    activeBgId: null
  };

  const MEDIA_EXTENSIONS = ['.mp4', '.webm', '.gif', '.webp', '.png', '.jpg', '.jpeg'];
  const VIDEO_EXTENSIONS = ['.mp4', '.webm'];

  const TRASH_SVG =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 3h6l1 2h4v2H4V5h4l1-2zm1 6h2v9h-2V9zm4 0h2v9h-2V9zM6 9h2v9H6V9zm-1 11a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8H5v12z"/></svg>';

  let thumbUrls = [];
  let assetItemsCache = [];
  let idbItemsCache = [];
  let state = {
    ...DEFAULT_EFFECTS,
    activeBg: { ...DEFAULT_ACTIVE_BG }
  };
  let toastTimer = null;

  const el = {
    toggleEnabled: document.getElementById('toggle-enabled'),
    effectsBody: document.getElementById('effects-body'),
    overlayOpacity: document.getElementById('overlay-opacity'),
    overlayOpacityVal: document.getElementById('overlay-opacity-val'),
    overlayBlur: document.getElementById('overlay-blur'),
    overlayBlurVal: document.getElementById('overlay-blur-val'),
    glassOpacity: document.getElementById('glass-opacity'),
    glassOpacityVal: document.getElementById('glass-opacity-val'),
    btnUploadBg: document.getElementById('btn-upload-bg'),
    inputUploadBg: document.getElementById('input-upload-bg'),
    bgGrid: document.getElementById('bg-grid'),
    toast: document.getElementById('toast'),
    statusDot: document.getElementById('status-dot'),
    statusText: document.getElementById('status-text'),
    btnReset: document.getElementById('btn-reset')
  };

  function getFileExt(name = '') {
    const idx = name.lastIndexOf('.');
    return idx >= 0 ? name.slice(idx).toLowerCase() : '';
  }

  function isMediaFilename(name = '') {
    return MEDIA_EXTENSIONS.includes(getFileExt(name));
  }

  function isVideoFilename(name = '') {
    return VIDEO_EXTENSIONS.includes(getFileExt(name));
  }

  function getActiveBgKey(bg) {
    if (!bg) return 'asset:bg.mp4';
    return bg.source === 'idb' ? `idb:${bg.id}` : `asset:${bg.filename}`;
  }

  function normalizeActiveBg(rawActiveBg, legacyActiveBgId) {
    if (rawActiveBg && typeof rawActiveBg === 'object') {
      if (rawActiveBg.source === 'asset' && typeof rawActiveBg.filename === 'string' && rawActiveBg.filename.trim()) {
        return { source: 'asset', filename: rawActiveBg.filename.trim() };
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

  function showToast(message, isError = false) {
    if (toastTimer) clearTimeout(toastTimer);
    el.toast.textContent = message;
    el.toast.classList.toggle('is-error', isError);
    el.toast.classList.add('is-visible');
    toastTimer = setTimeout(() => {
      el.toast.classList.remove('is-visible');
    }, 2600);
  }

  function savePartial(partial) {
    state = { ...state, ...partial };
    chrome.storage.local.set(partial);
  }

  function notifyActiveTabBg(activeBg) {
    try {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (chrome.runtime.lastError || !tabs || !tabs.length) return;
        const tab = tabs[0];
        if (!tab || typeof tab.id !== 'number') return;
        chrome.tabs.sendMessage(tab.id, { action: 'UPDATE_BG', activeBg }, () => {
          // Ignore tabs where content script is not injected
          void chrome.runtime.lastError;
        });
      });
    } catch {
      // storage.onChanged already syncs every open Gemini tab
    }
  }

  function persistActiveBg(activeBg) {
    state = { ...state, activeBg };
    chrome.storage.local.set({ activeBg }, () => {
      chrome.storage.local.remove('activeBgId');
    });
    notifyActiveTabBg(activeBg);
  }

  function setActiveBg(activeBg, label) {
    persistActiveBg(activeBg);
    updateActiveCardHighlight();
    if (label) {
      showToast(`Đã chọn "${label}"`);
    }
  }

  function syncInputs(s) {
    const enabled = Boolean(s.enabled);
    const opacityPct = Math.round(Number(s.overlayOpacity) * 100);
    const blur = Math.round(Number(s.overlayBlur));
    const glassOp = Number(s.glassOpacity);

    el.toggleEnabled.checked = enabled;
    el.effectsBody.classList.toggle('panel-disabled', !enabled);
    el.statusDot.classList.toggle('off', !enabled);
    el.statusText.lastChild.textContent = enabled ? 'Đang bật' : 'Đang tắt';

    el.overlayOpacity.value = String(opacityPct);
    el.overlayOpacityVal.textContent = `${opacityPct}%`;

    el.overlayBlur.value = String(blur);
    el.overlayBlurVal.textContent = `${blur}px`;

    el.glassOpacity.value = glassOp.toFixed(2);
    el.glassOpacityVal.textContent = glassOp.toFixed(2);
  }

  function releaseThumbs() {
    el.bgGrid.querySelectorAll('video').forEach((v) => {
      v.pause();
      v.removeAttribute('src');
      v.load();
    });
    for (const url of thumbUrls) {
      URL.revokeObjectURL(url);
    }
    thumbUrls = [];
  }

  function updateActiveCardHighlight() {
    const activeKey = getActiveBgKey(state.activeBg);
    el.bgGrid.querySelectorAll('.media-card').forEach((card) => {
      card.classList.toggle('is-active', card.dataset.key === activeKey);
    });
  }

  function readAllDirectoryEntries(reader) {
    return new Promise((resolve, reject) => {
      const entries = [];
      const readBatch = () => {
        reader.readEntries(
          (batch) => {
            if (!batch || batch.length === 0) {
              resolve(entries);
              return;
            }
            entries.push(...batch);
            readBatch();
          },
          (err) => reject(err)
        );
      };
      readBatch();
    });
  }

  function scanAssetsDirectory() {
    return new Promise((resolve) => {
      if (typeof chrome.runtime.getPackageDirectoryEntry !== 'function') {
        resolve([]);
        return;
      }

      chrome.runtime.getPackageDirectoryEntry((rootEntry) => {
        if (chrome.runtime.lastError || !rootEntry) {
          resolve([]);
          return;
        }

        rootEntry.getDirectory(
          'assets',
          { create: false },
          async (assetsDir) => {
            try {
              const entries = await readAllDirectoryEntries(assetsDir.createReader());
              const files = entries
                .filter((entry) => entry && entry.isFile && isMediaFilename(entry.name))
                .map((entry) => ({
                  source: 'asset',
                  filename: entry.name,
                  name: entry.name,
                  isVideo: isVideoFilename(entry.name),
                  url: chrome.runtime.getURL(`assets/${encodeURIComponent(entry.name)}`)
                }))
                .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
              resolve(files);
            } catch {
              resolve([]);
            }
          },
          () => resolve([])
        );
      });
    });
  }

  function attachVideoHoverPreview(card, video) {
    card.addEventListener('mouseenter', () => {
      video.play().catch(() => {});
    });
    card.addEventListener('mouseleave', () => {
      video.pause();
    });
  }

  function createAssetCard(item, activeKey) {
    const key = `asset:${item.filename}`;
    const card = document.createElement('div');
    card.className = 'media-card';
    card.dataset.key = key;
    if (activeKey === key) {
      card.classList.add('is-active');
    }

    const thumb = document.createElement('div');
    thumb.className = 'media-thumb';

    if (item.isVideo) {
      const video = document.createElement('video');
      video.src = `${item.url}#t=0.5`;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = 'metadata';
      thumb.appendChild(video);
      attachVideoHoverPreview(card, video);
    } else {
      const img = document.createElement('img');
      img.src = item.url;
      img.alt = item.name;
      img.loading = 'lazy';
      thumb.appendChild(img);
    }

    const badge = document.createElement('span');
    badge.className = 'media-badge badge-asset';
    badge.textContent = item.isVideo ? 'ASSETS · VIDEO' : 'ASSETS';
    thumb.appendChild(badge);

    const name = document.createElement('div');
    name.className = 'media-name';
    name.textContent = item.name;
    name.title = `assets/${item.name}`;

    card.appendChild(thumb);
    card.appendChild(name);

    card.addEventListener('click', () => {
      setActiveBg({ source: 'asset', filename: item.filename }, item.name);
    });

    return card;
  }

  function createIdbCard(record, activeKey) {
    const key = `idb:${record.id}`;
    const card = document.createElement('div');
    card.className = 'media-card';
    card.dataset.key = key;
    if (activeKey === key) {
      card.classList.add('is-active');
    }

    const thumb = document.createElement('div');
    thumb.className = 'media-thumb';

    const url = URL.createObjectURL(record.blob);
    thumbUrls.push(url);

    const isVideo = window.GeminiBgDB.isVideoRecord(record);
    if (isVideo) {
      const video = document.createElement('video');
      video.src = `${url}#t=0.5`;
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.preload = 'metadata';
      thumb.appendChild(video);
      attachVideoHoverPreview(card, video);
    } else {
      const img = document.createElement('img');
      img.src = url;
      img.alt = record.name || '';
      thumb.appendChild(img);
    }

    const badge = document.createElement('span');
    badge.className = 'media-badge badge-upload';
    badge.textContent = isVideo ? 'UPLOAD · VIDEO' : 'UPLOAD';
    thumb.appendChild(badge);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-delete';
    delBtn.title = 'Xóa khỏi IndexedDB';
    delBtn.innerHTML = TRASH_SVG;
    delBtn.addEventListener('click', async (event) => {
      event.stopPropagation();
      await deleteIdbItem(record);
    });
    thumb.appendChild(delBtn);

    const name = document.createElement('div');
    name.className = 'media-name';
    name.textContent = record.name || 'Không tên';
    name.title = record.name || '';

    card.appendChild(thumb);
    card.appendChild(name);

    card.addEventListener('click', () => {
      setActiveBg({ source: 'idb', id: record.id }, record.name || 'Uploaded media');
    });

    return card;
  }

  async function renderGrid() {
    releaseThumbs();
    el.bgGrid.innerHTML = '';

    try {
      const [assets, idbItems] = await Promise.all([
        scanAssetsDirectory(),
        window.GeminiBgDB.getAllBackgrounds()
      ]);

      assetItemsCache = assets;
      idbItemsCache = idbItems;

      const activeKey = getActiveBgKey(state.activeBg);
      const total = assets.length + idbItems.length;

      if (total === 0) {
        const empty = document.createElement('div');
        empty.className = 'empty-note';
        empty.textContent =
          'Chưa có hình nền trong assets/ hoặc IndexedDB. Nhấn "+ Tải file lên" để thêm hình nền bất kỳ.';
        el.bgGrid.appendChild(empty);
        return;
      }

      // Show scanned assets/ files first, then uploaded IndexedDB files
      for (const asset of assets) {
        el.bgGrid.appendChild(createAssetCard(asset, activeKey));
      }
      for (const record of idbItems) {
        el.bgGrid.appendChild(createIdbCard(record, activeKey));
      }
    } catch (err) {
      showToast(err && err.message ? err.message : 'Lỗi đọc kho hình nền', true);
    }
  }

  async function deleteIdbItem(record) {
    try {
      await window.GeminiBgDB.deleteById(record.id);
      const remaining = await window.GeminiBgDB.getAllBackgrounds();
      idbItemsCache = remaining;

      const wasActive = state.activeBg && state.activeBg.source === 'idb' && state.activeBg.id === record.id;
      if (wasActive) {
        if (remaining.length > 0) {
          const next = { source: 'idb', id: remaining[0].id };
          persistActiveBg(next);
          showToast(`Đã xóa và chuyển sang "${remaining[0].name}"`);
        } else if (assetItemsCache.length > 0) {
          const next = { source: 'asset', filename: assetItemsCache[0].filename };
          persistActiveBg(next);
          showToast(`Đã xóa và chuyển sang "${assetItemsCache[0].name}"`);
        } else {
          persistActiveBg({ ...DEFAULT_ACTIVE_BG });
          showToast(`Đã xóa "${record.name}"`);
        }
      } else {
        showToast(`Đã xóa "${record.name}"`);
      }

      await renderGrid();
    } catch (err) {
      showToast(err && err.message ? err.message : 'Xóa file thất bại', true);
    }
  }

  async function handleFileUpload() {
    const file = el.inputUploadBg.files && el.inputUploadBg.files[0];
    el.inputUploadBg.value = '';
    if (!file) return;

    try {
      const saved = await window.GeminiBgDB.addBackground(file);
      const next = { source: 'idb', id: saved.id };
      persistActiveBg(next);
      await renderGrid();
      showToast(`Đã tải lên & áp dụng "${saved.name}"`);
    } catch (err) {
      showToast(err && err.message ? err.message : 'Tải file lên thất bại', true);
    }
  }

  function bindTabs() {
    const buttons = document.querySelectorAll('.tab-btn');
    const panels = document.querySelectorAll('.tab-panel');

    buttons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.tab;
        buttons.forEach((b) => b.classList.toggle('is-active', b === btn));
        panels.forEach((p) => p.classList.toggle('is-active', p.id === `tab-${target}`));
      });
    });
  }

  function bindControls() {
    el.toggleEnabled.addEventListener('change', () => {
      savePartial({ enabled: el.toggleEnabled.checked });
      syncInputs(state);
    });

    el.overlayOpacity.addEventListener('input', () => {
      const pct = Number(el.overlayOpacity.value);
      el.overlayOpacityVal.textContent = `${pct}%`;
      savePartial({ overlayOpacity: Number((pct / 100).toFixed(2)) });
    });

    el.overlayBlur.addEventListener('input', () => {
      const px = Number(el.overlayBlur.value);
      el.overlayBlurVal.textContent = `${px}px`;
      savePartial({ overlayBlur: px });
    });

    el.glassOpacity.addEventListener('input', () => {
      const val = Number(el.glassOpacity.value);
      el.glassOpacityVal.textContent = val.toFixed(2);
      savePartial({ glassOpacity: val });
    });

    el.btnReset.addEventListener('click', () => {
      savePartial({ ...DEFAULT_EFFECTS });
      syncInputs(state);
      showToast('Đã khôi phục hiệu ứng mặc định (giữ nguyên kho file)');
    });

    el.btnUploadBg.addEventListener('click', () => el.inputUploadBg.click());
    el.inputUploadBg.addEventListener('change', handleFileUpload);

    window.addEventListener('pagehide', releaseThumbs);
  }

  function init() {
    bindTabs();
    bindControls();

    chrome.storage.local.get(DEFAULT_STORAGE, (stored) => {
      state = {
        enabled: typeof stored.enabled === 'boolean' ? stored.enabled : DEFAULT_EFFECTS.enabled,
        overlayOpacity: Number.isFinite(Number(stored.overlayOpacity)) ? Number(stored.overlayOpacity) : DEFAULT_EFFECTS.overlayOpacity,
        overlayBlur: Number.isFinite(Number(stored.overlayBlur)) ? Number(stored.overlayBlur) : DEFAULT_EFFECTS.overlayBlur,
        glassOpacity: Number.isFinite(Number(stored.glassOpacity)) ? Number(stored.glassOpacity) : DEFAULT_EFFECTS.glassOpacity,
        activeBg: normalizeActiveBg(stored.activeBg, stored.activeBgId)
      };
      syncInputs(state);
      renderGrid();
    });
  }

  init();
})();
