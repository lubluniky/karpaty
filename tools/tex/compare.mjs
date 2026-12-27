// Сравнение кодировок на настоящем наборе: числа и лист кропов самых тёмных гладких мест, свет подкручен, увеличение ×4.
//   node tools/tex/compare.mjs ground color out/tex-color.png      (полминуты на маке, нужен magick)
//   LAYERS=boiler,leather node tools/tex/compare.mjs surf-train nrm out/n.png 'XUASTC'     свои слои и только часть кодировок
// Раскодирует тем же распаковщиком, что в игре, в RGBA из ASTC: это картинка, которую покажет iPad.
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { SETS } from './sets.mjs';
import { dds, encode, encoder, sources } from './pack.mjs';

const [set = 'ground', map = 'color', out = 'out/tex.png', only] = process.argv.slice(2), S = SETS[set], q = S.maps[map], full = q.size ?? S.size, size = 512, normal = q.ch.some((c) => /n[xy]/.test(c)), tmp = join(tmpdir(), `cmp-${set}-${map}-${process.pid}`);
const X = (block, q, effort) => ({ codec: 'xuastc', block, q, effort }), base = [['ETC1S q255', { codec: 'etc1s', q: 255 }], ['UASTC 4x4', { codec: 'uastc' }], ['UASTC 4x4 rdo2', { codec: 'uastc', rdo: 2 }], ['XUASTC 4x4', X('4x4')], ['XUASTC 5x5', X('5x5')], ['XUASTC 6x6', X('6x6')], ['XUASTC 6x6 усилие 4', X('6x6', 0, 4)], ['XUASTC 6x6 q50', X('6x6', 50)], ['XUASTC 6x6 q75', X('6x6', 75)], ['XUASTC 8x6', X('8x6')], ['XUASTC 8x8', X('8x8')]].filter(([n]) => !only || new RegExp(only).test(n));
const Y = 1; // нормаль в r, g
const pick = process.env.LAYERS?.split(','); Object.defineProperty(S, 'layers', { value: pick ? S.layers.filter((l) => pick.includes(l.name)) : S.layers.slice(0, 2) }); S.maps = { [map]: q };
const bin = await encoder(), { files } = await sources(set, tmp), F = files[map], n = F.length, alpha = q.ch[3] !== undefined && q.ch[3] !== 1, require = createRequire(import.meta.url);
// Кусок 512² без мипов: настройки сравниваются за минуту, а не за десять.
for (const f of F) { const b = readFileSync(f), o = Buffer.alloc(size * size * 4); for (let y = 0; y < size; y++) b.copy(o, y * size * 4, 148 + y * full * 4, 148 + (y * full + size) * 4); writeFileSync(f, dds([o], size)); }
const src = readFileSync(join(import.meta.dirname, '../../assets/basis/basis_transcoder.js'), 'utf8'), box = { exports: {} }; new Function('module', 'exports', 'require', '__filename', '__dirname', src)(box, box.exports, require, 'basis_transcoder.js', '.');
const M = await box.exports({ wasmBinary: readFileSync(join(import.meta.dirname, '../../assets/basis/basis_transcoder.wasm')) }); M.initializeBasis();
function decode(file) { const k = new M.KTX2File(new Uint8Array(readFileSync(file))); if (!k.isValid() || !k.startTranscoding()) throw new Error(`не читается ${file}`); const o = []; for (let a = 0; a < n; a++) { const d = new Uint8Array(size * size * 4); if (!k.transcodeImageWithFlags(d, 0, a, 0, M.transcoder_texture_format.cTFRGBA32.value, 0, -1, -1)) throw new Error('кадр'); o.push(d); } const block = [k.getBlockWidth(), k.getBlockHeight()], levels = k.getLevels(); k.close(); k.delete(); return { o, block }; }
const ref = F.map((f) => new Uint8Array(readFileSync(f).subarray(148, 148 + size * size * 4)));
const lin = Float64Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }), gam = (v) => 255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055), lum = (d, i) => 0.2126 * lin[d[i]] + 0.7152 * lin[d[i + 1]] + 0.0722 * lin[d[i + 2]];
/** Самое тёмное и гладкое окно 96×96 слоя. */
function spot(d) { const W = 96; let best = 1e9, at = [0, 0]; for (let y = 0; y + W <= size; y += 32) for (let x = 0; x + W <= size; x += 32) { let s = 0, e = 0, k = 0; for (let j = y; j < y + W; j += 3) for (let i = x; i < x + W; i += 3, k++) { const p = (j * size + i) * 4, a = normal ? d[p] / 255 : lum(d, p), b = normal ? d[p + 4 < d.length ? p + 4 : p] / 255 : lum(d, p + 4 < d.length ? p + 4 : p); s += a; e += Math.abs(a - b); } const v = normal ? e : s / k + e / k * 2; if (v < best) { best = v; at = [x, y]; } } return at; }
const spots = ref.map(spot), W = 96, Z = 4, sheet = [];
function tile(d, l) {
  const [X, Y] = spots[l], o = Buffer.alloc(W * W * 3); let mean = 0; for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) mean += lum(ref[l], ((Y + y) * size + X + x) * 4) / W / W;
  // Свет слева направо гаснет, как у фонаря в темноте: видно и освещённое, и почти чёрное.
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const p = ((Y + y) * size + X + x) * 4, t = (y * W + x) * 3; if (normal) { const nx = d[p] / 127.5 - 1.004, ny = d[p + Y] / 127.5 - 1.004, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)), v = gam(Math.max(0, nx * 0.75 + ny * 0.35 + nz * 0.45) ** 1.5 * 0.7); o[t] = o[t + 1] = o[t + 2] = v; } else { const k = 0.35 / mean * (1.6 - 1.45 * x / W); for (let c = 0; c < 3; c++) o[t + c] = gam(lin[d[p + c]] * k); } }
  return o;
}
const names = [], row = (d, name) => { sheet.push(d.map((x, l) => tile(x, l))); names.push(name); };
const jobs = base.map(([name, code], i) => ({ name, code, f: join(tmp, `v${i}.ktx2`) })), queue = [...jobs]; await Promise.all([0, 1].map(async () => { for (let j; (j = queue.shift());) { try { j.s = await encode(bin, F, j.code, !!q.srgb, alpha, j.f); } catch (e) { j.err = String(e); } } }));
row(ref, 'исходник'); console.log('кодировка | диск МБ/слой | память МБ/слой | ' + (normal ? 'ошибка угла, °: средняя, p95 | b и a, ошибка из 255' : 'PSNR цвета | альфы | тёмная четверть, отн. ошибка % ') + ' | швы блоков | сек');
for (const j of jobs) {
  if (j.err) { console.log(j.name, '— сбой', j.err.slice(0, 300)); continue; } const { o, block } = decode(j.f), disk = statSync(j.f).size / n / 1e6 * (full / size) ** 2 * 4 / 3, mem = j.code.codec === 'etc1s' ? (alpha ? 1 : 0.5) : 16 / block[0] / block[1]; let se = 0, sa = 0, dark = 0, dn = 0, ang = [], bin2 = [0, 0, 0, 0];
  for (let l = 0; l < n; l++) { const r = ref[l], d = o[l], ls = new Float32Array(size * size); for (let i = 0; i < ls.length; i++) ls[i] = lum(r, i * 4); const cut = Float32Array.from(ls).sort()[ls.length >> 2];
    for (let i = 0, p = 0; p < r.length; i++, p += 4) {
      if (normal) { se += (r[p + 2] - d[p + 2]) ** 2; sa += (r[p + 3] - d[p + 3]) ** 2; if (i % 7 === 0) { const v = (z) => { const x = z[p] / 127.5 - 1.004, y = z[p + Y] / 127.5 - 1.004; return [x, y, Math.sqrt(Math.max(0, 1 - x * x - y * y))]; }, a = v(r), b = v(d); ang.push(Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)))) * 57.2958); } }
      else { for (let c = 0; c < 3; c++) se += (r[p + c] - d[p + c]) ** 2; sa += (r[p + 3] - d[p + 3]) ** 2; if (ls[i] <= cut) { dark += ((lum(d, p) - ls[i]) / (ls[i] + 0.002)) ** 2; dn++; } }
      const x = i % size; if (x < size - 1) { const g = Math.abs((d[p] - r[p]) - (d[p + 4] - r[p + 4])), k = (x + 1) % block[0] === 0 ? 0 : 2; bin2[k] += g; bin2[k + 1]++; }
    } }
  const N = n * size * size, ps = (s, k) => (10 * Math.log10(65025 / (s / (N * k) || 1e-9))).toFixed(1); ang.sort((a, b) => a - b); const seam = (bin2[0] / bin2[1]) / (bin2[2] / bin2[3]);
  const text = `${j.name} | ${disk.toFixed(3)} | ${(mem * full * full * 4 / 3 / 1048576).toFixed(2)} | ${normal ? `${(ang.reduce((a, b) => a + b, 0) / ang.length).toFixed(2)}, ${ang[Math.floor(ang.length * 0.95)].toFixed(2)} | ${Math.sqrt(se / N).toFixed(1)}, ${Math.sqrt(sa / N).toFixed(1)}` : `${ps(se, 3)} | ${ps(sa, 1)} | ${(100 * Math.sqrt(dark / dn)).toFixed(1)}`} | ${seam.toFixed(2)} | ${j.s.toFixed(0)}`; console.log(text); row(o, text);
}
// Лист: по два варианта в строке, внутри варианта слои рядом.
const H = 22, TW = n * (W * Z + 6), TH = W * Z + H, cols = 2, rows = Math.ceil(sheet.length / cols), im = Buffer.alloc(TW * cols * TH * rows * 3, 16);
sheet.forEach((t, k) => t.forEach((b, l) => { const X0 = (k % cols) * TW + l * (W * Z + 6), Y0 = Math.floor(k / cols) * TH + H; for (let y = 0; y < W * Z; y++) for (let x = 0; x < W * Z; x++) b.copy(im, ((Y0 + y) * TW * cols + X0 + x) * 3, ((y / Z | 0) * W + (x / Z | 0)) * 3, ((y / Z | 0) * W + (x / Z | 0)) * 3 + 3); }));
mkdirSync(dirname(out), { recursive: true }); writeFileSync(join(tmp, 's.ppm'), Buffer.concat([Buffer.from(`P6 ${TW * cols} ${TH * rows} 255
`), im]));
execFileSync('magick', [join(tmp, 's.ppm'), '-font', ['/System/Library/Fonts/Supplemental/Arial.ttf', '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'].find(existsSync) ?? 'Helvetica', '-fill', 'white', '-pointsize', '15', ...names.flatMap((t, k) => ['-annotate', `+${(k % cols) * TW + 4}+${Math.floor(k / cols) * TH + 16}`, t.replaceAll('%', '%%')]), out]); rmSync(tmp, { recursive: true });
