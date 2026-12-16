/*
 * model.js - プロジェクトの形と、ゲーム (game.nvs) への組み立て
 *
 * プロジェクト:
 *  { id, title, width, height,
 *    look: { template, font, winAlpha, titleBg, titleLogo, titleBgm, menuBg, titleHideName, customWin },
 *    settings: { quote, pspFont, fontSize, pack },
 *    chars: [{ id, name, color, pos, exprs: [{ id, name, asset }] }],
 *    assets: { id: { id, kind, name, ext, mime, w, h, group } },     kind: bg cg chara bgm se voice system font
 *    vars: [{ id, name, global }],
 *    scenes: [{ id, name, cards: [カード], next: 'auto'|'title'|'end'|話のid, recall: { on, name, thumb } }] }
 *
 * カード (t で種類):
 *   say    { chara, text, expr, voice }     chara が null なら地の文
 *   bg     { asset, trans, ms }              cg も同じ形 (ギャラリーに入る)
 *   show   { chara, expr, pos, trans, together }
 *   hide   { chara }  (chara '*' で全員)
 *   bgm    { asset }  (asset null で止める) { fade }
 *   se     { asset }
 *   choice { options: [{ text, goto, cond: {v, op, n} | null, set: {v, op, n} | null }] }
 *   jump   { goto }
 *   effect { kind: fadeout|fadein|shake|flash|wait|winoff|winon, ms, color }
 *   set    { v, op, n }    if { v, op, n, goto }    end { name }
 *   branch { mode: 'top'|'list', items: [{ v, op, n, goto }], min, elseGoto }  ルート分岐
 *  routes: [{ id, name, color }]   話の route にルートの id
 */
