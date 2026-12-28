// Слепой проход вдвоём: настоящий сервер, два экрана с касаниями (1194×834 и 912×420), решения только по снимкам. Мир идёт, лишь пока выполняется ход (stand.mjs), поэтому думать можно сколько угодно и бой честный на любой машине.
//   1. сборка:  tools/qa/stand.sh main
//   2. стенд, в фоне:  node tools/qa/blind.mjs open --box ~/ensemble-work/karpaty.shots/blind/вечер1 --build main [--seed 5] [--idle 60]
//        глава N так, как её начнёт пара из прошлой: --chapter 2 --save tools/qa/blind-2.json. Без --save глава с пустыми руками. Билет с главы 2 заполняем сами, выбор остаётся игроку.
//        --pick 2,3 --mode 1: и персонажей с режимом (1 «спокойно», 2 «страшно») берём сами, теми же касаниями; первый снимок уже в главе. Что было до неё, игрок прочтёт в view/раньше.txt (из tools/qa/blind-N.txt).
//   3. игроку дать docs/qa/blind-player.md и папку box/view; первый снимок там 0-0.jpg и 0-1.jpg.
//        ход за оба экрана:  node tools/qa/blind.mjs turn --box … '{"0":[["walk",0,1,1500]],"1":[["tap",800,300]]}'
//        ход за один экран (два игрока, каждый видит только свой):  … turn --box … --screen 0 '[["walk",0,1,1500]]'    стенд ждёт обоих
//   4. конец:  node tools/qa/blind.mjs end --box …
// Сколько потянет Mini (28.12, замер): стенд держит 1–1,8 ГБ, ход в 3,5 с игры занимает карту на 6,2 с, думает зритель 30–75 с. Карты хватит и на четверых, памяти — на двоих, пока рядом не идёт pair.mjs: четыре браузера сразу дали предупреждение системы о памяти.
// Для нас, игроку не показывать: box/own/turns.jsonl — правда сервера до и после каждого хода, errors.log, host.log.
import { ending, FIRST, Stand, sleep } from './stand.mjs';
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
const [mode, ...rest] = process.argv.slice(2), arg = (k, d) => { const i = rest.indexOf(`--${k}`); return i < 0 ? d : rest[i + 1]; };
const box = resolve(arg('box', 'out/blind').replace(/^~/, homedir())), view = join(box, 'view'), own = join(box, 'own'), wire = join(box, 'wire'), put = (f, v) => { writeFileSync(`${f}.part`, v); renameSync(`${f}.part`, f); };
const /** действие → сколько чисел за ним */ KNOWN = new Map([['tap', 2], ['hold', 3], ['walk', 3], ['run', 3], ['look', 2], ['wait', 1], ['type', 0], ['key', 0], ['snap', 0], ['both', 0]]);
/** Ошибку в ходе игрок узнаёт сразу, а не после впустую прожитых секунд. */
const check = (list) => { if (!Array.isArray(list)) throw new Error('действия экрана — это список, например [["walk",0,1,1500]]'); for (const s of list) { if (!Array.isArray(s) || !KNOWN.has(s[0])) throw new Error(`не понимаю действие ${JSON.stringify(s)}; есть ${[...KNOWN.keys()].join(', ')}`); if (s[0] === 'both') check(s.slice(1)); else if (KNOWN.get(s[0]) && (s.length !== KNOWN.get(s[0]) + 1 || s.slice(1).some((v) => !Number.isFinite(v)))) throw new Error(`в ${JSON.stringify(s)} нужно чисел: ${KNOWN.get(s[0])}`); } return list; };

/** Жив ли сам стенд. Он мог упасть, не попрощавшись. */
const alive = () => { try { process.kill(Number(readFileSync(join(wire, 'pid'), 'utf8')), 0); return true; } catch { return false; } };

