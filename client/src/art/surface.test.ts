import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const root = new URL('../../../assets/', import.meta.url).pathname;
interface Glb { scenes: { nodes: number[] }[]; nodes: { name?: string; mesh?: number; children?: number[] }[]; meshes: { primitives: { attributes: Record<string, number> }[] }[]; accessors: { bufferView: number; byteOffset?: number; componentType: number; count: number }[]; bufferViews: { byteOffset?: number; byteLength: number; byteStride?: number; extensions?: Record<string, { byteOffset?: number; byteLength: number; byteStride: number; count: number; mode: string; filter?: string }> }[] }
/** Номера слоёв, которые стоят в вершинах: набор → номера. Набор у построек в имени сетки, у моделей один на файл. */
function used(file: string, one?: string): Map<string, Set<number>> {
  const b = readFileSync(file), n = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + n).toString()) as Glb, bin = b.subarray(28 + n), out = new Map<string, Set<number>>();
  const walk = (i: number, up: string | undefined): void => {
    const q = j.nodes[i]!, set = one ?? /^(train|world|deep)/.exec(q.name ?? '')?.[1] ?? up; for (const c of q.children ?? []) walk(c, set);
    if (q.mesh === undefined || !set) return;
    for (const p of j.meshes[q.mesh]!.primitives) {
      const a = j.accessors[p.attributes['COLOR_0'] ?? -1]; if (!a) continue; assert.equal(a.componentType, 5121, `${file}: цвет вершин не в байтах`); const v = j.bufferViews[a.bufferView]!, m = v.extensions?.['EXT_meshopt_compression']; let d: Uint8Array = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
      if (m) { d = new Uint8Array(m.count * m.byteStride); MeshoptDecoder.decodeGltfBuffer(d, m.count, m.byteStride, bin.subarray(m.byteOffset ?? 0, (m.byteOffset ?? 0) + m.byteLength), m.mode, m.filter); }
      const s = out.get(set) ?? new Set<number>(), w = m?.byteStride ?? v.byteStride ?? 4; out.set(set, s); for (let k = 0; k < a.count; k++) s.add(d[(a.byteOffset ?? 0) + k * w + 3]!);
    }
  };
  for (const i of j.scenes[0]!.nodes) walk(i, undefined); return out;
}
test('каждый слой, который стоит в вершинах построек, есть в файле набора', async () => {
  await MeshoptDecoder.ready; const dir = join(root, 'world/places'), seen = new Map<string, Set<number>>(), sets = new Map(['train', 'world', 'deep'].map((s) => [s, JSON.parse(readFileSync(join(root, `textures/surf-${s}.json`), 'utf8')) as { layers: string[]; slots?: number[] }]));
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.glb'))) for (const [s, all] of used(join(dir, f))) for (const k of all) {
    const q = sets.get(s)!, at = q.slots ? q.slots[k] ?? -1 : k; assert.ok(at >= 0 && at < q.layers.length, `${f}: слой ${k} набора ${s} выброшен. Допиши его в keep (tools/tex/sets.mjs) и собери набор заново`); (seen.get(s) ?? seen.set(s, new Set()).get(s)!).add(k);
  }
  // И обратно: в памяти не лежит то, чего никто не читает. Набор train делят ещё и вагоны, его здесь не считаем; дома, ради которого лежит набор, может ещё не быть.
  for (const [s, q] of sets) if (q.slots && seen.has(s)) for (const [k, at] of q.slots.entries()) if (at >= 0) assert.ok(seen.get(s)?.has(k), `набор ${s}: слой ${q.layers[at]} никто не читает`);
});
