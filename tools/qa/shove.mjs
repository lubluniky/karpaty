// Стены поезда в живой игре: двое толкаются во все стены и лавки шагом, бегом и присев, на 15 кадрах, с рывками и провалами связи. Без кнопки наружу не выходит никто, кроме как в открытый проём кабины на стоянке.
//   tools/qa/gpu.sh shove --run '(cd server && go build -o ../karpaty-host ./cmd/karpaty) && node tools/qa/shove.mjs'      итог в out/shove.json, SEC=60 — сколько секунд толкаться
// Сцены 4–8 — сход сразу после рывка (SCENE=4,5,6,7,8): 4 — стоянка, по десять раз; 5 и 6 — ход 4 м/с, по пять; 7 и 8 — от 8 м/с, по два: догнать такой поезд удаётся не всегда. То страница замирает на 2,5 с, то связь.
// То же перебором из каждой точки, без браузера: client/src/game/walls.test.ts.
import { NO_POLL } from './chrome.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ours } from './host.mjs';
import { guard } from './alive.mjs';

const SEC = Number(process.env.SEC ?? 60), wait = (ms) => new Promise((f) => setTimeout(f, ms)), dir = mkdtempSync(join(tmpdir(), 'shove-')), rows = []; mkdirSync('out', { recursive: true });
const NAMES = ['', 'кабина', 'салон', 'мастерская'], SCENES = [{ go: 0, cars: [2, 3] }, { go: 0, cars: [1, 2] }, { go: 1, cars: [2, 3] }, { go: 1, cars: [1, 3] }, { off: 10, go: 0, cars: [2, 3] }, { off: 5, go: 1, v: 4, gas: 22, at: 1130, cars: [2, 3] }, { off: 5, go: 1, v: 4, gas: 22, at: 1130, cars: [3, 2] }, { off: 2, go: 1, v: 8, gas: 26, at: 790, cars: [2, 3] }, { off: 2, go: 1, v: 8, gas: 26, at: 790, cars: [3, 2] }];
const browser = guard(await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', NO_POLL, '--ignore-gpu-blocklist'] }));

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
  let legal = false;
  const look = async () => {
    await frame(); const now = performance.now(); t.frames++; if (now - was > 90) t.slow++; was = now; const v = z.net.train.v; t.v[0] = Math.min(t.v[0], v); t.v[1] = Math.max(t.v[1], v); // слово хоста: сглаженная s.train.v после рывка врёт в разы
    t.cars[h.frame] = (t.cars[h.frame] ?? 0) + 1; const me = s.entities.get(s.me);
    if (s.led || me?.state & 2) { t.led++; stats.f = -1; return; }
    if (!h.frame && (legal || stats.f === 1 && Math.abs(v) < 0.3 && Math.abs(stats.x) > 0.35 && Math.abs(stats.y + 2) < 0.5)) { if (!legal) t.door = (t.door ?? 0) + 1; legal = true; stats.f = 0; return; } legal = false; // стоянка, открытый проём кабины: ногами можно, вернётся сам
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
      while (h.frame !== own && performance.now() - t1 < 6000) { if (h.frame) h.yaw = Math.atan2(-h.x, (h.frame > own ? 1 : -1) * 2); else { const q = s.frames[1], k = Math.cos(q.yaw), w = Math.sin(q.yaw), e = ((h.x - q.x) * k - (h.z - q.z) * w) < 0 ? -1 : 1; h.yaw = Math.atan2(q.x + e * k - 2 * w - h.x, q.z - e * w - 2 * k - h.z); } await look(); }
      const y = lo + R() * (hi - lo), x = own === 1 ? 0 : (R() - 0.5) * 0.1; t1 = performance.now(); while (h.frame === own && performance.now() - t1 < 2600 && Math.hypot(x - h.x, y - h.z) > 0.4) { h.yaw = Math.abs(h.x) > 0.3 && Math.abs(y - h.z) > 0.3 ? Math.atan2(-h.x, Math.sign(y - h.z) * 0.5) : Math.atan2(x - h.x, y - h.z); await look(); }
      const gait = Math.floor(R() * 3); key('ShiftLeft', gait === 1); squat(gait === 2); const a = (R() < 0.5 ? -1 : 1) * Math.PI / 2 + (R() - 0.5) * (R() < 0.3 ? 2.6 : 0.9); t1 = performance.now(); t.pushes++; while (performance.now() - t1 < 900) { h.yaw = a; await look(); }
    }
  } catch (e) { if (e.message !== 'снаружи') throw e; }
  key('KeyW', false); key('ShiftLeft', false); squat(false); globalThis.shoving = false; for (let i = 0; i < 20; i++) await frame(); const me = s.entities.get(s.me), sec1 = (performance.now() - t0) / 1000; return { ...t, end: h.frame, host: me?.frame, fps: t.frames / sec1, way: z.net.train.s - s0 };
};
const PORT = 20000 + (process.pid % 2000) * 5, hosts = []; process.on('exit', () => { for (const p of hosts) p.kill('SIGKILL'); }); // занятый порт хост молча меняет на следующий
/** Встать у подножки, пережить рывок, сразу сойти, вернуться. Меряет, где подножка и где герой. */
const stepoff = async ([own, times, moving, odd]) => {
  const z = globalThis.karpaty, h = z.game.hero, s = z.net.state, d = (await (await fetch('/data/train.json')).json()).frames[own - 1], frame = () => new Promise((f) => requestAnimationFrame(f)), key = (code, on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code, bubbles: true }));
  const foot = (q, out) => { const p = s.frames[own], x = q.x + Math.sign(q.x) * out, c = Math.cos(p.yaw), n = Math.sin(p.yaw); return [p.x + x * c + q.z * n, p.z - x * n + q.z * c]; }, rows = []; let back = 0, vMax = 0; let last = ''; z.net.on('place', () => { back++; pulled = last; }); let pulled = '';
  const walk = async (x, y, ms, near) => { const t0 = performance.now(); key('KeyW', true); while (h.frame === own && performance.now() - t0 < ms && Math.hypot(x - h.x, y - h.z) > near) { h.yaw = Math.atan2(x - h.x, y - h.z); await frame(); } key('KeyW', false); };
  const steps = d.steps.filter((q) => Math.abs(q.z) > 4);
  for (let i = 0; i < times && h.frame === own; i++) {
    const q = steps[Math.floor(i / 2) % steps.length]; await walk(0, h.z, 2500, 0.3); await walk(0, q.z, 6000, 0.25); await walk(q.to[0], q.z, 7000, 0.2); for (let k = 0; k < 6; k++) await frame();
    const cold = (i + odd) % 2, kind = cold ? 'связь' : 'кадр'; if (cold) await globalThis.ice(2500); else { const end = performance.now() + 2500; while (performance.now() < end); }
    let k = 0; do await frame(); while (!(h.canLeap && h.leap.kind === 'alight') && ++k < 60); if (!h.canLeap || h.leap.kind !== 'alight') { rows.push({ kind, ok: false, why: `у ${q.id} сойти не предлагает, герой ${h.frame}: ${h.x.toFixed(2)}, ${h.z.toFixed(2)}` }); continue; }
    const [fx, fz] = foot(q, 0.35), v = s.train.v, hv = z.net.train.v, aim = Math.hypot(h.leap.x - fx, h.leap.z - fz), b0 = back, px = h.leap.x, pz = h.leap.z, walkable = z.world.walkable(px, pz), gone = z.net.train.s - s.train.s; pulled = ''; h.jump(s.frames); vMax = Math.max(vMax, Math.abs(v));
    let t0 = performance.now(); while (h.hop >= 0 && performance.now() - t0 < 3000) { last = `прыжок ${h.hop.toFixed(2)}, герой ${h.frame}: ${h.x.toFixed(1)}, ${h.y.toFixed(1)}, ${h.z.toFixed(1)}`; await frame(); vMax = Math.max(vMax, Math.abs(s.train.v)); } const land = Math.hypot(h.x - px, h.z - pz), out = h.frame === 0, b1 = back; last = `после: ${h.x.toFixed(1)}, ${h.y.toFixed(1)}, ${h.z.toFixed(1)}`;
    // На стоянке даём хосту время возразить, на ходу поезд ждать не будет: сразу назад.
    if (!moving) for (t0 = performance.now(); performance.now() - t0 < 900; ) await frame(); let hurry = performance.now(), home = false; key('KeyW', true); key('ShiftLeft', true);
    while (performance.now() - hurry < 9000) { if (h.frame && h.hop < 0) { home = h.frame === own; break; } if (!h.frame) { let b = null, m = 1e9; for (const e of steps) { const w = foot(e, 0), g = Math.hypot(w[0] - h.x, w[1] - h.z); if (g < m) { m = g; b = w; } } h.yaw = Math.atan2(b[0] - h.x, b[1] - h.z); if (h.canLeap && h.leap.kind === 'board' && h.leap.frame === own) h.jump(s.frames); } await frame(); vMax = Math.max(vMax, Math.abs(s.train.v)); }
    key('KeyW', false); key('ShiftLeft', false); for (t0 = performance.now(); performance.now() - t0 < 700; ) await frame(); const me = s.entities.get(s.me);
    rows.push({ kind, ok: out && b1 === b0 && aim < Math.min(14, Math.abs(hv) + 1) * 0.35 + 0.1 && land < 0.15, why2: back - b0 ? `${pulled}; место ${walkable ? 'проходимо' : 'НЕПРОХОДИМО'}; поезд у хоста впереди на ${gone.toFixed(1)} м, s ${s.train.s.toFixed(0)}` : '', step: q.id, v: +v.toFixed(1), host: +hv.toFixed(1), aim: +aim.toFixed(2), land: +land.toFixed(2), back: back - b0, home, hp: me?.hp });
  }
  return { rows, vMax, end: h.frame, host: s.entities.get(s.me)?.frame };
};
const host = (save, port, ...a) => { const p = spawn('./karpaty-host', ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', '3', ...a], { stdio: ['ignore', 'ignore', 'pipe'] }); p.log = ''; p.stderr.on('data', (b) => { p.log = (p.log + b).slice(-600); }); p.once('exit', (c) => { if (c) console.log(`хост вышел с кодом ${c}: ${p.log}`); }); hosts.push(p); return { p, down: () => new Promise((f) => { p.once('exit', f); p.kill('SIGTERM'); }) }; };
const open = async (port, n) => { const c = await browser.newContext({ viewport: { width: 480, height: 320 } }), p = await c.newPage(); await p.addInitScript(SLOW); p.bad = []; p.on('pageerror', (e) => p.bad.push(e.message)); await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&q=low&hero=${n}`, { timeout: 110000 }); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000 }).catch(async () => { throw new Error(`страница ${n} не собралась: ${await p.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 200))} ${p.bad.join('; ')}`); }); await p.waitForFunction(() => globalThis.karpaty.game.placed && globalThis.karpaty.net.state.entities.get(globalThis.karpaty.net.state.me), null, { timeout: 30000 }); return p; };

// Одно настоящее сохранение на двоих, дальше правим числа: кто в каком вагоне и едет ли поезд.
const first = join(dir, 'first.json'); { const h = host(first, PORT, '-new'); await ours(h.p, PORT); await Promise.all([open(PORT, 0), open(PORT, 1)]); await wait(2500); await h.down(); const j = JSON.parse(readFileSync(first, 'utf8')); if (j.players?.length !== 2) { console.log('ПЛОХО  в сохранении не двое:', JSON.stringify(j.players)?.slice(0, 300), Object.keys(j).join(' ')); process.exit(1); } }
const only = process.env.SCENE?.split(',').map(Number); // сцены по номерам: на занятой карте восемь страниц сразу не собираются
await Promise.all(SCENES.map(async ({ go, cars, off, v = 8, gas = 60, at = 200 }, i) => {
  if (only ? !only.includes(i) : i > 3) return;
  const save = join(dir, `${i}.json`), j = JSON.parse(readFileSync(first, 'utf8')); let h; const nets = [];
  try {
    for (const p of j.players) Object.assign(p, { Frame: cars[p.Hero], X: 0, Y: 1.05, Z: cars[p.Hero] === 1 ? -2 : 0 });
    if (go) { Object.assign(j.rules.Engine, { Fire: 95, Pressure: 100, Water: 95, Hand: false, Throttle: gas, Brake: 0, S: at, V: v }); j.train.S = at; } writeFileSync(save, JSON.stringify(j));
    h = host(save, PORT + 1 + i); await ours(h.p, PORT + 1 + i, { quiet: true }); for (const _ of cars) nets.push(await proxy(PORT + 1 + i)); const pages = await Promise.all(cars.map((_, n) => open(nets[n].port, n))); let on = true;
    if (off) {
      await Promise.all(pages.map((p, n) => p.exposeFunction('ice', async (ms) => { nets[n].freeze(true); await wait(ms); nets[n].freeze(false); })));
      const got = await Promise.all(pages.map((p, n) => p.evaluate(stepoff, [cars[n], off, go, n + i])));
      got.forEach((t, n) => { const good = t.rows.filter((q) => q.ok).length, ok = good === off && t.vMax <= 14.01 && !pages[n].bad.length; rows.push({ ok, off, go, car: cars[n], ...t }); console.log(`${ok ? 'хорошо' : 'ПЛОХО '} сход, ${NAMES[cars[n]]}, ${go ? `ход около ${v} м/с` : 'стоит'}: верно ${good} из ${t.rows.length}, видимая скорость до ${t.vMax.toFixed(1)}, в конце ${t.end} ${pages[n].bad.slice(0, 2).join('; ')}`); for (const q of t.rows) console.log(`   ${q.ok ? '+' : '-'} ${q.kind} ${q.why ?? `${q.step}: скорость ${q.v}, у хоста ${q.host}; целит в ${q.aim} м от подножки, встал в ${q.land} м от намеченного, возвратов ${q.back} ${q.why2}, назад ${q.home ? 'сел' : 'НЕ сел'}, здоровье ${q.hp}`}`); }); return;
    }
    // Связь: раз в восемь секунд замирает на две с половиной, на середине рвётся совсем.
    const storm = Promise.all(nets.map(async (q, n) => { await wait(3000 + n * 2500); for (let k = 0; on; k++) { if (k === 3) q.cut(); else { q.freeze(true); await wait(2500); q.freeze(false); } for (let w = 0; on && w < 55; w++) await wait(100); } }));
    const got = await Promise.all(pages.map((p, n) => p.evaluate(shove, [cars[n], SEC, 11 + i * 7 + n]))); on = false; await storm;
    got.forEach((t, n) => { const ok = !t.out.length && !t.through.length && !t.far && t.end > 0 && t.host > 0 && t.pushes > SEC / 5 && !pages[n].bad.length && (!go || t.v[1] > 6 && t.way > SEC * 5); rows.push({ ok, go, car: cars[n], ...t, bad: pages[n].bad }); console.log(`${ok ? 'хорошо' : 'ПЛОХО '} ${NAMES[cars[n]]}, ${go ? 'на ходу' : 'стоит'}: толчков ${t.pushes}, скорость ${t.v.map((v) => v.toFixed(1)).join('…')} м/с, проехали ${t.way.toFixed(0)} м, кадров в секунду ${t.fps.toFixed(1)}, долгих кадров ${t.slow}, связь замирала ${nets[n].q.ice} и входила ${nets[n].q.joins}, возвратов ${t.back}, наружу ${t.out.length}, ногами в проём кабины ${t.door ?? 0}, сквозь ${t.through.length}, за бортом ${t.far}, тащили ${t.led}, вагоны ${JSON.stringify(t.cars)}, в конце ${t.end}, у хоста ${t.host} ${[...t.out, ...t.through.slice(0, 5), ...pages[n].bad.slice(0, 2)].join('; ')}`); });
  } catch (e) { rows.push({ ok: false, go, cars, error: e.message.split('\n')[0] }); console.log(`ПЛОХО  сцена ${i}: ${e.message.split('\n')[0]}`); } finally { for (const q of nets) q.close(); await h?.down(); }
}));
writeFileSync('out/shove.json', JSON.stringify(rows, null, 1)); await browser.close(); process.exit(rows.every((r) => r.ok) ? 0 : 1);
