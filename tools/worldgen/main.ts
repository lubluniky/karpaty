/**
 * Мир главы. Повторяемо: одно зерно — одни байты.
 *   node tools/worldgen/main.ts --chapter 1 [--map DIR]    → assets/world/ch1.json, ch1.bin; карта PNG кусками по 500 м
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCollide } from '../../client/src/world/collide.ts';
import { cellAt, heightAt, parseWorld, railAt, railLength, TILE, tileAt, type RailPose, type WorldData } from '../../client/src/world/data.ts';
import type { Shape } from '../../client/src/world/biome/shape.ts';
import { Builder, type Design, type Place } from './build.ts';
import { ch1 } from './ch1.ts';
import { ch2 } from './ch2.ts';
import { ch3 } from './ch3.ts';
import { ch4 } from './ch4.ts';
import { ch5 } from './ch5.ts';
import { probe } from './probe.ts';
import { clamp, png } from './lib.ts';

const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? undefined : process.argv[i + 1]; };
const root = new URL('../../', import.meta.url).pathname, chapter = Number(arg('chapter') ?? 1), D = ({ 1: ch1, 2: ch2, 3: ch3, 4: ch4, 5: ch5, 90: probe } as Record<number, Design>)[chapter];
if (!D) throw new Error(`главы ${chapter} пока нет`);
const look = join(root, `data/biomes/ch${chapter}.json`); if (existsSync(look)) { const q = JSON.parse(readFileSync(look, 'utf8')) as Shape; if (q.closed || q.spans) D.biome = q; }
const dir = join(root, 'assets/world/places'), places: Record<string, Place> = {};
if (existsSync(dir)) for (const f of readdirSync(dir).sort()) if (f.endsWith('.json')) places[f.slice(0, -5)] = JSON.parse(readFileSync(join(dir, f), 'utf8')) as Place;

const b = new Builder(D, places), { json, bin } = b.build(), file = join(root, `assets/world/ch${chapter}`), text = JSON.stringify(json) + '\n';
const d = parseWorld(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer);
const bad = check(d, b);
writeFileSync(file + '.json', text); writeFileSync(file + '.bin', bin);
const kinds: Record<string, number> = {}; for (let i = 0; i < d.count; i++) { const t = d.types[d.type[i]!]!; kinds[t] = (kinds[t] ?? 0) + 1; }
console.log(`глава ${chapter}: путь ${railLength(d.rail)} м, плиток ${d.tiles}, предметов ${d.count}, ${((bin.length + text.length) / 1e6).toFixed(2)} МБ, sha256 ${createHash('sha256').update(text).update(bin).digest('hex').slice(0, 16)}`); console.log(kinds);
if (arg('map')) map(d, b, arg('map')!);
if (bad.length) { console.error(`БЕДЫ (${bad.length}):\n  ` + bad.join('\n  ')); process.exit(1); }

/** От остановки до каждой точки есть дорога шириной с героя; рельсы над землёй; точки не в воде и не в стволе. */
function check(d: WorldData, b: Builder): string[] {
  const bad: string[] = [], N = 2, W = TILE * N, block = new Uint8Array(d.tiles * W * W), id = (x: number, z: number) => { const t = tileAt(d, x, z); return t < 0 ? -1 : (t * W + Math.floor((z - d.tileZ[t]!) * N)) * W + Math.floor((x - d.tileX[t]!) * N); };
  for (let i = 0; i < d.count; i++) { const r = d.radius[d.type[i]!]! * d.scale[i]!; if (!r) continue; const R = r + 0.3; for (let z = d.z[i]! - R; z <= d.z[i]! + R; z += 0.25) for (let x = d.x[i]! - R; x <= d.x[i]! + R; x += 0.25) if (Math.hypot(x - d.x[i]!, z - d.z[i]!) < R) { const k = id(x, z); if (k >= 0) block[k] = 1; } }
  for (const w of (d as { walls?: Builder['walls'] }).walls ?? b.walls) for (let u = -w.hx - 0.3; u <= w.hx + 0.3; u += 0.25) for (let v = -w.hz - 0.3; v <= w.hz + 0.3; v += 0.25) { const c = Math.cos(w.yaw), s = Math.sin(w.yaw), x = w.x + u * c + v * s, z = w.z + v * c - u * s; if (w.y0 > heightAt(d, x, z) + 1.8 || w.y1 < heightAt(d, x, z) + 0.45) continue; const k = id(x, z); if (k >= 0) block[k] = 1; }
  const seen = new Uint8Array(block.length), q: number[] = [], s0 = d.points.start!; q.push(s0.x, s0.z); seen[id(s0.x, s0.z)] = 1; let cells = 0;
  for (let h = 0; h < q.length; h += 2) { cells++; const x = q[h]!, z = q[h + 1]!; for (const [a, c] of [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]] as const) { const X = x + a, Z = z + c, k = id(X, Z); if (k < 0 || seen[k] || block[k] || !(cellAt(d, d.nav, X, Z) & 1)) continue; seen[k] = 1; q.push(X, Z); } }
  const p: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }; let steep = 0, turn = 0, last = 0;
  for (let s = 0; s <= railLength(d.rail); s += 1) {
    railAt(d.rail, s, p); steep = Math.max(steep, Math.abs(p.grade)); if (s) turn = Math.max(turn, Math.abs(p.yaw - last)); last = p.yaw;
    if (tileAt(d, p.x, p.z) < 0) bad.push(`путь вне плиток, s=${s}`); else if (heightAt(d, p.x, p.z) > p.y - 0.25) bad.push(`земля выше щебня, s=${s}`);
    for (const e of [-1.9, 1.9]) for (let i = 0; i < 1; i++) { const x = p.x + Math.cos(p.yaw) * e, z = p.z - Math.sin(p.yaw) * e; if (heightAt(d, x, z) > p.y + 0.9) bad.push(`склон задевает поезд, s=${s}`); }
  }
  let closest = 9, who = ''; for (let i = 0; i < d.count; i++) { const o = b.sd(d.x[i]!, d.z[i]!), t = d.types[d.type[i]!]!, l = Math.abs(o.d) - d.radius[d.type[i]!]! * d.scale[i]!; if (t !== 'fallen' && o.s > 0 && o.s < b.len && l < closest) { closest = l; who = `${t} у s=${o.s.toFixed(0)}`; } }
  if (closest < 2) bad.push(`в габарите поезда: ${who}, ${closest.toFixed(2)} м`);
  const climbed = climb(d, (x, z) => { const k = id(x, z); return k >= 0 && !!seen[k]; });
  let ok = 0; for (const [k, q2] of Object.entries(d.points)) { if (q2.s !== undefined && !/^(start|stop)/.test(k)) continue; let hit = false; for (let a = 0; a < 16 && !hit; a++) for (const r of [0, 0.5, 0.9]) { const n = id(q2.x + Math.sin(a) * r, q2.z + Math.cos(a) * r); if (n >= 0 && seen[n]) hit = true; } if (hit || climbed.has(k)) ok++; else bad.push(`не дойти до ${k}`); if (cellAt(d, d.depth, q2.x, q2.z) > 8) bad.push(`${k} в воде`); }
  // Что просит data/chapters: расстояния до путей.
  const f = join(root, `data/chapters/ch${d.chapter}.json`); if (existsSync(f)) { const c = JSON.parse(readFileSync(f, 'utf8')) as { points: Record<string, { near: string; dist: [number, number] }>; track: { stops: { id: string; s: number }[] } };
    for (const s of c.track.stops) if (d.points[s.id]?.s !== s.s) bad.push(`остановка ${s.id} не на ${s.s}`);
    for (const [k, q2] of Object.entries(c.points)) { const m = Object.keys(d.points).filter((n) => (k.endsWith('*') ? n.startsWith(k.slice(0, -1)) : n === k)); if (!m.length) bad.push(`нет точки ${k}`); } }
  console.log(`проверка: дошли до ${ok} точек, ходить можно по ${(cells / 4).toFixed(0)} м², уклон до ${(steep * 100).toFixed(1)} %, радиус от ${(1 / turn).toFixed(0)} м, ближе всего к поезду ${who}, ${closest.toFixed(2)} м от оси`);
  return bad;
}

