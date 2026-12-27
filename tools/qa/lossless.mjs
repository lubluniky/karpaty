#!/usr/bin/env node
/**
 * Проверка оптимизаций без потерь качества и раскладки бюджетов (forge-2-neon).
 *
 * Режимы (с Mini автоматически уезжает на общую RTX PRO 6000 через tools/qa/gpu.sh; --local — запуск здесь):
 *   node tools/qa/lossless.mjs budget    --out out/lossless/budget [--dpr 2]
 *     Раскладка «часть / сейчас / потолок / чья» по GAME.md и docs/client.md
 *     (вызовы, треугольники, VRAM с разбивкой, программы) по главным сценам.
 *   node tools/qa/lossless.mjs calibrate --out out/lossless/cal [--dpr 2]
 *     Два запуска без правок: измеряет шум измерения и задаёт порог SSIM/блоков.
 *   node tools/qa/lossless.mjs baseline  --out out/lossless/base [--preset core|game|all] [--dpr 2]
 *   node tools/qa/lossless.mjs verify    --base out/lossless/base --out out/lossless/fix1 [--noise out/lossless/cal/noise.json]
 *   --as <имя> — своя папка на карте: два прогона с одним именем стирают друг друга. --preset edge — границы комнат и гаснущие лучи.
 *   node tools/qa/lossless.mjs compare   --base out/lossless/base --after out/lossless/fix1 [--noise out/lossless/cal/noise.json]
 *
 * Остановленное время и закреплённые точки совместимы с tools/qa/page.mjs от forge-2-qa.
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, normalize, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { deflateSync, inflateSync } from 'node:zlib';

const root = resolve(dirname(new URL(import.meta.url).pathname), '../..');
const argv = process.argv.slice(2);
const cmd = argv[0] && !argv[0].startsWith('-') ? argv[0] : 'help';
const flag = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv[i + 1]; };
const has = (n) => argv.includes(`--${n}`);

const GAME_URL = 'index.html?auto=1&fake=1&spot=wagon&speed=12&n=3';

const PRESETS = {
  game: {
    cab: { page: GAME_URL, kind: 'game', at: { s: 180, v: 12, frame: 1, x: 0.55, z: -2.2, yaw: 0, pitch: -3 }, steps: 45, label: 'M1: кабина' },
    torch: { page: GAME_URL, kind: 'game', at: { s: 120, frame: 0, off: 9, yaw: 40, pitch: -2, held: 2 }, steps: 45, label: 'M1: лес с фонарём' },
    wagon: { page: GAME_URL, kind: 'game', at: { s: 620, v: 12, frame: 2, x: 0, z: -2.6, yaw: 0, pitch: -4, held: 4 }, steps: 45, label: 'M1: вагон' },
  },
  core: {
    cab: { page: 'sandbox/sky.html?view=cab&w=fog&still=1&t=3&n=6', kind: 'sky', steps: 0, label: 'Воздух: кабина (туман + луч + тени)' },
    forest: { page: 'sandbox/sky.html?view=torch&w=rain&still=1&t=3&n=6', kind: 'sky', steps: 0, label: 'Воздух: лес с фонарём (дождь + луч)' },
    wagon: { page: 'sandbox/engine.html?view=car&still=1', kind: 'engine', steps: 20, label: 'Движок: вагон (запечка + комнаты + рука)' },
    eng_cab: { page: 'sandbox/engine.html?view=cab&still=1', kind: 'engine', steps: 20, label: 'Движок: кабина (лучи в тумане)' },
    glass_wagon: { page: 'sandbox/glass.html?view=seat&rain=0.6&steam=0.3&dirt=0.5&t=20&face=1', kind: 'glass', steps: 0, label: 'Стекло вагона (капли + пар + отражение)' },
    land_cab: { page: 'sandbox/land.html?at=s:100&torch=0&head=1', kind: 'land', steps: 5, label: 'Земля + путь: кабина s=100' },
  },
  motion: {
    ride_origin: {
      page: 'sandbox/engine.html?view=cab&ride=1&still=1', kind: 'engine', steps: 10,
      motion: { frames: 6, stepFrames: 60 },
      label: 'Движение 14 м/с: сдвиг начала координат (64 м)',
    },
    m1_ride: {
      page: GAME_URL, kind: 'game', at: { s: 120, v: 14, frame: 1, x: 0.55, z: -2.2, yaw: 0, pitch: -3 }, steps: 30,
      motion: { frames: 6, stepFrames: 60 },
      label: 'M1 движение 14 м/с: кабина (6 с = 84 м)',
    },
  },
};
// Границы: порог комнаты у двери, окно в упор, вплотную к вагону снаружи, лучи гаснут и разгораются. Каждый шаг path — своя камера.
const IN = { frame: 2, s: 620, v: 12, x: 0, pitch: -3 };
PRESETS.edge = {
  door: { page: GAME_URL, kind: 'game', at: { ...IN, z: 3.9, yaw: 0 }, steps: 45, label: 'Порог вагона', motion: { stepFrames: 3 },
    path: [4.3, 4.37, 4.39, 4.6, 5.1].flatMap((z) => [{ ...IN, z, yaw: 0 }, { ...IN, z, yaw: 180 }]) },
  window: { page: GAME_URL, kind: 'game', at: { ...IN, x: 0.6, z: 1, yaw: 90, held: 2 }, steps: 45, label: 'Окна в упор', motion: { stepFrames: 3 },
    path: [{ ...IN, x: 1.03, z: 1, yaw: 90 }, { ...IN, x: 1.03, z: 2, yaw: 20 }, { ...IN, x: -1.03, z: 0, yaw: -90 }, { ...IN, x: -1.03, z: -2, yaw: -170 },
      ...[{ x: 0.93, z: -1.1, yaw: 80 }, { x: 0, z: -3.2, yaw: 180 }, { x: 0, z: -1.05, yaw: 0, pitch: 5 }].map((o) => ({ ...IN, frame: 1, pitch: 0, ...o }))] },
  hull: { page: GAME_URL, kind: 'game', at: { s: 620, frame: 0, near: 607, off: 1.7, yaw: -90, held: 2 }, steps: 45, label: 'Вплотную к вагону снаружи', motion: { stepFrames: 3 },
    path: [{ off: 1.62, yaw: 0 }, { off: 1.62, yaw: 180 }, { off: -1.62, yaw: 90 }, { off: 3, yaw: -90 }, { off: 6, yaw: -120, near: 612 }].map((o) => ({ s: 620, frame: 0, near: 607, ...o })) },
  beams: { page: GAME_URL, kind: 'game', at: { s: 120, frame: 0, near: 128, off: 2.5, yaw: 0, held: 2 }, steps: 45, label: 'Лучи гаснут и горят', motion: { stepFrames: 1 },
    path: [{ act: 13, n: 1 }, { n: 6 }, { n: 6 }, { n: 6 }, { train: 0, n: 1 }, { n: 8 }, { n: 8 }, { n: 20 }, { act: 13, train: 2, n: 1 }, { n: 6 }, { n: 30 }] },
};
PRESETS.all = { ...PRESETS.edge, ...PRESETS.game, ...PRESETS.core, ...PRESETS.motion };

// -------------------- Чистый PNG декодер / энкодер --------------------
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1); t[i] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function decodePng(buf) {
  let off = 8, w = 0, h = 0, bit = 0, ct = 0; const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off), type = buf.toString('ascii', off + 4, off + 8), data = buf.subarray(off + 8, off + 8 + len);
    off += 12 + len;
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); bit = data[8]; ct = data[9]; }
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
  }
  if (bit !== 8 || (ct !== 2 && ct !== 6)) throw new Error(`PNG формат не поддержан: bit=${bit} colorType=${ct}`);
  const bpp = ct === 6 ? 4 : 3, stride = w * bpp, raw = inflateSync(Buffer.concat(idat)), out = new Uint8Array(w * h * 3);
  const prev = new Uint8Array(stride), cur = new Uint8Array(stride);
  for (let y = 0; y < h; y++) {
    const row = y * (stride + 1), ft = raw[row];
    for (let i = 0; i < stride; i++) {
      const x = raw[row + 1 + i], a = i >= bpp ? cur[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
      let v = x;
      if (ft === 1) v = (x + a) & 0xff;
      else if (ft === 2) v = (x + b) & 0xff;
      else if (ft === 3) v = (x + ((a + b) >> 1)) & 0xff;
      else if (ft === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = (x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 0xff; }
      cur[i] = v;
    }
    const base = y * w * 3;
    if (bpp === 4) for (let x = 0, s = 0, d = base; x < w; x++, s += 4, d += 3) { out[d] = cur[s]; out[d + 1] = cur[s + 1]; out[d + 2] = cur[s + 2]; }
    else out.set(cur, base);
    prev.set(cur);
  }
  return { width: w, height: h, rgb: out };
}
function encodePngRgb(w, h, rgb) {
  const stride = w * 3, raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (stride + 1)] = 0; Buffer.from(rgb.buffer, rgb.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1); }
  const chunk = (type, data) => {
    const b = Buffer.alloc(12 + data.length); b.writeUInt32BE(data.length, 0); b.write(type, 4, 4, 'ascii'); data.copy(b, 8);
    b.writeUInt32BE(crc32(b.subarray(4, 8 + data.length)), 8 + data.length); return b;
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 3 })), chunk('IEND', Buffer.alloc(0))]);
}

function compareImages(a, b, diffOutPath = null) {
  if (a.width !== b.width || a.height !== b.height) throw new Error(`Разные размеры: ${a.width}x${a.height} vs ${b.width}x${b.height}`);
  const w = a.width, h = a.height, A = a.rgb, B = b.rgb, n = w * h;
  let maxDiff = 0, sumDiff = 0, changed1 = 0, changed2 = 0;
  const diffRgb = diffOutPath ? new Uint8Array(n * 3) : null;
  for (let i = 0, p = 0; i < n; i++, p += 3) {
    const dr = Math.abs(A[p] - B[p]), dg = Math.abs(A[p + 1] - B[p + 1]), db = Math.abs(A[p + 2] - B[p + 2]);
    const m = dr > dg ? (dr > db ? dr : db) : (dg > db ? dg : db);
    if (m > maxDiff) maxDiff = m;
    sumDiff += dr + dg + db;
    if (m > 0) changed1++;
    if (m > 1) changed2++;
    if (diffRgb) { diffRgb[p] = Math.min(255, dr * 16); diffRgb[p + 1] = Math.min(255, dg * 16); diffRgb[p + 2] = Math.min(255, db * 16); }
  }
  if (diffRgb && maxDiff > 0) { mkdirSync(dirname(diffOutPath), { recursive: true }); writeFileSync(diffOutPath, encodePngRgb(w, h, diffRgb)); }

  const C1 = 6.5025, C2 = 58.5225, BSIZE = 8;
  let sumY = 0, sumRgb = 0, minBlock = 1, blocks = 0;
  const bxEnd = Math.floor(w / BSIZE) * BSIZE, byEnd = Math.floor(h / BSIZE) * BSIZE;
  for (let by = 0; by < byEnd; by += BSIZE) {
    for (let bx = 0; bx < bxEnd; bx += BSIZE) {
      let sAY = 0, sBY = 0, sAY2 = 0, sBY2 = 0, sABY = 0;
      let sAR = 0, sBR = 0, sAR2 = 0, sBR2 = 0, sABR = 0;
      let sAG = 0, sBG = 0, sAG2 = 0, sBG2 = 0, sABG = 0;
      let sAB = 0, sBB = 0, sAB2 = 0, sBB2 = 0, sABB = 0;
      for (let dy = 0; dy < BSIZE; dy++) {
        let p = ((by + dy) * w + bx) * 3;
        for (let dx = 0; dx < BSIZE; dx++, p += 3) {
          const ar = A[p], ag = A[p + 1], ab = A[p + 2], br = B[p], bg = B[p + 1], bb = B[p + 2];
          const ay = 0.2126 * ar + 0.7152 * ag + 0.0722 * ab, by_ = 0.2126 * br + 0.7152 * bg + 0.0722 * bb;
          sAY += ay; sBY += by_; sAY2 += ay * ay; sBY2 += by_ * by_; sABY += ay * by_;
          sAR += ar; sBR += br; sAR2 += ar * ar; sBR2 += br * br; sABR += ar * br;
          sAG += ag; sBG += bg; sAG2 += ag * ag; sBG2 += bg * bg; sABG += ag * bg;
          sAB += ab; sBB += bb; sAB2 += ab * ab; sBB2 += bb * bb; sABB += ab * bb;
        }
      }
      const ssim = (sa, sb, sa2, sb2, sab) => {
        const ma = sa / 64, mb = sb / 64, va = Math.max(0, sa2 / 64 - ma * ma), vb = Math.max(0, sb2 / 64 - mb * mb), cov = sab / 64 - ma * mb;
        return ((2 * ma * mb + C1) * (2 * cov + C2)) / ((ma * ma + mb * mb + C1) * (va + vb + C2));
      };
      const yS = ssim(sAY, sBY, sAY2, sBY2, sABY);
      const rgbMin = Math.min(ssim(sAR, sBR, sAR2, sBR2, sABR), ssim(sAG, sBG, sAG2, sBG2, sABG), ssim(sAB, sBB, sAB2, sBB2, sABB));
      sumY += yS; sumRgb += rgbMin;
      const bMin = Math.min(yS, rgbMin);
      if (bMin < minBlock) minBlock = bMin;
      blocks++;
    }
  }
  return {
    ssim: Number((sumY / blocks).toFixed(6)),
    ssimRgbMin: Number((sumRgb / blocks).toFixed(6)),
    minBlockSsim: Number(minBlock.toFixed(6)),
    maxDiff,
    meanDiff: Number((sumDiff / (n * 3)).toFixed(5)),
    changedPct: Number(((changed1 / n) * 100).toFixed(4)),
    changedGt1Pct: Number(((changed2 / n) * 100).toFixed(4)),
  };
}

// -------------------- Встроенные хуки в браузер (заморозка + VRAM + учёт вызовов по частям) --------------------
function freezeHook({ seed }) {
  let s = seed >>> 0, V = 1000, q = [], id = 0, held = false, booked = false;
  globalThis.__karpatyRealNow = performance.now.bind(performance);
  Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const D = Date, T = Date.UTC(2026, 11, 27, 3, 33);
  performance.now = () => V;
  globalThis.Date = new Proxy(D, { construct: (_, a) => (a.length ? new D(...a) : new D(T + V)), get: (_, k) => (k === 'now' ? () => T + V : D[k]) });
  const raf = globalThis.requestAnimationFrame.bind(globalThis);
  const run = () => { V += 1000 / 60; const a = q; q = []; for (const e of a) if (e.f) { try { e.f(V); } catch (x) { console.error(x); } } };
  const book = () => { if (!booked && !held) { booked = true; raf(() => { booked = false; if (held) return; run(); if (q.length) book(); }); } };
  let all = [];
  globalThis.requestAnimationFrame = (f) => { const e = { id: ++id, f }; q.push(e); all = q; book(); return e.id; };
  globalThis.cancelAnimationFrame = (i) => { for (const e of [...q, ...all]) if (e.id === i) e.f = null; };
  new MutationObserver(() => { if (document.documentElement?.dataset.ready === '1') held = true; }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-ready'] });
  globalThis.karpatyStep = (n = 1) => { held = true; for (let i = 0; i < n; i++) run(); };
  globalThis.karpatyRawRaf = raf;
}

function vramHook() {
  const P = WebGL2RenderingContext.prototype, G = WebGL2RenderingContext;
  const out = { tex: 0, buf: 0, rb: 0, textures: 0, buffers: 0, items: [] };
  const BPP = { [G.R8]: 1, [G.RG8]: 2, [G.R16F]: 2, [G.RGB565]: 2, [G.DEPTH_COMPONENT16]: 2, [G.RG16F]: 4, [G.R11F_G11F_B10F]: 4, [G.RGBA16F]: 8, [G.RGB16F]: 8, [G.RG32F]: 8, [G.RGBA32F]: 16, [G.RGB32F]: 16, [G.RGBA32UI]: 16, [G.RGBA32I]: 16, [G.DEPTH32F_STENCIL8]: 8, [G.LUMINANCE]: 1, [G.ALPHA]: 1 };
  const ASTC = [[4, 4], [5, 4], [5, 5], [6, 5], [6, 6], [8, 5], [8, 6], [8, 8], [10, 5], [10, 6], [10, 8], [10, 10], [12, 10], [12, 12]];
  const FMT_NAME = { [G.R11F_G11F_B10F]: 'R11G11B10F', [G.RGBA16F]: 'RGBA16F', [G.RGBA8]: 'RGBA8', [G.SRGB8_ALPHA8]: 'SRGB8A8', [G.RGBA]: 'RGBA', [G.RG8]: 'RG8', [G.RG16F]: 'RG16F', [G.R32F]: 'R32F', [G.R8]: 'R8', [G.DEPTH_COMPONENT24]: 'D24', [G.DEPTH_COMPONENT32F]: 'D32F', [G.DEPTH24_STENCIL8]: 'D24S8', [G.DEPTH_COMPONENT16]: 'D16', 0x8e8c: 'BC7', 0x8e8d: 'BC7sRGB', 0x93b0: 'ASTC4x4', 0x93b4: 'ASTC6x6', 0x9274: 'ETC2', 0x9278: 'ETC2A' };
  const block = (f) => {
    const a = f >= 0x93d0 ? f - 0x93d0 : f - 0x93b0; if (a >= 0 && a < 14 && f >= 0x93b0) return [ASTC[a][0], ASTC[a][1], 16];
    if (f === 0x83f0 || f === 0x83f1 || f === 0x8c4c || f === 0x8c4d || f === 0x9270 || f === 0x9271 || (f >= 0x9274 && f <= 0x9277) || f === 0x8d64) return [4, 4, 8];
    if ((f >= 0x83f2 && f <= 0x83f3) || (f >= 0x8c4e && f <= 0x8c4f) || (f >= 0x8e8c && f <= 0x8e8f) || f === 0x9272 || f === 0x9273 || f === 0x9278 || f === 0x9279) return [4, 4, 16];
    return null;
  };
  const size = (f, w, h) => { const b = block(f); return b ? Math.ceil(w / b[0]) * Math.ceil(h / b[1]) * b[2] : w * h * (BPP[f] ?? 4); };
  const chain = (f, w, h, levels, d = 1, flat = true) => { let s = 0; for (let i = 0; i < levels; i++) s += size(f, Math.max(1, w >> i), Math.max(1, h >> i)) * (flat ? d : Math.max(1, d >> i)); return s; };
  const tex = new Map(), texMeta = new Map(), one = new Map(), oneMeta = new Map();
  const bound = (gl, t) => gl.getParameter(t === gl.TEXTURE_2D ? gl.TEXTURE_BINDING_2D : t === gl.TEXTURE_3D ? gl.TEXTURE_BINDING_3D : t === gl.TEXTURE_2D_ARRAY ? gl.TEXTURE_BINDING_2D_ARRAY : gl.TEXTURE_BINDING_CUBE_MAP);
  const put = (gl, t, key, n, desc) => { const o = bound(gl, t); if (!o) return; let m = tex.get(o); if (!m) { tex.set(o, (m = new Map())); out.textures++; } out.tex += n - (m.get(key) ?? 0); m.set(key, n); if (desc) texMeta.set(o, desc); };
  const wrap = (name, after) => { const old = P[name]; P[name] = function (...a) { const r = old.apply(this, a); try { after(this, a); } catch {} return r; }; };
  wrap('texStorage2D', (gl, [t, levels, f, w, h]) => put(gl, t, 'all', chain(f, w, h, levels) * (t === gl.TEXTURE_CUBE_MAP ? 6 : 1), `tex2D ${w}x${h} ${FMT_NAME[f] ?? '0x' + f.toString(16)} L${levels}${t === gl.TEXTURE_CUBE_MAP ? 'x6' : ''}`));
  wrap('texStorage3D', (gl, [t, levels, f, w, h, d]) => put(gl, t, 'all', chain(f, w, h, levels, d, t !== gl.TEXTURE_3D), `texArr ${w}x${h}x${d} ${FMT_NAME[f] ?? '0x' + f.toString(16)} L${levels}`));
  wrap('texImage2D', (gl, a) => { const src = a.length < 9 ? a[5] : null, w = src ? src.videoWidth ?? src.naturalWidth ?? src.width : a[3], h = src ? src.videoHeight ?? src.naturalHeight ?? src.height : a[4]; const wide = (a.length < 9 ? a[4] : a[7]) === gl.HALF_FLOAT && a[2] === gl.RGBA ? 2 : 1; put(gl, a[0], `${a[0]}:${a[1]}`, size(a[2], w, h) * wide, a[1] === 0 ? `tex2D ${w}x${h} ${FMT_NAME[a[2]] ?? '0x' + a[2].toString(16)}${wide > 1 ? '16F' : ''}` : null); });
  wrap('texImage3D', (gl, a) => put(gl, a[0], `${a[0]}:${a[1]}`, size(a[2], a[3], a[4]) * a[5], a[1] === 0 ? `tex3D ${a[3]}x${a[4]}x${a[5]} ${FMT_NAME[a[2]] ?? '0x' + a[2].toString(16)}` : null));
  wrap('compressedTexImage2D', (gl, a) => put(gl, a[0], `${a[0]}:${a[1]}`, size(a[2], a[3], a[4]), a[1] === 0 ? `ctex ${a[3]}x${a[4]} ${FMT_NAME[a[2]] ?? '0x' + a[2].toString(16)}` : null));
  wrap('generateMipmap', (gl, [t]) => { const m = tex.get(bound(gl, t)); if (!m || m.has('all')) return; let base = 0; for (const [k, n] of m) if (k.endsWith(':0')) base += n; put(gl, t, 'mips', base / 3, null); });
  wrap('bufferData', (gl, [t, d]) => { const o = gl.getParameter(t === gl.ELEMENT_ARRAY_BUFFER ? gl.ELEMENT_ARRAY_BUFFER_BINDING : t === gl.UNIFORM_BUFFER ? gl.UNIFORM_BUFFER_BINDING : gl.ARRAY_BUFFER_BINDING); if (!o) return; const n = typeof d === 'number' ? d : (d?.byteLength ?? 0), was = one.get(o); if (was === undefined) out.buffers++; out.buf += n - (was ?? 0); one.set(o, n); if (n > 256 * 1024) oneMeta.set(o, `buf ${(n / 1048576).toFixed(2)}MB`); });
  const rb = (gl, n, desc) => { const o = gl.getParameter(gl.RENDERBUFFER_BINDING); if (!o) return; out.rb += n - (one.get(o) ?? 0); one.set(o, n); oneMeta.set(o, desc); };
  wrap('renderbufferStorage', (gl, [, f, w, h]) => rb(gl, size(f, w, h), `rb ${w}x${h} ${FMT_NAME[f] ?? '0x' + f.toString(16)}`));
  wrap('renderbufferStorageMultisample', (gl, [, s, f, w, h]) => rb(gl, size(f, w, h) * Math.max(1, s), `rbMS${s} ${w}x${h} ${FMT_NAME[f] ?? '0x' + f.toString(16)}`));
  wrap('deleteTexture', (_gl, [o]) => { const m = tex.get(o); if (!m) return; for (const n of m.values()) out.tex -= n; tex.delete(o); texMeta.delete(o); out.textures--; });
  wrap('deleteBuffer', (_gl, [o]) => { const n = one.get(o); if (n === undefined) return; out.buf -= n; one.delete(o); oneMeta.delete(o); out.buffers--; });
  wrap('deleteRenderbuffer', (_gl, [o]) => { const n = one.get(o); if (n === undefined) return; out.rb -= n; one.delete(o); oneMeta.delete(o); });
  globalThis.karpatyVram = out;
  globalThis.karpatyVramTop = () => {
    const list = [];
    for (const [o, m] of tex) { let s = 0; for (const v of m.values()) s += v; list.push({ kind: 'tex', mb: Math.round(s / 104857.6) / 10, desc: texMeta.get(o) ?? 'tex' }); }
    for (const [o, s] of one) if (oneMeta.has(o)) list.push({ kind: 'rb/buf', mb: Math.round(s / 104857.6) / 10, desc: oneMeta.get(o) });
    return list.sort((a, b) => b.mb - a.mb).slice(0, 12);
  };
}

function putHook() {
  globalThis.karpatyPut = (o) => {
      const a = globalThis.karpaty, step = globalThis.karpatyStep;
      const t = a.net.state.train, h = a.game.hero, w = a.world;
      t.s = o.s; t.v = o.v ?? 0; t.drive = t.v ? 100 : 0; t.brake = 0; step(3);
      if (o.held !== undefined && a.net.state.self.held !== o.held) a.net.act({ do: 7, n: o.held - 1 });
      if (o.frame) h.place(o.frame, o.x, 1.05, o.z, (o.yaw ?? 0) / 57.29578, a.net.state.frames, w);
      else { const r = { x: 0, y: 0, z: 0, yaw: 0 }; const m = o.point ? w.point(o.point) : (w.railAt(o.near ?? o.s, r), r); const off = o.off ?? 0; h.place(0, m.x + Math.cos(m.yaw ?? 0) * off, 0, m.z - Math.sin(m.yaw ?? 0) * off, (m.yaw ?? 0) + (o.yaw ?? 0) / 57.29578, a.net.state.frames, w); }
      h.pitch = (o.pitch ?? 0) / 57.29578;
  };
}

// -------------------- Сервер статики --------------------
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.ktx2': 'application/octet-stream', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4' };
async function serve(dist = join(root, 'dist')) {
  const srv = createServer((q, s) => {
    if (q.url === '/favicon.ico') { s.writeHead(204).end(); return; }
    const f = join(dist, normalize(decodeURIComponent(q.url.split('?')[0])));
    if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) { s.writeHead(404).end(); return; }
    s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream', 'content-length': statSync(f).size });
    createReadStream(f).pipe(s);
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  return { url: `http://127.0.0.1:${srv.address().port}/`, close: () => srv.close() };
}

function pickScenes() {
  const preset = flag('preset', 'core');
  const pool = PRESETS[preset];
  if (!pool) { console.error(`Нет набора --preset ${preset}. Доступны: ${Object.keys(PRESETS).join(', ')}`); process.exit(2); }
  const only = flag('only')?.split(',').filter(Boolean);
  if (only) {
    const bad = only.filter((k) => !pool[k]);
    if (bad.length) { console.error(`Нет сцен: ${bad.join(', ')}. Есть: ${Object.keys(pool).join(', ')}`); process.exit(2); }
    return Object.fromEntries(only.map((k) => [k, pool[k]]));
  }
  return pool;
}

/** Раскладывает один кадр на вызовы и треугольники по каждому мешу и 5 частям из docs/client.md. */
async function profileFrameParts(p, kind) {
  return p.evaluate(([scKind]) => {
    const a = globalThis.karpaty, e = a?.engine, scene = e?.scene ?? a?.scene, gl = e?.renderer?.getContext?.() ?? a?.gl?.getContext?.();
    if (!scene || !gl) return null;
    const fullW = gl.drawingBufferWidth, fullH = gl.drawingBufferHeight;
    let curTag = 'post', curPass = 'post', active = true;
    const byObj = new Map();
    const record = (mode, count, inst) => {
      if (!active) return;
      const tris = mode === 4 ? (count / 3) * inst : mode === 5 ? Math.max(0, count - 2) * inst : 0;
      const vp = gl.getParameter(gl.VIEWPORT);
      let tag = curTag, pass = curPass;
      if (tag === 'post') {
        if (vp[2] <= Math.ceil(fullW / 3)) { tag = 'air (1/4)'; pass = 'air'; }
        else if (vp[2] <= Math.ceil(fullW * 0.6)) { tag = 'post:glow (1/2)'; pass = 'post'; }
        else { tag = 'post:film (1x)'; pass = 'post'; }
      }
      const key = `${pass}|${tag}`;
      let rec = byObj.get(key);
      if (!rec) byObj.set(key, (rec = { pass, tag, calls: 0, tris: 0 }));
      rec.calls++; rec.tris += Math.round(tris);
    };
    const orig = {
      de: gl.drawElements.bind(gl), da: gl.drawArrays.bind(gl),
      dei: gl.drawElementsInstanced.bind(gl), dai: gl.drawArraysInstanced.bind(gl),
    };
    gl.drawElements = (m, c, t, o) => { record(m, c, 1); return orig.de(m, c, t, o); };
    gl.drawArrays = (m, f, c) => { record(m, c, 1); return orig.da(m, f, c); };
    gl.drawElementsInstanced = (m, c, t, o, i) => { record(m, c, i); return orig.dei(m, c, t, o, i); };
    gl.drawArraysInstanced = (m, f, c, i) => { record(m, c, i); return orig.dai(m, f, c, i); };

    const saved = [];
    const pathOf = (o) => {
      const parts = [];
      for (let x = o; x && x !== scene; x = x.parent) if (x.name) parts.push(x.name);
      const mat = Array.isArray(o.material) ? o.material[0] : o.material;
      const mn = mat?.name || '';
      const base = parts.reverse().join('/') || mn || o.geometry?.type || 'mesh';
      return mn && !base.includes(mn) ? `${base}[${mn}]` : base;
    };
    scene.traverse((o) => {
      if (!o.isMesh && !o.isPoints && !o.isLine) return;
      const tag = pathOf(o);
      const bR = o.onBeforeRender, aR = o.onAfterRender, bS = o.onBeforeShadow, aS = o.onAfterShadow;
      saved.push([o, bR, aR, bS, aS]);
      o.onBeforeRender = function (...args) { curPass = 'main'; curTag = tag; return bR?.apply(this, args); };
      o.onAfterRender = function (...args) { const r = aR?.apply(this, args); curPass = 'post'; curTag = 'post'; return r; };
      o.onBeforeShadow = function (...args) { curPass = 'shadow'; curTag = tag; return bS?.apply(this, args); };
      o.onAfterShadow = function (...args) { const r = aS?.apply(this, args); curPass = 'post'; curTag = 'post'; return r; };
    });

    try {
      if (scKind === 'k1' && a?.frame) a.frame();
      else if (scKind === 'glass' && a?.draw) a.draw();
      else if (e?.frame) e.frame(0);
      else globalThis.karpatyStep?.(1);
    } finally {
      active = false;
      gl.drawElements = orig.de; gl.drawArrays = orig.da; gl.drawElementsInstanced = orig.dei; gl.drawArraysInstanced = orig.dai;
      for (const [o, bR, aR, bS, aS] of saved) { o.onBeforeRender = bR; o.onAfterRender = aR; o.onBeforeShadow = bS; o.onAfterShadow = aS; }
    }

    const items = [...byObj.values()].sort((x, y) => y.tris - x.tris || y.calls - x.calls);
    const classify = (it) => {
      const s = it.tag.toLowerCase();
      if (it.pass === 'post' || s.startsWith('post:')) return 'post';
      if (it.pass === 'air' || /(^|\/)(sky|stars|rain|snow|motes|leaves|air|glass|drizzle|needles)(\b|\[|\/)/.test(s)) return 'air';
      if (/(terrain|track|ground|rail|tie|ballast|sleeper|land|pole)/.test(s)) return 'land';
      if (/(spruce|sapling|rock|log|fallen|fern|timber|stump|deadwood|ели|подлесок|flora|forest|bark|twigs|fir|bush|needle)/.test(s)) return 'flora';
      return 'train_actors';
    };
    const buckets = {
      land: { name: 'Земля и путь', owner: 'forge-2-land / forge-2-track', limCalls: 25, limTris: 80000, calls: 0, tris: 0, shadowCalls: 0, shadowTris: 0 },
      flora: { name: 'Лес', owner: 'forge-2-flora', limCalls: 50, limTris: 180000, calls: 0, tris: 0, shadowCalls: 0, shadowTris: 0 },
      air: { name: 'Воздух и погода', owner: 'forge-2-sky / forge-2-glass', limCalls: 12, limTris: 15000, calls: 0, tris: 0, shadowCalls: 0, shadowTris: 0 },
      train_actors: { name: 'Поезд, руки, люди, монстры', owner: 'montage / forge-2-play', limCalls: 45, limTris: 110000, calls: 0, tris: 0, shadowCalls: 0, shadowTris: 0 },
      post: { name: 'Обработка и запас', owner: 'forge-2-look / forge-2-engine', limCalls: 18, limTris: 15000, calls: 0, tris: 0, shadowCalls: 0, shadowTris: 0 },
    };
    for (const it of items) {
      const b = buckets[classify(it)];
      b.calls += it.calls; b.tris += it.tris;
      if (it.pass === 'shadow') { b.shadowCalls += it.calls; b.shadowTris += it.tris; }
    }
    return { buckets, top: items.slice(0, 18), many: [...items].sort((x, y) => y.calls - x.calls).slice(0, 10), vramTop: globalThis.karpatyVramTop?.() ?? [] };
  }, [kind]);
}

async function openAndSettle(browser, baseUrl, sc, { width, height, dpr, seed }) {
  const p = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: dpr });
  const errors = [];
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await p.addInitScript(freezeHook, { seed });
  await p.addInitScript(vramHook);
  await p.addInitScript(putHook);

  const u = new URL(sc.page, baseUrl);
  if (!u.searchParams.has('q')) u.searchParams.set('q', 'high');
  if (!u.searchParams.has('dpr')) u.searchParams.set('dpr', String(dpr));
  await p.goto(u.href);
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 120000, polling: 50 });

  await p.evaluate(([cfg]) => {
    const a = globalThis.karpaty, e = a?.engine, step = globalThis.karpatyStep;
    const ui = document.getElementById('ui'); if (ui) ui.style.visibility = 'hidden';
    const say = document.getElementById('say'); if (say) say.style.visibility = 'hidden';
    if (cfg.kind === 'game' && cfg.at && a?.game) {
      globalThis.karpatyPut(cfg.at);
      step(cfg.steps || 45);
    } else if (cfg.kind === 'engine' && e?.frame) {
      // Доводим плавное разгорание ламп (0.35 с) и envDip до 1.0, затем фиксируем точное время кадра
      e.stop();
      for (let i = 0; i < 45; i++) e.frame(1 / 60);
      e.time = 2.0; e.frame(0);
    } else if (cfg.kind === 'glass' && a?.draw) {
      a.draw(); a.gl?.getContext?.().finish();
    } else if (cfg.steps > 0) {
      step(cfg.steps);
    }
    const gl = e?.renderer?.getContext?.() ?? a?.gl?.getContext?.();
    if (gl) gl.finish();
  }, [sc]);
  return { p, errors };
}

