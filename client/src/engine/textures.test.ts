import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { astcFormat, pickTarget, workerMain } from './textures.ts';
import { formatSize, LIMIT_MB, trackMemory } from './vram.ts';

const dir = new URL('../../../assets/textures/', import.meta.url).pathname;
interface Layer { name: string; url: string; author: string }
interface MapInfo { size: number; layers: number; disk: number; gpu: number }
const sets = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as { set: string; scene: string; maps?: Record<string, MapInfo>; flat?: boolean; layers: Layer[]; credits?: Layer[] }).filter((s) => s.maps);
/** У моделей карты лежат рядом, набор-карта, а источники слоёв в credits. */
const file = (s: { set: string; flat?: boolean }, m: string) => join(dir, `${s.set}${s.flat ? '-' : '/'}${m}.ktx2`);

test('вид распаковки: iPad берёт ASTC, Linux не берёт поддельный ASTC, без сжатия есть запасной путь', () => {
  const has = (...x: string[]) => (e: string) => x.includes(e), A = 'WEBGL_compressed_texture_astc', B = 'EXT_texture_compression_bptc', E = 'WEBGL_compressed_texture_etc';
  assert.equal(pickTarget(has(A, E), false), 'astc'); assert.equal(pickTarget(has(A, B, E), true), 'bc7'); assert.equal(pickTarget(has(A, B), true, 'astc'), 'astc'); assert.equal(pickTarget(has(E), false, 'astc'), 'etc2'); assert.equal(pickTarget(has(), true), 'rgba');
});
test('номера и размеры форматов', () => {
  assert.equal(astcFormat(4, 4), 37808); assert.equal(astcFormat(6, 6), 37812); assert.throws(() => astcFormat(7, 7));
  assert.deepEqual(formatSize(37812), [16, 6, 6]); assert.deepEqual(formatSize(0x93d4), [16, 6, 6]); assert.deepEqual(formatSize(0x8e8d), [16, 4, 4]); assert.deepEqual(formatSize(0x8c43), [4, 1, 1]); assert.deepEqual(formatSize(0x881a), [8, 1, 1]);
});
test('файлы наборов на месте, вес совпадает с записанным, у каждого слоя есть источник', () => {
  for (const s of sets) { for (const [m, q] of Object.entries(s.maps!)) assert.equal(statSync(file(s, m)).size, q.disk, `${s.set}/${m}`); for (const l of s.credits ?? s.layers) assert.ok(l.url && l.author, `${s.set}: слой ${l.name} без источника`); }
});
test('потолки: старт до 30 МБ на диске, глава до 12, всё вместе в видеопамяти с запасом', () => {
  const disk: Record<string, number> = {}; let gpu = 0; for (const s of sets) for (const q of Object.values(s.maps!)) { disk[s.scene] = (disk[s.scene] ?? 0) + q.disk; gpu += q.gpu; }
  for (const [k, v] of Object.entries(disk)) assert.ok(v <= (k === 'старт' ? 30e6 : 12e6), `${k}: ${(v / 1e6).toFixed(1)} МБ`); assert.ok(gpu / 1048576 < LIMIT_MB * 0.6, `текстуры ${(gpu / 1048576).toFixed(0)} МБ`);
});

