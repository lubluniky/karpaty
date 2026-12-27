/** Камера не бывает внутри чужого: любая пара точек в кабине и салоне, стены на месте, рисунок не прыгает. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const data = new URL('../../../data/', import.meta.url).href; // @data знает только сборщик, см. walls.test.ts
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { Apart, GAP, HARD } = await import('./apart.ts'), { BODY, SOLID, car, slideInside } = await import('./train.ts');
const open = (x: number, z: number, dx: number, dz: number, o: { x: number; z: number }) => { o.x = x + dx; o.z = z + dz; };
const inside = (f: number) => (x: number, z: number, dx: number, dz: number, o: { x: number; z: number }) => slideInside(f, x, z, dx, dz, false, o);
const side = (ax: number, az: number, bx: number, bz: number, x: number, z: number) => (bx - ax) * (z - az) - (bz - az) * (x - ax);

function stands(f: number, step: number): [number, number][] {
  const out: [number, number][] = [], s = SOLID[f - 1]!;
  for (const r of car(f)!.rooms) for (let x = r.x[0] + 0.13; x < r.x[1] - 0.12; x += step) for (let z = r.z[0] + 0.13; z < r.z[1] - 0.12; z += step) {
    let near = 9; for (let i = 0; i < s.length; i += 4) { const bx = s[i + 2]! - s[i]!, bz = s[i + 3]! - s[i + 1]!, t = Math.min(1, Math.max(0, ((x - s[i]!) * bx + (z - s[i + 1]!) * bz) / (bx * bx + bz * bz || 1))); near = Math.min(near, Math.hypot(x - s[i]! - bx * t, z - s[i + 1]! - bz * t)); }
    if (near >= BODY) out.push([x, z]);
  }
  // Только туда, куда можно дойти: ниши у тендера замурованы.
  const mid = car(f)!.rooms.find((r) => r.z[1] - r.z[0] > 1.5)!, start = out.reduce((a, b) => Math.hypot(b[0], b[1] - (mid.z[0] + mid.z[1]) / 2 - (f === 1 ? 0.4 : 0)) < Math.hypot(a[0], a[1] - (mid.z[0] + mid.z[1]) / 2 - (f === 1 ? 0.4 : 0)) ? b : a), seen = new Set([start]), queue = [start], o = { x: 0, z: 0 };
  while (queue.length) { const [x, z] = queue.pop()!; for (const q of out) if (!seen.has(q) && Math.hypot(q[0] - x, q[1] - z) < step * 1.5) { slideInside(f, x, z, q[0] - x, q[1] - z, false, o); if (Math.hypot(o.x - q[0], o.z - q[1]) < 0.03) { seen.add(q); queue.push(q); } } }
  return [...seen];
}

test('в открытом месте встаёт ровно в 0,8 м по своей стороне, дальше не трогаем', () => {
  for (let a = 0; a < 6.28; a += 0.3) for (const d of [0, 0.02, 0.2, 0.5, 0.79, 0.81, 2]) {
    const q = new Apart(), x = Math.sin(a) * d, z = Math.cos(a) * d; q.update(0.016, 0, 0, x, z, a + Math.PI, 0, open);
    if (d > GAP) { assert.equal(q.x, 0); assert.equal(q.z, 0); continue; }
    assert.ok(Math.abs(Math.hypot(x + q.x, z + q.z) - GAP) < 0.01, `${d} м`); assert.ok((x + q.x) * Math.sin(a) + (z + q.z) * Math.cos(a) > GAP - 0.02, 'своя сторона');
  }
});

for (const [f, name] of [[1, 'кабина'], [2, 'салон']] as const) test(`${name}: из любой пары точек не ближе ${HARD - 0.02} м и не сквозь стену`, () => {
  const all = stands(f, f === 1 ? 0.14 : 0.2), s = SOLID[f - 1]!, o = { x: 0, z: 0 }; const bad: string[] = []; let worst = 9, pairs = 0, tight = 0;
  for (const [ex, ez] of all) for (const [x, z] of all) {
    if (Math.hypot(x - ex, z - ez) >= GAP) continue; pairs++;
    const q = new Apart(); q.update(0.016, ex, ez, x, z, Math.atan2(ex - x, ez - z), 0, inside(f)); const X = x + q.x, Z = z + q.z, d = Math.hypot(X - ex, Z - ez);
    if (d < HARD - 0.02 && bad.length < 12) bad.push(`глаза ${ex.toFixed(2)},${ez.toFixed(2)} он ${x.toFixed(2)},${z.toFixed(2)} → ${X.toFixed(2)},${Z.toFixed(2)} = ${d.toFixed(2)}`); if (d < worst) worst = d; if (d < GAP - 0.06) tight++;
    for (let i = 0; i < s.length; i += 4) { const a = s[i]!, b = s[i + 1]!, c = s[i + 2]!, e = s[i + 3]!; void o; assert.ok(!(side(a, b, c, e, X, Z) * side(a, b, c, e, x, z) < 0 && side(x, z, X, Z, a, b) * side(x, z, X, Z, c, e) < 0) || wander(f, x, z, X, Z), `${name}: сквозь стену из ${x.toFixed(2)},${z.toFixed(2)} в ${X.toFixed(2)},${Z.toFixed(2)}`); }
  }
  console.log(`${name}: пар ${pairs}, ближе всего ${worst.toFixed(2)} м, теснее ${(GAP - 0.06).toFixed(2)} м — ${(tight / pairs * 100).toFixed(1)} %`);
  assert.ok(pairs > 100 && worst >= HARD - 0.02, `ближе всего ${worst.toFixed(2)} м\n${bad.join('\n')}`);
});
/** Обошёл угол, а не прошёл насквозь: до конечной точки можно дойти скольжением. */
function wander(f: number, x: number, z: number, X: number, Z: number): boolean { const o = { x, z }; for (let i = 0; i < 40; i++) slideInside(f, o.x, o.z, (X - o.x) * 0.5, (Z - o.z) * 0.5, false, o); return Math.hypot(o.x - X, o.z - Z) < 0.1; }

test('игрок бежит сквозь него: ни кадра ближе предела и без рывков', () => {
  for (const off of [0, 0.05, 0.3]) for (const dt of [1 / 60, 1 / 30]) {
    const q = new Apart(); let was = 0, wz = 1, jump = 0, near = 9, first = true;
    for (let t = 0; t < 2; t += dt) { const ez = -2 + t * 3, lean = t > 0.4 && t < 0.9 ? 0.4 : 0; q.update(dt, 0, ez, off, 0, Math.PI, lean, open); const X = off + q.x, Z = q.z; near = Math.min(near, Math.hypot(X, Z - ez)); if (!first) jump = Math.max(jump, Math.hypot(X - was, Z - wz) / dt); was = X; wz = Z; first = false; }
    assert.ok(near >= HARD - 0.01, `ближе всего ${near.toFixed(2)}`); assert.ok(jump < 14, `скорость рисунка ${jump.toFixed(1)} м/с`);
  }
});
