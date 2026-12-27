// Сколько видеопамяти возьмёт игра на iPad: там сжатые текстуры лежат в ASTC, на картах для ПК в BC7, и число с карты завышено.
//   tools/qa/gpu.sh astc --run 'node tools/qa/astc.mjs'     --size 1194x834@1.6,912x420@1.75;  --query 'spot=wagon&n=4'
// Одна и та же игра дважды: настоящая карта и программный SwiftShader, он умеет ASTC. Считаем байты по вызовам WebGL, скорость здесь не меряется.
import { heavy, launch, openFrozen, serve, stats } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const srv = await serve(), sizes = flag('size', '1194x834@1.6,912x420@1.75').split(',').map((s) => s.split('@')), query = flag('query', 'spot=wagon&speed=5&rain=1&n=4'); let bad = 0;
await Promise.all(sizes.flatMap(([size, dpr]) => [false, true].map(async (soft) => {
  const b = await launch(soft ? { soft } : { gpu: true }); try {
    const p = await openFrozen(b, srv.url, { page: `index.html?auto=1&fake=1&${query}${soft ? '&fmt=astc' : ''}` }, { size, dpr: Number(dpr) }); await p.evaluate(() => globalThis.karpatyStep(12));
    const s = await stats(p), top = await heavy(p, 400), zip = top.filter((t) => /ASTC|BC7|BPTC|0x8e8|0x93|36492|378/i.test(t[1])).reduce((a, t) => a + t[0], 0);
    console.log(`\n${size}@${dpr} ${soft ? 'ASTC, как на iPad' : 'карта, BC7'}: видеопамять ${s.mb} МБ, из них сжатые ${zip.toFixed(1)}\n${top.slice(0, 12).map((t) => `    ${t.join('  ')}`).join('\n')}`);
  } catch (e) { bad = 1; console.error(`${size} ${soft ? 'ASTC' : 'карта'}: ${String(e).slice(0, 300)}`); } finally { await b.close(); }
})));
srv.close(); process.exit(bad);
