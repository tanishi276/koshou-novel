/*
 * store.js - iPad / PC のブラウザの中に保存する (IndexedDB)
 *   projects: { id, ...プロジェクト }     blobs: 素材のファイル (key = 素材の id)    thumbs: 小さい見本の絵
 */
(function (root) {
  'use strict';
  let dbp = null;
  function db() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open('koshou-novel', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('projects')) d.createObjectStore('projects', { keyPath: 'id' });
        if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs');
        if (!d.objectStoreNames.contains('thumbs')) d.createObjectStore('thumbs');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  function tx(store, mode, fn) {
    return db().then(d => new Promise((res, rej) => {
      const t = d.transaction(store, mode);
      const s = t.objectStore(store);
      let out;
      Promise.resolve(fn(s)).then(v => { out = v; });
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('保存できなかった (容量がいっぱいかも)'));
    }));
  }
  const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

  async function pack(b) { if (!b) return b; return { t: b.type || '', b: await b.arrayBuffer() }; }
  function unpack(v) { if (!v) return null; if (v instanceof Blob) return v; if (v.b) return new Blob([v.b], { type: v.t || '' }); return null; }
  const urlCache = new Map();
  const S = {
    async listProjects() {
      const all = await tx('projects', 'readonly', s => req(s.getAll()));
      return all.map(p => ({ id: p.id, title: p.title, updated: p.updated || 0, cover: p.cover || null, lastBackup: p.lastBackup || 0, created: p.created || 0 })).sort((a, b) => b.updated - a.updated);
    },
    getProject: (id) => tx('projects', 'readonly', s => req(s.get(id))),
    putProject: (p) => { p.updated = Date.now(); return tx('projects', 'readwrite', s => req(s.put(JSON.parse(JSON.stringify(p))))); },
    async deleteProject(p) {
      const ids = Object.keys(p.assets || {});
      await tx('blobs', 'readwrite', s => Promise.all(ids.map(i => req(s.delete(i)))));
      await tx('thumbs', 'readwrite', s => Promise.all(ids.map(i => req(s.delete(i)))));
      await tx('projects', 'readwrite', s => req(s.delete(p.id)));
    },
    // iPad の Safari は Blob のまま入れると、あとで読めなくなることがあるので、中身 (ArrayBuffer) で入れる
    putBlob: async (id, blob) => { const v = await pack(blob); return tx('blobs', 'readwrite', s => req(s.put(v, id))); },
    getBlob: async (id) => unpack(await tx('blobs', 'readonly', s => req(s.get(id)))),
    delBlob: (id) => { const u = urlCache.get(id); if (u) { URL.revokeObjectURL(u); urlCache.delete(id); } return Promise.all([tx('blobs', 'readwrite', s => req(s.delete(id))), tx('thumbs', 'readwrite', s => req(s.delete(id)))]); },
    putThumb: async (id, blob) => { const v = await pack(blob); return tx('thumbs', 'readwrite', s => req(s.put(v, id))); },
    getThumb: async (id) => unpack(await tx('thumbs', 'readonly', s => req(s.get(id)))),
    async url(id) {
      if (urlCache.has(id)) return urlCache.get(id);
      const b = await S.getBlob(id);
      if (!b) return null;
      const u = URL.createObjectURL(b);
      urlCache.set(id, u);
      return u;
    },
    async thumbUrl(id) {
      const k = 't:' + id;
      if (urlCache.has(k)) return urlCache.get(k);
      const b = (await S.getThumb(id)) || (await S.getBlob(id));
      if (!b) return null;
      const u = URL.createObjectURL(b);
      urlCache.set(k, u);
      return u;
    },
    forgetUrl(id) { for (const k of [id, 't:' + id]) { const u = urlCache.get(k); if (u) { URL.revokeObjectURL(u); urlCache.delete(k); } } },
    async persist() { try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { } return false; },
    async estimate() { try { return await navigator.storage.estimate(); } catch (e) { return null; } },
  };
  root.NVStore = S;
})(this);
