/*
 * skins.js - ゲームの見た目のテンプレート。窓・名札・ボタンの絵を、その場で描いて作る (9分割でのばして使う絵)
 *   NVSkins.TEMPLATES            テンプレートの一覧
 *   NVSkins.make(tplId, fs, opt)  → { files: {path: canvas}, set: {key: value} }  (fs = 字の大きさ px)
 */
(function (root) {
  'use strict';
  function cv(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; }
  function rr(x, c, X, Y, W, H, r) { r = Math.min(r, W / 2, H / 2); c.beginPath(); c.moveTo(X + r, Y); c.arcTo(X + W, Y, X + W, Y + H, r); c.arcTo(X + W, Y + H, X, Y + H, r); c.arcTo(X, Y + H, X, Y, r); c.arcTo(X, Y, X + W, Y, r); c.closePath(); }
  const hex = (c) => c; // CSS の色そのまま

  const TEMPLATES = [
    { id: 'otona', name: '大人っぽい・しっとり', desc: '暗め・金の細い線・明朝体', font: 'serif',
      col: { text: '#EDE6DA', name: '#D8BE86', ui: '#EDE6DA', uiOn: '#F3DFA8', head: '#D8BE86', headLine: '#6A5838', menu: '#120E16', qm: '#A8957A', qmOn: '#F3DFA8', panel: '#EDE6DA', title: '#F3E9D2' },
      lay: { lay_win_mx: 60, lay_win_mb: 50, lay_win_pad: 95, lay_text_x: 200, lay_name_x: 130, lay_name_y: -150, lay_name_h: 140, lay_name_padx: 260, title_text_only: 1, title_btn_h: 170, title_btn_gap: 20, title_menu_y: 58, text_shadow: 1 } },
    { id: 'pop', name: 'かわいい・ポップ', desc: '丸い窓・ピンクの名札', font: 'sans',
      col: { text: '#4A3546', name: '#FFFFFF', ui: '#B52E5E', uiOn: '#FFFFFF', head: '#D9467A', headLine: '#F5B5CB', menu: '#FFF1F5', qm: '#C2577E', qmOn: '#D9467A', panel: '#4A3546', title: '#D9467A' },
      lay: { lay_win_mx: 50, lay_win_mb: 45, lay_win_pad: 100, lay_text_x: 150, lay_name_x: 110, lay_name_y: -85, lay_name_h: 150, lay_name_padx: 220, title_btn_h: 170, title_btn_gap: 40, title_menu_y: 55, text_shadow: 0 } },
    { id: 'modern', name: 'すっきりモダン', desc: '下からふわっと白く・細い線', font: 'sans',
      col: { text: '#1D232B', name: '#1D232B', ui: '#1D232B', uiOn: '#FFFFFF', head: '#1D232B', headLine: '#AEB8C2', menu: '#EEF2F5', qm: '#5A6472', qmOn: '#2B6CB0', panel: '#1D232B', title: '#1D232B' },
      lay: { lay_win_mx: 0, lay_win_mb: 0, lay_win_pad: 120, lay_text_x: 300, lay_name_x: 290, lay_name_y: 10, lay_name_h: 120, lay_name_padx: 120, lay_name_minw: 0, title_btn_h: 160, title_btn_gap: 15, title_menu_y: 55, text_shadow: 0 } },
    { id: 'wa', name: '和風', desc: '和紙の窓・赤い名札・明朝体', font: 'serif',
      col: { text: '#2A211A', name: '#FBF5E6', ui: '#2A211A', uiOn: '#8E2A2A', head: '#8E2A2A', headLine: '#B79B6B', menu: '#EFE6D2', qm: '#6B4A2E', qmOn: '#8E2A2A', panel: '#2A211A', title: '#2A211A' },
      lay: { lay_win_mx: 70, lay_win_mb: 50, lay_win_pad: 100, lay_text_x: 170, lay_name_x: 120, lay_name_y: -70, lay_name_h: 140, lay_name_padx: 200, title_text_only: 1, title_btn_h: 170, title_btn_gap: 20, title_menu_y: 58, text_shadow: 0 } },
  ];

  /* 窓などの絵 (1つ分)。b = 9分割の はし の大きさ */
  function piece(fn, w, h) { const c = cv(w, h); fn(c.getContext('2d'), c.width, c.height); return c; }

  function make(id, fs, opt) {
    opt = opt || {};
    const T = TEMPLATES.find(t => t.id === id) || TEMPLATES[0];
    const k = fs / 30; // 720p・30px が 1
    const S = (v) => Math.max(1, Math.round(v * k));
    const files = {}, set = {};
    const add = (key, canvas, b) => { const p = 'sys/' + key + '.png'; files[p] = canvas; set[key] = p; set[key + '_b'] = b; };

    if (T.id === 'otona') {
      const b = S(28);
      add('skin_win', piece((c, w, h) => {
        const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(18,12,20,0.55)'); g.addColorStop(1, 'rgba(18,12,20,0.9)');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        c.fillStyle = '#B9A06A'; c.fillRect(0, 0, w, Math.max(1, S(1.5))); c.fillRect(0, h - Math.max(1, S(1.5)), w, Math.max(1, S(1.5)));
      }, b * 3, b * 3), b);
      const nb = S(24);
      add('skin_name', piece((c, w, h) => {
        c.fillStyle = 'rgba(18,12,20,0.0)'; c.fillRect(0, 0, w, h);
        c.fillStyle = '#B9A06A'; c.fillRect(0, Math.round(h / 2), S(16), Math.max(1, S(1.5))); c.fillRect(w - S(16), Math.round(h / 2), S(16), Math.max(1, S(1.5)));
      }, nb * 3, nb * 3), nb);
      const bb = S(10);
      const btn = (on) => piece((c, w, h) => { c.fillStyle = on ? 'rgba(185,160,106,0.22)' : 'rgba(18,12,20,0.7)'; c.fillRect(0, 0, w, h); c.strokeStyle = on ? '#D8BE86' : '#5A4A34'; c.lineWidth = Math.max(1, S(1.5)); c.strokeRect(0.5, 0.5, w - 1, h - 1); }, bb * 3, bb * 3);
      add('skin_btn', btn(0), bb); add('skin_btn_on', btn(1), bb);
      add('skin_choice', piece((c, w, h) => { const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(18,12,20,0)'); g.addColorStop(0.5, 'rgba(18,12,20,0.85)'); g.addColorStop(1, 'rgba(18,12,20,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); }, S(120), S(30)), S(40));
      add('skin_choice_on', piece((c, w, h) => { const g = c.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(120,90,40,0)'); g.addColorStop(0.5, 'rgba(120,90,40,0.85)'); g.addColorStop(1, 'rgba(120,90,40,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); c.fillStyle = '#D8BE86'; c.fillRect(0, 0, w, Math.max(1, S(1))); c.fillRect(0, h - Math.max(1, S(1)), w, Math.max(1, S(1))); }, S(120), S(30)), S(40));
      add('skin_panel', piece((c, w, h) => { c.fillStyle = 'rgba(14,10,16,0.95)'; c.fillRect(0, 0, w, h); c.strokeStyle = '#8A7448'; c.lineWidth = Math.max(1, S(1.5)); c.strokeRect(S(4), S(4), w - S(8), h - S(8)); }, S(36), S(36)), S(12));
    } else if (T.id === 'pop') {
      const b = S(40);
      add('skin_win', piece((c, w, h) => {
        rr(0, c, S(2), S(2), w - S(4), h - S(10), S(34)); c.fillStyle = 'rgba(245,154,184,0.35)'; c.fill();
        rr(0, c, S(2), S(2), w - S(4), h - S(14), S(34)); c.fillStyle = 'rgba(255,255,255,0.94)'; c.fill(); c.lineWidth = S(4); c.strokeStyle = '#F59AB8'; c.stroke();
      }, b * 3, b * 3), b);
      const nb = S(26);
      add('skin_name', piece((c, w, h) => {
        rr(0, c, 0, S(4), w, h - S(4), S(24)); c.fillStyle = '#D9467A'; c.fill();
        rr(0, c, 0, 0, w, h - S(5), S(24)); c.fillStyle = '#F57AA2'; c.fill();
      }, nb * 3, nb * 3), nb);
      const bb = S(24);
      const btn = (on) => piece((c, w, h) => { rr(0, c, S(1), S(1), w - S(2), h - S(2), S(22)); c.fillStyle = on ? '#F57AA2' : '#FFE3EC'; c.fill(); if (!on) { c.lineWidth = S(2); c.strokeStyle = '#F5B5CB'; c.stroke(); } }, bb * 3, bb * 3);
      add('skin_btn', btn(0), bb); add('skin_btn_on', btn(1), bb);
      add('skin_choice', btn(0), bb); add('skin_choice_on', btn(1), bb);
      add('skin_panel', piece((c, w, h) => { rr(0, c, S(2), S(2), w - S(4), h - S(4), S(28)); c.fillStyle = '#FFFFFF'; c.fill(); c.lineWidth = S(4); c.strokeStyle = '#F59AB8'; c.stroke(); }, S(96), S(96)), S(32));
    } else if (T.id === 'modern') {
      const b = S(60);
      add('skin_win', piece((c, w, h) => {
        const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.35, 'rgba(255,255,255,0.86)'); g.addColorStop(1, 'rgba(255,255,255,0.97)');
        c.fillStyle = g; c.fillRect(0, 0, w, h);
      }, S(8), b * 3), 0);
      set.skin_win_b = 0;
      const nb = S(8);
      add('skin_name', piece((c, w, h) => { c.fillStyle = '#2B6CB0'; c.fillRect(0, S(4), S(5), h - S(8)); }, nb * 3, nb * 3), nb);
      const bb = S(12);
      const btn = (on) => piece((c, w, h) => { rr(0, c, 0, 0, w, h, S(10)); c.fillStyle = on ? '#1D232B' : 'rgba(255,255,255,0.92)'; c.fill(); if (!on) { c.lineWidth = Math.max(1, S(1)); c.strokeStyle = '#C9D1D8'; c.stroke(); } }, bb * 3, bb * 3);
      add('skin_btn', btn(0), bb); add('skin_btn_on', btn(1), bb);
      add('skin_choice', btn(0), bb); add('skin_choice_on', btn(1), bb);
      add('skin_panel', piece((c, w, h) => { rr(0, c, 0, 0, w, h, S(16)); c.fillStyle = 'rgba(255,255,255,0.97)'; c.fill(); }, S(48), S(48)), S(16));
    } else {
      const b = S(20);
      add('skin_win', piece((c, w, h) => {
        c.fillStyle = 'rgba(250,245,232,0.95)'; c.fillRect(0, 0, w, h);
        c.strokeStyle = '#6B4A2E'; c.lineWidth = Math.max(1, S(2)); c.strokeRect(S(1), S(1), w - S(2), h - S(2));
        c.strokeStyle = '#B79B6B'; c.lineWidth = Math.max(1, S(1)); c.strokeRect(S(8), S(8), w - S(16), h - S(16));
      }, b * 3, b * 3), b);
      const nb = S(10);
      add('skin_name', piece((c, w, h) => { c.fillStyle = '#8E2A2A'; c.fillRect(0, 0, w, h); }, nb * 3, nb * 3), nb);
      const bb = S(10);
      const btn = (on) => piece((c, w, h) => { c.fillStyle = on ? 'rgba(142,42,42,0.12)' : 'rgba(250,245,232,0.94)'; c.fillRect(0, 0, w, h); c.strokeStyle = on ? '#8E2A2A' : '#6B4A2E'; c.lineWidth = Math.max(1, S(1.5)); c.strokeRect(0.5, 0.5, w - 1, h - 1); }, bb * 3, bb * 3);
      add('skin_btn', btn(0), bb); add('skin_btn_on', btn(1), bb);
      add('skin_choice', btn(0), bb); add('skin_choice_on', btn(1), bb);
      add('skin_panel', piece((c, w, h) => { c.fillStyle = 'rgba(250,245,232,0.97)'; c.fillRect(0, 0, w, h); c.strokeStyle = '#6B4A2E'; c.lineWidth = Math.max(1, S(2)); c.strokeRect(S(1), S(1), w - S(2), h - S(2)); }, S(30), S(30)), S(10));
    }
    const C = Object.assign({}, T.col, opt.colors || {});
    const argb = (css, a) => { const h = css.replace('#', ''); return '#' + (a || 'FF') + h.toUpperCase(); };
    Object.assign(set, {
      text_color: argb(C.text), name_color: argb(C.name), ui_text: argb(C.ui), ui_text_on: argb(C.uiOn), head_color: argb(C.head), head_line: argb(C.headLine, 'A0'),
      menu_color: argb(C.menu), qm_color: argb(C.qm), qm_on: argb(C.qmOn), panel_text: argb(C.panel), title_text: argb(C.title), menu_dim: argb(C.menu),
    });
    Object.assign(set, T.lay);
    if (opt.psp) { // PSP は せまいので、はしを少しつめる
      set.lay_win_mx = Math.round(set.lay_win_mx * 0.5); set.lay_win_mb = Math.round(set.lay_win_mb * 0.5); set.lay_win_pad = Math.round(set.lay_win_pad * 0.7);
      set.lay_text_x = Math.round(set.lay_text_x * 0.6); set.lay_name_x = Math.round(set.lay_name_x * 0.6);
    }
    // 自分の絵の窓
    if (opt.customWin) { files['sys/my_win.png'] = opt.customWin.canvas; set.skin_win = 'sys/my_win.png'; set.skin_win_b = Math.round(opt.customWin.b * (opt.customWin.scale || 1)); }
    return { files, set, template: T };
  }
  root.NVSkins = { TEMPLATES, make };
})(this);
