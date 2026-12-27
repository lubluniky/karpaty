// Обход построек настоящим героем: сходит с поезда, идёт клавишами по точкам, упирается в стены. Хост настоящий: нечестный шаг он вернёт назад («возвраты»).
//   tools/qa/gpu.sh places --run '(cd server && go build -o ../karpaty-host ./cmd/karpaty) && node tools/qa/places.mjs'      снимки и итог в out/places/
// Точки — в местных метрах постройки. to: [x, z] дойти; push: [x, z] давить туда полторы секунды, стена должна удержать; y — высота ног над началом постройки, ±0,12.
import { NO_POLL } from './chrome.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { parseWorld } from '../../client/src/world/data.ts';
import { ours } from './host.mjs';
import { guard } from './alive.mjs';

const ROUTES = {
  hut: { place: 'hut', way: [{ to: [18, 27.4], run: 1 }, { to: [11, 20], run: 1 }, { to: [5, 12], run: 1 }, { to: [-1.1, 6.2], run: 1 }, { to: [-1.1, 2.4] }, { to: [-1.1, 1], y: 0.32, shot: 'inside' }, { push: [0, -6], y: 0.32 }, { push: [6, 0], y: 0.32 }, { push: [-6, 0], y: 0.32 }, { to: [-0.1, -0.1], y: 0.32 }, { to: [-0.1, -1.3], y: 0.32 }, { push: [2, -1.2], y: 0.32 }, { push: [-2, -1.2], y: 0.32 }, { to: [-0.1, -0.1], y: 0.32 }, { to: [1.8, -0.1], y: 0.32, shot: 'stove' }, { push: [1.6, -1.6], y: 0.32 }, { to: [1.8, 1.2], y: 0.32 }, { push: [0.6, 1.3], y: 0.32 }, { to: [1.8, -0.1], y: 0.32 }, { to: [0.1, 0], y: 0.32 }, { push: [0.9, 6], y: 0.32, shot: 'window' }, { to: [-1.1, 0.9], y: 0.32 }, { to: [-1.1, 2.4] }, { to: [-1.1, 6.2], shot: 'out' }, { push: [3, 0], away: 1 }, { to: [5, 12], run: 1 }, { to: [11, 20], run: 1 }, { to: [18, 27.4], run: 1 }, { home: 1 }] },
  platform: { place: 'platform', way: [{ to: [5.6, -40], run: 1 }, { to: [6.8, -3], run: 1 }, { push: [0, -3], away: 1 }, { to: [7.6, 6], run: 1 }, { to: [7, 9], run: 1 }, { to: [2.9, 8] }, { to: [2.9, 6] }, { to: [2.9, 3.8], y: 0.55, shot: 'top' }, { to: [2, 1], y: 0.55 }, { to: [2, -3.6], y: 0.55 }, { push: [2, -9], y: 0.55 }, { push: [9, -3.6], y: 0.55, shot: 'end' }, { to: [2, -3.4], y: 0.55 }, { to: [2, 0], y: 0.55 }, { to: [0.4, 0], shot: 'edge' }, { push: [3, 0] }, { to: [0.4, 6.5] }, { to: [2.9, 6.9] }, { to: [2.9, 3.8], y: 0.55 }, { to: [2.9, 6.9] }, { to: [0.4, 7] }, { to: [0.4, -20], run: 1 }, { to: [4, -40], run: 1 }, { home: 1 }] },
  tank: { place: 'tank', way: [{ to: [7, 5] }, { to: [6.6, 0.4], shot: 'side' }, { push: [3.55, 0.9] }, { to: [6.6, -4] }, { to: [3.6, -4.4] }, { push: [3.55, 0] }, { to: [3.6, -4.4] }, { to: [1.6, -3.6] }, { to: [1.6, 3.6] }, { to: [3.55, 3.6] }, { push: [3.55, 0], shot: 'under' }, { to: [3.55, 0.7] }, { to: [5.6, 0] }, { to: [6.6, 0.2] }, { to: [6.6, 3.6] }, { to: [3.55, 3.6] }, { to: [3.55, 0.7] }, { to: [1.7, 0] }, { to: [1.6, -4] }, { to: [4, -10], run: 1 }, { home: 1 }] },
  // то же место после пилы: по рельсам проход свободен, комель и крона держат
  sawn: { place: 'windfall', s: 1486, sawn: 1, way: [{ to: [5, -9], run: 1 }, { to: [0, -9] }, { to: [0, -5], shot: 'before' }, { to: [0, 5], shot: 'after' }, { to: [0, 9] }, { to: [0, 5], shot: 'back' }, { to: [0, -4] }, { to: [5, -4] }, { push: [5, 5] }, { to: [5, -4] }, { to: [-1, -4] }, { to: [-1, 4] }, { to: [-5, 4.5] }, { push: [-5, -5] }, { to: [-1, 4] }, { to: [0.5, -5] }, { to: [4.5, -6] }, { home: 1 }] },
  // пила лежит на шпалах, герой берёт её, пилит один до конца (42 с) и идёт сквозь пропил
  saw: { place: 'windfall', s: 1486, saw: [0.4, -8.2], way: [{ to: [5, -10], run: 1 }, { to: [0.4, -9.6] }, { act: 'saw' }, { to: [0.4, -4], shot: 'whole' }, { push: [0.4, 6] }, { act: 'fallen_tree', shot: 'cut' }, { to: [0.2, 5] }, { to: [0, 9] }, { to: [0, 4], shot: 'back' }, { to: [0, -5] }, { push: [6, 4] }, { to: [4.5, -6] }, { home: 1 }] },
  windfall: { place: 'windfall', s: 1486, way: [{ to: [5, -9], run: 1 }, { to: [0.4, -9] }, { to: [0.4, -4], shot: 'rails' }, { push: [0.4, 6], shot: 'touch' }, { to: [0.4, -4] }, { to: [5, -5] }, { push: [5, 5], shot: 'trunk' }, { to: [5, -4] }, { to: [10, -3] }, { to: [10, 5], shot: 'crown' }, { to: [5, 5] }, { push: [5, -5] }, { to: [-3, 4] }, { push: [-3, -5], shot: 'far' }, { to: [-5, 4.5] }, { to: [-9.5, 3.6], shot: 'root' }, { push: [-9, -4] }, { to: [-9.5, 3.6] }, { to: [-12.5, 4] }, { to: [-12.5, -4] }, { to: [-9.4, -6] }, { push: [-9.4, 4], shot: 'pit' }, { to: [-4, -5] }, { push: [-4, 5] }, { to: [-4, -5] }, { to: [4.5, -6] }, { home: 1 }] },
};
process.on('exit', (c) => { if (c === 13) console.log('браузер умер, прогон не считается'); });
const only = process.argv[2]?.split(','), out = 'out/places'; mkdirSync(out, { recursive: true });
const browser = guard(await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', NO_POLL, '--ignore-gpu-blocklist'] })), report = {}; let red = 0;

/** На странице: ведёт героя и меряет каждый кадр. */
const hike = async (r) => {
  const z = globalThis.karpaty, h = z.game.hero, w = z.world, s = z.net.state, o = w.data.places.find((q) => q.id === r.place), c = Math.cos(o.yaw), n = Math.sin(o.yaw), W = ([x, q]) => [o.x + x * c + q * n, o.z + q * c - x * n];
  const key = (code, on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code, bubbles: true })), frame = () => new Promise((f) => requestAnimationFrame(f));
  if (!globalThis.hike) { const t = (globalThis.hike = { back: 0, door: globalThis.door, car: globalThis.car, gap: 9, sink: 0, fly: 0, i: 0, at: '' }); z.net.on('place', () => { t.back++; t.at += ` возврат ${h.x.toFixed(1)},${h.z.toFixed(1)}`; }); }
  const t = globalThis.hike, near = w.data.walls.map((e) => ({ ...e, c: Math.cos(e.yaw), n: Math.sin(e.yaw) }));
  const look = () => {
    if (h.frame) return;
    for (const e of near) { if (h.y + 0.41 > e.y1 || h.y + 1.6 < e.y0) continue; const dx = h.x - e.x, dz = h.z - e.z, u = Math.abs(dx * e.c - dz * e.n) - e.hx, v = Math.abs(dx * e.n + dz * e.c) - e.hz, d = Math.max(u, v) > 0 ? Math.hypot(Math.max(u, 0), Math.max(v, 0)) : Math.max(u, v); if (d < t.gap) { t.gap = d; const X = h.x - o.x, Z = h.z - o.z; t.near = `у стены ${near.indexOf(e)} (${e.y0}…${e.y1}, ${e.hx}×${e.hz}) в точке ${(X * c - Z * n).toFixed(2)}, ${(X * n + Z * c).toFixed(2)}, ноги ${h.y.toFixed(2)}, шаг ${t.i}`; } }
    const g = w.floor(h.x, h.z, h.y); t.sink = Math.max(t.sink, g - h.y); t.fly = Math.max(t.fly, h.y - g);
  };
  const q = r.way[t.i++], [x, y] = q.home ? t.door : W(q.to ?? q.push), t0 = performance.now(), from = [h.x, h.z], limit = q.push ? 1500 : 26000; key('ShiftLeft', !!q.run); key('KeyW', true); let ok = !!q.push;
  while (performance.now() - t0 < limit) { if (q.home && h.frame) { ok = true; break; } const d = Math.hypot(x - h.x, y - h.z); if (d < (q.run ? 0.8 : 0.25)) { ok = !q.push; break; } h.yaw = Math.atan2(x - h.x, y - h.z); h.pitch = -0.08; await frame(); look(); }
  key('KeyW', false); key('ShiftLeft', false); for (let i = 0; i < 12; i++) { await frame(); look(); }
  const up = h.y - o.y, dx = h.x - o.x, dz = h.z - o.z, at = [dx * c - dz * n, up, dx * n + dz * c].map((v) => +v.toFixed(2));
  if (q.home && ok) { // в вагон той же дверью
    const t1 = performance.now(); ok = false; key('KeyW', true); while (performance.now() - t1 < 6000 && !h.frame) { const f = z.net.state.frames[t.car]; h.yaw = Math.atan2(f.x - h.x, f.z - h.z); if (h.canLeap && h.leap.kind === 'board') h.jump(z.net.state.frames); await frame(); } key('KeyW', false); ok = h.frame > 0; for (let i = 0; i < 40; i++) await frame();
    return { ok, at: [h.frame, h.x, h.y, h.z].map((v) => +v.toFixed(2)), step: 'в вагон', sec: +((performance.now() - t0) / 1000).toFixed(1), home: 1 };
  }
  if (q.y !== undefined && Math.abs(up - q.y) > 0.12) ok = false;
  return { ok, at, step: JSON.stringify(q.home ? 'к поезду' : q.to ?? { push: q.push }), sec: +((performance.now() - t0) / 1000).toFixed(1), want: q.y, shot: q.shot, y: h.y, down: !!(s.entities.get(s.me)?.state & 2) };
};
/** Взять вещь или пилить: смотрит на неё, жмёт E и ждёт, пока пропадёт или сломается. */
const deed = async (name) => {
  const z = globalThis.karpaty, h = z.game.hero, frame = () => new Promise((f) => requestAnimationFrame(f)), find = () => [...z.net.state.entities.values()].find((q) => q.typeName === name), key = (on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: 'KeyE', key: 'e', bubbles: true }));
  const t0 = performance.now(); let tries = 0, last = -9e9, done = false, max = 0;
  while (performance.now() - t0 < (name === 'saw' ? 9000 : 75000)) {
    const e = find(); if (!e || e.hpMax > 1 && e.hp === 0) { done = true; break; } max = Math.max(max, e.value);
    const dx = e.wx - h.x, dz = e.wz - h.z; h.yaw = Math.atan2(dx, dz); h.pitch = Math.atan2((e.frame ? e.wy : z.world.height(e.wx, e.wz) + (name === 'saw' ? 0.12 : 0.4)) - h.y - 1.6, Math.hypot(dx, dz));
    if (performance.now() - last > 2500 && e.value === (globalThis.sawn ?? -1)) { tries++; last = performance.now(); for (let i = 0; i < 6; i++) await frame(); key(true); for (let i = 0; i < 6; i++) await frame(); key(false); } globalThis.sawn = e.value; await frame();
  }
  for (let i = 0; i < 30; i++) await frame(); return { ok: done, step: name, at: [`нажатий ${tries}`, `видел ${max} %`], sec: +((performance.now() - t0) / 1000).toFixed(1), y: h.y };
};
const LOOK = () => { const z = globalThis.karpaty, e = [...z.net.state.entities.values()].find((q) => q.typeName === 'fallen_tree'); let whole = 0, broken = 0; z.engine.scene.traverse((o) => { if (!o.name) return; const on = () => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; }; if (o.name.startsWith('whole') && on()) whole++; if (o.name.startsWith('broken') && on()) broken++; }); return { hp: e?.hp, hpMax: e?.hpMax, whole, broken }; };
const off = async () => { // из вагона наружу: к боковой двери и с подножки
  const z = globalThis.karpaty, h = z.game.hero, car = h.frame, key = (on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: 'KeyW', key: 'w', bubbles: true })), frame = () => new Promise((f) => requestAnimationFrame(f));
  for (const [x, zz] of [[0, 4.75], [1.6, 4.75]]) { const t0 = performance.now(); key(true); while (h.frame && performance.now() - t0 < 14000 && Math.hypot(x - h.x, zz - h.z) > 0.2) { h.yaw = Math.atan2(x - h.x, zz - h.z); await frame(); } key(false); }
  for (let i = 0; i < 240 && h.frame; i++) { if (h.canLeap && h.leap.kind === 'alight') h.jump(z.net.state.frames); await frame(); } for (let i = 0; i < 60; i++) await frame(); globalThis.door = [h.x, h.z]; globalThis.car = car; return [h.frame, h.x, h.y, h.z, car];
};
const tell = (k, r) => { console.log(`${r.ok ? 'хорошо' : 'ПЛОХО '} ${k}: возвратов ${r.back}, ближе всего к стене ${r.gap?.toFixed(2)} м ${r.near ?? ''}, провал ${r.sink?.toFixed(2)}, взлёт ${r.fly?.toFixed(2)}, у напарника ноги выше или ниже на ${r.apart?.toFixed(2)} (${r.where}, не видел ${r.blind})${r.at ?? ''} ${r.errors.join('; ')}`); for (const q of r.rows) console.log(`   ${q.ok ? '+' : '-'} ${q.step} → ${q.at.join(' ')}${q.want !== undefined ? ` (ноги ${q.want})` : ''} ${q.sec ?? ''} с${q.down ? ' упал' : ''}`); };
const wait = (ms) => new Promise((f) => setTimeout(f, ms));
await Promise.all(Object.entries(ROUTES).filter(([k]) => !only || only.includes(k)).map(async ([name, r], i) => {
  const port = 7810 + i, save = join(mkdtempSync(join(tmpdir(), 'karpaty-')), 's.json'), rows = [], errors = [];
  const host = (...a) => spawn('./karpaty-host', ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', '1', ...a], { stdio: 'ignore' }); let srv = host('-new');
  const page = async (n) => { const p = await browser.newPage({ viewport: n ? { width: 320, height: 200 } : { width: 1194, height: 834 } }); p.on('pageerror', (e) => errors.push(e.message)); await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&q=low&hero=${n}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 110000 }); return p; };
  try {
    await ours(srv, port, { quiet: true });
    if (r.s) { // поезд сразу у нужного места: правим сохранение
      await wait(1500); await new Promise((f) => { srv.once('exit', f); srv.kill('SIGTERM'); }); const j = JSON.parse(readFileSync(save, 'utf8')), put = (o) => { for (const k in o) if (o[k] && typeof o[k] === 'object') { if (k === 'Engine') { o[k].S = r.s; o[k].V = 0; } else put(o[k]); } };
      put(j.rules); j.train.S = r.s; if ('s' in j.train) j.train.s = r.s; if (r.sawn) { const w = parseWorld(JSON.parse(readFileSync('assets/world/ch1.json', 'utf8')), readFileSync('assets/world/ch1.bin').buffer.slice(0)); j.objects = [{ I: w.type.findIndex((t) => w.types[t] === 'fallen'), State: 1, HP: 0 }]; const e = j.entities.find((q) => j.tables.Types[q.Type] === 'fallen_tree'); e.HP = e.R = 0; }
      if (r.saw) { const o = JSON.parse(readFileSync('assets/world/ch1.json', 'utf8')).places.find((q) => q.id === r.place), c = Math.cos(o.yaw), n = Math.sin(o.yaw), [x, q] = r.saw; Object.assign(j.entities.find((e) => e.Kind === 4 && j.tables.Items[e.Type] === 'saw'), { Frame: 0, X: o.x + x * c + q * n, Y: 0.1, Z: o.z + q * c - x * n }); }
      writeFileSync(save, JSON.stringify(j)); srv = host(); await ours(srv, port, { quiet: true });
    }
    const [p, mate] = await Promise.all([page(0), page(1)]), a = await p.evaluate(off); rows.push({ ok: a[0] === 0, step: 'сошёл с поезда', at: a.slice(1, 4).map((v) => +v.toFixed(2)) });
    if (r.s) { // видна та ель, что надо: одна, целая или половины
      const seen = await p.evaluate(LOOK);
      rows.push({ ok: r.sawn ? !seen.whole && !!seen.broken : !!seen.whole && !seen.broken, step: 'ель', at: [JSON.stringify(seen)] });
    } let apart = 0, where = '';
    for (const _ of r.way) {
      const q = _.act ? { ...(await p.evaluate(deed, _.act)), shot: _.shot } : await p.evaluate(hike, r); rows.push(q); if (process.env.LOUD) console.log(`${name}: ${q.ok ? '+' : '-'} ${q.step} ${q.at.join(' ')}`); if (_.act) { await p.evaluate(() => globalThis.hike.i++); if (_.act === 'fallen_tree') { const seen = [await p.evaluate(LOOK), await mate.evaluate(LOOK)]; rows.push({ ok: seen.every((v) => !v.whole && v.broken), step: 'после пилы: герой и напарник', at: seen.map((v) => JSON.stringify(v)) }); } } if (q.shot) await p.screenshot({ path: `${out}/${name}-${q.shot}.png` }); if (!q.ok && !q.step.includes('push')) { await p.screenshot({ path: `${out}/${name}-stuck.png` }); break; }
      if (!q.home) { await wait(350); const y = await mate.evaluate(() => globalThis.karpaty.game.beings.mate?.y), d = y === undefined ? 0 : Math.abs(y - q.y); if (y === undefined) q.blind = 1; if (d > apart) { apart = d; where = q.step; } } // напарник видит ноги на той же высоте?
    }
    const t = await p.evaluate(() => globalThis.hike), blind = rows.filter((q) => q.blind).length, bad = rows.filter((q) => !q.ok).length || t.back || t.gap < 0.28 || t.sink > 0.35 || apart > 0.08 || blind || errors.length; if (bad) red++; report[name] = { ok: !bad, ...t, apart, where, blind, rows, errors };
  } catch (e) { red++; report[name] = { ok: false, rows, errors: [...errors, e.message.split('\n')[0]] }; } finally { srv.kill(); tell(name, report[name]); }
}));
writeFileSync(`${out}/places.json`, JSON.stringify(report)); await browser.close(); process.exit(red ? 1 : 0);
