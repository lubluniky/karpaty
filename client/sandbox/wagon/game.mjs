// Вагон в настоящей игре: снимки, гость за окном по кадрам, съёмка отражения и цена кадра.
//   tools/qa/gpu.sh cabin --run 'node client/sandbox/wagon/game.mjs [имя …]'   → out/v-<имя>-<размер>.png, числа в конце
import { mkdirSync } from 'node:fs';
import { goto, launch, openFrozen, serve, stats } from '../../../tools/qa/page.mjs';

const page = 'index.html?auto=1&fake=1&spot=wagon&speed=12&n=0&calm=1', at = (x, z, yaw, pitch = -4, held = 4) => ({ s: 900, v: 12, frame: 2, x, z, yaw, pitch, held });
const VIEW = {
  k1: at(-0.3, 1.0, -24, -8), k1m: at(-0.3, 1.0, 24, -8), aisle: at(0, -2.6, 0), back: at(0, 3, 180), glass: at(-0.2, 2.2, -90, 0), glassm: at(-0.2, 2.2, 90, 0), table: at(-0.4, 1.7, -40, -32), ghost: at(0.1, 1.0, -100, 2),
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
// живая страница: сколько стоит каждый шаг съёмки и сколько раз он случился
if (!only.length || only.includes('cost')) {
  const b = await launch(), p = await openFrozen(b, srv.url, { page }, { frozen: false, size: '1194x834' });
  out.push(['съёмка', await p.evaluate(async () => {
    const { engine: e, game: g } = globalThis.karpaty, i = e.renderer.info, gl = e.renderer.getContext(), rows = [], real = g.roll.shoot.bind(g.roll); let again = 0; g.roll.shoot = () => { again++; real(); };
    i.autoReset = false; const jobs = [...g.roll.saloons.entries()].flatMap(([f, w]) => w.shoot().map((j, k) => [f, k, j]));
    for (const [f, k, j] of jobs) { await new Promise(requestAnimationFrame); const c = i.render.calls, q = i.render.triangles, t = performance.now(); j(); const cpu = performance.now() - t; gl.finish(); rows.push(`вагон ${f} шаг ${k}: ${i.render.calls - c} вызовов, ${Math.round((i.render.triangles - q) / 1000)} тыс., ${cpu.toFixed(1)} мс, с картой ${(performance.now() - t).toFixed(1)}`); }
    await new Promise((r) => setTimeout(r, 4000)); return rows.join('; ') + `; сама игра за 4 с сняла ещё ${again} раз`;
  })]); await b.close();
}
// событие сервера и мигающая лампа: слушателя «figure» ловим при подписке и шлём ему то же, что шлёт сеть
if (!only.length || only.includes('note')) {
  const b = await launch(), c = await b.newContext({ viewport: { width: 1194, height: 834 } }), q = { page, at: VIEW.ghost };
  await c.addInitScript(() => { const push = Array.prototype.push; Array.prototype.push = function (...a) { for (const f of a) if (typeof f === 'function' && String(f).includes('figure')) push.call((globalThis.heard ??= []), f); return push.apply(this, a); }; });
  b.karpaty = { '1194x834@1false': c }; const p = await openFrozen(b, srv.url, q); await goto(p, q, 90);
  out.push(['событие', await p.evaluate(() => {
    const g = globalThis.karpaty.game, n = globalThis.karpaty.net, w = g.roll.saloons.get(2), step = globalThis.karpatyStep, say = (v) => { for (const f of globalThis.heard) f('figure', v); }, r = [], on = () => (w.pane ? w.pane.id : 'пусто');
    r.push(`слушателей ${globalThis.heard?.length}`); say({ frame: 3, window: 'r3', sec: 4 }); r.push(`чужой вагон: ${on()}`); say({ frame: 2, window: 'zz', sec: 4 }); r.push(`нет такого окна: ${on()}`);
    say({ frame: 2, window: 'r3', sec: 4 }); step(60); r.push(`своё: ${on()}, за стеклом ${!!w.ghost.root.parent}, свет ${w.level.toFixed(2)}`);
    g.hero.place(1, 0.55, 1.05, -2.2, 0, n.state.frames, globalThis.karpaty.world); step(45); r.push(`вышел из вагона: ${on()}, за стеклом ${!!w.ghost.root.parent}, свет ${w.level.toFixed(2)}`);
    g.hero.place(2, 0.1, 1.05, 1, 0, n.state.frames, globalThis.karpaty.world); step(10); say({ frame: 2, window: 'r3', sec: 4 }); step(60); g.roll.saloons.get(2).calm('r3'); step(45); r.push(`заколотили: ${on()}`);
    const lamps = [...n.state.entities.values()].filter((e) => e.typeName === 'lamp' && e.frame === 2), was = lamps.map((e) => e.state); lamps.forEach((e) => { e.state |= 33; }); const row = []; for (let i = 0; i < 36; i++) { step(5); row.push(w.level.toFixed(2)); } r.push(`ламп ${lamps.length}, мигают 3 с: ${row.join(' ')}`);
    lamps.forEach((e) => { e.state = 4; }); step(60); r.push(`погасли: ${w.level.toFixed(2)}`); lamps.forEach((e, i) => { e.state = was[i]; }); step(60); r.push(`снова горят: ${w.level.toFixed(2)}`); return r.join('; ');
  }), [...new Set(p.errors)].join(' | ')]); await b.close();
}
// запись видения, 6 с по 15 кадров: только по имени film. Собрать: ffmpeg -framerate 15 -i out/film/%03d.jpg film.mp4
if (only.includes('film')) {
  mkdirSync('out/film', { recursive: true }); const b = await launch(), q = { page, at: VIEW.ghost }, p = await openFrozen(b, srv.url, q); await goto(p, q, 90);
  for (let i = 0; i < 90; i++) { await p.evaluate((i) => { if (i === 10) globalThis.karpaty.game.roll.saloons.get(2).figure('r3', 4); globalThis.karpatyStep(4); }, i); await p.screenshot({ path: `out/film/${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 88, animations: 'disabled' }); }
  await b.close();
}
srv.close(); for (const l of out) console.log(l.join('  '));
