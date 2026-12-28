// Ночные вещи на настоящем сервере, двое: сундук (один светит, второй берёт), след после обновления страницы, событие у окна на ходу.
//   node tools/qa/nightlive.mjs [--build night] [--only chest|glass|1,2,4,5…16] [--out папка]     сборка — папка стенда, см. stand.mjs; числа — сцены колоды, см. rules/deck.go
//   --shots папка --only 3,4,7,13,14,16 [--mode 2]: только снимки для слепого зрителя. Каждая встреча дважды: пара ничего не делает и пара отвечает (в имени буква b).
//        NN-signal, NN-5s, NN-15s, NN-end и то же с NN-b-…, номер экрана в конце. Правду о том, где что, пишет в own/что-где.txt рядом с папкой, зрителю её не показывать.
// Код 1: сервер не дал события, клиент его не ведёт, подпись или след не те, ошибка страницы.
import { Stand } from './stand.mjs';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { stats, vram } from './page.mjs';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const build = arg('build', 'night'), only = arg('only', ''), out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty.shots/heroes/night/live'))), WHO = [2, 3];

/** Что на вещах: по правде сервера и по тому, ведёт ли их клиент. */
const look = (s) => Promise.all(s.pages.map((p) => p.evaluate(() => {
  const { game: g, net } = globalThis.karpaty, all = []; for (const e of net.state.entities.values()) if (e.fx > 19 && e.fx < 80) { const m = g.night.marks.get(e.id); all.push({ id: e.id, what: e.typeName, frame: e.frame, fx: e.fx, led: m?.fx === e.fx, x: e.x, y: e.y, z: e.z }); }
  return { all, marks: globalThis.karpaty.engine.marks.filter((m) => m.r > 0).length, torch: g.torch.intensity > 0, frame: g.hero.frame };
})));
/** Повернуть взгляд на вещь: куда идти, решает сохранение, а смотреть умеет любой игрок. */
const aim = (p, id) => p.evaluate((n) => { const { game: g, net } = globalThis.karpaty, v = g.beings.map.get(n), h = g.hero, e = g.eyes.pos; if (!v) return false; const dx = v.x - e.x, dz = v.z - e.z; h.yaw += Math.atan2(dx, dz) - h.wyaw; h.pitch = Math.atan2(v.y - e.y, Math.hypot(dx, dz)); return true; }, id);
const text = (p) => p.evaluate(() => document.querySelector('#ui')?.innerText.replace(/\s+/g, ' ').slice(0, 400) ?? '');

async function pass(name, from, play) {
  const dir = join(out, name), own = join(dir, 'own'), bad = [], t0 = Date.now(); mkdirSync(own, { recursive: true }); const start = join(own, 'start.json'); writeFileSync(start, JSON.stringify(from));
  const s = await Stand.open({ build, dir, log: own, chapter: from.world.Chapter, from: start, q: 'mid', dpr: 1, pace: 0, seed: 7, hook: async (p) => { await p.addInitScript({ content: vram }); /* --lang ru: язык игра берёт из настроек */ if (arg('lang', '')) await p.addInitScript((l) => { const k = 'kin.set'; let o = {}; try { o = JSON.parse(localStorage.getItem(k) ?? '{}'); } catch { /* пусто */ } localStorage.setItem(k, JSON.stringify({ ...o, lang: l })); }, arg('lang')); } }), need = (ok, what) => { if (!ok) bad.push(what); console.log(`${ok ? 'да ' : 'НЕТ'} ${name}: ${what}`); return ok; };
  const until = async (f, sec) => { for (let k = 0; k < sec * 20; k++) { const q = await look(s); if (f(q)) return q; await s.tick(); } return null; };
  try {
    await s.board(); if (await s.spot(0, '.choose')) for (const i of [0, 1]) { await s.wait(800); await s.tap(i, '.cz-zone', WHO[i] - 1); await s.wait(500); await s.tap(i, '.cz-deeds .go'); await s.wait(800); }
    await s.wait(1800); await s.settle(); for (const p of s.pages) await p.evaluate(() => { globalThis.ear = []; globalThis.said = []; const { net, game } = globalThis.karpaty, a = game.night.audio, old = a.night?.bind(a); net.on('event', (e) => globalThis.ear.push([e.what, e.src, e.key])); if (old) a.night = (...q) => { globalThis.said.push([q[0], q[2], q[3]]); old(...q); }; });
    await play({ s, need, until });
  } catch (e) { bad.push(e.message.split('\n')[0]); console.log('НЕТ', name, e.message.split('\n')[0]); await s.shot('стоп').catch(() => {}); }
  finally { const err = [...new Set([...s.errors, ...s.bad])]; for (const e of err) console.log('консоль', e.slice(0, 300)); bad.push(...err); console.log(name, bad.length ? 'ПЛОХО' : 'хорошо', Math.round((Date.now() - t0) / 1000), 'с, тактов', s.ticks); await s.close(); }
  return !bad.length;
}
const save = (n) => JSON.parse(readFileSync(new URL(`./blind-${n}.json`, import.meta.url), 'utf8'));

