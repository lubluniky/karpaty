// Живой проход пары персонажей: билет → выбор → занятый → пара → мир → напарник вблизи → нажатие → ответ → связка. Настоящий сервер, касания, снимки обоих экранов по шагам.
//   node tools/qa/heroes.mjs --pair 1+4 [--build main] [--chapter 3 --save tools/qa/blind-3.json] [--out папка]      --pair 1+4,2+3 несколько подряд, --pair all все пятнадцать
//   --film 3,4.5,6: ещё снимки через столько секунд после ответа (больше 2,3), связка бывает и с задержкой.
//   --swap: вторым нажимает первый экран. --q high|mid|low, --dpr 1. Снимки: <out>/<пара>[-глава]/<шаг>-<экран>.jpg, итог строкой и в <out>/итог.jsonl.
// Код 1: кнопки нет, сервер не принял выбор или нажатие, связка не вышла, на экране нет мира, ошибка страницы.
import { ending, Stand } from './stand.mjs';
import { What } from '../../client/src/net/proto.gen.ts';
import { stats, vram } from './page.mjs';
import { appendFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const build = arg('build', 'main'), chapter = Number(arg('chapter', '1')), from = arg('save', ''), root = existsSync(build) ? resolve(build) : join(homedir(), 'ensemble-work/karpaty.shots/stand', build), out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty.shots/check', build)));
const all = [1, 2, 3, 4, 5].flatMap((a) => [2, 3, 4, 5, 6].filter((b) => b > a).map((b) => [a, b])), pairs = arg('pair', '1+4') === 'all' ? all : arg('pair', '1+4').split(',').map((p) => p.split('+').map(Number)), swap = args.includes('--swap'), film = arg('film', '').split(',').filter(Boolean).map(Number);
const number = (a, b) => 1 + all.findIndex(([x, y]) => x === Math.min(a, b) && y === Math.max(a, b));

async function pass(who) {
  const name = `${who.join('+')}${chapter > 1 ? `-гл${chapter}` : ''}`, dir = join(out, name), own = join(dir, 'own'), bad = [], num = {}, t0 = Date.now(); mkdirSync(own, { recursive: true });
  let save = ''; if (from) { save = join(own, 'start.json'); writeFileSync(save, JSON.stringify(ending(from, chapter, root))); }
  const s = await Stand.open({ build, dir, log: own, chapter, from: save, q: arg('q', 'high'), dpr: Number(arg('dpr', '1')), pace: 0, seed: Number(arg('seed', '7')), hook: (p) => p.addInitScript({ content: vram }) });
  const shot = async (tag) => { await s.shot(tag); num[tag] = await Promise.all(s.pages.map((p) => stats(p).then((m) => [m.calls, Math.round(m.tris / 1000), m.mb]).catch(() => null))); }, facts = () => s.facts(), need = (ok, what) => { if (!ok) bad.push(what); return ok; };
  /** Дождаться, пока правда сервера станет такой, не дольше стольких секунд игры. */
  const until = async (f, sec) => { for (let k = 0; k < sec * 20; k++) { if (f(await facts())) return true; await s.tick(); } return false; };
  try {
    await s.board(['Перший', 'Друга'], (i) => s.photo(i, `1-билет-${i}`));
    if (need((await s.spot(0, '.choose')) && (await s.spot(1, '.choose')), 'экран выбора не открылся')) {
      await s.wait(800); await new Promise((r) => setTimeout(r, 700)); await s.wait(800); await shot('2-выбор'); const zone = (id) => ['.cz-zone', id - 1];
      await s.tap(0, ...zone(who[0])); await s.wait(700); await shot('3-смотрит'); await s.tap(0, '.cz-deeds .go'); need(await until((f) => f[0].who === who[0], 3), `сервер не отдал персонажа ${who[0]} первому`);
      await s.tap(1, ...zone(who[0])); await s.wait(900); await shot('4-занятый'); need(!(await s.spot(1, '.cz-deeds .go')), 'занятого можно взять');
      await s.tap(1, ...zone(who[1])); await s.wait(400); await s.tap(1, '.cz-deeds .go'); need(await until((f) => f[1].who === who[1], 3), `сервер не отдал персонажа ${who[1]} второму`); await s.wait(1200); await shot('5-пара');
      need(await until((f) => f.every((x) => x.who && !x.eye), 8), 'оба выбрали, а не едут');
    }
    await s.wait(1800); if (!(await s.settle())) bad.push('загрузка не кончилась за 180 с');
    if (from) need(await until((f) => f.every((x) => x?.ch === chapter && x.placed), 60), `за 60 с пара не попала в главу ${chapter}`); await s.settle();
    for (const p of s.pages) await p.evaluate(() => { globalThis.ear = []; globalThis.karpaty.net.on('event', (e) => globalThis.ear.push([e.what, e.src, e.dst, e.n, e.key])); });
    await s.wait(3500); await shot('6-мир'); const f0 = await facts(); need(f0[0].who === who[0] && f0[1].who === who[1], `в мире едут ${f0.map((x) => x.who).join('+')}`);
    // Повернуться друг к другу: дальше смотрим на второго, как смотрел бы игрок.
    const face = () => Promise.all(s.pages.map((p) => p.evaluate(() => { const g = globalThis.karpaty.game, m = g.beings?.mate, h = g.hero; if (!m) return 'второго нет в мире'; const dx = m.x - h.at.x, dz = m.z - h.at.z, d = Math.hypot(dx, dz); h.yaw += Math.atan2(dx, dz) - h.wyaw; h.pitch = -Math.atan2(0.35, Math.max(0.5, d)); return Math.round(d * 100) / 100; })));
    const far = await face(); num.far = far; await s.wait(500); await face(); await s.wait(300); await shot('7-напарник'); need(far.every(Number.isFinite), `${far}`);
    const [a, b] = swap ? [1, 0] : [0, 1], pad = async (i) => need(await s.spot(i, '.pad-ability'), `экран ${i}: кнопки вещи не видно`);
    /* Глава 5 начинается с тишины: вещи молчат, и кнопки их быть не должно. */ const hush = chapter === 5; if (hush) for (const i of [0, 1]) need(!(await s.spot(i, '.pad-ability')), `экран ${i}: тихо, а кнопка вещи на экране`);
    if (!hush && await pad(a)) { await s.tap(a, '.pad-ability'); await s.wait(250); await shot('8-нажатие'); need((await facts())[a].cool > 0, `сервер не принял нажатие персонажа ${who[a]}`); await s.wait(500); await shot('8б-ответь'); }
    if (!hush && await pad(b)) { await s.tap(b, '.pad-ability'); await s.wait(250); await shot('9-ответ'); need((await facts())[b].cool > 0, `сервер не принял нажатие персонажа ${who[b]}`); await s.wait(600); await shot('10-связка'); const n = number(...who), ear = await Promise.all(s.pages.map((p) => p.evaluate(() => globalThis.ear))), fx = (await facts()).flatMap((x) => [x.fx, x.mateFx]); num.fx = fx; writeFileSync(join(own, 'events.json'), JSON.stringify(ear)); need(ear.every((e) => e.some((q) => q[0] === What.combo && q[3] === n)), `связка ${n} не пришла обоим, fx ${fx}`); await s.wait(1700); await shot('11-после'); let at = 2.3; for (const t of film.filter((q) => q > at)) { await s.wait(Math.round((t - at) * 1000)); at = t; await face(); await shot(`12-через-${t}`); } }
  } catch (e) { bad.push(e.message.split('\n')[0]); await s.shot('стоп').catch(() => {}); } finally { bad.push(...s.bad, ...new Set(s.errors)); const none = [...s.missing], r = { pair: name, ok: !bad.length, bad, none, num, sec: Math.round((Date.now() - t0) / 1000), ticks: s.ticks, ms: +(s.busy / s.ticks).toFixed(1), eye: s.eye.told() }; await s.close(); appendFileSync(join(out, 'итог.jsonl'), `${JSON.stringify(r)}\n`); console.log(`${r.ok ? 'хорошо' : 'ПЛОХО '} ${name} за ${r.sec} с, ${dir}${none.length ? `\n   нет в сборке, стоит заглушка: ${none.join(', ')}` : ''}${bad.map((t) => `\n   ${t.slice(0, 300)}`).join('')}`); }
  return !bad.length;
}
let red = 0; for (const p of pairs) if (!(await pass(p))) red++; process.exit(red ? 1 : 0);
