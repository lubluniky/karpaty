// Сканы CC0 → массивы текстур KTX2 для игры. Наборы — tools/tex/sets.mjs, почему такие кодировки — docs/textures.md.
//   node tools/tex/pack.mjs ground     минута на Mini: ставить нечего, картинки читает magick (или sharp, если он есть), кодировщик — готовый wasm
//   node tools/tex/pack.mjs --cut surf-deep   убрать из готовых файлов слои, которых нет в keep набора. Без пережатия: оставшиеся те же байт в байт
//   node tools/tex/pack.mjs --docs     таблицы весов и лицензий из assets/textures/*.json (можно на маке, ничего не ставит)
// --out ПАПКА — положить не в assets/textures. Кодировщик и сканы кэшируются в /cache/tex или $TMPDIR/karpaty-tex.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { SETS } from './sets.mjs';

const root = new URL('../../', import.meta.url).pathname, KEEP = existsSync('/cache') ? '/cache/tex' : join(tmpdir(), 'karpaty-tex'), UA = { 'user-agent': 'asset-fetch/1.0' }, sh = promisify(execFile);

// ————— кодировщик
export const encoder = () => grab(`https://raw.githubusercontent.com/BinomialLLC/basis_universal/v2_50/bin/basisu_st.wasm`, join(KEEP, 'basisu_st-2.50.wasm'));

// ————— сканы
const grab = async (url, file) => { if (!existsSync(file)) { const r = await fetch(url, { headers: UA }); if (!r.ok) throw new Error(`${url}: ${r.status}`); mkdirSync(dirname(file), { recursive: true }); const t = `${file}.${process.pid}`; writeFileSync(t, Buffer.from(await r.arrayBuffer())); renameSync(t, file); } return file; };
async function scan(src, size) {
  const [kind, id] = src.split(':'), res = size > 1024 ? '2k' : '1k', at = (n) => join(KEEP, 'scans', `${id}-${res}-${n}`);
  if (kind === 'ph') {
    const f = JSON.parse(readFileSync(await grab(`https://api.polyhaven.com/files/${id}`, at('files.json')))), who = JSON.parse(readFileSync(await grab(`https://api.polyhaven.com/info/${id}`, at('info.json'))));
    const get = async (k, n) => (f[k]?.[res]?.jpg ? grab(f[k][res].jpg.url, at(n)) : null), [c, n, h, ao, rough, metal] = await Promise.all([get(['Diffuse', 'diffuse', 'Color', 'col_1'].find((k) => f[k]), 'c.jpg'), get('nor_gl', 'n.jpg'), get('Displacement', 'h.jpg'), get('AO', 'ao.jpg'), get('Rough', 'r.jpg'), get('Metal', 'm.jpg')]);
    return { c, n, h, ao, rough, metal, author: Object.keys(who.authors ?? {}).join(', ') || 'Poly Haven', url: `https://polyhaven.com/a/${id}` };
  }
  if (kind === 'acg') {
    const zip = await grab(`https://ambientcg.com/get?file=${id}_${res.toUpperCase()}-JPG.zip`, at('.zip')), dir = at('dir'); if (!existsSync(join(dir, 'ok'))) { mkdirSync(dir, { recursive: true }); await sh('python3', ['-I', '-c', 'import sys,zipfile,os\nz=zipfile.ZipFile(sys.argv[1])\nfor n in z.namelist():\n  if n.endswith(".jpg"): open(os.path.join(sys.argv[2],os.path.basename(n)),"wb").write(z.read(n))', zip, dir]); writeFileSync(join(dir, 'ok'), ''); }
    const f = (n) => { const p = join(dir, `${id}_${res.toUpperCase()}-JPG_${n}.jpg`); return existsSync(p) ? p : null; };
    return { c: f('Color'), n: f('NormalGL'), h: f('Displacement'), ao: f('AmbientOcclusion'), rough: f('Roughness'), metal: f('Metalness'), author: 'ambientCG (Lennart Demes)', url: `https://ambientcg.com/a/${id}` };
  }
  throw new Error(`не знаю источник ${src}`);
}

