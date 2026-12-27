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
    i.autoReset = false; const jobs = [...g.roll.saloons.entries()].map(([f, w]) => [f, 0, () => w.shoot()]);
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
// отражение, снятое при погашенных лампах, обязано совпасть с обычным: v-lit и v-dark
if (!only.length || only.includes('dark')) {
  const b = await launch();
  for (const dark of [false, true]) { const q = { page, at: VIEW.k1m }, p = await openFrozen(b, srv.url, q); await goto(p, q, 90);
    out.push(['темнота', dark, await p.evaluate((dark) => { const { game: g, net: n } = globalThis.karpaty, w = g.roll.saloons.get(2), step = globalThis.karpatyStep, l = [...n.state.entities.values()].filter((e) => e.typeName === 'lamp'), was = l.map((e) => e.state); if (dark) l.forEach((e) => { e.state = 4; }); step(60); const at = w.level; g.roll.shoot(); step(20); l.forEach((e, i) => { e.state = was[i]; }); step(100); return `свет при съёмке ${at.toFixed(2)}, потом ${w.level.toFixed(2)}`; }, dark)]);
    await p.screenshot({ path: `out/v-${dark ? 'dark' : 'lit'}.png`, animations: 'disabled' }); await p.close(); }
  await b.close();
}
// напарник стоит вплотную к точке съёмки: в стекле его быть не должно. was — как снималось раньше, прямо с ним
if (!only.length || only.includes('mate')) await Promise.all(['1194x834', '912x420'].map(async (size) => {
  const b = await launch(), q = { page, at: VIEW.aisle }, p = await openFrozen(b, srv.url, q, { size }); await goto(p, q, 90);
  const pose = (x, z, n, how) => p.evaluate(([x, z, n, how]) => {
    const { game: g, engine: e } = globalThis.karpaty, v = g.beings.mate, w = g.roll.saloons.get(2), put = () => { v.e.frame = 2; v.e.x = x; v.e.z = z; v.e.y = 1.05; v.e.yaw = 3.1; v.e.anim = 0; v.e.speed = 0; };
    const real = g.beings.update.bind(g.beings); g.beings.update = (...a) => { put(); real(...a); }; // после сети, чтобы бот не сел и не ушёл
    globalThis.karpatyStep(how ? 40 : 1); if (how) { put(); v.root.position.set(x, 1.05, z); v.root.updateWorldMatrix(true, true); }
    if (how === 'was') w.glass.shoot(e.renderer, e.scene); if (how === 'now') w.shoot();
    globalThis.karpatyStep(n); g.beings.update = real;
  }, [x, z, n, how]);
  for (const how of ['was', 'now']) { await pose(0.3, 0.05, 1, how); await pose(-0.3, 0.4, 30); await p.screenshot({ path: `out/v-mate-${how}-${size}.png`, animations: 'disabled' }); }
  // и с ним у окна, глядя в стекло
  await goto(p, { page, at: VIEW.k1m }, 30); await pose(0.62, 1.7, 30); await p.screenshot({ path: `out/v-mate-window-${size}.png`, animations: 'disabled' });
  out.push(['напарник', size, JSON.stringify(await stats(p)), [...new Set(p.errors)].join(' | ').slice(0, 300)]); await b.close();
}));
// кто виден в миг съёмки, если в вагоне напарник, безликие и гость за окном; и сколько раз игра снимает сама за 20 с в толпе
if (!only.length || only.includes('crowd')) {
  const b = await launch(), q = { page: page.replace('n=0&calm=1', 'n=3'), at: VIEW.aisle }, p = await openFrozen(b, srv.url, q); await goto(p, q, 90);
  out.push(['толпа', await p.evaluate(() => {
    const { game: g, net: n, engine: e } = globalThis.karpaty, w = g.roll.saloons.get(2), G = g.roll.groups[2], step = globalThis.karpatyStep, who = [], kinds = () => [...n.state.entities.values()].filter((x) => x.frame === 2 && (x.kind === 1 || x.typeName === 'passenger')).length;
    let times = 0; const real = w.glass.shoot; w.glass.shoot = (...a) => { times++; who.length = 0; for (const o of G.children) if (o.visible && !o.isLight) who.push(o === w.unit ? 'вагон' : o === w.steam ? 'пар' : o === w.glass.root ? 'стекло' : w.things.some((v) => v.root === o) ? 'вещь' : 'ЧУЖОЙ ' + (o.name || o.type)); real(...a); };
    const all = [...n.state.entities.values()].filter((x) => x.typeName === 'passenger'); all.forEach((x, i) => { x.frame = 2; x.x = 0.2 * i; x.z = i - 1; x.y = 1.05; });
    w.figure('r3', 30); step(60); const people = G.children.filter((o) => o.visible && !o.isLight && o !== w.unit && o !== w.steam && o !== w.glass.root && !w.things.some((v) => v.root === o)).length;
    step(1200); const own = times; const gone = G.children.filter((o) => !o.visible); w.shoot(); const left = G.children.filter((o) => !o.visible && !gone.includes(o)), back = left.length;
    return `безликих ${all.length}, в вагоне людей ${people}; за 20 с сама сняла ${own} раз; при съёмке видны: ${who.join(', ')}; камера ${e.camera.visible}; осталось спрятанных ${back}, спрятано и до съёмки: ${gone.map((o) => o.name || o.type).join(', ') || 'никого'}`;
  }), [...new Set(p.errors)].join(' | ').slice(0, 300)]); await b.close();
}
// запись, 6 с по 15 кадров: film — видение, blink — мигают обе лампы. Собрать: ffmpeg -framerate 15 -i out/film/%03d.jpg film.mp4
for (const what of ['film', 'blink']) if (only.includes(what)) {
  mkdirSync(`out/${what}`, { recursive: true }); const b = await launch(), q = { page, at: what === 'film' ? VIEW.ghost : VIEW.k1 }, p = await openFrozen(b, srv.url, q); await goto(p, q, 90);
  if (what === 'blink') await p.evaluate(() => { for (const e of globalThis.karpaty.net.state.entities.values()) if (e.typeName === 'lamp') e.state |= 33; });
  for (let i = 0; i < 90; i++) { await p.evaluate(([i, on]) => { if (on && i === 10) globalThis.karpaty.game.roll.saloons.get(2).figure('r3', 4); globalThis.karpatyStep(4); }, [i, what === 'film']); await p.screenshot({ path: `out/${what}/${String(i).padStart(3, '0')}.jpg`, type: 'jpeg', quality: 88, animations: 'disabled' }); }
  await b.close();
}
// фонарь стрелки идёт в 3 см от борта: два одинаковых проезда — как есть и вовсе без фонаря с ореолом. Внутри вагона оба должны совпасть. На карте больше двух браузеров сразу не держать
if (!only.length || only.includes('fonar')) await Promise.all(['est', 'bez-fonarya'].map(async (what) => {
  mkdirSync(`out/fonar/${what}`, { recursive: true }); const b = await launch(), q = { page, at: VIEW.k1 }, p = await openFrozen(b, srv.url, q); await goto(p, q, 90);
  for (let i = 0; i < 32; i++) {
    const at = await p.evaluate(([what, i]) => {
      const e = globalThis.karpaty.engine, off = () => { e.scene.traverse((o) => { if (o.name === 'track-halo' && what !== 'est') o.material.visible = false; if (o.isPointLight && what === 'bez-fonarya' && o.color.g > 2 * o.color.r) o.color.set(0); }); };
      e.scene.onBeforeRender = off; globalThis.karpatyStep(4); const G = globalThis.karpaty.game.roll.groups[2]; let z = null; e.scene.traverse((o) => { if (o.isPointLight && o.color.g > 2 * o.color.r) z = +G.worldToLocal(o.position.clone()).z.toFixed(1); }); return z;
    }, [what, i]);
    if (i >= 18 && i < 31) await p.screenshot({ path: `out/fonar/${what}/${i}.png`, animations: 'disabled' }); if (what === 'est' && i >= 18) out.push([`кадр ${i}`, `фонарь z ${at}`]);
  }
  await b.close();
}));
srv.close(); for (const l of out) console.log(l.join('  '));
