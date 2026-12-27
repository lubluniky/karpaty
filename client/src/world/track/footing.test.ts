import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { heightAt, parseWorld, railAt, railLength, type RailPose, type WorldData, type WorldFile } from '../data.ts';
import { footing } from './footing.ts';

const file = (n: number, e: string) => new URL(`../../../../assets/world/ch${n}.${e}`, import.meta.url);
const real = (n: number): WorldData => { const b = readFileSync(file(n, 'bin')); return parseWorld(JSON.parse(readFileSync(file(n, 'json'), 'utf8')) as WorldFile, b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
for (const n of [1, 2, 3, 4, 5].filter((n) => existsSync(file(n, 'json')))) test(`глава ${n}: на пути стоят на шпалах, у платформы поправки нет`, (t) => {
  const d = real(n), p: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }; let was = 0, far = 0, n0 = 0, step = 0;
  for (let s = 5; s < railLength(d.rail) - 5; s += 7) for (const k of [1, -1]) {
    let last = NaN; for (let o = 0; o <= 1.6; o += 0.05) {
      railAt(d.rail, s, p); const x = p.x + Math.cos(p.yaw) * o * k, z = p.z - Math.sin(p.yaw) * o * k, land = heightAt(d, x, z), y = footing(d.rail, x, z, land); assert.ok(y >= land - 1e-9);
      if (o > 1.28) assert.equal(y, land); if (land < p.y - 0.84) { last = NaN; continue; } // мост: земля далеко внизу
      if (o < 0.95) { n0++; was = Math.max(was, p.y - 0.135 - land); far = Math.max(far, Math.abs(y - (p.y - 0.135))); } if (last === last) step = Math.max(step, Math.abs(y - last)); last = y;
    }
  }
  t.diagnostic(`земля была ниже шпал до ${was.toFixed(2)} м, теперь расхождение до ${far.toFixed(3)} м (${n0} точек), ступенька на 5 см не больше ${step.toFixed(3)} м`); assert.ok(far < 0.04, `${far}`); assert.ok(step < 0.12, `${step}`);
});
