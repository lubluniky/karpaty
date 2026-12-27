// Пережать картинки внутри готового glb. Сетка, кости и движения остаются байт в байт.
//   node tools/tex/glb.mjs assets/models/hands.glb --normal 6x6@1024 --color 8x8 --out out/hands.glb
//   роли: --color, --normal, --orm, --emissive;  блок[@сторона[,качество]]: без @ размер прежний. Роль не названа — картинка не тронута.
//   без ролей: только показать, что внутри и сколько это весит.
// Источник — сама картинка из glb. Есть исходник без потерь — лучше он: --from-normal путь.png (так же color, orm, emissive).
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setPriority, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { dds, encode, encoder } from './pack.mjs';

setPriority(10); // сжатие ждать может, проверкам и запечкам рядом ядра нужнее
const root = join(import.meta.dirname, '../..'), ROLES = ['color', 'normal', 'orm', 'emissive'], a = process.argv.slice(2), opt = (n) => { const i = a.indexOf(n); return i < 0 ? null : a.splice(i, 2)[1]; };
const want = Object.fromEntries(ROLES.map((r) => [r, opt(`--${r}`)])), from = Object.fromEntries(ROLES.map((r) => [r, opt(`--from-${r}`)])), out = opt('--out'), file = a[0]; if (!file) throw new Error('какой glb?');
const glb = readFileSync(file), jn = glb.readUInt32LE(12), J = JSON.parse(glb.subarray(20, 20 + jn).toString()), bin = glb.subarray(28 + jn, 28 + jn + glb.readUInt32LE(20 + jn));

/** Роль картинки — по материалам, которые её берут. */
const role = new Map(); for (const m of J.materials ?? []) {
  const p = m.pbrMetallicRoughness ?? {}, set = (t, r) => { if (!t) return; const x = J.textures[t.index], i = x.extensions?.KHR_texture_basisu?.source ?? x.source; if (role.has(i) && role.get(i) !== r) throw new Error(`картинка ${i} сразу ${role.get(i)} и ${r}`); role.set(i, r); };
  set(p.baseColorTexture, 'color'); set(m.normalTexture, 'normal'); set(p.metallicRoughnessTexture, 'orm'); set(m.occlusionTexture, 'orm'); set(m.emissiveTexture, 'emissive');
}
const require = createRequire(import.meta.url), src = readFileSync(join(root, 'assets/basis/basis_transcoder.js'), 'utf8'), mod = { exports: {} }; new Function('module', 'exports', 'require', '__filename', '__dirname', `${src}\n;if (typeof BASIS !== 'undefined') module.exports = BASIS;`)(mod, mod.exports, require, join(root, 'x.js'), root);
const B = await (mod.exports.default ?? mod.exports)({ wasmBinary: readFileSync(join(root, 'assets/basis/basis_transcoder.wasm')) }); B.initializeBasis(); const RGBA = B.transcoder_texture_format.cTFRGBA32.value;
function unpack(b) { const k = new B.KTX2File(new Uint8Array(b)); if (!k.isValid() || !k.startTranscoding()) throw new Error('не KTX2 Basis'); const w = k.getWidth(), h = k.getHeight(), px = new Uint8Array(k.getImageTranscodedSizeInBytes(0, 0, 0, RGBA)); if (!k.transcodeImageWithFlags(px, 0, 0, 0, RGBA, 0, -1, -1) || px.length !== w * h * 4) throw new Error('не распаковалась'); const r = { w, h, px, alpha: !!k.getHasAlpha(), levels: k.getLevels() }; k.close(); k.delete(); return r; }
function png(f, w, h) { const px = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-vf', `scale=${w}:${h}:flags=lanczos`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 28 }); return { w, h, px, alpha: false }; }
/** Половина. Цвет усредняем в линейном свете; нормали и маски как числа, без перенормировки: вдали не блестит. */
const lin = Float32Array.from({ length: 256 }, (_, i) => ((i /= 255) <= 0.04045 ? i / 12.92 : ((i + 0.055) / 1.055) ** 2.4)), gam = (x) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
const toF = (px, s) => Float32Array.from(px, (v, i) => (s && i % 4 < 3 ? lin[v] : v / 255)), toB = (f, s) => Buffer.from(Uint8Array.from(f, (v, i) => Math.round(Math.min(1, Math.max(0, s && i % 4 < 3 ? gam(v) : v)) * 255)));
function half(f, w, h) { const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), o = new Float32Array(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) { const x1 = Math.min(w - 1, 2 * x + 1), y1 = Math.min(h - 1, 2 * y + 1), q = (i, j) => f[(j * w + i) * 4 + c]; o[(y * W + x) * 4 + c] = (q(2 * x, 2 * y) + q(x1, 2 * y) + q(2 * x, y1) + q(x1, y1)) / 4; } return { f: o, w: W, h: H }; }
/** Видеопамять с мипами: ETC1S на iPad — 8 байт на блок 4×4, остальное 16 байт на блок. */
const vram = (b) => { let w = b.readUInt32LE(20), h = b.readUInt32LE(24), s = 0; const d = b.readUInt32LE(48), etc = b[d + 12] === 163, X = b[d + 16] + 1, Y = b[d + 17] + 1; for (let l = b.readUInt32LE(40); l > 0; l--) { s += Math.ceil(w / X) * Math.ceil(h / Y) * (etc ? 8 : 16); w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); } return s; };
const say = (b) => `${b.readUInt32LE(20)}×${b.readUInt32LE(24)} ${{ 163: 'etc1s', 166: 'uastc', 169: 'xuastc' }[b[b.readUInt32LE(48) + 12]] ?? '?'} ${(b.length / 1e6).toFixed(2)} МБ, в памяти ${(vram(b) / 1048576).toFixed(2)}`;

