// Двери вагона и мастерской: каждая закрыта, по кадрам в движении, открыта. И верстак с лампой.
//   tools/qa/gpu.sh wagon-third --run 'node client/sandbox/montage/doors.mjs [дверь …]'   → out/d-<дверь>-<миг>.png
import { mkdirSync } from 'node:fs';
import { goto, launch, openFrozen, serve } from '../../../tools/qa/page.mjs';

const page = 'index.html?auto=1&fake=1&spot=wagon&speed=12&n=0&calm=1', at = (frame, x, z, yaw, pitch = -8) => ({ s: 900, v: 12, frame, x, z, yaw, pitch, held: 0 });
/** Место игрока и точка двери в осях вагона. out — та же дверь с площадки. */
const DOOR = { 'home-front': [at(2, 0.05, 2.9, 0), 0, 4.3], 'home-back': [at(2, -0.05, -2.9, 180), 0, -4.3], 'home-front-out': [at(2, 0.45, 5.0, 210), 0, 4.3], 'shop-front': [at(3, 0.05, 2.9, 0), 0, 4.3], 'shop-back': [at(3, -0.05, -2.9, 180), 0, -4.3], 'shop-side_l': [at(3, -0.5, -1.7, 105), 1.2, -2.2], 'shop-side_r': [at(3, 0.5, -1.7, -105), -1.2, -2.2] };
const only = process.argv.slice(2), srv = await serve(), b = await launch(); mkdirSync('out', { recursive: true });
let p; for (const [n, [w, x, z]] of Object.entries(DOOR)) {
  if (only.length && !only.includes(n)) continue; const q = { page, at: w }; p ??= await openFrozen(b, srv.url, q, { size: '900x640' }); await goto(p, q, 40);
  const set = (open) => p.evaluate(([f, x, z, open]) => { const e = [...globalThis.karpaty.net.state.entities.values()].find((e) => e.typeName === 'door' && e.frame === f && Math.hypot(e.x - x, e.z - z) < 0.7); if (!e) return 'двери нет'; e.state = open ? e.state | 2 : e.state & ~2; return `дверь ${e.id}`; }, [w.frame, x, z, open]);
  const snap = (t) => p.screenshot({ path: `out/d-${n}-${t}.png`, animations: 'disabled' }), step = (k) => p.evaluate((k) => globalThis.karpatyStep(k), k);
  const who = await set(false); await step(50); await snap('0'); await set(true); let was = 0; for (const t of [7, 13, 20, 28, 45]) { await step(t - was); was = t; await snap(String(t)); } console.log(n, who, [...new Set(p.errors)].join(' | ').slice(0, 200) || 'без ошибок');
}
if (!only.length || only.includes('bench')) { const q = { page, at: at(3, -0.2, 1.6, 90, -30) }; p ??= await openFrozen(b, srv.url, q, { size: '900x640' }); await goto(p, q, 40); await p.screenshot({ path: 'out/d-bench.png', animations: 'disabled' }); await goto(p, { page, at: at(3, -0.3, 3.2, 160, 0) }, 40); await p.screenshot({ path: 'out/d-bench-hall.png', animations: 'disabled' }); }
await b.close(); srv.close(); process.exit(0);
