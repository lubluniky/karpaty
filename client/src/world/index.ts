/** Мир целиком: читает файлы главы и собирает землю, растения, небо и воду. Договор — types.ts, формат — docs/world.md. */
import type { Engine, System } from '../engine/types.ts';
import { createAir, type Air } from './air/index.ts';
import { createCollide } from './collide.ts';
import { cellAt, heightAt, nearestS, parseWorld, railAt, railLength, type WorldData } from './data.ts';
import { createFlora } from './flora/index.ts';
import { createSky, type Sky } from './sky/index.ts';
import { createTerrain } from './terrain.ts';
import { createTrack } from './track/index.ts';
import type { World } from './types.ts';
import { createWeather, type WeatherSystem } from './weather/index.ts';

/** Мир с небом над ним. air рисует не сам мир, а плёнка: createPost({ air: world.air }). */
export interface Scenery extends World { readonly sky: Sky; readonly weather: WeatherSystem; readonly air: Air }

export async function readWorld(chapter: number): Promise<WorldData> {
  const get = async (f: string) => { const r = await fetch(`/assets/world/ch${chapter}.${f}`); if (!r.ok) throw new Error(`мир ${chapter}.${f}: ${r.status}`); return r; };
  const [j, b, o] = await Promise.all([get('json').then((r) => r.json()), get('bin').then((r) => r.arrayBuffer()), fetch('/data/objects.json').then((r) => (r.ok ? r.json() : {}))]);
  return parseWorld(j, b, o);
}

export async function loadWorld(chapter: number): Promise<Scenery> { return buildWorld(await readWorld(chapter)); }

export function buildWorld(d: WorldData): Scenery {
  const height = (x: number, z: number) => heightAt(d, x, z), water = (x: number, z: number) => cellAt(d, d.depth, x, z) / 20;
  const c = createCollide(d), flora = createFlora(d), weather = createWeather({ height, water }), sky = createSky(), air = createAir(), parts: System[] = [createTerrain(d), createTrack(d), flora, weather, sky];
  return {
    data: d, sky, weather, air, height, water,
    async init(e: Engine) { await Promise.all(parts.map((p) => p.init?.(e))); },
    update(dt, e) { for (const p of parts) p.update(dt, e); },
    dispose() { for (const p of parts) p.dispose?.(); air.dispose(); },
    length: railLength(d.rail), railAt: (s, out) => railAt(d.rail, s, out), nearestS: (x, z) => nearestS(d.rail, x, z),
    walkable: c.walkable, slide: c.slide, nearestObject: c.nearest,
    objectType: (i) => d.types[d.type[i]!] ?? '',
    objectPos(i, out) { out.x = d.x[i]!; out.y = d.y[i]!; out.z = d.z[i]!; },
    setObject(i, state, hp) { if (i < d.count) { c.state[i] = state; flora.setObject(i, state, hp); } },
    hit(i, dx, dz) { flora.hit(i, dx, dz); },
    point: (name) => d.points[name],
  };
}
