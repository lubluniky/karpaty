// Люди в игре: скачали только тех, кого видно, вещи и карты ушедшего сняты с видеокарты, новый выходит без новых шейдеров.
//   npx vite build && node tools/qa/people.mjs [--mock] [--q high] [--out out/people]
// --mock: чьих файлов who-*, mavka-*, people-* ещё нет, тем в dist кладётся копия прежней фигуры. Так проверяется путь «файл есть».
// Хоста здесь нет, поэтому 404 на /stats — не ошибка.
// Код 1: лишний файл, прежняя фигура при живых файлах, память после смены выросла, шейдер собрался посреди игры или ошибка страницы.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { launch, openFrozen, serve, stats } from './page.mjs';
import { late, watchLate } from './late.mjs';

const args = process.argv, arg = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, out = arg('out', 'out/people'), M = 'dist/assets/models/', bad = [];
const HERO = JSON.parse(readFileSync('data/heroes.json', 'utf8')).heroes, of = (id) => HERO.find((h) => h.id === id), json = (n) => JSON.parse(readFileSync(`${M}${n}.json`, 'utf8')), has = (n) => existsSync(`${M}${n}.json`);
const copy = (from, to, more) => { if (has(to)) return; copyFileSync(`${M}${from}.glb`, `${M}${to}.glb`); writeFileSync(`${M}${to}.json`, JSON.stringify({ ...json(from), id: to, ...more })); };
if (args.includes('--mock')) { for (const b of ['m', 'f']) copy(`partner-${b}`, `people-${b}`, { hips: [0, 0.95, 0] }); for (const h of HERO) { const b = h.fig ? 'f' : 'm'; copy(`partner-${b}`, `who-${h.key}`, { clips_from: `people-${b}`, hips: [0, 0.95, 0] }); copy(`mavka-${b}`, `mavka-${h.key}`, { like: `who-${h.key}`, clips_from: `people-${b}` }); } }
/** Какие файлы нужны человеку. */
const files = (id, twin) => { const h = of(id), b = h.fig ? 'f' : 'm', own = has(`who-${h.key}`); return own ? [`who-${h.key}`, `people-${b}`, ...(twin ? [has(`mavka-${h.key}`) ? `mavka-${h.key}` : ''] : [])] : [`partner-${b}`, ...(twin ? [`mavka-${b}`] : [])]; };
mkdirSync(out, { recursive: true }); const srv = await serve(), b = await launch();
await Promise.all([1, 2].map(async (ch) => {
  const say = (t) => console.log(`[глава ${ch}] ${t}`), fail = (t) => { bad.push(`глава ${ch}: ${t}`); }, twin = ch === 2, got = new Set(), c = await b.newContext({ viewport: { width: 1194, height: 834 } }); await c.addInitScript(watchLate);
  c.on('request', (q) => { const m = /models\/((?:who|partner|mavka|people)-[\w-]+)\.glb/.exec(q.url()); if (m) got.add(m[1]); });
  const p = await openFrozen({ newContext: () => c }, srv.url, { page: `index.html?auto=1&fake=1&spot=wagon&speed=0&calm=1&n=0&ch=${ch}&who=3,2&q=${arg('q', 'high')}` }, { frozen: false });
  const nap = (ms) => p.waitForTimeout(ms), shows = () => p.evaluate(() => { const g = globalThis.karpaty.game.beings, v = g.mate; return { who: v?.key ?? 'никого', ready: v?.partner?.ready ?? false, spare: [...g.people.spare.keys()] }; });
  const same = (want, when) => { const a = [...got].sort().join(', '), z = [...new Set(want)].filter(Boolean).sort().join(', '); say(`${when}: скачаны ${a}`); if (a !== z) fail(`${when}: скачаны ${a || 'никто'}, а нужны ${z}`); };
  await nap(1500); same([...files(2, twin), ...(twin ? files(3, true) : [])], 'вход'); const a = await shows(), m0 = (await stats(p)).mb; say(`вход: на сцене ${JSON.stringify(a)}, видеопамять ${m0} МБ`); if (a.who !== 'navy-2' || !a.ready) fail(`на входе ${JSON.stringify(a)}`);
  await p.screenshot({ path: `${out}/${ch}-вход.jpg`, quality: 88, timeout: 60000 });
  // Второй передумал посреди игры: сел другой человек. Из шестерых ничего общего с прежним не берём.
  const swap = async (id) => { await p.evaluate((id) => { const z = globalThis.karpaty, m = z.net.state.mates.find((q) => q.id !== z.net.state.me); globalThis.karpatyLate.step = `вышел ${id}`; m.who = 0; m.eye = id; z.net.fire('mates'); m.who = id; m.eye = 0; z.net.fire('mates'); }, id); await p.waitForFunction((k) => globalThis.karpaty.game.beings.mate?.key === k, `navy-${id}`, { timeout: 60000 }).catch(() => fail(`персонаж ${id} не вышел`)); await nap(1500); };
  const had = new Set(got); got.clear(); await swap(5); same(files(5, twin).filter((f) => !had.has(f)), 'смена'); const z = await shows(), m1 = (await stats(p)).mb; say(`смена: на сцене ${JSON.stringify(z)}, видеопамять ${m1} МБ`); if (Math.abs(m1 - m0) > 4) fail(`видеопамять после смены ${m1} МБ, была ${m0}`);
  await p.screenshot({ path: `${out}/${ch}-смена.jpg`, quality: 88, timeout: 60000 }); got.clear(); await swap(2); same([], 'вернулся первый'); const m2 = (await stats(p)).mb; say(`вернулся первый: видеопамять ${m2} МБ`); if (Math.abs(m2 - m0) > 4) fail(`видеопамять после возврата ${m2} МБ, была ${m0}`);
  const r = await late(p), mine = r.programs.filter((e) => /^вышел/.test(e.step)); say(`после смены: программ ${mine.length}, картинок ${r.textures.filter((e) => /^вышел/.test(e.step)).length}, работа игры дольше 33 мс: ${r.busy.filter((e) => /^вышел/.test(e.step)).map((e) => `${e.ms}`).join(', ') || 'нет'} (рисует процессор)`);
  for (const e of mine) fail(`шейдер посреди игры: ${e.name} ${e.type ?? ''}, ${e.near ?? ''}`); for (const e of new Set(p.errors)) if (e !== '404 /stats') fail(`ошибка: ${e.slice(0, 300)}`); await c.close();
}));
await b.close(); srv.close(); for (const x of bad) console.log('ПЛОХО:', x); console.log(bad.length ? `плохо: ${bad.length}` : 'хорошо'); process.exit(bad.length ? 1 : 0);
