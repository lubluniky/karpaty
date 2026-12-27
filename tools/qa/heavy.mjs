// Самая тяжёлая точка главы 1: поезд отходит под дождём, вокруг десять безбилетников, окна забиты, в вагоне двое.
//   tools/qa/gpu.sh heavy --run 'node tools/qa/heavy.mjs'     --n 10 безбилетников;  --boards 9 забитых окон (обычный случай главы: --n 4 --boards 2);  --size 1194x834@1.6,912x420@1.75;  --secs 12 живого замера;  --shots;  --live
// 1) время стоит: обходим места, крутим голову по 45°, ищем максимум вызовов и треугольников, раскладываем его по хозяевам и проходам;
// 2) время живое: в самой тяжёлой точке меряем JS кадра и промежутки между кадрами, одна страница и две рядом, плотность при этом выбирает движок.
// JS здесь — процессор сервера, а не Мака: сравнивать до и после можно, с потолком 3 мс — примерно.
import { mkdirSync, writeFileSync } from 'node:fs';
import { goto, launch, openFrozen, serve, stats, throttle } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const N = Number(flag('n', '10')), B = Number(flag('boards', '9')), secs = Number(flag('secs', '12')), out = flag('out', 'out'), sizes = flag('size', '1194x834@1.6,912x420@1.75').split(',').map((s) => s.split('@'));
const page = `index.html?auto=1&fake=1&spot=wagon&speed=5&rain=1&n=${N}`, S = 140;
const PLACES = {
  салон: { frame: 2, x: 0, z: -2.6, held: 4 }, 'салон, перед': { frame: 2, x: 0, z: 3, held: 2 }, тамбур: { frame: 2, x: 0, z: 4.7, held: 2 }, мастерская: { frame: 3, x: 0, z: 1.5, held: 2 }, кабина: { frame: 1, x: 0.3, z: -2.2, held: 2 }, 'у поезда': { frame: 0, near: S - 14, off: 6, held: 2 }, 'за поездом': { frame: 0, near: S - 32, off: 0.5, held: 2 },
};
const srv = await serve(); mkdirSync(out, { recursive: true }); const report = {}, bad = [];

