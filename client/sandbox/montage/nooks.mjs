// Тёмные углы вагона и щиты: шляпа вблизи, низ полок, под столами, спинки; щит целый, побитый, сломанный изнутри и снаружи.
//   tools/qa/gpu.sh wagon-third --run 'node client/sandbox/montage/nooks.mjs [что …]'   → out/k-<что>.png
import { mkdirSync } from 'node:fs';
import { goto, launch, openFrozen, serve } from '../../../tools/qa/page.mjs';

const page = 'index.html?auto=1&fake=1&spot=wagon&speed=12&n=0&calm=1', at = (x, z, yaw, pitch = 0, low = false, frame = 2) => ({ s: 900, v: 12, frame, x, z, yaw, pitch, held: 0, low });
const VIEW = {
  blind: at(-0.62, -0.62, 205, 0), blind2: at(-0.75, -0.2, 190, 2), hat1: at(-0.15, -0.55, 230, 0), hat2: at(-0.05, -1.35, 270, 5), hat3: at(-0.2, -2.0, 315, 5), hat4: at(-0.4, -1.3, 270, 30, true), rack1: at(0, 2.9, 200, 38), rack2: at(0, 0.6, 150, 40), rack3: at(0, -1.6, 20, 40), rack4: at(0.1, 1.3, 250, 45, true),
  low1: at(0, 2.0, 200, -12, true), low2: at(0, 0.0, 120, -10, true), low3: at(0, -2.8, 40, -10, true), pit: at(-0.35, -0.2, 200, 55), pit2: at(0.3, 2.9, 160, 55), low4: at(0, -2.6, 240, -15, true), up1: at(0, 3.4, 180, 25, true), up2: at(0, -3.4, 0, 25, true), cab: { ...at(0.1, -1.7, 130, 5, false, 1), wait: 150 } };
/** Щит: wear — доля урона. Окна r* справа по ходу (x > 0); out — с насыпи, окно разбито. */
const BOARD = { whole: 0, worn: 0.5, broken: 0.9 }, FROM = { in: at(0.05, 2.1, 90, -6), side: at(0.25, 2.75, 128, -4), out: { ...at(3.1, 0.7, 270, 33), ground: true } };
const only = process.argv.slice(2), srv = await serve(), b = await launch(); mkdirSync('out', { recursive: true }); let p; const err = new Set();
const shoot = async (n, w) => { if (w.ground) { w = { ...w, v: 0 }; await goto(p, { page, at: { ...w, x: 0, frame: 2 } }, 2); w = await p.evaluate((w) => { const { net, world } = globalThis.karpaty, f = net.state.frames[2], X = f.x + w.z * Math.sin(f.yaw), Z = f.z + w.z * Math.cos(f.yaw), r = { x: 0, y: 0, z: 0, yaw: 0 }; let near = 0, d = 1e9; for (let s = w.s - 40; s < w.s + 5; s += 0.05) { world.railAt(s, r); const q = Math.hypot(r.x - X, r.z - Z); if (q < d) { d = q; near = s; } } return { ...w, frame: 0, near, off: w.x }; }, w); } const q = { page, at: w }; p ??= await openFrozen(b, srv.url, q, { size: '900x640' }); await goto(p, q, 10); await p.evaluate(([low, wait]) => { const h = globalThis.karpaty.game.hero; Object.defineProperty(h, 'crouch', { get: () => (low ? 1 : 0), set() {}, configurable: true }); globalThis.karpatyStep(wait); }, [!!w.low, w.wait ?? 12]); await p.screenshot({ path: `out/k-${n}.png`, animations: 'disabled' }); };
for (const [n, w] of Object.entries(VIEW)) if (!only.length || only.some((o) => n.startsWith(o))) await shoot(n, w);
for (const [n, wear] of Object.entries(BOARD)) for (const [k, w] of Object.entries(FROM)) if (!only.length || only.includes('board') || only.includes(k)) {
  p ??= await openFrozen(b, srv.url, { page, at: w }, { size: '900x640' });
  await p.evaluate(([wear, broken]) => { const R = globalThis.karpaty.game.roll, B = R.boards.get(2), G = R.glass.find((q) => q.f === 2); globalThis.keep ??= B.set.bind(B); B.set = (id) => globalThis.keep(id, true, wear); for (const [id, v] of B.list) { v.age = -1; B.set(id); v.age = -1; B.set(id); G.g.crack(id, broken ? 1 : 0); G.g.shut(id, 1); } }, [wear, true]); await shoot(`board-${n}-${k}`, w);
}
console.log([...new Set(p.errors)].join(' | ').slice(0, 300) || 'без ошибок'); await b.close(); srv.close(); process.exit(0);