test('распаковщик: тот самый код воркера отдаёт блоки верного размера и живую картинку', async () => {
  // Тот же текст, что уходит в воркер, но в node: поддельный postMessage и глобальный BASIS.
  const g = globalThis as Record<string, unknown>, at = new URL('../../../assets/basis/', import.meta.url), keep = { exports: {} as unknown };
  new Function('module', 'exports', 'require', '__filename', '__dirname', readFileSync(new URL('basis_transcoder.js', at), 'utf8'))(keep, keep.exports, createRequire(import.meta.url), 'basis.js', '.'); g.BASIS = keep.exports;
  const wait = new Map<number, (m: { data?: { mips: { data: Uint8Array; width: number; height: number }[]; block: number[]; layers: number }; error?: string }) => void>(); g.postMessage = (m: { id: number }) => wait.get(m.id)?.(m as never);
  workerMain(); const ask = g.onmessage as (e: { data: object }) => void, bytes = (f: string | URL) => { const b = readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); }; ask({ data: { wasm: bytes(new URL('basis_transcoder.wasm', at)) } }); let id = 0;
  try {
    for (const s of sets) for (const [m, q] of Object.entries(s.maps!)) for (const target of ['astc', 'bc7', 'rgba']) {
      const r = await new Promise<Parameters<Parameters<typeof wait.set>[1]>[0]>((ok) => { wait.set(++id, ok); ask({ data: { id, file: bytes(file(s, m)), target } }); }); assert.ok(r.data, `${s.set}/${m} ${target}: ${r.error}`);
      const { mips, block } = r.data, n = Math.max(1, q.layers), [w, h, b] = target === 'astc' ? [block[0]!, block[1]!, 16] : target === 'bc7' ? [4, 4, 16] : [1, 1, 4]; assert.equal(mips[0]!.width, q.size); assert.equal(mips.at(-1)!.width, 1);
      for (const p of mips) assert.equal(p.data.length, Math.ceil(p.width / w) * Math.ceil(p.height / h) * b * n);
      if (target === 'rgba') for (let l = 0; l < n; l++) { // среднее по слою на крупном и на мелком мипе почти одно: слои не перепутаны и не пусты
        const mean = (p: typeof mips[0]) => { const k = p.width * p.height * 4; let t = 0; for (let i = l * k; i < (l + 1) * k; i += 4) t += p.data[i]! + p.data[i + 1]!; return t / k * 2; }, a = mean(mips[0]!), z = mean(mips[5]!); assert.ok(a > 8 && Math.abs(a - z) < 14, `${s.set}/${m} слой ${l}: ${a.toFixed(0)} и ${z.toFixed(0)}`);
      }
    }
  } finally { delete g.BASIS; delete g.postMessage; delete g.onmessage; }
});

test('счёт видеопамяти: мипы от видеокарты, кубы, буферы, удаление, потеря контекста', () => {
  let tex: object | null = null, rb: object | null = null, lost = () => {}; const none = () => {}, E = { TEXTURE_2D: 1, TEXTURE_2D_ARRAY: 2, TEXTURE_3D: 3, TEXTURE_CUBE_MAP: 4, TEXTURE_BINDING_2D: 11, TEXTURE_BINDING_CUBE_MAP: 14, TEXTURE_CUBE_MAP_POSITIVE_X: 20, TEXTURE_CUBE_MAP_NEGATIVE_Z: 25, RENDERBUFFER_BINDING: 30 };
  const gl: Record<string, any> = { ...E, drawingBufferWidth: 0, drawingBufferHeight: 0, canvas: { addEventListener: (_: string, f: () => void) => { lost = f; } }, getParameter: (p: number) => (p === 30 ? rb : tex) }; // eslint-disable-line
  for (const f of ['texStorage2D', 'texStorage3D', 'texImage2D', 'texImage3D', 'compressedTexImage2D', 'compressedTexImage3D', 'generateMipmap', 'deleteTexture', 'renderbufferStorage', 'renderbufferStorageMultisample', 'deleteRenderbuffer', 'framebufferTexture2D', 'framebufferTextureLayer', 'bufferData', 'deleteBuffer']) gl[f] = none;
  const m = trackMemory({ getContext: () => gl, properties: { get: () => ({}) } } as never), kb = () => Math.round(m.mb * 1024), RGBA8 = 0x8058, a = {}, b = {}, c = {};
  tex = a; gl.texImage2D(1, 0, RGBA8, 512, 512, 0, 0, 0, null); assert.equal(kb(), 1024); gl.generateMipmap(1); assert.equal(kb(), 1365); gl.generateMipmap(1); assert.equal(kb(), 1365);
  tex = b; for (let f = 20; f < 26; f++) gl.texImage2D(f, 0, RGBA8, 256, 256, 0, 0, 0, null); assert.equal(kb(), 1365 + 1536); gl.generateMipmap(4); assert.equal(kb(), 1365 + 2048);
  tex = c; gl.texStorage2D(1, 10, RGBA8, 512, 512); assert.equal(kb(), 2731 + 2048); gl.generateMipmap(1); assert.equal(kb(), 2731 + 2048); // место под мипы уже посчитано
  gl.deleteTexture(c); gl.deleteTexture(b); rb = {}; gl.renderbufferStorageMultisample(0, 4, RGBA8, 256, 256); assert.equal(kb(), 1365 + 1024); lost(); assert.equal(kb(), 0);
});
