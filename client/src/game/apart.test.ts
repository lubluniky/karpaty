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
const { Apart, GAP, MOST, STEP } = await import('./apart.ts'), { BODY, SOLID, car, slideInside } = await import('./train.ts');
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

/** Куда уходит рисунок относительно взгляда на место по правилам: 1 — туда же, меньше нуля — за спину. */
const same = (ex: number, ez: number, x: number, z: number, X: number, Z: number) => ((x - ex) * (X - ex) + (z - ez) * (Z - ez)) / (Math.hypot(x - ex, z - ez) * Math.hypot(X - ex, Z - ez) || 1);

test('в открытом месте отступает по своей стороне до 0,8 м, но не дальше 0,4 м от своего места', () => {
  for (let a = 0; a < 6.28; a += 0.3) for (const d of [0, 0.02, 0.2, 0.5, 0.79, 0.81, 2]) {
    const q = new Apart(), x = Math.sin(a) * d, z = Math.cos(a) * d; q.update(0.016, 0, 0, x, z, a + Math.PI, 0, open);
    if (d > GAP) { assert.equal(q.x, 0); assert.equal(q.z, 0); continue; }
    assert.ok(Math.abs((x + q.x) * Math.sin(a) + (z + q.z) * Math.cos(a) - Math.min(GAP, d + MOST)) < 0.01, `${d} м, своя сторона`);
  }
});

for (const [f, name] of [[1, 'кабина'], [2, 'салон']] as const) test(`${name}: из любой пары точек не дальше ${MOST} м, не за спину и не сквозь стену`, () => {
  const all = stands(f, f === 1 ? 0.14 : 0.2), s = SOLID[f - 1]!; let worst = 9, long = 0, turned = 1, closer = 0, pairs = 0;
  for (const [ex, ez] of all) for (const [x, z] of all) {
    const was = Math.hypot(x - ex, z - ez); if (was >= GAP) continue; pairs++;
    const q = new Apart(), lean = pairs % 3 * 0.35; for (let i = 0; i < 20; i++) q.update(1 / 30, ex, ez, x, z, Math.atan2(ex - x, ez - z), lean, inside(f)); const X = x + q.x, Z = z + q.z, d = Math.hypot(X - ex, Z - ez);
    worst = Math.min(worst, d); long = Math.max(long, Math.hypot(q.x, q.z)); if (was > 0.15) turned = Math.min(turned, same(ex, ez, x, z, X, Z)); closer = Math.max(closer, was - d);
    for (let i = 0; i < s.length; i += 4) { const a = s[i]!, b = s[i + 1]!, c = s[i + 2]!, e = s[i + 3]!; assert.ok(!(side(a, b, c, e, X, Z) * side(a, b, c, e, x, z) < 0 && side(x, z, X, Z, a, b) * side(x, z, X, Z, c, e) < 0) || wander(f, x, z, X, Z), `${name}: сквозь стену из ${x.toFixed(2)},${z.toFixed(2)} в ${X.toFixed(2)},${Z.toFixed(2)}`); }
  }
  console.log(`${name}: пар ${pairs}, подошвы ближе всего ${worst.toFixed(2)} м, сдвиг до ${long.toFixed(2)} м, уход вбок до ${(Math.acos(turned) * 57.3).toFixed(0)}°, приблизился на ${closer.toFixed(2)}`);
  assert.ok(pairs > 100 && long <= MOST + 0.12 && turned > 0.4 && closer < 0.05 && worst > 0.1, `подошвы ${worst}, сдвиг ${long}, сторона ${turned}, ближе ${closer}`);
});
/** Обошёл угол, а не прошёл насквозь: до конечной точки можно дойти скольжением. */
function wander(f: number, x: number, z: number, X: number, Z: number): boolean { const o = { x, z }; for (let i = 0; i < 40; i++) slideInside(f, o.x, o.z, (X - o.x) * 0.5, (Z - o.z) * 0.5, false, o); return Math.hypot(o.x - X, o.z - Z) < 0.1; }

test('дверь кабины: пассажир входит на 0,65 м от глаз и остаётся на виду (запись 677)', () => {
  for (const dt of [1 / 60, 1 / 30]) for (const lean of [0, 0.7]) {
    const q = new Apart(), ex = 0.1, ez = -2; let wx = 0, wz = 0, fast = 0, turned = 1, long = 0;
    for (let t = 0; t < 2; t += dt) {
      const x = Math.max(0.75, 1.3 - t * 1.2); q.update(dt, ex, ez, x, ez, -Math.PI / 2, t > 0.6 && t < 1.2 ? lean : 0, inside(1)); if (t > 0) fast = Math.max(fast, Math.hypot(q.x - wx, q.z - wz) / dt); wx = q.x; wz = q.z;
      turned = Math.min(turned, same(ex, ez, x, ez, x + q.x, ez + q.z)); long = Math.max(long, Math.hypot(q.x, q.z));
    }
    console.log(`дверь, выпад ${lean}: сдвиг до ${long.toFixed(2)} м, уход вбок до ${(Math.acos(Math.min(1, turned)) * 57.3).toFixed(0)}°, быстрее всего ${fast.toFixed(1)} м/с`);
    assert.ok(turned > 0.7 && long <= MOST + 0.02 && fast < STEP + 0.4);
  }
});

test('игрок бежит сквозь него: не влезает внутрь и не дёргает', () => {
  for (const off of [0, 0.05, 0.3]) for (const dt of [1 / 60, 1 / 30]) {
    const q = new Apart(); let was = 0, wz = 1, jump = 0, near = 9, first = true;
    for (let t = 0; t < 2; t += dt) { const ez = -2 + t * 3, lean = t > 0.4 && t < 0.9 ? 0.4 : 0; q.update(dt, 0, ez, off, 0, Math.PI, lean, open); const X = off + q.x, Z = q.z; near = Math.min(near, Math.hypot(X, Z - ez)); if (!first) jump = Math.max(jump, Math.hypot(X - was, Z - wz) / dt); was = X; wz = Z; first = false; }
    console.log(`насквозь, мимо на ${off}: подошвы ${near.toFixed(2)} м, рисунок до ${jump.toFixed(1)} м/с`);
    assert.ok(near >= 0.15, `ближе всего ${near.toFixed(2)}`); assert.ok(jump < 7, `скорость рисунка ${jump.toFixed(1)} м/с`);
  }
});