async function readMeta(p) {
  return p.evaluate(() => {
    const a = globalThis.karpaty, e = a?.engine, gl = e?.renderer?.getContext?.() ?? a?.gl?.getContext?.() ?? null;
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
    const card = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : 'unknown';
    const info = e?.renderer?.info ?? a?.gl?.info;
    const own = e?.stats ?? {};
    const v = globalThis.karpatyVram ?? { tex: 0, buf: 0, rb: 0, textures: 0, buffers: 0 };
    const backBuf = gl ? gl.drawingBufferWidth * gl.drawingBufferHeight * 8 : 0;
    return {
      card,
      width: gl?.drawingBufferWidth ?? 0,
      height: gl?.drawingBufferHeight ?? 0,
      calls: own.calls || info?.render?.calls || 0,
      tris: own.tris || info?.render?.triangles || 0,
      programs: own.programs || info?.programs?.length || 0,
      geometries: info?.memory?.geometries ?? 0,
      textures: info?.memory?.textures ?? v.textures,
      vramMb: Math.round(((v.tex + v.buf + v.rb + backBuf) / 1048576) * 10) / 10,
      texMb: Math.round((v.tex / 1048576) * 10) / 10,
      rbMb: Math.round((v.rb / 1048576) * 10) / 10,
      bufMb: Math.round(((v.buf + backBuf) / 1048576) * 10) / 10,
      hasTimerQuery: !!(gl && gl.getExtension('EXT_disjoint_timer_query_webgl2')),
    };
  });
}

