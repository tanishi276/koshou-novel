/* audio.js - 音の変換 (ブラウザの中で)。WAV (IMA ADPCM) を作る・MP3 の形を調べる */
(function (root) {
  'use strict';
  const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
  const IDX = [-1, -1, -1, -1, 2, 4, 6, 8, -1, -1, -1, -1, 2, 4, 6, 8];

  /* 音のファイル → 指定の周波数・チャンネル数の Float32Array[] */
  async function decode(bytes, rate, channels) {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    let buf;
    try { buf = await new Promise((res, rej) => { const p = ac.decodeAudioData(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), res, rej); if (p && p.then) p.then(res, rej); }); }
    finally { try { ac.close(); } catch (e) { } }
    const len = Math.max(1, Math.ceil(buf.duration * rate));
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const oc = new OAC(channels, len, rate);
    const src = oc.createBufferSource(); src.buffer = buf; src.connect(oc.destination); src.start();
    const r = await oc.startRendering();
    const out = [];
    for (let c = 0; c < channels; c++) out.push(r.getChannelData(Math.min(c, r.numberOfChannels - 1)));
    return out;
  }

  /* IMA ADPCM の WAV を作る */
  function adpcmWav(chs, rate) {
    const ch = chs.length, n = chs[0].length;
    const block = 512 * ch, spb = (block - 4 * ch) * 2 / ch + 1;
    const nb = Math.ceil(n / spb);
    const data = new Uint8Array(nb * block);
    const pred = new Array(ch).fill(0), idx = new Array(ch).fill(0);
    const s16 = (c, i) => { const v = i < n ? chs[c][i] : 0; return Math.max(-32768, Math.min(32767, Math.round(v * 32767))); };
    for (let b = 0; b < nb; b++) {
      const base = b * block, s0 = b * spb;
      for (let c = 0; c < ch; c++) {
        pred[c] = s16(c, s0);
        data[base + c * 4] = pred[c] & 255; data[base + c * 4 + 1] = (pred[c] >> 8) & 255; data[base + c * 4 + 2] = idx[c]; data[base + c * 4 + 3] = 0;
      }
      let p = base + 4 * ch, si = s0 + 1;
      while (p + 4 * ch <= base + block) {
        for (let c = 0; c < ch; c++) {
          for (let k = 0; k < 8; k++) {
            const want = s16(c, si + k);
            let diff = want - pred[c], stp = STEP[idx[c]], nib = 0;
            if (diff < 0) { nib = 8; diff = -diff; }
            let dq = stp >> 3;
            if (diff >= stp) { nib |= 4; diff -= stp; dq += stp; }
            if (diff >= stp >> 1) { nib |= 2; diff -= stp >> 1; dq += stp >> 1; }
            if (diff >= stp >> 2) { nib |= 1; dq += stp >> 2; }
            pred[c] += (nib & 8) ? -dq : dq;
            if (pred[c] > 32767) pred[c] = 32767; if (pred[c] < -32768) pred[c] = -32768;
            idx[c] += IDX[nib]; if (idx[c] < 0) idx[c] = 0; if (idx[c] > 88) idx[c] = 88;
            const o = p + c * 4 + (k >> 1);
            if (k & 1) data[o] |= nib << 4; else data[o] = nib;
          }
        }
        p += 4 * ch; si += 8;
      }
    }
    const hdr = new DataView(new ArrayBuffer(60));
    const w4 = (o, s) => { for (let i = 0; i < 4; i++) hdr.setUint8(o + i, s.charCodeAt(i)); };
    w4(0, 'RIFF'); hdr.setUint32(4, 52 + data.length, true); w4(8, 'WAVE');
    w4(12, 'fmt '); hdr.setUint32(16, 20, true); hdr.setUint16(20, 0x11, true); hdr.setUint16(22, ch, true);
    hdr.setUint32(24, rate, true); hdr.setUint32(28, Math.round(rate * block / spb), true); hdr.setUint16(32, block, true);
    hdr.setUint16(34, 4, true); hdr.setUint16(36, 2, true); hdr.setUint16(38, spb, true);
    w4(40, 'fact'); hdr.setUint32(44, 4, true); hdr.setUint32(48, n, true);
    w4(52, 'data'); hdr.setUint32(56, data.length, true);
    const out = new Uint8Array(60 + data.length);
    out.set(new Uint8Array(hdr.buffer), 0); out.set(data, 60);
    return out;
  }

  /* MP3 の最初のフレームの周波数 (わからなければ 0) */
  function mp3Rate(u8) {
    let p = 0;
    if (u8[0] === 0x49 && u8[1] === 0x44 && u8[2] === 0x33) p = 10 + ((u8[6] & 0x7F) << 21 | (u8[7] & 0x7F) << 14 | (u8[8] & 0x7F) << 7 | (u8[9] & 0x7F));
    for (let i = p; i < Math.min(u8.length - 4, p + 65536); i++) {
      if (u8[i] === 0xFF && (u8[i + 1] & 0xE0) === 0xE0) {
        const ver = (u8[i + 1] >> 3) & 3, layer = (u8[i + 1] >> 1) & 3, sr = (u8[i + 2] >> 2) & 3;
        if (layer !== 1 || sr === 3 || ver === 1) continue;
        const base = [44100, 48000, 32000][sr];
        return ver === 3 ? base : ver === 2 ? base / 2 : base / 4;
      }
    }
    return 0;
  }

  async function toWav(bytes, rate, channels) { return adpcmWav(await decode(bytes, rate, channels), rate); }
  root.NVAudio = { decode, adpcmWav, mp3Rate, toWav };
})(this);