// ————— картинки: Float32, 4 канала, 0–1
let sharp;
async function magick(file, size) { const o = { encoding: 'buffer', maxBuffer: 1 << 28 }; let [w, h] = (await sh('magick', ['identify', '-format', '%w %h', file])).stdout.split(' ').map(Number); const fit = w === h ? [] : ['-filter', 'Lanczos', '-resize', `${size}x${size}!`]; if (w !== h) [w, h] = [size, size]; return { data: (await sh('magick', [file, ...fit, '-colorspace', 'sRGB', '-depth', '8', 'rgba:-'], o)).stdout, info: { width: w, height: h, channels: 4 } }; }
async function image(file, size) {
  sharp ??= await import('sharp').then((m) => m.default, () => 'magick');
  const { data, info } = sharp === 'magick' ? await magick(file, size) : await sharp(file).toColourspace('srgb').raw().toBuffer({ resolveWithObject: true }), n = info.channels, src = new Float32Array(info.width * info.height * 4);
  for (let i = 0, k = 0; i < data.length; i += n, k += 4) { src[k] = data[i] / 255; src[k + 1] = data[i + (n > 2 ? 1 : 0)] / 255; src[k + 2] = data[i + (n > 2 ? 2 : 0)] / 255; src[k + 3] = n === 4 || n === 2 ? data[i + n - 1] / 255 : 1; }
  let w = info.width, a = src; if (w !== info.height) throw new Error(`${file}: не квадрат ${w}×${info.height}`);
  while (w > size) { a = halve(a, w); w >>= 1; } if (w !== size) throw new Error(`${file}: ${info.width}, надо ${size}`); return a;
}
export function halve(a, n) { const s = n >> 1, b = new Float32Array(s * s * 4), w = n * 4; for (let y = 0, o = 0; y < s; y++) for (let x = 0; x < s; x++) { const p = (y * 2 * n + x * 2) * 4; for (let c = 0; c < 4; c++, o++) b[o] = (a[p + c] + a[p + c + 4] + a[p + c + w] + a[p + c + w + 4]) / 4; } return b; }
const lin = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), gam = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055), clamp = (v) => Math.min(1, Math.max(0, v));
/** Как magick -modulate: яркость, насыщенность и тон в HSL. */
function modulate(a, [B, S, H]) {
  for (let i = 0; i < a.length; i += 4) {
    const r = a[i], g = a[i + 1], b = a[i + 2], M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; let h = 0, l = (M + m) / 2, s = d ? d / (l < 0.5 ? M + m : 2 - M - m) : 0;
    if (d) h = (M === r ? (g - b) / d + 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
    h = (h + (H - 100) / 200 + 2) % 1; s = Math.min(1, s * S / 100); l = Math.min(1, l * B / 100); const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h * 6) % 2) - 1)), q = l - c / 2, k = Math.floor(h * 6) % 6;
    a[i] = q + [c, x, 0, 0, x, c][k]; a[i + 1] = q + [x, c, c, x, 0, 0][k]; a[i + 2] = q + [0, 0, x, c, c, x][k];
  }
}
function stretch(a) { const h = new Uint32Array(256); for (let i = 0; i < a.length; i += 4) h[Math.round(a[i] * 255)]++; const cut = a.length / 400; let lo = 0, hi = 255; for (let s = 0; (s += h[lo]) < cut;) lo++; for (let s = 0; (s += h[hi]) < cut;) hi--; for (let i = 0; i < a.length; i++) if (i % 4 < 3) a[i] = clamp((a[i] * 255 - lo) / (hi - lo)); }

