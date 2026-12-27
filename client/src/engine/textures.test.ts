import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { astcFormat, pickTarget } from './textures.ts';
import { formatSize, LIMIT_MB } from './vram.ts';

const dir = new URL('../../../assets/textures/', import.meta.url).pathname;
interface MapInfo { size: number; layers: number; disk: number; gpu: number }
const sets = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as { set: string; scene: string; maps?: Record<string, MapInfo>; layers: { name: string; url: string; author: string }[] }).filter((s) => s.maps);

test('вид распаковки: iPad берёт ASTC, Linux не берёт поддельный ASTC, без сжатия есть запасной путь', () => {
  const has = (...x: string[]) => (e: string) => x.includes(e), A = 'WEBGL_compressed_texture_astc', B = 'EXT_texture_compression_bptc', E = 'WEBGL_compressed_texture_etc';
  assert.equal(pickTarget(has(A, E), false), 'astc'); assert.equal(pickTarget(has(A, B, E), true), 'bc7'); assert.equal(pickTarget(has(A, B), true, 'astc'), 'astc'); assert.equal(pickTarget(has(E), false, 'astc'), 'etc2'); assert.equal(pickTarget(has(), true), 'rgba');
});
test('номера и размеры форматов', () => {
  assert.equal(astcFormat(4, 4), 37808); assert.equal(astcFormat(6, 6), 37812); assert.throws(() => astcFormat(7, 7));
  assert.deepEqual(formatSize(37812), [16, 6, 6]); assert.deepEqual(formatSize(0x93d4), [16, 6, 6]); assert.deepEqual(formatSize(0x8e8d), [16, 4, 4]); assert.deepEqual(formatSize(0x8c43), [4, 1, 1]); assert.deepEqual(formatSize(0x881a), [8, 1, 1]);
});
test('файлы наборов на месте, вес совпадает с записанным, у каждого слоя есть источник', () => {
  for (const s of sets) { for (const [m, q] of Object.entries(s.maps!)) assert.equal(statSync(join(dir, s.set, `${m}.ktx2`)).size, q.disk, `${s.set}/${m}`); for (const l of s.layers) assert.ok(l.url && l.author, `${s.set}: слой ${l.name} без источника`); }
});
test('потолки: старт до 30 МБ на диске, глава до 12, всё вместе в видеопамяти с запасом', () => {
  const disk: Record<string, number> = {}; let gpu = 0; for (const s of sets) for (const q of Object.values(s.maps!)) { disk[s.scene] = (disk[s.scene] ?? 0) + q.disk; gpu += q.gpu; }
  for (const [k, v] of Object.entries(disk)) assert.ok(v <= (k === 'старт' ? 30e6 : 12e6), `${k}: ${(v / 1e6).toFixed(1)} МБ`); assert.ok(gpu / 1048576 < LIMIT_MB * 0.6, `текстуры ${(gpu / 1048576).toFixed(0)} МБ`);
});