if (mode === 'turn') {
  const me = arg('screen'), raw = rest.at(-1); let q; try { q = JSON.parse(raw); if (me === undefined) { check(q[0] ?? []); check(q[1] ?? []); } else check(q); } catch (e) { console.error(`ход не отправлен: ${e.message}`); process.exit(2); }
  if (!existsSync(join(wire, 'next'))) { console.error('стенд ещё не готов'); process.exit(3); }
  mkdirSync(FIRST, { recursive: true }); const mark = join(FIRST, String(process.pid)); writeFileSync(mark, ''); process.on('exit', () => rmSync(mark, { force: true })); for (const k of ['SIGTERM', 'SIGINT']) process.on(k, () => process.exit(143));
  const n = Number(readFileSync(join(wire, 'next'), 'utf8')); put(join(wire, me === undefined ? `req-${n}.json` : `req-${n}-${me}.json`), JSON.stringify(q));
  const ok = join(wire, `${n}.ok`); /* упавший стенд ens keep поднимает за полминуты, дольше ждать некого, а метка держит всю очередь */ for (let seen = Date.now(); !existsSync(ok);) { if (alive()) seen = Date.now(); else if (Date.now() - seen > 40000) { console.error('стенд упал'); process.exit(3); } if (existsSync(join(wire, 'over'))) { console.error('стенд закрыт'); process.exit(3); } await sleep(50); }
  const a = JSON.parse(readFileSync(ok, 'utf8')); console.log(`ход ${n}, в игре прошло ${a.sec} с`); for (const f of a.files) if (me === undefined || new RegExp(`^\\d+-${me}\\b`).test(f)) console.log(join(view, f)); for (const t of a.note) console.log(t); if (a.late) { console.error(a.late); process.exit(4); }
  process.exit(0);
}
if (mode === 'end') { put(join(wire, 'end'), ''); while (existsSync(wire) && !existsSync(join(wire, 'over'))) await sleep(100); console.log('закрыт'); process.exit(0); }
if (mode !== 'open') { console.error('open, turn или end: примеры в шапке'); process.exit(2); }

