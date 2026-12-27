// Вагон в настоящей игре: снимки, гость за окном по кадрам, съёмка отражения и цена кадра.
//   tools/qa/gpu.sh cabin --run 'node client/sandbox/wagon/game.mjs [имя …]'   → out/v-<имя>-<размер>.png, числа в конце
import { mkdirSync } from 'node:fs';
import { goto, launch, openFrozen, serve, stats } from '../../../tools/qa/page.mjs';

const page = 'index.html?auto=1&fake=1&spot=wagon&speed=12&n=0&calm=1', at = (x, z, yaw, pitch = -4, held = 4) => ({ s: 900, v: 12, frame: 2, x, z, yaw, pitch, held });
const VIEW = {
  k1: at(-0.3, 1.0, -24, -8), k1m: at(-0.3, 1.0, 24, -8), aisle: at(0, -2.6, 0), back: at(0, 3, 180), glass: at(-0.2, 2.2, -90, 0), glassm: at(-0.2, 2.2, 90, 0), table: at(-0.4, 1.7, -40, -32), ghost: at(-0.3, 2.0, -75, 0),
};
const only = process.argv.slice(2), names = Object.keys(VIEW).filter((n) => !only.length || only.includes(n)), out = [], srv = await serve(); mkdirSync('out', { recursive: true });
const run = async (size, b, mine) => {
  for (const n of mine) {
    const q = { page, at: VIEW[n] }, p = await openFrozen(b, srv.url, q, { size }); await goto(p, q, 90);
    await p.screenshot({ path: `out/v-${n}-${size}.png`, animations: 'disabled' });
    // видение: шаги по 1/60 с, снимок в каждую из отметок
    if (n === 'ghost') { const w = await p.evaluate(() => { const l = globalThis.karpaty.game.roll.saloons.get(2), h = globalThis.karpaty.game.hero; return l.panes.map((x) => x.id + ':' + l.figure.length).join(' ') + (l.figure('r3', 4) ? ' вышел' : ' не вышел'); }); let was = 0;
      for (const t of [0.1, 0.3, 1.2, 3.2, 4.1, 5]) { await p.evaluate((k) => globalThis.karpatyStep(k), Math.round((t - was) * 60)); was = t; await p.screenshot({ path: `out/v-ghost${t}-${size}.png`, animations: 'disabled' }); } out.push(['видение', w]); }
    out.push([n, size, JSON.stringify(await stats(p)), [...new Set(p.errors)].join(' | ').slice(0, 300)]); await p.close();
  }
};
await Promise.all(['1194x834', '912x420'].flatMap((size) => [0, 1].map(async (half) => { const b = await launch(); try { await run(size, b, names.filter((_, i) => i % 2 === half)); } finally { await b.close(); } })));
srv.close(); for (const l of out) console.log(l.join('  '));