/** У построек ходим по-настоящему, теми же slide и floor, что у героя: ступени, пол, стены. Возвращает точки, до которых можно дотянуться. */
function climb(d: WorldData, ground: (x: number, z: number) => boolean): Set<string> {
  const c = createCollide(d), got = new Set<string>(), G = 0.2, out = { x: 0, z: 0 };
  for (const p of d.places) {
    const near = Object.entries(d.points).filter(([, q]) => Math.hypot(q.x - p.x, q.z - p.z) < 14), seen = new Set<string>(), q: number[] = [];
    // Подходим с земли: с любой стороны, куда привела обычная проверка.
    for (let a = 0; a < 6.28 && !q.length; a += 0.2) { const x = p.x + Math.sin(a) * 13, z = p.z + Math.cos(a) * 13; if (ground(x, z)) q.push(x, z, heightAt(d, x, z)); }
    for (let h = 0; h < q.length; h += 3) {
      const x = q[h]!, z = q[h + 1]!, y = q[h + 2]!;
      for (const [k, t] of near) if (Math.hypot(t.x - x, t.z - z) < 1.2 && (t.y === undefined || t.y - y > -0.4 && t.y - y < 2.3 || /speaker|clock|sign/.test(k) && t.y - y < 4)) got.add(k);
      for (const [a, b] of [[G, 0], [-G, 0], [0, G], [0, -G]] as const) {
        c.slide(x, z, a, b, 0.3, out, y); if (Math.hypot(out.x - x - a, out.z - z - b) > 0.02 || Math.hypot(out.x - p.x, out.z - p.z) > 14) continue;
        const Y = c.floor(out.x, out.z, y), key = `${Math.round(out.x / G)},${Math.round(out.z / G)},${Math.round(Y * 2)}`; if (seen.has(key)) continue; seen.add(key); q.push(out.x, out.z, Y);
      }
    }
  }
  return got;
}

