/**
 * Место главы: читает data/biomes/chN.json и крутит уже готовые ручки настроения, неба, воздуха, погоды и снега. Поля — docs/chapters-client.md.
 * Договор: createBiome(biome, d, { sky, weather, air }) → Place, добавляется в мир после погоды. На ходу меняются только униформы: ни ламп, ни шейдеров.
 */
import { Color, Group, type Mesh } from 'three';
import { MOODS, type MoodName } from '../../engine/mood/index.ts';
import { shared } from '../../engine/shared.ts';
import type { Engine, System } from '../../engine/types.ts';
import type { Air } from '../air/index.ts';
import { nearestS, railAt, type RailPose, type WorldData } from '../data.ts';
import { common, tint } from '../flora/material.ts';
import { sky as heavens } from '../sky/common.ts';
import type { Sky } from '../sky/index.ts';
import type { WeatherSystem } from '../weather/index.ts';
import { buildStone } from './mesh.ts';
import type { Biome, Sound, View } from './shape.ts';

export type { Biome, View, Zone, Closed, Span } from './shape.ts';
export interface Place extends System {
  /** 0 под открытым небом, 1 глубоко под горой: стекло не мочит, звук глухой, свисток с эхом. */
  readonly shelter: number;
  /** Громкость мест для звука, 0–1; tunnel — это shelter. */
  readonly sound: Required<Sound>;
  readonly meshes: readonly Mesh[];
}
export const readBiome = async (chapter: number): Promise<Biome | null> => { const r = await fetch(`/data/biomes/ch${chapter}.json`).catch(() => null); return r?.ok ? (r.json() as Promise<Biome>) : null; };

// beams не трогаем: лучи рисует воздух, а плёнка гасит эту ручку каждый кадр. Запишешь — луч на переходе удвоится.
const MOOD = ['ambient', 'moonPower', 'fogLow', 'fogAll', 'fogHeight', 'exposure'] as const, AIR = ['mist', 'beam', 'halo', 'tall'] as const, EAR = ['forest', 'tunnel', 'wind', 'bridge'] as const, TINT = ['sky', 'ground', 'moon', 'low', 'high'] as const;
const NUMS = MOOD.length + AIR.length + 1 + EAR.length, TINTS = TINT.length + 2, G = MOOD.length + AIR.length, E0 = G + 1, RAD = Math.PI / 180;
/** Вид одним рядом чисел; NaN и null — «как было». */
interface Flat { n: Float64Array; c: (Color | null)[] }
function flat(v: View): Flat {
  const n = new Float64Array(NUMS).fill(NaN), c: (Color | null)[] = new Array(TINTS).fill(null), own = v as Record<string, number | undefined>;
  if (v.mood) { const m = MOODS[v.mood as MoodName]; if (!m) throw new Error(`настроения «${v.mood}» нет в engine/mood`); MOOD.forEach((k, i) => { n[i] = m[k]; }); TINT.forEach((k, i) => { c[i] = m[k]; }); }
  MOOD.forEach((k, i) => { if (own[k] !== undefined) n[i] = own[k]!; }); AIR.forEach((k, i) => { if (own[k] !== undefined) n[MOOD.length + i] = own[k]!; });
  if (v.gust !== undefined) n[G] = v.gust; EAR.forEach((k, i) => { const x = v.sound?.[k]; if (x !== undefined) n[E0 + i] = x; });
  if (v.moonGlow) c[TINT.length] = new Color(v.moonGlow); if (v.zenith) c[TINT.length + 1] = new Color(v.zenith); return { n, c };
}
const ease = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1e-6))); return t * t * (3 - 2 * t); };

/** Доля силы прожектора, которая возвращается от стен рассеянным светом. */
const GLOW = 0.0016;
/** Дальше этого камень не рисуем, метры. */
const FAR = 230;
interface Gate { a: RailPose; b: RailPose }
const inside = ({ a, b }: Gate, x: number, z: number) => (x - a.x) * Math.sin(a.yaw) + (z - a.z) * Math.cos(a.yaw) > -2 && (b.x - x) * Math.sin(b.yaw) + (b.z - z) * Math.cos(b.yaw) > -2;

