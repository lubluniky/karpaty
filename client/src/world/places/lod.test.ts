import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { BoxGeometry, Matrix4, Mesh } from 'three';
import { read, split, type Lods } from './lod.ts';

const dir = new URL('../../../../assets/world/places/', import.meta.url), files = readdirSync(dir).filter((f) => f.endsWith('-lod.bin'));
const load = (f: string): Promise<Lods> => { const b = readFileSync(new URL(f, dir)); return read(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer); };
/** Сколько вершин и чисел в списках у сеток модели, прямо из заголовка glb. */
const sizes = (f: string): string[] => { const b = readFileSync(new URL(f, dir)), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString()) as { accessors: { count: number }[]; meshes: { primitives: { indices: number; attributes: { POSITION: number } }[] }[] }; return j.meshes.flatMap((m) => m.primitives.map((p) => `${j.accessors[p.attributes.POSITION]!.count}:${j.accessors[p.indices]!.count}`)); };

test('ступени посчитаны по нынешним моделям, и каждая следующая не тяжелее', async () => {
  assert.ok(files.length > 0);
  for (const f of files) {
    const glb = f.replace('-lod.bin', '.glb'); assert.ok(existsSync(new URL(glb, dir)), glb); const l = await load(f), have = sizes(glb);
    for (const m of l.head.meshes) {
      assert.ok(have.includes(m.of.join(':')), `${f}: модель поменялась, пересчитай tools/places/lods.mjs`);
      for (const p of m.parts) {
        const n = [p.full?.[0] ?? m.of[1], ...p.steps.map((r) => r[0])]; for (let i = 1; i < n.length; i++) assert.ok(n[i]! <= n[i - 1]!, `${f}: ${n.join(' ')}`); assert.ok(p.shade[1]![0] <= p.shade[0]![0]);
        for (const r of [...p.steps, ...p.shade, ...(p.full ? [p.full] : [])]) { const q = l.list(r, m.of[0] > 65535); assert.equal(q.length, r[0]); for (const v of q) if (v >= m.of[0]) assert.fail(`${f}: вершины ${v} нет`); }
      }
    }
  }
});
test('чужая модель: ступеней нет, место упростится само', async () => { const m = new Mesh(new BoxGeometry(1, 1, 1)); m.updateMatrixWorld(); assert.equal(split(await load(files[0]!), m, new Matrix4()), null); });