/** Слой по родам: c — цвет в линейном свете и вырез, n — вектор, m — высота, затенение, шероховатость, металл; raw — файл n как есть. */
async function layer(l, size) {
  const s = l.files ? { ...l.files, author: l.author, url: l.url } : l.src.startsWith('file:') ? { c: join(root, l.src.slice(5)) } : await scan(l.src, size); if (l.files) for (const k of ['c', 'n', 'h', 'ao', 'rough', 'metal']) if (s[k]) s[k] = join(root, s[k]);
  const [c, n, h, ao, rough, metal] = await Promise.all(['c', 'n', 'h', 'ao', 'rough', 'metal'].map((k) => (s[k] ? image(s[k], size) : null))), N = size * size * 4, raw = n ? Float32Array.from(n) : null;
  if (l.kit) { // как get() в scans.py: затенение на 60 %, насыщенность, яркость, оттенок
    const [B, K, T] = l.kit.tone; for (let i = 0; i < N; i += 4) { const k = ao ? 0.4 + 0.6 * ao[i] : 1, r = c[i] * k, g = c[i + 1] * k, b = c[i + 2] * k, y = 0.3 * r + 0.59 * g + 0.11 * b; c[i] = clamp((y + (r - y) * K) * B * T[0]); c[i + 1] = clamp((y + (g - y) * K) * B * T[1]); c[i + 2] = clamp((y + (b - y) * K) * B * T[2]); }
    l = { ...l, roughMul: l.kit.rough[0], roughAdd: l.kit.rough[1], roughElse: 0.7, roughMin: 0.04, metal: l.kit.metal > 0.5 && metal ? 'map' : l.kit.metal };
  }
  if (l.ao && (ao ?? h)) { const q = ao ?? h, [lo, hi] = l.ao; for (let i = 0; i < N; i += 4) { const k = clamp((q[i] - lo) / (hi - lo)); c[i] *= k; c[i + 1] *= k; c[i + 2] *= k; } }
  if (l.mod) modulate(c, l.mod);
  for (let i = 0; i < N; i++) if (i % 4 < 3) c[i] = lin(clamp(c[i]) ** (1 / (l.gamma ?? 1)));
  if (l.alpha) { const k = 'rgba'.indexOf(l.alpha[2]); for (let i = 0; i < N; i += 4) c[i + 3] = raw[i + k]; }
  if (h && l.stretch) stretch(h);
  const m = new Float32Array(N), v = new Float32Array(N);
  for (let i = 0; i < N; i += 4) {
    m[i] = h ? h[i] : 0.5; m[i + 1] = ao ? ao[i] : 1; m[i + 2] = Math.max(l.roughMin ?? 0, clamp(typeof l.rough === 'number' ? l.rough : (rough ? rough[i] : l.roughElse ?? 0.8) * (l.roughMul ?? 1) + (l.roughAdd ?? 0))); m[i + 3] = typeof l.metal === 'number' ? l.metal : metal ? metal[i] : 0;
    let x = n ? n[i] * 2 - 1.00392 : 0, y = n ? n[i + 1] * 2 - 1.00392 : 0; const z = Math.sqrt(Math.max(0, 1 - x * x - y * y)), q = 1 / Math.hypot(x, y, z || 1e-3); v[i] = x * q; v[i + 1] = y * q; v[i + 2] = z * q; v[i + 3] = 1;
  }
  return { c, n: v, m, raw, leaf: !!l.leaf, kit: !!l.kit, author: s.author, url: s.url };
}
/** Все мипы слоя. У листвы цвет взвешен вырезом, иначе вокруг неё кайма. */
function pyramid(L, size) {
  const out = [{ ...L, size }]; let p = L, s = size;
  while (s > 1) {
    let c = p.c; if (L.leaf) { c = Float32Array.from(c); for (let i = 0; i < c.length; i += 4) { const a = c[i + 3] + 0.004; c[i] *= a; c[i + 1] *= a; c[i + 2] *= a; } }
    const was = p.c; c = halve(c, s); if (L.leaf) for (let i = 0; i < c.length; i += 4) { const a = c[i + 3] + 0.004; c[i] /= a; c[i + 1] /= a; c[i + 2] /= a; }
    if (L.leaf) for (let y = 0, o = 3, w = s * 4; y < s >> 1; y++) for (let x = 0; x < s >> 1; x++, o += 4) { const q = (y * 2 * s + x * 2) * 4 + 3; c[o] = c[o] * 0.6 + 0.4 * Math.max(was[q], was[q + 4], was[q + w], was[q + w + 4]); } // тонкие веточки не рвутся вдали, как у forge-2-flora
    p = { c, n: halve(p.n, s), m: halve(p.m, s), raw: p.raw && halve(p.raw, s), kit: p.kit }; s >>= 1; out.push({ ...p, size: s });
  }
  if (L.leaf) keepCover(out); return out;
}
function keepCover(P) {
  const part = (a, q) => { let k = 0; for (let i = 3; i < a.length; i += 4) if (a[i] * q >= 0.5) k++; return k / (a.length / 4); }, want = part(P[0].c, 1);
  for (const p of P.slice(1, -2)) { let lo = 0.4, hi = 6; const a = p.c; for (let i = 0; i < 10; i++) { const q = (lo + hi) / 2; if (part(a, q) < want) lo = q; else hi = q; } p.k = lo; }
}
function bytes(p, ch, srgb, own) {
  const N = p.size * p.size, o = Buffer.alloc(N * 4), C = { r: 0, g: 1, b: 2 };
  const pick = ch.map((k) => {
    if (typeof k === 'number') return () => k; if (k in C) return srgb ? (i) => gam(p.c[i + C[k]]) : (i) => p.c[i + C[k]]; if (k === 'a') return (i) => p.c[i + 3] * (p.k ?? 1); if (k === 'h') return (i) => p.m[i]; if (k === 'ao') return (i) => p.m[i + 1]; if (k === 'metal') return (i) => p.m[i + 3];
    // Нормаль размылась — блик шире: так мокрое вдали не искрит.
    if (k === 'rough') return p.kit ? (i) => p.m[i + 2] : (i) => { const r = Math.min(1, Math.hypot(p.n[i], p.n[i + 1], p.n[i + 2])), a = p.m[i + 2] ** 2; return clamp((a * a + Math.min(0.18, 2 * (1 - r) / Math.max(0.05, r))) ** 0.25); };
    const f = { nx: [0, 1], ny: [1, 1], '-ny': [1, -1], nz: [2, 1] }[k]; // Среднее как есть, без перенормировки: вдали наклоны гаснут, и мокрая земля не блестит фольгой. Так же усредняли видеокарта у земли и ktx у montage.
    if (f) return (i) => p.n[i + f[0]] * f[1] / 2 + 0.50196;
    if (k.startsWith('n.')) { const q = 'rgba'.indexOf(k[2]); return (i) => p.raw[i + q]; } throw new Error(`канал ${k}`);
  });
  for (let i = 0; i < N * 4; i += 4) for (let c = 0; c < 4; c++) o[i + c] = Math.round(clamp(pick[c](i)) * 255);
  return o;
}
/** DDS с готовыми мипами: единственный вход basisu, где мипы свои. */
export function dds(levels, size, high = size) {
  const h = Buffer.alloc(148); h.write('DDS '); [124, 0x2100f, high, size, size * 4, 0, levels.length].forEach((v, i) => h.writeUInt32LE(v, 4 + i * 4)); h.writeUInt32LE(32, 76); h.writeUInt32LE(4, 80); h.write('DX10', 84); h.writeUInt32LE(0x401008, 108); [28, 3, 0, 1, 0].forEach((v, i) => h.writeUInt32LE(v, 128 + i * 4)); return Buffer.concat([h, ...levels]);
}
export function flags(c, srgb, alpha) {
  const t = [srgb ? '-srgb' : '-linear', alpha ? '-force_alpha' : '-no_alpha'];
  if (c.codec === 'etc1s') return [...t, '-etc1s', '-q', c.q, '-comp_level', c.effort ?? 1];
  if (c.codec === 'uastc') return [...t, '-uastc', '-uastc_level', c.effort ?? 1, ...(c.rdo ? ['-uastc_rdo_l', c.rdo] : []), '-ktx2_zstandard_level', 19];
  return [...t, `-ldr_${c.block}${c.codec === 'xuastc' ? 'i' : ''}`, '-effort', c.effort ?? 1, ...(c.q ? ['-quality', c.q] : []), ...(c.codec === 'xuastc' ? ['-xuastc_arith'] : ['-ktx2_zstandard_level', 19])];
}
/** Исходники карты: по файлу DDS на слой. */
export async function sources(set, dir) {
  const S = SETS[set]; mkdirSync(dir, { recursive: true }); const info = [], files = Object.fromEntries(Object.keys(S.maps).map((m) => [m, []]));
  for (const l of S.keep ? S.keep.map((n) => S.layers.find((l) => l.name === n)) : S.layers) {
    const L = await layer(l, S.size), top = pyramid(L, S.size); info.push({ name: l.name, src: l.src ?? null, metres: l.metres, author: L.author, url: L.url });
    for (const [m, q] of Object.entries(S.maps)) { const s = q.size ?? S.size, f = join(dir, `${set}-${m}-${l.name}.dds`); writeFileSync(f, dds(top.filter((p) => p.size <= s).map((p) => bytes(p, q.ch, q.srgb)), s)); files[m].push(f); }
  }
  return { info, files };
}
/** Слои кодируются по одному, по четыре сразу: семь вместе не влезают в память wasm. Потом сшиваются в один массив. */
let slots = 4; const wait = [];
export async function encode(bin, files, code, srgb, alpha, out) {
  const array = code.codec !== 'xuastc' && files.length > 1, t = performance.now(), parts = await Promise.all((array ? [files] : files).map(async (f, i) => {
    if (!slots) await new Promise((r) => wait.push(r)); else slots--;
    try {
      const to = files.length > 1 && !array ? `${out}.${i}` : out, a = [f, array ? '-tex_array' : [], ...flags(code, srgb, alpha).map(String), '-output_file', to].flat();
      // node 22 изредка падает в сборщике мусора, пока идёт wasm (SIGSEGV в IterateTurbofanOptimizedFrame). Файл берём только при коде 0, упавший слой повторяем.
      for (let k = 1; ; k++) try { await sh(process.execPath, ['--no-warnings', join(import.meta.dirname, 'basisu.mjs'), bin, ...a], { maxBuffer: 1 << 26 }); break; } catch (e) {
        const crash = e.signal === 'SIGSEGV' || e.signal === 'SIGBUS' || e.code === 139; if (!crash || k > 3) throw new Error(`basisu ${a.slice(1).join(' ')}\nкод ${e.code}, сигнал ${e.signal}\n${(e.stdout ?? '').slice(-900)}${e.stderr ?? e}`); console.warn(`  ${to.split('/').slice(-2).join('/')}: node упал (${e.signal ?? e.code}), повтор ${k}`);
      } return to;
    } finally { const n = wait.shift(); if (n) n(); else slots++; }
  }));
  if (parts.length > 1) { writeFileSync(out, stitch(parts.map((p) => readFileSync(p)))); for (const p of parts) rmSync(p); } return (performance.now() - t) / 1000;
}
/** N одиночных KTX2 одного вида → один с N слоями. У XUASTC в общем блоке по записи (смещение, длина, профиль) на картинку: сперва по мипам, внутри по слоям. */
export function stitch(B) {
  const N = B.length, h = B[0], L = h.readUInt32LE(40), sc = h.readUInt32LE(44); if (sc !== 5) throw new Error(`сшиваю только XUASTC, а тут схема ${sc}`);
  const [dfd, dfdN, kvd, kvdN] = [48, 52, 56, 60].map((o) => h.readUInt32LE(o)), head = Buffer.alloc(80 + 24 * L); h.copy(head, 0, 0, 80); head.writeUInt32LE(N, 32);
  const sgd = Buffer.alloc(12 * N * L), levels = []; for (let l = 0; l < L; l++) { let at = 0; levels.push([]); B.forEach((b, k) => { if (b.readUInt32LE(40) !== L || b.readUInt32LE(20) !== h.readUInt32LE(20)) throw new Error('слои разного размера'); const g = Number(b.readBigUInt64LE(64)) + 12 * l, o = Number(b.readBigUInt64LE(80 + 24 * l)) + b.readUInt32LE(g), n = b.readUInt32LE(g + 4), d = 12 * (l * N + k); sgd.writeUInt32LE(at, d); sgd.writeUInt32LE(n, d + 4); sgd.writeUInt32LE(b.readUInt32LE(g + 8), d + 8); levels[l].push(b.subarray(o, o + n)); at += n; }); }
  const o = [head]; let at = head.length; const put = (b) => { const p = at; o.push(b); at += b.length; return p; }; const pad = () => put(Buffer.alloc((8 - (at % 8)) % 8));
  head.writeUInt32LE(put(h.subarray(dfd, dfd + dfdN)), 48); head.writeUInt32LE(put(h.subarray(kvd, kvd + kvdN)), 56); pad(); head.writeBigUInt64LE(BigInt(put(sgd)), 64); head.writeBigUInt64LE(BigInt(sgd.length), 72);
  for (let l = L - 1; l >= 0; l--) { const b = Buffer.concat(levels[l]); head.writeBigUInt64LE(BigInt(put(b)), 80 + 24 * l); head.writeBigUInt64LE(BigInt(b.length), 88 + 24 * l); }
  return Buffer.concat(o);
}
/** Обратное к stitch: из N слоёв оставить названные по номерам. Картинки в файле лежат отдельными кусками, поэтому ничего не пережимаем. */
export function pick(b, want) {
  const N = b.readUInt32LE(32), L = b.readUInt32LE(40), sc = b.readUInt32LE(44), g = Number(b.readBigUInt64LE(64)); if (sc !== 5 || Number(b.readBigUInt64LE(72)) !== 12 * N * L) throw new Error('режу только массив XUASTC');
  return stitch(want.map((k) => {
    if (!(k < N)) throw new Error(`слоя ${k} нет, их ${N}`); const [dfd, dfdN, kvd, kvdN] = [48, 52, 56, 60].map((o) => b.readUInt32LE(o)), head = Buffer.alloc(80 + 24 * L), sgd = Buffer.alloc(12 * L), body = []; b.copy(head, 0, 0, 80); head.writeUInt32LE(0, 32);
    let at = head.length + dfdN + kvdN + sgd.length; head.writeUInt32LE(head.length, 48); head.writeUInt32LE(head.length + dfdN, 56); head.writeBigUInt64LE(BigInt(head.length + dfdN + kvdN), 64); head.writeBigUInt64LE(BigInt(sgd.length), 72);
    for (let l = 0; l < L; l++) { const e = g + 12 * (l * N + k), n = b.readUInt32LE(e + 4), o = Number(b.readBigUInt64LE(80 + 24 * l)) + b.readUInt32LE(e); b.copy(sgd, 12 * l, e, e + 12); sgd.writeUInt32LE(0, 12 * l); body.push(b.subarray(o, o + n)); head.writeBigUInt64LE(BigInt(at), 80 + 24 * l); head.writeBigUInt64LE(BigInt(n), 88 + 24 * l); at += n; }
    return Buffer.concat([head, b.subarray(dfd, dfd + dfdN), b.subarray(kvd, kvd + kvdN), sgd, ...body]);
  }));
}
const places = (S) => (S.keep ? { slots: S.layers.map((l) => S.keep.indexOf(l.name)) } : {});
/** Убрать из готового набора слои, которых нет в keep. */
export function cut(set, dir) {
  const S = SETS[set], at = join(dir, `${set}.json`), j = JSON.parse(readFileSync(at)), want = S.keep.map((n) => j.layers.indexOf(n)); if (want.includes(-1)) throw new Error(`${set}: в файле нет слоя ${S.keep[want.indexOf(-1)]}, собери набор заново`);
  for (const [m, q] of Object.entries(j.maps)) { const f = join(dir, place(set, m, S.flat)), b = pick(readFileSync(f), want), was = q.layers; writeFileSync(f, b); Object.assign(q, { layers: want.length, disk: b.length, gpu: q.gpu / was * want.length, raw: q.raw / was * want.length }); console.log(`${set}/${m}: слоёв ${was} → ${want.length}, ${(b.length / 1e6).toFixed(2)} МБ на диске`); }
  const of = (a) => want.map((k) => a[k]); writeFileSync(at, JSON.stringify({ set, scene: S.scene, owner: S.owner, maps: j.maps, flat: true, ...places(S), layers: of(j.layers), metres: of(j.metres), source: of(j.source), credits: of(j.credits) }, null, 1) + '\n');
}
const gpu = (size, n, [w, h]) => { let s = 0; for (let k = size; k >= 1; k >>= 1) s += Math.ceil(k / w) * Math.ceil(k / h) * 16; return s * n; };

