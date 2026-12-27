// Перекодировка карт света assets/models/*-lm.ktx2 из UASTC 4×4 в XUASTC (6×6 / 5×5 / 4×4) с сохранением всех 4 линейных каналов (R=lamp, G=sky, B=fire, A=AO).
//   node assets/models/src/kit/lm_xuastc.mjs [--block 6x6] [--effort 4] [--over loco-cab-lm=5x5,...] [--out out/lm_xuastc] [файлы...]
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { dds, encode, encoder } from '../../../../tools/tex/pack.mjs';

const root = resolve(import.meta.dirname, '../../../..');
const a = process.argv.slice(2);
const opt = (n, d = null) => { const i = a.indexOf(n); return i < 0 ? d : a.splice(i, 2)[1]; };
const defBlock = opt('--block', '6x6');
const effort = Number(opt('--effort', '4'));
const outDir = resolve(opt('--out', join(root, 'out/lm_xuastc')));
const overs = Object.fromEntries((opt('--over', '') || '').split(',').filter(Boolean).map((s) => s.split('=')));
const files = a.length
  ? a.map((f) => resolve(f))
  : readdirSync(join(root, 'assets/models')).filter((f) => f.endsWith('-lm.ktx2')).sort().map((f) => join(root, 'assets/models', f));

const require = createRequire(import.meta.url);
const src = readFileSync(join(root, 'assets/basis/basis_transcoder.js'), 'utf8');
const mod = { exports: {} };
new Function('module', 'exports', 'require', '__filename', '__dirname', `${src}\n;if (typeof BASIS !== 'undefined') module.exports = BASIS;`)(mod, mod.exports, require, join(root, 'x.js'), root);
const B = await (mod.exports.default ?? mod.exports)({ wasmBinary: readFileSync(join(root, 'assets/basis/basis_transcoder.wasm')) });
B.initializeBasis();
const RGBA = B.transcoder_texture_format.cTFRGBA32.value;

function unpack(buf) {
  const k = new B.KTX2File(new Uint8Array(buf));
  if (!k.isValid() || !k.startTranscoding()) throw new Error('не KTX2 Basis');
  const w = k.getWidth(), h = k.getHeight();
  const px = new Uint8Array(k.getImageTranscodedSizeInBytes(0, 0, 0, RGBA));
  if (!k.transcodeImageWithFlags(px, 0, 0, 0, RGBA, 0, -1, -1) || px.length !== w * h * 4) throw new Error('не распаковалась');
  const alpha = !!k.getHasAlpha();
  k.close(); k.delete();
  return { w, h, px, alpha };
}

function halfLinear(f, w, h) {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), o = new Float32Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) {
    const x1 = Math.min(w - 1, 2 * x + 1), y1 = Math.min(h - 1, 2 * y + 1);
    const q = (i, j) => f[(j * w + i) * 4 + c];
    o[(y * W + x) * 4 + c] = (q(2 * x, 2 * y) + q(x1, 2 * y) + q(2 * x, y1) + q(x1, y1)) * 0.25;
  }
  return { f: o, w: W, h: H };
}

const toB = (f) => Buffer.from(Uint8Array.from(f, (v) => Math.round(Math.min(255, Math.max(0, v)))));
const vram = (b) => {
  let w = b.readUInt32LE(20), h = b.readUInt32LE(24), s = 0;
  const d = b.readUInt32LE(48), etc = b[d + 12] === 163, X = b[d + 16] + 1, Y = b[d + 17] + 1;
  for (let l = b.readUInt32LE(40); l > 0; l--) { s += Math.ceil(w / X) * Math.ceil(h / Y) * (etc ? 8 : 16); w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); }
  return s;
};

mkdirSync(outDir, { recursive: true });
const bin = await encoder();
const tmp = mkdtempSync(join(tmpdir(), 'lm-xuastc-'));
let d0 = 0, d1 = 0, v0 = 0, v1 = 0;
try {
  await Promise.all(files.map(async (f) => {
    const name = basename(f), stem = name.replace(/\.ktx2$/, '');
    const old = readFileSync(f);
    const blk = overs[stem] ?? overs[name] ?? defBlock;
    const dst = join(outDir, name);
    d0 += old.length; v0 += vram(old);
    if (blk === 'keep') {
      writeFileSync(dst, old); d1 += old.length; v1 += vram(old);
      console.log(`${name.padEnd(28)} KEEP   ${(old.length / 1024).toFixed(1).padStart(6)} KB  vram ${(vram(old) / 1048576).toFixed(2)} MiB`);
      return;
    }
    const p = unpack(old);
    let cur = { f: Float32Array.from(p.px), w: p.w, h: p.h };
    const levels = [toB(cur.f)];
    while (Math.max(cur.w, cur.h) > 1) { cur = halfLinear(cur.f, cur.w, cur.h); levels.push(toB(cur.f)); }
    const dPath = join(tmp, `${stem}.dds`);
    writeFileSync(dPath, dds(levels, p.w, p.h));
    await encode(bin, [dPath], { codec: 'xuastc', block: blk, effort }, false, true, dst);
    const nb = readFileSync(dst);
    d1 += nb.length; v1 += vram(nb);
    console.log(`${name.padEnd(28)} ${p.w}x${p.h} ${blk}  ${(old.length / 1024).toFixed(1).padStart(6)} -> ${(nb.length / 1024).toFixed(1).padStart(6)} KB  vram ${(vram(old) / 1048576).toFixed(2)} -> ${(vram(nb) / 1048576).toFixed(2)} MiB`);
  }));
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log(`TOTAL (${files.length} lm): disk ${(d0 / 1048576).toFixed(2)} -> ${(d1 / 1048576).toFixed(2)} MiB (-${((1 - d1 / d0) * 100).toFixed(1)}%), vram ${(v0 / 1048576).toFixed(2)} -> ${(v1 / 1048576).toFixed(2)} MiB (-${((1 - v1 / v0) * 100).toFixed(1)}%)`);
