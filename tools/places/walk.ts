/**
 * Герой у построек: стены держат, проёмы пускают. Ходит теми же slide и floor, что в игре, шагом до 17 см за кадр (бег при 30 кадрах).
 *   node tools/places/walk.ts [--chapter 2] [место…]    — мир уже собран: node tools/worldgen/main.ts --chapter 2
 */
import { existsSync, readFileSync } from 'node:fs';
import { createCollide } from '../../client/src/world/collide.ts';
import { heightAt, parseWorld, type WorldFile } from '../../client/src/world/data.ts';

const root = new URL('../../', import.meta.url).pathname, args = process.argv.slice(2), at = args.indexOf('--chapter'), ch = at < 0 ? 1 : Number(args.splice(at, 2)[1]);
const json = JSON.parse(readFileSync(`${root}assets/world/ch${ch}.json`, 'utf8')) as WorldFile, bin = readFileSync(`${root}assets/world/ch${ch}.bin`), d = parseWorld(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer), c = createCollide(d), R = 0.3, STEP = 0.45, TALL = 1.75, V = 0.17;
interface Box { x: number; z: number; hx: number; hz: number; yaw?: number; y0: number; y1: number }
/** Сквозные пути, местные метры: туда и обратно. */
const WAYS: Record<string, [number, number][][]> = {
  shed: [[[-7, 0], [7, 0]]], canteen: [[[0, -11], [0, 11]]], booth: [[[-4.2, 0.5], [1.4, 0.3]]], lisova: [[[7, -9.2], [4.2, -9.2], [4.0, 11]], [[7, 3.2], [4.2, 3.2]]],
  yard: [[[-0.5, -8], [-0.5, 0]], [[-10, 0], [16, 0]], [[13, 0], [13, -6]]], hut: [[[-1.1, 5.2], [-1.1, 0.8], [0, 0.2]]],
};
const out = { x: 0, z: 0 }; let bad = 0, pushes = 0;
for (const p of d.places) {
  if (args.length && !args.includes(p.id)) continue; const file = `${root}assets/world/places/${p.id}.json`; if (!existsSync(file)) continue;
  const f = JSON.parse(readFileSync(file, 'utf8')) as { walls?: Box[] }, C = Math.cos(p.yaw), S = Math.sin(p.yaw), W = (x: number, z: number): [number, number] => [p.x + x * C + z * S, p.z + z * C - x * S], back = (x: number, z: number): [number, number] => [(x - p.x) * C - (z - p.z) * S, (x - p.x) * S + (z - p.z) * C];
  const go = (x: number, z: number, y: number, dx: number, dz: number) => { c.slide(x, z, dx, dz, R, out, y); return [out.x, out.z, c.floor(out.x, out.z, y)] as const; }, holes: string[] = []; let n = 0;
  // 1. На каждую стену идём с двух сторон, прямо и наискось.
  for (const w of f.walls ?? []) for (const side of [-1, 1]) for (const thinX of [true, false]) {
    const L = thinX ? w.hz : w.hx, T = thinX ? w.hx : w.hz; if (T > L * 1.01 && L < 0.3) continue;
    for (let a = -L; a <= L + 1e-6; a += Math.max(0.05, Math.min(0.35, L))) for (const tilt of [-0.6, 0, 0.6]) {
      const lx = thinX ? w.x + side * (T + R + 0.25) : w.x + a, lz = thinX ? w.z + a : w.z + side * (T + R + 0.25); let [x, z] = W(lx, lz), y = c.floor(x, z, heightAt(d, x, z) + 0.6);
      if (p.y + w.y1 <= y + STEP || p.y + w.y0 >= y + TALL) continue; c.slide(x, z, 0, 0, R, out, y); if (Math.hypot(out.x - x, out.z - z) > 0.03) continue;   // здесь и так не встать
      const ux = thinX ? -side : tilt, uz = thinX ? tilt : -side, l = Math.hypot(ux, uz), dx = (ux * C + uz * S) / l * V, dz = (uz * C - ux * S) / l * V; n++;
      for (let k = 0; k < 14; k++) { [x, z, y] = go(x, z, y, dx, dz); const [u, v] = back(x, z); if (Math.abs(u - w.x) < w.hx + 0.1 && Math.abs(v - w.z) < w.hz + 0.1 && p.y + w.y1 > y + STEP && p.y + w.y0 < y + TALL) { holes.push(`внутри стены (${w.x}, ${w.z}) в точке ${u.toFixed(2)}, ${v.toFixed(2)}`); break; }
        const s = thinX ? (u - w.x) * side : (v - w.z) * side, m = thinX ? v - w.z : u - w.x; if (s < 0 && Math.abs(m) < L - 0.05 && p.y + w.y1 > y + STEP) { holes.push(`сквозь стену (${w.x}, ${w.z}) в точке ${u.toFixed(2)}, ${v.toFixed(2)}`); break; } }
    }
  }
  // 2. Проёмы: дойти от начала до конца и обратно.
  let ways = 0; for (const q of WAYS[p.id] ?? []) for (const way of [q, [...q].reverse()]) {
    let [x, z] = W(...way[0]!), y = c.floor(x, z, heightAt(d, x, z) + 0.6), ok = true;
    for (const t of way.slice(1)) { const [tx, tz] = W(...t); let k = 0; for (; k < 400; k++) { const ex = tx - x, ez = tz - z, l = Math.hypot(ex, ez); if (l < 0.25) break; [x, z, y] = go(x, z, y, ex / l * Math.min(V, l), ez / l * Math.min(V, l)); } if (k === 400) { ok = false; holes.push(`не дойти до ${t.join(', ')}: застрял в ${back(x, z).map((v) => v.toFixed(2)).join(', ')}`); break; } }
    if (ok) ways++;
  }
  pushes += n; bad += holes.length; console.log(`${p.id}: стен ${f.walls?.length ?? 0}, попыток пройти сквозь ${n}, проёмов туда и обратно ${ways}${holes.length ? `, БЕДЫ ${holes.length}:\n  ${[...new Set(holes)].slice(0, 8).join('\n  ')}` : ', всё держит'}`);
}
console.log(`глава ${ch}: ${pushes} попыток, бед ${bad}`); if (bad) process.exit(1);