/** Карта сверху, путь распрямлён: полосы по 500 м, 2.4 пикселя на метр. */
function map(d: WorldData, b: Builder, out: string) {
  mkdirSync(out, { recursive: true }); const K = 2.4, SPAN = 500, HALF = 80, w = SPAN * K, h = HALF * 2 * K, n = Math.ceil(b.len / SPAN), img = new Uint8Array(w * (h + 6) * n * 3), C = [[70, 86, 48], [92, 70, 48], [74, 62, 50], [150, 150, 148]];
  const dot = (s: number, e: number, r: number, c: number[]) => { const R = Math.max(1, r * K), row = Math.floor(s / SPAN), cx = (s - row * SPAN) * K, cy = row * (h + 6) + (HALF - e) * K; for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) if (x * x + y * y <= R * R) { const X = Math.round(cx + x), Y = Math.round(cy + y); if (X >= 0 && X < w && Y >= 0 && Y < (h + 6) * n) img.set(c, (Y * w + X) * 3); } };
  for (let r = 0; r < n; r++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = r * SPAN + x / K, e = HALF - y / K, p = b.at(s, e), t = tileAt(d, p.x, p.z); if (t < 0) continue;
    const g = (heightAt(d, p.x + 1, p.z) - heightAt(d, p.x - 1, p.z)) / 2, q = (heightAt(d, p.x, p.z + 1) - heightAt(d, p.x, p.z - 1)) / 2, sh = clamp((0.75 + g * 0.5 + q * 0.5) / Math.hypot(1, g, q) + 0.1, 0.25, 1.4), i = ((t * 65 + Math.round(p.z - d.tileZ[t]!)) * 65 + Math.round(p.x - d.tileX[t]!)) * 4, nav = cellAt(d, d.nav, p.x, p.z), dp = cellAt(d, d.depth, p.x, p.z), o = ((r * (h + 6) + y) * w + x) * 3;
    for (let c = 0; c < 3; c++) { let v = 0; for (let l = 0; l < 4; l++) v += C[l]![c]! * d.splat[i + l]! / 255; v *= sh; if (!(nav & 1)) v *= 0.55; if (dp) v = [40, 90, 130][c]! * (1 - dp / 400); img[o + c] = clamp(v, 0, 255); }
  }
  const col: Record<string, number[]> = { spruce: [24, 48, 30], sapling: [60, 110, 60], deadwood: [170, 160, 140], stump: [150, 110, 70], fern: [90, 140, 60], rock: [190, 195, 200], suitcase: [255, 150, 60], logpile: [230, 190, 90], fallen: [255, 60, 40], crate: [230, 210, 120], log: [170, 120, 70], pole: [255, 255, 255], coalheap: [10, 10, 10] };
  for (let i = 0; i < d.count; i++) { const o = b.sd(d.x[i]!, d.z[i]!), t = d.types[d.type[i]!]!; if (o.s <= 0 || o.s >= b.len) continue; dot(o.s, o.d, t === 'spruce' ? 0.55 * d.scale[i]! : t === 'fern' ? 0.3 : 0.6, col[t] ?? [255, 0, 255]); }
  for (let s = 0; s < b.len; s += 0.4) { dot(s, 0.4, 0.1, [225, 225, 230]); dot(s, -0.4, 0.1, [225, 225, 230]); }
  for (const w2 of b.walls) { const o = b.sd(w2.x, w2.z); dot(o.s, o.d, Math.max(w2.hx, w2.hz), [200, 60, 200]); }
  for (const [k, p] of Object.entries(d.points)) { const o = b.sd(p.x, p.z); dot(o.s, o.d, 1.3, k.startsWith('spawn') ? [220, 40, 60] : p.s !== undefined ? [80, 220, 255] : [255, 235, 80]); }
  writeFileSync(join(out, `ch${d.chapter}-map.png`), png(w, (h + 6) * n, img)); console.log(join(out, `ch${d.chapter}-map.png`));
}
