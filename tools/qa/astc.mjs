// Сколько видеопамяти возьмёт игра на iPad: там сжатые текстуры лежат в ASTC (блоки 5×5, 6×6…), на картах для ПК в BC7 (байт на точку), и число с карты завышено.
//   tools/qa/gpu.sh astc --run 'node tools/qa/astc.mjs'     --size 1194x834@1.6,912x420@1.75;  --query 'spot=wagon&n=4'
// Берём файлы, которые страница и правда загрузила, читаем в заголовках KTX2 размер и блок и пересчитываем. Сверка: сумма по BC7 должна сойтись со счётчиком вызовов WebGL.
import { readFileSync } from 'node:fs';
import { heavy, launch, openFrozen, serve, stats } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, root = new URL('../../', import.meta.url).pathname, MB = 1048576;
/** Один KTX2: байты в BC7 и в ASTC вместе с мипами и слоями. */
const ktx = (b, name) => {
  const u = (o) => b.readUInt32LE(o), w = u(20), h = u(24), n = Math.max(1, u(32)) * Math.max(1, u(36)) * Math.max(1, u(28)), levels = Math.max(1, u(40)), d = u(48), bx = b[d + 16] + 1, by = b[d + 17] + 1, size = (x, y, k = 16) => { let s = 0; for (let l = 0; l < levels; l++) s += Math.ceil(Math.max(1, w >> l) / x) * Math.ceil(Math.max(1, h >> l) / y) * k * n; return s; };
  const etc = b[d + 12] === 163 && b.readUInt16LE(d + 10) < 56; // ETC1S без прозрачности (один канал в описании) загрузчик на Apple отдаёт в ETC2: 8 байт на блок, а не 16
  return { name, w, h, n, bx, by, model: b[d + 12], bc7: size(4, 4), astc: etc ? size(4, 4, 8) : size(bx, by) };
};
const read = (path) => { const f = `${root}dist${path}`, b = readFileSync(f), name = path.split('/').pop(); if (path.endsWith('.ktx2')) return [ktx(b, name)]; const len = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + len)), bin = 28 + len; return (j.images ?? []).filter((i) => i.mimeType === 'image/ktx2').map((i, k) => { const v = j.bufferViews[i.bufferView]; return ktx(b.subarray(bin + (v.byteOffset ?? 0), bin + (v.byteOffset ?? 0) + v.byteLength), `${name}#${i.name ?? k}`); }); };

const srv = await serve(), roomy = (b) => { const open = b.newContext.bind(b); b.newContext = async (o) => { const c = await open(o); await c.addInitScript(() => performance.setResourceTimingBufferSize(9000)); return c; }; return b; }; // браузер помнит только 250 файлов
for (const [size, dpr] of flag('size', '1194x834@1.6,912x420@1.75').split(',').map((s) => s.split('@'))) {
  const b = roomy(await launch({ gpu: true })), p = await openFrozen(b, srv.url, { page: `index.html?auto=1&fake=1&${flag('query', 'spot=wagon&speed=5&rain=1&n=4')}` }, { size, dpr: Number(dpr) }); await p.evaluate(() => globalThis.karpatyStep(30));
  const s = await stats(p), zip = (await heavy(p, 1000)).filter((t) => /0x8e8[cd]|0x8e8[ef]/i.test(t[1])).reduce((a, t) => a + t[0], 0), files = await p.evaluate(() => [...new Set(performance.getEntriesByType('resource').map((r) => new URL(r.name).pathname).filter((f) => /\.(ktx2|glb)$/.test(f)))]); await b.close();
  const all = files.flatMap(read), sum = (k) => all.reduce((a, t) => a + t[k], 0) / MB, bc7 = sum('bc7'), astc = sum('astc');
  console.log(`\n${size}@${dpr}: на карте ${s.mb} МБ, из них сжатые ${zip.toFixed(1)}; по файлам BC7 ${bc7.toFixed(1)}, ASTC ${astc.toFixed(1)} МБ (текстур ${all.length}, файлов ${files.length})\n  на iPad и iPhone: ${(s.mb - zip + zip * astc / bc7).toFixed(0)} МБ`);
  if (Math.abs(bc7 - zip) > zip * 0.1) console.log(`  СВЕРКА НЕ СОШЛАСЬ: по файлам ${bc7.toFixed(1)}, по WebGL ${zip.toFixed(1)}, число примерное`);
  for (const t of all.sort((x, y) => y.astc - x.astc).slice(0, 14)) console.log(`    ${(t.astc / MB).toFixed(1).padStart(5)} МБ ASTC ${t.bx}×${t.by}, ${(t.bc7 / MB).toFixed(1).padStart(5)} BC7  ${t.w}×${t.h}×${t.n}  ${t.name}`);
}
srv.close();