/** Где лежит карта: набор/карта, у montage — набор-карта, как ждёт client/src/art/assets.ts. */
const place = (set, m, flat) => (flat ? `${set}-${m}.ktx2` : `${set}/${m}.ktx2`);
async function pack(set, out) {
  const S = SETS[set]; if (!S) throw new Error(`нет набора ${set}: ${Object.keys(SETS).join(', ')}`);
  const tmp = join(tmpdir(), `tex-${set}-${process.pid}`), bin = await encoder(), t0 = performance.now(), { info, files } = await sources(set, tmp), n = info.length; mkdirSync(S.flat ? out : join(out, set), { recursive: true });
  const maps = {}; await Promise.all(Object.entries(S.maps).map(async ([m, q]) => {
    const f = join(out, place(set, m, S.flat)), alpha = q.ch[3] !== undefined && q.ch[3] !== 1, s = await encode(bin, files[m], q.code, !!q.srgb, alpha, f), size = q.size ?? S.size, block = (q.code.block ?? '4x4').split('x').map(Number);
    maps[m] = { size, layers: n > 1 ? n : 0, srgb: !!q.srgb, ch: q.ch.join(' '), code: `${q.code.codec} ${q.code.block ?? '4x4'}${q.code.q ? ` q${q.code.q}` : ''}`, disk: statSync(f).size, gpu: gpu(size, n, block), raw: gpu(size, n, [2, 2]) }; console.log(`${set}/${m}: ${(maps[m].disk / 1e6).toFixed(2)} МБ на диске, ${(maps[m].gpu / 1048576).toFixed(1)} МБ в памяти, ${s.toFixed(0)} с`);
  }));
  writeFileSync(join(out, `${set}.json`), JSON.stringify({ set, scene: S.scene, owner: S.owner, maps: Object.fromEntries(Object.keys(S.maps).map((m) => [m, maps[m]])), ...(S.flat ? { flat: true, ...places(S), layers: info.map((l) => l.name), metres: info.map((l) => l.metres), source: info.map((l) => l.src), credits: info } : { layers: info }) }, null, 1) + '\n'); rmSync(tmp, { recursive: true }); console.log(`${set}: ${((performance.now() - t0) / 1000).toFixed(0)} с`);
}