if (existsSync(join(wire, 'next')) && alive()) { console.error(`в ${box} уже есть стенд: end или другая папка`); process.exit(2); }
// Стенд упал посреди игры — продолжаем с того же хода по последнему сохранению. --once для ens keep: закрытый ящик он поднимет снова, а начинать игру заново нельзя.
if (existsSync(join(wire, 'over')) && rest.includes('--once')) { console.log('ящик закрыт, поднимать нечего'); process.exit(0); }
const again = existsSync(join(wire, 'next')) && existsSync(join(own, 'save.json')) && Number(readFileSync(join(wire, 'next'), 'utf8')) > 1 && !existsSync(join(wire, 'over'));
if (!again) for (const d of [view, wire]) rmSync(d, { recursive: true, force: true });
for (const d of [view, own, wire]) mkdirSync(d, { recursive: true }); put(join(wire, 'pid'), String(process.pid));
const chapter = Number(arg('chapter', '1')), from = arg('save', ''), idle = Number(arg('idle', '60')) * 60000, log = (...v) => appendFileSync(join(own, 'turns.jsonl'), `${JSON.stringify(v)}\n`);
const /** язык и прочие настройки экрана i: после подъёма игрок должен увидеть то же */ kept = (i) => { try { return readFileSync(join(own, `set-${i}.json`), 'utf8'); } catch { return ''; } };
let code = 0, s = null, late = ''; const /** предел хода, мс игры */ LONG = Number(arg('limit', '60')) * 1000;
try {
  const build = arg('build', 'main'), root = existsSync(build) ? resolve(build) : join(homedir(), 'ensemble-work/karpaty.shots/stand', build); let save = ''; if (from) { save = join(own, 'start.json'); writeFileSync(save, JSON.stringify(ending(from, chapter, root))); }
  if (again) { const g = JSON.parse(readFileSync(join(own, 'save.json'), 'utf8')); for (const p of g.players) p.Token = ''; save = join(own, 'again.json'); writeFileSync(save, JSON.stringify(g)); }
  s = await Stand.open({ build, dir: view, log: own, chapter, from: save, seed: Number(arg('seed', '5')), first: true, hook: again ? (p, i) => p.addInitScript((v) => { try { if (v && !localStorage.getItem('kin.set')) localStorage.setItem('kin.set', v); } catch { /* about:blank */ } }, kept(i)) : null });
  if (chapter > 1 || again || arg('pick')) await s.board(...(again ? [JSON.parse(readFileSync(join(own, 'save.json'), 'utf8')).players.sort((a, b) => a.Hero - b.Hero).map((p) => p.Name)] : []));
  let met = false; if (arg('pick') && !again) { // выбор за игрока: те же касания по экрану выбора, потом ждём саму главу
    const who = arg('pick').split(',').map(Number), until = async (f, sec, what) => { for (let k = 0; k < sec * 20; k++) { if (f(await s.facts())) return; await s.tick(); if (k % 40 === 39) { s.lend(); await sleep(60); await s.take(); } /* дорога до главы — почти минута: карту отдаём соседям раз в 2 с */ } throw new Error(what); };
    await s.wait(800); await sleep(700); await s.wait(800); await s.tap(0, '.cz-mode label', Number(arg('mode', '1')) - 1);
    for (const i of [0, 1]) { await s.tap(i, '.cz-zone', who[i] - 1); await s.wait(700); await s.tap(i, '.cz-deeds .go'); await until((f) => f[i]?.who === who[i], 3, `сервер не отдал персонажа ${who[i]} экрану ${i}`); }
    await until((f) => f.every((x) => x?.who && !x.eye && x.ch === chapter && x.placed), 180, `за 180 с пара не попала в главу ${chapter}`); const mode = await s.pages[0].evaluate(() => globalThis.karpaty.net.state.world.mode); if ((mode || 1) !== Number(arg('mode', '1'))) throw new Error(`режим ${mode}, а просили ${arg('mode', '1')}`); met = true;
  }
  const note = new URL(`./blind-${chapter}.txt`, import.meta.url); if (chapter > 1 && existsSync(note)) writeFileSync(join(view, 'раньше.txt'), readFileSync(note));
  const see = async (n, ms = LONG) => { for (const [i, v] of (await Promise.all(s.pages.map((p) => s.ask(p, () => localStorage.getItem('kin.set'))))).entries()) if (v) writeFileSync(join(own, `set-${i}.json`), v); if (!(await s.settle(ms))) { const why = await s.stuck(); log(n, s.ticks, 'не ожило', why); if (n === s.name) late = `ход прерван: за ${LONG / 1000} с экран так и не ожил. ${why}`; } if (!(await s.shot(n))) throw new Error(`нет картинки: ${s.bad.join('; ')}`); log(n, s.ticks, await s.facts()); s.lend(); };
  let first = 1; if (again) { first = Number(readFileSync(join(wire, 'next'), 'utf8')); await see(`${first - 1}-снова`); console.log(`продолжаю с хода ${first}`); } else { await see('0'); put(join(wire, 'next'), '1'); } console.log(`готов: ${s.card}, сборка ${readFileSync(join(root, 'commit'), 'utf8').trim()}, снимки ${view}`);
  let moved = from === '' || again || met;
  for (let n = first, born = Date.now(); Date.now() - born < idle && !existsSync(join(wire, 'end'));) {
    const f = (k = '') => join(wire, `req-${n}${k}.json`), get = (k) => JSON.parse(readFileSync(f(k), 'utf8')); let q = null; if (existsSync(f())) q = get(); else if (existsSync(f('-0')) && existsSync(f('-1'))) q = [get('-0'), get('-1')]; if (!q) { await sleep(40); continue; }
    await s.take(); s.name = n; late = ''; const t = s.ticks, note = await s.play([q[0] ?? [], q[1] ?? []]); await s.wait(600);
    // Из прошлой главы: оба выбрали — ждём, пока сервер сам довезёт до новой.
    if (!moved && (await s.facts()).every((x) => x?.who && !x.eye)) { for (const end = Date.now() + 180000; !moved; ) { moved = (await s.facts()).every((x) => x?.ch === chapter && x.placed); if (Date.now() > end) throw new Error(`за 180 с пара не попала в главу ${chapter}`); if (!moved) await s.tick(); } }
    await see(n, Math.max(1000, LONG - (s.ticks - t) * 50)); if (late) console.error(`ход ${n}: ${late}`); const files = [0, 1].flatMap((i) => [...q[i] ?? []].flatMap((c) => (c[0] === 'snap' ? [`${n}-${i}-${c[1] ?? 'a'}.jpg`] : [])).concat(`${n}-${i}.jpg`));
    put(join(wire, 'next'), String(n + 1)); put(join(wire, `${n}.ok`), JSON.stringify({ sec: ((s.ticks - t) / 20).toFixed(1), files, note, late })); n++; born = Date.now();
  }
} catch (e) { code = 1; console.error(e.message); appendFileSync(join(own, 'errors.log'), `стенд: ${e.stack}\n`); } finally { put(join(wire, 'over'), ''); console.log(s?.eye?.told() ?? 'не открылся'); await s?.close(); }
process.exit(code);