// -------------------- Режим budget: раскладка по 3 главным местам --------------------
async function runBudgetLocal(outDir) {
  const size = flag('size', '1194x834'), dpr = Number(flag('dpr', '2')), seed = Number(flag('seed', '333'));
  const [width, height] = size.split('x').map(Number);
  mkdirSync(outDir, { recursive: true });

  // Сцены: лес (forge/forest), кабина (forge/look), вагон (forge/cabin если собран), и M1 (наш dist)
  const targets = [
    { id: 'forest_k1', dist: '/root/shots/w/forest/dist', page: 'sandbox/forest.html?view=edge', kind: 'forest', steps: 0, label: 'K1 «лес» (forge/forest)' },
    { id: 'cab_k1', dist: '/root/shots/w/look/dist', page: 'sandbox/k1.html', kind: 'k1', steps: 0, label: 'K1 «кабина» (forge/look)' },
    { id: 'wagon_k1', dist: '/root/shots/w/cabin/dist', page: 'sandbox/wagon.html', kind: 'wagon', steps: 0, label: 'K1 «вагон» (forge/cabin)' },
    { id: 'm1_cab', dist: join(root, 'dist'), ...PRESETS.game.cab },
    { id: 'm1_torch', dist: join(root, 'dist'), ...PRESETS.game.torch },
    { id: 'm1_wagon', dist: join(root, 'dist'), ...PRESETS.game.wagon },
  ].filter((t) => existsSync(join(t.dist, t.page.split('?')[0])));

  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] });
  const out = { createdAt: new Date().toISOString(), size, dpr, scenes: {} };

  try {
    for (const t of targets) {
      const srv = await serve(t.dist);
      try {
        const { p, errors } = await openAndSettle(browser, srv.url, t, { width, height, dpr, seed });
        const meta = await readMeta(p);
        const breakdown = await profileFrameParts(p, t.kind);
        out.scenes[t.id] = { label: t.label, page: t.page, ...meta, breakdown, errors: [...new Set(errors)] };
        await p.close();
      } catch (err) {
        out.scenes[t.id] = { label: t.label, page: t.page, error: String(err).slice(0, 300) };
      } finally {
        srv.close();
      }
    }
  } finally {
    await browser.close();
  }

  writeFileSync(join(outDir, 'budget.json'), JSON.stringify(out, null, 2) + '\n');
  for (const [id, s] of Object.entries(out.scenes)) {
    if (s.error) { console.log(`\n[${id}] ОШИБКА: ${s.error}`); continue; }
    console.log(`\n=== ${s.label} (${s.width}×${s.height}) ===`);
    console.log(`ИТОГО: вызовы ${s.calls}/150, треуг. ${s.tris}/400000, VRAM ${s.vramMb}/250 МБ (tex ${s.texMb}, rb ${s.rbMb}, buf+fb ${s.bufMb}), шейдеры ${s.programs}`);
    if (s.breakdown) {
      console.log('Часть                      | Выз. (потолок) | Треуг. (потолок)    | Тени (выз/тр)  | Чья');
      console.log('---------------------------|----------------|---------------------|----------------|---------------------------');
      for (const b of Object.values(s.breakdown.buckets)) {
        const cFlag = b.calls > b.limCalls ? ' !' : '';
        const tFlag = b.tris > b.limTris ? ' !' : '';
        console.log(`${b.name.padEnd(26)} | ${`${b.calls}/${b.limCalls}${cFlag}`.padEnd(14)} | ${`${b.tris}/${b.limTris}${tFlag}`.padEnd(19)} | ${`${b.shadowCalls}/${b.shadowTris}`.padEnd(14)} | ${b.owner}`);
      }
      console.log('Топ мешей:', s.breakdown.top.slice(0, 8).map((x) => `${x.tag}(${x.pass}):${x.calls}c/${Math.round(x.tris / 1000)}k`).join(', '));
      console.log('Топ по вызовам:', s.breakdown.many.map((x) => `${x.tag}(${x.pass}):${x.calls}c`).join(', '));
      console.log('Топ VRAM:', s.breakdown.vramTop.slice(0, 6).map((x) => `${x.desc}=${x.mb}MB`).join(', '));
    }
    if (s.errors.length) console.log('Ошибки консоли:', s.errors.join(' | '));
  }
}