export function docs() {
  const dir = join(root, 'assets/textures'), all = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f)))).filter((s) => s.maps), mb = (b, q = 1e6) => (b / q).toFixed(2);
  const between = (file, name, text) => { const p = join(root, file), a = `<!-- ${name}: пишет tools/tex/pack.mjs --docs -->`, b = `<!-- /${name} -->`, s = readFileSync(p, 'utf8'), i = s.indexOf(a), j = s.indexOf(b), block = `${a}\n${text}\n${b}`; writeFileSync(p, i < 0 ? `${s.trimEnd()}\n\n${block}\n` : s.slice(0, i) + block + s.slice(j + b.length)); };
  const rows = [], sum = {}; for (const s of all) for (const [m, q] of Object.entries(s.maps)) { rows.push(`| ${s.set}${s.flat ? '-' : '/'}${m} | ${s.owner} | ${s.scene} | ${q.size}²×${q.layers || 1} | ${q.code} | ${mb(q.disk)} | ${mb(q.gpu, 1048576)} | ${mb(q.raw, 1048576)} |`); const t = (sum[s.scene] ??= [0, 0]); t[0] += q.disk; t[1] += q.gpu; }
  between('docs/textures.md', 'веса', ['| Карта | Чья | Когда | Размер | Кодировка | Диск, МБ | Видеопамять, МБ | Было бы в RGBA8, МБ |', '| --- | --- | --- | --- | --- | --- | --- | --- |', ...rows, ...Object.entries(sum).map(([k, v]) => `| **всего: ${k}** | | | | | **${mb(v[0])}** | **${mb(v[1], 1048576)}** | |`)].join('\n'));
  between('assets/LICENSES.md', 'текстуры', ['| Файл | Источник | Автор | Лицензия |', '| --- | --- | --- | --- |', ...all.flatMap((s) => (s.credits ?? s.layers).map((l) => `| textures/${s.set}${s.flat ? '-' : '/'}*, слой ${l.name} | ${l.url ?? l.src} | ${l.author ?? '—'} | CC0 |`))].join('\n'));
  console.log(`${all.length} наборов, ${rows.length} карт`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const a = process.argv.slice(2), i = a.indexOf('--out'), out = i < 0 ? join(root, 'assets/textures') : resolve(a.splice(i, 2)[1]); // wasm видит только полные пути
  if (a[0] === '--docs') docs(); else if (a[0] === '--cut') for (const s of a.slice(1)) cut(s, out); else for (const s of a.length ? a : Object.keys(SETS)) await pack(s, out);
}
