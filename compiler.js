/*
 * compiler.js - 台本 (.txt) を、エンジンが読む game.nvs にする
 *
 * compile(project) → { nvs, errors[], warnings[], map[], labels{}, chars:Set, gallery[], scenes[] }
 *   project = { settings:{...}, files:[{name, text}], assets:[パス...] }
 */
(function (root) {
  'use strict';

  const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp'];
  const SND_EXT = ['mp3', 'ogg', 'wav', 'm4a', 'aac'];
  const POS = { left: 25, center: 50, right: 75, leftmost: 15, rightmost: 85, 左: 25, 中央: 50, 真ん中: 50, 右: 75, 左はし: 15, 右はし: 85 };

  // 命令の名前 (日本語でも書ける)
  const ALIAS = {
    '背景': 'bg', 'bg': 'bg',
    'cg': 'cg', 'CG': 'cg', 'イベント': 'cg',
    'ch': 'ch', 'chara': 'ch', '立ち絵': 'ch', 'キャラ': 'ch',
    'hide': 'hide', '消す': 'hide', 'かくす': 'hide',
    'bgm': 'bgm', 'BGM': 'bgm', '曲': 'bgm',
    'bgmstop': 'bgmstop', 'BGM停止': 'bgmstop', '曲止め': 'bgmstop',
    'se': 'se', 'SE': 'se', '効果音': 'se',
    'sestop': 'sestop', '効果音停止': 'sestop',
    'voice': 'voice', 'ボイス': 'voice', '声': 'voice',
    'wait': 'wait', '待つ': 'wait',
    'choice': 'choice', '選択肢': 'choice',
    'jump': 'jump', 'ジャンプ': 'jump', '飛ぶ': 'jump',
    'call': 'call', '呼ぶ': 'call', 'return': 'return', '戻る': 'return',
    'set': 'set', '変数': 'set',
    'if': 'if', 'もし': 'if', 'elif': 'elif', 'それか': 'elif', 'else': 'else', 'ちがえば': 'else', 'endif': 'endif', 'もし終わり': 'endif',
    'fadeout': 'fadeout', '暗転': 'fadeout', 'フェードアウト': 'fadeout',
    'fadein': 'fadein', '明転': 'fadein', 'フェードイン': 'fadein',
    'flash': 'flash', 'フラッシュ': 'flash',
    'shake': 'shake', '揺れ': 'shake', 'ゆれ': 'shake',
    'window': 'window', 'ウィンドウ': 'window',
    'clear': 'clear', '全部消す': 'clear',
    'msgclear': 'msgclear', '文章消す': 'msgclear',
    'title': 'title', 'タイトル': 'title',
    'end': 'end', 'おわり': 'end', '終わり': 'end',
    'scene': 'scene', '回想': 'scene', 'endscene': 'endscene', '回想終わり': 'endscene',
    'unlock': 'unlock', '解放': 'unlock',
    'waittrans': 'waittrans', '演出待ち': 'waittrans',
  };

  function esc(s) { return String(s).replace(/\\/g, '\\\\').replace(/\t/g, '\\t').replace(/\n/g, '\\n'); }
  function norm(s) { // 全角の記号・数字を半角に
    return s.replace(/[！-～]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0)).replace(/　/g, ' ');
  }
  function baseNoExt(p) { const b = p.split('/').pop(); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(0, i) : b; }

  function makeResolver(assets) {
    const byLower = new Map();
    for (const a of assets) byLower.set(a.toLowerCase(), a);
    function tryDir(dir, name, exts) {
      if (!name) return null;
      // 拡張子つき
      const direct = byLower.get((dir + '/' + name).toLowerCase());
      if (direct) return direct;
      for (const e of exts) {
        const hit = byLower.get((dir + '/' + name + '.' + e).toLowerCase());
        if (hit) return hit;
      }
      // 名前だけで、フォルダの中を探す (サブフォルダも)
      const want = name.toLowerCase();
      for (const a of assets) {
        if (!a.toLowerCase().startsWith(dir.toLowerCase() + '/')) continue;
        const ext = a.split('.').pop().toLowerCase();
        if (!exts.includes(ext)) continue;
        if (baseNoExt(a).toLowerCase() === want) return a;
      }
      return null;
    }
    return {
      img(dir, name) { return tryDir(dir, name, IMG_EXT); },
      snd(dir, name) { return tryDir(dir, name, SND_EXT); },
      chara(ch, ex) {
        return tryDir('chara/' + ch, ex, IMG_EXT) || tryDir('chara', ch + '_' + ex, IMG_EXT) || tryDir('chara', ch + ex, IMG_EXT) || (ex ? null : tryDir('chara', ch, IMG_EXT));
      },
      any(name) { return byLower.get(String(name).toLowerCase()) || null; }
    };
  }

  // ---- 式 → 逆ポーランド ----
  const PREC = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '<=': 4, '>': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 };
  function tokenize(s) {
    s = norm(s).replace(/かつ/g, '&&').replace(/または/g, '||').replace(/＝/g, '=');
    const out = []; let i = 0;
    while (i < s.length) {
      const c = s[i];
      if (c === ' ') { i++; continue; }
      const two = s.substr(i, 2);
      if (['==', '!=', '<=', '>=', '&&', '||'].includes(two)) { out.push(two); i += 2; continue; }
      if ('+-*/%<>()!'.includes(c)) { out.push(c); i++; continue; }
      if (c === '=') { out.push('=='); i++; continue; }
      if (/[0-9]/.test(c)) { let j = i; while (j < s.length && /[0-9]/.test(s[j])) j++; out.push({ num: parseInt(s.slice(i, j), 10) }); i = j; continue; }
      let j = i;
      while (j < s.length && !' +-*/%<>()!=&|'.includes(s[j])) j++;
      if (j === i) { j = i + 1; }
      const w = s.slice(i, j);
      if (w === 'true' || w === 'はい') out.push({ num: 1 });
      else if (w === 'false' || w === 'いいえ') out.push({ num: 0 });
      else out.push({ id: w });
      i = j;
    }
    return out;
  }
  function toRPN(expr, varIndex, err) {
    const toks = tokenize(expr);
    const out = [], st = [];
    let prevVal = false;
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k];
      if (typeof t === 'object') {
        if (t.id === 'rnd' || t.id === 'random' || t.id === 'ランダム') { st.push('rnd'); prevVal = false; continue; }
        if ('num' in t) out.push('#' + t.num); else out.push('$' + varIndex(t.id));
        prevVal = true; continue;
      }
      if (t === '(') { st.push('('); prevVal = false; continue; }
      if (t === ')') {
        while (st.length && st[st.length - 1] !== '(') out.push(st.pop());
        st.pop();
        if (st.length && st[st.length - 1] === 'rnd') out.push(st.pop());
        prevVal = true; continue;
      }
      if (t === '!' ) { st.push('!'); continue; }
      if (t === '-' && !prevVal) { st.push('neg'); continue; }
      if (!(t in PREC)) { err('式がへん: ' + expr); continue; }
      while (st.length) {
        const top = st[st.length - 1];
        if (top === '!' || top === 'neg' || (top in PREC && PREC[top] >= PREC[t])) out.push(st.pop()); else break;
      }
      st.push(t); prevVal = false;
    }
    while (st.length) { const t = st.pop(); if (t !== '(') out.push(t); }
    return out.join(' ');
  }

  // 引数: 「fade 500」「vol=80」「nowait」 など
  function parseOpts(words) {
    const o = { pos: [], flags: new Set(), kv: {} };
    for (const w of words) {
      const m = w.match(/^([A-Za-z぀-鿿]+)[=:](.+)$/);
      if (m) { o.kv[m[1]] = m[2]; continue; }
      if (/^-?\d+$/.test(w)) { o.pos.push(parseInt(w, 10)); continue; }
      o.flags.add(w);
    }
    return o;
  }
  const TRANS = { fade: 'fade', フェード: 'fade', cut: 'cut', 瞬間: 'cut', パッ: 'cut', black: 'black', 暗転: 'black', white: 'white', 白: 'white' };
  function transOf(o, defTr, defMs) {
    let tr = defTr, ms = defMs;
    for (const f of o.flags) if (TRANS[f]) tr = TRANS[f];
    if (o.kv.ms) ms = parseInt(o.kv.ms, 10);
    else if (o.kv.time) ms = parseInt(o.kv.time, 10);
    else if (o.pos.length) ms = o.pos[0];
    if (tr === 'cut') ms = 0;
    const wait = !(o.flags.has('nowait') || o.flags.has('待たない'));
    return { tr, ms, wait };
  }

  function compile(project, opt) {
    opt = opt || {};
    const S = project.settings || {};
    const R = makeResolver(project.assets || []);
    const errors = [], warnings = [];
    const ops = [];      // [{op, args, file, line}]
    const labels = {};   // name → op index
    const fixups = [];   // {opIndex, argIndex, label, file, line}
    const vars = new Map();
    const gallery = [], galIndex = new Map();
    const scenes = [];
    const used = new Set();
    const charsSeen = new Map(); // キャラ → 最後の x
    let cur = { file: '', line: 0 };

    const E = (m) => errors.push({ file: cur.file, line: cur.line, msg: m });
    const W = (m) => warnings.push({ file: cur.file, line: cur.line, msg: m });
    const emit = (op, ...args) => { ops.push({ op, args, file: cur.file, line: cur.line }); return ops.length - 1; };
    const varIndex = (name) => {
      name = name.replace(/^全体\./, 'g.');
      if (!vars.has(name)) vars.set(name, { i: vars.size, g: name.startsWith('g.') });
      return vars.get(name).i;
    };
    const jumpTo = (opIndex, argIndex, label) => {
      label = label.replace(/^[*＊]/, '');
      fixups.push({ opIndex, argIndex, label, file: cur.file, line: cur.line });
    };
    const galOf = (path) => {
      if (galIndex.has(path)) return galIndex.get(path);
      const nm = baseNoExt(path);
      const k = nm.lastIndexOf('_');
      const group = k > 0 ? nm.slice(0, k) : nm;
      galIndex.set(path, gallery.length);
      gallery.push({ path, group });
      return gallery.length - 1;
    };

    const files = project.files || [];
    const order = (S.order && S.order.length) ? S.order.filter(n => files.some(f => f.name === n)) : [];
    for (const f of files) if (!order.includes(f.name)) order.push(f.name);

    for (let fi = 0; fi < order.length; fi++) {
      const file = files.find(f => f.name === order[fi]);
      const lines = String(file.text || '').replace(/\r/g, '').split('\n');
      cur = { file: file.name, line: 0 };
      labels[baseNoExt(file.name)] = ops.length;
      const ifStack = []; // {endFix:[opIdx], nextFix: opIdx|null}
      let choice = null;   // 選択肢を集めている
      let pending = null;  // つづく文章
      let voiceNext = '';

      const flushChoice = () => {
        if (!choice) return;
        if (!choice.items.length) { E('選択肢が空'); choice = null; return; }
        const args = [String(choice.items.length)];
        for (const it of choice.items) args.push(it.text, '0', it.cond);
        const idx = ops.length;
        ops.push({ op: 'choice', args, file: choice.file, line: choice.line });
        choice.items.forEach((it, k) => fixups.push({ opIndex: idx, argIndex: 2 + k * 3, label: it.label, file: choice.file, line: it.line }));
        choice = null;
      };

      for (let li = 0; li <= lines.length; li++) {
        let raw = li < lines.length ? lines[li] : '';
        cur.line = li + 1;
        // 前の行のつづき
        if (pending) {
          pending.text += '\n' + raw.trim();
          if (/[\\＼]$/.test(pending.text)) { pending.text = pending.text.replace(/[\\＼]$/, ''); continue; }
          emitText(pending.text, pending.line);
          pending = null;
          continue;
        }
        if (li === lines.length) break;
        const line = raw.replace(/^[ \t　]+/, '').replace(/[ \t]+$/, '');
        if (!line) { flushChoice(); continue; }
        if (line.startsWith('#') || line.startsWith('//') || line.startsWith('＃')) continue;

        // 選択肢の項目
        if (choice && /^[-ー・]\s*/.test(line) && !/^ー+$/.test(line)) {
          const body = line.replace(/^[-ー・]\s*/, '');
          let cond = '';
          let m = body.match(/^(.*?)\s*\[(?:if|もし)\s+(.+)\]\s*$/);
          let rest = body;
          if (m) { rest = m[1]; cond = toRPN(m[2], varIndex, E); }
          const lm = rest.match(/^(.*?)\s*(?:->|→)?\s*[*＊](\S+)\s*$/);
          if (!lm) { E('選択肢には「- 文字 *ラベル」の形で書いてね'); continue; }
          choice.items.push({ text: lm[1].trim(), label: lm[2], cond, line: cur.line });
          continue;
        }
        flushChoice();

        // ラベル
        if (/^[*＊]/.test(line)) {
          const name = line.slice(1).trim().split(/\s/)[0];
          if (labels[name] !== undefined && labels[name] !== ops.length) W('ラベル *' + name + ' が2回ある');
          labels[name] = ops.length;
          continue;
        }

        // 命令
        if (/^[@＠]/.test(line)) {
          const parts = norm(line.slice(1)).trim().split(/\s+/);
          const cmdRaw = parts.shift();
          const cmd = ALIAS[cmdRaw] || ALIAS[cmdRaw.toLowerCase()];
          if (!cmd) { E('知らない命令 @' + cmdRaw); continue; }
          const o = parseOpts(parts.slice(1));
          switch (cmd) {
            case 'bg': case 'cg': {
              const nm = parts[0];
              let path = '';
              if (nm && nm !== 'none' && nm !== 'なし' && nm !== 'black' && nm !== '黒') {
                path = R.img(cmd === 'cg' ? 'cg' : 'bg', nm) || R.img(cmd === 'cg' ? 'bg' : 'cg', nm) || R.any(nm);
                if (!path) { E((cmd === 'cg' ? 'CG' : '背景') + 'の画像がない: ' + nm); path = ''; }
              }
              const t = transOf(o, 'fade', 600);
              if (path) used.add(path);
              if (t.tr === 'black' || t.tr === 'white') {
                const half = Math.max(1, Math.round(t.ms / 2));
                emit('fade', t.tr, String(half));
                emit(cmd, path, 'cut', '0', '1', ...(cmd === 'cg' && path ? [String(galOf(path))] : []));
                emit('fadein', String(half));
              } else if (cmd === 'cg' && path) emit('cg', path, t.tr, String(t.ms), t.wait ? '1' : '0', String(galOf(path)));
              else emit(cmd, path, t.tr, String(t.ms), t.wait ? '1' : '0');
              break;
            }
            case 'ch': {
              const ch = parts[0]; let ex = parts[1] || '';
              if (!ch) { E('@立ち絵 キャラ名 表情 位置'); break; }
              let x = -1, y = 100;
              let rest = parts.slice(2);
              if (ex && (POS[ex] !== undefined || TRANS[ex] || /^-?\d+$/.test(ex) || /[=:]/.test(ex))) { rest = parts.slice(1); ex = ''; }
              const oo = parseOpts(rest);
              for (const f of oo.flags) if (POS[f] !== undefined) x = POS[f];
              if (oo.kv.x) x = parseInt(oo.kv.x, 10);
              if (oo.kv.y) y = parseInt(oo.kv.y, 10);
              if (oo.kv.位置) x = POS[oo.kv.位置] !== undefined ? POS[oo.kv.位置] : parseInt(oo.kv.位置, 10);
              if (x < 0) x = charsSeen.has(ch) ? charsSeen.get(ch) : 50;
              charsSeen.set(ch, x);
              // 「位置の数」は ms とまぎれるので、数だけ書いたら時間
              const path = R.chara(ch, ex);
              if (!path) { E('立ち絵がない: ' + ch + (ex ? ' ' + ex : '') + ' (chara/' + ch + '/' + (ex || '…') + '.png)'); break; }
              used.add(path);
              const t = transOf(oo, 'fade', 300);
              emit('ch', ch, path, String(x), String(y), t.tr === 'black' || t.tr === 'white' ? 'fade' : t.tr, String(t.ms), t.wait ? '1' : '0');
              break;
            }
            case 'hide': {
              const nm = parts[0] && !['all', '全員', 'みんな'].includes(parts[0]) ? parts[0] : '*';
              const t = transOf(parseOpts(parts.slice(1)), 'fade', 300);
              if (nm === '*') charsSeen.clear(); else charsSeen.delete(nm);
              emit('chhide', nm, t.tr, String(t.ms), t.wait ? '1' : '0');
              break;
            }
            case 'bgm': {
              if (!parts[0] || ['stop', '止める', 'なし'].includes(parts[0])) {
                emit('bgmstop', String(parseInt(o.kv.fade || o.pos[0] || 1000, 10))); break;
              }
              const path = R.snd('bgm', parts[0]);
              if (!path) { E('BGM がない: ' + parts[0]); break; }
              used.add(path);
              emit('bgm', path, String(parseInt(o.kv.vol || o.kv.音量 || 100, 10)), String(parseInt(o.kv.fade || 0, 10)));
              break;
            }
            case 'bgmstop': emit('bgmstop', String(parseInt(o.kv.fade || parts[0] || 1000, 10))); break;
            case 'se': {
              const path = R.snd('se', parts[0]);
              if (!path) { E('効果音がない: ' + parts[0]); break; }
              used.add(path);
              emit('se', path, String(parseInt(o.kv.vol || o.kv.音量 || 100, 10)), o.flags.has('loop') || o.flags.has('ループ') ? '1' : '0');
              break;
            }
            case 'sestop': emit('sestop'); break;
            case 'voice': {
              const path = R.snd('voice', parts[0]);
              if (!path) { W('ボイスがない: ' + parts[0]); break; }
              used.add(path);
              voiceNext = path;
              break;
            }
            case 'wait': emit('wait', String(parseInt(parts[0] || 1000, 10))); break;
            case 'choice': choice = { items: [], file: cur.file, line: cur.line }; break;
            case 'jump': if (!parts[0]) { E('@jump *ラベル'); break; } jumpTo(emit('jump', '0'), 0, parts[0]); break;
            case 'call': if (!parts[0]) { E('@call *ラベル'); break; } jumpTo(emit('call', '0'), 0, parts[0]); break;
            case 'return': emit('ret'); break;
            case 'set': {
              const s = norm(line.slice(1)).replace(/^\S+\s+/, '');
              const m = s.match(/^(\S+?)\s*(\+=|-=|\*=|=)\s*(.+)$/);
              if (!m) { E('@set 名前 = 式'); break; }
              const vi = varIndex(m[1]);
              let rpn = toRPN(m[3], varIndex, E);
              if (m[2] !== '=') rpn = '$' + vi + ' ' + rpn + ' ' + m[2][0];
              emit('set', String(vi), rpn);
              break;
            }
            case 'if': {
              const s = norm(line.slice(1)).replace(/^\S+\s+/, '');
              const m = s.match(/^(.*?)\s+[*＊](\S+)\s*$/);
              if (m) { // 1行: もし〇〇なら *ラベル へ
                jumpTo(emit('if', toRPN(m[1], varIndex, E), '0'), 1, m[2]);
                break;
              }
              const idx = emit('if', '!(' + '' + ')', '0'); // 下で直す
              ops[idx].args[0] = toRPN('!(' + s + ')', varIndex, E);
              ifStack.push({ ends: [], next: idx });
              break;
            }
            case 'elif': case 'else': {
              const top = ifStack[ifStack.length - 1];
              if (!top) { E('@if がないのに @' + cmdRaw); break; }
              top.ends.push(emit('jump', '0'));
              if (top.next !== null) ops[top.next].args[1] = String(ops.length);
              top.next = null;
              if (cmd === 'elif') {
                const s = norm(line.slice(1)).replace(/^\S+\s+/, '');
                const idx = emit('if', toRPN('!(' + s + ')', varIndex, E), '0');
                top.next = idx;
              }
              break;
            }
            case 'endif': {
              const top = ifStack.pop();
              if (!top) { E('@if がないのに @endif'); break; }
              if (top.next !== null) ops[top.next].args[1] = String(ops.length);
              for (const j of top.ends) ops[j].args[0] = String(ops.length);
              break;
            }
            case 'fadeout': {
              let col = 'black', ms = 800;
              for (const p of parts) { if (/^\d+$/.test(p)) ms = parseInt(p, 10); else if (p === '白' || p === 'white') col = 'white'; else if (p === '黒' || p === 'black') col = 'black'; else if (p[0] === '#') col = p; }
              emit('fade', col, String(ms)); break;
            }
            case 'fadein': emit('fadein', String(parseInt(parts[0] || 800, 10))); break;
            case 'flash': {
              let col = 'white', ms = 300;
              for (const p of parts) { if (/^\d+$/.test(p)) ms = parseInt(p, 10); else if (p === '黒' || p === 'black') col = 'black'; else if (p[0] === '#') col = p; }
              emit('flash', col, String(ms)); break;
            }
            case 'shake': emit('shake', String(parseInt(parts[0] || 16, 10)), String(parseInt(parts[1] || 500, 10))); break;
            case 'window': emit('win', ['off', 'hide', '消す', 'なし', '0'].includes(parts[0]) ? '0' : '1'); break;
            case 'clear': charsSeen.clear(); emit('clear'); break;
            case 'msgclear': emit('msgclr'); break;
            case 'title': emit('title'); break;
            case 'end': emit('end'); break;
            case 'scene': {
              const nm = parts[0] || ('回想' + (scenes.length + 1));
              let th = parts[1] ? (R.img('cg', parts[1]) || R.img('bg', parts[1]) || '') : '';
              if (parts[1] && !th) W('回想のサムネがない: ' + parts[1]);
              const si = scenes.length;
              scenes.push({ name: nm, pc: ops.length, thumb: th, file: cur.file, line: cur.line });
              emit('scene', String(si));
              break;
            }
            case 'endscene': emit('endscene'); break;
            case 'unlock': {
              const path = R.img('cg', parts[0]);
              if (!path) { E('CG がない: ' + parts[0]); break; }
              used.add(path);
              emit('unlock', String(galOf(path)));
              break;
            }
            case 'waittrans': emit('waittr'); break;
          }
          continue;
        }

        // 文章
        if (/[\\＼]$/.test(line)) { pending = { text: line.replace(/[\\＼]$/, ''), line: cur.line }; continue; }
        emitText(line, cur.line);
      }
      if (pending) { emitText(pending.text, pending.line); pending = null; }
      flushChoice();
      if (ifStack.length) E('@if が @endif で閉じていない');

      function emitText(t, line) {
        const save = cur.line; cur.line = line;
        t = t.replace(/\[r\]/g, '\n');
        let name = '';
        let m = t.match(/^【([^】]+)】\s*(.*)$/s);
        if (m) { name = m[1]; t = m[2]; }
        else if ((m = t.match(/^([^「『（(\s]{1,16})([「『（(].*[」』）)])$/s))) { name = m[1]; t = m[2]; }
        else if ((m = t.match(/^([^:：\s]{1,16})[:：]\s*(.+)$/s))) { name = m[1]; t = m[2]; }
        emit('txt', name, t, voiceNext);
        voiceNext = '';
        cur.line = save;
      }
    }

    // ラベルの番号をうめる
    for (const fx of fixups) {
      const pc = labels[fx.label];
      if (pc === undefined) { errors.push({ file: fx.file, line: fx.line, msg: 'ラベルがない: *' + fx.label }); continue; }
      ops[fx.opIndex].args[fx.argIndex] = String(pc);
    }
    // 最後はタイトルへ
    ops.push({ op: 'title', args: [], file: '', line: 0 });

    let startPc = 0;
    // プレビュー: とちゅうから (その前の 背景・立ち絵・BGM を そろえてから)
    if (opt.startFile) {
      let target = ops.findIndex(o => o.file === opt.startFile && o.line >= (opt.startLine || 1));
      if (target < 0) target = ops.findIndex(o => o.file === opt.startFile);
      if (target >= 0) {
        const fileStart = ops.findIndex(o => o.file === opt.startFile);
        const pre = [];
        for (let i = fileStart; i < target; i++) {
          const o = ops[i];
          if (['bg', 'cg'].includes(o.op)) { pre.push({ op: o.op, args: [o.args[0], 'cut', '0', '1'] }); }
          else if (o.op === 'ch') { pre.push({ op: 'ch', args: [o.args[0], o.args[1], o.args[2], o.args[3], 'cut', '0', '1'] }); }
          else if (o.op === 'chhide') { pre.push({ op: 'chhide', args: [o.args[0], 'cut', '0', '1'] }); }
          else if (['bgm', 'bgmstop', 'clear', 'win', 'set'].includes(o.op)) pre.push({ op: o.op, args: o.args.slice() });
          else if (o.op === 'fade') pre.push({ op: 'fade', args: [o.args[0], '0'] });
          else if (o.op === 'fadein') pre.push({ op: 'fadein', args: ['0'] });
        }
        startPc = ops.length;
        for (const p of pre) ops.push({ op: p.op, args: p.args, file: '', line: 0 });
        ops.push({ op: 'jump', args: [String(target)], file: '', line: 0 });
      }
    }

    // 書き出し
    const out = ['NVS1'];
    out.push('title\t' + esc(S.title || 'ノベルゲーム'));
    out.push('screen\t' + (opt.width || S.width || 1280) + '\t' + (opt.height || S.height || 720));
    const setPaths = {};
    const setKeys = ['title_bg', 'title_logo', 'title_bgm', 'title_color', 'title_menu_x', 'title_hide_name', 'win_color', 'win_line', 'name_bg', 'name_color', 'text_color', 'msg_lines', 'win_always', 'cfg_se'];
    for (const k of setKeys) {
      let v = S[k];
      if (v === undefined || v === '' || v === null) continue;
      if (['title_bg', 'title_logo'].includes(k)) { const p = R.img('system', v) || R.img('bg', v) || R.any(v); if (!p) { warnings.push({ file: '設定', line: 0, msg: '画像がない: ' + v }); continue; } used.add(p); v = p; setPaths[k] = p; }
      if (['title_bgm', 'cfg_se'].includes(k)) { const p = R.snd(k === 'title_bgm' ? 'bgm' : 'se', v) || R.any(v); if (!p) { warnings.push({ file: '設定', line: 0, msg: '音がない: ' + v }); continue; } used.add(p); v = p; }
      out.push('set\t' + k + '\t' + esc(v));
    }
    for (const [name, v] of vars) out.push('var\t' + v.i + '\t' + esc(name) + '\t' + (v.g ? 'g' : 'l'));
    gallery.forEach(g => out.push('gal\t' + esc(g.path) + '\t' + esc(g.group)));
    scenes.forEach(s => { out.push('scene\t' + esc(s.name) + '\t' + s.pc + '\t' + esc(s.thumb || '')); if (s.thumb) used.add(s.thumb); });
    out.push('start\t' + startPc);
    out.push('ops\t' + ops.length);
    for (const o of ops) out.push([o.op, ...o.args.map(esc)].join('\t') + (o.line ? '\t@' + o.line : ''));
    const nvs = out.join('\n') + '\n';

    // 使っている字 (フォント用)
    const chars = new Set();
    const addChars = (s) => { for (const c of String(s)) chars.add(c); };
    for (const o of ops) if (o.op === 'txt' || o.op === 'choice') o.args.forEach(addChars);
    addChars(S.title || 'ノベルゲーム');
    scenes.forEach(s => addChars(s.name));

    return { nvs, setPaths, errors, warnings, map: ops.map(o => ({ file: o.file, line: o.line })), labels, chars, gallery, scenes, used, opCount: ops.length, startPc };
  }

  // エンジンの画面で使う字 (いつも入れる)
  const UI_TEXT = 'おまけエンディング音楽♪全画面テキスト はじめからつづきからギャラリー設定おわるゲームをおわりますか?タイトルにもどりますか?セーブロードバックログオートスキップタイトルへゲームにもどるもどるはいいいえ上書きしますか?ロードしますか?データなし―文字の速さオートの速さBGM効果音ボイスウィンドウのこさ未読もスキップフルスクリーンONOFFCG回想この場面を回想しますか?？まだ何もありませんメニューQセーブQロードログ▶◀声SKIPAUTOエラーノベルゲームgame.nvsが読めない形がちがうfont.nvf/0123456789:「」、。…！？ー～・ 　()（）ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz!?.,-+*=#%&\'"_';

  const api = { compile, UI_TEXT, tokenize, toRPN };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NVCompiler = api;
})(this);