const view = (i) => { const v = J.bufferViews[i]; return bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength); }, fresh = new Map(), dir = mkdtempSync(join(tmpdir(), 'tex-glb-')), sum = [0, 0];
await Promise.all((J.images ?? []).map(async (im, i) => {
  if (im.mimeType !== 'image/ktx2') return console.log(`${im.name ?? i}: ${im.mimeType}, не трогаю`); const old = view(im.bufferView), r = role.get(i) ?? 'color', ask = want[r]; sum[0] += vram(old);
  if (!ask) { sum[1] += vram(old); return console.log(`${im.name ?? i} (${r}): ${say(old)}`); }
  const [, block, side, q] = /^(\d+x\d+)(?:@(\d+))?(?:,(\d+))?$/.exec(ask) ?? []; if (!block) throw new Error(`не понял ${ask}`);
  let p = unpack(old); const big = Math.max(p.w, p.h), top = Number(side ?? big), srgb = r === 'color' || r === 'emissive'; if (from[r]) p = { ...png(resolve(from[r]), Math.round(p.w * top / big), Math.round(p.h * top / big)), alpha: p.alpha };
  let f = { f: toF(p.px, srgb), w: p.w, h: p.h }; while (Math.max(f.w, f.h) > top) f = half(f.f, f.w, f.h); const { w, h } = f, levels = [toB(f.f, srgb)]; while (Math.max(f.w, f.h) > 1) { f = half(f.f, f.w, f.h); levels.push(toB(f.f, srgb)); }
  const d = join(dir, `${i}.dds`), k = join(dir, `${i}.ktx2`); writeFileSync(d, dds(levels, w, h)); await encode(await encoder(), [d], { codec: 'xuastc', block, effort: 1, ...(q ? { q: Number(q) } : {}) }, srgb, p.alpha, k);
  const b = readFileSync(k); fresh.set(im.bufferView, b); sum[1] += vram(b); console.log(`${im.name ?? i} (${r}): ${say(old)} → ${say(b)}`);
}));
rmSync(dir, { recursive: true });
if (fresh.size) {
  // Куски буфера 0 в прежнем порядке; у сжатых meshopt настоящий адрес лежит в расширении.
  const parts = J.bufferViews.map((v, i) => { const m = v.extensions?.EXT_meshopt_compression, t = m && !m.fallback ? m : v; return { i, t, off: t.byteOffset ?? 0, len: t.byteLength }; }).filter((p) => (p.t.buffer ?? 0) === 0).sort((x, y) => x.off - y.off), chunks = []; let at = 0;
  const was = new Map(); for (const p of parts) { const b = fresh.get(p.i) ?? bin.subarray(p.off, p.off + p.len), key = `${p.off}:${p.len}`; if (was.has(key)) { p.t.byteOffset = was.get(key); continue; } was.set(key, at); p.t.byteOffset = at; p.t.byteLength = b.length; const pad = (8 - (b.length % 8)) % 8; chunks.push(b, Buffer.alloc(pad)); at += b.length + pad; }
  J.buffers[0].byteLength = at; let j = Buffer.from(JSON.stringify(J)); j = Buffer.concat([j, Buffer.alloc((4 - (j.length % 4)) % 4, 32)]); const head = Buffer.alloc(20), bh = Buffer.alloc(8); head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + j.length + at, 8); head.writeUInt32LE(j.length, 12); head.write('JSON', 16); bh.writeUInt32LE(at, 0); bh.writeUInt32LE(0x004e4942, 4);
  const to = resolve(out ?? file); mkdirSync(dirname(to), { recursive: true }); writeFileSync(to, Buffer.concat([head, j, bh, ...chunks]));
  console.log(`${to}: диск ${(glb.length / 1e6).toFixed(2)} → ${((28 + j.length + at) / 1e6).toFixed(2)} МБ, текстуры в памяти ${(sum[0] / 1048576).toFixed(1)} → ${(sum[1] / 1048576).toFixed(1)} МБ`);
}
