// Звук шестерых в настоящей игре: стенд на Mini, два экрана, выбор и кнопка вещи касаниями. Слушаем, какие звуки банка вышли у каждого.
//   node client/src/audio/live.mjs [--build main] [--pairs 1+4,2+5,3+6] [--mute]      сборку кладёт tools/qa/stand.sh
// Код 1: способность не прозвучала у себя или у второго, не сыграла связка, молчит экран выбора. --mute глушит способности и связки: проверка обязана покраснеть.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Stand } from '../../../tools/qa/stand.mjs';
import { PAIRS, ABILITY } from './heroes.ts';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; }, mute = process.argv.includes('--mute');
let red = 0; const say = (ok, t) => { if (!ok) red++; console.log(`${ok ? 'да ' : 'НЕТ'} ${t}`); };
/** Живёт на странице до её кода: движок сам называет каждый звук, который запустил. */
const spy = () => { globalThis.heard = []; globalThis.karpatySpy = (id, t, loud, far) => { globalThis.heard.push([id, +loud.toFixed(3), +far.toFixed(1)]); }; };
for (const pair of arg('pairs', '1+4,2+5,3+6').split(',')) {
  const who = pair.split('+').map(Number), t0 = Date.now(), s = await Stand.open({ build: arg('build', 'main'), dir: mkdtempSync(join(tmpdir(), 'live-')), q: 'low', hook: (p) => p.addInitScript(spy) });
  const take = (i) => s.pages[i].evaluate(() => globalThis.heard.splice(0)), ids = (l) => [...new Set(l.map((q) => q[0]))], state = (i) => s.pages[i].evaluate(() => { const q = globalThis.karpaty.game.q.audio.stats(); return q.state; });
  /** Громкость на выходе за последние две трети секунды. */
  const level = (i) => s.pages[i].evaluate(() => { const q = globalThis.karpaty.game.q.audio.stats(); if (!q.tap) return -120; const a = (globalThis.ana ??= (() => { const n = q.tap.context.createAnalyser(); n.fftSize = 32768; q.tap.connect(n); return n; })()), b = new Float32Array(32768); a.getFloatTimeDomainData(b); let e = 0; for (const v of b) e += v * v; return Math.round(10 * Math.log10(e / b.length + 1e-12)); });
  const until = async (f, sec) => { for (let k = 0; k < sec * 20; k++) { if (f(await s.facts())) return true; await s.tick(); } return false; };
  try {
    await s.board(); await s.wait(2500); for (const i of [0, 1]) { await s.tap(i, '.cz-zone', who[i] - 1); await s.wait(900); await s.tap(i, '.cz-deeds .go'); await until((f) => f[i].who === who[i], 3); }
    await until((f) => f.every((x) => x.who && !x.eye), 8); await s.wait(1800); await s.settle();
    for (const i of [0, 1]) { const l = ids(await take(i)); say(['light.click', 'buckle', 'choose.dark'].every((q) => l.includes(q)), `${pair}, экран ${i}: выбор, ${l.filter((q) => /^(light|sleep|buckle|choose|lamp|train.couple)/.test(q)).join(' ')}`); }
    if (mute) for (const p of s.pages) await p.evaluate(() => { const a = globalThis.karpaty.game.q.audio; a.ability = a.combo = () => {}; });
    await s.wait(2500); await take(0); await take(1); const calm = [await level(0), await level(1)];
    const press = async (i) => { await s.tap(i, '.pad-ability'); await s.wait(700); const near = await level(i), a = await take(i), b = await take(1 - i), id = ABILITY[who[i]].mate[0][0];
      say(a.some((q) => q[0] === id && q[2] === 0), `${pair}: ${id} у себя, выход ${calm[i]} → ${near} дБ: ${JSON.stringify(a)}`); say(b.some((q) => q[0] === id), `${pair}: ${id} у второго: ${JSON.stringify(b)}`); return [a, b]; };
    await press(0); const [b1, a1] = await press(1); await s.wait(2500); const [a2, b2] = [await take(0), await take(1)], p = PAIRS[1 + [1, 2, 3, 4, 5].flatMap((a) => [2, 3, 4, 5, 6].filter((b) => b > a).map((b) => `${a}+${b}`)).indexOf(pair)], key = `pair.${p.key}`;
    for (const [i, l] of [[0, [...a1, ...a2]], [1, [...b1, ...b2]]]) say(ids(l).includes(key), `${pair}, экран ${i}: связка ${key}, всего ${ids(l).join(' ')}`);
    say((await state(0)) === 'running' && (await state(1)) === 'running', `${pair}: звук включён на обоих`); if (s.errors.length) console.log(`   ошибки страниц: ${[...new Set(s.errors)].slice(0, 5).join(' | ').slice(0, 600)}`);
  } catch (e) { say(false, `${pair}: ${e.message.split('\n')[0]}`); } finally { await s.close(); console.log(`   ${pair}: ${Math.round((Date.now() - t0) / 1000)} с`); }
}
console.log(red ? `не прошло ${red}` : 'прошло всё'); process.exit(red ? 1 : 0);
