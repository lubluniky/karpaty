// Двое на настоящем сервере в главе 1: первый кнопкой E открывает чемодан, разбирает поленницу и ящик, второй стоит рядом и видит то же; потом второй входит заново, потом оба падают и просыпаются.
//   tools/qa/gpu.sh seen --run '(cd server && go build -o ../karpaty-host ./cmd/karpaty) && node tools/qa/seen.mjs'      снимки глазами второго в out/seen/
// Заодно меряем, на той ли высоте клиент держит неподвижные вещи: e.wy против земли мира.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './page.mjs';
import { guard } from './alive.mjs';
import { ours } from './host.mjs';

const out = 'out/seen', port = 7860, dir = mkdtempSync(join(tmpdir(), 'seen-')), save = join(dir, 's.json'), wait = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
let bad = 0; const say = (ok, t) => { if (!ok) bad++; console.log(`${ok ? 'да ' : 'НЕТ'} ${t}`); };
const host = (...a) => spawn('./karpaty-host', ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', '1', '-personal', join(dir, 'нет.json'), ...a], { stdio: 'ignore' }), stop = (h) => new Promise((r) => { h.once('exit', r); h.kill('SIGTERM'); });
let srv = host('-new'); await ours(srv, port); const b = guard(await launch({ gpu: true })), errors = [];
/** В странице: ходьба, рука и глаза. */
const kit = () => {
  const z = globalThis.karpaty, h = z.game.hero, s = z.net.state, frame = () => new Promise((r) => requestAnimationFrame(r)), key = (c, on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: c, key: c, bubbles: true })), d = () => z.world.data;
  const T = (globalThis.T = {
    /** Из вагона через боковую дверь. */
    async off() { for (const [x, q] of [[0, 4.75], [1.6, 4.75]]) { const t = performance.now(); key('KeyW', true); while (h.frame && performance.now() - t < 14000 && Math.hypot(x - h.x, q - h.z) > 0.2) { h.yaw = Math.atan2(x - h.x, q - h.z); const o = [...s.entities.values()].find((e) => e.typeName === 'door' && e.frame === h.frame && !(e.state & 6) && Math.hypot(e.x - h.x, e.z - h.z) < 1.3); if (o && !(T.n = ((T.n ?? 0) + 1) % 40)) z.net.act({ do: 18, id: o.id }); await frame(); } key('KeyW', false); } for (let i = 0; i < 240 && h.frame; i++) { if (h.canLeap && h.leap.kind === 'alight') h.jump(s.frames); await frame(); } for (let i = 0; i < 40; i++) await frame(); return h.frame === 0; },
    async go(x, q, near) { const t = performance.now(); let px = h.x, pz = h.z, at = t, side = 0; key('KeyW', true); while (performance.now() - t < 60000 && Math.hypot(x - h.x, q - h.z) > near) { const n = performance.now(); if (n - at > 700) { if (Math.hypot(h.x - px, h.z - pz) < 0.5) side = n + 900; px = h.x; pz = h.z; at = n; } h.yaw = Math.atan2(x - h.x, q - h.z) + (side > n ? 1.2 : 0); h.pitch = -0.1; await frame(); } key('KeyW', false); await frame(); return Math.hypot(x - h.x, q - h.z) <= near + 0.3; },
    look(i, up) { const o = z.game.eyes.pos, x = d().x[i] - o.x, q = d().z[i] - o.z; h.yaw = Math.atan2(x, q); h.pitch = Math.atan2(d().y[i] + up - o.y, Math.hypot(x, q)); },
    /** Жать E, пока сервер не скажет «взято». */
    async take(i) { let n = 0; const deeds = new Set(); for (let k = 0; k < 900 && !s.objects.get(i)?.state; k++) { T.look(i, 0.3); if (k % 45 === 20) { deeds.add(z.game.reach.deed); n++; key('KeyE', true); } if (k % 45 === 26) key('KeyE', false); await frame(); } key('KeyE', false); return { done: s.objects.get(i)?.state === 1, n, deeds: [...deeds] }; },
    /** Что нарисовано на месте предмета: видимо ли и стоит ли прямо. */
    drawn(i) { const r = []; z.engine.scene.traverse((m) => { if (!m.isBatchedMesh || !m.name.startsWith('things-')) return; const M = m.matrix.clone(); for (let k = 0; k < m.instanceCount; k++) { m.getMatrixAt(k, M); const e = M.elements; if (Math.hypot(e[12] - d().x[i], e[14] - d().z[i]) < 1.6) r.push({ seen: m.visible && m.getVisibleAt(k), up: +(e[5] / Math.hypot(e[4], e[5], e[6])).toFixed(2) }); } }); return r; },
    near: (type, x, q) => { let best = -1, l = 1e9; for (let i = 0; i < d().count; i++) if (d().types[d().type[i]] === type) { const n = Math.hypot(d().x[i] - x, d().z[i] - q); if (n < l) { l = n; best = i; } } return [best, d().x[best], d().z[best]]; },
    /** Неподвижные вещи на земле: на сколько ошиблась высота, м. */
    high() { let n = 0, worst = 0, name = ''; for (const e of s.entities.values()) if (e.frame === 0 && (e.kind === 3 || e.kind === 4 || e.kind === 5)) { n++; const w = Math.abs(e.wy - z.world.height(e.x, e.z) - e.y); if (w > worst) { worst = w; name = e.typeName; } } return { n, worst: +worst.toFixed(2), name }; },
    where: () => ({ frame: h.frame, x: +h.x.toFixed(1), z: +h.z.toFixed(1), down: !!(s.entities.get(s.me)?.state & 2), hp: s.self.hp, link: s.link, chapter: s.chapter }),
    states: (l) => l.map((i) => s.objects.get(i)?.state ?? 0),
  });
};
const page = async (n) => { const c = await b.newContext({ viewport: { width: 1194, height: 834 } }), p = await c.newPage(); p.on('pageerror', (e) => errors.push(e.message)); return p; };
const enter = async (p, n) => { await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&q=mid&dpr=1&hero=${n}&name=${n ? 'Друга' : 'Перший'}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1' && globalThis.karpaty?.game?.placed, null, { timeout: 90000 }); await p.evaluate(kit); await wait(700); };
const height = async (p, t) => { const r = await p.evaluate(() => T.high()); say(r.worst < 0.05, `высота вещей, ${t}: ${r.n} штук на земле, худшая ошибка ${r.worst} м ${r.name}`); };
try {
  const [A, B] = await Promise.all([page(0), page(1)]); await Promise.all([enter(A, 0), enter(B, 1)]); await height(A, 'первый вход'); await height(B, 'первый вход, второй игрок');
  say((await Promise.all([A, B].map((p) => p.evaluate(() => T.off())))).every(Boolean), 'оба сошли с поезда'); const ids = [];
  for (const [type, x, q, side] of [['suitcase', -5, 78, 2.6], ['logpile', -28, 97, 4], ['crate', 6, 150, 2.6]]) {
    const [i, ox, oz] = await A.evaluate((a) => T.near(...a), [type, x, q]); ids.push(i);
    const went = await Promise.all([A.evaluate((a) => T.go(...a), [ox, oz, 1.35]), B.evaluate((a) => T.go(...a), [ox + (type === 'crate' ? 1 : 0.5), oz - side, 0.7])]); if (!went.every(Boolean)) console.log('   дошли:', went, await A.evaluate(() => T.where()), await B.evaluate(() => T.where()));
    await B.evaluate((i) => T.look(i, 0.3), i); await wait(400); const was = await B.evaluate((i) => T.drawn(i), i); await B.screenshot({ path: `${out}/${type}-1-до.jpg`, quality: 85 });
    const clock = B.evaluate((i) => new Promise((r) => { const f = () => (globalThis.karpaty.net.state.objects.get(i)?.state ? requestAnimationFrame(() => r({ t: Date.now(), drawn: T.drawn(i) })) : requestAnimationFrame(f)); f(); setTimeout(() => r(null), 40000); }), i);
    const took = await A.evaluate((i) => T.take(i).then((r) => ({ ...r, t: Date.now() })), i), saw = await clock; await wait(300); await B.screenshot({ path: `${out}/${type}-2-после.jpg`, quality: 85 });
    say(took.done, `${type}: первый взял кнопкой «${took.deeds}», нажатий ${took.n}`); const now = await B.evaluate((i) => T.drawn(i), i), right = type === 'logpile' ? now.every((e) => !e.seen) : now.some((e) => e.seen && e.up < 0.5);
    say(was.length > 0 && was.every((e) => e.seen && e.up > 0.8) && !!saw && right, `${type}: второй видел ${JSON.stringify(was)}, через ${saw ? saw.t - took.t : '?'} мс видит ${JSON.stringify(now)}`);
  }
  // Второй входит заново новой страницей и видит то же.
  await enter(B, 1); say((await B.evaluate((l) => T.states(l), ids)).every((s) => s === 1), 'вошёл заново: сервер помнит взятое'); await height(B, 'повторный вход');
  const again = await B.evaluate((l) => l.map((i) => T.drawn(i).map((e) => e.up)), ids); say(again[0].every((u) => u < 0.5) && again[2].every((u) => u < 0.5), `вошёл заново: чемодан и ящик на боку ${JSON.stringify(again)}`);
  if (await B.evaluate(() => T.where().frame)) await B.evaluate(() => T.off()); const [, sx, sz] = await B.evaluate((i) => [i, globalThis.karpaty.world.data.x[i], globalThis.karpaty.world.data.z[i]], ids[0]); await B.evaluate((a) => T.go(...a), [sx + 0.5, sz - 2.6, 0.7]); await B.evaluate((i) => T.look(i, 0.3), ids[0]); await wait(400); await B.screenshot({ path: `${out}/suitcase-3-заново.jpg`, quality: 85 });
  // Общее падение: в сохранении оба лежат, сервер их будит в вагоне. Страницы не перезагружаем: они переподключаются сами.
  await wait(500); await stop(srv); const j = JSON.parse(readFileSync(save, 'utf8')); let downed = 0; const walk = (o) => { if (!o || typeof o !== 'object') return; for (const k in o) { if (k === 'PData' || k === 'pdata') { o[k].HP = 0; o[k].Down = 0.5; o[k].Wind = 0; downed++; } else walk(o[k]); } }; walk(j); writeFileSync(save, JSON.stringify(j)); srv = host();
  let up = null; for (let k = 0; k < 60; k++) { await wait(500); const w = await Promise.all([A, B].map((p) => p.evaluate(() => T.where()))); if (w.every((q) => q.link === 'open' && q.frame > 0 && !q.down)) { up = w; break; } up = null; if (k === 59) console.log('   ', JSON.stringify(w)); }
  say(downed === 2 && !!up, `оба упали и проснулись в вагоне: ${JSON.stringify(up)}`); await wait(800); await height(A, 'после падения'); await height(B, 'после падения, второй'); say((await A.evaluate((l) => T.states(l), ids)).every((s) => s === 1), 'после падения взятое осталось взятым'); say((await A.evaluate((i) => T.drawn(i), ids[0])).every((e) => e.up < 0.5), 'после падения чемодан на боку');
  await enter(A, 0); await height(A, 'вход после падения');
} catch (e) { say(false, String(e.stack ?? e).slice(0, 400)); } finally { srv.kill(); await b.close(); }
for (const e of errors) say(false, `консоль: ${e}`); process.exit(bad ? 1 : 0);
