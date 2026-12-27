// Двери вагона и мастерской в настоящей игре: сервер, сохранение, человек доходит пешком, открывает и закрывает каждую. Меряем сами детали: когда пошла ручка, когда полотно, сколько шло, самый большой скачок за кадр.
//   node client/sandbox/montage/doors.live.mjs сервер сохранение   → out/doors.webm, out/dl-<дверь>-*.png
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, renameSync } from 'node:fs';
import { launch, openFrozen } from '../../../tools/qa/page.mjs';

const [exe, save] = process.argv.slice(2), port = 7793, size = process.env.SIZE ?? '900x640', [w, h] = size.split('x').map(Number), t0 = Date.now(), say = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(5), ...a), nap = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync('out', { recursive: true }); copyFileSync(save, '/tmp/doors-live.json'); const host = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', '/tmp/doors-live.json', '-quiet'], { stdio: 'inherit' }); await nap(700);
const b = await launch(), film = { newContext: (o) => b.newContext({ ...o, recordVideo: { dir: 'out/film', size: { width: w, height: h } } }) }, page = (i, q) => ({ page: `index.html?auto=1&hero=${i}&name=${i ? 'b' : 'a'}&q=${q}&dpr=1` });
const open = (from, i, q, s) => openFrozen(from, `http://127.0.0.1:${port}/`, page(i, q), { size: s, frozen: false }).then((p) => (say(`игрок ${i} загружен`), p));
const [me, mate] = await Promise.all([open(film, 0, 'medium', size), open(b, 1, 'low', '320x240')]);
try {
  await me.waitForFunction(() => globalThis.karpaty?.game?.placed, null, { timeout: 60000 });
  await me.evaluate(() => {
    const { net, game } = globalThis.karpaty, h = game.hero, key = (on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: 'KeyW', key: 'w', bubbles: true })), frame = () => new Promise(requestAnimationFrame);
    const doors = () => [...net.state.entities.values()].filter((e) => e.typeName === 'door' && e.frame === h.frame);
    /** Идти клавишей к точке вагона; закрытую дверь на пути открыть. */
    globalThis.walk = async (f, x, z, sec = 14) => { const end = performance.now() + sec * 1000; let shut = 0; while (performance.now() < end) {
      const same = h.frame === f, tz = same ? z : h.frame > f ? 9 : -9, wide = Math.abs(tz - h.z) > 0.5, tx = same && !wide ? x : 0; if (same && Math.hypot(x - h.x, z - h.z) < 0.22) break;
      const d = doors().find((e) => !(e.state & 2) && Math.abs(e.x) < 0.5 && (e.z - h.z) * (e.z - tz) < 0 && Math.abs(e.z - h.z) < 1.3); if (d && performance.now() > shut) { net.act({ do: 18, id: d.id }); shut = performance.now() + 900; }
      h.yaw = wide && Math.abs(h.x) > 0.2 ? Math.atan2(-h.x, Math.sign(tz - h.z) * 0.3) : Math.atan2(tx - h.x, tz - h.z); h.pitch = -0.05; key(!d || Math.abs(d.z - h.z) > 0.6); await frame(); } key(false); return `вагон ${h.frame}, x ${h.x.toFixed(2)}, z ${h.z.toFixed(2)}`; };
    /** Толкнуть дверь и снять ход деталей по кадрам. */
    globalThis.push = async (f, id, x, z) => { const e = doors().find((q) => Math.hypot(q.x - x, q.z - z) < 0.7); if (!e) return { нет: `двери у ${x} ${z}, вагон ${h.frame}` }; const v = game.roll.view, leaf = v.parts.get(`${f - 1}:door_${id}`)?.[0]?.o, grip = v.parts.get(`${f - 1}:handle_${id}`)?.[0]?.o, was = (e.state & 2) !== 0, L = () => leaf.rotation.y + leaf.position.z, G = () => (grip ? grip.rotation.z : 0), l0 = L(), g0 = G(), q = []; net.act({ do: 18, id: e.id }); const a = performance.now(); while (performance.now() - a < 1500) { await frame(); q.push([performance.now() - a, L() - l0, G() - g0, (e.state & 2) !== 0]); }
      const all = Math.abs(q.at(-1)[1]), first = q.find((r) => r[3] !== was)?.[0], mv = q.findIndex((r) => Math.abs(r[1]) > 1e-4), done = q.findIndex((r) => Math.abs(r[1]) > all - 1e-3), gr = q.findIndex((r) => Math.abs(r[2]) > 1e-3), jump = Math.max(...q.slice(1).map((r, i) => Math.abs(r[1] - q[i][1]))); const at = (i) => (i < 0 ? null : Math.round(q[i][0] - first));
      return { было: was ? 'открыта' : 'закрыта', ответ_мс: Math.round(first), ручка: at(gr), поворот: +Math.max(...q.map((r) => Math.abs(r[2]))).toFixed(2), полотно: at(mv), встало: at(done), путь: +all.toFixed(2), скачок: `${Math.round(jump / all * 100)}%`, кадров: q.length }; };
    globalThis.gaze = (x, y, z) => { const o = game.eyes.pos, p = net.state.frames[h.frame], c = Math.cos(p.yaw), n = Math.sin(p.yaw), wx = p.x + x * c + z * n, wz = p.z - x * n + z * c, dx = wx - o.x, dz = wz - o.z; h.yaw = Math.atan2(dx, dz) - p.yaw; h.pitch = Math.atan2(p.y + y - o.y, Math.hypot(dx, dz)); };
  });
  say('в игре', await me.evaluate(() => { const { net, game: { hero: h } } = globalThis.karpaty; return `вагон ${h.frame}, x ${h.x.toFixed(2)}, z ${h.z.toFixed(2)}, скорость ${net.state.train.v.toFixed(1)}`; }));
  const PLAN = [[2, 'front', 0.05, 3.3, 0, 4.3], [2, 'back', -0.05, -3.3, 0, -4.3], [3, 'front', 0.05, 3.3, 0, 4.3], [3, 'side_l', 0, -1.9, 1.2, -2.2], [3, 'side_r', 0, -1.9, -1.2, -2.2], [3, 'back', -0.05, -3.3, 0, -4.3]];
  for (const [f, id, x, z, dx, dz] of PLAN) {
    say(`${f === 2 ? 'вагон' : 'мастерская'} ${id}:`, await me.evaluate((a) => globalThis.walk(...a), [f, x, z])); await me.evaluate((a) => globalThis.gaze(...a), [dx, 1.05 + 1.15, dz]); await nap(350);
    for (const k of [1, 2]) { const r = me.evaluate((a) => globalThis.push(...a), [f, id, dx, dz]); if (k === 2) { await nap(330); await me.screenshot({ path: `out/dl-${f}-${id}-mid.png` }); } say('  ', JSON.stringify(await r)); await me.screenshot({ path: `out/dl-${f}-${id}-${k}.png` }); }
  }
  say('ошибки:', [...new Set(me.errors)].join(' | ').slice(0, 500) || 'нет');
} finally { const v = me.video(); await me.context().close(); if (v) renameSync(await v.path(), 'out/doors.webm'); await b.close(); host.kill(); }
process.exit(0);
