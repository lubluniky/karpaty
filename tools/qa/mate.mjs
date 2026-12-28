// Напарник глазами второго: стойка, шаг и бег в вагоне и на земле, и связка в лесу. Настоящий сервер, ходит настоящим касанием.
//   node tools/qa/mate.mjs --build main --save <save.json живой пары главы 1> --who 5 --by 6           лист <out>/<who>.jpg собирать самому из кадров
//   … --forest 1+2,1+4,3+4 [--dpr 2]       обоих ставит в лесу у вагона, оба нажимают вещи, кадры через --film 0.4,1.2,2.4
// Код 1: напарника нет в мире, он не сдвинулся там, где шёл, связка не вышла, ошибка страницы.
import { Stand } from './stand.mjs';
import { What } from '../../client/src/net/proto.gen.ts';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const build = arg('build', 'main'), out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty.shots/check', build, 'напарник'))), src = JSON.parse(readFileSync(arg('save'), 'utf8')), dpr = Number(arg('dpr', '1')); mkdirSync(out, { recursive: true });
/** Пара на местах: spots — [frame, x, y, z] каждому. */
const staged = (who, spots) => { const g = structuredClone(src); g.entities = g.entities.filter((e) => e.Kind !== 2); for (const p of g.players) { const [Frame, X, Y, Z] = spots[p.Hero]; Object.assign(p, { Token: '', Who: who[p.Hero], Frame, X, Y, Z }); Object.assign(p.Self, { Cool: 0, CoolMax: 0 }); } const k = g.rules.Skills; Object.assign(k, { Pair: 0, Until: 0 }); for (const q of k.Seats) Object.assign(q, { Ready: 0, Active: 0, Answer: 0 }); return g; };
const face = (s, i, pitch = -0.12) => s.pages[i].evaluate((v) => { const g = globalThis.karpaty.game, m = g.beings.mate, h = g.hero; h.yaw += Math.atan2(m.x - h.at.x, m.z - h.at.z) - h.wyaw; h.pitch = v; return +Math.hypot(m.x - h.at.x, m.z - h.at.z).toFixed(2); }, pitch);
/** Повернуть второго: a — куда ему идти относительно направления на смотрящего. */
const turn = (s, a) => s.pages[1].evaluate((v) => { const g = globalThis.karpaty.game, m = g.beings.mate, h = g.hero; h.yaw += Math.atan2(m.x - h.at.x, m.z - h.at.z) + v - h.wyaw; h.pitch = 0; }, a);
let red = 0; const say = (ok, t) => { console.log(`${ok ? 'да ' : 'НЕТ'} ${t}`); if (!ok) red++; };
const start = async (name, who, spots) => { const own = join(out, 'own', name), from = join(own, 'start.json'); mkdirSync(own, { recursive: true }); writeFileSync(from, JSON.stringify(staged(who, spots))); const s = await Stand.open({ build, dir: out, log: own, chapter: 1, from, q: 'high', dpr, pace: 0 }); await s.board(); await s.wait(2500); await s.settle(); await s.wait(3500); for (const p of s.pages) await p.evaluate(() => { globalThis.ear = []; globalThis.karpaty.net.on('event', (e) => globalThis.ear.push(e.key ? `${e.what}:${e.key}` : e.what)); }); return s; };
const done = async (s) => { for (const t of [...s.bad, ...new Set(s.errors)]) say(false, t); await s.close(); };
if (arg('who')) {
  const who = [Number(arg('by', '6')), Number(arg('who'))];
  for (const [place, spots] of Object.entries({ вагон: [[2, 0, 1.05, 3.4], [2, 0, 1.05, 0.6]], земля: [[0, 6, 0.6, 108], [0, 8, 0.6, 111]] })) {
    const s = await start(`${who[1]}-${place}`, who, spots);
    try {
      if (place === 'земля' && (await s.spot(0, '.pad-light'))) await s.tap(0, '.pad-light');
      for (let k = 0; k < 3; k++) { await face(s, 0); await turn(s, place === 'земля' ? 0.5 : 0.25); await s.wait(400); } await s.photo(0, `${place}-стойка`);
      for (const [gait, cmd] of [['шаг', 'walk'], ['бег', 'run']]) for (const [dir, a] of place === 'вагон' ? [['к нам', 0], ['от нас', Math.PI]] : [['вправо', -Math.PI / 2], ['влево', Math.PI / 2]]) {
        const d0 = await face(s, 0); await turn(s, a); const p0 = await s.pages[1].evaluate(() => { const h = globalThis.karpaty.game.hero.at; return [h.x, h.z]; });
        for (let k = 0; k < 4; k++) { await s.play([[], [[cmd, 0, 1, k ? 100 : 300]]]); await face(s, 0); await s.wait(50); await s.photo(0, `${place}-${gait}-${dir}-${k}`); }
        const moved = await s.pages[1].evaluate((q) => { const h = globalThis.karpaty.game.hero.at; return +Math.hypot(h.x - q[0], h.z - q[1]).toFixed(1); }, p0); say(moved > 0.4, `${place}, ${gait} ${dir}: прошла ${moved} м, было до неё ${d0} м`); await s.wait(500);
      }
    } catch (e) { say(false, `${place}: ${e.message.split('\n')[0]}`); } finally { await done(s); }
  }
}
for (const pair of arg('forest', '').split(',').filter(Boolean)) {
  const who = pair.split('+').map(Number), s = await start(`лес-${pair}`, who, [[0, 6, 0.6, 106], [0, 6.6, 0.6, 109.6]]);
  try {
    for (let k = 0; k < 3; k++) { for (const i of [0, 1]) await face(s, i); await s.wait(300); } await s.shot(`лес-${pair}-до`); await s.tap(0, '.pad-ability'); await s.wait(900); await s.tap(1, '.pad-ability'); let at = 0.1;
    for (const t of arg('film', '0.4,1.2,2.4').split(',').map(Number)) { await s.wait(Math.round((t - at) * 1000)); at = t; for (const i of [0, 1]) await face(s, i, 0); await s.shot(`лес-${pair}-${t}`); }
    say((await Promise.all(s.pages.map((p) => p.evaluate((w) => globalThis.ear.includes(w), What.combo)))).every(Boolean), `лес, ${pair}: связка дошла до обоих`); const late = await Promise.all(s.pages.map((p) => p.evaluate((w) => globalThis.ear.filter((e) => String(e).startsWith(`${w}:`)).join(' '), What.combo))); if (/^(1\+2|2\+3)$/.test(pair) && at > 4.4) say(late.every((e) => /burst|echo/.test(e)), `лес, ${pair}: отложенное действие дошло до обоих: ${late.join(' и ') || 'нет'}`);
  } catch (e) { say(false, `лес, ${pair}: ${e.message.split('\n')[0]}`); } finally { await done(s); }
}
process.exit(red ? 1 : 0);
