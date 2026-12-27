// Подъём напарника на живом сервере: первый с телефона 912×420 подходит к лежащему от 2,4 м до 1 м, на каждом шаге сверяем кнопку с расстоянием, с которого её дают (ближе 1,88 м; сервер поднимает с 2,3). Потом держит палец, и напарник должен встать.
//   node tools/qa/lift.mjs --server ./karpaty --from save-wood.json --where земля   (или --where вагон, или save-ride.json --where кабина: на ходу, там тесно, только с 1,1 м) --out out/lift   (--tablet: поднимает планшет 1194×834, лежит телефон)
// Код 1: кнопка есть дальше 1,9 м, кнопки нет ближе 1,8 м, после удержания не встал, отказ сервера, пустой мир.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './page.mjs';
import { ours } from './host.mjs';
import { watcher } from './alive.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, where = arg('where', 'земля'), swap = process.argv.includes('--tablet'), out = arg('out', 'out/lift'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
const j = JSON.parse(readFileSync(arg('from'), 'utf8')), [a, b] = j.players, inside = where === 'вагон', cab = where === 'кабина';
if (inside) { Object.assign(a, { Frame: 2, X: 0, Y: 1.05, Z: -1.4, Yaw: 0 }); Object.assign(b, { Frame: 2, X: 0, Y: 1.05, Z: 1, Yaw: 0 }); } // проход второго вагона, лежит в 2,4 м
else if (cab) { Object.assign(a, { Frame: 1, X: 0, Y: 1.05, Z: -2.7, Yaw: 0 }); Object.assign(b, { Frame: 1, X: 0, Y: 1.05, Z: -1.6, Yaw: 0 }); }
else { Object.assign(b, { Frame: 0, X: a.X, Y: a.Y, Z: a.Z + 2.4, Yaw: 0 }); Object.assign(a, { Frame: 0, Yaw: 0 }); }
const stands = [a, b].map((p) => [p.Frame, p.X, p.Z]); for (const p of [a, b]) { p.HP = 100; p.State &= ~2; p.Self.Hp = 100; p.PData.HP = 100; p.PData.Down = 0; }
const save = join(mkdtempSync(join(tmpdir(), 'lift-')), 'save.json'); writeFileSync(save, JSON.stringify(j));
const port = await new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
const host = () => spawn(arg('server', './karpaty'), ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet'], { stdio: ['ignore', 'inherit', 'inherit'] }); let srv = host(); const bad = [], w = await launch(), say = (t) => console.log(`[${where}${swap ? ', планшет' : ''}] ${t}`);
try {
  await ours(srv, port, { quiet: true }); const eye = watcher(out, bad, say);
  const [p, q] = await Promise.all((swap ? [[1194, 834, 2], [912, 420, 3]] : [[912, 420, 3], [1194, 834, 2]]).map(async ([width, height, deviceScaleFactor], i) => {
    const p = await (await w.newContext({ viewport: { width, height }, deviceScaleFactor, hasTouch: true, isMobile: true })).newPage(); p.on('pageerror', (e) => bad.push(e.message)); await p.addInitScript(() => { try { localStorage.setItem('kin.lit', '1'); } catch { /* нет хранилища */ } });
    await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=${i}&name=${i ? 'Друга' : 'Перший'}&q=mid`, { timeout: 120000 }); await p.waitForFunction(() => globalThis.karpaty?.game?.placed, null, { timeout: 120000 }); return p;
  }));
  // Лежащий через минуту встаёт сам, а грузиться страницы могут дольше. Поэтому сначала оба входят, потом сервер перезапускаем с тем же портом, и в сохранении второй уже лежит.
  for (const [i, u] of [p, q].entries()) await u.evaluate(([f, x, z]) => { const g = globalThis.karpaty; g.game.hero.place(f, x, 1.05, z, 0, g.net.state.frames, g.world); }, stands[i]); await sleep(1200);
  srv.kill('SIGTERM'); await new Promise((r) => (srv.exitCode === null ? srv.once('exit', r) : r())); const k = JSON.parse(readFileSync(save, 'utf8')), m = k.players.find((x) => x.Hero === 1) ?? k.players[1]; m.HP = 0; m.State |= 2; m.Self.Hp = 0; Object.assign(m.PData, { HP: 0, Down: 0.01, Wind: 0 }); writeFileSync(save, JSON.stringify(k));
  srv = host(); await ours(srv, port, { quiet: true }); await Promise.all([p, q].map((u) => u.waitForFunction(() => { const s = globalThis.karpaty.net.state, l = [...s.entities.values()].filter((e) => e.kind === 1); return s.link === 'open' && l.length === 2 && l.some((e) => e.state & 2); }, null, { timeout: 40000, polling: 100 }).catch(() => bad.push('после перезапуска сервера напарник не лежит или связь не вернулась'))));
  /** Встать в d метрах от лежащего и смотреть на него (или прямо, поверх него). */
  const stand = (d, over) => p.evaluate(([d, over]) => { const z = globalThis.karpaty, s = z.net.state, h = z.game.hero, m = [...s.entities.values()].find((e) => e.kind === 1 && e.id !== s.me); if (d) h.place(h.frame, m.x, m.y, m.z - d, 0, s.frames, z.world); h.yaw = 0; h.pitch = over ? -0.15 : -Math.atan2(1.4, Math.max(0.5, d || Math.hypot(h.x - m.x, h.z - m.z))); }, [d, over]);
  const look = () => p.evaluate(() => { const z = globalThis.karpaty, s = z.net.state, me = s.entities.get(s.me), m = [...s.entities.values()].find((e) => e.kind === 1 && e.id !== s.me), r = z.game.reach, words = [...document.querySelectorAll('#ui *')].filter((e) => !e.childElementCount && e.textContent.trim() && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => e.textContent.trim()); return { far: +Math.hypot(me.wx - m.wx, me.wz - m.wz).toFixed(2), deed: r.deed, down: !!(m.state & 2), my: !!(me.state & 2), text: words.find((t) => /підняти/i.test(t)) ?? '', words: words.join(' | ') }; });
  const start = await look(); say(`на старте ${JSON.stringify(start).slice(0, 300)}`); if (!start.down) bad.push('напарник не лежит: проверять нечего');
  for (const over of [false, true]) for (const d of cab ? [1.1] : [2.4, 2.2, 2.05, 1.95, 1.8, 1.5, 1.0]) {
    await stand(d, over); await sleep(450); const r = await look(), on = r.deed === 'revive', line = `${over ? 'смотрит поверх' : 'смотрит на него'}, ${d} м (для сервера ${r.far}): ${on ? `кнопка «${r.text}»` : `кнопки нет, под рукой ${r.deed}`}`; say(line);
    if (!r.down) { bad.push(`встал сам на ${d} м, до удержания`); break; } if (on && r.far > 1.9) bad.push(`кнопка горит дальше 1,9 м: ${line}`); if (!on && r.far <= 1.8 && !over) bad.push(`рядом, а кнопки нет: ${line}`); if ([2.2, 1.8].includes(d) && !over) await p.screenshot({ path: `${out}/${where}-${d}.png` });
  }
  const from = cab ? 1.1 : 1.8; await stand(from, false); await sleep(500); const v = await p.evaluate(() => { const L = (globalThis.lift = { t0: 0, up: 0 }), s = globalThis.karpaty.net.state; addEventListener('touchstart', () => { L.t0 ||= performance.now(); }, { capture: true, once: true }); setInterval(() => { const m = [...s.entities.values()].find((e) => e.kind === 1 && e.id !== s.me); if (L.t0 && !L.up && m && !(m.state & 2)) L.up = performance.now(); }, 30); return s.train.v; }); const pad = await p.locator('.pad-use').boundingBox(), c = await p.context().newCDPSession(p), at = { x: pad.x + pad.width / 2, y: pad.y + pad.height / 2, id: 1 }, t0 = Date.now(); let up = 0, last = null;
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] }); for (let k = 0; k < 60 && !up; k++) { await sleep(150); last = await look(); if (k === 8) await p.screenshot({ path: `${out}/${where}-держит.png` }); if (!last.down) up = Date.now() - t0; } await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const took = up ? await p.evaluate(() => (globalThis.lift.up - globalThis.lift.t0) / 1000) : 0; if (took > 5) bad.push(`поднимал ${took.toFixed(1)} с, должно быть 3–4`);
  say(up ? `прижал один раз и держал ${took.toFixed(1)} с с ${from} м, поезд ${v.toFixed(1)} м/с: напарник встал` : `держал 9 с, не встал: ${JSON.stringify(last).slice(0, 400)}`); if (!up) bad.push('после удержания напарник не встал');
  await sleep(600); const his = await q.evaluate(() => { const s = globalThis.karpaty.net.state; return { hp: s.self.hp, down: !!(s.entities.get(s.me).state & 2) }; }); say(`у поднятого на экране: ${JSON.stringify(his)}`); if (up && his.down) bad.push('на его экране он всё ещё лежит');
  for (const [u, n] of [[p, 'поднимал'], [q, 'лежал']]) { await u.screenshot({ path: `${out}/${where}-после-${n}.png` }); await eye(u, n, `${where}-после`); } say(eye.told());
} catch (e) { bad.push(String(e.stack ?? e).slice(0, 500)); } finally { await w.close(); srv.kill('SIGTERM'); }
if (bad.length) { console.log(`Беды: ${bad.length}\n${[...new Set(bad)].join('\n')}`); process.exit(1); } console.log(`[${where}] подъём цел`);
