// Ночные вещи на настоящем сервере, двое: сундук (один светит, второй берёт), след после обновления страницы, событие у окна на ходу.
//   node tools/qa/nightlive.mjs [--build night] [--only chest|glass] [--out папка]     сборка — папка стенда, см. stand.mjs
// Код 1: сервер не дал события, клиент его не ведёт, подпись или след не те, ошибка страницы.
import { Stand } from './stand.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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
  const s = await Stand.open({ build, dir, log: own, chapter: from.world.Chapter, from: start, q: 'mid', dpr: 1, pace: 0, seed: 7, hook: (p) => p.addInitScript({ content: vram }) }), need = (ok, what) => { if (!ok) bad.push(what); console.log(`${ok ? 'да ' : 'НЕТ'} ${name}: ${what}`); return ok; };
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

let ok = true;
if (only !== 'glass') {
  const g = save(4); g.players.forEach((p, i) => { p.Token = ''; p.Frame = 2; p.X = i ? 0.1 : -0.15; p.Y = 1.2; p.Z = i ? -1.2 : -2.7; });
  ok = await pass('сундук', g, async ({ s, need, until }) => {
    const q = await until((v) => v.every((x) => x.all.filter((e) => e.what === 'chest' && e.fx >= 40 && e.fx <= 47).length === 2), 40); if (!need(q, 'оба экрана видят два предложения')) { console.log(JSON.stringify(await look(s)).slice(0, 600)); await s.shot('0-нет'); return; }
    const box = q[0].all.find((e) => e.what === 'chest' && e.frame === 2), was = await Promise.all(s.pages.map((p) => stats(p))); need(q.every((v) => v.all.every((e) => e.led)), 'клиент ведёт все вещи'); await aim(s.pages[0], box.id); await aim(s.pages[1], box.id); await s.wait(700); await s.shot('1-предложение'); need(/Потрібне світло|Нужен свет/.test(await text(s.pages[0])), 'без света кнопка просит света');
    if (!(await look(s))[1].torch) await s.tap(1, '.pad-light'); await aim(s.pages[1], box.id); need(await until((v) => v.every((x) => x.all.some((e) => e.id === box.id && e.fx === box.fx + 30)), 6), 'луч второго держит крышку: число +30 у обоих');
    if ((await look(s))[0].torch) await s.tap(0, '.pad-light'); await aim(s.pages[0], box.id); await s.wait(600); await s.shot('2-светит'); need(/Взяти:|Взять:/.test(await text(s.pages[0])), 'первому пишет «Взяти: …»'); need(/Тримай (світло|промінь)|Держи (свет|луч)/.test(await text(s.pages[1])), 'светящему пишет, что луч надо держать');
    await s.tap(0, '.pad-use'); const done = await until((v) => v.every((x) => x.all.some((e) => e.fx === box.fx + 10)), 4); await s.wait(400); await s.shot('3-взяли'); need(done, `след ${box.fx + 10} у обоих`); need((await look(s)).every((v) => !v.all.some((e) => e.what === 'chest' && e.fx >= 40)), 'сундуки закрылись');
    const said = await s.pages[0].evaluate(() => globalThis.said); console.log('звук', JSON.stringify(said)); need(said.filter((e) => e[0] === box.fx + 10).length <= 1, 'звук установки не больше раза'); const now = await Promise.all(s.pages.map((p) => stats(p))); console.log('программ', was.map((v) => v.programs), '→', now.map((v) => v.programs), 'текстур', was.map((v) => v.textures), '→', now.map((v) => v.textures));
    await s.reload(1, 1000); await s.settle(); await s.wait(1500); const back = await look(s); need(back[1].all.some((e) => e.fx === box.fx + 10 && e.led), 'после обновления страницы след на месте'); await s.shot('4-вернулся');
  }) && ok;
}
if (only !== 'chest') {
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
process.exit(ok ? 0 : 1);
