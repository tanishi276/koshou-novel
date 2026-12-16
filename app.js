/*
 * app.js - コショウノベル エディタ (iPad でも PC でも。データはブラウザの中に保存)
 */
(function () {
  'use strict';
  const M = NVModel, ST = NVStore;
  const $ = (s, r) => (r || document).querySelector(s);
  function h(tag, a, ...kids) {
    const e = document.createElement(tag);
    if (a) for (const k in a) {
      const v = a[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(e.style, v);
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'value') e.value = v;
      else if (k === 'checked') e.checked = !!v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c.nodeType ? c : document.createTextNode(String(c)));
    return e;
  }
  const ENGINE = 'engine/';
  const PEN = 'コショウ';
  const KIND_NAME = { bg: '背景', cg: 'イベントCG', chara: '立ち絵', bgm: 'BGM', se: '効果音', voice: 'ボイス', system: 'タイトル・メニューの絵' };
  const COLORS = ['#3E6DA6', '#2E7D5B', '#C2365F', '#8A4FC2', '#B7791F', '#2B7A8C', '#7A4E2E', '#4A4A58'];
  const TAG = {
    bg: ['背景', '#8A6A3E', '#F5EBDD'], cg: ['CG', '#9E2549', '#FBE3EA'], show: ['登場', '#2E7D5B', '#E1F2E9'], hide: ['退場', '#5B6470', '#ECEFF2'],
    bgm: ['BGM', '#3E6DA6', '#E5EEF8'], se: ['効果音', '#2B7A8C', '#E0F1F4'], choice: ['選択肢', '#8A4FC2', '#EFE5FA'], jump: ['話へ', '#7A4E2E', '#F3EAE2'],
    effect: ['演出', '#4A4A58', '#EEEDF2'], branch: ['ルート分岐', '#8A4FC2', '#EFE5FA'], cam: ['カメラ', '#2B7A8C', '#E0F1F4'], nvl: ['全画面', '#4A4A58', '#EEEDF2'], page: ['ページ', '#4A4A58', '#EEEDF2'], credits: ['スタッフ', '#B7791F', '#FBF1DE'], set: ['フラグ', '#B7791F', '#FBF1DE'], if: ['もし', '#B7791F', '#FBF1DE'], end: ['おわり', '#C53030', '#FCE8E8'],
  };

  // ================= 状態 =================
  let P = null;            // いまのプロジェクト
  let view = 'home', tab = 'scen', sceneId = null, cardId = null, mode = 'cards', speaker = null, inspOpen = false;
  let undoS = [], redoS = [], saveT = 0, lastSaved = 0;
  let built = null;        // チェック結果
  const app = $('#app');

  function toast(msg, ms) {
    const t = h('div', { class: 'toast' }, msg);
    document.body.append(t);
    setTimeout(() => t.remove(), ms || 2200);
  }
  function scene() { return P.scenes.find(s => s.id === sceneId) || P.scenes[0]; }
  function cardIndex() { const s = scene(); return s ? s.cards.findIndex(c => c.id === cardId) : -1; }
  function charaOf(id) { return P.chars.find(c => c.id === id); }
  function assetsOf(kind) { return Object.values(P.assets).filter(a => a.kind === kind).sort((a, b) => a.name.localeCompare(b.name, 'ja')); }
  function aName(id) { return P.assets[id] ? P.assets[id].name : '(なし)'; }

  // ================= 変更と保存・元にもどす =================
  function change(fn, opt) {
    undoS.push(JSON.stringify(P)); if (undoS.length > 80) undoS.shift();
    redoS = [];
    fn();
    dirty(opt);
  }
  // 元にもどす の記録は、開きなおしても残す (最新 30 回ぶん)
  function saveUndo() { try { localStorage.setItem('kn-undo-' + P.id, JSON.stringify(undoS.slice(-30))); } catch (e) { try { localStorage.removeItem('kn-undo-' + P.id); } catch (e2) { } } }
  function loadUndo(id) { try { const v = JSON.parse(localStorage.getItem('kn-undo-' + id) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function dirty(opt) {
    clearTimeout(saveT);
    setSave('…');
    saveT = setTimeout(save, 600);
    check();
    if (!opt || !opt.quiet) render();
  }
  async function save() {
    if (!P) return;
    try { await ST.putProject(P); lastSaved = Date.now(); setSave('保存しました'); saveUndo(); }
    catch (e) { setSave('保存できなかった'); toast('保存できなかった: ' + e.message, 5000); }
  }
  function setSave(t) { const e = $('#saveState'); if (e) e.textContent = t; }
  function undo() { if (!undoS.length) return; redoS.push(JSON.stringify(P)); P = JSON.parse(undoS.pop()); dirty(); }
  function redo() { if (!redoS.length) return; undoS.push(JSON.stringify(P)); P = JSON.parse(redoS.pop()); dirty(); }
  function check() {
    try { built = M.build(P, { W: P.width, H: P.height, pathOf: (id) => 'a/' + id }); } catch (e) { built = { errors: [{ msg: '中のエラー: ' + e.message }], warnings: [] }; console.error(e); }
  }
  function cardErr(c) { if (!built) return null; const e = built.errors.find(x => x.card === c.id); return e ? e.msg : null; }

  // ================= シート (下から出る窓) =================
  let sheetClose = null;
  function sheet(title, body, buttons, onClose) {
    closeSheet();
    const bg = h('div', { id: 'sheetBg', onclick: (e) => { if (e.target.id === 'sheetBg') closeSheet(); } },
      h('div', { id: 'sheet' },
        h('div', { class: 'sh' }, h('span', { class: 'grow' }, title), h('button', { class: 'ghost', 'aria-label': '閉じる', onclick: closeSheet }, '✕')),
        h('div', { class: 'sb' }, body),
        buttons && buttons.length ? h('div', { class: 'sf' }, buttons.map(b => h('button', { class: b.cls || '', onclick: async () => { const r = b.fn ? await b.fn() : undefined; if (r !== false && $('#sheetBg') === bg) closeSheet(); } }, b.label))) : null));
    document.body.append(bg);
    sheetClose = onClose || null;
    return bg;
  }
  function closeSheet() { const b = $('#sheetBg'); if (b) b.remove(); stopAudio(); if (sheetClose) { const f = sheetClose; sheetClose = null; f(); } }
  function ask(title, def, hint) {
    return new Promise(res => {
      let done = false;
      const inp = h('input', { type: 'text', value: def || '' });
      const fin = (v) => { if (done) return; done = true; res(v); };
      sheet(title, h('div', null, hint ? h('p', { class: 'hint' }, hint) : null, inp), [{ label: 'やめる', fn: () => fin(null) }, { label: 'OK', cls: 'pri', fn: () => fin(inp.value.trim()) }], () => fin(null));
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { fin(inp.value.trim()); closeSheet(); } });
      setTimeout(() => inp.focus(), 80);
    });
  }
  function confirmSheet(title, msg, okLabel) {
    return new Promise(res => {
      let done = false; const fin = (v) => { if (!done) { done = true; res(v); } };
      sheet(title, h('p', null, msg), [{ label: 'やめる', fn: () => fin(false) }, { label: okLabel || 'OK', cls: 'pri', fn: () => fin(true) }], () => fin(false));
    });
  }
  let audioEl = null;
  async function playAudio(id) { stopAudio(); const u = await ST.url(id); if (!u) return; audioEl = new Audio(u); audioEl.play().catch(() => {}); }
  function stopAudio() { if (audioEl) { audioEl.pause(); audioEl = null; } }

  // iPad のキーボード: 下のバーを キーボードの上に
  if (window.visualViewport) {
    const upd = () => { const kb = Math.max(0, window.innerHeight - visualViewport.height - visualViewport.offsetTop); document.documentElement.style.setProperty('--kb', kb + 'px'); };
    visualViewport.addEventListener('resize', upd); visualViewport.addEventListener('scroll', upd);
  }

  // ================= 素材を取りこむ =================
  const IMG_KINDS = ['bg', 'cg', 'chara', 'system'];
  function pickFiles(accept, multiple) {
    return new Promise(res => {
      const i = h('input', { type: 'file', accept, multiple: multiple ? true : null, style: { display: 'none' } });
      i.addEventListener('change', () => { res(Array.from(i.files || [])); i.remove(); });
      document.body.append(i); i.click();
    });
  }
  const toBlob = (cv, type, q) => new Promise(r => cv.toBlob(r, type, q));
  async function processImage(file, kind) {
    let bmp;
    try { bmp = await createImageBitmap(file); } catch (e) { throw new Error(file.name + ' は読めない画像 (PNG か JPEG にしてね)'); }
    let w = bmp.width, h2 = bmp.height, W = P.width, H = P.height;
    let tw = w, th = h2;
    if ((kind === 'bg' || kind === 'cg' || kind === 'system') && (w > W * 1.3 || h2 > H * 1.3)) { const s = Math.max(W / w, H / h2); tw = Math.round(w * s); th = Math.round(h2 * s); }
    if (kind === 'chara' && h2 > H * 1.15) { const s = H * 1.05 / h2; tw = Math.round(w * s); th = Math.round(h2 * s); }
    let blob = file, ext = (file.name.split('.').pop() || '').toLowerCase();
    if (ext === 'jpeg') ext = 'jpg';
    if (tw !== w || th !== h2 || !['png', 'jpg'].includes(ext)) {
      const c = NVExport.resizeTo(bmp, tw, th);
      const alpha = kind === 'chara' || ext === 'png';
      blob = await toBlob(c, alpha ? 'image/png' : 'image/jpeg', 0.92);
      ext = alpha ? 'png' : 'jpg';
    }
    const tc = NVExport.resizeTo(bmp, Math.max(1, Math.round(tw * Math.min(1, 240 / Math.max(tw, th)))), Math.max(1, Math.round(th * Math.min(1, 240 / Math.max(tw, th)))));
    const thumb = await toBlob(tc, kind === 'chara' ? 'image/png' : 'image/jpeg', 0.8);
    return { blob, ext, w: tw, h: th, thumb, resized: tw !== w };
  }
  async function addFiles(files, kind, extra) {
    const ids = [];
    let n = 0, resized = 0;
    for (const f of files) {
      n++;
      toast('取りこみ中 ' + n + '/' + files.length, 800);
      const id = M.uid('a');
      const name = (f.name || '素材').replace(/\.[^.]+$/, '');
      try {
        if (IMG_KINDS.includes(kind)) {
          const r = await processImage(f, kind);
          await ST.putBlob(id, r.blob); await ST.putThumb(id, r.thumb);
          P.assets[id] = Object.assign({ id, kind, name, ext: r.ext, w: r.w, h: r.h }, extra || {});
          if (r.resized) resized++;
        } else {
          let ext = (f.name.split('.').pop() || '').toLowerCase();
          if (!['mp3', 'wav', 'ogg', 'm4a', 'aac'].includes(ext)) { toast(f.name + ' は音のファイルではないみたい', 3000); continue; }
          await ST.putBlob(id, f);
          P.assets[id] = Object.assign({ id, kind, name, ext }, extra || {});
        }
        ids.push(id);
      } catch (e) { toast(e.message, 4000); }
    }
    if (resized) toast(resized + ' 枚を ゲームの画面に合わせて小さくした');
    return ids;
  }
  function usage(id) {
    let n = 0;
    for (const s of P.scenes) for (const c of s.cards) if (c.asset === id || c.voice === id) n++;
    for (const ch of P.chars) for (const e of ch.exprs) if (e.asset === id) n++;
    for (const k of ['titleBg', 'titleLogo', 'titleBgm', 'menuBg']) if (P.look[k] === id) n++;
    return n;
  }

  // ================= 絵 (小さな見本) =================
  function imgEl(id, cls) {
    const im = h('img', { class: cls || '', alt: '' });
    ST.thumbUrl(id).then(u => { if (u) im.src = u; });
    return im;
  }
  const bmpCache = new Map();
  async function bmpOf(id, full) {
    const k = id + (full ? ':f' : ':t');
    if (bmpCache.has(k)) return bmpCache.get(k);
    const p = (async () => { const b = full ? await ST.getBlob(id) : (await ST.getThumb(id)) || (await ST.getBlob(id)); return b ? createImageBitmap(b) : null; })();
    bmpCache.set(k, p);
    return p;
  }

  /* カードの時点の画面 (かんたんな見本。本物は ▶ で) */
  const skinCache = new Map();
  function skinsFor(tpl, fs) { const k = tpl + ':' + fs; if (!skinCache.has(k)) skinCache.set(k, NVSkins.make(tpl, fs, {})); return skinCache.get(k); }
  function nine(x, img, b, X, Y, W, H) {
    if (!img) return;
    const iw = img.width, ih = img.height; b = Math.min(b, iw / 2 - 1, ih / 2 - 1); if (b < 0) b = 0;
    const bw = Math.min(b, W / 2), bh = Math.min(b, H / 2);
    const sx = [0, b, iw - b], sw = [b, iw - 2 * b, b], sy = [0, b, ih - b], sh = [b, ih - 2 * b, b];
    const dx = [X, X + bw, X + W - bw], dw = [bw, W - 2 * bw, bw], dy = [Y, Y + bh, Y + H - bh], dh = [bh, H - 2 * bh, bh];
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) if (sw[i] > 0 && sh[j] > 0 && dw[i] > 0 && dh[j] > 0) x.drawImage(img, sx[i], sy[j], sw[i], sh[j], dx[i], dy[j], dw[i], dh[j]);
  }
  async function drawPreview(cv, sc, idx) {
    const W = P.width, H = P.height, cw = cv.width, ch = cv.height, k = cw / W;
    const x = cv.getContext('2d');
    // その時点の状態
    let bg = null, say = null; const shown = new Map();
    // 選択肢の行き先の話は、元の話の終わりの状態を引きつぐ
    const chain = []; let cur = sc;
    for (let d = 0; d < 6; d++) {
      const par = M.parentOf(P, cur, [sc, ...chain]);
      if (!par || chain.includes(par) || par === sc) break;
      chain.unshift(par); cur = par;
    }
    const seq = [];
    chain.forEach(x => x.cards.forEach(c => seq.push(c)));
    for (let i = 0; i <= idx && i < sc.cards.length; i++) seq.push(sc.cards[i]);
    let cam = null, nvl = false, page = [];
    for (let i = 0; i < seq.length; i++) {
      const c = seq[i];
      if (c.t === 'nvl') { nvl = !!c.on; page = []; }
      else if (c.t === 'page') page = [];
      else if (c.t === 'say' && nvl) page.push(c);
      if (c.t === 'cg' && !c.keepChars) shown.clear();
      if (c.t === 'bg' || c.t === 'cg') { if (bg !== c.asset) cam = null; bg = c.asset; }
      else if (c.t === 'cam') cam = (c.zoom || 100) > 100.5 ? { z: (c.zoom || 100) / 100, x: c.x != null ? c.x : 50, y: c.y != null ? c.y : 50 } : null;
      else if (c.t === 'show') { const C = charaOf(c.chara); if (C) { const e = C.exprs.find(e => e.name === c.expr) || C.exprs[0]; if (e) shown.set(C.id, { asset: e.asset, pos: c.pos || C.pos || 'center' }); } }
      else if (c.t === 'hide') { if (c.chara === '*') shown.clear(); else shown.delete(c.chara); }
      else if (c.t === 'say') { say = c; if (c.chara && c.expr && shown.has(c.chara)) { const C = charaOf(c.chara); const e = C && C.exprs.find(e => e.name === c.expr); if (e) shown.get(c.chara).asset = e.asset; } }
      if (c.t === 'bg' || c.t === 'cg' || c.t === 'choice' || c.t === 'jump') say = null;
    }
    const imgs = await Promise.all([bg ? bmpOf(bg, true) : null, ...Array.from(shown.values()).map(s => bmpOf(s.asset, true))]);
    x.fillStyle = '#000'; x.fillRect(0, 0, cw, ch);
    if (imgs[0]) {
      const im = imgs[0];
      if (cam) { const r = camRect(im.width, im.height, cw / ch, cam); x.drawImage(im, r.x, r.y, r.w, r.h, 0, 0, cw, ch); }
      else { const s = Math.max(cw / im.width, ch / im.height); x.drawImage(im, (cw - im.width * s) / 2, (ch - im.height * s) / 2, im.width * s, im.height * s); }
    }
    Array.from(shown.values()).forEach((s, i) => {
      const im = imgs[i + 1]; if (!im) return;
      const w = im.width * k, hh = im.height * k, cx = (M.POS[s.pos] || 50) / 100 * cw;
      x.drawImage(im, cx - w / 2, ch - hh, w, hh);
    });
    if (say && !nvl) {
      const fs = Math.round((P.settings.fontSize || 30) * k * H / 720) || 8;
      const sk = skinsFor(P.look.template, fs);
      const L = (key, d) => (sk.set[key] !== undefined ? sk.set[key] / 100 : d);
      const lh = fs * 1.55, pad = fs * L('lay_win_pad', 0.8), mx = fs * L('lay_win_mx', 0.6), mb = fs * L('lay_win_mb', 0.6);
      const wh = pad * 2 + lh * 3 + fs * 1.25, wy = ch - wh - mb;
      x.globalAlpha = (P.look.winAlpha || 100) / 100;
      nine(x, sk.files[sk.set.skin_win], sk.set.skin_win_b, mx, wy, cw - mx * 2, wh);
      x.globalAlpha = 1;
      const fam = NVExport.fontFamily(P);
      x.font = fs + 'px ' + fam; x.textBaseline = 'top';
      const C = say.chara ? charaOf(say.chara) : null;
      if (C) {
        const nw = x.measureText(C.name).width + fs * L('lay_name_padx', 1.4), nh = fs * L('lay_name_h', 1.63);
        const nx = mx + fs * L('lay_name_x', 0.6), ny = wy + fs * L('lay_name_y', -1.33);
        nine(x, sk.files[sk.set.skin_name], sk.set.skin_name_b, nx, ny, nw, nh);
        x.fillStyle = C.color && C.color !== '#4A4A58' ? C.color : sk.template.col.name;
        x.fillText(C.name, nx + (nw - x.measureText(C.name).width) / 2, ny + (nh - fs) / 2);
      }
      x.fillStyle = sk.template.col.text;
      const tx = mx + fs * L('lay_text_x', 1.4), maxw = cw - tx * 2;
      drawRich(x, quoteOf(say), tx, wy + pad + (lh - fs) / 2, maxw, fs, lh, wy + wh - pad * 0.5, sk.template.col.text);
    }
    if (nvl && page.length) {
      const fs = Math.round((P.settings.fontSize || 30) * k * H / 720) || 8, lh = fs * 1.55;
      const sk = skinsFor(P.look.template, fs);
      x.fillStyle = 'rgba(0,0,0,.72)'; x.fillRect(0, 0, cw, ch);
      x.font = fs + 'px ' + NVExport.fontFamily(P); x.textBaseline = 'top';
      let yy = fs * 1.2;
      for (const c of page) {
        const C = c.chara ? charaOf(c.chara) : null;
        yy = drawRich(x, (C ? C.name : '') + quoteOf(c), fs * 1.4, yy, cw - fs * 2.8, fs, lh, ch - fs, '#fff') + lh * 0.3;
      }
      void sk;
    }
  }
  /* その場所で キャラが出ているか (前の話からの引きつぎも見る) */
  function shownAt(sc, idx, id) {
    const chain = []; let cur = sc;
    for (let d = 0; d < 6; d++) { const par = M.parentOf(P, cur, [sc, ...chain]); if (!par || chain.includes(par) || par === sc) break; chain.unshift(par); cur = par; }
    const seq = []; chain.forEach(x => x.cards.forEach(c => seq.push(c))); for (let i = 0; i < idx; i++) seq.push(sc.cards[i]);
    let on = false;
    seq.forEach(c => { if (c.t === 'show' && c.chara === id) on = true; else if (c.t === 'hide' && (c.chara === id || c.chara === '*')) on = false; else if (c.t === 'cg' && !c.keepChars) on = false; });
    return on;
  }
  function quoteOf(say) {
    let t = say.text || '';
    if (say.chara && P.settings.quote !== false && !/^[「『（(]/.test(M.markupPlain(t))) t = '「' + t + '」';
    return t;
  }
  /* 飾りつきの字を、エンジンと同じように並べて描く (大きい字は行を下へ押す)。もどり値: つぎの行の y */
  function drawRich(x, text, tx, y0, maxw, fs, lh, ymax, col) {
    const gl = [];
    const sizes = { '大': 1.5, '特大': 2, '小': 0.7 };
    const walk = (arr, st) => arr.forEach(n => {
      if (n.text != null) { [...n.text].forEach(ch => gl.push({ ch, rel: st.rel, col: st.col })); return; }
      const ns = Object.assign({}, st);
      if (sizes[n.tag]) ns.rel = sizes[n.tag];
      if (n.tag === '色') ns.col = M.MK_COLORS[n.val] || (/^#?[0-9a-f]{6}$/i.test(n.val) ? '#' + n.val.replace('#', '') : '#E0455A');
      walk(n.kids, ns);
    });
    walk(M.parseMarkup(String(text || '')), { rel: 1, col: col });
    const fam = x.font.replace(/^[\d.]+px /, '');
    let lx = 0, y = 0, lm = 1, line = [];
    const lines = [];
    const flush = () => { lines.push({ g: line, y }); y += lh * lm; lm = 1; line = []; lx = 0; };
    for (const g of gl) {
      if (g.ch === '\n') { flush(); continue; }
      x.font = (fs * g.rel) + 'px ' + fam;
      const a = x.measureText(g.ch).width;
      if (lx + a > maxw && lx > 0 && !/[、。，．）」』！？…ー]/.test(g.ch)) flush();
      if (g.rel > lm) { y += lh * (g.rel - lm) * 0.8; lm = g.rel; }
      line.push(Object.assign({ x: lx, a }, g)); lx += a;
    }
    flush();
    for (const L of lines) {
      for (const g of L.g) {
        const yy = y0 + L.y + fs * (1 - g.rel);
        if (yy + fs * g.rel > ymax + fs * 0.2) continue;   // 窓からはみ出す字は描かない (エンジンと同じく見えない)
        x.font = (fs * g.rel) + 'px ' + fam; x.fillStyle = g.col;
        x.fillText(g.ch, tx + g.x, yy);
      }
    }
    x.font = fs + 'px ' + fam;
    return y0 + y;
  }

  /* カメラで見る範囲 (エンジンと同じ計算) */
  function camRect(iw, ih, ra, cam) {
    let vw = iw, vh = iw / ra; if (vh > ih) { vh = ih; vw = ih * ra; }
    vw /= cam.z; vh /= cam.z;
    let px = iw * cam.x / 100 - vw / 2, py = ih * cam.y / 100 - vh / 2;
    px = Math.max(0, Math.min(iw - vw, px)); py = Math.max(0, Math.min(ih - vh, py));
    return { x: px, y: py, w: vw, h: vh };
  }
  /* 文字の飾りを カードの一覧で それっぽく見せる */
  function markupView(t) {
    const walk = (arr) => arr.map(n => {
      if (n.text != null) return document.createTextNode(n.text);
      const kids = walk(n.kids);
      switch (n.tag) {
        case '大': return h('span', { style: { fontSize: '1.3em', fontWeight: 700 } }, kids);
        case '特大': return h('span', { style: { fontSize: '1.6em', fontWeight: 700 } }, kids);
        case '小': return h('span', { style: { fontSize: '0.8em' } }, kids);
        case '色': return h('span', { style: { color: M.MK_COLORS[n.val] || (/^#?[0-9a-f]{6}$/i.test(n.val) ? '#' + n.val.replace('#', '') : '#E0455A') } }, kids);
        case 'ルビ': return h('ruby', null, kids, h('rt', null, n.val));
        case 'ゆっくり': return h('span', { class: 'mk-slow', title: 'ゆっくり出る' }, kids);
        case '一気': return h('span', { class: 'mk-fast', title: '一気に出る' }, kids);
        case '待つ': return h('span', { class: 'mk-wait', title: '少し待つ' }, '⏸', kids);
      }
      return kids;
    });
    return walk(M.parseMarkup(String(t || '')));
  }
  /* 文章欄: 飾りを 記号ではなく 見た目で出す (中身は {大|..} の書き方で保存) */
  const MK_NAME = { '大': '大', '特大': '特大', '小': '小', 'ゆっくり': 'ゆっくり', '一気': '一気', '色': '色', 'ルビ': 'ルビ', '待つ': '間' };
  function mkNodes(t) {
    const walk = (arr) => arr.map(n => {
      if (n.text != null) return document.createTextNode(n.text);
      const kids = walk(n.kids);
      if (n.tag === '待つ') return h('span', { class: 'mk-wait', contenteditable: 'false', 'data-mk': '待つ', 'data-v': n.val || '' }, '⏸' + (n.val ? n.val + '秒' : ''));
      if (n.tag === 'ルビ') return h('ruby', { 'data-mk': 'ルビ', 'data-v': n.val }, kids, h('rt', { contenteditable: 'false' }, n.val));
      const el = markupView('{' + n.tag + (n.val ? ':' + n.val : '') + '|x}')[0];
      const sp = h('span', { 'data-mk': n.tag, 'data-v': n.val || '', class: (el.className || '') + ' mk' });
      sp.style.cssText = el.style.cssText; sp.append(...kids);
      return sp;
    });
    return walk(M.parseMarkup(String(t || '')));
  }
  function mkSerialize(root) {
    const esc = (x) => x.replace(/ /g, ' ').replace(/\{/g, '｛').replace(/\}/g, '｝');
    const ser = (node) => {
      let out = '';
      node.childNodes.forEach((ch, i) => {
        if (ch.nodeType === 3) { out += esc(ch.nodeValue); return; }
        if (ch.nodeType !== 1) return;
        const tag = ch.tagName;
        if (tag === 'RT') return;
        if (tag === 'BR') { if (!ch.hasAttribute('data-tail')) out += '\n'; return; }
        const mk = ch.getAttribute('data-mk');
        if (mk === '待つ') { out += '{待つ' + (ch.getAttribute('data-v') ? ':' + ch.getAttribute('data-v') : '') + '}'; return; }
        const inner = ser(ch);
        if (mk && inner) { const v = ch.getAttribute('data-v'); out += '{' + mk + (v ? ':' + v : '') + '|' + inner + '}'; return; }
        if ((tag === 'DIV' || tag === 'P') && i > 0 && !out.endsWith('\n')) out += '\n';
        out += inner;
      });
      return out;
    };
    return ser(root).replace(/\n+$/, '');
  }
  function richText(text, onCommit) {
    const ed = h('div', { class: 'rich', contenteditable: 'true', role: 'textbox', 'aria-multiline': 'true', 'aria-label': '文章', spellcheck: 'false' });
    const fill = (t) => { ed.innerHTML = ''; ed.append(...mkNodes(t), h('br', { 'data-tail': '' })); };
    fill(text);
    ed.getText = () => mkSerialize(ed);
    ed.commit = () => onCommit(ed.getText());
    ed.addEventListener('blur', () => ed.commit());
    ed.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); insertAtCaret(ed, document.createTextNode('\n')); }
    });
    ed.addEventListener('paste', (e) => { e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData('text/plain'); insertAtCaret(ed, document.createTextNode(M.markupPlain(t))); });
    return ed;
  }
  function insertAtCaret(ed, node) {
    const sel = getSelection(); if (!sel.rangeCount || !ed.contains(sel.anchorNode)) { ed.insertBefore(node, ed.lastChild); return; }
    const r = sel.getRangeAt(0); r.deleteContents(); r.insertNode(node); r.setStartAfter(node); r.collapse(true); sel.removeAllRanges(); sel.addRange(r);
  }
  /* 文章欄の上の 飾りボタン */
  function markupBar(ed, onChange) {
    let saved = null;
    const keep = () => { const sel = getSelection(); if (sel.rangeCount && ed.contains(sel.getRangeAt(0).commonAncestorContainer)) saved = sel.getRangeAt(0).cloneRange(); };
    if (window.__mkKeep) document.removeEventListener('selectionchange', window.__mkKeep);
    window.__mkKeep = keep; document.addEventListener('selectionchange', keep);
    const range = () => { keep(); return saved && ed.contains(saved.commonAncestorContainer) ? saved : null; };
    const done = () => { onChange(); };
    const wrap = (tag, val) => {
      const r = range();
      if (tag === '待つ') {
        const n = h('span', { class: 'mk-wait', contenteditable: 'false', 'data-mk': '待つ', 'data-v': val || '' }, '⏸');
        if (r) { r.collapse(false); r.insertNode(n); } else ed.insertBefore(n, ed.lastChild);
        done(); return;
      }
      if (!r || r.collapsed || !r.toString().trim()) { toast('先に、飾りたい字を選んでね (なぞって選ぶ)', 2500); return; }
      const frag = r.extractContents();
      let el;
      if (tag === 'ルビ') { el = h('ruby', { 'data-mk': 'ルビ', 'data-v': val }); frag.querySelectorAll && frag.querySelectorAll('rt').forEach(x => x.remove()); el.append(frag, h('rt', { contenteditable: 'false' }, val)); }
      else { el = h('span', { 'data-mk': tag, 'data-v': val || '' }); el.append(frag); }
      r.insertNode(el);
      done();
    };
    const unwrapEl = (el) => {
      if (el.getAttribute('data-mk') === '待つ') { el.remove(); return; }
      el.querySelectorAll(':scope > rt').forEach(x => x.remove());
      el.replaceWith(...el.childNodes);
    };
    const B = (label, fn, title) => h('button', { type: 'button', title: title || label, onpointerdown: (e) => { keep(); e.preventDefault(); }, onclick: fn }, label);
    return h('div', { class: 'mkbar' },
      B('大', () => wrap('大'), '大きく'), B('特大', () => wrap('特大'), 'もっと大きく'), B('小', () => wrap('小'), '小さく'),
      B('色', () => {
        const r = range();
        if (!r || r.collapsed) { toast('先に、色を変えたい字を選んでね', 2500); return; }
        const rr = r.cloneRange();
        const box = h('div', { class: 'swatches' });
        Object.entries(M.MK_COLORS).forEach(([n, c]) => box.append(h('button', { 'aria-label': n, title: n, style: { background: c }, onclick: () => { closeSheet(); saved = rr; wrap('色', n); } })));
        sheet('字の色', box);
      }),
      B('ルビ', async () => {
        const r = range();
        if (!r || r.collapsed) { toast('先に、ルビをふる字を選んでね', 2500); return; }
        const rr = r.cloneRange();
        const v = await ask('ルビ (よみがな)', '', '「' + rr.toString() + '」の上に小さく出る字');
        if (!v) return; saved = rr; wrap('ルビ', v);
      }),
      B('ゆっくり', () => wrap('ゆっくり'), '選んだ字をゆっくり出す'), B('一気', () => wrap('一気'), '選んだ字を一気に出す'), B('⏸ 間', () => wrap('待つ'), 'ここで少し待つ'),
      B('飾りを消す', () => {
        const r = range();
        const all = Array.from(ed.querySelectorAll('[data-mk]'));
        let hit;
        if (!r) hit = all;
        else if (r.collapsed) { let n = r.startContainer; hit = []; while (n && n !== ed) { if (n.nodeType === 1 && n.hasAttribute('data-mk')) hit.push(n); n = n.parentNode; } if (!hit.length) { toast('飾りの中に カーソルを置くか、字を選んでから押してね', 2500); return; } hit = hit.slice(0, 1); }
        else hit = all.filter(el => r.intersectsNode(el));
        if (!hit.length) { toast('選んだところに 飾りはないよ', 2000); return; }
        hit.reverse().forEach(unwrapEl); done();
      }, 'カーソルのある飾り (字を選んでいれば その中の飾り全部) を消す'));
  }
  // ================= 描く =================
  // 入力欄から 別のボタンへ指を動かしたとき: 欄の「変更」で画面を作りなおすと、押したボタンが消えてタップが効かなくなる。
  // 指が離れて タップが終わるまで、作りなおしを待つ。
  // タッチでは 指を離したあとに change → click が来るので、離してから少しのあいだ (click が来るまで) も待つ。
  let ptrDown = false, ptrUpAt = 0, renderLater = false, renderLaterT = 0;
  const flushLater = () => { clearTimeout(renderLaterT); if (renderLater) { renderLater = false; render(); } };
  window.addEventListener('pointerdown', () => { ptrDown = true; }, true);
  const ptrEnd = () => { if (!ptrDown) return; ptrDown = false; ptrUpAt = Date.now(); if (renderLater) { clearTimeout(renderLaterT); renderLaterT = setTimeout(flushLater, 700); } };
  window.addEventListener('pointerup', ptrEnd, true);
  window.addEventListener('pointercancel', ptrEnd, true);
  window.addEventListener('click', () => { if (renderLater) setTimeout(flushLater, 0); }, true);
  function render() {
    const ev = window.event;
    if ((ptrDown || Date.now() - ptrUpAt < 700) && ev && /^(change|blur|focusout)$/.test(ev.type)) { renderLater = true; clearTimeout(renderLaterT); renderLaterT = setTimeout(flushLater, ptrDown ? 1500 : 700); return; }
    renderLater = false; clearTimeout(renderLaterT);
    app.innerHTML = '';
    if (view === 'home' || !P) { renderHome(); return; }
    app.append(renderBar());
    const v = h('div', { id: 'view' });
    app.append(v);
    if (tab === 'scen') renderScen(v);
    else if (tab === 'chara') renderCharas(v);
    else if (tab === 'asset') renderAssets(v);
    else if (tab === 'look') renderLook(v);
    else if (tab === 'map') renderMap(v);
    else renderSettings(v);
  }

  function backupAgo(t) { if (!t) return 'まだ'; const d = Math.floor((Date.now() - t) / 86400000); return d <= 0 ? '今日' : d + '日前'; }
  function backupDue() { if (!P) return false; const n = P.scenes.reduce((a, x) => a + x.cards.length, 0); if (n < 15) return false; return !P.lastBackup || Date.now() - P.lastBackup > 5 * 86400000; }
  function renderBar() {
    const T = [['scen', 'シナリオ'], ['map', 'ルート'], ['chara', 'キャラ'], ['asset', '素材'], ['look', '見た目'], ['set', '設定']];
    return h('div', { id: 'bar' },
      h('button', { class: 'ghost', 'aria-label': 'ホームへ', onclick: async () => { await save(); view = 'home'; P = null; try { localStorage.removeItem('kn-last'); } catch (e) { } render(); } }, '‹ ', h('span', { class: 'hm' }, 'ホーム'), h('span', { class: 'ht' }, P.title)),
      h('span', { class: 'title' }, P.title),
      h('div', { id: 'tabs' }, T.map(([k, n]) => h('button', { class: tab === k ? 'on' : '', onclick: () => { tab = k; render(); } }, n))),
      h('span', { class: 'grow' }),
      h('span', { id: 'saveState', class: 'save' }, lastSaved ? '保存しました' : ''),
      backupDue() ? h('button', { class: 'ghost backup', title: 'プロジェクトファイルに控えを保存', onclick: doSaveProject }, '💾', h('span', { class: 'bl' }, ' 控え'), h('span', { class: 'ago' }, ' ' + backupAgo(P.lastBackup))) : null,
      h('button', { class: 'ghost icon', onclick: openLint, title: 'チェック', 'aria-label': 'チェック' }, '✓'),
      h('button', { class: 'ghost icon', 'aria-label': '元にもどす', title: '元にもどす', disabled: !undoS.length, onclick: undo }, '↶'),
      h('button', { class: 'ghost icon', 'aria-label': 'やり直す', title: 'やり直す', disabled: !redoS.length, onclick: redo }, '↷'),
      h('button', { onclick: openExport }, '書き出す'),
      h('button', { class: 'pri', 'aria-label': '遊んでみる', onclick: () => openPlay(null) }, '▶', h('span', { class: 'lbl' }, ' 遊んでみる')));
  }

  // ---------------- ホーム ----------------
  async function renderHome() {
    const box = h('div', { class: 'home scroll' },
      h('h1', null, 'コショウノベル'),
      h('div', { class: 'hint' }, 'ノベルゲームを作る。作ったものは この ' + (navigator.userAgent.includes('iPad') || navigator.maxTouchPoints > 1 ? 'iPad' : 'ブラウザ') + ' の中に保存されるよ。'),
      h('div', { class: 'row', style: { marginTop: '14px' } },
        h('button', { class: 'pri', onclick: newProjectSheet }, '＋ 新しく作る'),
        h('button', { onclick: importProject }, 'プロジェクトファイルを開く'),
        h('button', { onclick: openSample }, '見本のゲームを見る')),
      h('div', { class: 'pgrid', id: 'pgrid' }));
    app.append(box);
    const list = await ST.listProjects();
    const g = $('#pgrid');
    if (!list.length) g.append(h('div', { class: 'empty' }, 'まだ何もない。「＋ 新しく作る」か「見本のゲームを見る」からどうぞ'));
    for (const p of list) {
      const cvd = h('div', { class: 'cv' });
      if (p.cover) ST.thumbUrl(p.cover).then(u => { if (u) cvd.style.backgroundImage = 'url(' + u + ')'; });
      const due = !p.lastBackup || Date.now() - p.lastBackup > 5 * 86400000;
      g.append(h('div', { class: 'pcard', onclick: () => openProject(p.id) }, cvd, due ? h('div', { class: 'bk' }, '💾 控え: ' + backupAgo(p.lastBackup)) : null,
        h('div', { class: 'nm' }, p.title),
        h('div', { class: 'row', style: { padding: '0 10px 10px 14px' } },
          h('span', { class: 'dt grow', style: { padding: 0 } }, new Date(p.updated).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })),
          h('button', { class: 'ghost', 'aria-label': 'メニュー', onclick: (e) => { e.stopPropagation(); projectMenu(p); } }, '…'))));
    }
    const est = await ST.estimate();
    if (est && est.quota) box.append(h('p', { class: 'hint', style: { marginTop: '24px' } }, '使っている容量: ' + (est.usage / 1048576).toFixed(0) + ' MB / 使える目安 ' + (est.quota / 1073741824).toFixed(1) + ' GB'));
    box.append(h('p', { class: 'hint' }, 'だいじなプロジェクトは、ときどき「書き出す → プロジェクトファイル」で「ファイル」アプリや iCloud に保存しておいてね (ブラウザの中のデータは、まれに消えることがあるから)。'));
  }
  function newProjectSheet() {
    let tpl = 'otona', size = '1280x720';
    const name = h('input', { type: 'text', placeholder: '例: 魔の蜜 ナズナ' });
    const tg = h('div', { class: 'opts' });
    const drawT = () => { tg.innerHTML = ''; NVSkins.TEMPLATES.forEach(t => tg.append(h('button', { class: tpl === t.id ? 'on' : '', onclick: () => { tpl = t.id; drawT(); } }, t.name))); };
    drawT();
    const sz = h('div', { class: 'opts' });
    const drawS = () => { sz.innerHTML = ''; [['1280x720', '1280×720 (ふつう)'], ['1920x1080', '1920×1080 (高画質)']].forEach(([k, n]) => sz.append(h('button', { class: size === k ? 'on' : '', onclick: () => { size = k; drawS(); } }, n))); };
    drawS();
    sheet('新しいゲーム', h('div', null, h('label', { class: 'f' }, 'ゲームの題名'), name, h('label', { class: 'f' }, '見た目 (あとで変えられる)'), tg, h('label', { class: 'f' }, '画面の大きさ'), sz),
      [{ label: 'やめる' }, { label: '作る', cls: 'pri', fn: async () => {
        const p = M.newProject(name.value.trim() || '新しいゲーム', tpl);
        const [w, hh] = size.split('x').map(Number); p.width = w; p.height = hh;
        await ST.putProject(p); await openProject(p.id);
      } }]);
    setTimeout(() => name.focus(), 80);
  }
  function projectMenu(p) {
    sheet(p.title, null, [
      { label: '消す', cls: 'danger', fn: async () => { const full = await ST.getProject(p.id); if (!(await confirmSheet('消す?', '「' + p.title + '」を消すと元にもどせない。先にプロジェクトファイルに保存しておくと安心だよ。', '消す'))) return; await ST.deleteProject(full); render(); } },
      { label: '複製する', fn: async () => { const full = await ST.getProject(p.id); const map = {}; const cp = JSON.parse(JSON.stringify(full)); cp.id = M.uid('p'); cp.title = full.title + ' のコピー'; cp.assets = {}; for (const id in full.assets) { const nid = M.uid('a'); map[id] = nid; cp.assets[nid] = Object.assign({}, full.assets[id], { id: nid }); const b = await ST.getBlob(id); if (b) await ST.putBlob(nid, b); const t = await ST.getThumb(id); if (t) await ST.putThumb(nid, t); } const s = JSON.stringify(cp).replace(/"(a[a-z0-9]+)"/g, (m, i) => map[i] ? '"' + map[i] + '"' : m); await ST.putProject(JSON.parse(s)); render(); } },
      { label: '名前を変える', fn: async () => { const n = await ask('新しい名前', p.title); if (!n) return; const full = await ST.getProject(p.id); full.title = n; await ST.putProject(full); render(); } },
      { label: '開く', cls: 'pri', fn: () => openProject(p.id) }]);
  }
  async function openProject(id) {
    P = await ST.getProject(id);
    if (!P) { toast('見つからない'); return; }
    M.migrate(P);
    undoS = loadUndo(id); redoS = [];
    view = 'proj'; tab = 'scen'; sceneId = P.scenes[0] && P.scenes[0].id; cardId = null; mode = 'cards'; speaker = null;
    check(); render();
    try { localStorage.setItem('kn-last', id); } catch (e) { }
    ST.persist();
  }
  async function importProject() {
    const [f] = await pickFiles('.zip,application/zip', false);
    if (!f) return;
    toast('読みこみ中…', 1500);
    try {
      const { P: np, blobs } = await NVExport.loadProject(f);
      const exist = await ST.getProject(np.id);
      if (exist && !(await confirmSheet('同じプロジェクトがある', '「' + exist.title + '」を、このファイルの中身で置きかえる? (やめると、別のプロジェクトとして足す)', '置きかえる'))) { np.id = M.uid('p'); np.title += ' (読みこみ)'; }
      for (const id in blobs) {
        const a = np.assets[id]; if (!a) continue;
        const blob = new Blob([blobs[id]], { type: IMG_KINDS.includes(a.kind) ? (a.ext === 'png' ? 'image/png' : 'image/jpeg') : 'audio/' + a.ext });
        await ST.putBlob(id, blob);
        if (IMG_KINDS.includes(a.kind)) { try { const bm = await createImageBitmap(blob); const s = Math.min(1, 240 / Math.max(bm.width, bm.height)); await ST.putThumb(id, await toBlob(NVExport.resizeTo(bm, Math.max(1, bm.width * s), Math.max(1, bm.height * s)), 'image/png')); } catch (e) { } }
      }
      await ST.putProject(np);
      toast('読みこんだ');
      await openProject(np.id);
    } catch (e) { toast('読めなかった: ' + e.message, 4000); }
  }

  // ---------------- シナリオ ----------------
  const routeOf = (s) => P.routes.find(r => r.id === s.route) || P.routes[0];
  /* 親ルートのあとに 子ルート (ヒロインの中の枝分かれ) */
  function orderedRoutes() {
    const top = P.routes.filter(r => !r.parent || !P.routes.some(x => x.id === r.parent));
    const out = [];
    top.forEach(r => { out.push(r); P.routes.filter(c => c.parent === r.id && c !== r).forEach(c => out.push(c)); });
    P.routes.forEach(r => { if (!out.includes(r)) out.push(r); });
    return out;
  }
  const rname = (r) => (r.parent && P.routes.some(x => x.id === r.parent) ? '└ ' : '') + r.name;
  let folded = {};
  function renderScen(v) {
    const sc = scene();
    if (!sc) { P.scenes.push({ id: M.uid('s'), name: '第1話', cards: [], next: 'auto', recall: { on: false }, route: P.routes[0].id }); sceneId = P.scenes[0].id; }
    const wrap = h('div', { class: 'scen' });
    // 話の一覧 (ルートごと)
    const errsOf = (s) => built ? built.errors.filter(e => e.scene === s.id).length : 0;
    const list = h('div', { class: 'scenes scroll' });
    orderedRoutes().forEach(r => {
      const ss = P.scenes.filter(x => x.route === r.id);
      const fold = folded[r.id];
      list.append(h('div', { class: 'rhead' },
        h('button', { class: 'rname' + (r.parent ? ' sub' : ''), onclick: () => { folded[r.id] = !fold; render(); } }, h('span', { class: 'dot', style: { background: r.color } }), h('span', { class: 'n' }, rname(r)), h('span', { class: 'hint' }, (fold ? '▸ ' : '▾ ') + ss.length)),
        h('button', { class: 'ghost rmenu', 'aria-label': r.name + ' の設定', onclick: () => routeMenu(r) }, '…')));
      if (fold) return;
      ss.forEach(x => list.append(h('button', { class: 'it' + (x.id === sceneId ? ' on' : ''), style: { borderLeft: '3px solid ' + r.color }, onclick: () => { sceneId = x.id; cardId = null; render(); } },
        h('span', { class: 'n' }, x.name), M.endingOf(P, x) ? h('span', { class: 'endmark', title: 'エンディング' }, 'END') : null, errsOf(x) ? h('span', { class: 'e' }, '⚠' + errsOf(x)) : null)));
      list.append(h('button', { class: 'addsc', onclick: () => addScene(null, null, r.id) }, '＋ 話'));
    });
    list.append(h('button', { style: { marginTop: '10px', borderStyle: 'dashed', color: 'var(--dim)' }, onclick: () => newRoute() }, '＋ ルートを作る'));
    list.append(h('button', { style: { marginTop: '4px' }, onclick: () => { tab = 'map'; render(); } }, 'ルートの図を見る'));
    wrap.append(list);
    // まんなか
    const mid = h('div', { class: 'mid' });
    const s = scene();
    const R0 = routeOf(s);
    mid.append(h('div', { class: 'head' },
      h('select', { class: 'scen-pick', style: { width: 'auto', maxWidth: '40%' }, onchange: (e) => { if (e.target.value === '+') addScene(null, null, R0.id); else if (e.target.value === 'map') { tab = 'map'; render(); } else { sceneId = e.target.value; cardId = null; render(); } } },
        P.routes.map(r => h('optgroup', { label: r.name }, P.scenes.filter(x => x.route === r.id).map(x => h('option', { value: x.id, selected: x.id === sceneId ? true : null }, x.name)))),
        h('option', { value: '+' }, '＋ 話を足す'), h('option', { value: 'map' }, 'ルートの図')),
      h('span', { class: 'rtag', style: { background: R0.color } }, R0.name),
      h('input', { type: 'text', value: s.name, 'aria-label': '話の名前', onchange: (e) => change(() => { s.name = e.target.value.trim() || s.name; }) }),
      h('span', { class: 'grow' }),
      h('div', { class: 'seg' },
        h('button', { class: mode === 'cards' ? 'on' : '', onclick: () => { mode = 'cards'; render(); } }, 'カード'),
        h('button', { class: mode === 'write' ? 'on' : '', onclick: () => { mode = 'write'; render(); } }, 'まとめ書き')),
      h('button', { class: 'ghost', onclick: () => sceneMenu(s) }, '話の設定')));
    if (mode === 'write') renderWriter(mid, s);
    else renderCards(mid, s);
    wrap.append(mid);
    if (mode === 'cards') wrap.append(renderInspector(s));
    v.append(wrap);
  }

  /* 話を足す。route を指定しなければ いまの話と同じルートの、いちばん下 */
  function addScene(name, after, route) {
    return new Promise(async (res) => {
      const rid = route || (after ? (P.scenes.find(x => x.id === after) || {}).route : null) || (scene() ? scene().route : P.routes[0].id);
      const cnt = P.scenes.filter(x => x.route === rid && !M.endingOf(P, x)).length + 1;
      const R1 = P.routes.find(r => r.id === rid);
      const n = name || await ask('新しい話の名前', (R1 && R1.id !== P.routes[0].id ? R1.name.replace(/ルート$/, '') + ' ' : '第') + cnt + '話');
      if (!n) { res(null); render(); return; }
      const s = { id: M.uid('s'), name: n, cards: [], next: 'auto', recall: { on: false }, route: rid };
      change(() => {
        let i = after ? P.scenes.findIndex(x => x.id === after) : -1;
        if (i < 0) { for (let k = P.scenes.length - 1; k >= 0; k--) if (P.scenes[k].route === rid) { i = k; break; } }
        if (i >= 0) P.scenes.splice(i + 1, 0, s); else P.scenes.push(s);
        if (!name) { sceneId = s.id; cardId = null; tab = 'scen'; }
      });
      res(s);
    });
  }
  async function newRoute(name, opt) {
    const n = name || await ask('新しいルートの名前', (P.chars[P.routes.length - 1] ? P.chars[P.routes.length - 1].name : 'ヒロイン') + 'ルート', 'ヒロインごと・エンディングごとなど、話のまとまり');
    if (!n) return null;
    const r = { id: M.uid('r'), name: n, color: routeColorFor(n) };
    const first = { id: M.uid('s'), name: n.replace(/ルート$/, '') + ' 1話', cards: [], next: 'auto', recall: { on: false }, route: r.id };
    change(() => { P.routes.push(r); P.scenes.push(first); if (!opt || !opt.quiet) { sceneId = first.id; cardId = null; tab = 'scen'; } }, opt);
    return { route: r, scene: first };
  }
  function routeMenu(r) {
    const k = P.routes.indexOf(r);
    const nm = h('input', { type: 'text', value: r.name });
    let col = r.color;
    const sw = h('div', { class: 'swatches' });
    const drawSw = () => { sw.innerHTML = ''; M.ROUTE_COLORS.forEach(c => sw.append(h('button', { 'aria-label': c, class: col === c ? 'on' : '', style: { background: c }, onclick: () => { col = c; drawSw(); } }))); };
    drawSw();
    const n = P.scenes.filter(x => x.route === r.id).length;
    const parents = P.routes.filter(x => x !== r && !x.parent && x.id !== P.routes[0].id && !P.routes.some(c => c.parent === r.id && c === x));
    const hasKids = P.routes.some(c => c.parent === r.id);
    const ps = h('select', null, h('option', { value: '' }, '(どこにも入れない)'), parents.map(x => h('option', { value: x.id }, x.name + ' の中')));
    ps.value = r.parent || '';
    sheet('ルートの設定', h('div', null, h('label', { class: 'f' }, '名前'), nm, h('label', { class: 'f' }, '色'), sw,
      k === 0 || hasKids ? null : h('div', null, h('label', { class: 'f' }, 'どのルートの中? (ヒロインのルートの中の 枝分かれにするとき)'), ps),
      h('label', { class: 'f' }, '並び'), h('div', { class: 'opts' },
        h('button', { disabled: k <= 0, onclick: () => { change(() => { P.routes.splice(k, 1); P.routes.splice(k - 1, 0, r); }); closeSheet(); } }, '▲ 上へ'),
        h('button', { disabled: k >= P.routes.length - 1, onclick: () => { change(() => { P.routes.splice(k, 1); P.routes.splice(k + 1, 0, r); }); closeSheet(); } }, '▼ 下へ')),
      k === 0 ? h('p', { class: 'hint' }, 'いちばん上のルートの、いちばん上の話から ゲームが始まる。') : null),
      [{ label: 'ルートを消す', cls: 'danger', fn: async () => {
        if (P.routes.length <= 1) { toast('ルートは1つは必要'); return false; }
        if (!(await confirmSheet('ルートを消す?', n ? 'このルートの話 ' + n + ' 個は、消さずに「' + P.routes[k === 0 ? 1 : 0].name + '」へ移すよ。' : '「' + r.name + '」を消す', '消す'))) return;
        change(() => { const to = P.routes[k === 0 ? 1 : 0].id; P.scenes.forEach(x => { if (x.route === r.id) x.route = to; }); P.routes.splice(k, 1); });
      } },
      { label: 'OK', cls: 'pri', fn: () => change(() => { r.name = nm.value.trim() || r.name; r.color = col; if (k !== 0 && !hasKids) { r.parent = ps.value || null; if (r.parent && col === M.ROUTE_COLORS[k % M.ROUTE_COLORS.length]) { const pr = P.routes.find(x => x.id === r.parent); if (pr) r.color = pr.color; } } }) }]);
  }
  function sceneMenu(s) {
    let next = s.next || 'auto', route = s.route;
    const na = M.nextAuto(P, s);
    const nx = h('select', { onchange: (e) => { next = e.target.value; } },
      h('option', { value: 'auto' }, na ? 'ルートのつぎの話 (' + na.name + ') へ' : 'おわり (ルートのつぎの話がない)'),
      h('option', { value: 'end' }, 'おわり (エンディング)'), h('option', { value: 'title' }, 'タイトルにもどる'),
      P.routes.map(r => h('optgroup', { label: r.name }, P.scenes.filter(x => x !== s && x.route === r.id).map(x => h('option', { value: x.id }, x.name + ' へ')))));
    nx.value = next;
    const rs = h('select', { onchange: (e) => { route = e.target.value; } }, P.routes.map(r => h('option', { value: r.id }, r.name)));
    rs.value = route;
    const rc = h('input', { type: 'checkbox', checked: s.recall && s.recall.on });
    const cgs = assetsOf('cg').concat(assetsOf('bg'));
    const th = h('select', null, h('option', { value: '' }, '(なし)'), cgs.map(a => h('option', { value: a.id }, a.name)));
    th.value = (s.recall && s.recall.thumb) || '';
    const same = P.scenes.filter(x => x.route === s.route), si = same.indexOf(s);
    const move = (d) => { const o = same[si + d]; if (!o) return; change(() => { const a = P.scenes.indexOf(s), b = P.scenes.indexOf(o); P.scenes[a] = o; P.scenes[b] = s; }); closeSheet(); };
    const nmIn = h('input', { type: 'text', value: s.name });
    sheet('話の設定: ' + s.name, h('div', null,
      h('label', { class: 'f' }, '話の名前'), nmIn,
      h('label', { class: 'f' }, 'ルート'), rs,
      h('label', { class: 'f' }, 'この話が終わったら (選択肢・ジャンプ・ルート分岐で終わるときは使われない)'), nx,
      h('label', { class: 'f' }, h('span', { class: 'row' }, rc, '回想に入れる (ギャラリーの「回想」から、この話だけを見返せる)')),
      h('label', { class: 'f' }, '回想のサムネイル'), th,
      h('label', { class: 'f' }, 'ルートの中の並び'), h('div', { class: 'opts' },
        h('button', { disabled: si <= 0, onclick: () => move(-1) }, '▲ 上へ'),
        h('button', { disabled: si >= same.length - 1, onclick: () => move(1) }, '▼ 下へ'))),
      [{ label: 'この話を消す', cls: 'danger', fn: async () => { if (P.scenes.length <= 1) { toast('話は1つは必要'); return false; } if (!(await confirmSheet('消す?', '「' + s.name + '」と、その中のカード ' + s.cards.length + ' 枚を消す (↶ で元にもどせる)', '消す'))) return; change(() => { P.scenes = P.scenes.filter(x => x !== s); sceneId = P.scenes[0].id; }); } },
        { label: 'OK', cls: 'pri', fn: () => change(() => {
          if (route !== s.route) { const a = P.scenes.indexOf(s); P.scenes.splice(a, 1); let k = -1; for (let q = P.scenes.length - 1; q >= 0; q--) if (P.scenes[q].route === route) { k = q; break; } P.scenes.splice(k >= 0 ? k + 1 : P.scenes.length, 0, s); s.route = route; }
          s.name = nmIn.value.trim() || s.name;
          s.next = next; s.recall = { on: rc.checked, thumb: th.value || null, name: s.name };
        }) }]);
  }

  // カード一覧
  function cardView(s, c, i) {
    const sel = c.id === cardId;
    const err = cardErr(c);
    const el = h('div', { class: 'card' + (sel ? ' sel' : '') + (err ? ' err' : ''), 'data-i': i, onclick: (e) => { if (e.target.closest('.tools') || e.target.closest('.hd')) return; cardId = c.id; inspOpen = true; render(); } });
    el.append(h('div', { class: 'hd', 'aria-label': 'ドラッグで並べかえ', onpointerdown: (e) => startDrag(e, s, i) }, '≡'));
    if (c.t === 'say') {
      const C = c.chara ? charaOf(c.chara) : null;
      const av = h('div', { class: 'av', style: C ? { border: '2px solid ' + (C.color || '#999') } : null });
      if (C && C.exprs[0]) av.append(imgEl((C.exprs.find(e => e.name === c.expr) || C.exprs[0]).asset)); else if (!C) av.textContent = '地';
      let t = c.text || '';
      el.append(av, h('div', { class: 'body' },
        C ? h('div', { class: 'who', style: { color: C.color } }, C.name + (c.expr ? ' ・ ' + c.expr : '') + (c.voice ? ' ・ 🔊' : '')) : null,
        h('div', { class: 'txt' }, t ? markupView(t) : h('span', { class: 'sub' }, '(文章が空)')),
        err ? h('div', { class: 'msg' }, err) : null));
    } else {
      const tg = TAG[c.t] || [c.t, '#333', '#EEE'];
      if ((c.t === 'bg' || c.t === 'cg') && c.asset) el.append(h('div', { class: 'th' }, imgEl(c.asset)));
      if (c.t === 'show') { const C = charaOf(c.chara); const av = h('div', { class: 'av' }); if (C) { const e = C.exprs.find(e => e.name === c.expr) || C.exprs[0]; if (e) av.append(imgEl(e.asset)); } el.append(av); }
      el.append(h('span', { class: 'tag', style: { color: tg[1], background: tg[2] } }, tg[0]));
      el.append(h('div', { class: 'body' }, h('div', null, M.cardLabel(P, c)), err ? h('div', { class: 'msg' }, err) : null));
    }
    if (sel) el.append(h('div', { class: 'tools' },
      h('button', { 'aria-label': '上へ', disabled: i === 0, onclick: () => change(() => { s.cards.splice(i, 1); s.cards.splice(i - 1, 0, c); }) }, '▲'),
      h('button', { 'aria-label': '下へ', disabled: i === s.cards.length - 1, onclick: () => change(() => { s.cards.splice(i, 1); s.cards.splice(i + 1, 0, c); }) }, '▼'),
      h('button', { 'aria-label': '複製', onclick: () => change(() => { const d = JSON.parse(JSON.stringify(c)); d.id = M.uid('c'); s.cards.splice(i + 1, 0, d); cardId = d.id; }) }, '複製'),
      h('button', { class: 'danger', 'aria-label': '消す', onclick: () => change(() => { s.cards.splice(i, 1); cardId = s.cards[Math.min(i, s.cards.length - 1)] ? s.cards[Math.min(i, s.cards.length - 1)].id : null; }) }, '消す')));
    return el;
  }
  let drag = null;
  function startDrag(e, s, i) {
    e.preventDefault();
    const list = e.target.closest('.cards');
    const cards = Array.from(list.querySelectorAll('.card'));
    const src = cards[i];
    src.classList.add('ghost');
    const line = h('div', { class: 'dropline' });
    drag = { s, i, to: i, list, cards, line };
    const move = (ev) => {
      const y = ev.clientY;
      let to = cards.length;
      for (let k = 0; k < cards.length; k++) { const r = cards[k].getBoundingClientRect(); if (y < r.top + r.height / 2) { to = k; break; } }
      drag.to = to;
      if (to < cards.length) list.insertBefore(line, cards[to]); else cards[cards.length - 1].after(line);
      const r = list.getBoundingClientRect();
      if (y < r.top + 40) list.scrollTop -= 12; else if (y > r.bottom - 40) list.scrollTop += 12;
    };
    const up = () => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
      line.remove(); src.classList.remove('ghost');
      let to = drag.to; const from = drag.i; drag = null;
      if (to > from) to--;
      if (to !== from) change(() => { const [c] = s.cards.splice(from, 1); s.cards.splice(to, 0, c); cardId = c.id; });
    };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  }
  let keepScroll = null;
  function renderCards(mid, s) {
    const list = h('div', { class: 'cards scroll' + (inspOpen && cardId ? ' withinsp' : '') });
    if (!s.cards.length) list.append(h('div', { class: 'empty' }, 'ここに場面のカードが並ぶよ。', h('br'), '下の「だれがしゃべる?」を選んでセリフを書くか、＋ で背景やキャラを入れてね。'));
    s.cards.forEach((c, i) => list.append(cardView(s, c, i)));
    // 話のあと
    const i = P.scenes.indexOf(s);
    const last = s.cards[s.cards.length - 1];
    void last; void i;
    if (s.cards.length && !M.stops(s)) {
      const nx = s.next || 'auto';
      const na = M.nextAuto(P, s);
      const t = nx === 'title' ? 'タイトルへもどる' : nx === 'end' ? 'おわり (エンディング)' : nx === 'auto' ? (na ? '「' + na.name + '」へつづく' : 'おわり (エンディング)') : '「' + ((P.scenes.find(x => x.id === nx) || {}).name || '?') + '」へ';
      // 同じ選択肢の、となりの行き先へ流れこむときは 警告
      const fall = nx === 'auto' && na && P.scenes.some(x => x.cards.some(c => (c.t === 'choice' && (c.options || []).some(o => o.goto === s.id) && (c.options || []).some(o => o.goto === na.id)) || (c.t === 'branch' && [...(c.items || []).map(it => it.goto), c.elseGoto].includes(s.id) && [...(c.items || []).map(it => it.goto), c.elseGoto].includes(na.id))));
      list.append(h('div', { class: 'after', style: fall ? { color: 'var(--ng)', fontWeight: 700 } : null }, (fall ? '⚠ 選択肢の行き先なのに、つぎの話へ流れこむよ: ' : '▼ この話のあと: ') + t, h('button', { class: fall ? 'soft' : 'ghost', onclick: () => sceneMenu(s) }, '変える')));
    }
    mid.append(list);
    mid.append(renderComposer(s));
    // 選んだカードが見えるように
    requestAnimationFrame(() => {
      if (keepScroll != null) { list.scrollTop = keepScroll; keepScroll = null; }
      const sel = list.querySelector('.card.sel');
      if (sel) {
        const r = sel.getBoundingClientRect(), lr = list.getBoundingClientRect();
        const ins = document.querySelector('.insp:not(.closed)');
        const ir = ins && getComputedStyle(ins).position === 'fixed' ? ins.getBoundingClientRect() : null;
        const bottom = ir ? Math.min(lr.bottom, ir.top - 8) : lr.bottom;   // たて向き: 下から出る欄に かくれないように
        if (r.bottom > bottom) list.scrollTop += r.bottom - bottom;
        else if (r.top < lr.top) list.scrollTop -= lr.top - r.top + 8;
      }
    });
  }
  // 何も選んでいないときに入る場所: 最後の「おわり・スタッフロール・選択肢・ジャンプ」より前
  function routeSuggest(t) {
    const C = charIn(t);
    if (C) return C.name + 'ルート';
    let b = String(t || '').trim().replace(/(に会いに行く|を選ぶ|と話す|と帰る|に会う|にする|へ行く|に行く)$/, '').split(/[、。！？!?\s]/)[0];
    if ([...b].length > 8) b = [...b].slice(0, 8).join('');
    return (b || '新しい') + 'ルート';
  }
  function tailPos(s) {
    let k = s.cards.length;
    while (k > 0 && ['end', 'credits', 'choice', 'jump', 'branch'].includes(s.cards[k - 1].t)) k--;
    return k;
  }
  function insertCard(c, opt) {
    const s = scene();
    const i = cardIndex();
    change(() => { s.cards.splice(i >= 0 ? i + 1 : tailPos(s), 0, c); cardId = c.id; if (opt && opt.open) inspOpen = true; });
  }
  function renderComposer(s) {
    const who = h('div', { class: 'who' }, h('span', { class: 'hint' }, 'だれがしゃべる?'));
    const chipFor = (id, name, color) => h('button', { class: 'chip' + (speaker === id ? ' on' : ''), onclick: () => { speaker = id; render(); setTimeout(() => { const t = $('#say'); if (t) t.focus(); }, 30); } }, color ? h('span', { class: 'dot', style: { background: color } }) : null, name);
    who.append(chipFor(null, '地の文 (ナレーション)'));
    P.chars.forEach(C => who.append(chipFor(C.id, C.name, C.color)));
    who.append(h('button', { class: 'chip', style: { borderStyle: 'dashed', color: 'var(--dim)' }, onclick: () => newChara() }, '＋ キャラ'));
    const ta = h('textarea', { id: 'say', rows: 1, placeholder: speaker ? charaOf(speaker) ? charaOf(speaker).name + ' のセリフを書いて、Enter で次へ' : 'セリフ' : '地の文を書いて、Enter で次へ', enterkeyhint: 'send' });
    const send = () => {
      const t = ta.value.replace(/\s+$/, '');
      if (!t) return;
      const lines = t.split(/\n/).filter(x => x.trim());
      const s2 = scene(); let i = cardIndex();
      change(() => { for (const L of lines) { const c = { id: M.uid('c'), t: 'say', chara: speaker, text: L.trim() }; s2.cards.splice(i >= 0 ? i + 1 : tailPos(s2), 0, c); i = s2.cards.indexOf(c); cardId = c.id; } });
      setTimeout(() => { const t2 = $('#say'); if (t2) t2.focus(); }, 30);
    };
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); } });
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px'; });
    return h('div', { class: 'comp' }, who, h('div', { class: 'in' },
      h('button', { class: 'plus', 'aria-label': 'カードを足す', onclick: addMenu }, '＋'), ta,
      h('button', { class: 'pri send', onclick: send }, '入れる')),
      h('div', { class: 'hint' }, '入るのは、選んでいるカードのすぐ下 (何も選んでいないときは おわりの前)。何行かまとめて貼りつけてもいいよ (1行が1つのセリフになる)'));
  }

  // ＋ のメニュー
  function addMenu() {
    const B = (icon, name, sub, fn) => h('button', { onclick: () => { closeSheet(); fn(); } }, h('span', { style: { fontSize: '22px' } }, icon), name, sub ? h('small', null, sub) : null);
    sheet('何を入れる?', h('div', { class: 'bigs' },
      B('🖼', '背景', '場所を変える', () => pickImage('bg', (id) => insertCard({ id: M.uid('c'), t: 'bg', asset: id, trans: 'fade' }))),
      B('🙂', 'キャラを出す', '立ち絵', () => pickCharaShow()),
      B('👋', 'キャラを消す', null, () => pickCharaHide()),
      B('✨', 'イベントCG', 'ギャラリーに入る', () => pickImage('cg', (id) => insertCard({ id: M.uid('c'), t: 'cg', asset: id, trans: 'fade' }))),
      B('🎵', 'BGM', '流す・止める', () => pickSound('bgm', (id) => insertCard({ id: M.uid('c'), t: 'bgm', asset: id }), true)),
      B('🔔', '効果音', null, () => pickSound('se', (id) => insertCard({ id: M.uid('c'), t: 'se', asset: id }))),
      B('🔀', '選択肢', 'プレイヤーが選ぶ', () => newChoice()),
      B('🧭', 'ルート分岐', '好感度などで自動で分かれる', () => newBranch()),
      B('➡', 'ほかの話へ', 'ジャンプ', () => pickScene('どの話へ行く?', (id) => insertCard({ id: M.uid('c'), t: 'jump', goto: id }))),
      B('🌑', '演出', '暗転・ゆれ・待つ', () => pickEffect()),
      B('📄', '全画面テキスト', '文章を画面いっぱいに', () => pickNvl()),
      B('🎬', 'スタッフロール', 'エンディングで流す', () => insertCard({ id: M.uid('c'), t: 'credits', text: '', sec: 20 }, { open: true })),
      B('🔍', 'カメラ', 'CG に寄る・動かす', () => insertCard({ id: M.uid('c'), t: 'cam', zoom: 200, x: 50, y: 35, ms: 1500, wait: false }, { open: true })),
      B('🚩', 'フラグ', '好感度など', () => insertCard({ id: M.uid('c'), t: 'set', v: P.vars[0] ? P.vars[0].id : null, op: '+', n: 1 }, { open: true })),
      B('❓', 'もし', 'フラグで分かれる', () => insertCard({ id: M.uid('c'), t: 'if', v: P.vars[0] ? P.vars[0].id : null, op: '>=', n: 1, goto: null }, { open: true })),
      B('🏁', 'おわり', 'エンディング', () => insertCard({ id: M.uid('c'), t: 'end', name: '' }))));
  }
  function pickImage(kind, done, cur) {
    const kinds = Array.isArray(kind) ? kind : [kind];
    kind = kinds[0];
    const items = kinds.flatMap(k => assetsOf(k));
    const g = h('div', { class: 'grid' });
    items.forEach(a => g.append(h('div', { class: 'tile' + (a.id === cur ? ' on' : ''), onclick: () => { closeSheet(); done(a.id); } }, imgEl(a.id), h('div', { class: 'c' }, a.name))));
    g.append(h('div', { class: 'tile add', onclick: async () => { const fs = await pickFiles('image/*', true); if (!fs.length) return; const ids = await addFiles(fs, kind); dirty({ quiet: true }); closeSheet(); if (ids.length === 1) done(ids[0]); else pickImage(kind, done, cur); } }, '＋ 画像を足す'));
    sheet(KIND_NAME[kind] + 'をえらぶ', h('div', null, items.length ? null : h('p', { class: 'hint' }, 'まだない。「＋ 画像を足す」で写真やファイルから入れてね。'), g));
  }
  function pickSound(kind, done, allowStop, cur) {
    const items = assetsOf(kind);
    const box = h('div');
    if (allowStop) box.append(h('div', { class: 'opts', style: { marginBottom: '8px' } }, h('button', { onclick: () => { closeSheet(); done(null); } }, '■ 止める')));
    items.forEach(a => box.append(h('div', { class: 'snd' + (a.id === cur ? ' on' : '') },
      h('button', { 'aria-label': '聞く', onclick: () => playAudio(a.id) }, '▶'),
      h('span', { class: 'n' }, a.name),
      h('button', { class: 'pri', onclick: () => { closeSheet(); done(a.id); } }, 'これにする'))));
    box.append(h('button', { style: { marginTop: '8px', width: '100%', borderStyle: 'dashed' }, onclick: async () => { const fs = await pickFiles('audio/*,.mp3,.wav,.m4a,.ogg', true); if (!fs.length) return; const ids = await addFiles(fs, kind); dirty({ quiet: true }); closeSheet(); if (ids.length === 1) done(ids[0]); else pickSound(kind, done, allowStop, cur); } }, '＋ 音を足す (mp3 / wav / m4a)'));
    sheet(KIND_NAME[kind] + 'をえらぶ', box);
  }
  function pickScene(title, done, cur, allowNext) {
    const box = h('div');
    if (allowNext) box.append(h('div', { class: 'opts', style: { flexDirection: 'column', marginBottom: '10px' } }, h('button', { class: cur === '_next' ? 'on' : '', onclick: () => { closeSheet(); done('_next'); } }, '分かれずに このまま次へ進む', h('small', null, ' (フラグだけ変えて、下のカードへ)'))));
    orderedRoutes().forEach(r => {
      const ss = P.scenes.filter(x => x.route === r.id);
      if (!ss.length) return;
      box.append(h('div', { class: 'pgh', style: { color: r.color } }, h('span', { class: 'dot', style: { background: r.color } }), r.name));
      box.append(h('div', { class: 'opts', style: { flexDirection: 'column' } }, ss.map(x => h('button', { class: x.id === cur ? 'on' : '', style: { borderLeft: '4px solid ' + r.color }, onclick: () => { closeSheet(); done(x.id); } }, x.name, M.endingOf(P, x) ? h('small', { style: { color: 'var(--ng)' } }, '  END') : null))));
    });
    box.append(h('div', { class: 'opts', style: { marginTop: '10px' } },
      h('button', { style: { borderStyle: 'dashed' }, onclick: async () => { closeSheet(); const s = await addScene(null, scene().id); if (s) { s.next = 'end'; done(s.id); } } }, '＋ 新しい話を作って そこへ', h('small', null, ' (このルートに。はじめはエンディング)')),
      h('button', { style: { borderStyle: 'dashed' }, onclick: async () => { closeSheet(); const r = await newRoute(null, { quiet: true }); if (r) done(r.scene.id); } }, '＋ 新しいルートを作って そこへ')));
    sheet(title, box);
  }
  function pickCharaShow(card) {
    if (!P.chars.length) { newChara(true); return; }
    let ch = card ? card.chara : (speaker && charaOf(speaker) ? speaker : P.chars[0].id), ex = card ? card.expr : null, pos = card ? card.pos : null;
    const body = h('div');
    const draw = () => {
      body.innerHTML = '';
      const C = charaOf(ch);
      if (!pos) pos = C.pos || 'center';
      body.append(h('label', { class: 'f' }, 'だれ?'), h('div', { class: 'opts' }, P.chars.map(x => h('button', { class: x.id === ch ? 'on' : '', onclick: () => { ch = x.id; ex = null; pos = null; draw(); } }, x.name))));
      body.append(h('label', { class: 'f' }, '表情'));
      const g = h('div', { class: 'grid' });
      if (!C.exprs.length) g.append(h('p', { class: 'hint' }, 'まだ絵がない。「キャラ」タブで絵を入れてね'));
      C.exprs.forEach(e => g.append(h('div', { class: 'tile' + ((ex || C.exprs[0].name) === e.name ? ' on' : ''), onclick: () => { ex = e.name; draw(); } }, imgEl(e.asset), h('div', { class: 'c' }, e.name))));
      body.append(g);
      body.append(h('label', { class: 'f' }, 'どこに?'), h('div', { class: 'opts' }, ['leftmost', 'left', 'center', 'right', 'rightmost'].map(k => h('button', { class: pos === k ? 'on' : '', onclick: () => { pos = k; draw(); } }, M.POS_NAME[k]))));
    };
    draw();
    sheet(card ? 'キャラを変える' : 'キャラを出す', body, [{ label: 'やめる' }, { label: card ? 'OK' : '出す', cls: 'pri', fn: () => {
      const C = charaOf(ch); if (!C.exprs.length) { toast('先に絵を入れてね'); return false; }
      const e = ex || C.exprs[0].name;
      if (card) change(() => { card.chara = ch; card.expr = e; card.pos = pos; });
      else insertCard({ id: M.uid('c'), t: 'show', chara: ch, expr: e, pos });
    } }]);
  }
  function pickCharaHide() {
    const o = h('div', { class: 'opts' });
    o.append(h('button', { onclick: () => { closeSheet(); insertCard({ id: M.uid('c'), t: 'hide', chara: '*' }); } }, 'みんな'));
    P.chars.forEach(C => o.append(h('button', { onclick: () => { closeSheet(); insertCard({ id: M.uid('c'), t: 'hide', chara: C.id }); } }, C.name)));
    sheet('だれを消す?', o);
  }
  function pickNvl() {
    const B = (n, sub, c) => h('button', { onclick: () => { closeSheet(); insertCard(Object.assign({ id: M.uid('c') }, c), { open: true }); } }, n, h('small', null, sub));
    sheet('全画面テキスト', h('div', { class: 'bigs' },
      B('ここから全画面', 'モノローグ・描写をたっぷり', { t: 'nvl', on: true }),
      B('ページをめくる', '文章を消して次のページへ', { t: 'page' }),
      B('ふつうの窓にもどす', '全画面をおわる', { t: 'nvl', on: false })));
  }
  function pickEffect() {
    const B = (n, c) => h('button', { onclick: () => { closeSheet(); insertCard(Object.assign({ id: M.uid('c'), t: 'effect' }, c)); } }, n);
    sheet('演出', h('div', { class: 'bigs' },
      B('暗転 (黒く)', { kind: 'fadeout', ms: 800 }), B('明転 (もどす)', { kind: 'fadein', ms: 800 }), B('画面ゆれ', { kind: 'shake', ms: 500, px: 16 }),
      B('フラッシュ', { kind: 'flash', ms: 300 }), B('少し待つ', { kind: 'wait', ms: 1000 }), B('ウィンドウを消す', { kind: 'winoff' }), B('ウィンドウを出す', { kind: 'winon' })));
  }
  function charIn(t) { return P.chars.find(C => C.name && t.includes(C.name)); }
  function routeColorFor(t) { const C = charIn(t); return C && C.color ? C.color : M.ROUTE_COLORS[P.routes.length % M.ROUTE_COLORS.length]; }
  function newChoice() {
    const sc0 = scene();
    let rows = [{ t: '選択肢1', f: '' }, { t: '選択肢2', f: '' }], mode = 'flag';
    const box = h('div');
    const draw = () => {
      box.innerHTML = '';
      box.append(h('label', { class: 'f' }, '分かれ方'), h('div', { class: 'opts col3' },
        h('button', { class: mode === 'flag' ? 'on' : '', onclick: () => { mode = 'flag'; draw(); } }, '分かれない', h('small', null, 'フラグだけ変えて次へ')),
        h('button', { class: mode === 'local' ? 'on' : '', onclick: () => { mode = 'local'; draw(); } }, 'このルートで分かれる', h('small', null, '寄り道・エンディング分け')),
        h('button', { class: mode === 'split' ? 'on' : '', onclick: () => { mode = 'split'; draw(); } }, '別のルートへ', h('small', null, 'ヒロインを選ぶとき'))));
      box.append(h('p', { class: 'hint' }, mode === 'flag' ? 'どれを選んでも、このあと同じ話が続く。選んだものに合わせて 好感度などのフラグが +1 される。' : mode === 'local' ? '選択肢ごとに、このルートの中に行き先の話を作る (はじめは どれもエンディング。あとで変えられる)。' : '選択肢ごとに、行き先のルートを選ぶ。「新しいルート」なら、ルートとその最初の話を作る。もうあるルートなら、そのルートの最初の話へ行く。'));
      box.append(h('label', { class: 'f' }, '出る選択肢' + (mode !== 'local' ? ' と、選ぶと +1 されるフラグ' : '')));
      rows.forEach((r, k) => {
        const inp = h('input', { type: 'text', value: r.t, placeholder: '例: ナズナに会いに行く' });
        const autoName = () => (charIn(r.t) ? charIn(r.t).name : r.t.trim()) + 'の好感度';
        const auto = autoName();
        inp.addEventListener('input', () => { r.t = inp.value; const o = fs && fs.querySelector('option[value="+new"]'); if (o) { const ex = P.vars.find(v => v.name === autoName()); o.textContent = ex ? '＋ ' + autoName() + ' (もうある)' : '＋ 新しく作る: ' + autoName(); } });
        const fs = mode === 'local' ? null : h('select', { 'aria-label': 'フラグ', onchange: (e) => { r.f = e.target.value; } },
          h('option', { value: '' }, '(フラグなし)'), h('option', { value: '+new' }, P.vars.find(v => v.name === auto) ? '＋ ' + auto + ' (もうある)' : '＋ 新しく作る: ' + auto), P.vars.map(v => h('option', { value: v.id }, v.name)));
        if (fs) fs.value = r.f;
        let rsel = null;
        if (mode === 'split') {
          if (r.rt === undefined) { const C = charIn(r.t); const ex = C && P.routes.find(x => x.name.startsWith(C.name)); r.rt = ex ? ex.id : ''; }
          rsel = h('select', { 'aria-label': '行き先のルート', onchange: (e) => { r.rt = e.target.value; } }, h('option', { value: '' }, '→ 新しいルートを作る'), P.routes.filter(x => P.scenes.some(y => y.route === x.id) && x.id !== sc0.route).map(x => h('option', { value: x.id }, '→ ' + x.name)));
          rsel.value = r.rt;
        }
        // 新しいルートの名前 (選択肢の文が長くても、短い名前を出しておく。自分で直せる)
        let rn = null;
        if (rsel) {
          if (!r.rnEdited) r.rn = routeSuggest(r.t);
          const ri = h('input', { type: 'text', value: r.rn, 'aria-label': '新しいルートの名前', placeholder: 'ルートの名前', style: { flex: 1 } });
          rn = h('label', { class: 'rnrow', style: { display: r.rt ? 'none' : 'flex', alignItems: 'center', gap: '8px', width: '100%', fontSize: '13px', color: 'var(--dim)' } }, h('span', { style: { flex: 'none' } }, '新しいルートの名前'), ri);
          ri.addEventListener('input', () => { r.rn = ri.value; r.rnEdited = true; });
          inp.addEventListener('input', () => { if (!r.rnEdited) { r.rn = routeSuggest(r.t); ri.value = r.rn; } });
          rsel.addEventListener('change', () => { rn.style.display = r.rt ? 'none' : 'flex'; });
        }
        box.append(h('div', { class: 'crow' + (rsel ? ' wrap' : '') }, inp, fs, rsel, rn, rows.length > 2 ? h('button', { class: 'danger', 'aria-label': '消す', onclick: () => { rows.splice(k, 1); draw(); } }, '✕') : null));
      });
      if (rows.length < 6) box.append(h('button', { style: { borderStyle: 'dashed' }, onclick: () => { rows.push({ t: '選択肢' + (rows.length + 1), f: '' }); draw(); } }, '＋ 選択肢をふやす'));
    };
    draw();
    sheet('選択肢を入れる', box, [{ label: 'やめる' }, { label: '入れる', cls: 'pri', fn: async () => {
      const rs = rows.map(r => ({ t: r.t.trim(), f: r.f, rt: r.rt || '', rn: (r.rn || '').trim() })).filter(r => r.t);
      if (!rs.length) return false;
      undoS.push(JSON.stringify(P)); redoS = [];
      const opts = [];
      for (const r of rs) {
        const o = { text: r.t };
        if (mode !== 'local' && r.f) {
          let vid = r.f;
          if (vid === '+new') { const nm = (charIn(r.t) ? charIn(r.t).name : r.t) + 'の好感度'; const ex = P.vars.find(v => v.name === nm); if (ex) vid = ex.id; else { vid = M.uid('v'); P.vars.push({ id: vid, name: nm, global: false }); } }
          o.set = { v: vid, op: '+', n: 1 };
        }
        if (mode === 'flag') o.goto = '_next';
        else if (mode === 'split' && r.rt) {
          o.goto = (P.scenes.find(y => y.route === r.rt) || {}).id || null;
        } else if (mode === 'split') {
          let rname = r.rn || routeSuggest(r.t);
          if (!/ルート$/.test(rname)) rname += 'ルート';
          const pr = sc0.route !== P.routes[0].id ? (P.routes.find(x => x.id === sc0.route) || {}) : null;
          const rt = { id: M.uid('r'), name: rname, color: pr ? pr.color : routeColorFor(r.t), parent: pr ? (pr.parent || pr.id) : null };
          P.routes.push(rt);
          const dest = { id: M.uid('s'), name: rname.replace(/ルート$/, '') + ' 1話', cards: [], next: 'auto', recall: { on: false }, route: rt.id };
          P.scenes.push(dest); o.goto = dest.id;
        } else {
          const dest = { id: M.uid('s'), name: r.t, cards: [], next: 'end', recall: { on: false }, route: sc0.route };
          let k = P.scenes.length - 1; while (k >= 0 && P.scenes[k].route !== sc0.route) k--;
          P.scenes.splice(k + 1, 0, dest); o.goto = dest.id;
        }
        opts.push(o);
      }
      const c = { id: M.uid('c'), t: 'choice', options: opts };
      const i2 = cardIndex();
      sc0.cards.splice(i2 >= 0 ? i2 + 1 : sc0.cards.length, 0, c);
      sceneId = sc0.id; cardId = c.id; inspOpen = true;
      dirty();
      toast(mode === 'flag' ? '選択肢を入れたよ。このまま下に つづきを書いてね' : mode === 'split' ? '行き先のルートにつないだよ' : '行き先の話を ' + rs.length + ' つ作ったよ', 3500);
    } }]);
  }
  function newBranch() {
    insertCard({ id: M.uid('c'), t: 'branch', mode: 'top', min: 0, items: P.vars.slice(0, 3).map(v => ({ v: v.id, op: '>=', n: 1, goto: null })), elseGoto: null }, { open: true });
    if (!P.vars.length) toast('先にフラグ (好感度など) を作ってね。右の欄から作れる', 3500);
  }
  async function newChara(thenShow) {
    const n = await ask('キャラの名前', '', '名前の欄に出る名前');
    if (!n) return;
    const C = { id: M.uid('k'), name: n, color: COLORS[P.chars.length % COLORS.length], pos: 'center', exprs: [] };
    change(() => { P.chars.push(C); });
    if (await confirmSheet(n + ' を登録した', '立ち絵の絵を入れる? (表情ごとに何枚でも。ファイルの名前が表情の名前になる)', '絵を入れる')) {
      const fs = await pickFiles('image/*', true);
      if (fs.length) { const ids = await addFiles(fs, 'chara', { chara: C.id }); change(() => { ids.forEach(id => C.exprs.push({ id: M.uid('e'), name: P.assets[id].name, asset: id })); }); if (thenShow) pickCharaShow(); }
    }
  }

  // 右の欄 (カードの中身)
  function renderInspector(s) {
    const i = cardIndex();
    const c = i >= 0 ? s.cards[i] : null;
    const box = h('div', { class: 'insp scroll' + (c && inspOpen ? '' : ' closed') });
    const cv = h('canvas', { width: 640, height: Math.round(640 * P.height / P.width) });
    box.append(h('div', { class: 'pv' },
      h('div', { class: 'row', style: { marginBottom: '6px' } }, h('span', { class: 'hint grow' }, c ? 'このカードの時の画面 (だいたい)' : '話のはじめ'),
        h('button', { class: 'sheet-close ghost', onclick: () => { inspOpen = false; render(); } }, '閉じる')),
      cv,
      h('div', { class: 'row', style: { marginTop: '8px' } },
        h('button', { class: 'soft grow', onclick: () => openPlay({ scene: s.id, card: c ? c.id : null }) }, '▶ ここから遊んでみる'))));
    drawPreview(cv, s, i);
    if (!c) { box.append(h('div', { class: 'form' }, h('p', { class: 'hint' }, 'カードをタップすると、ここで中身を変えられるよ。'))); return box; }
    const f = h('div', { class: 'form' });
    const set = (fn) => change(fn);
    const err = cardErr(c);
    if (err) f.append(h('p', { style: { color: 'var(--ng)' } }, '⚠ ' + err));
    switch (c.t) {
      case 'say': {
        f.append(h('h3', null, c.chara ? 'セリフ' : '地の文'));
        f.append(h('label', { class: 'f' }, 'だれ?'), h('div', { class: 'opts' },
          h('button', { class: !c.chara ? 'on' : '', onclick: () => set(() => { c.chara = null; c.expr = null; }) }, '地の文'),
          P.chars.map(C => h('button', { class: c.chara === C.id ? 'on' : '', onclick: () => set(() => { c.chara = C.id; }) }, C.name))));
        const commitText = (t) => { if (t !== (c.text || '')) set(() => { c.text = t; }); };
        const ta = richText(c.text || '', commitText);
        f.append(h('label', { class: 'f' }, '文章 (改行もそのまま出る)'), markupBar(ta, () => ta.commit()), ta,
          h('p', { class: 'hint' }, '字をなぞって選んでから、上のボタンで 大きさ・色・ルビ・出る速さを変えられる。⏸ は その場所で少し間をあける。飾りの中にカーソルを置いて「飾りを消す」で もとにもどる。'),
          ...(markupBroken(c.text || '') ? [h('p', { style: { color: 'var(--ng)' } }, '⚠ 飾りが とちゅうで切れているみたい。「飾りを消す」を押すと直るよ')] : []));
        const C = c.chara ? charaOf(c.chara) : null;
        if (C && C.exprs.length) {
          f.append(h('label', { class: 'f' }, '表情 (出ている立ち絵が変わる)'));
          const g = h('div', { class: 'grid' });
          g.append(h('div', { class: 'tile' + (!c.expr ? ' on' : ''), onclick: () => set(() => { c.expr = null; }) }, h('div', { style: { aspectRatio: '16/10', display: 'flex', alignItems: 'center', justifyContent: 'center' } }, 'そのまま'), h('div', { class: 'c' }, '変えない')));
          C.exprs.forEach(e => g.append(h('div', { class: 'tile' + (c.expr === e.name ? ' on' : ''), onclick: () => set(() => { c.expr = e.name; }) }, imgEl(e.asset), h('div', { class: 'c' }, e.name))));
          f.append(g);
        }
        f.append(h('label', { class: 'f' }, 'ボイス'), h('div', { class: 'row' },
          h('button', { class: 'grow', onclick: () => pickSound('voice', (id) => set(() => { c.voice = id; }), false, c.voice) }, c.voice ? '🔊 ' + aName(c.voice) : 'ボイスをえらぶ'),
          c.voice ? h('button', { onclick: () => playAudio(c.voice) }, '▶') : null,
          c.voice ? h('button', { class: 'danger', onclick: () => set(() => { c.voice = null; }) }, 'はずす') : null));
        break;
      }
      case 'bg': case 'cg': {
        f.append(h('h3', null, c.t === 'bg' ? '背景' : 'イベントCG'));
        f.append(h('button', { style: { width: '100%' }, onclick: () => pickImage(c.t, (id) => set(() => { c.asset = id; }), c.asset) }, c.asset ? aName(c.asset) + ' (変える)' : '画像をえらぶ'));
        f.append(h('label', { class: 'f' }, '切りかえ方'), h('div', { class: 'opts' }, ['fade', 'cut', 'black', 'white'].map(k => h('button', { class: (c.trans || 'fade') === k ? 'on' : '', onclick: () => set(() => { c.trans = k; }) }, M.TRANS_NAME[k]))));
        f.append(h('label', { class: 'f' }, 'かかる時間'), h('div', { class: 'opts' }, [[300, 'はやい'], [600, 'ふつう'], [1200, 'ゆっくり']].map(([ms, n]) => h('button', { class: (c.ms || 600) === ms ? 'on' : '', onclick: () => set(() => { c.ms = ms; }) }, n))));
        if (c.t === 'cg' && c.asset) {
          const base = (P.assets[c.asset] || {}).name || '';
          const grp = base.includes('_') ? base.slice(0, base.lastIndexOf('_')) : base;
          const sib = assetsOf('cg').filter(a => a.id !== c.asset && a.name.startsWith(grp + '_'));
          // もう このカードより後ろに入っている差分は、二重に入れない
          const notYet = (s0, i0) => { const have = new Set(s0.cards.slice(i0 + 1).filter(x => x.t === 'cg').map(x => x.asset)); const t = sib.filter(a => !have.has(a.id)); if (!t.length) { toast('差分は もう全部 入っているよ', 2500); return null; } return t; };
          if (sib.length) f.append(h('div', { class: 'sec', style: { padding: '10px 12px', marginTop: '10px' } },
            h('b', null, '差分 ' + sib.length + ' 枚'), h('p', { class: 'hint' }, '「' + grp + '_」で始まる CG。このカードの下に、差分を順に入れられる。'),
            h('div', { class: 'opts' },
              h('button', { class: 'wrapbtn', onclick: () => { const s0 = scene(); const i0 = s0.cards.indexOf(c); const todo = notYet(s0, i0); if (!todo) return; let first = null; change(() => { let k = i0; const nx = s0.cards[k + 1]; if (!nx || nx.t !== 'say') { const e = { id: M.uid('c'), t: 'say', chara: null, text: '' }; s0.cards.splice(++k, 0, e); first = e; } else k++; todo.forEach(a => { s0.cards.splice(++k, 0, { id: M.uid('c'), t: 'cg', asset: a.id, trans: 'fade', ms: 300 }); const e = { id: M.uid('c'), t: 'say', chara: null, text: '' }; s0.cards.splice(++k, 0, e); if (!first) first = e; }); cardId = first.id; inspOpen = true; }); toast('CG ごとに、セリフを書く空のカードを入れたよ。いま選んでいるところから書いてね', 3500); } }, '差分＋セリフ欄を入れる'),
              h('button', { class: 'wrapbtn', onclick: () => { const s0 = scene(); const i0 = s0.cards.indexOf(c); const todo = notYet(s0, i0); if (!todo) return; change(() => { let k = i0; todo.forEach(a => { s0.cards.splice(++k, 0, { id: M.uid('c'), t: 'effect', kind: 'wait', ms: 1000 }); s0.cards.splice(++k, 0, { id: M.uid('c'), t: 'cg', asset: a.id, trans: 'fade', ms: 300 }); }); }); } }, '1秒ごとに自動で切りかえる'))));
        }
        if (c.t === 'cg') f.append(h('label', { class: 'f' }, h('span', { class: 'row' }, h('input', { type: 'checkbox', checked: c.keepChars, onchange: (e) => set(() => { c.keepChars = e.target.checked; }) }), '立ち絵を消さない (ふつうは CG を出すと 立ち絵は消える)')));
        if (c.t === 'cg') f.append(h('p', { class: 'hint' }, 'CG はギャラリーに入るよ。名前の「_」の前が同じ絵 (例: CG01_a と CG01_b) は、差分として 1つにまとまる。'));
        break;
      }
      case 'show': {
        const C = charaOf(c.chara);
        f.append(h('h3', null, 'キャラを出す'), h('button', { style: { width: '100%' }, onclick: () => pickCharaShow(c) }, (C ? C.name : '?') + ' ・ ' + (c.expr || '') + ' ・ ' + (M.POS_NAME[c.pos] || '') + ' (変える)'));
        f.append(h('label', { class: 'f' }, '出し方'), h('div', { class: 'opts' }, [['fade', 'ふわっと'], ['cut', 'パッと']].map(([k, n]) => h('button', { class: (c.trans || 'fade') === k ? 'on' : '', onclick: () => set(() => { c.trans = k; }) }, n))));
        f.append(h('label', { class: 'f' }, h('span', { class: 'row' }, h('input', { type: 'checkbox', checked: c.together, onchange: (e) => set(() => { c.together = e.target.checked; }) }), '次のカードと同時に (2人いっしょに出すとき)')));
        break;
      }
      case 'hide': f.append(h('h3', null, 'キャラを消す'), h('div', { class: 'opts' }, h('button', { class: c.chara === '*' ? 'on' : '', onclick: () => set(() => { c.chara = '*'; }) }, 'みんな'), P.chars.map(C => h('button', { class: c.chara === C.id ? 'on' : '', onclick: () => set(() => { c.chara = C.id; }) }, C.name))));
        if (c.chara && c.chara !== '*' && !shownAt(s, i, c.chara)) f.append(h('p', { class: 'hint', style: { color: '#B7791F' } }, '⚠ ' + ((charaOf(c.chara) || {}).name || 'このキャラ') + ' は、ここでは まだ出ていないみたい (消しても何も起きない)。'));
        break;
      case 'bgm': f.append(h('h3', null, 'BGM'), h('button', { style: { width: '100%' }, onclick: () => pickSound('bgm', (id) => set(() => { c.asset = id; }), true, c.asset) }, c.asset ? aName(c.asset) + ' (変える)' : '止める (変える)'),
        h('label', { class: 'f' }, c.asset ? 'はじまり方' : '止まり方'), h('div', { class: 'opts' }, [[0, 'すぐ'], [1500, 'ふわっと']].map(([ms, n]) => h('button', { class: ((c.fade || 0) > 0 ? 1500 : 0) === ms ? 'on' : '', onclick: () => set(() => { c.fade = ms; }) }, n)))); break;
      case 'se': f.append(h('h3', null, '効果音'), h('button', { style: { width: '100%' }, onclick: () => pickSound('se', (id) => set(() => { c.asset = id; }), false, c.asset) }, c.asset ? aName(c.asset) + ' (変える)' : 'えらぶ'),
        h('label', { class: 'f' }, h('span', { class: 'row' }, h('input', { type: 'checkbox', checked: c.loop, onchange: (e) => set(() => { c.loop = e.target.checked; }) }), 'くりかえす (雨の音など。止めるときは 効果音 → 止める)'))); break;
      case 'choice': renderChoiceForm(f, c, set); break;
      case 'jump': f.append(h('h3', null, 'ほかの話へ'), h('button', { style: { width: '100%' }, onclick: () => pickScene('どの話へ?', (id) => set(() => { c.goto = id; }), c.goto) }, c.goto ? M.cardLabel(P, c) + ' (変える)' : '行き先をえらぶ')); break;
      case 'effect': {
        f.append(h('h3', null, '演出'), h('div', { class: 'opts' }, [['fadeout', '暗転'], ['fadein', '明転'], ['shake', 'ゆれ'], ['flash', 'フラッシュ'], ['wait', '待つ'], ['winoff', '窓を消す'], ['winon', '窓を出す']].map(([k, n]) => h('button', { class: c.kind === k ? 'on' : '', onclick: () => set(() => { c.kind = k; }) }, n))));
        if (!['winoff', 'winon'].includes(c.kind)) f.append(h('label', { class: 'f' }, '時間'), h('div', { class: 'opts' }, [[300, '0.3秒'], [800, '0.8秒'], [1500, '1.5秒'], [3000, '3秒']].map(([ms, n]) => h('button', { class: (c.ms || 800) === ms ? 'on' : '', onclick: () => set(() => { c.ms = ms; }) }, n))));
        if (c.kind === 'fadeout' || c.kind === 'flash') f.append(h('label', { class: 'f' }, '色'), h('div', { class: 'opts' }, [['black', '黒'], ['white', '白'], ['#C0102A', '赤']].map(([k, n]) => h('button', { class: (c.color || (c.kind === 'flash' ? 'white' : 'black')) === k ? 'on' : '', onclick: () => set(() => { c.color = k; }) }, n))));
        break;
      }
      case 'set': case 'if': {
        f.append(h('h3', null, c.t === 'set' ? 'フラグ (数を変える)' : 'もし (フラグで分かれる)'));
        f.append(h('label', { class: 'f' }, 'どのフラグ?'), varPicker(c.v, (id) => set(() => { c.v = id; })));
        if (c.t === 'set') {
          f.append(h('label', { class: 'f' }, 'どうする?'), h('div', { class: 'opts' }, [['+', '足す'], ['-', '引く'], ['=', 'にする']].map(([k, n]) => h('button', { class: (c.op || '+') === k ? 'on' : '', onclick: () => set(() => { c.op = k; }) }, n))));
        } else {
          f.append(h('label', { class: 'f' }, 'くらべ方'), h('div', { class: 'opts' }, [['>=', '以上'], ['<=', '以下'], ['==', 'ちょうど'], ['!=', 'ちがう']].map(([k, n]) => h('button', { class: (c.op || '>=') === k ? 'on' : '', onclick: () => set(() => { c.op = k; }) }, n))));
        }
        const num = h('input', { type: 'number', value: c.n != null ? c.n : 1, inputmode: 'numeric' });
        num.addEventListener('change', () => set(() => { c.n = parseInt(num.value, 10) || 0; }));
        f.append(h('label', { class: 'f' }, '数'), num);
        if (c.t === 'if') f.append(h('label', { class: 'f' }, 'そうなら、この話へ (ちがえば このまま次のカードへ)'), h('button', { style: { width: '100%' }, onclick: () => pickScene('どの話へ?', (id) => set(() => { c.goto = id; }), c.goto) }, c.goto ? (P.scenes.find(x => x.id === c.goto) || {}).name : '行き先をえらぶ'));
        f.append(h('p', { class: 'hint' }, 'フラグは「好感度」みたいな数。はじめは 0。選択肢で足したり、「もし」で分けたりできる。'));
        break;
      }
      case 'branch': renderBranchForm(f, c, set); break;
      case 'cam': renderCamForm(f, c, set, s, i); break;
      case 'end': {
        const nm = h('input', { type: 'text', value: c.name || '', placeholder: '例: ナズナ・ハッピーエンド' });
        nm.addEventListener('change', () => set(() => { c.name = nm.value.trim(); }));
        f.append(h('h3', null, 'おわり (エンディング)'), h('label', { class: 'f' }, 'エンディングの名前'), nm, h('p', { class: 'hint' }, 'ここでゲームが終わって、タイトルにもどる。名前は「おまけ」のエンディング一覧に出る。'));
        f.append(h('label', { class: 'f' }, h('span', { class: 'row' }, h('input', { type: 'checkbox', checked: c.showName === undefined ? !!(c.name || '').trim() : c.showName, onchange: (e) => set(() => { c.showName = e.target.checked; }) }), '最後に エンディング名を画面に出す (- E N D - の下に)')), h('p', { class: 'hint' }, '名前を書くと、自動でチェックが入るよ。名前がないまま出すと、話の名前が出る'));
        f.append(h('label', { class: 'f' }, 'おまけの一覧に出す絵 (えらばなければ、この話の最後の CG)'), h('div', { class: 'row' },
          h('button', { class: 'grow', onclick: () => pickImage(['cg', 'bg', 'system'], (id) => set(() => { c.thumb = id; }), c.thumb) }, c.thumb ? aName(c.thumb) + ' (変える)' : '絵をえらぶ'),
          c.thumb ? h('button', { class: 'danger', onclick: () => set(() => { c.thumb = null; }) }, 'はずす') : null));
        f.append(h('p', { class: 'hint' }, 'スタッフロールを流したいときは、このカードの上に「スタッフロール」カードを入れてね。'));
        break;
      }
      case 'nvl': f.append(h('h3', null, '全画面テキスト'), h('div', { class: 'opts' },
          h('button', { class: c.on ? 'on' : '', onclick: () => set(() => { c.on = true; }) }, 'ここから 全画面'),
          h('button', { class: !c.on ? 'on' : '', onclick: () => set(() => { c.on = false; }) }, 'ふつうの窓にもどす')),
        h('p', { class: 'hint' }, '全画面のあいだは、文章が画面いっぱいに 下へ下へと つづいていく (いっぱいになったら自動で次のページ)。キャラのセリフは 名前「…」の形で出る。区切りたいところで「ページをめくる」カードを入れてね。')); break;
      case 'page': f.append(h('h3', null, 'ページをめくる'), h('p', { class: 'hint' }, '全画面テキストのとき、ここまでの文章を消して 新しいページにする。ふつうの窓のときは、窓の文章を消す。')); break;
      case 'credits': {
        const ta = h('textarea', { rows: 12, value: c.text || '' });
        ta.addEventListener('change', () => set(() => { c.text = ta.value; }));
        f.append(h('h3', null, 'スタッフロール'), h('p', { class: 'hint' }, '1行ずつ 下から上へ流れる。# で始まる行は 見出し (金色・小さめ)。空の行は すき間になる。'), ta,
          h('div', { class: 'row', style: { marginTop: '6px' } }, h('button', { onclick: () => { if (ta.value.trim()) { toast('いまの文章を消してから押してね', 2500); return; } ta.value = '# シナリオ\n' + PEN + '\n\n# イラスト\n' + PEN + '\n\n# 音楽\n(使った素材の名前)\n\n# 制作ツール\nコショウノベル\n\n\n\nThank you for playing'; set(() => { c.text = ta.value; }); } }, 'ひな形を入れる')),
          h('label', { class: 'f' }, '流れる時間'), h('div', { class: 'opts' }, [10, 20, 30, 45, 60].map(n => h('button', { class: (c.sec || 20) === n ? 'on' : '', onclick: () => set(() => { c.sec = n; }) }, n + '秒'))),
          h('p', { class: 'hint' }, '1回目は さいごまで見ないと とばせない。一度ゲームをクリアしたあとは タップでとばせる。'));
        break;
      }
    }
    box.append(f);
    return box;
  }
  /* カメラ: 絵の上をタップして 見る場所を決める */
  function renderCamForm(f, c, set, s, idx) {
    f.append(h('h3', null, 'カメラ (寄る・動かす)'), h('p', { class: 'hint' }, 'いま出ている背景か CG の、見たいところをタップ。大きさで どれくらい寄るか決める。次に背景や CG が変わると、全体にもどる。'));
    // このカードの時の 背景/CG
    let bg = null;
    const chain = []; let cur = s;
    for (let d = 0; d < 6; d++) { const par = M.parentOf(P, cur, [s, ...chain]); if (!par || chain.includes(par)) break; chain.unshift(par); cur = par; }
    const seq = []; chain.forEach(x => x.cards.forEach(q => seq.push(q))); for (let k = 0; k < idx; k++) seq.push(s.cards[k]);
    seq.forEach(q => { if (q.t === 'bg' || q.t === 'cg') bg = q.asset; });
    const cv = h('canvas', { width: 640, height: 360, class: 'camcv' });
    const ra = P.width / P.height;
    let z = (c.zoom || 100) / 100, cx = c.x != null ? c.x : 50, cy = c.y != null ? c.y : 50;
    let im = null;
    const draw = () => {
      const x = cv.getContext('2d');
      x.fillStyle = '#111'; x.fillRect(0, 0, cv.width, cv.height);
      if (!im) { x.fillStyle = '#999'; x.font = '20px sans-serif'; x.fillText(bg ? '読みこみ中…' : 'この前に 背景か CG を入れてね', 20, 40); return; }
      const s0 = Math.min(cv.width / im.width, cv.height / im.height);
      const ox = (cv.width - im.width * s0) / 2, oy = (cv.height - im.height * s0) / 2;
      x.drawImage(im, ox, oy, im.width * s0, im.height * s0);
      const r = camRect(im.width, im.height, ra, { z, x: cx, y: cy });
      x.fillStyle = 'rgba(0,0,0,.45)';
      x.fillRect(0, 0, cv.width, cv.height);
      x.drawImage(im, r.x, r.y, r.w, r.h, ox + r.x * s0, oy + r.y * s0, r.w * s0, r.h * s0);
      x.strokeStyle = '#FFD24A'; x.lineWidth = 3; x.strokeRect(ox + r.x * s0, oy + r.y * s0, r.w * s0, r.h * s0);
      cv._map = { ox, oy, s0, iw: im.width, ih: im.height };
    };
    if (bg) bmpOf(bg, true).then(b => { im = b; draw(); });
    draw();
    const pick = (e) => {
      const m = cv._map; if (!m) return;
      const rc = cv.getBoundingClientRect();
      const px = (e.clientX - rc.left) * cv.width / rc.width, py = (e.clientY - rc.top) * cv.height / rc.height;
      cx = Math.max(0, Math.min(100, (px - m.ox) / (m.iw * m.s0) * 100)); cy = Math.max(0, Math.min(100, (py - m.oy) / (m.ih * m.s0) * 100));
      draw();
    };
    let down = false;
    cv.addEventListener('pointerdown', (e) => { down = true; cv.setPointerCapture(e.pointerId); pick(e); });
    cv.addEventListener('pointermove', (e) => { if (down) pick(e); });
    cv.addEventListener('pointerup', () => { if (!down) return; down = false; set(() => { c.x = Math.round(cx); c.y = Math.round(cy); }); });
    f.append(cv);
    f.append(h('label', { class: 'f' }, 'どれくらい寄る?'), h('div', { class: 'opts' }, [[100, '全体'], [150, '1.5倍'], [200, '2倍'], [300, '3倍']].map(([v, n]) => h('button', { class: Math.round(z * 100) === v ? 'on' : '', onclick: () => set(() => { c.zoom = v; c.x = Math.round(cx); c.y = Math.round(cy); }) }, n))));
    f.append(h('label', { class: 'f' }, '動く時間'), h('div', { class: 'opts' }, [[0, 'すぐ'], [800, '0.8秒'], [1500, '1.5秒'], [3000, '3秒'], [6000, '6秒']].map(([v, n]) => h('button', { class: (c.ms != null ? c.ms : 1500) === v ? 'on' : '', onclick: () => set(() => { c.ms = v; }) }, n))));
    f.append(h('label', { class: 'f' }, h('span', { class: 'row' }, h('input', { type: 'checkbox', checked: c.wait, onchange: (e) => set(() => { c.wait = e.target.checked; }) }), '動き終わるまで 次へ進まない')));
    f.append(h('p', { class: 'hint' }, 'ゆっくり動かしたいときは、カメラのカードを2枚つづけて (1枚目「すぐ」で寄る → 2枚目「6秒」で別の場所へ) が きれい。'));
  }
  function sceneName(id) { const x = P.scenes.find(s => s.id === id); return x ? x.name : null; }
  function renderBranchForm(f, c, set) {
    const mode = c.mode || 'top';
    f.append(h('h3', null, 'ルート分岐'), h('p', { class: 'hint' }, 'プレイヤーは選ばない。フラグの数を見て、自動で行き先が決まる。'));
    f.append(h('label', { class: 'f' }, '決め方'), h('div', { class: 'opts' },
      h('button', { class: mode === 'top' ? 'on' : '', onclick: () => set(() => { c.mode = 'top'; }) }, 'いちばん高い人へ'),
      h('button', { class: mode === 'list' ? 'on' : '', onclick: () => set(() => { c.mode = 'list'; }) }, '条件を上から見る')));
    f.append(h('p', { class: 'hint' }, mode === 'top' ? '好感度がいちばん高いヒロインのルートへ。同じ数のときは上にある人が優先。' : '上から順に条件を見て、最初に当てはまった行き先へ。'));
    (c.items || []).forEach((it, k) => {
      const sec = h('div', { class: 'sec', style: { padding: '10px 12px', marginTop: '10px' } },
        h('div', { class: 'row' }, h('b', { class: 'grow' }, (k + 1) + 'つめ'),
          h('button', { 'aria-label': '上へ', disabled: k === 0, onclick: () => set(() => { c.items.splice(k, 1); c.items.splice(k - 1, 0, it); }) }, '▲'),
          h('button', { class: 'danger', onclick: () => set(() => { c.items.splice(k, 1); }) }, '消す')),
        h('label', { class: 'f' }, 'フラグ'), h('select', { onchange: (e) => set(() => { it.v = e.target.value || null; }) }, h('option', { value: '' }, '(えらぶ)'), P.vars.map(v => h('option', { value: v.id, selected: it.v === v.id ? true : null }, v.name))),
        mode === 'list' ? h('div', null, h('label', { class: 'f' }, '条件'), h('div', { class: 'row' },
          h('select', { onchange: (e) => set(() => { it.op = e.target.value; }) }, [['>=', '以上'], ['<=', '以下'], ['==', 'ちょうど'], ['!=', 'ちがう']].map(([o, n]) => h('option', { value: o, selected: (it.op || '>=') === o ? true : null }, n))),
          h('input', { type: 'number', value: it.n != null ? it.n : 1, style: { width: '100px' }, onchange: (e) => set(() => { it.n = parseInt(e.target.value, 10) || 0; }) }))) : null,
        h('label', { class: 'f' }, 'このルートへ'), h('button', { style: { width: '100%' }, onclick: () => pickScene('行き先', (id) => set(() => { it.goto = id; }), it.goto) }, sceneName(it.goto) || '行き先をえらぶ'));
      f.append(sec);
    });
    f.append(h('button', { style: { width: '100%', marginTop: '10px', borderStyle: 'dashed' }, onclick: () => set(() => { (c.items = c.items || []).push({ v: null, op: '>=', n: 1, goto: null }); }) }, '＋ 行き先をふやす'));
    if (mode === 'top') {
      const mn = h('input', { type: 'number', value: c.min || 0, style: { width: '100px' } });
      mn.addEventListener('change', () => set(() => { c.min = parseInt(mn.value, 10) || 0; }));
      f.append(h('label', { class: 'f' }, 'いちばん高くても、この数より少ないときは「それ以外」へ (0 なら いつも誰かのルート)'), mn);
    }
    f.append(h('label', { class: 'f' }, 'それ以外のとき (バッドエンド・ノーマルなど)'), h('div', { class: 'row' },
      h('button', { class: 'grow', onclick: () => pickScene('それ以外のとき', (id) => set(() => { c.elseGoto = id; }), c.elseGoto) }, sceneName(c.elseGoto) || 'えらばない (このまま次のカードへ)'),
      c.elseGoto ? h('button', { class: 'danger', onclick: () => set(() => { c.elseGoto = null; }) }, 'はずす') : null));
    f.append(h('button', { style: { marginTop: '12px', borderStyle: 'dashed' }, onclick: async () => { const n = await ask('新しいフラグの名前', '好感度'); if (n) change(() => { P.vars.push({ id: M.uid('v'), name: n, global: false }); }); } }, '＋ 新しいフラグを作る'));
  }
  function varPicker(cur, done) {
    const o = h('div', { class: 'opts' });
    P.vars.forEach(v => o.append(h('button', { class: cur === v.id ? 'on' : '', onclick: () => done(v.id) }, v.name)));
    o.append(h('button', { style: { borderStyle: 'dashed' }, onclick: async () => { const n = await ask('新しいフラグの名前', '好感度'); if (!n) return; const v = { id: M.uid('v'), name: n, global: false }; change(() => { P.vars.push(v); }); done(v.id); } }, '＋ 新しいフラグ'));
    return o;
  }
  function renderChoiceForm(f, c, set) {
    f.append(h('h3', null, '選択肢'));
    (c.options || []).forEach((o, k) => {
      const t = h('input', { type: 'text', value: o.text || '' });
      t.addEventListener('change', () => set(() => { o.text = t.value.trim(); }));
      const dest = P.scenes.find(s => s.id === o.goto);
      const sec = h('div', { class: 'sec', style: { padding: '10px 12px', marginTop: '10px' } },
        h('div', { class: 'row' }, h('b', { class: 'grow' }, (k + 1) + 'つめ'), h('button', { class: 'danger', disabled: c.options.length <= 1, onclick: () => set(() => { c.options.splice(k, 1); }) }, '消す')),
        h('label', { class: 'f' }, '出る文字'), t,
        h('label', { class: 'f' }, '選んだら、この話へ'),
        h('div', { class: 'row' },
          h('button', { class: 'grow', onclick: () => pickScene('「' + (o.text || '') + '」を選んだら?', (id) => set(() => { o.goto = id; }), o.goto, true) }, o.goto === '_next' ? '分かれずに次へ進む' : dest ? dest.name : '行き先をえらぶ'),
          dest ? h('button', { onclick: () => { sceneId = dest.id; cardId = null; render(); } }, '開く') : null),
        h('details', { open: o.cond || o.set ? true : null }, h('summary', { class: 'hint', style: { padding: '8px 0' } }, 'フラグ (もっとくわしく)'),
          h('label', { class: 'f' }, '選んだら、フラグを足す'),
          h('div', { class: 'row' }, h('select', { onchange: (e) => set(() => { o.set = e.target.value ? { v: e.target.value, op: '+', n: (o.set && o.set.n) || 1 } : null; }) }, h('option', { value: '' }, '(なし)'), P.vars.map(v => h('option', { value: v.id, selected: o.set && o.set.v === v.id ? true : null }, v.name))),
            o.set ? h('input', { type: 'number', value: o.set.n, style: { width: '90px' }, onchange: (e) => set(() => { o.set.n = parseInt(e.target.value, 10) || 0; }) }) : null),
          h('label', { class: 'f' }, 'フラグが足りないときは出さない'),
          h('div', { class: 'row' }, h('select', { onchange: (e) => set(() => { o.cond = e.target.value ? { v: e.target.value, op: '>=', n: (o.cond && o.cond.n) || 1 } : null; }) }, h('option', { value: '' }, '(いつも出す)'), P.vars.map(v => h('option', { value: v.id, selected: o.cond && o.cond.v === v.id ? true : null }, v.name))),
            o.cond ? h('span', null, 'が') : null, o.cond ? h('input', { type: 'number', value: o.cond.n, style: { width: '90px' }, onchange: (e) => set(() => { o.cond.n = parseInt(e.target.value, 10) || 0; }) }) : null, o.cond ? h('span', null, '以上') : null),
          P.vars.length ? null : h('p', { class: 'hint' }, 'フラグは「設定」タブで作れる')));
      f.append(sec);
    });
    f.append(h('button', { style: { width: '100%', marginTop: '10px', borderStyle: 'dashed' }, onclick: () => { const cont = c.options.length && c.options.every(o => o.goto === '_next'); if (cont) { set(() => { c.options.push({ text: '選択肢' + (c.options.length + 1), goto: '_next' }); }); return; } const sc0 = scene(); const t = '選択肢' + (c.options.length + 1); const dest = { id: M.uid('s'), name: t, cards: [], next: 'end', recall: { on: false }, route: sc0.route }; set(() => { let k = P.scenes.length - 1; while (k >= 0 && P.scenes[k].route !== sc0.route) k--; P.scenes.splice(k + 1, 0, dest); c.options.push({ text: t, goto: dest.id }); }); } }, '＋ 選択肢を足す'));
  }

  // まとめ書き
  let writerTm = 0;
  function renderWriter(mid, s) {
    const ta = h('textarea', { spellcheck: 'false', value: M.toText(P, s) });
    clearTimeout(writerTm);
    const apply = () => { clearTimeout(writerTm); if (!ta.isConnected) return; const cards = M.fromText(P, s, ta.value); if (JSON.stringify(cards) !== JSON.stringify(s.cards)) change(() => { s.cards = cards; }, { quiet: true }); };
    ta.addEventListener('input', () => { clearTimeout(writerTm); writerTm = setTimeout(apply, 800); });
    ta.addEventListener('blur', apply);
    const ins = (label) => {
      const p = ta.selectionStart, v = ta.value;
      const ls = v.lastIndexOf('\n', p - 1) + 1;
      ta.value = v.slice(0, ls) + '◆' + label + '\n' + v.slice(ls);
      apply();
    };
    // ◆ の行を足すときは、カードを作ってから文章をつくりなおす
    const addHere = () => {
      apply();
      const p = ta.selectionStart, v = ta.value;
      const lineNo = v.slice(0, p).split('\n').length - 1;
      // その行より前の、カードの数
      const lines = v.split('\n').filter(x => x.trim());
      const before = v.slice(0, p).split('\n').filter(x => x.trim()).length - (v.slice(0, p).endsWith('\n') || p === 0 ? 0 : 1);
      const at = Math.max(0, Math.min(s.cards.length, before));
      cardId = at > 0 ? s.cards[at - 1].id : null;
      if (at === 0 && s.cards.length) { /* 先頭: 選んでいるカードなし → 最後に入るので、あとで並べかえ */ }
      void lineNo; void lines; void ins;
      addMenuThenWriter(at);
    };
    mid.append(h('div', { class: 'writer' },
      h('div', { class: 'hint' }, 'ふつうに書くだけ。キャラ名「セリフ」はセリフ (キャラの登録が必要)、それ以外は地の文になる。', h('br'), '◆ の行は 背景やキャラなどのカード。行ごと消すとカードも消える。カーソルの行に入れるときは「＋ ここに入れる」。'),
      h('div', { class: 'row' }, h('button', { class: 'soft', onclick: addHere }, '＋ ここに入れる'), P.chars.map(C => h('button', { class: 'chip', onclick: () => { const p = ta.selectionStart; ta.setRangeText(C.name + '「」', p, p, 'end'); ta.selectionStart = ta.selectionEnd = p + C.name.length + 1; ta.focus(); ta.dispatchEvent(new Event('input')); } }, C.name + '「」'))),
      ta));
    mid.append(h('div', { class: 'comp' }, h('div', { class: 'hint' }, '書いた内容は自動でカードになるよ。「カード」にもどると、表情やボイスをつけられる。')));
  }
  function addMenuThenWriter(at) {
    const s = scene();
    // 先頭に入れたいときは、一度末尾に入れてから動かす
    const before = s.cards.length;
    const wasFirst = at === 0;
    if (wasFirst) cardId = null;
    addMenu();
    const watch = setInterval(() => {
      if ($('#sheetBg')) return;
      clearInterval(watch);
      if (wasFirst && s.cards.length > before) { const c = s.cards[s.cards.length - 1]; change(() => { s.cards.pop(); s.cards.unshift(c); }); }
      render();
    }, 300);
  }

  // ---------------- ルートの図 ----------------
  let mapZoom = 1;
  function openMap() { tab = 'map'; render(); }
  function renderMap(v) {
    const L = M.links(P);
    const reach = M.reachable(P);
    const seen = P.seen || { s: {}, e: {} };
    // 深さ = 最初の話からの いちばん長い道のり (もどる線は数えない)
    const depth = {}, out = {};
    L.forEach(l => { (out[l.from] = out[l.from] || []).push(l.to); });
    const state = {}, order = [], back = new Set();
    const dfs = (id) => { state[id] = 1; for (const t of out[id] || []) { if (state[t] === 1) back.add(id + '>' + t); else if (!state[t]) dfs(t); } state[id] = 2; order.push(id); };
    if (P.scenes[0]) dfs(P.scenes[0].id);
    P.scenes.forEach(x => { if (!state[x.id]) dfs(x.id); });
    order.reverse().forEach(id => { if (depth[id] === undefined) depth[id] = 0; for (const t of out[id] || []) if (!back.has(id + '>' + t)) depth[t] = Math.max(depth[t] || 0, depth[id] + 1); });
    // 行けない話は 同じルートの前の話の となり
    P.scenes.forEach((x, i) => { if (!reach.has(x.id)) { for (let k = i - 1; k >= 0; k--) if (P.scenes[k].route === x.route) { depth[x.id] = Math.max(depth[x.id] || 0, depth[P.scenes[k].id] + 1); break; } } });
    // 使われている列だけ詰める
    const cols = [...new Set(Object.values(depth))].sort((a, b) => a - b);
    const colOf = {}; cols.forEach((d, k) => { colOf[d] = k; });
    const z = mapZoom;
    const NW = 170, NH = 66, GX = 128, GY = 16, LX = Math.ceil(100 / z), PADY = 12;
    const pos = {}; let y = 6, W = 0;
    const lanes = [];
    orderedRoutes().forEach(r => {
      const ss = P.scenes.filter(x => x.route === r.id);
      const byD = {}; ss.forEach(x => { (byD[colOf[depth[x.id]]] = byD[colOf[depth[x.id]]] || []).push(x); });
      const rows = Math.max(1, ...Object.values(byD).map(a => a.length));
      const hgt = rows * (NH + GY) - GY + PADY * 2;
      Object.entries(byD).forEach(([d, a]) => a.forEach((x, k) => { pos[x.id] = { x: LX + 16 + d * (NW + GX), y: y + PADY + k * (NH + GY) }; W = Math.max(W, pos[x.id].x + NW + GX + 30); }));
      lanes.push({ r, y, h: hgt });
      y += hgt + 8;
    });
    const H = y + 6; W = Math.max(W, 600);
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H); svg.setAttribute('width', Math.round(W * z)); svg.setAttribute('height', Math.round(H * z)); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'ルートの図');
    const S = (t, a, txt, parent) => { const e = document.createElementNS(ns, t); for (const k in a) if (a[k] != null) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; (parent || svg).append(e); return e; };
    const defs = document.createElementNS(ns, 'defs');
    defs.innerHTML = ['ar:#9A94A3', 'arp:#8A4FC2', 'aro:#B7791F'].map(x => { const [id, c] = x.split(':'); return '<marker id="' + id + '" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="' + c + '"/></marker>'; }).join('');
    svg.append(defs);
    lanes.forEach(({ r, y: ly, h: lh }) => { S('rect', { x: 0, y: ly, width: W, height: lh, rx: 12, fill: r.color, 'fill-opacity': 0.08 }); });
    // 線 (同じ行き先は まとめる)
    const merged = [];
    for (const l of L) {
      const m = merged.find(x => x.from === l.from && x.to === l.to && x.kind === l.kind);
      if (m) { m.n++; m.label = m.n + ' つの選択肢'; } else merged.push(Object.assign({ n: 1 }, l));
    }
    const labels = [];
    for (const l of merged) {
      const a = pos[l.from], b = pos[l.to]; if (!a || !b) continue;
      const x1 = a.x + NW, y1 = a.y + NH / 2, x2 = b.x, y2 = b.y + NH / 2;
      const bk = x2 <= x1;
      // まっすぐだと ほかの話の下を通るときは、段のすき間をまわる
      const blocked = !bk && P.scenes.some(o => { const q = pos[o.id]; if (!q || o.id === l.from || o.id === l.to) return false; if (q.x <= x1 || q.x + NW >= x2) return false; const t = (q.x + NW / 2 - x1) / (x2 - x1), yy = y1 + (y2 - y1) * t; return yy > q.y - 6 && yy < q.y + NH + 6; });
      let d;
      if (bk) d = `M${x1},${y1} C${x1 + 70},${y1 - 80} ${x2 - 70},${y2 - 80} ${x2},${y2}`;
      else if (blocked) {
        const ln = lanes.find(L2 => y2 >= L2.y && y2 <= L2.y + L2.h) || lanes[0];
        const yb = y2 >= y1 ? ln.y + ln.h - 5 : ln.y + 5;
        d = `M${x1},${y1} C${x1 + 50},${y1} ${x1 + 30},${yb} ${x1 + 80},${yb} L${x2 - 80},${yb} C${x2 - 30},${yb} ${x2 - 50},${y2} ${x2},${y2}`;
      } else d = `M${x1},${y1} C${x1 + 60},${y1} ${x2 - 60},${y2} ${x2},${y2}`;
      const col = l.kind === 'choice' ? '#8A4FC2' : l.kind === 'if' ? '#B7791F' : '#B3ADBD';
      S('path', { d, fill: 'none', stroke: col, 'stroke-width': l.kind === 'choice' ? 2.6 : l.kind === 'if' ? 2.2 : 1.6, 'marker-end': 'url(#' + (l.kind === 'choice' ? 'arp' : l.kind === 'if' ? 'aro' : 'ar') + ')', 'stroke-dasharray': l.kind === 'if' ? '6 4' : null });
      if (l.label) labels.push({ x: bk ? (x1 + x2) / 2 : x2 - 8, y: bk ? Math.max(14, Math.min(y1, y2) - 58) : y2 - 7, t: (l.kind === 'if' ? '◇ ' : '') + l.label, col, anchor: bk ? 'middle' : 'end' });
    }
    // 文字は 行き先の すぐ手前に (どの話へ行く線か わかるように)
    labels.forEach(lb => S('text', { x: lb.x, y: lb.y, 'font-size': 11, fill: lb.col, 'text-anchor': lb.anchor, stroke: '#fff', 'stroke-width': 4, 'paint-order': 'stroke' }, lb.t.length > 18 ? lb.t.slice(0, 18) + '…' : lb.t));
    // 話の四角 (名前は2行まで)
    const split2 = (t, n) => t.length <= n ? [t] : [t.slice(0, n), t.length > n * 2 ? t.slice(n, n * 2 - 1) + '…' : t.slice(n)];
    const endings = [];
    for (const x of P.scenes) {
      const p = pos[x.id]; if (!p) continue;
      const r = routeOf(x);
      const ok = reach.has(x.id);
      const g = document.createElementNS(ns, 'g'); g.style.cursor = 'pointer';
      g.addEventListener('click', () => mapNodeMenu(x));
      S('title', {}, x.name, g);
      S('rect', { x: p.x, y: p.y, width: NW, height: NH, rx: 12, fill: x.id === sceneId ? '#FBF1F4' : '#fff', stroke: ok ? (x.id === sceneId ? '#C2365F' : '#D8D1C6') : '#C53030', 'stroke-width': 2, 'stroke-dasharray': ok ? null : '5 4' }, null, g);
      S('rect', { x: p.x, y: p.y + 8, width: 5, height: NH - 16, rx: 2, fill: r.color }, null, g);
      split2(x.name, 11).forEach((ln, k) => S('text', { x: p.x + 14, y: p.y + 21 + k * 17, 'font-size': 14, fill: '#24212E' }, ln, g));
      const errs = built ? built.errors.filter(e => e.scene === x.id).length : 0;
      S('text', { x: p.x + 14, y: p.y + NH - 9, 'font-size': 11, fill: !ok || errs ? '#C53030' : '#9A94A3' }, !ok ? 'どこからも来ない' : errs ? '⚠ 直すところ ' + errs : x.cards.length + ' 枚', g);
      if (seen.s[x.id]) S('text', { x: p.x + NW - 26, y: p.y + NH - 9, 'font-size': 12, 'font-weight': 700, fill: '#2E7D5B', 'text-anchor': 'end' }, '✓通った', g);
      svg.append(g);
      const en = M.endingOf(P, x);
      if (en) {
        const name = en.name || x.name;
        const got = !!seen.e[x.id];
        endings.push({ s: x, name, named: !!en.name, ok, r, seen: got });
        const fx = p.x + NW + 34, fy = p.y + 10;
        const fg = document.createElementNS(ns, 'g'); fg.style.cursor = 'pointer';
        fg.addEventListener('click', () => { sceneId = x.id; tab = 'scen'; const ec = x.cards.find(c => c.t === 'end'); cardId = ec ? ec.id : null; inspOpen = !!ec; render(); });
        S('title', {}, name, fg);
        S('path', { d: `M${fx},${fy} l0,${NH - 18} M${fx},${fy} l14,0 l-4,7 l4,7 l-14,0`, fill: got ? '#C53030' : '#fff', stroke: '#C53030', 'stroke-width': 2 }, null, fg);
        split2(name, 7).forEach((ln, k) => S('text', { x: fx + 20, y: fy + 12 + k * 15, 'font-size': 12, 'font-weight': 700, fill: '#C53030' }, ln, fg));
        S('text', { x: fx + 20, y: fy + 44, 'font-size': 10, fill: got ? '#2E7D5B' : '#9A94A3' }, got ? '✓ 見た' : 'END', fg);
        svg.append(fg);
      }
    }
    // 図の外わく: 左のルート名 (横にスクロールしても残る) と、つなぐ取っ手
    const wrap = h('div', { class: 'mapwrap', style: { width: Math.round(W * z) + 'px', height: Math.round(H * z) + 'px' } });
    wrap.append(svg);
    const lab = h('div', { class: 'lanelab' });
    lanes.forEach(({ r, y: ly, h: lh }) => lab.append(h('div', { class: 'll', style: { top: Math.round(ly * z) + 'px', height: Math.round(lh * z) + 'px', borderColor: r.color } },
      h('b', { style: { color: r.color } }, rname(r)), h('button', { class: 'ghost', onclick: () => addScene(null, null, r.id) }, '＋ 話'))));
    wrap.append(lab);
    for (const x of P.scenes) {
      const p = pos[x.id]; if (!p) continue;
      const r = routeOf(x);
      const hs = Math.round(Math.max(28, Math.min(44, 44 * z)));
      const b = h('button', { class: 'hdlb', 'aria-label': x.name + ' からつなぐ', style: { left: Math.round((p.x + NW) * z) + 'px', top: Math.round((p.y + NH / 2) * z) + 'px', color: r.color, borderColor: r.color, width: hs + 'px', height: hs + 'px', minHeight: hs + 'px', margin: (-hs / 2) + 'px 0 0 ' + (-hs / 2) + 'px', fontSize: Math.round(hs * 0.42) + 'px' } }, '→');
      b.addEventListener('pointerdown', (e) => startConnect(e, b, x, svg, pos, lanes, NW, NH));
      b.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
      wrap.append(b);
    }
    const mapBox = h('div', { class: 'map sec' }, wrap);
    mapBox.addEventListener('scroll', () => { lab.style.transform = 'translateX(' + mapBox.scrollLeft + 'px)'; });
    // 一覧
    const unreached = endings.filter(e => !e.ok).length;
    const orphans = P.scenes.filter(x => !reach.has(x.id));
    const pg = h('div', { class: 'page scroll mapview' });
    pg.append(h('div', { class: 'row', style: { flexWrap: 'wrap', marginBottom: '8px' } },
      h('h2', { class: 'grow', style: { margin: 0 } }, 'ルート'),
      h('div', { class: 'seg' },
        h('button', { 'aria-label': '小さく', onclick: () => { mapZoom = Math.max(0.5, +(mapZoom - 0.15).toFixed(2)); render(); } }, '－'),
        h('button', { onclick: () => { const vw = (mapBox.clientWidth || window.innerWidth) - 8; const vh = window.innerHeight - mapBox.getBoundingClientRect().top - 16; mapZoom = Math.max(0.5, Math.min(1, vw / W, vh / H)); render(); if (mapZoom === 0.5 && (vw / W < 0.5 || vh / H < 0.5)) toast('これ以上小さくすると字が読めないので、ここまで。指で動かして見てね', 3500); } }, '全体'),
        h('button', { 'aria-label': '大きく', onclick: () => { mapZoom = Math.min(1.6, +(mapZoom + 0.15).toFixed(2)); render(); } }, '＋')),
      h('button', { onclick: () => newRoute() }, '＋ ルート'),
      h('button', { class: 'pri', onclick: () => { tab = 'scen'; render(); } }, '話を書く')));
    const okE = endings.filter(e => e.ok), okS = P.scenes.filter(x => reach.has(x.id));
    const nSeenE = okE.filter(e => e.seen).length, nSeenS = okS.filter(x => seen.s[x.id]).length;
    pg.append(h('div', { class: 'cover row' },
      h('span', null, '見たエンディング ', h('b', null, nSeenE + ' / ' + okE.length)),
      h('span', null, '通った話 ', h('b', null, nSeenS + ' / ' + okS.length)),
      h('span', { class: 'legend hint' }, h('span', { style: { color: '#8A4FC2' } }, '━ 選択肢'), h('span', { style: { color: '#B7791F' } }, '┅ フラグ'), h('span', { style: { color: '#C53030' } }, '⚑ END')),
      h('span', { class: 'grow' }),
      h('button', { class: 'ghost', onclick: () => sheet('ルートの図の使いかた', h('div', null,
        h('p', null, '話の右の → を、つなげたい話まで指でなぞると つながる。何もないところで離すと、その段のルートに新しい話を作って つなぐ。'),
        h('p', null, '話をタップすると、開く・つぎの話を足す・選択肢で分ける などのメニューが出る。'),
        h('p', null, '▶ で遊ぶと、通った話と 見たエンディングに ✓ がつく。'))) }, '使いかた'),
      (nSeenE || nSeenS) ? h('button', { class: 'ghost', onclick: async () => { if (await confirmSheet('記録を消す?', '「見た」「通った」の印を全部消す', '消す')) { P.seen = { s: {}, e: {} }; save(); render(); } } }, '記録を消す') : null));
    pg.append(mapBox);
    const elist = h('div', { class: 'sec' }, h('h3', null, 'エンディング ', h('span', { class: 'hint' }, okE.length + ' こ (見た ' + nSeenE + ')' + (unreached ? ' ・ ほかに 行けないもの ' + unreached + ' こ' : ''))));
    if (!endings.length) elist.append(h('p', { class: 'hint' }, 'まだない。話の最後に「おわり」カードを入れると、ここに並ぶよ。'));
    orderedRoutes().forEach(r => {
      const es = endings.filter(e => e.r === r);
      if (!es.length) return;
      elist.append(h('div', { class: 'hint', style: { marginTop: '8px', color: r.color, fontWeight: 700, paddingLeft: r.parent ? '14px' : 0 } }, rname(r)));
      es.forEach(e => elist.append(h('button', { class: 'erow' + (e.seen ? ' seen' : ''), onclick: () => { sceneId = e.s.id; tab = 'scen'; const ec = e.s.cards.find(c => c.t === 'end'); cardId = ec ? ec.id : null; inspOpen = !!ec; render(); } },
        h('span', { class: 'flag' }, e.seen ? '✓' : '⚑'), h('span', { class: 'grow', style: { textAlign: 'left' } }, e.name, h('small', null, ' ・ ' + e.s.name)),
        !e.ok ? h('span', { style: { color: 'var(--ng)' } }, 'どこからも行けない') : !e.named ? h('span', { class: 'hint' }, '名前をつける') : null)));
    });
    pg.append(elist);
    if (orphans.length) pg.append(h('div', { class: 'sec' }, h('h3', { style: { color: 'var(--ng)' } }, 'どこからも来ない話 ' + orphans.length + ' こ'),
      h('p', { class: 'hint' }, '選択肢・ルート分岐・ジャンプのどれからも つながっていない話。遊ぶと たどりつけないよ。つなぐには: 上の図で、前の話の右の → を この話まで指でなぞる。または 前の話の最後に 選択肢かルート分岐を入れて、行き先に この話を選ぶ。'),
      orphans.map(x => h('button', { class: 'erow', onclick: () => mapNodeMenu(x) }, h('span', { class: 'dot', style: { background: routeOf(x).color } }), h('span', { class: 'grow', style: { textAlign: 'left' } }, x.name), h('span', { class: 'hint' }, routeOf(x).name)))));
    v.append(pg);
    // いま開いている話が見えるように
    requestAnimationFrame(() => { const p = pos[sceneId]; if (p && mapBox.scrollLeft === 0) mapBox.scrollLeft = Math.max(0, (p.x - 120) * z); });
  }
  /* 図の上で → をなぞって つなぐ */
  function startConnect(e, btn, src, svg, pos, lanes, NW, NH) {
    e.preventDefault(); e.stopPropagation();
    try { btn.setPointerCapture(e.pointerId); } catch (er) { }
    const ns = 'http://www.w3.org/2000/svg';
    const pt = (ev) => { const p = svg.createSVGPoint(); p.x = ev.clientX; p.y = ev.clientY; return p.matrixTransform(svg.getScreenCTM().inverse()); };
    const p0 = pos[src.id], x0 = p0.x + NW, y0 = p0.y + NH / 2;
    const line = document.createElementNS(ns, 'path');
    line.setAttribute('fill', 'none'); line.setAttribute('stroke', '#C2365F'); line.setAttribute('stroke-width', 3); line.setAttribute('stroke-dasharray', '6 4');
    svg.append(line);
    let moved = false, last = { x: x0, y: y0 }, lastEv = e, timer = 0;
    const target = (q) => P.scenes.find(x => { const p = pos[x.id]; return p && q.x >= p.x - 6 && q.x <= p.x + NW + 6 && q.y >= p.y - 6 && q.y <= p.y + NH + 6; });
    let hl = null;
    const hbox = btn.closest('.map'), vbox = btn.closest('.mapview');
    const draw = () => {
      const q = pt(lastEv); last = q;
      if (Math.hypot(q.x - x0, q.y - y0) > 10) moved = true;
      line.setAttribute('d', `M${x0},${y0} C${x0 + 50},${y0} ${q.x - 50},${q.y} ${q.x},${q.y}`);
      const t = target(q);
      if (hl) { hl.remove(); hl = null; }
      if (t && t !== src) { const p = pos[t.id]; hl = document.createElementNS(ns, 'rect'); [['x', p.x - 4], ['y', p.y - 4], ['width', NW + 8], ['height', NH + 8], ['rx', 14], ['fill', 'none'], ['stroke', '#C2365F'], ['stroke-width', 3]].forEach(([k, v]) => hl.setAttribute(k, v)); svg.append(hl); }
    };
    // 端に来たら 図を動かす (横も縦も)
    const edge = () => {
      let dx = 0, dy = 0;
      const hr = hbox.getBoundingClientRect(), vr = vbox ? vbox.getBoundingClientRect() : hr;
      if (lastEv.clientX > hr.right - 40) dx = 16; else if (lastEv.clientX < hr.left + 40) dx = -16;
      if (lastEv.clientY > vr.bottom - 50) dy = 16; else if (lastEv.clientY < vr.top + 50) dy = -16;
      if (dx) hbox.scrollLeft += dx;
      if (dy && vbox) vbox.scrollTop += dy;
      if (dx || dy) draw();
    };
    timer = setInterval(edge, 30);
    const move = (ev) => { lastEv = ev; draw(); };
    const finish = (ok) => {
      clearInterval(timer);
      btn.removeEventListener('pointermove', move); btn.removeEventListener('pointerup', up); btn.removeEventListener('pointercancel', cancel);
      line.remove(); if (hl) hl.remove();
      if (!ok) return;
      if (!moved) { mapNodeMenu(src); return; }
      const t = target(last);
      if (t === src) return;
      if (t) { connectMenu(src, t); return; }
      const lane = lanes.find(l => last.y >= l.y && last.y <= l.y + l.h);
      connectMenu(src, null, lane ? lane.r : routeOf(src));
    };
    const up = () => finish(true), cancel = () => finish(false);
    btn.addEventListener('pointermove', move); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', cancel);
  }
  function connectMenu(src, dst, newRoute) {
    const endCard = src.cards.find(c => c.t === 'end');
    if (endCard) {
      sheet('「' + src.name + '」は おわり (エンディング) になってる', h('p', null, 'このままだと、ここでゲームが終わるので つなげない。おわりカードを外して つなぐ?'),
        [{ label: 'やめる' }, { label: 'おわりを外して つなぐ', cls: 'pri', fn: () => { change(() => { src.cards = src.cards.filter(c => c !== endCard); }, { quiet: true }); setTimeout(() => connectMenu(src, dst, newRoute), 0); } }]);
      return;
    }
    const last = src.cards[src.cards.length - 1];
    const dstName = dst ? '「' + dst.name + '」' : '新しい話';
    const ensureDst = async () => {
      if (dst) return dst;
      const n = await ask('新しい話の名前', newRoute.name.replace(/ルート$/, '') + ' ' + (P.scenes.filter(x => x.route === newRoute.id).length + 1) + '話');
      if (!n) return null;
      return addScene(n, null, newRoute.id);
    };
    const B = (name, sub, fn) => h('button', { onclick: async () => { closeSheet(); const d = await ensureDst(); if (d) fn(d); } }, name, h('small', null, sub));
    const opts = [];
    opts.push(B('選択肢でつなぐ', last && last.t === 'choice' ? 'いまの選択肢に 1つ足す' : 'この話の最後に 選択肢を入れる', (d) => {
      change(() => {
        let c = last && last.t === 'choice' ? last : null;
        if (!c) { c = { id: M.uid('c'), t: 'choice', options: [] }; src.cards.push(c); if ((src.next || 'auto') !== 'auto' || M.nextAuto(P, src)) { /* 元の行き先は 選択肢の1つめに残す */ const keep = src.next && src.next !== 'auto' && src.next !== 'end' && src.next !== 'title' ? src.next : (M.nextAuto(P, src) || {}).id; if (keep && keep !== d.id) c.options.push({ text: (P.scenes.find(x => x.id === keep) || {}).name || '選択肢', goto: keep }); } }
        c.options.push({ text: d.name, goto: d.id });
        sceneId = src.id; cardId = c.id; inspOpen = true;
      });
      toast('選択肢の文字は「シナリオ」の右の欄で変えられるよ', 3000);
    }));
    if (last && last.t === 'branch') opts.push(B('ルート分岐の行き先に足す', 'フラグはあとで選ぶ', (d) => change(() => { (last.items = last.items || []).push({ v: null, op: '>=', n: 1, goto: d.id }); sceneId = src.id; cardId = last.id; inspOpen = true; })));
    if (!last || !M.stops(src) || last.t === 'jump') opts.push(B('そのまま進む', 'この話が終わったら ' + dstName + ' へ', (d) => change(() => { if (last && last.t === 'jump') last.goto = d.id; else src.next = d.id; })));
    sheet('「' + src.name + '」→ ' + dstName, h('div', null, h('p', { class: 'hint' }, 'どうやってつなぐ?'), h('div', { class: 'bigs' }, opts)));
  }
  function mapNodeMenu(s) {
    const r = routeOf(s);
    const B = (name, sub, fn) => h('button', { onclick: () => { closeSheet(); fn(); } }, name, sub ? h('small', null, sub) : null);
    const lastCardSel = () => { sceneId = s.id; tab = 'scen'; cardId = s.cards.length ? s.cards[s.cards.length - 1].id : null; };
    sheet(s.name, h('div', null, h('p', { class: 'hint' }, r.name + ' ・ カード ' + s.cards.length + ' 枚'),
      h('div', { class: 'bigs' },
        B('開く', '話を書く', () => { sceneId = s.id; cardId = null; tab = 'scen'; render(); }),
        B('つぎの話を足す', '同じルートに', async () => { const ns2 = await addScene(null, s.id, s.route); if (ns2) { sceneId = ns2.id; tab = 'scen'; render(); } }),
        B('選択肢で分ける', 'この話の最後に', () => { lastCardSel(); render(); newChoice(); }),
        B('ルート分岐を入れる', '好感度で自動で', () => { lastCardSel(); newBranch(); }),
        B('おわりにする', 'エンディング', async () => { const n = await ask('エンディングの名前', r.id === P.routes[0].id ? 'ノーマルエンド' : r.name.replace(/ルート$/, '') + '・ハッピーエンド'); if (n == null) return; change(() => { s.cards.push({ id: M.uid('c'), t: 'end', name: n }); }); }),
        B('名前を変える', null, async () => { const n = await ask('話の名前', s.name); if (n) change(() => { s.name = n; }); }),
        B('話の設定', 'ルート・行き先・消す', () => sceneMenu(s)))));
  }

  // ---------------- キャラ ----------------
  function renderCharas(v) {
    const pg = h('div', { class: 'page scroll' }, h('h2', null, 'キャラ'), h('p', { class: 'hint' }, 'しゃべる人と立ち絵を登録する。立ち絵は表情ごとに1枚 (背景が透明な PNG がおすすめ)。'));
    const grid = h('div', { class: 'charas' });
    P.chars.forEach((C, ci) => {
      const nm = h('input', { type: 'text', value: C.name });
      nm.addEventListener('change', () => change(() => { C.name = nm.value.trim() || C.name; }));
      const g = h('div', { class: 'grid' });
      C.exprs.forEach((e, k) => g.append(h('div', { class: 'tile', onclick: async () => {
        const n = h('input', { type: 'text', value: e.name });
        sheet('表情: ' + e.name, h('div', null, h('div', { style: { maxWidth: '240px', margin: 'auto' } }, imgEl(e.asset)), h('label', { class: 'f' }, '表情の名前'), n), [
          { label: '消す', cls: 'danger', fn: () => change(() => { C.exprs.splice(k, 1); }) },
          { label: '差しかえる', fn: async () => { const fs = await pickFiles('image/*', false); if (!fs.length) return; const ids = await addFiles(fs, 'chara', { chara: C.id }); if (ids[0]) change(() => { e.asset = ids[0]; }); } },
          { label: 'OK', cls: 'pri', fn: () => change(() => { e.name = n.value.trim() || e.name; }) }]);
      } }, imgEl(e.asset), h('div', { class: 'c' }, e.name))));
      g.append(h('div', { class: 'tile add', onclick: async () => { const fs = await pickFiles('image/*', true); if (!fs.length) return; const ids = await addFiles(fs, 'chara', { chara: C.id }); change(() => { ids.forEach(id => C.exprs.push({ id: M.uid('e'), name: P.assets[id].name, asset: id })); }); } }, '＋ 表情を足す'));
      grid.append(h('div', { class: 'sec' },
        h('h3', null, h('span', { class: 'dot', style: { background: C.color } }), C.name),
        h('label', { class: 'f' }, '名前'), nm,
        h('label', { class: 'f' }, '名前の色'), h('div', { class: 'swatches' }, COLORS.map(col => h('button', { 'aria-label': col, class: C.color === col ? 'on' : '', style: { background: col }, onclick: () => change(() => { C.color = col; }) }))),
        h('label', { class: 'f' }, 'いつもの位置'), h('div', { class: 'opts' }, ['left', 'center', 'right'].map(k => h('button', { class: C.pos === k ? 'on' : '', onclick: () => change(() => { C.pos = k; }) }, M.POS_NAME[k]))),
        h('label', { class: 'f' }, '表情 (' + C.exprs.length + ')'), g,
        h('div', { class: 'row', style: { marginTop: '12px' } }, h('span', { class: 'grow' }), h('button', { class: 'danger', onclick: async () => { let lines = 0, others = 0; P.scenes.forEach(s => s.cards.forEach(c => { if (c.chara === C.id) { if (c.t === 'say') lines++; else others++; } })); if (!(await confirmSheet('消す?', lines + others ? C.name + ' のセリフが ' + lines + ' 個、登場・退場のカードが ' + others + ' 枚ある。消すと、セリフは地の文になって、登場カードはエラーになるよ (↶ で元にもどせる)。' : C.name + ' を消す', '消す'))) return; change(() => { P.chars.splice(ci, 1); }); } }, 'このキャラを消す'))));
    });
    grid.append(h('button', { style: { minHeight: '140px', borderStyle: 'dashed', color: 'var(--dim)' }, onclick: () => newChara() }, '＋ キャラを登録'));
    pg.append(grid);
    v.append(pg);
  }

  // ---------------- 素材 ----------------
  /* ---------- まとめて取りこむ ---------- */
  const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp', 'gif'], SND_EXT = ['mp3', 'wav', 'm4a', 'ogg', 'aac'];
  const extOf = (n) => (n.split('.').pop() || '').toLowerCase();
  function classify(path) {
    const segs = path.split('/').filter(Boolean); const low = segs.map(x => x.toLowerCase());
    // ascii keys must match a whole word (so 'bgm' is not 'bg', 'sense' is not 'se'); japanese keys may be part of the name
    const words = low.map(x => x.split(/[^a-z0-9]+/).filter(Boolean));
    const has = (...ks) => low.slice(0, -1).findIndex((x, i) => ks.some(k => /^[a-z0-9]+$/.test(k) ? words[i].includes(k) || words[i].some(w => w === k + 's') : x.includes(k)));
    let k;
    if ((k = has('立ち絵', 'chara', 'キャラ', 'character', 'stand')) >= 0) return { kind: 'chara', chara: segs[k + 1] && k + 1 < segs.length - 1 ? segs[k + 1] : null };
    if (has('bgm', '音楽', '曲', 'music') >= 0) return { kind: 'bgm' };
    if (has('背景', 'bg', 'background') >= 0) return { kind: 'bg' };
    if (has('イベント', 'cg', 'event', 'スチル', 'evcg') >= 0) return { kind: 'cg' };
    if (has('効果音', 'se', 'sound') >= 0) return { kind: 'se' };
    if (has('ボイス', 'voice', '声') >= 0) return { kind: 'voice' };
    if (has('タイトル', 'system', 'ui', 'メニュー') >= 0) return { kind: 'system' };
    return { kind: null };
  }
  async function bulkImport(entries) {
    // entries: [{ path, file }]
    entries = entries.filter(e => !/(^|\/)(\.|__MACOSX)/.test(e.path) && (IMG_EXT.includes(extOf(e.path)) || SND_EXT.includes(extOf(e.path))));
    if (!entries.length) { toast('画像や音のファイルが見つからなかった', 3000); return; }
    entries.forEach(e => { e.c = classify(e.path); e.img = IMG_EXT.includes(extOf(e.path)); if (e.c.kind && IMG_KINDS.includes(e.c.kind) !== e.img) e.c.kind = null; });
    const unkImg = entries.filter(e => !e.c.kind && e.img).length, unkSnd = entries.filter(e => !e.c.kind && !e.img).length;
    const count = {}; entries.forEach(e => { if (e.c.kind) count[e.c.kind] = (count[e.c.kind] || 0) + 1; });
    let imgKind = 'cg', sndKind = 'bgm';
    const ok = await new Promise(res => {
      let done = false; const fin = (v) => { if (!done) { done = true; res(v); } };
      const body = h('div');
      body.append(h('p', null, entries.length + ' 個のファイルを取りこむよ。'));
      const known = Object.entries(count).map(([k, n]) => KIND_NAME[k] + ' ' + n);
      if (known.length) body.append(h('p', { class: 'hint' }, 'フォルダの名前からわかったもの: ' + known.join(' ・ ')));
      const clash = entries.filter(e => e.c.kind === 'chara').map(e => { const base = e.path.split('/').pop().replace(/\.[^.]+$/, ''); let cn = e.c.chara, en = base; if (!cn) { const m = /^(.+?)[_＿-](.+)$/.exec(base); if (m) { cn = m[1]; en = m[2]; } else { cn = base; en = '普通'; } } const C = P.chars.find(x => x.name === cn); return C && C.exprs.some(x => x.name === en) ? cn + '/' + en : null; }).filter(Boolean);
      if (clash.length) body.append(h('p', { style: { color: '#B7791F' } }, '⚠ もうある表情 ' + clash.length + ' こ (' + clash.slice(0, 4).join('・') + (clash.length > 4 ? ' …' : '') + ') は、新しい絵に差しかわるよ。前の絵は 素材に残る。'));
      const pick = (label, cur, opts, setv) => { const o = h('div', { class: 'opts' }); const draw = () => { o.innerHTML = ''; opts.forEach(k => o.append(h('button', { class: cur() === k ? 'on' : '', onclick: () => { setv(k); draw(); } }, KIND_NAME[k]))); }; draw(); body.append(h('label', { class: 'f' }, label), o); };
      if (unkImg) pick('どこにも入っていない画像 ' + unkImg + ' 枚は?', () => imgKind, ['bg', 'cg', 'chara', 'system'], (k) => { imgKind = k; });
      if (unkSnd) pick('どこにも入っていない音 ' + unkSnd + ' 個は?', () => sndKind, ['bgm', 'se', 'voice'], (k) => { sndKind = k; });
      body.append(h('p', { class: 'hint' }, 'フォルダの名前で自動で分けるよ: 背景 / CG / 立ち絵/キャラの名前/表情.png / BGM / 効果音 / ボイス / タイトル。立ち絵の名前が「ナズナ_笑顔.png」みたいになっていたら、「ナズナ」の「笑顔」として入る。'));
      sheet('まとめて取りこむ', body, [{ label: 'やめる', fn: () => fin(false) }, { label: '取りこむ', cls: 'pri', fn: () => fin(true) }], () => fin(false));
    });
    if (!ok) return;
    undoS.push(JSON.stringify(P)); redoS = [];
    let n = 0;
    for (const e of entries) {
      const kind = e.c.kind || (e.img ? imgKind : sndKind);
      n++; if (n % 3 === 1) toast('取りこみ中 ' + n + ' / ' + entries.length, 900);
      let extra = null, C = null, exprName = null;
      if (kind === 'chara') {
        const base = e.file.name.replace(/\.[^.]+$/, '');
        let cname = e.c.chara, ename = base;
        if (!cname) { const m = /^(.+?)[_＿-](.+)$/.exec(base); if (m) { cname = m[1]; ename = m[2]; } else { cname = base; ename = '普通'; } }
        C = P.chars.find(x => x.name === cname);
        if (!C) { C = { id: M.uid('k'), name: cname, color: COLORS[P.chars.length % COLORS.length], pos: 'center', exprs: [] }; P.chars.push(C); }
        extra = { chara: C.id }; exprName = ename;
      }
      const ids = await addFiles([e.file], kind, extra);
      if (C && ids[0]) { P.assets[ids[0]].name = exprName; const ex = C.exprs.find(x => x.name === exprName); if (ex) ex.asset = ids[0]; else C.exprs.push({ id: M.uid('e'), name: exprName, asset: ids[0] }); }
    }
    dirty();
    toast(entries.length + ' 個 取りこんだよ', 2500);
  }
  async function pickBulk() {
    const fs = await pickFiles('image/*,audio/*,.zip,.mp3,.wav,.m4a,.ogg,application/zip', true);
    if (!fs.length) return;
    const entries = [];
    for (const f of fs) {
      if (extOf(f.name) === 'zip') {
        try {
          const ents = await NVZip.read(await f.arrayBuffer());
          for (const z of ents) { if (z.name.endsWith('/')) continue; const nm = z.name.split('/').pop(); entries.push({ path: z.name, file: new File([z.data], nm, { type: IMG_EXT.includes(extOf(nm)) ? 'image/' + (extOf(nm) === 'jpg' ? 'jpeg' : extOf(nm)) : 'audio/' + extOf(nm) }) }); }
        } catch (er) { toast(f.name + ' が開けなかった: ' + er.message, 4000); }
      } else entries.push({ path: f.name, file: f });
    }
    bulkImport(entries);
  }
  function pickFolder() {
    const i = h('input', { type: 'file', multiple: true, webkitdirectory: true, style: { display: 'none' } });
    i.addEventListener('change', () => { const fs = Array.from(i.files || []); i.remove(); bulkImport(fs.map(f => ({ path: f.webkitRelativePath || f.name, file: f }))); });
    document.body.append(i); i.click();
  }
  function renderAssets(v) {
    const isIOS = /iPad|iPhone/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
    const pg = h('div', { class: 'page scroll' }, h('h2', null, '素材'), h('p', { class: 'hint' }, '画像は PNG か JPEG、音は mp3 か wav がいちばん確実 (m4a・ogg は書き出しのときに変換する)。大きすぎる画像は、入れるときにゲームの画面に合わせて小さくするよ。'),
      h('div', { class: 'sec' }, h('h3', null, 'まとめて取りこむ'),
        h('p', { class: 'hint' }, isIOS ? '「ファイル」アプリでフォルダを長押し →「圧縮」で zip にして、それを選ぶと フォルダごと入る。たくさんの画像や音を そのまま選んでもいいよ。' : 'フォルダをそのまま選べる。zip や、たくさんのファイルでもいいよ。'),
        h('p', { class: 'hint' }, 'フォルダの名前で自動で分ける: 背景 ・ CG ・ 立ち絵 (中にキャラごとのフォルダ) ・ BGM ・ 効果音 ・ ボイス ・ タイトル'),
        h('div', { class: 'row' }, h('button', { class: 'pri', onclick: pickBulk }, isIOS ? 'zip やファイルを選ぶ' : 'zip やファイルを選ぶ'), isIOS ? null : h('button', { onclick: pickFolder }, 'フォルダを選ぶ'))));
    for (const kind of ['bg', 'cg', 'bgm', 'se', 'voice', 'system']) {
      const items = assetsOf(kind);
      const sec = h('div', { class: 'sec' }, h('h3', null, KIND_NAME[kind], h('span', { class: 'hint' }, items.length + ' 個'), h('span', { class: 'grow' }),
        h('button', { onclick: async () => { const fs = await pickFiles(IMG_KINDS.includes(kind) ? 'image/*' : 'audio/*,.mp3,.wav,.m4a,.ogg', true); if (!fs.length) return; await addFiles(fs, kind); dirty(); } }, '＋ 足す')));
      if (IMG_KINDS.includes(kind)) {
        const g = h('div', { class: 'grid' });
        items.forEach(a => g.append(h('div', { class: 'tile', onclick: () => assetMenu(a) }, imgEl(a.id), h('div', { class: 'c' }, a.name))));
        sec.append(g);
      } else items.forEach(a => sec.append(h('div', { class: 'snd' }, h('button', { 'aria-label': '聞く', onclick: () => playAudio(a.id) }, '▶'), h('button', { 'aria-label': '止める', onclick: stopAudio }, '■'), h('span', { class: 'n' }, a.name), h('button', { onclick: () => assetMenu(a) }, '…'))));
      if (kind === 'system') sec.append(h('p', { class: 'hint' }, 'タイトル画面の背景やロゴなど。「見た目」タブで使う。'));
      pg.append(sec);
    }
    v.append(pg);
  }
  function assetMenu(a) {
    const n = h('input', { type: 'text', value: a.name });
    const u = usage(a.id);
    const body = h('div', null, IMG_KINDS.includes(a.kind) ? h('div', { style: { maxWidth: '420px', margin: 'auto' } }, imgEl(a.id)) : h('button', { onclick: () => playAudio(a.id) }, '▶ 聞く'),
      h('label', { class: 'f' }, '名前'), n,
      a.w ? h('p', { class: 'hint' }, a.w + ' × ' + a.h + ' ・ ' + (u ? u + ' か所で使っている' : 'まだ使っていない')) : h('p', { class: 'hint' }, u ? u + ' か所で使っている' : 'まだ使っていない'));
    sheet(KIND_NAME[a.kind] || '素材', body, [
      { label: '消す', cls: 'danger', fn: async () => { if (u && !(await confirmSheet('消す?', u + ' か所で使っているよ。消すとそこがエラーになる。', '消す'))) return; change(() => { delete P.assets[a.id]; }); ST.delBlob(a.id); } },
      { label: 'OK', cls: 'pri', fn: () => change(() => { a.name = n.value.trim() || a.name; }) }]);
  }

  // ---------------- 見た目 ----------------
  function renderLook(v) {
    const L = P.look;
    const pg = h('div', { class: 'page scroll' }, h('h2', null, '見た目'));
    const tg = h('div', { class: 'tpls' });
    NVSkins.TEMPLATES.forEach(T => {
      const cv = h('canvas', { width: 480, height: 270 });
      tg.append(h('div', { class: 'tpl' + (L.template === T.id ? ' on' : ''), onclick: () => change(() => { L.template = T.id; }) }, cv, h('div', { class: 'n' }, T.name), h('div', { class: 'd' }, T.desc)));
      drawTplSample(cv, T);
    });
    pg.append(h('div', { class: 'sec' }, h('h3', null, 'テンプレート'), h('p', { class: 'hint' }, 'メッセージの窓・名前の札・メニュー・タイトル画面の見た目が まとめて変わる。'), tg));
    const pickRow = (label, key, kind) => h('div', null, h('label', { class: 'f' }, label), h('div', { class: 'row' },
      h('button', { class: 'grow', onclick: () => (kind === 'bgm' ? pickSound('bgm', (id) => change(() => { L[key] = id; }), false, L[key]) : pickImage(['system', 'bg', 'cg'], (id) => change(() => { L[key] = id; }), L[key])) }, L[key] ? aName(L[key]) + ' (変える)' : 'えらぶ'),
      L[key] ? h('button', { class: 'danger', onclick: () => change(() => { L[key] = null; }) }, 'はずす') : null));
    pg.append(h('div', { class: 'sec' }, h('h3', null, 'タイトル画面'),
      pickRow('背景の絵', 'titleBg', 'system'), pickRow('ロゴの絵 (なければ題名を字で出す)', 'titleLogo', 'system'), pickRow('BGM', 'titleBgm', 'bgm'),
      h('label', { class: 'f' }, h('span', { class: 'row' }, h('input', { type: 'checkbox', checked: L.titleHideName, onchange: (e) => change(() => { L.titleHideName = e.target.checked; }) }), '題名の字を出さない (背景に題名が描いてあるとき)')),
      pickRow('セーブ・設定などの画面の背景 (なしでもいい)', 'menuBg', 'system')));
    pg.append(h('div', { class: 'sec' }, h('h3', null, 'ゲームのアイコン'), h('p', { class: 'hint' }, 'PC版の exe と、PSP のメニューに出る絵。正方形の絵がおすすめ (まん中を切りぬいて使う)。えらばなければ、PC は ふつうのアイコン、PSP はタイトルの絵になる。'),
      pickRow('アイコンの絵', 'gameIcon', 'system')));
    const fo = h('div', { class: 'opts' }, [['template', 'テンプレートのまま'], ['sans', 'ゴシック'], ['serif', '明朝']].map(([k, n]) => h('button', { class: (L.font || 'template') === k ? 'on' : '', onclick: () => change(() => { L.font = k; }) }, n)));
    const al = h('input', { type: 'range', min: 30, max: 100, value: L.winAlpha || 100, style: { width: '100%' } });
    al.addEventListener('change', () => change(() => { L.winAlpha = Number(al.value); }));
    pg.append(h('div', { class: 'sec' }, h('h3', null, '文字とウィンドウ'), h('label', { class: 'f' }, '字の形'), fo,
      h('label', { class: 'f' }, 'ウィンドウのこさ (遊ぶ人も設定で変えられる)'), al,
      h('label', { class: 'f' }, '自分で描いたウィンドウの絵を使う (透明な PNG。四すみは のびない)'),
      h('div', { class: 'row' }, h('button', { class: 'grow', onclick: () => pickImage(['system'], (id) => change(() => { L.customWin = { asset: id, b: (L.customWin && L.customWin.b) || 30 }; }), L.customWin && L.customWin.asset) }, L.customWin ? aName(L.customWin.asset) + ' (変える)' : '絵をえらぶ'),
        L.customWin ? h('button', { class: 'danger', onclick: () => change(() => { L.customWin = null; }) }, 'やめる') : null),
      L.customWin ? h('div', null, h('label', { class: 'f' }, '四すみの大きさ (のばさない はし の幅 px)'), h('input', { type: 'number', value: L.customWin.b, onchange: (e) => change(() => { L.customWin.b = parseInt(e.target.value, 10) || 0; }) })) : null));
    v.append(pg);
  }
  function drawTplSample(cv, T) {
    const x = cv.getContext('2d'), W = cv.width, H = cv.height;
    const g = x.createLinearGradient(0, 0, 0, H);
    const bgc = { otona: ['#1E1726', '#2B1F2E'], pop: ['#FFE9F0', '#FFF6E8'], modern: ['#F2F5F7', '#D9E1E7'], wa: ['#E9DCC0', '#D9C9A0'] }[T.id];
    g.addColorStop(0, bgc[0]); g.addColorStop(1, bgc[1]); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(30, 26, 140, 110);
    x.fillStyle = T.id === 'otona' ? '#4A2E3E' : T.id === 'pop' ? '#9DD0F2' : T.id === 'modern' ? '#6C8FB0' : '#8E2A2A'; x.beginPath(); x.arc(240, 250, 70, Math.PI, 0); x.fill();
    x.fillStyle = '#F2DED0'; x.beginPath(); x.arc(240, 120, 38, 0, Math.PI * 2); x.fill();
    const fs = 11;
    const sk = skinsFor(T.id, fs);
    const L = (k, d) => (sk.set[k] !== undefined ? sk.set[k] / 100 : d);
    const lh = fs * 1.55, pad = fs * L('lay_win_pad', .8), mx = fs * L('lay_win_mx', .6), mb = fs * L('lay_win_mb', .6);
    const wh = pad * 2 + lh * 3 + fs * 1.25, wy = H - wh - mb;
    nine(x, sk.files[sk.set.skin_win], sk.set.skin_win_b, mx, wy, W - mx * 2, wh);
    const fam = T.font === 'serif' ? '"NVSerif",serif' : '"NVSans",sans-serif';
    x.font = fs + 'px ' + fam; x.textBaseline = 'top';
    const nw = x.measureText('ユキ').width + fs * L('lay_name_padx', 1.4), nh = fs * L('lay_name_h', 1.63), nx = mx + fs * L('lay_name_x', .6), ny = wy + fs * L('lay_name_y', -1.33);
    nine(x, sk.files[sk.set.skin_name], sk.set.skin_name_b, nx, ny, nw, nh);
    x.fillStyle = T.col.name; x.fillText('ユキ', nx + (nw - x.measureText('ユキ').width) / 2, ny + (nh - fs) / 2);
    x.fillStyle = T.col.text; x.fillText('「……来てくれたんだね」', mx + fs * L('lay_text_x', 1.4), wy + pad + (lh - fs) / 2);
    // メニューの見本
    const bh = 22, bw = 92;
    ['はじめから', 'つづきから'].forEach((t, i) => {
      const by = 26 + i * 28;
      if (!sk.set.title_text_only) nine(x, sk.files[i ? sk.set.skin_btn : sk.set.skin_btn_on], sk.set.skin_btn_b, W - bw - 20, by, bw, bh);
      x.fillStyle = i ? T.col.ui : T.col.uiOn; x.fillText(t, W - bw - 20 + (bw - x.measureText(t).width) / 2, by + (bh - fs) / 2);
    });
  }

  // ---------------- 設定 ----------------
  function renderSettings(v) {
    const S = P.settings;
    const pg = h('div', { class: 'page scroll' }, h('h2', null, '設定'));
    const tt = h('input', { type: 'text', value: P.title });
    tt.addEventListener('change', () => change(() => { P.title = tt.value.trim() || P.title; }));
    pg.append(h('div', { class: 'sec' }, h('h3', null, 'ゲーム'), h('label', { class: 'f' }, 'ゲームの題名'), tt,
      h('label', { class: 'f' }, '画面の大きさ'), h('div', { class: 'opts' }, [[1280, 720], [1920, 1080]].map(([w, hh]) => h('button', { class: P.width === w ? 'on' : '', onclick: () => change(() => { P.width = w; P.height = hh; }) }, w + '×' + hh))),
      h('label', { class: 'f' }, h('span', { class: 'row' }, h('input', { type: 'checkbox', checked: S.quote !== false, onchange: (e) => change(() => { S.quote = e.target.checked; }) }), 'キャラのセリフに「」を自動でつける'))));
    const vl = h('div');
    P.vars.forEach((vv, k) => {
      const n = h('input', { type: 'text', value: vv.name, style: { flex: 1 } });
      n.addEventListener('change', () => change(() => { vv.name = n.value.trim() || vv.name; }));
      vl.append(h('div', { class: 'row', style: { marginBottom: '8px' } }, n,
        h('label', { class: 'row hint' }, h('input', { type: 'checkbox', checked: vv.global, onchange: (e) => change(() => { vv.global = e.target.checked; }) }), '全部のセーブで共通'),
        h('button', { class: 'danger', onclick: () => change(() => { P.vars.splice(k, 1); }) }, '消す')));
    });
    pg.append(h('div', { class: 'sec' }, h('h3', null, 'フラグ'), h('p', { class: 'hint' }, '好感度や「〇〇を見た」など、ゲームの中で覚えておく数。はじめは 0。'), vl,
      h('button', { style: { borderStyle: 'dashed' }, onclick: async () => { const n = await ask('新しいフラグの名前', '好感度'); if (n) change(() => { P.vars.push({ id: M.uid('v'), name: n, global: false }); }); } }, '＋ フラグを足す')));
    const fsz = h('div', { class: 'opts' }, [24, 30, 36].map(n => h('button', { class: (S.fontSize || 30) === n ? 'on' : '', onclick: () => change(() => { S.fontSize = n; }) }, n === 24 ? '小さめ' : n === 30 ? 'ふつう' : '大きめ')));
    const psz = h('div', { class: 'opts' }, [14, 16, 18].map(n => h('button', { class: (S.pspFont || 16) === n ? 'on' : '', onclick: () => change(() => { S.pspFont = n; }) }, n + 'px')));
    pg.append(h('div', { class: 'sec' }, h('h3', null, '文字の大きさ'), h('label', { class: 'f' }, 'PC・iPad'), fsz, h('label', { class: 'f' }, 'PSP'), psz));
    pg.append(h('div', { class: 'sec' }, h('h3', null, 'おまけ画面'),
      h('p', { class: 'hint' }, 'タイトルの「おまけ」に出るもの。CG と回想は、ふだんどおり。'),
      h('label', { class: 'f' }, h('span', { class: 'row' }, h('input', { type: 'checkbox', checked: S.endList !== false, onchange: (e) => change(() => { S.endList = e.target.checked; }) }), 'エンディング一覧 (見たエンディングが並ぶ)')),
      h('label', { class: 'f' }, h('span', { class: 'row' }, h('input', { type: 'checkbox', checked: S.musicRoom !== false, onchange: (e) => change(() => { S.musicRoom = e.target.checked; }) }), '音楽鑑賞 (ゲームで流れた BGM を聞ける)'))));
    pg.append(h('div', { class: 'sec' }, h('h3', null, '書き出し'),
      h('label', { class: 'f' }, h('span', { class: 'row' }, h('input', { type: 'checkbox', checked: S.pack, onchange: (e) => change(() => { S.pack = e.target.checked; }) }), '画像を1つのファイル (data.pak) にまとめて、中身を見えにくくする')),
      h('p', { class: 'hint' }, 'CG集として売るときにおすすめ。音のファイルはそのまま。')));
    pg.append(h('div', { class: 'sec' }, h('h3', null, 'チェック'), h('p', { class: 'hint' }, '書き出す前に、エラー・たどりつけない話・長すぎるセリフ・使っていない素材 などを まとめて見る。'), h('button', { onclick: openLint }, 'チェックする')));
    pg.append(h('div', { class: 'sec' }, h('h3', null, 'このプロジェクトのデータ'),
      h('p', { class: 'hint' }, '最後に控え (プロジェクトファイル) を保存したのは: ' + backupAgo(P.lastBackup)),
      h('p', { class: 'hint' }, 'データはこのブラウザの中にある。ほかの端末へ移すときや、控えをとるときは プロジェクトファイルに保存してね。'),
      h('div', { class: 'row' }, h('button', { onclick: () => doSaveProject() }, 'プロジェクトファイルに保存'))));
    v.append(pg);
  }

  // ================= 遊ぶ =================
  let player = null, wasmBytes = null;
  async function ensureFonts() {
    if (ensureFonts.done) return;
    ensureFonts.done = true;
    try { await NVFont.loadFontFile(await (await fetch('fonts/NotoSansJP-sub.otf')).arrayBuffer(), 'NVSans'); } catch (e) { }
    try { await NVFont.loadFontFile(await (await fetch('fonts/NotoSerifJP-sub.otf')).arrayBuffer(), 'NVSerif'); } catch (e) { }
  }
  /* 途中から遊ぶときの フラグの数 */
  function askTestVars() {
    return new Promise(res => {
      let done = false; const fin = (v) => { if (!done) { done = true; res(v); } };
      const tv = P.testVars = P.testVars || {};
      const rows = P.vars.map(v => {
        const n = h('input', { type: 'number', inputmode: 'numeric', value: tv[v.id] || 0, style: { width: '110px' } });
        const step = (d) => { n.value = (parseInt(n.value, 10) || 0) + d; };
        return { v, n, el: h('div', { class: 'row', style: { marginBottom: '8px' } }, h('span', { class: 'grow' }, v.name), h('button', { 'aria-label': '1 へらす', onclick: () => step(-1) }, '－'), n, h('button', { 'aria-label': '1 ふやす', onclick: () => step(1) }, '＋')) };
      });
      sheet('ここから遊ぶときの フラグ', h('div', null, h('p', { class: 'hint' }, '途中から遊ぶときは、それまでの選択肢を通らないので、フラグの数をここで決めてね (ふつうに最初から遊ぶときは関係ない)。'), rows.map(r => r.el)),
        [{ label: 'やめる', fn: () => fin(null) }, { label: 'ぜんぶ 0', fn: () => { rows.forEach(r => { r.n.value = 0; }); return false; } },
         { label: 'この数で遊ぶ', cls: 'pri', fn: () => { const o = {}; rows.forEach(r => { o[r.v.id] = parseInt(r.n.value, 10) || 0; tv[r.v.id] = o[r.v.id]; }); save(); fin(o); } }], () => fin(null));
    });
  }
  async function openPlay(start, pspLook, again) {
    await save();
    check();
    if (built && built.errors.length && !again) {
      const e = built.errors[0];
      if (!(await confirmSheet('直すところがある', built.errors.length + ' か所にエラーがある (たとえば「' + e.msg + '」)。このまま遊ぶ? (エラーのところは とばされる)', 'このまま遊ぶ'))) {
        if (e.scene) { sceneId = e.scene; cardId = e.card; tab = 'scen'; inspOpen = true; render(); }
        return;
      }
    }
    if (!again) playFull = !start;
    if (start && P.vars.length && !start.vars) {
      const vals = await askTestVars();
      if (!vals) return;
      start = Object.assign({}, start, { vars: vals });
    }
    await ensureFonts();
    const psp = !!pspLook;
    const W = psp ? 480 : P.width, H = psp ? 272 : P.height;
    const box = h('div', { id: 'play' });
    const cv = h('canvas');
    const mode = h('select', { 'aria-label': '見え方', onchange: () => { closePlay(); openPlay(start, mode.value === 'psp', true); } }, h('option', { value: 'pc' }, 'PC・iPad の見え方'), h('option', { value: 'psp', selected: psp ? true : null }, 'PSP の見え方'));
    box.append(cv, h('div', { class: 'pbar' }, h('button', { onclick: closePlay }, '✕ もどる'), mode), h('div', { class: 'ptip' }, 'タップで進む ・ 窓の下の字のボタンでログやセーブ ・ 長押しでメニュー'));
    document.body.append(box);
    const fit = () => { const s = Math.min(window.innerWidth / W, window.innerHeight / H); cv.style.width = Math.floor(W * s) + 'px'; cv.style.height = Math.floor(H * s) + 'px'; };
    fit(); window.addEventListener('resize', fit); box._fit = fit;
    try {
      const urls = {};
      const pathOf = (id) => 'a/' + id + '.' + (P.assets[id] ? P.assets[id].ext : 'bin');
      const { r, font, skins } = await NVExport.gameFiles(P, { W, H, psp, pathOf, marks: true, start: start ? { scene: start.scene, card: start.card, vars: start.vars } : null });
      for (const p in skins.files) urls[p] = skins.files[p].toDataURL('image/png');
      if (!wasmBytes) wasmBytes = await (await fetch('engine.wasm')).arrayBuffer();
      const url = async (p) => {
        if (urls[p]) return urls[p];
        const m = p.match(/^a\/([^.]+)\./);
        if (!m) return null;
        const id = m[1], a = P.assets[id];
        if (psp && a && IMG_KINDS.includes(a.kind)) {
          const b = await NVExport.pspImage(await ST.getBlob(id), a.kind, P.width, P.height, a.kind === 'bg' || a.kind === 'cg' || id === P.look.titleBg || id === P.look.menuBg);
          return (urls[p] = URL.createObjectURL(b));
        }
        return ST.url(id);
      };
      const blobOf = async (p) => {
        const m = p.match(/^a\/([^.]+)\./);
        if (!m) return null;
        const id = m[1], a = P.assets[id];
        if (!a || !IMG_KINDS.includes(a.kind)) return null;
        const b = await ST.getBlob(id);
        if (psp && b) return NVExport.pspImage(b, a.kind, P.width, P.height, a.kind === 'bg' || a.kind === 'cg' || id === P.look.titleBg || id === P.look.menuBg);
        return b;
      };
      let warned = 0;
      player = await NVPlayer.create({ blob: blobOf, onLog: (m) => {
        if (m.startsWith('@mark ')) { markSeen(m.slice(6)); return; }
        console.warn(m); if (/読めない|エラー|error/i.test(m) && warned++ < 3) toast(m, 5000);
      }, canvas: cv, wasm: wasmBytes, width: W, height: H, files: { 'game.nvs': r.nvs, 'font.nvf': font.nvf }, fontPages: font.pages, url, saveKey: P.id + (psp ? ':psp' : ''), kind: psp ? 2 : 1, onQuit: closePlay });
      if (start) player.start(r.startPc);
      cv.focus();
    } catch (e) { console.error(e); toast('遊べなかった: ' + e.message, 5000); closePlay(); }
  }
  /* テストプレイで通った話・見たエンディング */
  let playFull = false;
  function markSeen(k) {
    if (!P) return;
    const [t, id] = [k.slice(0, 1), k.slice(2)];
    if (t !== 'e' && !playFull) return;   // 通った話は 最初から遊んだときだけ。エンディングは おまけと同じく いつでも
    const seen = P.seen = P.seen || { s: {}, e: {} };
    const box = t === 'e' ? seen.e : seen.s;
    if (box[id]) return;
    box[id] = Date.now();
    if (t === 'e') { const sc = P.scenes.find(x => x.id === id); const en = sc && M.endingOf(P, sc); toast('エンディングを見た: ' + ((en && en.name) || (sc && sc.name) || ''), 2500); }
    clearTimeout(saveT); saveT = setTimeout(save, 800);
  }
  function closePlay() {
    if (player) { player.destroy(); player = null; }
    const b = $('#play'); if (b) { window.removeEventListener('resize', b._fit); b.remove(); if (tab === 'map' || tab === 'scen') render(); }
  }

  // ================= 書き出す =================
  /* ---------- チェック (書き出す前の見なおし) ---------- */
  /* 文章が 何行ぶんの高さになるか (ふつうの行 = 1)。cpl = 1行に入る全角の字の数 */
  function textHeight(t, cpl) {
    let x = 0, y = 0, lm = 1;
    const sizes = { '大': 1.5, '特大': 2, '小': 0.7 };
    const nl = () => { x = 0; y += lm; lm = 1; };
    const put = (ch, rel) => {
      if (ch === '\n') { nl(); return; }
      const a = (/[\x20-\x7e\uff61-\uff9f]/.test(ch) ? 0.5 : 1) * rel;
      if (x + a > cpl && x > 0 && !/[、。，．）」』！？…ー]/.test(ch)) nl();
      if (rel > lm) { y += (rel - lm) * 0.8; lm = rel; }
      x += a;
    };
    const walk = (arr, rel) => arr.forEach(n => { if (n.text != null) [...n.text].forEach(ch => put(ch, rel)); else walk(n.kids, sizes[n.tag] || rel); });
    walk(M.parseMarkup(String(t || '')), 1);
    return y + lm;
  }
  function markupBroken(t) {
    let d = 0; const re = /\{(大|小|特大|色|ルビ|ゆっくり|一気|待つ)(?::[^|}]*)?(\||\})|\}/g; let m;
    while ((m = re.exec(t))) { if (m[0] === '}') { if (d > 0) d--; } else if (m[2] === '|') d++; }
    return d > 0;
  }
  function lintList() {
    check();
    const L = [];
    const go = (sc, card) => () => { closeSheet(); sceneId = sc; cardId = card || null; inspOpen = !!card; tab = 'scen'; render(); };
    (built.errors || []).forEach(e => L.push({ lv: 'ng', msg: e.msg, where: (P.scenes.find(x => x.id === e.scene) || {}).name, fn: e.scene ? go(e.scene, e.card) : null }));
    (built.warnings || []).forEach(e => L.push({ lv: 'warn', msg: e.msg, where: (P.scenes.find(x => x.id === e.scene) || {}).name, fn: e.scene ? go(e.scene, e.card) : null }));
    const reach = M.reachable(P);
    P.scenes.forEach(x => { if (!reach.has(x.id)) L.push({ lv: 'warn', msg: 'どこからも来ない話 (遊んでも たどりつけない)。ルートの図で 前の話の → を この話までなぞると つながる', where: x.name, fn: go(x.id) }); if (!x.cards.length) L.push({ lv: 'warn', msg: '中身が空の話', where: x.name, fn: go(x.id) }); });
    P.chars.forEach(C => { if (!C.exprs.length && P.scenes.some(x => x.cards.some(c => c.t === 'show' && c.chara === C.id))) L.push({ lv: 'ng', msg: C.name + ' の立ち絵が入っていないのに「キャラを出す」で使っている', where: 'キャラ', fn: () => { closeSheet(); tab = 'chara'; render(); } }); });
    // エンジンと同じ並べ方で 行の高さを数える (大きい字は 行を下へ押す)。窓はだいたい 3 行ぶん。
    const pcCpl = Math.floor((P.width * 0.86) / (P.settings.fontSize || 30) * (P.height / 720));
    const pspCpl = Math.floor(420 / (P.settings.pspFont || 16));
    P.scenes.forEach(x => { let nvl = false; x.cards.forEach(c => {
      if (c.t === 'nvl') nvl = !!c.on;
      if (c.t !== 'say' || nvl) return;
      const body = (c.text || '');
      const pc = textHeight(body, pcCpl), psp = textHeight(body, pspCpl);
      const n = [...M.markupPlain(body)].length;
      if (pc > 3.05) L.push({ lv: 'warn', msg: 'セリフが長くて 窓に入りきらないかも (' + n + ' 字' + (pc - textHeight(M.markupPlain(body), pcCpl) > 0.3 ? '・大きい字のぶん 行が増える' : '') + ')', where: x.name, fn: go(x.id, c.id) });
      else if (psp > 3.05) L.push({ lv: 'warn', msg: 'PSP だと窓に入りきらない (' + n + ' 字' + (psp - textHeight(M.markupPlain(body), pspCpl) > 0.3 ? '・大きい字のぶん 行が増える' : '') + ')。2つのセリフに分けると いいよ', where: x.name, fn: go(x.id, c.id) });
    }); });
    P.scenes.forEach(x => x.cards.forEach(c => { if (c.t === 'say' && markupBroken(c.text || '')) L.push({ lv: 'ng', msg: '文字の飾りが とちゅうで切れている (「}」が足りない)。カードを開いて 飾りを消すか 直してね', where: x.name, fn: go(x.id, c.id) }); }));
    const unused = Object.values(P.assets).filter(a => !usage(a.id) && a.kind !== 'chara');
    if (unused.length) L.push({ lv: 'info', msg: '使っていない素材が ' + unused.length + ' 個 (' + unused.slice(0, 4).map(a => a.name).join('・') + (unused.length > 4 ? ' …' : '') + ')。書き出すときは 入らないよ', where: '素材', fn: () => { closeSheet(); tab = 'asset'; render(); } });
    P.scenes.forEach(x => { const en = M.endingOf(P, x); if (en && !en.name && reach.has(x.id)) L.push({ lv: 'info', msg: 'エンディングに名前がない (おまけの一覧に話の名前で出る)', where: x.name, fn: go(x.id, (x.cards.find(c => c.t === 'end') || {}).id) }); });
    return L;
  }
  function openLint() {
    const L = lintList();
    const icon = { ng: '⛔', warn: '⚠', info: 'ⓘ' };
    const body = h('div');
    if (!L.length) body.append(h('p', null, '気になるところは 見つからなかったよ。'));
    ['ng', 'warn', 'info'].forEach(lv => {
      const xs = L.filter(x => x.lv === lv); if (!xs.length) return;
      body.append(h('h3', { style: { margin: '12px 0 4px' } }, { ng: '直したほうがいい', warn: '確かめてほしい', info: 'お知らせ' }[lv] + ' ' + xs.length));
      xs.slice(0, 80).forEach(x => body.append(h('button', { class: 'erow', onclick: x.fn || (() => {}) }, h('span', { class: 'flag' }, icon[lv]), h('span', { class: 'grow', style: { textAlign: 'left' } }, x.msg, x.where ? h('small', null, ' ・ ' + x.where) : null))));
    });
    sheet('チェック', body);
  }
  async function sizeEstimate() {
    const used = new Set();
    P.scenes.forEach(x => x.cards.forEach(c => { if (c.asset) used.add(c.asset); if (c.voice) used.add(c.voice); if (c.t === 'show') { const C = charaOf(c.chara); const e = C && (C.exprs.find(e => e.name === c.expr) || C.exprs[0]); if (e) used.add(e.asset); } if (c.t === 'say' && c.chara && c.expr) { const C = charaOf(c.chara); const e = C && C.exprs.find(e => e.name === c.expr); if (e) used.add(e.asset); } }));
    ['titleBg', 'titleLogo', 'titleBgm', 'menuBg'].forEach(k => { if (P.look[k]) used.add(P.look[k]); });
    let img = 0, snd = 0, nImg = 0;
    for (const id of used) { const b = await ST.getBlob(id); if (!b) continue; const a = P.assets[id]; if (a && IMG_KINDS.includes(a.kind)) { img += b.size; nImg++; } else snd += b.size; }
    // ゲーム本体と字 (zip にすると小さくなる) は だいたい 0.4MB。画像・音は zip でもほぼ縮まない
    const pc = 0.4 * 1048576 + img + snd;
    const psp = 0.5 * 1048576 + img * 0.25 + snd * 0.9;
    return { pc, psp, nImg, files: used.size };
  }
  function openExport() {
    const B = (icon, name, sub, fn) => h('button', { onclick: () => { closeSheet(); fn(); } }, h('span', { style: { fontSize: '24px' } }, icon), name, h('small', null, sub));
    const L = lintList();
    const ng = L.filter(x => x.lv === 'ng').length, warn = L.filter(x => x.lv === 'warn').length, info = L.filter(x => x.lv === 'info').length;
    const sz = h('p', { class: 'hint' }, '大きさを計算中…');
    sizeEstimate().then(e => { const mb = (v) => (v / 1048576).toFixed(v < 10485760 ? 1 : 0) + ' MB'; sz.textContent = 'だいたいの大きさ (zip): PC版 ' + mb(e.pc) + ' ・ PSP版 ' + mb(e.psp) + ' (素材 ' + e.files + ' 個)' + (e.psp > 400 * 1048576 ? '。PSP版がかなり大きいので、メモリースティックの空きに気をつけてね' : ''); });
    sheet('書き出す', h('div', null,
      ng || warn ? h('button', { class: 'erow', style: { background: ng ? '#FCE8E8' : '#FBF1DE', borderRadius: '12px', marginBottom: '10px', padding: '10px 12px' }, onclick: () => { closeSheet(); openLint(); } }, h('span', { class: 'flag' }, ng ? '⛔' : '⚠'), h('span', { class: 'grow', style: { textAlign: 'left' } }, (ng ? '直したほうがいいところが ' + ng + ' か所' : '') + (ng && warn ? '、' : '') + (warn ? '確かめてほしいところが ' + warn + ' か所' : '') + ' ある'), h('span', { class: 'hint' }, '見る')) : info ? h('button', { class: 'erow', style: { borderRadius: '12px', marginBottom: '10px', padding: '10px 12px' }, onclick: () => { closeSheet(); openLint(); } }, h('span', { class: 'flag', style: { color: 'var(--ok, #2E7D5B)' } }, '✓'), h('span', { class: 'grow', style: { textAlign: 'left' } }, '直すところは なかったよ (お知らせが ' + info + ' こ)'), h('span', { class: 'hint' }, '見る')) : h('p', { class: 'hint' }, '✓ チェックで気になるところは なかったよ'),
      h('div', { class: 'bigs' },
        B('💻', 'PC版 (Windows)', 'zip。そのまま配れる', () => doExport('pc')),
        B('🎮', 'PSP版', 'zip。PSP の GAME フォルダへ', () => doExport('psp')),
        B('💾', 'プロジェクトファイル', '控え・ほかの端末へ', () => doSaveProject())),
      sz,
      h('p', { class: 'hint', style: { marginTop: '14px' } }, 'できたファイルは ダウンロード (iPad は「ファイル」アプリの ダウンロード フォルダ) に入るよ。共有ボタンが出たら、そこから iCloud や AirDrop にも送れる。')));
  }
  let dlNs;
  async function claudeDownloads() {
    if (dlNs !== undefined) return dlNs;
    try { dlNs = window.claude && window.claude.use ? await Promise.race([window.claude.use('downloads'), new Promise(r => setTimeout(() => r(null), 4000))]) : null; } catch (e) { dlNs = null; }
    return dlNs;
  }
  if (window.claude) claudeDownloads();
  async function deliver(blob, name, onSaved) {
    const ok = () => { if (onSaved) onSaved(); };
    const dl = await claudeDownloads();
    if (dl) {
      sheet('できた', h('div', null, h('p', null, name + ' (' + (blob.size / 1048576).toFixed(1) + ' MB)'),
        h('div', { class: 'opts' }, h('button', { class: 'pri', onclick: async () => {
          try { await dl.save({ filename: name, data: blob }); toast('保存した'); ok(); }
          catch (e) { toast(e && e.code === 'declined' ? 'やめた' : '保存できなかった: ' + ((e && (e.message || e.code)) || e), 4000); }
        } }, '保存する'))));
      return;
    }
    const file = new File([blob], name, { type: blob.type || 'application/zip' });
    const a = h('a', { href: URL.createObjectURL(blob), download: name }, '⬇ ダウンロード');
    const canShare = navigator.canShare && navigator.canShare({ files: [file] });
    sheet('できた', h('div', null, h('p', null, name + ' (' + (blob.size / 1048576).toFixed(1) + ' MB)'),
      h('div', { class: 'opts' },
        h('button', { class: 'pri', onclick: () => { a.click(); ok(); } }, 'ダウンロード'),
        canShare ? h('button', { onclick: () => navigator.share({ files: [file] }).then(ok).catch(() => {}) }, '共有・ファイルに保存') : null)));
  }
  async function doExport(target) {
    await save(); await ensureFonts();
    const logBox = h('div', { class: 'log' }), bar = h('div', { class: 'bar2' }, h('i'));
    sheet(target === 'pc' ? 'PC版を作っています' : 'PSP版を作っています', h('div', null, bar, h('div', { style: { height: '10px' } }), logBox));
    const log = (s) => { logBox.textContent += s + '\n'; logBox.scrollTop = 1e9; };
    try {
      const res = await NVExport.exportGame(P, target, { log, progress: (p) => { bar.firstChild.style.width = Math.round(p * 100) + '%'; }, engineBase: ENGINE });
      closeSheet();
      deliver(res.blob, res.name);
      if (target === 'psp') toast('zip を開いて、中のフォルダを PSP の ms0:/PSP/GAME/ に入れてね', 5000);
    } catch (e) { log('✖ ' + e.message); console.error(e); }
  }
  async function doSaveProject() {
    await save();
    toast('まとめています…', 1500);
    try { const r = await NVExport.saveProject(P); deliver(r.blob, r.name, () => { P.lastBackup = Date.now(); save(); render(); }); } catch (e) { toast('保存できなかった: ' + e.message, 4000); }
  }

  // ================= 見本 =================
  async function openSample() {
    const list = await ST.listProjects();
    const ex = list.find(p => p.title === '見本のノベルゲーム');
    if (ex) {
      // 前の版で入れた絵が読めないときは、作りなおす
      let ok = false;
      try { const full = await ST.getProject(ex.id); const b = full && full.cover && await ST.getBlob(full.cover); ok = !!(b && (await createImageBitmap(b))); } catch (e) { ok = false; }
      if (ok) { openProject(ex.id); return; }
      try { await ST.deleteProject(await ST.getProject(ex.id)); } catch (e) { }
    }
    toast('見本を用意しています…', 1500);
    try {
      const p = M.newProject('見本のノベルゲーム', 'otona');
      P = p;
      const get = async (path, kind, extra, name) => { const b = await (await fetch('sample/' + path)).blob(); const f = new File([b], name || path.split('/').pop(), { type: b.type }); return (await addFiles([f], kind, extra))[0]; };
      const room = await get('bg/room.png', 'bg', null, '部屋.png'), night = await get('bg/night.jpg', 'bg', null, '夜道.jpg');
      const cga = await get('cg/CG01_a.png', 'cg'), cgb = await get('cg/CG01_b.png', 'cg');
      const title = await get('system/title.png', 'system', null, 'タイトル.png');
      const bgm = await get('bgm/daily.mp3', 'bgm', null, '日常.mp3');
      const yuki = { id: M.uid('k'), name: 'ユキ', color: '#3E6DA6', pos: 'center', exprs: [] }, haru = { id: M.uid('k'), name: 'ハル', color: '#2E7D5B', pos: 'right', exprs: [] };
      p.chars.push(yuki, haru);
      yuki.exprs.push({ id: M.uid('e'), name: '笑顔', asset: await get('chara/yuki_smile.png', 'chara', { chara: yuki.id }, '笑顔.png') });
      yuki.exprs.push({ id: M.uid('e'), name: '怒り', asset: await get('chara/yuki_angry.png', 'chara', { chara: yuki.id }, '怒り.png') });
      haru.exprs.push({ id: M.uid('e'), name: '普通', asset: await get('chara/haru.png', 'chara', { chara: haru.id }, '普通.png') });
      const like = { id: M.uid('v'), name: '好感度', global: false }; p.vars.push(like);
      const s1 = p.scenes[0]; s1.name = 'はじまり';
      const s2 = { id: M.uid('s'), name: 'ユキと話す', cards: [], next: 'auto', recall: { on: false } };
      const s3 = { id: M.uid('s'), name: 'ハルと話す', cards: [], next: 'auto', recall: { on: false } };
      const s4 = { id: M.uid('s'), name: '夜の道', cards: [], next: 'end', recall: { on: true, name: '夜の道', thumb: cga } };
      const C = (t, o) => Object.assign({ id: M.uid('c'), t }, o);
      s1.cards.push(C('bgm', { asset: bgm }), C('bg', { asset: room, trans: 'fade', ms: 1200 }), C('show', { chara: yuki.id, expr: '笑顔', pos: 'center' }),
        C('say', { chara: yuki.id, text: 'やっほー。ここは見本のゲームだよ' }), C('say', { chara: yuki.id, text: 'タップするごとに、文章が1つ進むの' }),
        C('say', { chara: null, text: '窓の外で、鳥が鳴いている。' }),
        C('show', { chara: haru.id, expr: '普通', pos: 'right', together: true }), C('show', { chara: yuki.id, expr: '笑顔', pos: 'left' }),
        C('say', { chara: haru.id, text: 'ぼくもいるよ' }),
        C('choice', { options: [{ text: 'ユキと話す', goto: s2.id, set: { v: like.id, op: '+', n: 1 } }, { text: 'ハルと話す', goto: s3.id }] }));
      s2.cards.push(C('hide', { chara: haru.id }), C('show', { chara: yuki.id, expr: '怒り', pos: 'center' }), C('say', { chara: yuki.id, text: 'なんでわたしを先に選んだの……べ、べつにうれしくないけど', expr: '怒り' }), C('jump', { goto: s4.id }));
      s3.cards.push(C('hide', { chara: yuki.id }), C('show', { chara: haru.id, expr: '普通', pos: 'center' }), C('say', { chara: haru.id, text: '選んでくれてありがとう' }), C('jump', { goto: s4.id }));
      s4.cards.push(C('bgm', { asset: null, fade: 1500 }), C('bg', { asset: night, trans: 'black', ms: 1200 }), C('effect', { kind: 'shake', ms: 600, px: 20 }),
        C('say', { chara: null, text: '夜の道。星がきれいだ。' }), C('if', { v: like.id, op: '>=', n: 1, goto: null }),
        C('cg', { asset: cga, trans: 'fade' }), C('effect', { kind: 'flash', ms: 300 }), C('say', { chara: null, text: 'これがイベントCG。ギャラリーに入るよ。' }),
        C('cg', { asset: cgb, trans: 'fade', ms: 800 }), C('say', { chara: null, text: '差分も、同じグループにまとまる。' }), C('end', { name: 'ふつうのおわり' }));
      s4.cards.splice(4, 1); // (もしの見本は消しておく)
      p.scenes.push(s2, s3, s4);
      p.look.titleBg = title; p.look.titleBgm = bgm;
      p.cover = title;
      await ST.putProject(p);
      await openProject(p.id);
    } catch (e) { console.error(e); toast('見本を作れなかった: ' + e.message, 4000); P = null; view = 'home'; render(); }
  }

  // ================= はじめ =================
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('#sheetBg')) { closeSheet(); return; }
    if (!P || $('#play') || $('#sheetBg')) return;
    if ((e.metaKey || e.ctrlKey) && e.key === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
  });
  window.addEventListener('beforeunload', () => { if (P) save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && P) save(); });
  // 表紙 (プロジェクトの一覧の絵)
  const _put = ST.putProject;
  ST.putProject = (p) => { if (!p.cover) { const bg = p.look && p.look.titleBg || (Object.values(p.assets).find(a => a.kind === 'cg' || a.kind === 'bg') || {}).id; if (bg) p.cover = bg; } return _put(p); };
  ensureFonts();
  let last = null; try { last = localStorage.getItem('kn-last'); } catch (e) { }
  if (last) ST.getProject(last).then(p => { if (p) openProject(last); else render(); }).catch(() => render()); else render();
  window.__nv = { get P() { return P; }, render };
})();