/** Щиты на все окна и десять безбилетников по местам: четверо висят на окнах, двое в вагоне, четверо стоят рядом. Каждый кадр, поверх сервера понарошку. */
const stage = (p) => p.evaluate(([S, N, B]) => {
  const z = globalThis.karpaty, s = z.net.state, seed = [...s.entities.values()].find((e) => e.kind === 2); if (!seed) return 0;
  for (let n = [...s.entities.values()].filter((e) => e.kind === 2).length; n < N; n++) { const e = { ...seed, id: 900000 + n }; s.entities.set(e.id, e); z.game.beings.add(e); } const put = () => {
    const t = s.train; t.s = S; let i = 0, w = 0; for (const e of s.entities.values()) { if (e.typeName === 'window') { if (w++ < B) e.state |= 8; else e.state &= ~8; } if (e.typeName === 'door') e.state &= ~2; if (e.kind !== 2) continue; const k = i++; e.state = 1; e.speed = k < 4 ? 1.4 : 0;
      if (k < 4) { const r = { x: 0, y: 0, z: 0, yaw: 0 }; z.world.railAt(S - 8 - k * 5, r); const q = 3.4 * (k % 2 ? 1 : -1); e.frame = 0; e.x = r.x + Math.cos(r.yaw) * q; e.z = r.z - Math.sin(r.yaw) * q; e.y = 0; } else if (k < 8) { e.frame = 2; e.x = k % 2 ? 1.65 : -1.65; e.z = k < 6 ? -2 : 2; e.y = 0.7; } else { e.frame = 2; e.x = 0; e.y = 1.05; e.z = k === 8 ? 0.4 : 1.8; } }
      return i; }; const g = z.game, old = g.update.bind(g); g.update = (...a) => { put(); return old(...a); }; return put();
}, [S, N, B]);
/** Кто рисует: каждый вызов приписан вещи, существу или вагону. */
const who = (p) => p.evaluate(() => {
  const z = globalThis.karpaty, r = z.engine.renderer, by = new Map(), own = new Map(), old = r.renderBufferDirect;
  for (const v of z.game.beings.list) if (v.root) own.set(v.root, v.kind === 2 ? 'безбилетники' : v.partner ? 'напарник' : `вещь ${v.name}`);
  z.game.roll.groups.forEach((g, i) => g && own.set(g, `вагон ${i}`));
  const name = (o) => { let last = o, car = '', part = ''; for (let q = o; q; q = q.parent) { const n = own.get(q); if (n && !n.startsWith('вагон')) return n; if (n) return `${n}: ${part || o.name || o.type}`; if (q === z.engine.camera) return 'руки'; if (q === z.engine.scene || q === z.engine.world) return `мир: ${last.name || o.name || last.type}`; if (q.name) part = q.name; last = q; } return `полный экран: ${o.material?.name || o.name || 'проход'}`; };
  r.renderBufferDirect = function (c, s, g, m, o, k) { const b = r.info.render.triangles, was = r.info.render.calls, sh = m.isMeshDepthMaterial || m.isMeshDistanceMaterial || c.isShadowCamera || m.name?.includes('epth') || (c !== z.engine.camera && !c.isPerspectiveCamera && o.castShadow), key = `${name(o)}${sh ? ' (тень)' : ''}`; old.call(this, c, s, g, m, o, k); const q = by.get(key) ?? [0, 0]; q[0] += r.info.render.calls - was; q[1] += r.info.render.triangles - b; by.set(key, q); };
  globalThis.karpatyStep(1); r.renderBufferDirect = old; return [...by].filter(([, v]) => v[0]).map(([k, v]) => [k, ...v]).sort((a, b) => b[1] - a[1]);
});
/** Живое время: JS кадра, промежутки, плотность. */
/** На что уходит скрипт: выборка процессора за три секунды, мс на кадр. */
const profile = async (p) => { const c = await p.context().newCDPSession(p); await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 250 }); await p.evaluate(() => { globalThis.karpatyF = globalThis.karpaty.engine.renderer.info.render.frame; }); await c.send('Profiler.start'); await p.waitForTimeout(3000); const { profile: r } = await c.send('Profiler.stop'), id = new Map(r.nodes.map((n) => [n.id, n])), by = new Map(); r.samples.forEach((x, i) => { const f = id.get(x).callFrame; if (/^\((idle|program|root)/.test(f.functionName)) return; const k = `${f.functionName || '(без имени)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`; by.set(k, (by.get(k) ?? 0) + r.timeDeltas[i] / 1000); }); return [...by].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => [k, +(v / 180).toFixed(2)]); };
const live = (p, secs) => p.evaluate((secs) => new Promise((done) => {
  const e = globalThis.karpaty.engine, old = e.frame.bind(e), js = [], gap = [], dpr = [], gpu = []; let last = 0; const t0 = performance.now();
  e.frame = (dt) => { const t = performance.now(); old(dt); if (t - t0 > 2000) { js.push(performance.now() - t); if (last) gap.push(t - last); dpr.push(e.stats.dpr); if (e.stats.gpu !== undefined) gpu.push(e.stats.gpu); } last = t; };
  setTimeout(() => { e.frame = old; const q = (a, k) => [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * k))] ?? 0, m = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length); done({ frames: js.length, js: +m(js).toFixed(2), js50: +q(js, 0.5).toFixed(2), js99: +q(js, 0.99).toFixed(2), gap: +m(gap).toFixed(1), gap99: +q(gap, 0.99).toFixed(1), worst: +q(gap, 1).toFixed(0), over25: gap.filter((x) => x > 25).length, over50: gap.filter((x) => x > 50).length, over100: gap.filter((x) => x > 100).length, dpr: [Math.min(...dpr), Math.max(...dpr)].map((x) => +x.toFixed(2)), dprEnd: +dpr.at(-1).toFixed(2), gpu: gpu.length ? +m(gpu).toFixed(1) : null, quality: e.quality, calls: e.stats.calls }); }, secs * 1000 + 2000);
}), secs);
/** То же вместе с настоящей работой процессора: ожидание чужих задач сюда не входит. */
const honest = async (p, secs) => { const c = await p.context().newCDPSession(p); await c.send('Performance.enable', { timeDomain: 'threadTicks' }); const look = async () => { const { metrics } = await c.send('Performance.getMetrics'), g = (n) => metrics.find((m) => m.name === n)?.value ?? 0; return [g('TaskDuration'), g('ScriptDuration'), await p.evaluate(() => globalThis.karpaty.engine.renderer.info.render.frame)]; }; const n0 = await p.evaluate(() => { let n = 0; const f = () => { n++; requestAnimationFrame(f); }; requestAnimationFrame(f); globalThis.karpatyFrames = () => n; }); void n0; const a = await look(), f0 = await p.evaluate(() => globalThis.karpatyFrames()), r = await live(p, secs), z = await look(), f = (await p.evaluate(() => globalThis.karpatyFrames())) - f0; return { ...r, cpuTask: +((z[0] - a[0]) * 1000 / f).toFixed(2), cpuScript: +((z[1] - a[1]) * 1000 / f).toFixed(2) }; };
/** Живая страница: часы настоящие, качество и плотность решает движок, экран с плотностью устройства. */
async function open(size, dpr) { const b = await launch({ gpu: true }), [width, height] = size.split('x').map(Number), c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: Number(dpr) }), p = await c.newPage(); await p.addInitScript(() => localStorage.setItem('kin.lit', '1')); await p.goto(`${srv.url}${page}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000 }); await p.waitForFunction(() => [...globalThis.karpaty.net.state.entities.values()].some((e) => e.kind === 2), null, { timeout: 30000 }); return { b, p }; }
const stand = (p, q, yaw) => p.evaluate(([q, yaw, S]) => { const a = globalThis.karpaty, h = a.game.hero, w = a.world, f = a.net.state.frames; a.net.state.train.s = S; if (q.held && a.net.state.self.held !== q.held) a.net.act({ do: 7, n: q.held - 1 }); if (q.frame) h.place(q.frame, q.x, 1.05, q.z, yaw / 57.3, f, w); else { const r = { x: 0, y: 0, z: 0, yaw: 0 }; w.railAt(q.near, r); h.place(0, r.x + Math.cos(r.yaw) * q.off, 0, r.z - Math.sin(r.yaw) * q.off, r.yaw + yaw / 57.3, f, w); } h.pitch = -0.05; }, [q, yaw, S]);

// --live: только живой замер, в месте «за поездом», где вызовов больше всего
let peak = args.includes('--live') ? { q: PLACES['за поездом'], yaw: 0 } : null; const rows = [];
if (!peak) { // обход со стоящим временем: числа вызовов от размера окна почти не зависят, но у телефона шире кадр
  await Promise.all(sizes.map(async ([size, dpr]) => { const b = await launch({ gpu: true }); try {
    const p = await openFrozen(b, srv.url, { page }, { size, dpr: Number(dpr) }); await goto(p, {}, 240); const crowd = await stage(p); if (crowd < N) bad.push(`${size}: безбилетников ${crowd} из ${N}`); await goto(p, {}, 30);
    let top = null; for (const [name, q] of Object.entries(PLACES)) for (let yaw = 0; yaw < 360; yaw += 45) { await stand(p, q, yaw); const most = await p.evaluate(() => { const e = globalThis.karpaty.engine; let c = 0, t = 0; globalThis.karpatyStep(3); for (let i = 0; i < 4; i++) { globalThis.karpatyStep(1); c = Math.max(c, e.stats.calls); t = Math.max(t, e.stats.tris); } return [c, t]; }), s = { ...(await stats(p)), calls: most[0], tris: most[1] }; rows.push({ size, name, yaw, calls: s.calls, tris: s.tris }); if (!top || s.calls > top.calls) top = { ...s, name, q, yaw }; }
    const mine = rows.filter((r) => r.size === size), t = mine.reduce((a, r) => (r.tris > a.tris ? r : a)); await stand(p, top.q, top.yaw); await p.evaluate(() => globalThis.karpatyStep(6)); const owners = await who(p); if (args.includes('--shots')) await p.screenshot({ path: `${out}/heavy-${size}.png` });
    report[size] = { dpr, crowd, top, tris: t, owners }; if (!peak || top.calls > peak.calls) peak = top;
    console.log(`\n${size} @${dpr}: максимум ${top.calls} вызовов (${top.name}, ${top.yaw}°), в той же точке ${Math.round(top.tris / 1000)} тыс. треугольников, видеопамять ${top.mb} МБ; треугольников больше всего ${Math.round(t.tris / 1000)} тыс. (${t.name}, ${t.yaw}°)`);
    for (const n of Object.keys(PLACES)) { const l = mine.filter((r) => r.name === n); console.log(`  ${n.padEnd(14)} вызовы ${Math.min(...l.map((r) => r.calls))}–${Math.max(...l.map((r) => r.calls))}, до ${Math.round(Math.max(...l.map((r) => r.tris)) / 1000)} тыс.`); }
    const sum = owners.reduce((a, o) => a + o[1], 0); console.log(`  хозяева (${sum} вызовов):`); for (const [k, c, tr] of owners.slice(0, 40)) console.log(`    ${String(c).padStart(4)}  ${String(Math.round(tr / 1000)).padStart(4)} тыс.  ${k}`);
    { // то же там, где больше всего треугольников: экран и тень отдельно
      await stand(p, PLACES[t.name], t.yaw); await p.evaluate(() => globalThis.karpatyStep(6)); const heap = (await who(p)).sort((a, b) => b[2] - a[2]), shade = heap.filter(([k]) => k.endsWith('(тень)')), eye = heap.filter(([k]) => !k.endsWith('(тень)')), all = (l) => Math.round(l.reduce((a, o) => a + o[2], 0) / 1000); report[size].heap = { place: t.name, yaw: t.yaw, eye, shade };
      console.log(`  треугольники, ${t.name}, ${t.yaw}°: экран ${all(eye)} тыс., тень ${all(shade)} тыс.`); for (const [n, l] of [['экран', eye], ['тень', shade]]) for (const [k, c, tr] of l.slice(0, 10)) console.log(`    ${n.padEnd(5)} ${(tr / 1000).toFixed(1).padStart(6)} тыс. ${String(c).padStart(3)} выз.  ${k.replace(' (тень)', '')}`); }
    for (const e of new Set(p.errors)) bad.push(`${size}: ${e.slice(0, 200)}`);
  } catch (e) { bad.push(`${size}: ${String(e).slice(0, 300)}`); } finally { await b.close(); } }));
}
if (secs && peak) { // живое: сначала одна страница, потом две рядом, как в проходе вдвоём
  const run = async (list) => { const l = await Promise.all(list.map(([s, d]) => open(s, d))); try { await Promise.all(l.map(async ({ p }) => { await stage(p); await stand(p, peak.q, peak.yaw); })); const held = throttle(), r = await Promise.all(l.map(({ p }) => honest(p, secs))), hold = held(); for (const x of r) x.held = hold; if (l.length === 1) report.profile = await profile(l[0].p); return r; } finally { await Promise.all(l.map(({ b }) => b.close())); } };
  const one = await run([sizes[0]]), two = await run(sizes); report.live = { one, two }; console.log('\nживой замер в тяжёлой точке'); console.log(`  одна  ${sizes[0].join('@')}: ${JSON.stringify(one[0])}`); console.log(`  скрипт, мс на кадр: ${report.profile.map(([k, v]) => `${k} ${v}`).join('; ')}`); two.forEach((r, i) => console.log(`  две   ${sizes[i].join('@')}: ${JSON.stringify(r)}`));
}
srv.close(); writeFileSync(`${out}/heavy.json`, JSON.stringify({ ...report, rows }, null, 1));
if (bad.length) { console.error(`Беды: ${bad.length}\n${bad.join('\n')}`); process.exit(1); }
