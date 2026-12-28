// Экран выбора вдвоём на стенде (tools/qa/stand.mjs): настоящие видеокарта, сервер и касания, время идёт тактами.
//   tools/qa/stand.sh choose2; node client/src/ui/choose-stand.mjs --build choose2 [--only race,late0,late1] [--out папка]
// race — оба жмут на одного в один такт, потом оба по очереди обновляют страницу и едут; late0, late1 — первый едет один с этого места, второй приходит, когда тот уже в мире.
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { Stand } from '../../../tools/qa/stand.mjs';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const build = arg('build', 'choose2'), out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty.shots/heroes/stand'))), NAMES = ['Леся', 'Юра'], GO = '.cz-deeds .go';
let red = 0; const ok = (what, v, x = '') => { if (!v) red++; console.log(v ? 'хорошо' : 'ПЛОХО ', what, x); return v; };

const tag = (s, i, id) => s.pages[i].evaluate((n) => { const e = document.querySelectorAll('.cz-tag')[n - 1]; return e?.classList.contains('on') ? e.textContent : ''; }, id), same = (a, b) => a.toUpperCase() === b.toUpperCase();
const until = async (s, f, sec) => { for (let k = 0; k < sec * 20; k++) { if (await f(await s.facts())) return true; await s.tick(); } return false; };
const seat = async (s, i, k) => { if (await s.pages[i].locator('.tk-jackets input').nth(k).isEnabled()) await s.tap(i, '.tk-jackets label', k); await s.tap(i, '.tk-name'); await s.pages[i].keyboard.type(NAMES[i]); await s.wait(100); await s.tap(i, 'form button.go'); await s.wait(200); if (await s.spot(i, '.brightbar button.go')) await s.tap(i, '.brightbar button.go'); };
const opens = async (s, i) => { const v = await until(s, async () => !!(await s.spot(i, '.choose.lit')), 60); await s.wait(1600); return v; };
const look = async (s, i, id) => { await s.tap(i, '.cz-zone', id - 1); await s.wait(700); };
const again = async (s, i) => { await s.reload(i); for (let k = 0; k < 10; k++) await s.tick(); };
const world = async (s, who) => (await s.settle()) && until(s, (f) => who.every((w, i) => !w || (f[i]?.placed && f[i].who === w && !f[i].eye)), 30);

const race = async (s) => {
  await seat(s, 0, 0); await seat(s, 1, 1); ok('оба на экране выбора', (await opens(s, 0)) && (await opens(s, 1)));
  await look(s, 0, 3); await look(s, 1, 3); const at = await Promise.all([0, 1].map((i) => s.spot(i, GO))); await s.play(at.map((q) => [['tap', ...q]])); await s.wait(1200); await s.shot('гонка');
  const f = await s.facts(), w = f[0].who === 3 ? 0 : 1, l = 1 - w; ok('нажали в один такт: человек достался одному', f[w].who === 3 && f[l].who === 0, JSON.stringify(f.map((q) => q.who)));
  ok('оба видят, чей он', (await tag(s, w, 3)) === 'Ти' && same(await tag(s, l, 3), NAMES[w]), JSON.stringify([await tag(s, 0, 3), await tag(s, 1, 3)])); ok('опоздавшему кнопки не дают', !(await s.spot(l, GO)));
  await again(s, l); ok('опоздавший обновил страницу: снова экран выбора, и видно, кто занят', (await opens(s, l)) && same(await tag(s, l, 3), NAMES[w]));
  await again(s, w); ok('взявший обновил страницу: человек остался за ним', (await opens(s, w)) && (await tag(s, w, 3)) === 'Ти' && (await s.facts())[w].who === 3);
  await look(s, l, 4); await s.tap(l, GO); await s.wait(1200); ok('связка пары на экране', !!(await s.spot(l, '.cz-pair.on b')), await s.pages[l].textContent('.cz-pair b')); await s.shot('пара');
  const who = w ? [4, 3] : [3, 4]; ok('поехали сами, оба в мире', await world(s, who), JSON.stringify((await s.facts()).map((q) => [q?.who, q?.eye, q?.placed]))); await s.wait(2000); await s.shot('мир');
};
/** Экран 0 приходит первым и садится на место a, экран 1 открывает страницу, когда тот уже едет. */
const late = (a) => async (s) => {
  const b = 1 - a, t = `первый на месте ${a}: `; await seat(s, 0, a); ok(`${t}экран выбора открыт`, await opens(s, 0)); await look(s, 0, 5); await s.tap(0, GO); await s.wait(600); ok(`${t}можно ехать одному`, !!(await s.spot(0, GO))); await s.tap(0, GO);
  ok(`${t}один в мире`, await world(s, [5])); await s.wait(2000); await s.shot('один');
  await s.join(); await s.wait(3000); ok(`${t}второму билет отдал свободное место`, await s.pages[1].locator('.tk-jackets input').nth(b).isChecked()); await seat(s, 1, b); ok(`${t}второй пришёл позже: экран выбора, занятый подписан`, (await opens(s, 1)) && same(await tag(s, 1, 5), NAMES[0]));
  await look(s, 1, 5); ok(`${t}занятого взять нельзя`, !(await s.spot(1, GO))); await s.shot('занят'); await look(s, 1, 2); ok(`${t}связка с тем, кто уже едет`, !!(await s.spot(1, '.cz-pair.on b'))); await s.tap(1, GO);
  ok(`${t}оба в мире`, await world(s, [5, 2]), JSON.stringify((await s.facts()).map((q) => [q?.who, q?.eye, q?.placed]))); await s.wait(2000); await s.shot('двое');
  await again(s, 1); ok(`${t}обновил страницу в мире: выбирать заново не просят`, (await world(s, [5, 2])) && !(await s.spot(1, '.choose')));
};
const all = { race, late0: late(0), late1: late(1) };
for (const k of arg('only', Object.keys(all).join()).split(',')) {
  const dir = join(out, k), t0 = Date.now(); console.log(`== ${k}`); const s = await Stand.open({ build, dir, pace: 0, q: 'low', late: k !== 'race' });
  try { await all[k](s); } catch (e) { ok('сценарий', false, e.message.split('\n')[0]); await s.shot('стоп').catch(() => {}); } finally { const e = [...new Set([...s.bad, ...s.errors])]; ok('ошибок страницы нет', !e.length, e.join('; ').slice(0, 500)); await s.close(); }
  console.log(`${k}: ${Math.round((Date.now() - t0) / 1000)} с, снимки ${dir}`);
}
console.log(red ? `не прошло: ${red}` : 'выбор вдвоём на стенде: всё прошло'); process.exit(red ? 1 : 0);