export function createBiome(b: Biome, d: WorldData, w: { sky: Sky; weather: WeatherSystem; air: Air }): Place {
  const base = flat(b.view), zones = (b.zones ?? []).map((z) => ({ ...z, flat: flat(z.view), w: -1 })), now: Flat = { n: base.n.slice(), c: base.c.map((c) => c?.clone() ?? null) };
  // Эти цвета живут дольше главы: уходя, вернём, какими были.
  const kept = { moon: heavens.uMoonColor.value.clone(), zenith: heavens.uZenithNight.value.clone(), moss: common.uCap.value.w };
  const caves = (b.closed ?? []).map((c) => { const at = (s: number) => railAt(d.rail, s, { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }), m = flat({ mood: c.mood ?? 'tunnel' }), t = MOODS[(c.mood ?? 'tunnel') as MoodName]; return { c, a: at(c.from), b: at(c.to), exposure: m.n[MOOD.indexOf('exposure')]!, fog: c.fog ?? t.fogAll, light: t.sky.clone().lerp(t.ground, 0.5).multiplyScalar(t.ambient * (c.light ?? 1)), haze: t.low.clone().lerp(t.high, 0.5) }; });
  const p: RailPose = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 }, sound = { forest: 0, tunnel: 0, wind: 0, bridge: 0 }, stone = new Group(); let first = true, shelter = 0, was = -1, snowy = b.snowy ?? false, meshes: Mesh[] = [];
  stone.name = 'biome'; const zOf = (s: number) => railAt(d.rail, s, p).z;

  // Пишем только то, что поменялось с прошлого раза: рассвет и погода крутят те же ручки, участок пути не должен возвращать им ночь.
  const last: Flat = { n: new Float64Array(NUMS).fill(NaN), c: new Array(TINTS).fill(null) }; let dst: Color[] | null = null;
  function put(e: Engine): void {
    const { n, c } = now, m = e.mood; dst ??= [m.sky, m.ground, m.moon, shared.uFogLow.value, shared.uFogHigh.value, heavens.uMoonColor.value, heavens.uZenithNight.value];
    for (let i = 0; i < NUMS; i++) {
      const x = n[i]!; if (x !== x || x === last.n[i]) continue; last.n[i] = x;
      if (i < MOOD.length) m[MOOD[i]!] = x; else if (i < G) w.air.look[AIR[i - MOOD.length]!] = x;
    }
    for (let i = 0; i < TINTS; i++) { const x = c[i], was = last.c[i]; if (!x || was?.equals(x)) continue; if (was) was.copy(x); else last.c[i] = x.clone(); dst[i]!.copy(x); }
    EAR.forEach((k, i) => { sound[k] = n[E0 + i]! || 0; });
  }
  return {
    get shelter() { return shelter; }, sound, get meshes() { return meshes; },
    init(e) {
      w.sky.setMoon(b.moon[0] * RAD, b.moon[1] * RAD); w.sky.setDawn(b.dawn[0] * RAD); if (b.dawn[1]) w.sky.dawn = b.dawn[1];
      if (b.snow) shared.uSnowy.value.set(zOf(b.snow.from), zOf(b.snow.to), b.snow.less, b.snow.more); else shared.uSnowy.value.set(0, 1, 0, 0);
      if (b.flora) { const f = b.flora; tint({ ...(f.cap ? { cap: new Color(...f.cap) } : {}), ...(f.needle ? { needle: new Color(...f.needle) } : {}), ...(f.moss !== undefined ? { moss: f.moss } : {}) }); }
      w.weather.snowy = snowy; meshes = buildStone(d, b); if (meshes.length) { stone.add(...meshes); e.world.add(stone); } shared.uCave.value.set(0, 0, 0, 0); last.n.fill(NaN); last.c.fill(null); put(e);
    },
    update(_dt, e) {
      const eye = e.camera.matrixWorld.elements, x = eye[12]! + e.origin.x, y = eye[13]!, z = eye[14]! + e.origin.z, s = nearestS(d.rail, x, z), u = shared.uCave.value;
      // Дальше FAR камень и так съеден дымкой.
      for (const m of meshes) { const r = FAR + (m.geometry.boundingSphere?.radius ?? 0), dx = m.position.x - x, dz = m.position.z - z; m.visible = dx * dx + dz * dz < r * r; }
      // Гора рядом: порталы, потолок, глаза внутри или снаружи.
      let deep = 0; if (caves.length) {
        let best = caves[0]!, far = 1e9; for (const q of caves) { const o = Math.max(q.c.from - s, s - q.c.to, 0); if (o < far) { far = o; best = q; } }
        const { a, b: o, c } = best; u.x = far < 300 ? 1 : 0; u.y = best.fog; u.w = c.beam ?? 0.35;
        const na = Math.sin(a.yaw), ma = Math.cos(a.yaw), nb = -Math.sin(o.yaw), mb = -Math.cos(o.yaw); shared.uCaveA.value.set(a.x - e.origin.x, a.z - e.origin.z, na, ma); shared.uCaveB.value.set(o.x - e.origin.x, o.z - e.origin.z, nb, mb);
        shared.uCaveTop.value.set(a.y + c.top + 1.6, a.grade, o.y + c.top + 1.6, -o.grade); shared.uCaveSky.value.copy(best.light); shared.uCaveHaze.value.copy(best.haze);
        const da = (x - a.x) * na + (z - a.z) * ma, db = (x - o.x) * nb + (z - o.z) * mb, D = Math.min(da, db); deep = D > 0 && y < (da < db ? a.y + (a.grade + 0.03) * D : o.y + (0.03 - o.grade) * D) + c.top + 1.6 ? D : 0; u.z = deep > 0 ? 1 : 0;
        shelter = ease(0, 9, deep);
        // Самый сильный луч под горой подсвечивает стены вокруг своего пятна.
        const g = shared.uCaveGlow.value; g.w = 0; for (let i = 0; i < 3; i++) { const P = shared.uBeamPos.value[i]!, C = shared.uBeamColor.value[i]!, D2 = shared.uBeamDir.value[i]!, k = P.w > 0 ? C.x * GLOW : 0; if (k > g.w && inside(best, P.x + e.origin.x, P.z + e.origin.z)) g.set(P.x + D2.x * 5, P.y, P.z + D2.z * 5, k); }
      }
      if (b.snow && (b.snow.less > 0.5) !== (b.snow.more > 0.5)) { const white = (s > (b.snow.from + b.snow.to) / 2 ? b.snow.more : b.snow.less) > 0.5; if (white !== snowy) { snowy = w.weather.snowy = white; } }
      let moved = first || shelter !== was; first = false; was = shelter;
      for (const q of zones) { const k = ease(q.from - q.fade, q.from + q.fade, s) * (1 - ease(q.to - q.fade, q.to + q.fade, s)); if (k !== q.w) { q.w = k; moved = true; } }
      if (moved) {
        now.n.set(base.n); for (let i = 0; i < TINTS; i++) if (now.c[i] && base.c[i]) now.c[i]!.copy(base.c[i]!);
        for (const q of zones) if (q.w > 0) { for (let i = 0; i < NUMS; i++) { const v = q.flat.n[i]!, o = now.n[i]!; if (v === v) now.n[i] = o === o ? o + (v - o) * q.w : v; } for (let i = 0; i < TINTS; i++) { const v = q.flat.c[i]; if (v && now.c[i]) now.c[i]!.lerp(v, q.w); } }
        if (caves.length && shelter > 0) { const i = MOOD.indexOf('exposure'); now.n[i]! += (caves[0]!.exposure - now.n[i]!) * shelter; }
        put(e); sound.tunnel = Math.max(sound.tunnel, shelter); sound.forest *= 1 - shelter; sound.wind *= 1 - shelter;
      }
      const gust = now.n[G]!; if (gust === gust && w.weather.now.wind < gust) w.weather.now.wind = gust;
    },
    dispose() { stone.removeFromParent(); for (const m of meshes) m.geometry.dispose(); shared.uCave.value.set(0, 0, 0, 0); shared.uSnowy.value.set(0, 1, 0, 0); heavens.uMoonColor.value.copy(kept.moon); heavens.uZenithNight.value.copy(kept.zenith); tint({ moss: kept.moss }); },
  };
}
