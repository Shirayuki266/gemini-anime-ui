(function (root) {
  'use strict';

  const DB_NAME = 'gemini_anime_ui_media';
  const DB_VERSION = 1;
  const STORE_NAME = 'media';
  const BG_TYPE = 'bg';

  const ALLOWED_EXTENSIONS = ['.mp4', '.webm', '.gif', '.webp', '.png', '.jpg', '.jpeg'];

  const MIME_BY_EXT = {
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg'
  };

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('by_type', 'type', { unique: false });
          store.createIndex('by_createdAt', 'createdAt', { unique: false });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };

      request.onerror = () => {
        dbPromise = null;
        reject(request.error || new Error('Không thể mở IndexedDB'));
      };
    });

    return dbPromise;
  }

  function getFileExt(name = '') {
    const idx = name.lastIndexOf('.');
    return idx >= 0 ? name.slice(idx).toLowerCase() : '';
  }

  function inferMimeType(file) {
    if (file.type) return file.type;
    return MIME_BY_EXT[getFileExt(file.name)] || 'application/octet-stream';
  }

  function isValidFile(file) {
    if (!file) return false;
    const ext = getFileExt(file.name);
    if (ALLOWED_EXTENSIONS.includes(ext)) return true;
    const mime = (file.type || '').toLowerCase();
    return Object.values(MIME_BY_EXT).includes(mime);
  }

  function isVideoRecord(record) {
    if (!record) return false;
    const mime = (record.mimeType || '').toLowerCase();
    if (mime.startsWith('video/')) return true;
    const ext = getFileExt(record.name);
    return ext === '.mp4' || ext === '.webm';
  }

  function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `bg_${crypto.randomUUID()}`;
    }
    return `bg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  async function addBackground(file) {
    if (!isValidFile(file)) {
      throw new Error(`Định dạng không hỗ trợ. Chỉ nhận: ${ALLOWED_EXTENSIONS.join(', ')}`);
    }

    const db = await openDB();
    const record = {
      id: generateId(),
      type: BG_TYPE,
      name: file.name || 'background_media',
      mimeType: inferMimeType(file),
      size: file.size || 0,
      blob: file,
      createdAt: Date.now()
    };

    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).put(record);
      req.onsuccess = () => resolve(record);
      req.onerror = () => reject(req.error || new Error('Lưu file thất bại'));
    });
  }

  async function getAllBackgrounds() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const index = tx.objectStore(STORE_NAME).index('by_type');
      const req = index.getAll(BG_TYPE);

      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? req.result : [];
        items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(items);
      };
      req.onerror = () => reject(req.error || new Error('Đọc kho hình nền thất bại'));
    });
  }

  async function getById(id) {
    if (!id) return null;
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error || new Error('Đọc file thất bại'));
    });
  }

  async function deleteById(id) {
    if (!id) return false;
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).delete(id);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error || new Error('Xóa file thất bại'));
    });
  }

  root.GeminiBgDB = {
    DB_NAME,
    STORE_NAME,
    ALLOWED_EXTENSIONS,
    openDB,
    isValidFile,
    isVideoRecord,
    addBackground,
    getAllBackgrounds,
    getById,
    deleteById
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
