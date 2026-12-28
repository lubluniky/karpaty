// У ели на насыпи: один лежит в 0,8 м и на полметра ниже второго, рядом чужой. Большая кнопка обязана быть подъёмом, а не ударом и не серой.
//   node tools/qa/nasyp.mjs --build main [--out папка] [--only чужой,один]     Место — бой слепого зрителя 28.12 (kand-4, ходы 101–104), сохранение tools/qa/nasyp.json.
//   чужой: стоит прямо перед глазами, лежащий сбоку у ног;  один: чужих нет;  вход: страница входит, когда друг уже лежит рядом, и не должна упасть
// Взгляды из записи: удар сам развернул спасателя к чужому, и лежащий оказался в 76°, 84° и 98° от взгляда. Прямо на него и 13° мимо — для сравнения, они работали и раньше. Из 76° держим кнопку, и он должен встать.
// Код 1: в одном из взглядов кнопка не «підняти», после удержания не встал или страница упала при входе.
import { Stand } from './stand.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; }, build = arg('build', 'main'), out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty.shots/check', build, 'насыпь')));
const src = JSON.parse(readFileSync(new URL('./nasyp.json', import.meta.url), 'utf8')), LIES = [-132.99, 1392.33], STANDS = [-133.62, 1391.87], to = Math.atan2(LIES[0] - STANDS[0], LIES[1] - STANDS[1]);
const staged = (foe) => { const g = structuredClone(src); for (const p of g.players) { const down = p.Hero === 0; Object.assign(p, { Token: '', Frame: 0, Y: 0, HP: down ? 0 : 100, State: down ? p.State | 2 : p.State & ~2, X: (down ? LIES : STANDS)[0], Z: (down ? LIES : STANDS)[1], Yaw: to }); Object.assign(p.PData, { HP: p.HP, Down: down ? 1 : 0, Held: false }); Object.assign(p.Self, { Hp: p.HP, Cool: 0, CoolMax: 0 }); }
  const one = g.entities.find((e) => e.Kind === 2); g.entities = g.entities.filter((e) => e.Kind !== 2); if (foe) g.entities.push(Object.assign(one, { X: STANDS[0] + 1.35 * Math.sin(to + SIDE), Z: STANDS[1] + 1.35 * Math.cos(to + SIDE), Y: 0, Yaw: to + SIDE + Math.PI })); return g; };
/** мимо лежащего по кругу, наклон взгляда, рад */ const LOOKS = [[0, -0.35], [0.23, -0.35], [1.32, -0.35], [1.47, -0.61], [1.71, -0.61]], /** чужой стоит там, куда смотрят из 76° */ SIDE = 1.32, CRASH = /reading 'quaternion'|кадр падает раз за разом|Close received after close/;
let red = 0; mkdirSync(out, { recursive: true });
for (const name of arg('only', 'чужой,один,вход').split(',')) {
  const own = join(out, 'own', name), say = (ok, t) => { console.log(`${ok ? 'да ' : 'НЕТ'} ${name}: ${t}`); if (!ok) red++; return ok; }; mkdirSync(own, { recursive: true }); const from = join(own, 'start.json'); writeFileSync(from, JSON.stringify(staged(name === 'чужой')));
  const s = await Stand.open({ build, dir: out, log: own, chapter: 1, from, pace: 0 });
  const look = (off, pitch) => s.pages[1].evaluate(([a, p]) => { const g = globalThis.karpaty.game, h = g.hero, m = g.beings.mate; h.yaw += Math.atan2(m.x - h.at.x, m.z - h.at.z) + a - h.wyaw; h.pitch = p; }, [off, pitch]);
  const see = () => s.pages[1].evaluate(() => { const z = globalThis.karpaty, g = z.game, h = g.hero, m = g.beings.mate, l = z.net.state, f = [...g.beings.list].filter((v) => v.kind === 2).map((v) => Math.sqrt(v.d2)).sort((a, b) => a - b)[0]; return { deed: g.reach.deed, hp: l.self.hp, lies: !!(m?.e.state & 2), d: m && +Math.hypot(m.x - h.at.x, m.z - h.at.z).toFixed(2), low: m && +(h.at.y - m.y).toFixed(2), foe: f ? +f.toFixed(1) : null }; });
  try {
    await s.board(['Перший', 'Друга']); for (let k = 0; k < 200 && !(await s.facts()).every((f) => f?.placed); k++) await s.tick(); await s.settle(); const at = await see(); say(at.lies && at.d < 1.2, `лежит в ${at.d} м, ниже на ${at.low} м, чужой в ${at.foe ?? '—'} м, здоровье ${at.hp}`);
    if (name === 'вход') { say(!s.errors.some((t) => CRASH.test(t)), `вошёл рядом с лежащим: ${s.errors.find((t) => CRASH.test(t))?.split('\n')[0].slice(0, 140) ?? 'страница не падала'}`); continue; }
    let n = 0; for (const [a, p] of LOOKS) { await look(a, p); await s.tick(); await look(a, p); await s.tick(); const v = await see(); await s.photo(1, `${name}-${++n}`); say(v.deed === 'revive', `взгляд мимо на ${Math.round(a * 57.3)}°, наклон ${Math.round(p * 57.3)}°: кнопка «${v.deed}», чужой в ${v.foe ?? '—'} м, здоровье ${v.hp}`); }
    await look(SIDE, -0.35); await s.tick(); const b = [845, 286]; await s.play([[], [['hold', ...b, 3500]]]); await s.wait(300); const e = await see(); await s.photo(1, `${name}-после`); say(!e.lies, `подержал кнопку 3,5 с: ${e.lies ? 'лежит' : 'встал'}, здоровье спасателя ${e.hp}`);
  } catch (e) { say(false, e.message.split('\n')[0]); } finally { for (const t of [...s.bad, ...new Set(s.errors)]) if (!CRASH.test(t)) say(false, t); await s.close(); }
}
process.exit(red ? 1 : 0);