(function (root) {
  'use strict';
  const uid = (p) => (p || 'x') + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
  const POS = { leftmost: 15, left: 25, center: 50, right: 75, rightmost: 85 };
  const POS_NAME = { leftmost: '左はし', left: '左', center: '真ん中', right: '右', rightmost: '右はし' };
  const TRANS_NAME = { fade: 'ふわっと', cut: 'パッと', black: '暗転して', white: '白くして' };


  /* ルート: 古いプロジェクトにも ルートを足す */
  const ROUTE_COLORS = ['#7A7383', '#C2365F', '#3E6DA6', '#2E7D5B', '#8A4FC2', '#B7791F', '#2B7A8C', '#7A4E2E'];
  function migrate(P) {
    if (!P.routes || !P.routes.length) P.routes = [{ id: 'r_main', name: '共通ルート', color: ROUTE_COLORS[0] }];
    const ids = new Set(P.routes.map(r => r.id));
    for (const s of P.scenes) if (!s.route || !ids.has(s.route)) s.route = P.routes[0].id;
    return P;
  }
  /* 「つぎの話へ」= 同じルートの、下にある話 (なければ おわり) */
  function nextAuto(P, s) {
    const i = P.scenes.indexOf(s);
    for (let k = i + 1; k < P.scenes.length; k++) if ((P.scenes[k].route || '') === (s.route || '')) return P.scenes[k];
    return null;
  }
  function stops(s) {
    const last = s.cards[s.cards.length - 1];
    return !!last && (last.t === 'choice' || last.t === 'jump' || last.t === 'end' || (last.t === 'branch' && !!last.elseGoto));
  }
  /* 話の行き先が おわり (エンディング) になるか → { name } | null */
  function endingOf(P, s) {
    const endCard = s.cards.find(c => c.t === 'end');
    if (endCard) return { name: endCard.name || '', card: endCard.id };
    if (stops(s)) return null;
    const nx = s.next || 'auto';
    if (nx === 'end') return { name: '', card: null };
    if (nx === 'auto' && !nextAuto(P, s)) return { name: '', card: null };
    return null;
  }
  function branchLabel(P, c) {
    const V = (id) => { const x = P.vars.find(v => v.id === id); return x ? x.name : '(フラグ)'; };
    const items = c.items || [];
    if ((c.mode || 'top') === 'top') return 'ルート分岐: ' + (items.map(it => V(it.v)).join('・') || '(なし)') + ' のうち いちばん高い人のルートへ' + (c.min ? ' (' + c.min + ' 以上)' : '');
    return 'ルート分岐: ' + items.map(it => V(it.v) + (it.op || '>=') .replace('>=', '≧').replace('<=', '≦').replace('==', '=').replace('!=', '≠') + (it.n || 0)).join(' / ');
  }
  function newProject(title, template) {
    const s1 = { id: uid('s'), name: '第1話', cards: [], next: 'auto', recall: { on: false }, route: 'r_main' };
    return {
      id: uid('p'), title: title || '新しいゲーム', width: 1280, height: 720, version: 1,
      look: { template: template || 'otona', font: 'template', winAlpha: 100, titleBg: null, titleLogo: null, titleBgm: null, menuBg: null, titleHideName: false, customWin: null },
      settings: { quote: true, pspFont: 16, fontSize: 30, pack: false },
      chars: [], assets: {}, vars: [], scenes: [s1], routes: [{ id: 'r_main', name: '共通ルート', color: '#7A7383' }], created: Date.now(), updated: Date.now(),
    };
  }

  /* カードの短い説明 (一覧やまとめ書きで) */
  function cardLabel(P, c) {
    const A = (id) => (P.assets[id] ? P.assets[id].name : '(なし)');
    const CH = (id) => { const x = P.chars.find(c => c.id === id); return x ? x.name : '(だれか)'; };
    const SC = (id) => { const x = P.scenes.find(s => s.id === id); return x ? x.name : '(話がない)'; };
    const V = (id) => { const x = P.vars.find(v => v.id === id); return x ? x.name : '(フラグ)'; };
    switch (c.t) {
      case 'bg': return '背景: ' + A(c.asset);
      case 'cg': return 'CG: ' + A(c.asset);
      case 'show': return CH(c.chara) + ' を出す' + (c.expr ? ' (' + c.expr + ')' : '') + ' ・ ' + (POS_NAME[c.pos] || '真ん中');
      case 'hide': return c.chara === '*' ? 'みんなを消す' : CH(c.chara) + ' を消す';
      case 'bgm': return c.asset ? 'BGM: ' + A(c.asset) : 'BGM を止める';
      case 'se': return '効果音: ' + A(c.asset);
      case 'choice': return '選択肢: ' + (c.options || []).map(o => (o.text || '?') + (o.set && o.set.v ? '〔' + V(o.set.v).replace(/の?好感度$/, '♥') + (o.set.op === '-' ? '−' : o.set.op === '=' ? '=' : '+') + (o.set.n || 0) + '〕' : '') + (o.goto === '_next' ? '' : '')).join(' / ') + ((c.options || []).every(o => o.goto === '_next') ? '  (分かれない)' : '');
      case 'jump': return '→ ' + SC(c.goto) + ' へ';
      case 'effect': return ({ fadeout: '暗転', fadein: '明転', shake: '画面ゆれ', flash: 'フラッシュ', wait: '待つ', winoff: 'ウィンドウを消す', winon: 'ウィンドウを出す' })[c.kind] + (c.ms ? ' ' + (c.ms / 1000) + '秒' : '');
      case 'set': return V(c.v) + ' ' + ({ '+': 'を +', '-': 'を -', '=': 'を' })[c.op || '+'] + ' ' + (c.n || 0) + (c.op === '=' ? ' にする' : '');
      case 'if': return 'もし ' + V(c.v) + ' が ' + c.n + ({ '>=': ' 以上', '<=': ' 以下', '==': ' なら', '!=': ' でない' })[c.op || '>='] + ' → ' + SC(c.goto) + ' へ';
      case 'end': return 'おわり' + (c.name ? ' (' + c.name + ')' : '');
      case 'nvl': return c.on ? '全画面テキスト はじめ' : '全画面テキスト おわり (ふつうの窓にもどす)';
      case 'page': return 'ページをめくる (文章を消す)';
      case 'credits': return 'スタッフロール (' + String(c.text || '').split('\n').filter(Boolean).length + ' 行 ・ ' + (c.sec || 20) + '秒)';
      case 'branch': return branchLabel(P, c);
      case 'say': return (c.chara ? CH(c.chara) + ' ' : '') + markupPlain(c.text || '');
      case 'cam': return camLabel(c);
    }
    return c.t;
  }


  /* 文字の飾り: {大|ことば} {小|…} {特大|…} {色:#RRGGBB|…} {ルビ:よみ|漢字} {ゆっくり|…} {一気|…} {待つ} {待つ:1.5}
     → エンジンの印 (\x01 命令 引数 \x02) へ */
  const MK_COLORS = { 赤: '#E0455A', 青: '#4A8BE0', 緑: '#3CA66B', 黄: '#E8B83A', ピンク: '#F07AAE', 紫: '#9B6BE0', 灰: '#9A94A3', 白: '#FFFFFF', 黒: '#222222' };
  function parseMarkup(t) {
    // → [{text} | {tag, val, kids:[...]} | {tag:'待つ', val}]
    const out = []; let i = 0;
    const rd = (stop) => {
      const arr = []; let buf = '';
      while (i < t.length) {
        const ch = t[i];
        if (ch === '{') {
          const m = /^\{(大|小|特大|色|ルビ|ゆっくり|一気|待つ)(?::([^|}]*))?(\||\})/.exec(t.slice(i));
          if (m) {
            if (buf) { arr.push({ text: buf }); buf = ''; }
            i += m[0].length;
            if (m[3] === '}') arr.push({ tag: m[1], val: m[2] || '', kids: [] });
            else { const kids = rd(true); arr.push({ tag: m[1], val: m[2] || '', kids }); }
            continue;
          }
        }
        if (ch === '}' && stop) { i++; if (buf) arr.push({ text: buf }); return arr; }
        buf += ch; i++;
      }
      if (buf) arr.push({ text: buf });
      return arr;
    };
    out.push(...rd(false));
    return out;
  }
  function markupPlain(t) {
    const walk = (a) => a.map(n => n.text != null ? n.text : walk(n.kids)).join('');
    return walk(parseMarkup(String(t || '')));
  }
  function markupChars(t) {   // ルビの字も入れる
    const walk = (a) => a.map(n => n.text != null ? n.text : (n.tag === 'ルビ' ? n.val : '') + walk(n.kids)).join('');
    return walk(parseMarkup(String(t || '')));
  }
  function markupEngine(t) {
    const O = (c, a) => '\x01' + c + (a || '') + '\x02';
    const walk = (a, st) => a.map(n => {
      if (n.text != null) return n.text;
      const k = walk(n.kids, st);
      switch (n.tag) {
        case '大': return O('s', 150) + k + O('s', st.s);
        case '特大': return O('s', 200) + k + O('s', st.s);
        case '小': return O('s', 70) + k + O('s', st.s);
        case '色': { const c = MK_COLORS[n.val] || (/^#?[0-9a-f]{6}$/i.test(n.val) ? n.val.replace('#', '') : 'E0455A'); return O('c', c.replace('#', '')) + k + O('c', ''); }
        case 'ルビ': return O('r', n.val) + k + O('e');
        case 'ゆっくり': return O('v', 35) + k + O('v', 100);
        case '一気': return O('v', 0) + k + O('v', 100);
        case '待つ': return O('w', Math.round((parseFloat(n.val) || 0.6) * 1000)) + k;
      }
      return k;
    }).join('');
    return walk(parseMarkup(String(t || '')), { s: 100 });
  }
  function camLabel(c) {
    const z = (c.zoom || 100) / 100;
    if (z <= 1.001) return 'カメラ: 全体にもどす' + (c.ms ? ' ' + (c.ms / 1000) + '秒' : '');
    const hx = (c.x != null ? c.x : 50) < 35 ? '左' : (c.x != null ? c.x : 50) > 65 ? '右' : '', vy = (c.y != null ? c.y : 50) < 35 ? '上' : (c.y != null ? c.y : 50) > 65 ? '下' : '';
    return 'カメラ: ' + z.toFixed(1).replace(/\.0$/, '') + '倍 ・ ' + ((hx + vy) || 'まん中') + (c.ms ? ' ・ ' + (c.ms / 1000) + '秒' : ' ・ すぐ') + (c.wait ? ' (待つ)' : '');
  }
  function esc(s) { return String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/\n/g, '\\n'); }

  /*
   * 組み立て。o: { W, H, pathOf(assetId) → 'a/…', start: { scene, card } (プレビュー), skinSet: {key: value}, extraSet }
   * → { nvs, chars:Set, errors[], warnings[], cardPc{}, used:Set(asset ids), gallery[] }
   */
  // 名前の色は、テンプレートの名前の札で読めるように明るさを合わせる
  function nameCol(P, c) {
    const T = (typeof NVSkins !== 'undefined') && NVSkins.TEMPLATES.find(t => t.id === (P.look && P.look.template));
    if (!T || !/^#[0-9a-f]{6}$/i.test(c)) return c;
    const lum = (h) => { const n = parseInt(h.slice(1), 16); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255; };
    const light = lum(T.col.name) > 0.6;
    const n = parseInt(c.slice(1), 16), k = light ? 0.55 : 0, f = (v) => Math.round(light ? v + (255 - v) * k : v * 0.85);
    const r = f(n >> 16), g = f((n >> 8) & 255), b = f(n & 255);
    return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
  }
  function build(P, o) {
    const errors = [], warnings = [];
    const ops = [];        // [op, ...args]
    const fix = [];        // { i, a, scene } 話の番号を あとで入れる
    const scenePc = {}, cardPc = {};
    const used = new Set();
    const gal = [], galIdx = {};
    const recalls = [];
    const chars = new Set();
    const addC = (s) => { for (const ch of String(s || '')) chars.add(ch); };
    const P2 = (id) => { if (!id || !P.assets[id]) return ''; used.add(id); return o.pathOf(id); };
    const CH = (id) => P.chars.find(c => c.id === id);
    const varIdx = {};
    P.vars.forEach((v, i) => varIdx[v.id] = i);
    const E = (sc, c, m) => errors.push({ scene: sc.id, card: c ? c.id : null, msg: m });
    const W = (sc, c, m) => warnings.push({ scene: sc.id, card: c ? c.id : null, msg: m });
    const emit = (...a) => { ops.push(a.map(x => String(x))); return ops.length - 1; };
    const goto = (opIdx, argIdx, sceneId, sc, c) => {
      if (!P.scenes.some(s => s.id === sceneId)) { E(sc, c, '行き先の話がない'); return; }
      fix.push({ i: opIdx, a: argIdx, s: sceneId });
    };
    const cmpRpn = (cnd) => {
      if (!cnd || varIdx[cnd.v] === undefined) return '';
      return '$' + varIdx[cnd.v] + ' #' + (parseInt(cnd.n, 10) || 0) + ' ' + (cnd.op || '>=');
    };
    const setRpn = (s) => {
      const i = varIdx[s.v]; if (i === undefined) return null;
      const n = parseInt(s.n, 10) || 0;
      return [i, s.op === '=' ? '#' + n : '$' + i + ' #' + n + ' ' + (s.op === '-' ? '-' : '+')];
    };
    const exprAsset = (ch, expr) => {
      if (!ch || !ch.exprs.length) return null;
      const e = ch.exprs.find(x => x.name === expr) || ch.exprs[0];
      return e.asset;
    };
    const charState = {}; // 立ち絵の位置 (表情だけ変えるとき)

    const stubs = []; // 選択肢の「効果」つき行き先
    migrate(P);
    // エンディング一覧 (おまけ画面)
    const endList = [];
    const endIdx = (sc) => {
      let k = endList.findIndex(e => e.scene === sc.id);
      if (k >= 0) return k;
      const ec = sc.cards.find(c => c.t === 'end');
      let thumb = ec && ec.thumb ? ec.thumb : null;
      if (!thumb) { for (const c of sc.cards) if ((c.t === 'cg' || c.t === 'bg') && c.asset) thumb = c.asset; }
      endList.push({ scene: sc.id, name: (ec && ec.name) || sc.name, thumb: thumb ? P2(thumb) : '' });
      return endList.length - 1;
    };
    const emitEnd = (sc, c) => {
      if (o.marks) emit('mark', 'e:' + sc.id);
      const k = endIdx(sc);
      emit('endok', k);
      addC(endList[k].name); addC('- E N D -');
      if (c && (c.showName === undefined ? !!(c.name || '').trim() : c.showName)) emit('endtitle', endList[k].name, (c && c.nameMs) || 3000);
      emit('end');
    };

    // ---- 話を順に ----
    P.scenes.forEach((sc, si) => {
      scenePc[sc.id] = ops.length;
      if (o.marks) emit('mark', 's:' + sc.id);
      if (sc.recall && sc.recall.on) {
        const ri = recalls.length;
        recalls.push({ name: sc.recall.name || sc.name, pc: ops.length, thumb: sc.recall.thumb ? P2(sc.recall.thumb) : '' });
        addC(sc.recall.name || sc.name);
        emit('scene', ri);
      }
      let ended = false;
      for (const c of sc.cards || []) {
        if (ended) { E(sc, c, 'おわりカードの後ろにあるので、遊んでも出てこない'); continue; }
        if (c.t === 'end') ended = true;
        cardPc[c.id] = ops.length;
        switch (c.t) {
          case 'say': {
            const ch = c.chara ? CH(c.chara) : null;
            if (c.chara && !ch) W(sc, c, 'しゃべる人が登録されていない');
            if (ch && c.expr && charState[ch.id]) {
              const a = exprAsset(ch, c.expr);
              if (a) { emit('ch', ch.name, P2(a), charState[ch.id], 100, 'fade', 200, 0); }
            }
            let text = c.text || '';
            if (!text.trim()) { W(sc, c, '文章が空'); }
            if (ch && P.settings.quote !== false && !/^[「『（(]/.test(markupPlain(text))) text = '「' + text + '」';
            addC(markupChars(text)); if (ch) addC(ch.name);
            text = markupEngine(text);
            emit('txt', ch ? ch.name : '', text, c.voice ? P2(c.voice) : '', ch && ch.color ? nameCol(P, ch.color) : '');
            break;
          }
          case 'bg': case 'cg': {
            const hideCh = c.t === 'cg' && !c.keepChars;
            if (hideCh) for (const k in charState) delete charState[k];
            const p = c.asset ? P2(c.asset) : '';
            if (c.asset && !p) E(sc, c, '絵がない');
            const tr = c.trans || 'fade', ms = c.ms != null ? c.ms : 600;
            let gi = '';
            if (c.t === 'cg' && p) {
              if (galIdx[c.asset] === undefined) {
                galIdx[c.asset] = gal.length;
                const a = P.assets[c.asset];
                const nm = a.name || '';
                const k = nm.lastIndexOf('_');
                gal.push({ path: p, group: a.group || (k > 0 ? nm.slice(0, k) : nm) });
              }
              gi = galIdx[c.asset];
            }
            if (tr === 'black' || tr === 'white') {
              emit('fade', tr, Math.max(1, Math.round(ms / 2)));
              if (hideCh) emit('chhide', '*', 'cut', 0, 0);
              ops.push([c.t, p, 'cut', '0', '1'].concat(gi !== '' ? [String(gi)] : []));
              emit('fadein', Math.max(1, Math.round(ms / 2)));
            } else {
              if (hideCh) emit('chhide', '*', tr === 'cut' ? 'cut' : 'fade', tr === 'cut' ? 0 : ms, 0);
              ops.push([c.t, p, tr, String(ms), '1'].concat(gi !== '' ? [String(gi)] : []));
            }
            break;
          }
          case 'show': {
            const ch = CH(c.chara);
            if (!ch) { E(sc, c, 'キャラが選ばれていない'); break; }
            const a = exprAsset(ch, c.expr);
            if (!a) { E(sc, c, ch.name + ' の絵が登録されていない'); break; }
            const x = POS[c.pos || ch.pos || 'center'] || 50;
            charState[ch.id] = x;
            const tr = c.trans === 'cut' ? 'cut' : 'fade';
            emit('ch', ch.name, P2(a), x, 100, tr, tr === 'cut' ? 0 : (c.ms || 300), c.together ? 0 : 1);
            break;
          }
          case 'hide': {
            if (c.chara === '*') { emit('chhide', '*', 'fade', 300, 1); for (const k in charState) delete charState[k]; break; }
            const ch = CH(c.chara);
            if (!ch) { E(sc, c, 'キャラが選ばれていない'); break; }
            delete charState[ch.id];
            emit('chhide', ch.name, 'fade', 300, c.together ? 0 : 1);
            break;
          }
          case 'bgm':
            if (c.asset) emit('bgm', P2(c.asset), 100, c.fade || 0);
            else emit('bgmstop', c.fade != null ? c.fade : 1000);
            break;
          case 'se': if (c.asset) emit('se', P2(c.asset), 100, c.loop ? 1 : 0); else emit('sestop'); break;
          case 'choice': {
            const opts = (c.options || []).filter(x => x.text);
            if (!opts.length) { E(sc, c, '選択肢が空'); break; }
            const idx = emit('choice', opts.length, ...opts.flatMap(x => [x.text, '0', cmpRpn(x.cond)]));
            opts.forEach((x, k) => {
              addC(x.text);
              if (!x.goto) { E(sc, c, '「' + x.text + '」の行き先がない'); return; }
              if (x.set && x.set.v) stubs.push({ i: idx, a: 3 + k * 3, set: x.set, goto: x.goto, next: idx + 1, sc, c });
              else if (x.goto === '_next') ops[idx][3 + k * 3] = String(idx + 1);
              else goto(idx, 3 + k * 3, x.goto, sc, c);
            });
            break;
          }
          case 'jump': if (!c.goto) { E(sc, c, '行き先がない'); break; } goto(emit('jump', 0), 1, c.goto, sc, c); break;
          case 'effect':
            if (c.kind === 'fadeout') emit('fade', c.color || 'black', c.ms || 800);
            else if (c.kind === 'fadein') emit('fadein', c.ms || 800);
            else if (c.kind === 'shake') emit('shake', c.px || 16, c.ms || 500);
            else if (c.kind === 'flash') emit('flash', c.color || 'white', c.ms || 300);
            else if (c.kind === 'wait') emit('wait', c.ms || 1000);
            else if (c.kind === 'winoff') emit('win', 0);
            else if (c.kind === 'winon') emit('win', 1);
            break;
          case 'cam': emit('cam', Math.round(c.zoom || 100), Math.round(c.x != null ? c.x : 50), Math.round(c.y != null ? c.y : 50), c.ms != null ? c.ms : 1500, c.wait ? 1 : 0); break;
          case 'set': { const r = setRpn(c); if (!r) { E(sc, c, 'フラグが選ばれていない'); break; } emit('set', r[0], r[1]); break; }
          case 'if': {
            const r = cmpRpn(c); if (!r) { E(sc, c, 'フラグが選ばれていない'); break; }
            if (!c.goto) { E(sc, c, '行き先がない'); break; }
            goto(emit('if', r, 0), 2, c.goto, sc, c);
            break;
          }
          case 'end': emitEnd(sc, c); break;
          case 'nvl': emit('nvl', c.on ? 1 : 0); break;
          case 'page': emit('msgclr'); break;
          case 'credits': { const t = String(c.text || '').replace(/\r/g, ''); addC(t.replace(/^#/gm, '')); emit('roll', t, Math.max(3000, (c.sec || 20) * 1000)); break; }
          case 'branch': {
            const items = (c.items || []).filter(it => it.v && varIdx[it.v] !== undefined);
            if (!items.length) { E(sc, c, 'ルート分岐に フラグが入っていない'); break; }
            items.forEach((it, k) => {
              if (!it.goto) { E(sc, c, (k + 1) + 'つめの行き先がない'); return; }
              let rpn;
              if ((c.mode || 'top') === 'top') {
                const me = '$' + varIdx[it.v];
                const parts = [];
                if (c.min) parts.push(me + ' #' + (parseInt(c.min, 10) || 0) + ' >=');
                items.forEach((o2, j) => { if (j !== k) parts.push(me + ' $' + varIdx[o2.v] + (j < k ? ' >' : ' >=')); });
                rpn = parts.length ? parts.reduce((a, b, idx) => idx === 0 ? b : a + ' ' + b + ' &&', '') : '#1';
              } else rpn = cmpRpn(it);
              goto(emit('if', rpn, 0), 2, it.goto, sc, c);
            });
            if (c.elseGoto) goto(emit('jump', 0), 1, c.elseGoto, sc, c);
            break;
          }
        }
      }
      if (sc.recall && sc.recall.on) emit('endscene');
      // 話のあと
      const nx = sc.next || 'auto';
      if (nx === 'title') emit('title');
      else if (nx === 'end') emitEnd(sc, null);
      else if (nx === 'auto') {
        const na = nextAuto(P, sc);
        if (!na) emitEnd(sc, null);
        else if (P.scenes[si + 1] !== na) goto(emit('jump', 0), 1, na.id, sc, null);
        /* (すぐ下の話なら そのまま流れる) */
      }
      else goto(emit('jump', 0), 1, nx, sc, null);
    });
    // 選択肢の効果つき行き先
    for (const st of stubs) {
      const pc = ops.length;
      ops[st.i][st.a] = String(pc);
      const r = setRpn(st.set);
      if (r) emit('set', r[0], r[1]);
      if (st.goto === '_next') emit('jump', String(st.next));
      else goto(emit('jump', 0), 1, st.goto, st.sc, st.c);
    }
    let startPc = 0;
    if (o.start) {
      // プレビュー: その場所までの 背景・立ち絵・BGM などを そろえる
      const sc = P.scenes.find(s => s.id === o.start.scene);
      if (sc) {
        const pre = [];
        if (o.marks) pre.push(['mark', 's:' + sc.id]);
        if (o.start.vars) for (const id in o.start.vars) if (varIdx[id] !== undefined) pre.push(['set', String(varIdx[id]), '#' + (parseInt(o.start.vars[id], 10) || 0)]);
        const upto = o.start.card ? sc.cards.findIndex(c => c.id === o.start.card) : 0;
        const tgt = o.start.card && cardPc[o.start.card] !== undefined ? cardPc[o.start.card] : scenePc[sc.id];
        // 選択肢などで来た話は、元の話の終わりの状態から (わかる範囲で)
        const chain = []; let cur = sc;
        for (let d = 0; d < 6; d++) {
          const par = parentOf(P, cur, [sc, ...chain]);
          if (!par) break;
          chain.unshift(par); cur = par;
        }
        const seq = [];
        chain.forEach(x => x.cards.forEach(c => seq.push(c)));
        for (let i = 0; i < upto; i++) seq.push(sc.cards[i]);
        const pcs = Object.values(cardPc).concat(Object.values(scenePc)).sort((a, b) => a - b);
        for (const c of seq) {
          const pc0 = cardPc[c.id];
          if (pc0 === undefined) continue;
          let pc1 = pcs.find(v => v > pc0); if (pc1 === undefined) pc1 = ops.length;
          for (let pc = pc0; pc < pc1; pc++) {
            const op = ops[pc];
            if (!op) continue;
            if (op[0] === 'bg' || op[0] === 'cg') pre.push([op[0], op[1], 'cut', '0', '1'].concat(op.slice(5)));   // CG は おまけにも記録
            else if (op[0] === 'ch') pre.push(['ch', op[1], op[2], op[3], op[4], 'cut', '0', '1']);
            else if (op[0] === 'chhide') pre.push(['chhide', op[1], 'cut', '0', '1']);
            else if (op[0] === 'bgm' || op[0] === 'bgmstop' || op[0] === 'set' || op[0] === 'win') pre.push(op.slice());
            else if (op[0] === 'fade') pre.push(['fade', op[1], '0']);
            else if (op[0] === 'fadein') pre.push(['fadein', '0']);
            else if (op[0] === 'cam') pre.push(['cam', op[1], op[2], op[3], '0', '0']);
          }
        }
        startPc = ops.length + 1;
        ops.push(['title']); // (ここには来ない)
        pre.forEach(p => ops.push(p));
        ops.push(['jump', String(tgt)]);
      }
    }
    for (const f of fix) ops[f.i][f.a] = String(scenePc[f.s] !== undefined ? scenePc[f.s] : 0);
    ops.push(['title']);

    // 書き出し
    const L = o.look || P.look || {};
    const out = ['NVS1', 'title\t' + esc(P.title || 'ノベルゲーム'), 'screen\t' + o.W + '\t' + o.H];
    addC(P.title || 'ノベルゲーム');
    const sets = Object.assign({}, o.skinSet || {});
    if (L.titleBg && P.assets[L.titleBg]) sets.title_bg = P2(L.titleBg);
    if (L.titleLogo && P.assets[L.titleLogo]) sets.title_logo = P2(L.titleLogo);
    if (L.titleBgm && P.assets[L.titleBgm]) sets.title_bgm = P2(L.titleBgm);
    if (L.menuBg && P.assets[L.menuBg]) sets.menu_bg = P2(L.menuBg);
    if (L.titleHideName) sets.title_hide_name = 1;
    Object.assign(sets, o.extraSet || {});
    for (const k in sets) out.push('set\t' + k + '\t' + esc(sets[k]));
    P.vars.forEach((v, i) => out.push('var\t' + i + '\t' + esc(v.name) + '\t' + (v.global ? 'g' : 'l')));
    gal.forEach(g => out.push('gal\t' + esc(g.path) + '\t' + esc(g.group)));
    recalls.forEach(r => out.push('scene\t' + esc(r.name) + '\t' + r.pc + '\t' + esc(r.thumb)));
    if (P.settings.endList !== false) endList.forEach(e => out.push('endg\t' + esc(e.name) + '\t' + esc(e.thumb)));
    if (P.settings.musicRoom !== false) {
      const seenM = new Set();
      const ids = [];
      if (P.look && P.look.titleBgm) ids.push(P.look.titleBgm);
      P.scenes.forEach(x => x.cards.forEach(c => { if (c.t === 'bgm' && c.asset) ids.push(c.asset); }));
      ids.forEach(id => { if (seenM.has(id) || !P.assets[id]) return; seenM.add(id); addC(P.assets[id].name); out.push('music\t' + esc(P.assets[id].name) + '\t' + esc(P2(id))); });
    }
    out.push('start\t' + startPc);
    out.push('ops\t' + ops.length);
    for (const op of ops) out.push(op.map(esc).join('\t'));
    return { nvs: out.join('\n') + '\n', chars, errors, warnings, cardPc, scenePc, used, gallery: gal, recalls, startPc };
  }

  /* 話のつながり (分かれ道の図) */
  function parentOf(P, s, skip) {
    const L = links(P);
    const l = L.find(x => x.to === s.id && x.from !== s.id && !(skip || []).some(k => k.id === x.from));
    return l ? P.scenes.find(x => x.id === l.from) : null;
  }
  /* 最初の話から行ける話 */
  function reachable(P) {
    const L = links(P), seen = new Set();
    if (!P.scenes[0]) return seen;
    const q = [P.scenes[0].id]; seen.add(q[0]);
    while (q.length) { const a = q.shift(); for (const l of L) if (l.from === a && !seen.has(l.to)) { seen.add(l.to); q.push(l.to); } }
    return seen;
  }
  function links(P) {
    const L = [];
    P.scenes.forEach((s, i) => {
      for (const c of s.cards) {
        if (c.t === 'choice') (c.options || []).forEach(o => { if (o.goto && o.goto !== '_next') L.push({ from: s.id, to: o.goto, label: o.text, kind: 'choice' }); });
        if (c.t === 'jump' && c.goto) L.push({ from: s.id, to: c.goto, label: '', kind: 'jump' });
        if (c.t === 'if' && c.goto) L.push({ from: s.id, to: c.goto, label: 'もし', kind: 'if' });
        if (c.t === 'branch') {
          const V = (id) => { const x = P.vars.find(v => v.id === id); return x ? x.name : '?'; };
          (c.items || []).forEach(it => { if (it.goto) L.push({ from: s.id, to: it.goto, label: (c.mode || 'top') === 'top' ? V(it.v).replace(/の?好感度$/, '♥') + ' が最高' : V(it.v).replace(/の?好感度$/, '♥') + ' ' + ({ '>=': '≧', '<=': '≦', '==': '=', '!=': '≠' })[it.op || '>='] + ' ' + (it.n || 0), kind: 'if' }); });
          if (c.elseGoto) L.push({ from: s.id, to: c.elseGoto, label: 'それ以外', kind: 'if' });
        }
      }
      if (!stops(s)) {
        const na = (s.next || 'auto') === 'auto' ? nextAuto(P, s) : null;
        if (na) L.push({ from: s.id, to: na.id, label: '', kind: 'next' });
        else if (s.next && s.next !== 'auto' && s.next !== 'title' && s.next !== 'end') L.push({ from: s.id, to: s.next, label: '', kind: 'next' });
      }
    });
    return L;
  }

  /* まとめ書き: カード → 文章 */
  function toText(P, sc) {
    return sc.cards.map(c => {
      if (c.t === 'say') {
        const ch = c.chara ? P.chars.find(x => x.id === c.chara) : null;
        const t = (c.text || '').replace(/\n/g, '＼');
        return ch ? ch.name + '「' + t.replace(/^「|」$/g, '') + '」' : t;
      }
      return '◆' + cardLabel(P, c);
    }).join('\n');
  }
  /* まとめ書き: 文章 → カード (◆ の行は もとのカードを順に当てる) */
  function fromText(P, sc, text) {
    const old = sc.cards.filter(c => c.t !== 'say');
    const used = new Set();
    const oldSay = sc.cards.filter(c => c.t === 'say');
    const out = [];
    let si = 0;
    for (const raw of text.replace(/\r/g, '').split('\n')) {
      const line = raw.replace(/\s+$/, '');
      if (!line.trim()) continue;
      if (line.startsWith('◆')) {
        const lab = line.slice(1).trim();
        let c = old.find(x => !used.has(x.id) && cardLabel(P, x) === lab) || old.find(x => !used.has(x.id) && lab.startsWith(cardLabel(P, x).slice(0, 4)));
        if (c) { used.add(c.id); out.push(c); }
        continue;
      }
      let chara = null, t = line.trim();
      const m = t.match(/^([^「『\s]{1,16})[「『](.*?)[」』]?$/);
      if (m) {
        const ch = P.chars.find(x => x.name === m[1]);
        if (ch) { chara = ch.id; t = m[2]; }
      }
      t = t.replace(/＼/g, '\n');
      // 前と同じ文なら、もとのカード (声や表情) を使う
      const prev = oldSay[si];
      if (prev && prev.chara === chara && (prev.text || '').replace(/^「|」$/g, '') === t) { out.push(prev); si++; continue; }
      const again = oldSay.find(x => !out.includes(x) && x.chara === chara && (x.text || '').replace(/^「|」$/g, '') === t);
      if (again) { out.push(again); continue; }
      out.push({ id: uid('c'), t: 'say', chara, text: t });
    }
    return out;
  }

  root.NVModel = { uid, newProject, cardLabel, build, links, toText, fromText, POS, POS_NAME, TRANS_NAME, migrate, nextAuto, stops, markupPlain, parseMarkup, MK_COLORS, endingOf, parentOf, reachable, ROUTE_COLORS };
})(this);
