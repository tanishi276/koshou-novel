/*
 * fontgen.js - 台本で使う字だけを絵にして、エンジン用の字 (font.nvf + font_N.png) を作る
 *   buildFont({ chars:Set|string, size, page, family }) → { nvf:Uint8Array, pages:[canvas] }
 */
(function (root) {
  'use strict';
  const DEFAULT_FAMILY = '"NVGameFont","NVDefault","Noto Sans JP","Noto Sans CJK JP","Hiragino Sans","Hiragino Kaku Gothic ProN","Yu Gothic UI","Yu Gothic","Meiryo",sans-serif';

  function mkCanvas(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    const c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  }

  function buildFont(opt) {
    const size = Math.max(8, Math.round(opt.size || 30));
    const pageSize = opt.page || 1024;
    const family = opt.family || DEFAULT_FAMILY;
    let cell = Math.ceil(size * 1.4); if ((cell - size) % 2) cell++;
    const pad = (cell - size) / 2;
    const set = new Set();
    for (const c of (opt.chars instanceof Set ? opt.chars : String(opt.chars || ''))) set.add(c);
    for (const c of (root.NVCompiler ? root.NVCompiler.UI_TEXT : '')) set.add(c);
    set.delete('\n'); set.delete('\t'); set.delete('\r');
    const cps = Array.from(set).map(c => c.codePointAt(0)).filter(cp => cp >= 32).sort((a, b) => a - b);
    const perRow = Math.floor(pageSize / cell), perPage = perRow * perRow;
    const npages = Math.max(1, Math.ceil(cps.length / perPage));
    const pages = [];
    const meas = mkCanvas(8, 8).getContext('2d');
    meas.font = size + 'px ' + family;
    const glyphs = [];
    for (let p = 0; p < npages; p++) {
      const n = Math.min(perPage, cps.length - p * perPage);
      const rows = Math.ceil(n / perRow);
      // ページの高さは 2のべき (PSP のテクスチャのため)
      let h = 8; while (h < rows * cell) h *= 2;
      const cv = mkCanvas(pageSize, Math.min(pageSize, h));
      const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = '#fff';
      ctx.font = size + 'px ' + family;
      ctx.textBaseline = 'alphabetic';
      for (let i = 0; i < n; i++) {
        const cp = cps[p * perPage + i];
        const ch = String.fromCodePoint(cp);
        const x = (i % perRow) * cell, y = Math.floor(i / perRow) * cell;
        ctx.fillText(ch, x + pad, y + pad + Math.round(size * 0.86));
        let adv = Math.round(meas.measureText(ch).width);
        if (cp === 0x20) adv = Math.round(size * 0.3);
        if (cp === 0x3000) adv = size;
        glyphs.push({ cp, page: p, x, y, adv: Math.max(1, Math.min(cell, adv)) });
      }
      pages.push(cv);
    }
    const buf = new ArrayBuffer(16 + glyphs.length * 12);
    const dv = new DataView(buf);
    [78, 86, 70, 49].forEach((c, i) => dv.setUint8(i, c));
    dv.setUint16(4, cell, true); dv.setUint16(6, size, true); dv.setUint16(8, Math.round(size * 0.86), true);
    dv.setUint16(10, pages.length, true); dv.setUint32(12, glyphs.length, true);
    glyphs.forEach((g, i) => {
      const o = 16 + i * 12;
      dv.setUint32(o, g.cp, true); dv.setUint16(o + 4, g.page, true); dv.setUint16(o + 6, g.x, true);
      dv.setUint16(o + 8, g.y, true); dv.setUint16(o + 10, g.adv, true);
    });
    return { nvf: new Uint8Array(buf), pages, size, cell, count: glyphs.length };
  }

  async function loadFontFile(bytes, family) {
    if (!bytes) return false;
    try {
      const ff = new FontFace(family || 'NVGameFont', bytes);
      await ff.load();
      (typeof document !== 'undefined' ? document.fonts : self.fonts).add(ff);
      return true;
    } catch (e) { console.warn('font', e); return false; }
  }

  const api = { buildFont, loadFontFile, DEFAULT_FAMILY };
  root.NVFont = api;
})(typeof self !== 'undefined' ? self : this);