// -------------------- Локальный capture --------------------
async function runCaptureLocal(outDir) {
  const scenes = pickScenes();
  const size = flag('size', '1194x834'), dpr = Number(flag('dpr', '2')), seed = Number(flag('seed', '333'));
  const seriesCount = Math.max(3, Number(flag('series', '3'))), framesPerSeries = Math.max(10, Number(flag('frames', '25')));
  const skipTiming = has('no-timing');
  const [width, height] = size.split('x').map(Number);

  mkdirSync(join(outDir, 'shots'), { recursive: true });
  const srv = await serve();
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] });

  let rendererInfo = '';
  const results = {};
  const tStart = Date.now();

  try {
    // Последовательно в одном браузере: исключает гонки GPU между вкладками и даёт 100% воспроизводимость + чистые таймеры
    for (const [name, sc] of Object.entries(scenes)) {
      const { p, errors } = await openAndSettle(browser, srv.url, sc, { width, height, dpr, seed });
      const shotRel = `shots/${name}.png`;
      await p.screenshot({ path: join(outDir, shotRel), animations: 'disabled' });
      const meta = await readMeta(p);
      if (!rendererInfo && meta.card) rendererInfo = meta.card;

      let motion = null;
      if (sc.motion) {
        motion = { frames: [] };
        for (let k = 0; k < (sc.path?.length ?? sc.motion.frames); k++) {
          const stepInfo = await p.evaluate(([cfg, k]) => {
            const a = globalThis.karpaty, e = a?.engine, now = globalThis.__karpatyRealNow;
            const t0 = now();
            const o = cfg.path?.[k], n = o?.n ?? cfg.motion.stepFrames ?? 30;
            if (o?.act) a.net.act({ do: o.act });
            if (o?.train !== undefined) a.net.state.train.flags = (a.net.state.train.flags & ~2) | o.train; // прожектор
            if (o?.frame !== undefined) globalThis.karpatyPut(o);
            if (cfg.kind === 'engine' && e?.frame) { for (let i = 0; i < n; i++) e.frame(1 / 60); }
            else globalThis.karpatyStep(n);
            const jsMs = now() - t0;
            const gl = e?.renderer?.getContext?.() ?? a?.gl?.getContext?.(); if (gl) gl.finish();
            const own = e?.stats ?? {};
            return { jsMs: Number(jsMs.toFixed(3)), calls: own.calls ?? 0, tris: own.tris ?? 0 };
          }, [sc, k]);
          const fRel = `shots/${name}_m${k}.png`;
          await p.screenshot({ path: join(outDir, fRel), animations: 'disabled' });
          motion.frames.push({ shot: fRel, ...stepInfo });
        }
      }

      let timing = null;
      if (!skipTiming && !sc.motion) {
        timing = await p.evaluate(async ([kind, S, F]) => {
          const a = globalThis.karpaty, e = a?.engine, now = globalThis.__karpatyRealNow;
          const gl = e?.renderer?.getContext?.() ?? a?.gl?.getContext?.() ?? null;
          const ext = gl?.getExtension('EXT_disjoint_timer_query_webgl2') ?? null;
          const runFrame = () => {
            if (kind === 'glass' && a?.draw) { a.step?.(1 / 60); a.draw(); }
            else if (e?.frame) { e.frame(1 / 60); }
            else { globalThis.karpatyStep(1); }
          };
          for (let i = 0; i < 8; i++) runFrame();
          if (gl) gl.finish();
          const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
          const med = (arr) => { if (!arr.length) return 0; const b = [...arr].sort((x, y) => x - y), m = b.length >> 1; return b.length & 1 ? b[m] : (b[m - 1] + b[m]) / 2; };
          const qtl = (arr, q) => { if (!arr.length) return 0; const b = [...arr].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(b.length * q))]; };

          const seriesGpu = [], seriesJs = [], seriesWall = [], allJs = [], allGpu = [];
          for (let s = 0; s < S; s++) {
            await sleep(40);
            const jsArr = [], gpuArr = [], wallArr = [], queries = [];
            if (ext) gl.getParameter(ext.GPU_DISJOINT_EXT);
            for (let f = 0; f < F; f++) {
              const q = ext ? gl.createQuery() : null;
              const w0 = now();
              if (q) gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
              const t0 = now();
              runFrame();
              const js = now() - t0;
              if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); queries.push(q); }
              else if (gl) gl.finish();
              const wall = now() - w0;
              jsArr.push(js); wallArr.push(wall);
              if ((f & 3) === 3) await new Promise((r) => globalThis.karpatyRawRaf(r));
            }
            if (ext && queries.length) {
              const deadline = now() + 3000;
              while (now() < deadline) {
                if (gl.getQueryParameter(queries[queries.length - 1], gl.QUERY_RESULT_AVAILABLE)) break;
                await sleep(4);
              }
              const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
              for (const q of queries) {
                if (!disjoint && gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) gpuArr.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
                gl.deleteQuery(q);
              }
            }
            seriesJs.push(Number(med(jsArr).toFixed(4)));
            seriesWall.push(Number(med(wallArr).toFixed(4)));
            if (gpuArr.length) seriesGpu.push(Number(med(gpuArr).toFixed(4)));
            allJs.push(...jsArr); allGpu.push(...gpuArr);
          }
          return {
            method: seriesGpu.length ? 'EXT_disjoint_timer_query_webgl2' : 'gl.finish-wall',
            series: S, framesPerSeries: F,
            gpuMs: Number(med(seriesGpu.length ? seriesGpu : seriesWall).toFixed(4)),
            gpuP95Ms: Number(qtl(allGpu.length ? allGpu : seriesWall, 0.95).toFixed(4)),
            gpuSeries: seriesGpu.length ? seriesGpu : seriesWall,
            jsMs: Number(med(seriesJs).toFixed(4)),
            jsP99Ms: Number(qtl(allJs, 0.99).toFixed(4)),
            jsSeries: seriesJs,
          };
        }, [sc.kind, seriesCount, framesPerSeries]);
      }

      await p.close();
      results[name] = { name, label: sc.label, page: sc.page, shot: shotRel, ...meta, timing, motion, errors: [...new Set(errors)] };
    }
  } finally {
    await browser.close();
    srv.close();
  }

  const commit = flag('commit') || spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  const report = {
    createdAt: new Date().toISOString(),
    commit,
    renderer: rendererInfo,
    note: 'Скорость на RTX PRO 6000 не равна iPad M2 / iPhone Air (Apple TBDR): до живых устройств судим по потолкам GAME.md (150 вызовов, 400 тыс. треуг., 250 МБ VRAM, 3/5 мс JS) и долям docs/client.md.',
    size, dpr, seed, seriesCount, framesPerSeries,
    elapsedSec: Number(((Date.now() - tStart) / 1000).toFixed(1)),
    scenes: results,
  };
  writeFileSync(join(outDir, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  printCaptureSummary(report);
  const allErrs = Object.values(results).flatMap((r) => r.errors.map((e) => `${r.name}: ${e}`));
  if (allErrs.length) { console.error('\nОшибки консоли:\n' + allErrs.join('\n')); if (allErrs.some((e) => !/404/.test(e))) process.exit(1); }
}

function printCaptureSummary(report) {
  console.log(`\n=== Замер (${report.commit || 'worktree'}) | ${report.size}@${report.dpr}x | ${report.elapsedSec}s ===`);
  console.log(`GPU: ${report.renderer}`);
  console.log(`Примечание: ${report.note}\n`);
  console.log('Сцена         | Выз. |  Треуг. | Шейд. | VRAM МБ | JS мс (p99)     | GPU мс (RTX, 3 серии)');
  console.log('--------------|------|---------|-------|---------|-----------------|-----------------------');
  for (const r of Object.values(report.scenes)) {
    const js = r.timing ? `${r.timing.jsMs.toFixed(2)} (${r.timing.jsP99Ms.toFixed(2)})` : '—';
    const gpu = r.timing ? `${r.timing.gpuMs.toFixed(3)} [${r.timing.gpuSeries.map((x) => x.toFixed(2)).join(', ')}]` : (r.motion ? `motion ×${r.motion.frames.length}` : '—');
    console.log(`${r.name.padEnd(13)} | ${String(r.calls).padStart(4)} | ${String(r.tris).padStart(7)} | ${String(r.programs).padStart(5)} | ${r.vramMb.toFixed(1).padStart(7)} | ${js.padEnd(15)} | ${gpu}`);
  }
}

function runOnGpu(subCmd, subArgs, localDestDir) {
  const remoteSub = 'out/lossless-run';
  const commit = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  const dirty = spawnSync('git', ['status', '--porcelain'], { cwd: root, encoding: 'utf8' }).stdout.trim() ? '+' : '';
  const allArgs = [...subArgs, '--commit', `${commit}${dirty}`];
  const quoted = allArgs.map((a) => `'${String(a).replace(/'/g, `'\\''`)}'`).join(' ');
  const runCmd = `node tools/qa/lossless.mjs ${subCmd} --local --out ${remoteSub} ${quoted}`;
  const res = spawnSync('bash', ['tools/qa/gpu.sh', flag('as', 'neon'), '--run', runCmd], { cwd: root, stdio: 'inherit' });
  if (res.status !== 0) process.exit(res.status ?? 1);
  const src = join(root, remoteSub);
  if (resolve(src) !== resolve(localDestDir)) {
    rmSync(localDestDir, { recursive: true, force: true });
    mkdirSync(dirname(localDestDir), { recursive: true });
    const cp = spawnSync('cp', ['-R', src, localDestDir], { stdio: 'inherit' });
    if (cp.status !== 0) process.exit(cp.status ?? 1);
  }
}

function runCompare(baseDir, afterDir, noisePath) {
  const base = JSON.parse(readFileSync(join(baseDir, 'report.json'), 'utf8'));
  const after = JSON.parse(readFileSync(join(afterDir, 'report.json'), 'utf8'));
  const noise = noisePath && existsSync(noisePath) ? JSON.parse(readFileSync(noisePath, 'utf8')) : null;
  const minSsimLimit = noise ? noise.threshold.minSsim : 0.9998;
  const minBlockLimit = noise ? noise.threshold.minBlockSsim : 0.995;
  const maxMeanDiffLimit = noise ? noise.threshold.maxMeanDiff : 0.05;

  const rows = [];
  let failed = 0;
  for (const name of Object.keys(after.scenes)) {
    const b = base.scenes[name], a = after.scenes[name];
    if (!b) continue;
    const imgA = decodePng(readFileSync(join(baseDir, b.shot)));
    const imgB = decodePng(readFileSync(join(afterDir, a.shot)));
    const diff = compareImages(imgA, imgB, join(afterDir, 'diff', `${name}.png`));

    let motionWorst = null;
    if (b.motion && a.motion) {
      const mDiffs = [];
      for (let i = 0; i < Math.min(b.motion.frames.length, a.motion.frames.length); i++) {
        const ma = decodePng(readFileSync(join(baseDir, b.motion.frames[i].shot)));
        const mb = decodePng(readFileSync(join(afterDir, a.motion.frames[i].shot)));
        mDiffs.push(compareImages(ma, mb, join(afterDir, 'diff', `${name}_m${i}.png`)));
      }
      motionWorst = {
        ssim: Math.min(...mDiffs.map((x) => x.ssim)),
        minBlockSsim: Math.min(...mDiffs.map((x) => x.minBlockSsim)),
        maxDiff: Math.max(...mDiffs.map((x) => x.maxDiff)),
        meanDiff: Math.max(...mDiffs.map((x) => x.meanDiff)),
      };
    }

    const sNoise = noise?.scenes?.[name];
    const sMinSsim = sNoise ? Math.min(0.9999, Math.max(0.999, sNoise.ssim - Math.max(0.0001, (1 - sNoise.ssim) * 2))) : minSsimLimit;
    const sMinBlock = sNoise ? Math.min(0.998, Math.max(0.4, sNoise.minBlockSsim - Math.max(0.002, (1 - sNoise.minBlockSsim) * 2))) : minBlockLimit;
    const sMaxMean = sNoise ? Math.max(0.05, sNoise.meanDiff * 2 + 0.02) : maxMeanDiffLimit;

    const effSsim = motionWorst ? Math.min(diff.ssim, motionWorst.ssim) : diff.ssim;
    const effBlock = motionWorst ? Math.min(diff.minBlockSsim, motionWorst.minBlockSsim) : diff.minBlockSsim;
    const effMean = motionWorst ? Math.max(diff.meanDiff, motionWorst.meanDiff) : diff.meanDiff;
    // Провал — только новые ошибки: заготовок, которых ещё нет в main, не хватает и «до», и «после».
    const fresh = a.errors.filter((e) => !b.errors.includes(e)); if (fresh.length) console.error(`${name}: новые ошибки консоли: ${fresh.slice(0, 5).join(' | ')}`);
    const ok = effSsim >= sMinSsim && effBlock >= sMinBlock && effMean <= sMaxMean && !fresh.length;
    if (!ok) failed++;

    const pct = (oldV, newV) => (oldV > 0 ? Number((((newV - oldV) / oldV) * 100).toFixed(1)) : 0);
    rows.push({
      name, ok, diff, motionWorst,
      calls: [b.calls, a.calls], tris: [b.tris, a.tris], programs: [b.programs, a.programs], vramMb: [b.vramMb, a.vramMb],
      jsMs: b.timing && a.timing ? [b.timing.jsMs, a.timing.jsMs, pct(b.timing.jsMs, a.timing.jsMs)] : null,
      gpuMs: b.timing && a.timing ? [b.timing.gpuMs, a.timing.gpuMs, pct(b.timing.gpuMs, a.timing.gpuMs)] : null,
    });
  }

  const summary = {
    baseCommit: base.commit, afterCommit: after.commit, renderer: after.renderer,
    thresholds: { minSsim: minSsimLimit, minBlockSsim: minBlockLimit, maxMeanDiff: maxMeanDiffLimit, fromNoise: Boolean(noise) },
    passed: failed === 0, rows,
  };
  writeFileSync(join(afterDir, 'compare.json'), JSON.stringify(summary, null, 2) + '\n');

  console.log(`\n=== Сравнение: ${base.commit} → ${after.commit} (${after.renderer}) ===`);
  console.log(`Порог без потерь: SSIM >= ${minSsimLimit}, minBlock >= ${minBlockLimit}, meanDiff <= ${maxMeanDiffLimit}${noise ? ' (из калибровки шума)' : ''}\n`);
  console.log('Сцена         | Выз.      | Треуг.          | VRAM МБ      | JS мс            | GPU мс (RTX)       | SSIM     | minBlk   | maxΔ | Итог');
  console.log('--------------|-----------|-----------------|--------------|------------------|--------------------|----------|----------|------|-----');
  for (const r of rows) {
    const f2 = (p) => (p[0] === p[1] ? `${p[1]}` : `${p[0]}→${p[1]}`);
    const js = r.jsMs ? `${r.jsMs[0].toFixed(2)}→${r.jsMs[1].toFixed(2)} (${r.jsMs[2] >= 0 ? '+' : ''}${r.jsMs[2]}%)` : '—';
    const gpu = r.gpuMs ? `${r.gpuMs[0].toFixed(3)}→${r.gpuMs[1].toFixed(3)} (${r.gpuMs[2] >= 0 ? '+' : ''}${r.gpuMs[2]}%)` : '—';
    console.log(`${r.name.padEnd(13)} | ${f2(r.calls).padEnd(9)} | ${f2(r.tris).padEnd(15)} | ${`${r.vramMb[0]}→${r.vramMb[1]}`.padEnd(12)} | ${js.padEnd(16)} | ${gpu.padEnd(18)} | ${r.diff.ssim.toFixed(6)} | ${r.diff.minBlockSsim.toFixed(6)} | ${String(r.diff.maxDiff).padStart(4)} | ${r.ok ? 'OK' : 'FAIL'}`);
  }
  console.log(`\nПримечание: ${after.note}`);
  if (failed) { console.error(`\nПровал без потерь: ${failed} сцен(ы) выше порога.`); process.exit(1); }
  console.log('\nВсе сцены прошли порог без потерь качества.');
}

function forwardCaptureFlags() {
  const pass = [];
  for (const k of ['dpr', 'size', 'only', 'preset', 'seed', 'series', 'frames']) {
    const v = flag(k); if (v !== undefined) pass.push(`--${k}`, v);
  }
  if (has('no-timing')) pass.push('--no-timing');
  return pass;
}

if (cmd === 'help' || has('help')) {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').match(/\/\*\*[\s\S]*?\*\//)[0]);
  process.exit(0);
}
if (cmd === 'budget') {
  const out = resolve(root, flag('out', 'out/lossless/budget'));
  if (has('local')) await runBudgetLocal(out);
  else runOnGpu('budget', forwardCaptureFlags(), out);
} else if (cmd === 'capture' || cmd === 'baseline') {
  const out = resolve(root, flag('out', cmd === 'baseline' ? 'out/lossless/base' : 'out/lossless/run'));
  if (has('local')) await runCaptureLocal(out);
  else runOnGpu('capture', forwardCaptureFlags(), out);
} else if (cmd === 'calibrate') {
  const out = resolve(root, flag('out', 'out/lossless/cal'));
  const run1 = join(out, 'run1'), run2 = join(out, 'run2');
  const fwd = [...forwardCaptureFlags(), '--no-timing'];
  if (has('local')) {
    await runCaptureLocal(run1); await runCaptureLocal(run2);
  } else {
    const commit = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
    const quoted = [...fwd, '--commit', commit].map((a) => `'${String(a).replace(/'/g, `'\\''`)}'`).join(' ');
    const cmdLine = `node tools/qa/lossless.mjs capture --local --out out/lossless-cal/run1 ${quoted} && node tools/qa/lossless.mjs capture --local --out out/lossless-cal/run2 ${quoted}`;
    const res = spawnSync('bash', ['tools/qa/gpu.sh', flag('as', 'neon'), '--run', cmdLine], { cwd: root, stdio: 'inherit' });
    if (res.status !== 0) process.exit(res.status ?? 1);
    rmSync(out, { recursive: true, force: true }); mkdirSync(dirname(out), { recursive: true });
    spawnSync('cp', ['-R', join(root, 'out/lossless-cal'), out], { stdio: 'inherit' });
  }
  const r1 = JSON.parse(readFileSync(join(run1, 'report.json'), 'utf8'));
  const r2 = JSON.parse(readFileSync(join(run2, 'report.json'), 'utf8'));
  const scenes = {}; let worstSsim = 1, worstBlock = 1, worstMaxDiff = 0, worstMeanDiff = 0;
  for (const name of Object.keys(r1.scenes)) {
    const d = compareImages(decodePng(readFileSync(join(run1, r1.scenes[name].shot))), decodePng(readFileSync(join(run2, r2.scenes[name].shot))));
    scenes[name] = d;
    if (d.ssim < worstSsim) worstSsim = d.ssim;
    if (d.minBlockSsim < worstBlock) worstBlock = d.minBlockSsim;
    if (d.maxDiff > worstMaxDiff) worstMaxDiff = d.maxDiff;
    if (d.meanDiff > worstMeanDiff) worstMeanDiff = d.meanDiff;
  }
  const noise = {
    createdAt: new Date().toISOString(), commit: r1.commit, renderer: r1.renderer,
    measuredNoise: { worstSsim, worstBlockSsim: worstBlock, worstMaxDiff, worstMeanDiff },
    threshold: {
      minSsim: Number(Math.min(0.9999, Math.max(0.999, worstSsim - Math.max(0.0001, (1 - worstSsim) * 2))).toFixed(6)),
      minBlockSsim: Number(Math.min(0.998, Math.max(0.99, worstBlock - Math.max(0.002, (1 - worstBlock) * 2))).toFixed(6)),
      maxMeanDiff: Number(Math.max(0.05, worstMeanDiff * 2 + 0.02).toFixed(4)),
    },
    scenes,
  };
  writeFileSync(join(out, 'noise.json'), JSON.stringify(noise, null, 2) + '\n');
  console.log('\n=== Калибровка шума измерения (два запуска без правок) ===');
  console.log(`Шум: worstSSIM=${worstSsim}, worstBlock=${worstBlock}, maxDiff=${worstMaxDiff}/255, meanDiff=${worstMeanDiff}`);
  console.log(`Порог без потерь: minSsim=${noise.threshold.minSsim}, minBlockSsim=${noise.threshold.minBlockSsim}, maxMeanDiff=${noise.threshold.maxMeanDiff}`);
} else if (cmd === 'compare') {
  runCompare(resolve(root, flag('base', 'out/lossless/base')), resolve(root, flag('after', 'out/lossless/after')), flag('noise') ? resolve(root, flag('noise')) : join(root, 'out/lossless/cal/noise.json'));
} else if (cmd === 'verify') {
  const base = resolve(root, flag('base', 'out/lossless/base')), out = resolve(root, flag('out', 'out/lossless/after'));
  const noise = flag('noise') ? resolve(root, flag('noise')) : join(root, 'out/lossless/cal/noise.json');
  if (has('local')) await runCaptureLocal(out);
  else runOnGpu('capture', forwardCaptureFlags(), out);
  runCompare(base, out, noise);
} else {
  console.error(`Неизвестная команда: ${cmd}. Справка: node tools/qa/lossless.mjs --help`);
  process.exit(2);
}
