// Стены поезда в живой игре: двое толкаются во все стены и лавки шагом, бегом и присев, на 15 кадрах, с рывками и провалами связи. Без кнопки наружу не выходит никто.
//   tools/qa/gpu.sh shove --run '(cd server && go build -o ../karpaty-host ./cmd/karpaty) && node tools/qa/shove.mjs'      итог в out/shove.json, SEC=60 — сколько секунд толкаться
// То же перебором из каждой точки, без браузера: client/src/game/walls.test.ts.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const SEC = Number(process.env.SEC ?? 60), wait = (ms) => new Promise((f) => setTimeout(f, ms)), dir = mkdtempSync(join(tmpdir(), 'shove-')), rows = []; mkdirSync('out', { recursive: true });
const NAMES = ['', 'кабина', 'салон', 'мастерская'], SCENES = [{ go: 0, cars: [2, 3] }, { go: 0, cars: [1, 2] }, { go: 1, cars: [2, 3] }, { go: 1, cars: [1, 3] }];
const browser = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] });

/** Посредник сети: freeze держит всё в обе стороны, cut рвёт соединения. */
const proxy = async (to) => { const all = new Set(), q = { ice: 0, joins: 0 }, srv = createServer((a) => { a.once('data', (d) => { if (/upgrade: websocket/i.test(d)) q.joins++; }); const b = connect(to, '127.0.0.1'); for (const [p, q] of [[a, b], [b, a]]) { p.pipe(q); p.on('error', () => q.destroy()); p.on('close', () => { q.destroy(); all.delete(p); }); all.add(p); } }); await new Promise((f) => srv.listen(0, '127.0.0.1', f)); return { q, port: srv.address().port, freeze(on) { if (on) q.ice++; for (const s of all) on ? s.pause() : s.resume(); }, cut() { for (const s of all) s.destroy(); }, close() { srv.close(); for (const s of all) s.destroy(); } }; };
/** 15 кадров в секунду и раз в три секунды страница замирает на 0,4 с. */
const SLOW = () => { const raf = globalThis.requestAnimationFrame.bind(globalThis); let cur = 0, next = 0, stall = 0; globalThis.requestAnimationFrame = (f) => raf(function on(t) { if (globalThis.shoving && t !== cur) { if (t < next) { raf(on); return; } cur = t; next = t + 62; if (t > stall) { stall = t + 3000; const end = performance.now() + 400; while (performance.now() < end); } } f(t); }); };
const shove = async ([own, sec, seed]) => {
  const z = globalThis.karpaty, h = z.game.hero, s = z.net.state, def = (await (await fetch('/data/train.json')).json()).frames, frame = () => new Promise((f) => requestAnimationFrame(f)), key = (code, on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code, bubbles: true }));
  const segs = def.map((f) => { const l = f.walls.map((w) => [...w]); for (const q of f.fittings) { const [x, , y] = q.at, i = Math.sign(-x) || 1; if (q.id === 'bench') l.push([x - i * 0.3, y - 0.18, x + i * 0.2, y - 0.18], [x - i * 0.3, y + 0.18, x + i * 0.2, y + 0.18], [x + i * 0.2, y - 0.18, x + i * 0.2, y + 0.18]); else if (q.id === 'chest' || q.id === 'workbench') l.push([x + i * 0.18, y - 0.35, x + i * 0.18, y + 0.35]); } return l; });
  const side = (a, b, c, d, x, y) => (c - a) * (y - b) - (d - b) * (x - a), t = { out: [], through: [], back: 0, pushes: 0, frames: 0, slow: 0, v: [99, -99], cars: {}, led: 0, far: 0 }, stats = { x: h.x, y: h.z, f: h.frame, hop: false };
  let low = false; const squat = (on) => { if (on !== low) { low = on; key('KeyC', true); key('KeyC', false); } }; // присед переключается нажатием
  let rnd = seed; const R = () => (rnd = (rnd * 16807) % 2147483647) / 2147483647, t0 = performance.now(), s0 = z.net.train.s; let was = t0; z.net.on('place', () => { t.back++; }); globalThis.shoving = true;
  const look = async () => {
    await frame(); const now = performance.now(); t.frames++; if (now - was > 90) t.slow++; was = now; const v = z.net.train.v; t.v[0] = Math.min(t.v[0], v); t.v[1] = Math.max(t.v[1], v); // слово хоста: сглаженная s.train.v после рывка врёт в разы
    t.cars[h.frame] = (t.cars[h.frame] ?? 0) + 1; const me = s.entities.get(s.me);
    if (s.led || me?.state & 2) { t.led++; stats.f = -1; return; }
    if (!h.frame) { t.out.push(`из ${stats.f}: ${stats.x.toFixed(2)}, ${stats.y.toFixed(2)} на ${((now - t0) / 1000).toFixed(1)} с`); throw new Error('снаружи'); }
    const d = def[h.frame - 1]; if (h.hop < 0 && (Math.abs(h.x) > d.half || Math.abs(h.z) > d.len / 2)) t.far++;
    if (h.hop < 0 && !stats.hop && stats.f === h.frame && Math.hypot(h.x - stats.x, h.z - stats.y) < 1.2) for (const [a, b, c, e] of segs[h.frame - 1]) if (side(a, b, c, e, stats.x, stats.y) * side(a, b, c, e, h.x, h.z) < 0 && side(stats.x, stats.y, h.x, h.z, a, b) * side(stats.x, stats.y, h.x, h.z, c, e) < 0) t.through.push(`${d.id} [${a}, ${b}, ${c}, ${e}] ${stats.x.toFixed(2)}, ${stats.y.toFixed(2)} → ${h.x.toFixed(2)}, ${h.z.toFixed(2)}`);
    stats.x = h.x; stats.y = h.z; stats.f = h.frame; stats.hop = h.hop >= 0;
  };
  const rooms = def[own - 1].rooms, lo = rooms.at(-1).z[0] + 0.3, hi = rooms[0].z[1] - 0.3; key('KeyW', true);
  try {
    while (performance.now() - t0 < sec * 1000) {
      // Домой, если перешагнул в соседний вагон, потом по проходу к новому месту и оттуда в стену.
      let t1 = performance.now(); key('ShiftLeft', false); squat(false);
      while (h.frame !== own && performance.now() - t1 < 6000) { h.yaw = Math.atan2(-h.x, (h.frame > own ? 1 : -1) * 2); await look(); }
      const y = lo + R() * (hi - lo), x = own === 1 ? 0 : (R() - 0.5) * 0.1; t1 = performance.now(); while (h.frame === own && performance.now() - t1 < 2600 && Math.hypot(x - h.x, y - h.z) > 0.4) { h.yaw = Math.abs(h.x) > 0.3 && Math.abs(y - h.z) > 0.3 ? Math.atan2(-h.x, Math.sign(y - h.z) * 0.5) : Math.atan2(x - h.x, y - h.z); await look(); }
      const gait = Math.floor(R() * 3); key('ShiftLeft', gait === 1); squat(gait === 2); const a = (R() < 0.5 ? -1 : 1) * Math.PI / 2 + (R() - 0.5) * (R() < 0.3 ? 2.6 : 0.9); t1 = performance.now(); t.pushes++; while (performance.now() - t1 < 900) { h.yaw = a; await look(); }
    }
  } catch (e) { if (e.message !== 'снаружи') throw e; }
  key('KeyW', false); key('ShiftLeft', false); squat(false); globalThis.shoving = false; for (let i = 0; i < 20; i++) await frame(); const me = s.entities.get(s.me), sec1 = (performance.now() - t0) / 1000; return { ...t, end: h.frame, host: me?.frame, fps: t.frames / sec1, way: z.net.train.s - s0 };
};
const PORT = 20000 + (process.pid % 2000) * 5, hosts = []; process.on('exit', () => { for (const p of hosts) p.kill('SIGKILL'); }); // занятый порт хост молча меняет на следующий
const host = (save, port, ...a) => { const p = spawn('./karpaty-host', ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', '3', ...a], { stdio: ['ignore', 'ignore', 'pipe'] }); p.log = ''; p.stderr.on('data', (b) => { p.log = (p.log + b).slice(-600); }); p.once('exit', (c) => { if (c) console.log(`хост вышел с кодом ${c}: ${p.log}`); }); hosts.push(p); return { p, down: () => new Promise((f) => { p.once('exit', f); p.kill('SIGTERM'); }) }; };
const open = async (port, n) => { const c = await browser.newContext({ viewport: { width: 480, height: 320 } }), p = await c.newPage(); await p.addInitScript(SLOW); p.bad = []; p.on('pageerror', (e) => p.bad.push(e.message)); await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&q=low&hero=${n}`, { timeout: 110000 }); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000 }).catch(async () => { throw new Error(`страница ${n} не собралась: ${await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 200))} ${p.bad.join('; ')}`); }); await p.waitForFunction(() => globalThis.karpaty.game.placed && globalThis.karpaty.net.state.entities.get(globalThis.karpaty.net.state.me), null, { timeout: 30000 }); return p; };

// Одно настоящее сохранение на двоих, дальше правим числа: кто в каком вагоне и едет ли поезд.
const first = join(dir, 'first.json'); { const h = host(first, PORT, '-new'); await wait(1500); await Promise.all([open(PORT, 0), open(PORT, 1)]); await wait(2500); await h.down(); const j = JSON.parse(readFileSync(first, 'utf8')); if (j.players?.length !== 2) { console.log('ПЛОХО  в сохранении не двое:', JSON.stringify(j.players)?.slice(0, 300), Object.keys(j).join(' ')); process.exit(1); } }
const only = process.env.SCENE?.split(',').map(Number); // сцены по номерам: на занятой карте восемь страниц сразу не собираются
await Promise.all(SCENES.map(async ({ go, cars }, i) => {
  if (only && !only.includes(i)) return;
  const save = join(dir, `${i}.json`), j = JSON.parse(readFileSync(first, 'utf8')); let h; const nets = [];
  try {
    for (const p of j.players) Object.assign(p, { Frame: cars[p.Hero], X: 0, Y: 1.05, Z: cars[p.Hero] === 1 ? -2 : 0 });
    if (go) { Object.assign(j.rules.Engine, { Fire: 95, Pressure: 100, Water: 95, Hand: false, Throttle: 60, Brake: 0, S: 200, V: 8 }); j.train.S = 200; } writeFileSync(save, JSON.stringify(j));
    h = host(save, PORT + 1 + i); await wait(1500); for (const _ of cars) nets.push(await proxy(PORT + 1 + i)); const pages = await Promise.all(cars.map((_, n) => open(nets[n].port, n))); let on = true;
    // Связь: раз в восемь секунд замирает на две с половиной, на середине рвётся совсем.
    const storm = Promise.all(nets.map(async (q, n) => { await wait(3000 + n * 2500); for (let k = 0; on; k++) { if (k === 3) q.cut(); else { q.freeze(true); await wait(2500); q.freeze(false); } for (let w = 0; on && w < 55; w++) await wait(100); } }));
    const got = await Promise.all(pages.map((p, n) => p.evaluate(shove, [cars[n], SEC, 11 + i * 7 + n]))); on = false; await storm;
    got.forEach((t, n) => { const ok = !t.out.length && !t.through.length && !t.far && t.end > 0 && t.host > 0 && t.pushes > SEC / 5 && !pages[n].bad.length && (!go || t.v[1] > 6 && t.way > SEC * 5); rows.push({ ok, go, car: cars[n], ...t, bad: pages[n].bad }); console.log(`${ok ? 'хорошо' : 'ПЛОХО '} ${NAMES[cars[n]]}, ${go ? 'на ходу' : 'стоит'}: толчков ${t.pushes}, скорость ${t.v.map((v) => v.toFixed(1)).join('…')} м/с, проехали ${t.way.toFixed(0)} м, кадров в секунду ${t.fps.toFixed(1)}, долгих кадров ${t.slow}, связь замирала ${nets[n].q.ice} и входила ${nets[n].q.joins}, возвратов ${t.back}, наружу ${t.out.length}, сквозь ${t.through.length}, за бортом ${t.far}, тащили ${t.led}, вагоны ${JSON.stringify(t.cars)}, в конце ${t.end}, у хоста ${t.host} ${[...t.out, ...t.through.slice(0, 5), ...pages[n].bad.slice(0, 2)].join('; ')}`); });
  } catch (e) { rows.push({ ok: false, go, cars, error: e.message.split('\n')[0] }); console.log(`ПЛОХО  сцена ${i}: ${e.message.split('\n')[0]}`); } finally { for (const q of nets) q.close(); await h?.down(); }
}));
writeFileSync('out/shove.json', JSON.stringify(rows, null, 1)); await browser.close(); process.exit(rows.every((r) => r.ok) ? 0 : 1);