let ok = true; const shots = arg('shots', '');
const ids = only.split(',').map(Number).filter(Boolean);
if (!shots && !ids.length && only !== 'glass') {
  const g = save(4); g.players.forEach((p, i) => { p.Token = ''; p.Frame = 2; p.X = i ? 0.1 : -0.15; p.Y = 1.2; p.Z = i ? -1.2 : -2.7; });
  ok = await pass('сундук', g, async ({ s, need, until }) => {
    const q = await until((v) => v.every((x) => x.all.filter((e) => e.what === 'chest' && e.fx >= 40 && e.fx <= 47).length === 2), 40); if (!need(q, 'оба экрана видят два предложения')) { console.log(JSON.stringify(await look(s)).slice(0, 600)); await s.shot('0-нет'); return; }
    const box = q[0].all.find((e) => e.what === 'chest' && e.frame === 2), was = await Promise.all(s.pages.map((p) => stats(p))); need(q.every((v) => v.all.every((e) => e.led)), 'клиент ведёт все вещи'); await aim(s.pages[0], box.id); await aim(s.pages[1], box.id); await s.wait(700); await s.shot('1-предложение'); need(/Потрібне світло|Нужен свет/.test(await text(s.pages[0])), 'без света кнопка просит света');
    if (!(await look(s))[1].torch) await s.tap(1, '.pad-light'); await aim(s.pages[1], box.id); need(await until((v) => v.every((x) => x.all.some((e) => e.id === box.id && e.fx === box.fx + 30)), 6), 'луч второго держит крышку: число +30 у обоих');
    if ((await look(s))[0].torch) await s.tap(0, '.pad-light'); await aim(s.pages[0], box.id); await s.wait(600); await s.shot('2-светит'); need(/Взяти:|Взять:/.test(await text(s.pages[0])), 'первому пишет «Взяти: …»'); need(/Світи: бере друг|Свети: берёт друг|Тримай промінь|Держи луч/.test(await text(s.pages[1])), 'светящему пишет, что луч надо держать');
    await s.tap(0, '.pad-use'); const done = await until((v) => v.every((x) => x.all.some((e) => e.fx === box.fx + 10)), 4); await s.wait(400); await s.shot('3-взяли'); need(done, `след ${box.fx + 10} у обоих`); need((await look(s)).every((v) => !v.all.some((e) => e.what === 'chest' && e.fx >= 40)), 'сундуки закрылись');
    const said = await s.pages[0].evaluate(() => globalThis.said); console.log('звук', JSON.stringify(said)); need(said.filter((e) => e[0] === box.fx + 10).length <= 1, 'звук установки не больше раза'); const now = await Promise.all(s.pages.map((p) => stats(p))); console.log('программ', was.map((v) => v.programs), '→', now.map((v) => v.programs), 'текстур', was.map((v) => v.textures), '→', now.map((v) => v.textures));
    await s.reload(1, 1000); await s.settle(); await s.wait(1500); const back = await look(s); need(back[1].all.some((e) => e.fx === box.fx + 10 && e.led), 'после обновления страницы след на месте'); await s.shot('4-вернулся');
  }) && ok;
}
if (!shots && !ids.length && only !== 'chest') {
  const g = save(2), r = g.rules; g.players.forEach((p, i) => { p.Token = ''; p.Frame = 2; p.X = i ? 0.1 : -0.1; p.Y = 1.2; p.Z = i ? -0.6 : 1.2; }); g.entities = g.entities.filter((e) => e.Kind !== 2);
  // Перегон после первой остановки: событие у окна живёт на 450–1150 м
  g.train.S = r.Engine.S = 520; g.train.V = r.Engine.V = 11; g.train.Throttle = r.Engine.Throttle = 100; Object.assign(r.Engine, { Fire: 90, Water: 90, Pressure: 90, Brake: 0, Hand: false }); g.train.Brake = 0; g.world.Phase = r.Phase = 2; g.world.Stop = r.Stop = 0; g.world.Danger = 0; for (const q of r.Quests ?? []) q.On = q.Done = true;
  r.Night = { ...r.Night, Riding: true, Rescue: 0, Until: 0 }; r.Deck = { ...(r.Deck ?? {}), Seed: 7, Plan: [[1, 3], [1, 3], [1, 0], [1, 0]] }; r.Events = { ...(r.Events ?? {}), Glass: { At: 530, Pick: 3, Riding: 99, Held: 0, Until: 0, Window: 0, Done: false } };
  ok = await pass('окно', g, async ({ s, need, until }) => {
    const q = await until((v) => v.every((x) => x.all.some((e) => e.fx === 23)), 90); if (!need(q, 'сервер начал событие у окна')) { console.log(JSON.stringify(await s.facts()).slice(0, 700)); await s.shot('0-нет'); return; }
    const w = q[0].all.find((e) => e.fx === 23); need(w.led, 'клиент ведёт окно'); const who = 0; await aim(s.pages[0], w.id); await aim(s.pages[1], w.id); await s.wait(1200); await s.shot('1-окно'); if (w.frame !== 2) { console.log('окно в вагоне', w.frame, 'пара в салоне: луч не проверить'); return; }
    if (!(await look(s))[who].torch) await s.tap(who, '.pad-light'); await aim(s.pages[who], w.id); need(await until((v) => v.every((x) => x.all.some((e) => e.id === w.id && e.fx === 24)), 5), 'луч: 24 у обоих'); await s.shot('2-луч');
    need(await until((v) => v.every((x) => !x.all.some((e) => e.id === w.id && (e.fx === 23 || e.fx === 24))), 6), 'окно очищено'); await s.wait(800); await s.shot('3-чисто'); console.log('звук', JSON.stringify(await s.pages[0].evaluate(() => globalThis.said)));
  }) && ok;
}
/** Остальные сцены колоды: куда поставить пару, какое число ждать и чем ответить. Место [вагон, x, z]: 0 — земля, координаты мира. */
const CAR = [2, 0, 0.9], END = [2, 0, -0.9];
const SCENES = {
  1: { ch: 1, fx: 20, at: [[0, 2.2, 162.8], [0, 3.2, 162.2]], won: 'hint.night_cache', play: async (s, w) => { await beam(s, 0, w.id); await beam(s, 1, w.id); } }, // два луча на табличку с лица, со стороны поезда; щелчка нет, есть находка
  2: { ch: 1, fx: 30, at: [[1, 0, -2], [3, 0, 2]] }, // двое под лампами: отвечает само место
  3: { ch: 1, fx: 23, also: 24, ride: 520, glass: true, won: 'hint.night_glass', at: [CAR, END], play: async (s, w) => { await beam(s, 0, w.id); await beam(s, 1, w.id); } },
  4: { ch: 1, fx: 31, ride: 520, at: [CAR, END], play: async (s, w) => { for (const i of [0, 1]) await dark(s, i); await aim(s.pages[0], w.id); } },
  5: { ch: 2, fx: 32, at: [[0, 12.7, 169.6], [0, 13.6, 170.4]], play: async (s, w) => { await dark(s, 0); await aim(s.pages[0], w.id); await beam(s, 1, w.id); for (let k = 0; k < 6 && !(await clicked(s, [w.id])); k++) { await s.wait(2600); await aim(s.pages[0], w.id); await aim(s.pages[1], w.id); await s.wait(200); await s.tap(0, '.pad-use'); await s.wait(400); } } },
  6: { ch: 2, fx: 33, at: [[0, 12.1, 155.4], [0, 13.1, 155.8]] },
  7: { ch: 2, fx: 34, ride: 700, at: [[2, 0, 2.3], [2, 0, -2.3]], play: async (s, w) => { // светит один, ближний к двери, вниз, в щель между полом и дверью
    const d = await Promise.all(s.pages.map((p) => p.evaluate((n) => { const { game: g } = globalThis.karpaty, v = g.beings.map.get(n), e = g.eyes.pos; return v ? Math.hypot(v.x - e.x, v.z - e.z) : 99; }, w.id))), i = d[0] < d[1] ? 0 : 1; await dark(s, 1 - i); await beam(s, i, w.id);
    console.log('щель', await s.pages[i].evaluate((n) => { const { game: g, net } = globalThis.karpaty, v = g.beings.map.get(n), e = g.eyes.pos, f = Math.hypot(v.x - e.x, v.z - e.z), up = e.y - (net.state.entities.get(g.hero.frame ? net.state.me : n)?.wy ?? v.y); g.hero.pitch = Math.atan2(0.03 - up, f); return `до двери ${f.toFixed(2)} м, глаз над полом ${up.toFixed(2)} м, луч вниз ${(-g.hero.pitch * 57.3).toFixed(0)}°`; }, w.id)); } },
  8: { ch: 2, fx: 35, ride: 700, at: [[2, 0, 0], [3, 0, 0]], play: async (s, w, all) => { for (const i of [0, 1]) { const q = all.find((e) => e.frame === i + 2); if (q) await beam(s, i, q.id); } } },
  9: { ch: 3, fx: 36, at: [[0, -108.3, 972.4], [0, -101, 976]], play: async (s, w) => { await s.pages[0].evaluate((x) => { const h = globalThis.karpaty.game.hero; h.yaw += Math.atan2(x[0] - h.x, x[1] - h.z) - h.wyaw; h.pitch = 0; }, [-103, 972.6]); await s.play([[['run', 0, 1, 1200], ['run', 1, 0, 2500]], []]); console.log('отошёл', JSON.stringify((await s.facts()).map((f) => f.at))); } },
  10: { ch: 3, fx: 37, at: [[0, -110.6, 974.6], [1, 0, -2]], play: async (s, w, all) => { const t = all.find((e) => e.what === 'guard_table'); if (t) await beam(s, 0, t.id); } },
  11: { ch: 3, fx: 38, at: [[2, 0, 3.6], [2, 0, 2.6]] },
  12: { ch: 3, fx: 39, at: [[2, 0, 0], [0, -111.6, 972.5]], play: async (s, w, all) => { const t = all.find((e) => e.what === 'window'); if (t) await beam(s, 0, t.id); } },
  13: { ch: 4, fx: 26, at: [[2, 0, 2], [3, 0, 2]], won: 'hint.night_relay_ok', lamp: true, play: async (s) => { for (const i of [0, 1]) if (!(await look(s))[i].torch) await s.tap(i, '.pad-light'); } }, // лампа гаснет сама, метки у неё нет
  14: { ch: 4, fx: 60, at: [[2, 0, 2], [2, 0, -2]], play: async (s) => { for (const i of [0, 1]) await dark(s, i); } },
  15: { ch: 4, fx: 61, at: [CAR, END], play: async (s, w) => { await beam(s, 0, w.id); await beam(s, 1, w.id); } },
  16: { ch: 4, fx: 62, order: [3, 2], at: [[3, 0, 1.6], [3, 0, 0.6]] },
};
const clicked = (s, ids) => s.pages[0].evaluate((q) => globalThis.ear.some((e) => e[0] === 37 && q.includes(e[1])), ids);
const dark = async (s, i) => { if ((await look(s))[i].torch) await s.tap(i, '.pad-light'); }, beam = async (s, i, id) => { for (let k = 0; k < 8 && !(await look(s))[i].torch; k++) { await s.tap(i, '.pad-light'); await s.wait(700); } await aim(s.pages[i], id); }; // нажатие в затемнение главы пропадает
/** Куда отойти паре, которая ничего не делает: иначе «стоять рядом и не шуметь» выйдет само. */ const AWAY = { 13: [[2, 0, -2.6], [2, 0, -1.4]], 14: [[2, 0, -2.6], [2, 0, -1.4]], 16: [[2, 0, -2.6], [2, 0, -1.4]] };
/** Где верный ответ — погасить или отвести луч: фонари у обоих горят ещё до признака, иначе встреча решается сама. */ const LIT = new Set([4, 14]);
/** --ends (встреча 13): пара по концам вагона с лампой, оба глядят вдоль него; --order 3,2 начинает с мастерской. Каждые 0,1 с сила ламп и число вызовов на обоих экранах, кадры раз в секунду, ещё 8 с после исхода. */ const ENDS = args.includes('--ends'), ORDER = arg('order', '2,3').split(',').map(Number);
function scene(id, idle = false) {
  const c = SCENES[id], g = save(c.ch + 1), r = g.rules, e = r.Engine; g.entities = g.entities.filter((q) => q.Kind !== 2); for (const q of r.Quests) q.On = q.Done = true;
  g.players.forEach((p, i) => { p.Token = ''; [p.Frame, p.X, p.Z] = (ENDS ? [[ORDER[0], 0, 3], [ORDER[0], 0, -3]] : idle && AWAY[id] || c.at)[i]; p.Y = p.Frame ? 1.2 : 0; const coal = p.Self.Slots.find((q) => !q.Item); if (coal) Object.assign(coal, { Item: 2, N: 2 }); });
  r.Night = { ...r.Night, Rescue: 0, Until: 0, Riding: !!c.ride || c.ch === 4, Contact: false, Encounter: false }; r.Air = { ...r.Air, Free: 0, Queue: [] };
  const go = (S, V, phase, stop) => { g.train.S = e.S = S; g.train.V = e.V = V; g.train.Throttle = e.Throttle = V ? 100 : 0; g.train.Brake = e.Brake = V ? 0 : 100; Object.assign(e, { Fire: 90, Water: 90, Pressure: 80, Hand: false }); g.world.Phase = r.Phase = phase; g.world.Stop = r.Stop = stop; g.world.Danger = 0; r.Night.Stop = stop; r.Night.Platform = S; };
  if (c.ch === 1 && !c.ride) { go(120, 0, 0, 0); r.Fired = {}; } if (c.ch === 2) Object.assign(r.Ch2, { Kept: true, Made: true, Fitted: true, Open: !!c.ride }); if (c.ride) go(c.ride, 11, 2, 0);
  if (c.ch === 3) { go(1000, 0, 0, 1); r.Ch3.Shown = true; }
  if (c.ch === 4) { go(1600, 9, 2, 1); r.Ch4 = { ...r.Ch4, Stage: 5, T: 60, Seen: true, Gap: 60, Wait: false, Relay: { Kind: id, Order: c.order ?? ORDER, Wait: 3 } }; }
  const plan = [[0, 0], [0, 0], [9, 0], [13, 0]], at = c.ch - 1; plan[at] = [id, 0]; r.Deck = { Seed: Number(arg('seed', 7)), Plan: plan, Scene: Array.from({ length: 17 }, (_, i) => (i === id && c.ride ? { At: c.ride + 10, Left: 99 } : {})) };
  if (c.glass) r.Events = { ...(r.Events ?? {}), Glass: { At: c.ride + 10, Pick: 3, Riding: 99, Held: 0, Until: 0, Window: 0, Done: false } };
  if (shots) { g.world.Mode = Number(arg('mode', '2')); return pass(`${id}${idle ? '' : '-b'}`, g, film(id, c, idle)); }
  return pass(`сцена-${id}`, g, async ({ s, need, until }) => {
    const q = await until((v) => v.every((x) => x.all.some((w) => w.fx === c.fx)), 60); if (!need(q, `сервер начал сцену: ${c.fx} у обоих`)) { console.log(JSON.stringify(await s.facts()).slice(0, 900)); await s.shot('0-нет'); return; }
    const all = q[0].all.filter((w) => w.fx === c.fx), w = all[0]; await s.wait(250); const now0 = await look(s); console.log('вещи', all.map((e) => `${e.what} ${e.id} в ${e.frame}`).join(', ')); need(now0.every((v) => v.all.every((e) => e.led) && (c.lamp || v.marks > 0)), 'клиент ведёт вещи и ставит метку');
    const lamp = await Promise.all(s.pages.map((p) => stats(p))); await aim(s.pages[0], w.id); await aim(s.pages[1], (all[1] ?? w).id); await s.wait(500); await s.shot('1-признак'); await c.play?.(s, w, all); await s.wait(400); await s.shot('2-ответ');
    // Признак гаснет и на время разговора по рации, поэтому успех — это щелчок сервера от самой вещи, а не пропавшее число
    const mine = new Set(all.map((e) => e.id)), heard = () => s.pages[0].evaluate(() => globalThis.ear.filter((e) => e[0] === 37 || String(e[2] ?? '').startsWith('hint.night')).slice(-16)); let won = false, ear = [];
    for (let k = 0; k < 100 && !won; k++) { await s.wait(250); ear = await heard(); won = ear.some((e) => (c.won ? e[2] === c.won : e[0] === 37 && mine.has(e[1]))); } need(won, `пара справилась: ${c.won ?? 'щелчок от вещи'}`); if (!won) console.log(JSON.stringify([await look(s), await s.facts()]).slice(0, 1600)); need(await until((v) => v.every((x) => !x.all.some((e) => mine.has(e.id) && e.fx === c.fx)), 2), 'признак снят у обоих'); await s.wait(700); await s.shot('3-после');
    console.log('события', JSON.stringify(ear)); console.log('звук', JSON.stringify(await s.pages[0].evaluate(() => globalThis.said))); const now = await Promise.all(s.pages.map((p) => stats(p))); console.log('программ', lamp.map((v) => v.programs), '→', now.map((v) => v.programs)); need(now.every((v, i) => v.programs <= lamp[i].programs), 'программы не растут');
  });
}
/** Снимки одной встречи по часам игры: признак, 5 и 15 с, конец. Взгляд один раз наводим на вещь, дальше его никто не трогает. */
function film(id, c, idle) {
  const dir = resolve(shots.replace(/^~/, homedir())), tag = `${String(id).padStart(2, '0')}${idle ? '' : '-b'}`; mkdirSync(join(dir, 'own'), { recursive: true }); const mine = (v) => v.every((x) => x.all.some((w) => w.fx === c.fx || w.fx === c.also));
  return async ({ s, need, until }) => {
    if (LIT.has(id)) for (const i of [0, 1]) for (let k = 0; k < 8 && !(await look(s))[i].torch; k++) { await s.tap(i, '.pad-light'); await s.wait(700); }
    const put = async (k) => { for (const i of [0, 1]) await s.pages[i].screenshot({ path: join(dir, `${tag}-${k}-${i}.jpg`), quality: 90 }); }, q = await until(mine, 60); if (!need(q, `сигнал ${c.fx} у обоих`)) { console.log(JSON.stringify(await s.facts()).slice(0, 700)); return; }
    const all = q[0].all.filter((w) => w.fx === c.fx || w.fx === c.also), w = all[0], t0 = s.ticks, at = async (sec) => { const n = Math.round(sec * 20 - (s.ticks - t0)); if (n > 0) await s.wait(n * 50); }, f0 = await s.facts(), note = [`${tag}: ${idle ? 'ничего не делают' : 'отвечают'}; вещь ${all.map((e) => `${e.what} в вагоне ${e.frame}`).join(', ')}`];
    const along = () => Promise.all(s.pages.map((p, i) => p.evaluate((d) => { const h = globalThis.karpaty.game.hero; h.yaw = d; h.pitch = 0.12; }, i ? 0 : Math.PI))); if (ENDS) await along(); else for (const i of [0, 1]) await aim(s.pages[i], (all[i] ?? w).id); await at(0.5); await put('signal'); if (!idle) await c.play?.(s, w, all); if (ENDS) await along();
    /** --lamps: раз в 0,25 с сила каждого плафона в вагоне вещи, 1 — обычная; кадр первого экрана каждые 2 с. */ const lamps = args.includes('--lamps'), glow = []; const lampsNow = async () => { if (!lamps) return; const t = (s.ticks - t0) / 20, v = await s.pages[0].evaluate((f) => [...globalThis.karpaty.game.beings.list].filter((q) => q.name === 'lamp' && q.e.frame === f).sort((a, b) => a.lampNo - b.lampNo).map((q) => [q.lampNo, q.e.fx, +(q.lamp.intensity / 4).toFixed(3)]), w.frame); glow.push([t.toFixed(2), ...v.map((q) => q.join(':'))].join('\t')); if (Math.round(t * 20) % 40 < 5) await s.pages[0].screenshot({ path: join(dir, 'own', `${tag}-лампа-${String(Math.round(t)).padStart(2, '0')}.jpg`), quality: 90 }); };
    /** Каждая новая подсказка на экране: слова, сколько строк, края, и сразу кадр. */ const seen = [{}, {}], hints = async () => { for (const i of [0, 1]) { const q = await s.pages[i].evaluate(() => { const e = document.querySelector('.note'), r = document.createRange(); if (!e?.textContent || !e.getClientRects().length || +getComputedStyle(e).opacity < 0.5) return null; r.selectNodeContents(e); const b = [...r.getClientRects()].filter((v) => v.width); return { t: e.textContent, строк: new Set(b.map((v) => Math.round(v.y))).size, от: Math.round(Math.min(...b.map((v) => v.left))), до: Math.round(Math.max(...b.map((v) => v.right))), экран: `${innerWidth}×${innerHeight}` }; }); if (!q || seen[i][q.t]) continue; seen[i][q.t] = true; const n = Object.keys(seen[i]).length; console.log(`подсказка ${tag} экран ${i} на ${((s.ticks - t0) / 20).toFixed(1)} с, №${n}:`, JSON.stringify(q)); need(q.строк === 1, `«${q.t}» в одну строку на ${q.экран}`); await s.pages[i].screenshot({ path: join(dir, 'own', `${tag}-подсказка-${n}-${i}.jpg`), quality: 90 }); } };
    const ends = []; let snap = 0; const endsNow = async () => { const t = (s.ticks - t0) / 20, v = await Promise.all(s.pages.map(async (p) => [await p.evaluate((id) => { const b = globalThis.karpaty.game.beings, l = b.map.get(id), o = [...b.list].find((q) => q.name === 'lamp' && q.e.frame === l.e.frame && q !== l); return [l.lamp.intensity / 4, o ? o.lamp.intensity / 4 : -1].map((x) => +x.toFixed(3)); }, w.id), (await stats(p)).calls])); ends.push({ t, lamp: v.map((q) => q[0][0]), other: v.map((q) => q[0][1]), calls: v.map((q) => q[1]) }); if (t >= snap) { snap = Math.floor(t) + 1; for (const i of [0, 1]) await s.pages[i].screenshot({ path: join(dir, 'own', `${tag}-${String(Math.round(t)).padStart(2, '0')}с-${i}.jpg`), quality: 85 }); } };
    let gone = 0; const live = async () => { await hints(); await lampsNow(); if (!gone && !mine(await look(s))) gone = (s.ticks - t0) / 20; }; for (const sec of [5, 15]) { while ((s.ticks - t0) / 20 < sec) { if (ENDS) { await s.wait(100); await endsNow(); if (!gone && !mine(await look(s))) gone = (s.ticks - t0) / 20; if (gone && (s.ticks - t0) / 20 > gone + 8) break; } else { await s.wait(250); await live(); } } await put(`${sec}s`); }
    if (ENDS) { while ((s.ticks - t0) / 20 < (gone || 45) + 8) { await s.wait(100); await endsNow(); if (!gone && !mine(await look(s))) gone = (s.ticks - t0) / 20; } const mid = (q) => q.sort((a, b) => a - b)[q.length >> 1], cut = (a, b) => ends.filter((e) => e.t >= a && e.t < b), sum = (n, q) => q.length && console.log(`${tag} ${n}: лампа ${Math.min(...q.map((e) => e.lamp[0]))}–${Math.max(...q.map((e) => e.lamp[0]))}, посередине ${mid(q.map((e) => e.lamp[0]))}, вторая ${mid(q.map((e) => e.other[0]))}; вызовов ${[0, 1].map((i) => `${mid(q.map((e) => e.calls[i]))} (до ${Math.max(...q.map((e) => e.calls[i]))})`).join(' и ')}`); sum('встреча', cut(1, gone)); for (let k = 0; k < 8; k++) sum(`после исхода ${k}–${k + 1} с`, cut(gone + k, gone + k + 1)); writeFileSync(join(dir, 'own', `${tag}-концы.tsv`), ends.map((e) => [e.t.toFixed(2), ...e.lamp, ...e.other, ...e.calls].join('\t')).join('\n')); }
    while (!gone && (s.ticks - t0) / 20 < 45) { await s.wait(250); await live(); } for (let k = 0; k < (ENDS ? 0 : 24); k++) { await s.wait(250); await hints(); } await put('end'); const lines = await Promise.all(s.pages.map((p) => p.evaluate(() => { const e = document.querySelector('.note'), r = document.createRange(); if (!e?.textContent) return null; r.selectNodeContents(e); const q = [...r.getClientRects()].filter((b) => b.width), y = new Set(q.map((b) => Math.round(b.y))); return { t: e.textContent, строк: y.size, от: Math.round(Math.min(...q.map((b) => b.left))), до: Math.round(Math.max(...q.map((b) => b.right))), экран: innerWidth }; }))); console.log('подсказка', JSON.stringify(lines)); const ear = await s.pages[0].evaluate(() => globalThis.ear.filter((e) => e[0] === 37 || String(e[2] ?? '').startsWith('hint.night'))), won = ear.some((e) => (c.won ? e[2] === c.won : e[0] === 37 && all.some((q) => q.id === e[1]))), f1 = await s.facts();
    note.push(`  признак погас через ${gone || 'больше 45'} с; ответ засчитан: ${won ? 'да' : 'нет'}; здоровье ${f0.map((f) => f.hp)} → ${f1.map((f) => f.hp)}; чужих ${f0[0].foes} → ${f1[0].foes}; события ${JSON.stringify(ear)}`); console.log(note.join('\n')); need(won !== idle, idle ? 'без ответа встреча не засчитана' : 'ответ засчитан'); if (lamps) appendFileSync(join(dir, `own/${tag}-лампы.tsv`), glow.join('\n') + '\n'); appendFileSync(join(dir, 'own/что-где.txt'), note.join('\n') + '\n');
  };
}
for (const id of ids) for (const idle of shots ? [true, false] : [false]) if (!arg('half', '') || (arg('half') === 'a') === idle) ok = (await scene(id, idle)) && ok;
process.exit(ok ? 0 : 1);
