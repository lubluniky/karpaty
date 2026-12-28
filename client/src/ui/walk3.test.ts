/** Галерея главы 3 по настоящим стенам: из любой точки, куда можно дойти, идём прямо на метку — и доходим до караулки и обратно до станции. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { createCollide } from '../world/collide.ts';
import { parseWorld, type WorldFile } from '../world/data.ts';

const data = new URL('../../../data/', import.meta.url).href; // как в goal.test.ts
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.endsWith('/ui/goal.ts') ? (({ source, ...r }) => ({ ...r, source: String(source).replace('import.meta.glob(', '(() => ({}))(') }))(next(u, c)) : u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { hut3, inHut } = await import('./goal.ts');
const file = (e: string) => new URL(`../../../assets/world/ch3.${e}`, import.meta.url), b = readFileSync(file('bin'));
const w = createCollide(parseWorld(JSON.parse(readFileSync(file('json'), 'utf8')) as WorldFile, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer));

const S = 0.25, R = 0.3 /* как у героя */, FLOOR = 8.05, HALL = -95.2, at = { x: 0, z: 0 };
/** Куда можно дойти от входа, шаг сетки S. */
const spots = new Map<string, [number, number]>(), queue: [number, number][] = [[Math.round(-93 / S), Math.round(949 / S)]];
while (queue.length) {
  const [i, j] = queue.pop()!, k = `${i},${j}`; if (spots.has(k)) continue; spots.set(k, [i * S, j * S]);
  for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) { const x = (i + a) * S, z = (j + c) * S; if (x < -119 || x > -91 || z < 941 || z > 1004) continue; w.slide(i * S, j * S, a * S, c * S, R, at, FLOOR); if (Math.hypot(at.x - x, at.z - z) < 0.02) queue.push([i + a, j + c]); }
}
/** Идём прямо на метку, взгляд правим раз в every шагов. null — дошли, иначе где встали и куда звала метка. */
function stuck(x: number, z: number, home: boolean, step: number, every: number): string | null {
  const o = { x, z }; let bx = x, bz = z, ux = 0, uz = 0;
  for (let i = 0; i < 300 / step; i++) {
    if (home ? o.x > HALL : inHut(o.x, o.z)) return null; const g = hut3(o.x, o.z, home), t = g ?? (home ? { x: -86, z: 960 } : { x: -114, z: 973.4 }); // без метки хода видно саму вещь: ступени вагона или лампу
    if (i % every === 0) { const l = Math.hypot(t.x - o.x, t.z - o.z) || 1; ux = (t.x - o.x) / l; uz = (t.z - o.z) / l; } w.slide(o.x, o.z, ux * step, uz * step, R, o, FLOOR);
    if (i % Math.round(8 / step) === 0 && i) { if (Math.hypot(o.x - bx, o.z - bz) < 0.3) return `${o.x.toFixed(1)};${o.z.toFixed(1)} → ${t.x};${t.z}`; bx = o.x; bz = o.z; }
  }
  return `ходит кругами у ${o.x.toFixed(1)};${o.z.toFixed(1)}`;
}
function all(from: [number, number][], home: boolean): void {
  for (const [step, every] of [[0.05, 1], [0.08, 25]] as const) { const bad = new Map<string, number>(); for (const [x, z] of from) { const r = stuck(x, z, home, step, every); if (r) bad.set(r, (bad.get(r) ?? 0) + 1); } assert.deepEqual([...bad].sort((p, q) => q[1] - p[1]).slice(0, 5), [], `встали, взгляд правят раз в ${step * every} м, точек ${from.length}`); }
}
const start = [...spots.values()].filter(([x, z]) => x % 0.5 === 0 && z % 0.5 === 0), inside = start.filter(([x, z]) => x < HALL && (x < -100 || z < 951 || z > 995)), mouth = start.filter(([x, z]) => x >= HALL && (z < 953 || z > 993));
test('галерея: точек хватает, и есть место, где застряла пара', () => { assert.ok(inside.length > 400 && mouth.length > 150, `${inside.length}, ${mouth.length}`); assert.ok(inside.some(([x, z]) => Math.hypot(x + 105.66, z - 949.32) < 0.4)); });
test('галерея: из любой точки метка доводит до станции', () => { assert.equal(stuck(-105.66, 949.32, true, 0.05, 1), null, 'здесь пара и погибла'); all(inside, true); });
test('галерея: из любой точки и от обоих входов метка доводит до караулки', () => { all(inside, false); all(mouth, false); });
