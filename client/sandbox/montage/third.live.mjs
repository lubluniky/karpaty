// То же, что third.mjs, но в настоящей игре: сервер, сохранение перед сценой, двое игроков, запись экрана первого.
//   node client/sandbox/montage/third.live.mjs сервер сохранение   → out/live.webm и out/live-*.png
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, renameSync } from 'node:fs';
import { launch, openFrozen } from '../../../tools/qa/page.mjs';

const [exe, save] = process.argv.slice(2), port = 7791, size = process.env.SIZE ?? '1194x834', [w, h] = size.split('x').map(Number), t0 = Date.now(), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(5), ...a), nap = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync('out', { recursive: true }); copyFileSync(save, '/tmp/third-live.json'); const host = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', '/tmp/third-live.json', '-quiet'], { stdio: 'inherit' }); await nap(700);
const b = await launch(), film = { newContext: (o) => b.newContext({ ...o, recordVideo: { dir: 'out/film', size: { width: w, height: h } } }) }, page = (i, q) => ({ page: `index.html?auto=1&hero=${i}&name=${i ? 'b' : 'a'}&q=${q}&dpr=1` });
const base = `http://127.0.0.1:${port}/`, open = (from, i, q, s) => openFrozen(from, base, page(i, q), { size: s, frozen: false }).then((p) => (say(`игрок ${i} загружен`), p));
// Напарник лёгкий: он нужен серверу, а не нам.
const [me, mate] = await Promise.all([open(film, 0, 'high', size), open(b, 1, 'low', '320x240')]);
try {
  await me.waitForFunction(() => globalThis.karpaty?.game?.placed, null, { timeout: 60000 });
  say('в игре', await me.evaluate(() => {
    const { net, game } = globalThis.karpaty, L = (globalThis.log = []); net.on('note', (topic, v) => { if (topic === 'third' || topic === 'figure') L.push(`записка ${topic} ${JSON.stringify(v)}, s ${net.state.train.s.toFixed(0)}`); });
    const e = [...net.state.entities.values()].filter((x) => x.typeName === 'bench' && x.frame === 2).sort((p, q) => Math.hypot(p.x + 0.72, p.z - 1.4) - Math.hypot(q.x + 0.72, q.z - 1.4))[0]; net.act({ do: 1, id: e.id });
    /** Повернуть голову плавно, как рукой. */
    globalThis.turn = (yaw, pitch, sec) => new Promise((done) => { const h = game.hero, y0 = h.yaw, p0 = h.pitch, d = Math.atan2(Math.sin(yaw - y0), Math.cos(yaw - y0)), a = performance.now(), f = () => { const k = Math.min(1, (performance.now() - a) / sec / 1000), q = k * k * (3 - 2 * k); h.yaw = y0 + d * q; h.pitch = p0 + (pitch - p0) * q; if (k < 1) requestAnimationFrame(f); else done(); }; f(); });
    return `s ${net.state.train.s.toFixed(0)}, лавка ${e.id}`;
  }));
  await nap(1500); const g = () => me.evaluate(() => { const { net, game } = globalThis.karpaty, w = game.roll.saloons.get(2), h = game.hero, m = net.state.entities.get(net.state.me); return { phase: w.ghostly.phase, s: Math.round(net.state.train.s), x: +h.x.toFixed(2), z: +h.z.toFixed(2), eye: +game.eyes.pos.y.toFixed(2), crouch: +h.crouch.toFixed(2), target: m?.target, mate: game.beings.mate?.e.frame }; });
  say('сел', JSON.stringify(await g())); await me.evaluate(() => globalThis.turn(-0.42, 0.03, 1.6)); await me.screenshot({ path: 'out/live-sit.png' });
  let was = ''; for (let i = 0; i < 700; i++) { const q = await g(); if (q.phase !== was) { say(JSON.stringify(q), (await me.evaluate(() => globalThis.log.splice(0))).join('; ')); was = q.phase; } if (q.phase === 'stay' || q.s > 1300) break; await nap(60); }
  await nap(900); await me.screenshot({ path: 'out/live-here.png' }); await nap(1200); await me.evaluate(() => globalThis.turn(1.7, 0, 0.9)); await me.screenshot({ path: 'out/live-back.png' }); say('обернулся', JSON.stringify(await g())); await nap(1300); await me.evaluate(() => globalThis.turn(-0.42, 0.03, 1.1)); await nap(1500); await me.screenshot({ path: 'out/live-after.png' }); say('снова в окно', JSON.stringify(await g()));
  say('кадров в секунду', await me.evaluate(() => new Promise((r) => { let n = 0; const a = performance.now(), f = () => { n++; if (performance.now() - a < 1500) requestAnimationFrame(f); else r((n / 1.5).toFixed(0)); }; f(); }))); say('ошибки:', [...new Set(me.errors)].join(' | ').slice(0, 500) || 'нет');
} finally { const v = me.video(); await me.context().close(); if (v) renameSync(await v.path(), 'out/live.webm'); await b.close(); host.kill(); }
process.exit(0);
