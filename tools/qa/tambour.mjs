// Рука у торцевой стены на живом сервере: из тамбура берётся дверь и ничего из-за стены вагона, изнутри берётся всё, что внутри. Оба вагона, оба конца, дверь закрыта и открыта.
//   node tools/qa/tambour.mjs --server ./karpaty --from save-wood.json --out out/tambour [--pitch 45: докуда взгляд ходит вниз]
// Дверь жмём по-настоящему, клавишей E, и ждём ответа сервера; сундуки тоже. Взгляд из тамбура обходит сетку в сторону вагона: что под рукой, решает сама игра.
// Код 1: из тамбура берётся вещь за стеной, дверь не берётся или не слушается с какой-то стороны, вещь внутри не достать ни с одного места, пустой мир.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './page.mjs';
import { ours } from './host.mjs';
import { watcher } from './alive.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, out = arg('out', 'out/tambour'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), bad = [], say = (t) => console.log(`[тамбур] ${t}`), t0 = Date.now(); mkdirSync(out, { recursive: true });
const j = JSON.parse(readFileSync(arg('from'), 'utf8')); j.entities = j.entities.filter((e) => e.Kind !== 2); for (const p of j.players) { p.HP = 100; p.State &= ~2; p.Self.Hp = 100; Object.assign(p.PData, { HP: 100, Down: 0 }); Object.assign(p, { Frame: 2 + (p.Hero ?? j.players.indexOf(p)), X: 0, Y: 1.05, Z: 0, Yaw: 0 }); } // чужих убираем: смотрим на руку, а не на бой
const save = join(mkdtempSync(join(tmpdir(), 'tambour-')), 'save.json'); writeFileSync(save, JSON.stringify(j));
const port = await new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
const srv = spawn(arg('server', './karpaty'), ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet'], { stdio: ['ignore', 'inherit', 'inherit'] }), w = await launch();

/** В странице. WALL — торцевая стена, как в action.ts. */
const tools = () => {
  const z = globalThis.karpaty, g = z.game, s = z.net.state, h = g.hero, r = g.reach, WALL = 4.32, tick = () => new Promise((f) => requestAnimationFrame(f)), all = () => [...s.entities.values()];
  const stand = (f, x, zz) => { h.place(f, x, 1.05, zz, 0, s.frames, z.world); }, world = (f, x, y, zz) => { const p = s.frames[f], c = Math.cos(p.yaw), n = Math.sin(p.yaw); return [p.x + x * c + zz * n, p.y + y, p.z - x * n + zz * c]; };
  /** Дойти шагом, а не прыгнуть: прыжок сервер не признаёт и возвращает на место. */
  const walk = async (f, x, zz) => { for (let k = 0; k < 400; k++) { const dx = x - h.x, dz = zz - h.z, l = Math.hypot(dx, dz); if (l < 0.02) return; const d = Math.min(l, 0.05); stand(f, h.x + dx / l * d, h.z + dz / l * d); await tick(); } };
  const aim = (p, f) => { const o = g.eyes.pos, dx = p[0] - o.x, dz = p[2] - o.z; h.yaw = Math.atan2(dx, dz) - s.frames[f].yaw; h.pitch = Math.atan2(p[1] - o.y, Math.max(0.05, Math.hypot(dx, dz))); };
  const at = () => ({ deed: r.deed, name: r.seen?.name ?? '', id: r.seen?.id ?? 0, z: r.seen ? +r.seen.e.z.toFixed(2) : 0, frame: r.seen?.e.frame ?? 0 }), key = (on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: 'KeyE', key: 'e', bubbles: true }));
  const until = async (f, ms) => { const t = performance.now(); while (performance.now() - t < ms) { if (f()) return true; await tick(); } return false; };
  const door = (f, end) => all().find((e) => e.typeName === 'door' && e.frame === f && Math.abs(e.x) < 0.5 && e.z * end > 4);
  /** Посмотреть на саму створку, где бы она ни стояла, и нажать E. */
  const push = async (f, end, side) => { const d = door(f, end); if (!d) return { why: 'двери нет' }; const open = !!(d.state & 2); let q = null; for (const far of [0.6, 0.45, 0.8]) for (const y of [1.2, 1.0, 1.4]) { await walk(f, 0, d.z + end * side * far); await tick(); aim(open ? world(f, -end * 0.31, 1.05 + y, d.z + end * 0.35) : world(f, 0, 1.05 + y, d.z), f); await tick(); await tick(); q = at(); if (q.id !== d.id) continue; await until(() => false, 250); key(true); await until(() => false, 90); key(false); const ok = await until(() => !!(s.entities.get(d.id).state & 2) !== open, 2500); await until(() => false, 700); const m = s.entities.get(s.me); return { ok, open, far, why: `нажали, дверь не ответила; для сервера я в ${m.frame}: ${m.x.toFixed(2)};${m.z.toFixed(2)}, на экране ${h.frame}: ${h.x.toFixed(2)};${h.z.toFixed(2)}, под рукой ${at().deed}, слова: ${[...document.querySelectorAll('#ui *')].filter((e) => !e.childElementCount && e.textContent.trim() && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => e.textContent.trim()).join(' | ').slice(0, 200)}` }; } return { why: `под рукой ${q.deed} ${q.name}`, open }; };
  /** Взгляд обходит сетку в сторону вагона: что возьмёт рука. */
  const sweep = async (f, end, down) => { const got = {}; let n = 0; for (const [x, zz] of [[0, 4.5], [-0.5, 4.6], [0.5, 4.6], [0, 4.9]]) { await walk(f, x, end * zz); for (let yaw = -60; yaw <= 60; yaw += 15) for (let p = 15; p >= -down; p -= 10) { h.yaw = (end > 0 ? Math.PI : 0) + yaw / 57.2958; h.pitch = p / 57.2958; await tick(); n++; const q = at(); if (q.deed !== 'none' && q.frame === f && Math.abs(q.z) < WALL && !['door', 'revive', 'pick'].includes(q.deed)) (got[`${q.deed} ${q.name} (z ${q.z})`] ??= []).push(`${x};${end * zz} взгляд ${yaw}°/${p}°`); } } return { n, got }; };
  /** Вещи внутри: с какого числа мест вещь ложится под руку. */
  const inside = async (f) => { const res = []; for (const e of all().filter((q) => q.frame === f && q.kind !== 1 && Math.abs(q.z) < WALL && /^(chest|scheme|look|note|speaker|sign|bench)$/.test(q.typeName))) { let ok = 0, last = ''; for (const dz of [0, 0.6, -0.6, 1.1, -1.1]) for (const x of [0, 0.3, -0.3]) for (const y of [0.1, 0.25, -0.1]) { const zz = e.z + dz; if (Math.abs(zz) > 4.05 || ok >= 3) continue; await walk(f, x, zz); aim([e.wx, e.wy + y, e.wz], f); await tick(); const q = at(); last = `${q.deed} ${q.name}`; if (q.id === e.id) ok++; } res.push([`${e.typeName} ${e.x.toFixed(2)};${e.z.toFixed(2)}`, ok, last]); } return res; };
  const chest = async (f) => { const e = all().find((q) => q.typeName === 'chest' && q.frame === f); if (!e) return 'сундука нет'; for (const dz of [0.6, 1, 0.2]) { await walk(f, 0, e.z - Math.sign(e.z) * dz); aim([e.wx, e.wy + 0.1, e.wz], f); await tick(); await tick(); if (at().id !== e.id) continue; const was = e.state; key(true); await until(() => false, 90); key(false); return await until(() => s.entities.get(e.id).state !== was || !!document.querySelector('.chest:not([hidden]), .bag:not([hidden])'), 2000) ? 'открылся' : `нажали, а ничего не изменилось (состояние ${was})`; } return `не под рукой: ${JSON.stringify(at())}`; };
  globalThis.tambour = { opened: (f, end) => !!(door(f, end).state & 2), push, sweep, inside, chest };
};
try {
  await ours(srv, port, { quiet: true }); const eye = watcher(out, bad, say); let tries = 0;
  // Двое, как в игре: первый проверяет второй вагон, вторая третий.
  const two = await Promise.all([0, 1].map(async (i) => { const p = await (await w.newContext({ viewport: { width: 1194, height: 834 } })).newPage(); p.on('pageerror', (e) => bad.push(e.message)); await p.addInitScript(() => { try { localStorage.setItem('kin.lit', '1'); } catch { /* нет хранилища */ } });
    await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=${i}&name=${i ? 'Друга' : 'Перший'}&q=low&dpr=1`, { timeout: 120000 }); await p.waitForFunction(() => globalThis.karpaty?.game?.placed, null, { timeout: 120000 }); await p.evaluate(tools); return p; })); say(`вошли за ${((Date.now() - t0) / 1000).toFixed(0)} с`);
  await Promise.all(two.map(async (p, i) => { const f = i + 2;
    for (const end of [1, -1]) { const name = `вагон ${f}, ${end > 0 ? 'перед' : 'хвост'}`, line = [];
      // Как ходят люди: изнутри открыли, вышли, закрыли за собой, открыли, вошли, закрыли. Сквозь закрытую дверь сервер не пустит. Сначала приводим дверь к «закрыта».
      const act = async (side, want) => { const r = await p.evaluate(([f, e, s]) => globalThis.tambour.push(f, e, s), [f, end, side]), what = `${r.open ? 'закрыть' : 'открыть'} ${side > 0 ? 'из тамбура' : 'изнутри'}`; line.push(`${what}: ${r.ok ? 'да' : r.why}`); if (!r.ok) bad.push(`${name}: ${what} не вышло, ${r.why}`); else if (r.open === want) bad.push(`${name}: дверь была не в том положении`); return r.ok; };
      const look = async (state) => { const q = await p.evaluate(([f, e, d]) => globalThis.tambour.sweep(f, e, d), [f, end, Number(arg('pitch', '45'))]); tries += q.n; for (const [t, l] of Object.entries(q.got)) bad.push(`${name}, дверь ${state}: из тамбура берётся ${t}, взглядов ${l.length} из ${q.n}, первый ${l[0]}`); };
      if (await p.evaluate(([f, e]) => globalThis.tambour.opened(f, e), [f, end])) await act(-1, false);
      if (await act(-1, true) && await act(1, false)) { await look('закрыта'); if (await act(1, true)) { await look('открыта'); await act(-1, false); } }
      say(`${name}: ${line.join('; ')}`); await eye(p, `вагон${f}${end > 0 ? 'перед' : 'хвост'}`, 'дверь'); }
    const l = await p.evaluate((f) => globalThis.tambour.inside(f), f); say(`вагон ${f}, изнутри: ${l.map(([n, ok]) => `${n} — ${ok ? 'да' : 'НЕТ'}`).join(', ')}`); for (const [n, ok, last] of l) if (!ok) bad.push(`вагон ${f}: ${n} изнутри не взять, под рукой ${last}`);
    const c = await p.evaluate((f) => globalThis.tambour.chest(f), f); say(`вагон ${f}, сундук клавишей E: ${c}`); if (c !== 'открылся') bad.push(`вагон ${f}: сундук ${c}`); await p.screenshot({ path: `${out}/вагон-${f}-сундук.png` }); }));
  say(`взглядов из тамбура ${tries}`); say(eye.told());
} catch (e) { bad.push(String(e.stack ?? e).slice(0, 500)); } finally { await w.close(); srv.kill('SIGTERM'); }
if (bad.length) { console.log(`Беды: ${bad.length}\n${[...new Set(bad)].join('\n')}`); process.exit(1); } console.log(`[тамбур] цел, ${((Date.now() - t0) / 1000).toFixed(0)} с`);
