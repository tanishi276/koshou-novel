/*
 * player.js - ブラウザでエンジン (engine.wasm) を動かす (エディタのプレビュー・iPad)
 *
 *   const pl = await NVPlayer.create({
 *     canvas, wasm: ArrayBuffer, width, height,
 *     files: { 'game.nvs': Uint8Array, 'font.nvf': Uint8Array },
 *     fontPages: [canvas...],           // font_0.png ... のかわり
 *     url: async (path) => 'blob:...',  // 画像・音のURL
 *     saveKey: 'プロジェクト名', onLog: (s)=>{}
 *   });
 *   pl.start(pc)  pl.destroy()
 */
(function (root) {
  'use strict';
  const EV = { MOVE: 1, DOWN: 2, UP: 3, RCLICK: 4, WHEEL: 5, KEY: 6, KEYUP: 7 };
  const K = { OK: 1, CANCEL: 2, MENU: 3, UP: 4, DOWN: 5, LEFT: 6, RIGHT: 7, SKIP: 8, AUTO: 9, HIDE: 10, QSAVE: 11, QLOAD: 12, LOG: 13, PGUP: 14, PGDN: 15 };
  const KEYMAP = {
    Enter: K.OK, ' ': K.OK, z: K.OK, Z: K.OK,
    Escape: K.CANCEL, x: K.CANCEL, X: K.CANCEL, Backspace: K.CANCEL,
    ArrowUp: K.UP, ArrowDown: K.DOWN, ArrowLeft: K.LEFT, ArrowRight: K.RIGHT,
    Control: K.SKIP, a: K.AUTO, A: K.AUTO, h: K.HIDE, H: K.HIDE, Delete: K.HIDE,
    F5: K.QSAVE, F9: K.QLOAD, l: K.LOG, L: K.LOG, PageUp: K.PGUP, PageDown: K.PGDN
  };

  async function create(o) {
    const W = o.width, H = o.height;
    const canvas = o.canvas;
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(W, H);
    const files = o.files || {};
    const dec = new TextDecoder(), enc = new TextEncoder();
    let mem, ex, dead = false;
    const saveKey = 'nvsave:' + (o.saveKey || 'game') + ':';

    const str = (p) => { const u8 = new Uint8Array(mem.buffer); let e = p; while (u8[e]) e++; return dec.decode(u8.subarray(p, e)); };
    const fileBytes = (path) => {
      const f = files[path];
      if (f === undefined) return null;
      return typeof f === 'string' ? enc.encode(f) : f;
    };

    // ---- 音 ----
    let actx = null;
    try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; }
    const master = { bgm: 0.7, se: 0.8, voice: 1 };
    function chan(kind) {
      const el = new Audio();
      el.preload = 'auto';
      let gain = null;
      if (actx) {
        try { const src = actx.createMediaElementSource(el); gain = actx.createGain(); src.connect(gain).connect(actx.destination); } catch (e) { gain = null; }
      }
      const c = { el, gain, kind, vol: 1, setVol(v) { this.vol = v; const g = Math.max(0, Math.min(1, v * master[kind])); if (gain) gain.gain.value = g; else el.volume = g; } };
      return c;
    }
    const bgmA = [chan('bgm'), chan('bgm')]; let bgmCur = 0, bgmPath = '';
    const voiceC = chan('voice');
    const sePool = []; let seLoop = null;
    const fades = new Set();
    function fadeTo(c, to, ms, done) {
      for (const f of fades) if (f.c === c) fades.delete(f);
      if (ms <= 0) { c.setVol(to); if (done) done(); return; }
      fades.add({ c, from: c.vol, to, t0: performance.now(), ms, done });
    }
    function tickFades() {
      const now = performance.now();
      for (const f of Array.from(fades)) {
        const t = Math.min(1, (now - f.t0) / f.ms);
        f.c.setVol(f.from + (f.to - f.from) * t);
        if (t >= 1) { fades.delete(f); if (f.done) f.done(); }
      }
    }
    async function setSrc(c, path) { c.el.src = await o.url(path); }
    async function bgm(path, vol, fade) {
      if (!path) {
        const c = bgmA[bgmCur]; bgmPath = '';
        fadeTo(c, 0, fade, () => c.el.pause());
        return;
      }
      if (path === bgmPath) { fadeTo(bgmA[bgmCur], vol / 100, 300); return; }
      const old = bgmA[bgmCur];
      fadeTo(old, 0, fade || 300, () => old.el.pause());
      bgmCur ^= 1; bgmPath = path;
      const c = bgmA[bgmCur];
      c.el.loop = true;
      await setSrc(c, path);
      c.setVol(fade ? 0 : vol / 100);
      c.el.play().catch(() => { pendingPlay.add(c); });
      if (fade) fadeTo(c, vol / 100, fade);
    }
    const pendingPlay = new Set();
    function unlockAudio() {
      if (actx && actx.state === 'suspended') actx.resume();
      for (const c of pendingPlay) c.el.play().catch(() => {});
      pendingPlay.clear();
    }

    // ---- 画像 ----
    function deliver(h, data, w, hh) {
      const n = w * hh * 4;
      const p = ex.web_alloc(n);
      if (!p) { ex.web_img_fail(h); return; }
      new Uint8Array(mem.buffer, p, n).set(data);
      ex.web_img_done(h, p, w, hh);
    }
    function loadImg(h, path) {
      const m = path.match(/^font_(\d+)\.png$/);
      if (m && o.fontPages && o.fontPages[+m[1]]) {
        const cv = o.fontPages[+m[1]];
        const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
        deliver(h, d.data, cv.width, cv.height);
        return;
      }
      // iPad の Safari は blob: の絵を canvas で読むと「よそのもの」あつかいにするので、
      // 中身 (Blob) から直接 ImageBitmap にする
      if (o.blob) {
        Promise.resolve(o.blob(path)).then(b => b ? createImageBitmap(b) : null).then(bm => {
          if (dead) return;
          if (!bm) { viaUrl(); return; }
          const c = document.createElement('canvas'); c.width = bm.width; c.height = bm.height;
          const cx = c.getContext('2d'); cx.drawImage(bm, 0, 0);
          if (bm.close) bm.close();
          deliver(h, cx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
        }).catch((e) => { if (o.onLog) o.onLog('画像が読めない (1): ' + path + ' ' + (e && e.message || e)); viaUrl(); });
        return;
      }
      viaUrl();
      function viaUrl() {
      Promise.resolve(o.url(path)).then(url => {
        if (!url) { ex.web_img_fail(h); return; }
        const im = new Image();
        im.onload = () => {
          if (dead) return;
          const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
          const cx = c.getContext('2d'); cx.drawImage(im, 0, 0);
          let d;
          try { d = cx.getImageData(0, 0, c.width, c.height); } catch (e) { ex.web_img_fail(h); if (o.onLog) o.onLog('画像が読めない: ' + path); return; }
          deliver(h, d.data, c.width, c.height);
        };
        im.onerror = () => { if (!dead) { ex.web_img_fail(h); if (o.onLog) o.onLog('画像が読めない: ' + path); } };
        im.src = url;
      }).catch(() => ex.web_img_fail(h));
      }
    }

    const env = {
      js_file_size: (p) => { const b = fileBytes(str(p)); return b ? b.length : -1; },
      js_file_read: (p, dst) => { const b = fileBytes(str(p)); if (!b) return -1; new Uint8Array(mem.buffer, dst, b.length).set(b); return b.length; },
      js_img_load: (h, p) => loadImg(h, str(p)),
      js_bgm: (p, v, f) => { bgm(str(p), v, f); },
      js_se: (p, v, loop) => {
        const path = str(p);
        let c = loop ? (seLoop || (seLoop = chan('se'))) : (sePool.find(c => c.el.paused || c.el.ended) || (sePool.length < 8 ? (sePool.push(chan('se')), sePool[sePool.length - 1]) : sePool[0]));
        c.el.loop = !!loop;
        setSrc(c, path).then(() => { c.setVol(v / 100); c.el.currentTime = 0; c.el.play().catch(() => pendingPlay.add(c)); });
      },
      js_se_stop: () => { if (seLoop) seLoop.el.pause(); for (const c of sePool) c.el.pause(); },
      js_voice: (p, v) => {
        const path = str(p);
        voiceC.el.pause();
        if (!path) return;
        setSrc(voiceC, path).then(() => { voiceC.setVol(v / 100); voiceC.el.currentTime = 0; voiceC.el.play().catch(() => {}); });
      },
      js_voice_busy: () => (!voiceC.el.paused && !voiceC.el.ended) ? 1 : 0,
      js_volumes: (b, s, v) => {
        master.bgm = b / 100; master.se = s / 100; master.voice = v / 100;
        for (const c of [...bgmA, voiceC, ...sePool, seLoop].filter(Boolean)) c.setVol(c.vol);
      },
      js_ms: () => performance.now(),
      js_time_str: (p, n) => {
        const d = new Date(), z = (x) => String(x).padStart(2, '0');
        const s = d.getFullYear() + '/' + z(d.getMonth() + 1) + '/' + z(d.getDate()) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes());
        const b = enc.encode(s); const k = Math.min(b.length, n - 1);
        const u8 = new Uint8Array(mem.buffer, p, n); u8.set(b.subarray(0, k)); u8[k] = 0;
      },
      js_log: (p) => { const s = str(p); if (o.onLog) o.onLog(s); else console.log(s); },
      js_save_write: (np, d, n) => {
        try {
          const bytes = new Uint8Array(mem.buffer, d, n);
          let bin = ''; for (let i = 0; i < n; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(n, i + 8192)));
          localStorage.setItem(saveKey + str(np), btoa(bin));
          return 1;
        } catch (e) { return 0; }
      },
      js_save_size: (np) => { try { const v = localStorage.getItem(saveKey + str(np)); return v ? atob(v).length : -1; } catch (e) { return -1; } },
      js_save_read: (np, d) => {
        try {
          const bin = atob(localStorage.getItem(saveKey + str(np)) || '');
          const u8 = new Uint8Array(mem.buffer, d, bin.length);
          for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
          return bin.length;
        } catch (e) { return -1; }
      },
      js_quit: () => { if (o.onQuit) o.onQuit(); },
    };

    const wasmBytes = o.wasm instanceof ArrayBuffer || ArrayBuffer.isView(o.wasm) ? o.wasm : await (await fetch(o.wasm)).arrayBuffer();
    const { instance } = await WebAssembly.instantiate(wasmBytes, { env });
    ex = instance.exports; mem = ex.memory;
    if (o.kind !== undefined) ex.web_set_kind(o.kind);
    const ok = ex.web_init(W, H);

    // ---- 入力 ----
    const pos = (e) => { const r = canvas.getBoundingClientRect(); return [Math.round((e.clientX - r.left) * W / r.width), Math.round((e.clientY - r.top) * H / r.height)]; };
    let lp = null, downAt = null;
    const on = (t, n, f, opt) => { t.addEventListener(n, f, opt); handlers.push([t, n, f, opt]); };
    const handlers = [];
    on(canvas, 'pointermove', (e) => { const [x, y] = pos(e); ex.web_input(EV.MOVE, x, y); if (downAt && Math.hypot(x - downAt[0], y - downAt[1]) > 20) { clearTimeout(lp); lp = null; } });
    on(canvas, 'pointerdown', (e) => {
      unlockAudio();
      canvas.focus();
      if (e.button === 2) return;
      const [x, y] = pos(e); downAt = [x, y];
      ex.web_input(EV.MOVE, x, y); ex.web_input(EV.DOWN, x, y);
      if (e.pointerType === 'touch') { clearTimeout(lp); lp = setTimeout(() => { lp = 'fired'; ex.web_input(EV.RCLICK, 0, 0); }, 650); }
    });
    on(canvas, 'pointerup', (e) => {
      if (e.button === 2) return;
      const [x, y] = pos(e);
      if (lp === 'fired') { lp = null; downAt = null; return; }
      clearTimeout(lp); lp = null; downAt = null;
      ex.web_input(EV.UP, x, y);
    });
    on(canvas, 'contextmenu', (e) => { e.preventDefault(); ex.web_input(EV.RCLICK, 0, 0); });
    on(canvas, 'wheel', (e) => { e.preventDefault(); ex.web_input(EV.WHEEL, e.deltaY < 0 ? 1 : -1, 0); }, { passive: false });
    canvas.tabIndex = 0; canvas.style.outline = 'none'; canvas.style.touchAction = 'none';
    on(canvas, 'keydown', (e) => {
      const k = KEYMAP[e.key];
      if (!k) return;
      e.preventDefault();
      unlockAudio();
      if (e.repeat && k === K.SKIP) return;
      ex.web_input(EV.KEY, k, 0);
    });
    on(canvas, 'keyup', (e) => { const k = KEYMAP[e.key]; if (k === K.SKIP) ex.web_input(EV.KEYUP, k, 0); });

    // ---- まわす ----
    let first = true;
    function loop() {
      if (dead) return;
      tickFades();
      const p = ex.web_frame(first ? 1 : 0);
      first = false;
      if (p) { img.data.set(new Uint8Array(mem.buffer, p, W * H * 4)); ctx.putImageData(img, 0, 0); }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
    // 何もなくても 0.2 秒ごとに1回は回す (待ち時間・オート)
    const iv = setInterval(() => { if (!dead) { const p = ex.web_frame(1); if (p) { img.data.set(new Uint8Array(mem.buffer, p, W * H * 4)); ctx.putImageData(img, 0, 0); } } }, 250);

    return {
      ok: !!ok,
      start(pc) { ex.web_start(pc); first = true; },
      input(ev, a, b) { ex.web_input(ev, a, b); },
      frame() { const p = ex.web_frame(1); if (p) { img.data.set(new Uint8Array(mem.buffer, p, W * H * 4)); ctx.putImageData(img, 0, 0); } },
      destroy() {
        dead = true; clearInterval(iv);
        try { ex.web_exit(); } catch (e) {}
        for (const [t, n, f, opt] of handlers) t.removeEventListener(n, f, opt);
        for (const c of [...bgmA, voiceC, ...sePool, seLoop].filter(Boolean)) { c.el.pause(); c.el.src = ''; }
        if (actx) actx.close().catch(() => {});
      },
      EV, K
    };
  }
  root.NVPlayer = { create };
})(this);
