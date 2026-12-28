// Приглашение ответить на чужую вещь, вживую: настоящий сервер, два экрана, касания. Смотрим три места, которые на стендах видны только по отдельности.
//   node tools/qa/reply.mjs --build main --save <save.json живой пары главы 1, поезд стоит> [--only вещь,далеко,спина] [--out папка]
//   вещь:   оба в вагоне, у второго в руке топор: «Відповідай», ответ с топором в руке, связка, подсказки ушли
//   далеко: оба на земле, 14 м: «Підійди ближче» и нет «Відповідай»; подошёл в окно ответа — зовёт отвечать; связка, подсказки ушли
//   спина:  второй стоит спиной: отсвет у края экрана, повернулся — отсвета нет
// Код 1: нет того, что названо, или подсказка осталась после связки. Снимки: <out>/<случай>-<шаг>-<экран>.jpg
import { Stand } from './stand.mjs';
import { What } from '../../client/src/net/proto.gen.ts';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const build = arg('build', 'main'), out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty.shots/check', build, 'ответ'))), src = JSON.parse(readFileSync(arg('save'), 'utf8'));
const CASES = { вещь: { axe: true }, далеко: { ground: 14 }, спина: {} };
/** Та же пара на нужных местах: вещи готовы, поезд стоит, входят заново. */
const staged = (c) => { const g = structuredClone(src), axe = g.tables.Items.indexOf('axe'); g.entities = g.entities.filter((e) => e.Kind !== 2); for (const p of g.players) { p.Token = ''; Object.assign(p.Self, { Cool: 0, CoolMax: 0 }); if (c.ground) Object.assign(p, { Frame: 0, X: 6, Y: 0.6, Z: 104 + c.ground * p.Hero }); else Object.assign(p, { Frame: 2, X: 0, Y: 1.05, Z: p.Hero ? 2.6 : 0 }); if (c.axe && p.Hero) { p.Self.Slots[0] = { Item: axe, N: 1, Wear: 0 }; p.Self.Held = axe; } } const k = g.rules.Skills; Object.assign(k, { Pair: 0, Until: 0, First: false, Linked: false, PairHint: [false, false] }); for (const q of k.Seats) Object.assign(q, { Ready: 0, Active: 0, Answer: 0, PulseUsed: false, Practised: false }); return g; };
let red = 0;
for (const name of arg('only', Object.keys(CASES).join(',')).split(',')) {
  const c = CASES[name], own = join(out, 'own', name), bad = [], say = (ok, what) => { console.log(`${ok ? 'да ' : 'НЕТ'} ${name}: ${what}`); if (!ok) bad.push(what); return ok; }; mkdirSync(own, { recursive: true }); const from = join(own, 'start.json'); writeFileSync(from, JSON.stringify(staged(c)));
  const s = await Stand.open({ build, dir: out, log: own, chapter: 1, from, q: 'high', dpr: 1, pace: 0 });
  /** Что кнопка и надпись говорят игроку прямо сейчас. */
  const pad = (i) => s.pages[i].evaluate(() => { const b = document.querySelector('.pad-ability'), e = document.querySelector('.gift-edge'), n = document.querySelector('.note'), l = b?.querySelector('b'); return { word: l?.textContent ?? '', call: !!b?.classList.contains('asks'), closer: !!b?.classList.contains('closer'), edge: e?.classList.contains('on') ? (e.classList.contains('right') ? 'справа' : 'слева') : '', note: n?.classList.contains('on') ? n.textContent : '' }; });
  const far = () => s.pages[1].evaluate(() => { const g = globalThis.karpaty.game, m = g.beings?.mate, h = g.hero; return m ? +Math.hypot(m.x - h.at.x, m.z - h.at.z).toFixed(1) : -1; });
  /** Посмотреть на второго; back — отвернуться от него. */
  const face = async (i, back = 0) => { await s.pages[i].evaluate((b) => { const g = globalThis.karpaty.game, m = g.beings.mate, h = g.hero; h.yaw += Math.atan2(m.x - h.at.x, m.z - h.at.z) + b - h.wyaw; h.pitch = -0.05; }, back); await s.wait(150); };
  const until = async (f, sec) => { for (let k = 0; k < sec * 10; k++) { if (await f()) return true; await s.wait(100); } return false; };
  const combo = () => Promise.all(s.pages.map((p) => p.evaluate((w) => globalThis.ear.some((e) => e === w), What.combo)));
  try {
    await s.board(); await s.wait(2500); await s.settle(); await s.wait(1500);
    for (const p of s.pages) await p.evaluate(() => { globalThis.ear = []; globalThis.karpaty.net.on('event', (e) => globalThis.ear.push(e.what)); });
    await face(0); await face(1, name === 'спина' ? Math.PI * 0.75 : 0); await face(0); await face(1, name === 'спина' ? Math.PI * 0.75 : 0); await s.wait(300); if (name === 'спина') say(await until(async () => { await face(1, Math.PI * 0.75); await s.wait(600); return s.pages[1].evaluate(() => { const g = globalThis.karpaty.game, m = g.beings.mate, h = g.hero, d = Math.atan2(m.x - h.at.x, m.z - h.at.z) - h.wyaw; return Math.cos(d) < -0.3; }); }, 3), 'второй отвернулся: в начале главы игра сама ведёт взгляд к билету'); await s.shot(`${name}-1-до`); const d0 = await far(), quiet = await pad(1); say(c.ground ? d0 > 10 && d0 < 25 : d0 > 0 && d0 < 6, `между ними ${d0} м`); say(!quiet.call && !quiet.closer && !quiet.edge, `до нажатия кнопка молчит: «${quiet.word}»`);
    if (c.axe) say(await s.pages[1].evaluate(() => { return globalThis.karpaty.net.state.self.held; }) === src.tables.Items.indexOf('axe'), 'у второго в руке топор');
    await s.tap(0, '.pad-ability'); await s.wait(700); await s.shot(`${name}-2-зовёт`); let p = await pad(1);
    if (c.ground) {
      say(p.closer && !p.call && p.word === 'Підійди ближче', `дальше 10 м кнопка говорит «${p.word}», надпись «${p.note}»`);
      const came = async () => { for (let k = 0; k < 8; k++) { await face(1); await s.play([[], [['run', 0, 1, 300]]]); if ((p = await pad(1)).call) return true; } return false; }; const ok = await came(); say(ok, `подошёл на ${await far()} м: кнопка говорит «${p.word}»`); await face(1); await s.shot(`${name}-3-подошёл`);
    } else if (name === 'спина') {
      say(!!p.edge, `он за спиной: отсвет ${p.edge || 'не виден'}`); say(p.call, `кнопка всё равно зовёт: «${p.word}»`); await face(1); await s.wait(300); p = await pad(1); await s.shot(`${name}-3-повернулся`); say(!p.edge, 'повернулся — отсвета нет');
    } else say(p.call && p.word === 'Відповідай', `кнопка говорит «${p.word}», надпись «${p.note}»`);
    const before = p.note; if (await s.spot(1, '.pad-ability')) await s.tap(1, '.pad-ability'); await s.wait(300); await s.shot(`${name}-4-ответ`); say(await until(async () => (await combo()).every(Boolean), 2), 'связка дошла до обоих'); await s.wait(300); const after = await Promise.all([0, 1].map(pad)); await s.shot(`${name}-5-после`);
    for (const [i, q] of after.entries()) say(!q.call && !q.closer && !q.edge && !/Відповідай|Станьте поруч|Підійди/.test(`${q.word} ${q.note}`), `экран ${i} после связки: кнопка «${q.word}», надпись «${q.note}»${i && before ? `, была «${before}»` : ''}`);
  } catch (e) { say(false, e.message.split('\n')[0]); await s.shot(`${name}-стоп`).catch(() => {}); } finally { for (const t of [...s.bad, ...new Set(s.errors)]) say(false, t); await s.close(); }
  if (bad.length) red++;
}
process.exit(red ? 1 : 0);
