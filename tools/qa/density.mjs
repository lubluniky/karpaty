// Автоплотность на настоящей видеокарте: что с долей разрешения при пустой карте, тяжёлом скрипте, заминках и тяжёлой сцене.
//   tools/qa/gpu.sh engine --run 'node tools/qa/density.mjs [--dist dist] [--sec 10]'
// Часы здесь живые, поэтому числа чуть гуляют. Код 1, если плотность упала не из-за видеокарты, не вернулась или дёргалась.
import { join } from 'node:path';
import { launch, serve } from './page.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const sec = Number(arg('sec', '10')), srv = await serve(join(process.cwd(), arg('dist', 'dist'))), b = await launch(), bad = [];
const open = async (extra = '') => {
  const c = await b.newContext({ viewport: { width: 1194, height: 834 }, deviceScaleFactor: 2 }), p = await c.newPage(); p.on('pageerror', (e) => bad.push(e.message));
  await p.goto(`${srv.url}sandbox/engine.html?load=1&q=high${extra}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000 }); return p;
};
/** Нагрузка на sec секунд. Доля и число её смен берутся у регулятора, длина кадра — по своим меткам. */
const phase = (p, load, s) => p.evaluate(([load, s]) => new Promise((done) => {
  const z = globalThis.karpaty, g = z.engine.governor, t0 = performance.now(), from = g.scale; Object.assign(z.load, { gpu: 0, cpu: 0, hitch: 0 }, load);
  let last = t0, was = from, n = 0, sum = 0, long = 0, turns = 0, low = from; const path = [];
  const tick = (t) => {
    const now = performance.now(), d = now - last; last = now; n++; sum += d; if (d > 50) long++;
    if (g.scale !== was) { was = g.scale; turns++; low = Math.min(low, was); path.push(`${((now - t0) / 1000).toFixed(1)}с→${was.toFixed(2)}`); }
    if (now - t0 < s * 1000) requestAnimationFrame(tick); else done({ from, to: g.scale, low, turns, frame: sum / n, long, js: z.engine.stats.js, gpu: z.engine.stats.gpu ?? null, dpr: z.engine.stats.dpr, path });
  }; requestAnimationFrame(tick);
}), [load, s]);
const say = (name, r) => console.log(`${name.padEnd(30)} доля ${r.from.toFixed(2)} → ${r.to.toFixed(2)}, смен ${r.turns}, кадр ${r.frame.toFixed(1)} мс, длинных ${r.long}, скрипт ${r.js.toFixed(1)}, видеокарта ${r.gpu === null ? '—' : r.gpu.toFixed(1)}  ${r.path.join(' ')}`);
const must = (ok, text) => { if (!ok) bad.push(text); };
try {
  const p = await open(); console.log(await p.evaluate(() => { const g = globalThis.karpaty.engine.renderer.getContext(), i = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(i.UNMASKED_RENDERER_WEBGL); }));
  // Сколько витков дают кадр около 28 мс на полном разрешении: подбираем на странице с прибитой плотностью.
  const q = await open(`&dpr=${await p.evaluate(() => { const e = globalThis.karpaty.engine; return e.stats.dpr / e.governor.scale; })}`); let n = 500, f = 0; for (; n < 4e5; n *= 1.5) { f = (await phase(q, { gpu: Math.round(n) }, 1)).frame; if (f > 27) break; } await q.context().close(); n = Math.round(n); console.log(`тяжёлая сцена: ${n} витков, ${f.toFixed(1)} мс на полном разрешении`);
  // Подбор грузил карту соседней страницей: даём плотности вернуться и смотрим, за сколько.
  let r = await phase(p, {}, 14); say('карта свободна', r); must(r.to === 1, 'свободная карта: доля не полная');
  r = await phase(p, { cpu: 25 }, sec); say('скрипт 25 мс', r); must(r.low === r.from, 'плотность упала из-за скрипта');
  r = await phase(p, { hitch: 150, every: 3 }, sec * 1.5); say('заминка 150 мс каждые 3 с', r); must(r.low === r.from, 'плотность упала из-за заминки');
  r = await phase(p, { gpu: n }, sec * 1.5); say('тяжёлая сцена', r); must(r.to < 0.9, 'тяжёлая сцена: плотность не снизилась'); must(r.turns <= 5, 'тяжёлая сцена: дёргается');
  r = await phase(p, {}, sec * 1.5); say('снова легко', r); must(r.to === 1, 'плотность не вернулась');
  if (!process.argv.includes('--one')) { const two = await open(), rs = await Promise.all([phase(p, {}, sec), phase(two, {}, sec)]); rs.forEach((x, i) => { say(`две игры в браузере, ${i + 1}-я`, x); must(x.to === 1, 'две игры: доля не полная'); }); }
} finally { await b.close(); srv.close(); }
for (const x of new Set(bad)) console.log('ПЛОХО:', x);
process.exit(bad.length ? 1 : 0);
