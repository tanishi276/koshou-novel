/* exporter.js - 書き出し (PC版 / PSP版 / プロジェクトファイル)。ぜんぶブラウザの中で作って zip にする */
(function (root) {
  'use strict';
  const IMG = ['bg', 'cg', 'chara', 'system'];
  const SND = ['bgm', 'se', 'voice'];
  const enc = new TextEncoder();
  const blobBytes = async (b) => new Uint8Array(await b.arrayBuffer());
  const toBlob = (cv, type, q) => cv.convertToBlob ? cv.convertToBlob({ type, quality: q }) : new Promise(r => cv.toBlob(r, type, q));
  function cvs(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  async function bitmap(blob) { return createImageBitmap(blob); }
  function resizeTo(im, w, h) {
    let src = im, sw = im.width, sh = im.height;
    while (sw / 2 >= w && sh / 2 >= h) { const c = cvs(Math.round(sw / 2), Math.round(sh / 2)); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); src = c; sw = c.width; sh = c.height; }
    const c = cvs(Math.max(1, Math.round(w)), Math.max(1, Math.round(h))); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  function hasAlpha(c) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 28) if (d[i] < 250) return true; return false; }

  /* PSP 用に縮める: 全画面の絵は 480x272、ほかは同じ割合で */
  async function pspImage(blob, kind, W, H, full) {
    const im = await bitmap(blob);
    const w = full ? 480 : Math.max(1, Math.round(im.width * 480 / W)), h = full ? 272 : Math.max(1, Math.round(im.height * 272 / H));
    const c = resizeTo(im, w, h);
    const a = hasAlpha(c);
    return toBlob(c, a ? 'image/png' : 'image/jpeg', 0.9);
  }

  /* エンジン (game.exe / EBOOT.PBP) は engines.zip にまとめて置いてある。
     置き場所は engine/engines.json の url (なければ engine/engines.zip) */
  let engZip = null;
  async function engineFile(base, name) {
    if (!engZip) engZip = (async () => {
      let url = base + 'engines.zip';
      try { const j = await (await fetch(base + 'engines.json')).json(); if (j && j.url) url = j.url; } catch (e) { }
      const r = await fetch(url);
      if (!r.ok) throw new Error('エンジンが読めない (' + r.status + ')');
      return NVZip.read(await r.arrayBuffer());
    })();
    let ents;
    try { ents = await engZip; } catch (e) { engZip = null; throw e; }
    const f = ents.find(e => e.name === name);
    return f ? f.data : null;
  }
  /* ---- PSP の EBOOT.PBP (題名とアイコンを入れかえる) ---- */
  function makeSfo(title) {
    const ents = [['BOOTABLE', 1], ['CATEGORY', 'MG'], ['DISC_ID', 'UCJS10041'], ['DISC_VERSION', '1.00'], ['PARENTAL_LEVEL', 1], ['PSP_SYSTEM_VER', '1.00'], ['REGION', 32768], ['TITLE', title]];
    const keys = [], data = [], idx = [];
    let klen = 0, dlen = 0;
    for (const [k, v] of ents) {
      const kb = enc.encode(k + '\0'); keys.push(kb);
      let raw, fmt, ln, mx;
      if (typeof v === 'number') { raw = new Uint8Array(4); new DataView(raw.buffer).setUint32(0, v, true); fmt = 0x0404; ln = 4; mx = 4; }
      else {
        let b = enc.encode(v); if (b.length > 127) b = b.slice(0, 127);
        mx = k === 'TITLE' ? 128 : Math.ceil((b.length + 1) / 4) * 4;
        raw = new Uint8Array(mx); raw.set(b); fmt = 0x0204; ln = b.length + 1;
      }
      const e = new DataView(new ArrayBuffer(16));
      e.setUint16(0, klen, true); e.setUint16(2, fmt, true); e.setUint32(4, ln, true); e.setUint32(8, mx, true); e.setUint32(12, dlen, true);
      idx.push(new Uint8Array(e.buffer)); data.push(raw);
      klen += kb.length; dlen += raw.length;
    }
    while (klen % 4) { keys.push(new Uint8Array(1)); klen++; }
    const kstart = 20 + 16 * ents.length, dstart = kstart + klen;
    const out = new Uint8Array(dstart + dlen);
    const dv = new DataView(out.buffer);
    out.set([0, 0x50, 0x53, 0x46]); dv.setUint32(4, 0x0101, true); dv.setUint32(8, kstart, true); dv.setUint32(12, dstart, true); dv.setUint32(16, ents.length, true);
    let p = 20; idx.forEach(x => { out.set(x, p); p += 16; });
    keys.forEach(x => { out.set(x, p); p += x.length; });
    data.forEach(x => { out.set(x, p); p += x.length; });
    return out;
  }
  function rebuildPbp(pbp, title, icon0, pic1) {
    const dv = new DataView(pbp.buffer, pbp.byteOffset, pbp.byteLength);
    if (dv.getUint32(0, false) !== 0x00504250) throw new Error('EBOOT.PBP の形がちがう');
    const offs = []; for (let i = 0; i < 8; i++) offs.push(dv.getUint32(8 + i * 4, true)); offs.push(pbp.length);
    const secs = []; for (let i = 0; i < 8; i++) secs.push(pbp.subarray(offs[i], offs[i + 1]));
    secs[0] = makeSfo(title); if (icon0) secs[1] = icon0; if (pic1) secs[4] = pic1;
    let total = 40; secs.forEach(s => total += s.length);
    const out = new Uint8Array(total), o = new DataView(out.buffer);
    out.set([0, 0x50, 0x42, 0x50]); o.setUint32(4, 0x00010000, true);
    let p = 40; secs.forEach((s, i) => { o.setUint32(8 + i * 4, p, true); out.set(s, p); p += s.length; });
    return out;
  }

  /* data.pak */
  function buildPak(entries) {
    const names = entries.map(e => enc.encode(e.name));
    let isz = 0; names.forEach(n => isz += 2 + n.length + 8);
    let off = 12 + isz;
    const metas = entries.map(e => { const m = { off, size: e.bytes.length }; off += e.bytes.length; return m; });
    const out = new Uint8Array(off), dv = new DataView(out.buffer);
    out.set([78, 86, 80, 75]); dv.setUint32(4, entries.length, true); dv.setUint32(8, isz, true);
    let p = 12;
    entries.forEach((e, i) => { dv.setUint16(p, names[i].length, true); p += 2; out.set(names[i], p); p += names[i].length; dv.setUint32(p, metas[i].off, true); dv.setUint32(p + 4, metas[i].size, true); p += 8; });
    entries.forEach((e, i) => out.set(e.bytes, metas[i].off));
    for (let i = 12; i < out.length; i++) out[i] ^= (0x5A + i * 31 + (i >>> 8)) & 0xFF;
    return out;
  }

  function fontFamily(P) {
    const T = NVSkins.TEMPLATES.find(t => t.id === P.look.template) || NVSkins.TEMPLATES[0];
    const f = P.look.font && P.look.font !== 'template' ? P.look.font : T.font;
    return f === 'serif' ? '"NVSerif","Noto Serif JP","Hiragino Mincho ProN","Yu Mincho",serif' : '"NVSans","Noto Sans JP","Hiragino Sans","Yu Gothic",sans-serif';
  }
  function fileName(s) { return String(s || 'game').replace(/[\\/:*?"<>|#&'%]/g, '_').trim() || 'game'; }

  /* ゲームの中身 (プレビューと書き出しで共通) */
  async function gameFiles(P, o) {
    const W = o.W, H = o.H;
    const fs = o.psp ? (P.settings.pspFont || 16) : Math.round((P.settings.fontSize || 30) * H / 720);
    let customWin = null;
    if (P.look.customWin && P.look.customWin.asset && P.assets[P.look.customWin.asset]) {
      const b = await NVStore.getBlob(P.look.customWin.asset);
      if (b) { const im = await bitmap(b); const sc = o.psp ? 272 / P.height : H / P.height; const c = resizeTo(im, im.width * sc, im.height * sc); customWin = { canvas: c, b: P.look.customWin.b || 30, scale: sc }; }
    }
    const sk = NVSkins.make(P.look.template, fs, { psp: o.psp, customWin });
    const extra = { win_always: 0 };
    const r = NVModel.build(P, { W, H, pathOf: o.pathOf, skinSet: sk.set, extraSet: extra, start: o.start, marks: o.marks });
    for (const ch of '♪♡☆★…―「」『』？！') r.chars.add(ch);
    const font = NVFont.buildFont({ chars: r.chars, size: fs, page: o.psp ? 512 : 1024, family: fontFamily(P) });
    return { r, font, skins: sk };
  }

  async function exportGame(P, target, ui) {
    const log = ui.log || (() => {}), prog = ui.progress || (() => {});
    const psp = target === 'psp';
    const W = psp ? 480 : P.width, H = psp ? 272 : P.height;
    // 音の形を先に決める
    const ext = {};
    for (const id in P.assets) {
      const a = P.assets[id];
      if (IMG.includes(a.kind)) ext[id] = psp ? 'png' : a.ext;
      else if (SND.includes(a.kind)) {
        if (!psp) ext[id] = (a.ext === 'mp3' || a.ext === 'wav') ? a.ext : 'wav';
        else if (a.kind === 'bgm' && a.ext === 'mp3') {
          const b = await NVStore.getBlob(id);
          const rate = b ? NVAudio.mp3Rate(new Uint8Array(await b.slice(0, 131072).arrayBuffer())) : 0;
          ext[id] = rate === 44100 ? 'mp3' : 'wav';
        } else ext[id] = 'wav';
      }
    }
    const pathOf = (id) => 'a/' + id + '.' + (ext[id] || 'bin');
    const { r, font, skins } = await gameFiles(P, { W, H, psp, pathOf });
    if (r.errors.length) { log('直すところがある:'); r.errors.slice(0, 10).forEach(e => log('  ・' + e.msg)); throw new Error('エラーがあるので書き出せない'); }
    const title = fileName(P.title);
    const dir = title + '/';
    const files = [];
    const pak = [];
    const put = (name, bytes, audio) => { if (P.settings.pack && !audio) pak.push({ name, bytes }); else files.push({ name: dir + 'data/' + name, data: bytes }); };
    put('game.nvs', enc.encode(r.nvs));
    put('font.nvf', font.nvf);
    for (let i = 0; i < font.pages.length; i++) put('font_' + i + '.png', await blobBytes(await toBlob(font.pages[i], 'image/png')));
    for (const p in skins.files) put(p, await blobBytes(await toBlob(skins.files[p], 'image/png')));
    log('台本: 命令 ' + r.nvs.split('\n').length + ' 行 ・ 字 ' + font.count + ' 文字');
    const used = Array.from(r.used);
    let n = 0;
    const fullSet = new Set();
    if (P.look.titleBg) fullSet.add(P.look.titleBg);
    if (P.look.menuBg) fullSet.add(P.look.menuBg);
    for (const id of used) {
      n++; prog(0.1 + 0.8 * n / used.length);
      const a = P.assets[id];
      const blob = await NVStore.getBlob(id);
      if (!blob) { log('素材が見つからない: ' + a.name); continue; }
      if (IMG.includes(a.kind)) {
        if (psp) put(pathOf(id), await blobBytes(await pspImage(blob, a.kind, P.width, P.height, a.kind === 'bg' || a.kind === 'cg' || fullSet.has(id))));
        else put(pathOf(id), await blobBytes(blob));
      } else if (SND.includes(a.kind)) {
        const e = ext[id];
        if (e === a.ext) put(pathOf(id), await blobBytes(blob), true);
        else {
          log('音を変換: ' + a.name);
          try {
            const rate = psp ? (a.kind === 'bgm' ? 22050 : a.kind === 'se' ? 22050 : 22050) : 44100;
            const chs = a.kind === 'voice' ? 1 : 2;
            put(pathOf(id), await NVAudio.toWav(await blobBytes(blob), rate, chs), true);
          } catch (err) { log('  変換できなかった: ' + a.name + ' (' + err.message + ')'); }
        }
      }
      if (n % 10 === 0) log('素材 ' + n + '/' + used.length);
    }
    if (P.settings.pack) files.push({ name: dir + 'data.pak', data: buildPak(pak) });
    // エンジン
    if (psp) {
      const pbp = await engineFile(ui.engineBase, 'EBOOT.PBP');
      if (!pbp) throw new Error('PSP 用のエンジン (EBOOT.PBP) がエディタに入っていない');
      const icon = await pspIcon(P);
      const pic1 = P.look.titleBg && P.assets[P.look.titleBg] ? await blobBytes(await toBlob(resizeTo(await bitmap(await NVStore.getBlob(P.look.titleBg)), 480, 272), 'image/png')) : null;
      files.push({ name: dir + 'EBOOT.PBP', data: rebuildPbp(pbp, P.title || 'ノベルゲーム', icon, pic1) });
    } else {
      const exe = await engineFile(ui.engineBase, 'game.exe');
      if (!exe) throw new Error('PC 用のエンジン (game.exe) がエディタに入っていない');
      files.push({ name: dir + title + '.exe', data: P.look.gameIcon && P.assets[P.look.gameIcon] ? await patchExeIcon(exe, P.look.gameIcon) : exe });
      files.push({ name: dir + 'あそびかた.txt', data: enc.encode(P.title + '\r\n\r\n' + title + '.exe をダブルクリックで始まります。\r\nクリック/Enter 進む ・ 右クリック/Esc メニュー ・ ホイール上 ログ ・ Ctrl スキップ ・ F11 フルスクリーン\r\nセーブは このフォルダの save に入ります。\r\n') });
    }
    log('zip にまとめる…');
    const zip = await NVZip.make(files, (p) => prog(0.9 + 0.1 * p));
    prog(1);
    return { blob: zip, name: title + (psp ? '_PSP版' : '_PC版') + '.zip' };
  }

  /* exe のアイコン: 中の 256/48/32/16 の絵 (BMP) を 作品の絵に書きかえる */
  async function patchExeIcon(exe, assetId) {
    const out = new Uint8Array(exe);
    const bm = await bitmap(await NVStore.getBlob(assetId));
    const sq = Math.min(bm.width, bm.height);
    for (const s of [256, 48, 32, 16]) {
      const hdr = new Uint8Array(new Uint32Array([40, s, s * 2]).buffer);
      let at = -1;
      for (let i = 0; i + 16 < out.length; i++) {
        if (out[i] === 40 && out[i + 1] === 0 && out[i + 2] === 0 && out[i + 3] === 0) {
          let ok = true; for (let k = 4; k < 12; k++) if (out[i + k] !== hdr[k]) { ok = false; break; }
          if (ok && out[i + 12] === 1 && out[i + 14] === 32) { at = i; break; }
        }
      }
      if (at < 0) continue;
      const c = cvs(s, s), x = c.getContext('2d');
      x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
      // 角を少し丸く
      const r = s * 0.18; x.beginPath(); x.moveTo(r, 0); x.arcTo(s, 0, s, s, r); x.arcTo(s, s, 0, s, r); x.arcTo(0, s, 0, 0, r); x.arcTo(0, 0, s, 0, r); x.closePath(); x.clip();
      const src = s >= 64 ? bm : resizeTo(bm, Math.round(bm.width * 64 / sq), Math.round(bm.height * 64 / sq));
      const sq2 = Math.min(src.width, src.height);
      x.drawImage(src, (src.width - sq2) / 2, (src.height - sq2) / 2, sq2, sq2, 0, 0, s, s);
      const px = x.getImageData(0, 0, s, s).data;
      let o = at + 40;
      for (let y = s - 1; y >= 0; y--) for (let xx = 0; xx < s; xx++) { const k = (y * s + xx) * 4; out[o++] = px[k + 2]; out[o++] = px[k + 1]; out[o++] = px[k]; out[o++] = px[k + 3]; }
    }
    return out;
  }
  async function pspIcon(P) {
    const c = cvs(144, 80), x = c.getContext('2d');
    const iconId = P.look.gameIcon && P.assets[P.look.gameIcon] ? P.look.gameIcon : null;
    const id = iconId || P.look.titleBg;
    if (id && P.assets[id]) { const bm = await bitmap(await NVStore.getBlob(id)); const s = Math.max(144 / bm.width, 80 / bm.height); x.drawImage(resizeTo(bm, Math.round(bm.width * s), Math.round(bm.height * s)), Math.round((144 - bm.width * s) / 2), Math.round((80 - bm.height * s) / 2)); }
    else { const g = x.createLinearGradient(0, 0, 0, 80); g.addColorStop(0, '#302048'); g.addColorStop(1, '#a05878'); x.fillStyle = g; x.fillRect(0, 0, 144, 80); }
    x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(0, 52, 144, 28);
    x.fillStyle = '#fff'; x.font = 'bold 15px ' + fontFamily(P); x.textAlign = 'center'; x.textBaseline = 'middle';
    let t = P.title || 'ノベルゲーム'; while (x.measureText(t).width > 136 && t.length > 2) t = t.slice(0, -1);
    x.fillText(t, 72, 66);
    return blobBytes(await toBlob(c, 'image/png'));
  }

  /* プロジェクトファイル (zip: project.json + 素材) */
  async function saveProject(P, onProgress) {
    const files = [{ name: 'project.json', data: enc.encode(JSON.stringify(P)) }];
    for (const id in P.assets) {
      const b = await NVStore.getBlob(id);
      if (b) files.push({ name: 'assets/' + id + '.' + (P.assets[id].ext || 'bin'), data: b });
    }
    const blob = await NVZip.make(files, onProgress);
    return { blob, name: fileName(P.title) + '_プロジェクト.zip' };
  }
  async function loadProject(file) {
    const entries = await NVZip.read(file);
    const pj = entries.find(e => e.name === 'project.json');
    if (!pj) throw new Error('コショウノベルのプロジェクトファイルではない');
    const P = JSON.parse(new TextDecoder().decode(pj.data));
    const blobs = {};
    for (const e of entries) {
      const m = e.name.match(/^assets\/([^.\/]+)\./);
      if (m) blobs[m[1]] = e.data;
    }
    return { P, blobs };
  }

  root.NVExport = { exportGame, gameFiles, pspImage, resizeTo, saveProject, loadProject, fontFamily, fileName, toBlob, bitmap };
})(this);
