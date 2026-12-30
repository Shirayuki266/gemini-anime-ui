'use strict';

importScripts('db.js');

const CHUNK_SIZE = 512 * 1024; // 512 KB raw bytes per chunk

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  const step = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += step) {
    parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + step)));
  }
  return btoa(parts.join(''));
}

async function streamBackgroundToPort(port, msg) {
  const { requestId, id } = msg;

  const safePost = (payload) => {
    try {
      port.postMessage(payload);
      return true;
    } catch {
      return false;
    }
  };

  try {
    const record = await self.GeminiBgDB.getById(id);
    if (!record || !record.blob) {
      safePost({
        action: 'bg-error',
        requestId,
        id,
        reason: 'not-found'
      });
      return;
    }

    const blob = record.blob;
    const totalSize = blob.size || 0;
    const totalChunks = Math.max(1, Math.ceil(totalSize / CHUNK_SIZE));
    const isVideo = self.GeminiBgDB.isVideoRecord(record);

    const started = safePost({
      action: 'bg-start',
      requestId,
      id: record.id,
      mimeType: record.mimeType || blob.type || 'application/octet-stream',
      isVideo,
      totalChunks
    });
    if (!started) return;

    for (let index = 0; index < totalChunks; index++) {
      const start = index * CHUNK_SIZE;
      const end = Math.min(totalSize, start + CHUNK_SIZE);
      const buffer = await blob.slice(start, end).arrayBuffer();
      const base64 = arrayBufferToBase64(buffer);

      const ok = safePost({
        action: 'bg-chunk',
        requestId,
        index,
        data: base64
      });
      if (!ok) return;
    }

    safePost({
      action: 'bg-end',
      requestId,
      id: record.id
    });
  } catch (err) {
    safePost({
      action: 'bg-error',
      requestId,
      id,
      reason: err && err.message ? err.message : 'unknown-error'
    });
  }
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.sender?.id !== chrome.runtime.id) return;
  if (port.name !== 'gemini-bg-stream') return;

  port.onMessage.addListener((msg) => {
    if (!msg || msg.action !== 'getBackground') return;
    streamBackgroundToPort(port, msg);
  });
});
