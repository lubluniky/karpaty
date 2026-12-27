/** Мир целиком: читает файлы главы и собирает землю, растения, небо и воду. Договор — types.ts, формат — docs/world.md. */
import { Color } from 'three';
import type { Engine, System } from '../engine/types.ts';
import { createAir } from './air/index.ts';
import { airPost } from './airpost.ts';
import { Weather } from '../net/proto.gen.ts';
import { createCollide } from './collide.ts';
import { cellAt, heightAt, nearestS, parseWorld, railAt, railLength, type WorldData } from './data.ts';
import { createBiome, readBiome, type Biome, type Place } from './biome/index.ts';
import { under } from './biome/under.ts';
import { createFlora } from './flora/index.ts';
import { tint } from './flora/material.ts';
import { createLisova } from './lisova.ts';
import { createLitter } from './litter.ts';
import { createPlaces } from './places/index.ts';
import { createSky } from './sky/index.ts';
import { createTerrain } from './terrain.ts';
import { createThings } from './things.ts';
import { createTrack } from './track/index.ts';
import { lever } from './track/siding.ts';
import { footing } from './track/footing.ts';
import type { World } from './types.ts';
import { createWeather } from './weather/index.ts';
import { wetness } from './wet/knob.ts';

export async function readWorld(chapter: number): Promise<WorldData> {
  const get = async (f: string) => { const r = await fetch(`/assets/world/ch${chapter}.${f}`); if (!r.ok) throw new Error(`мир ${chapter}.${f}: ${r.status}`); return r; };
  const [j, b, o] = await Promise.all([get('json').then((r) => r.json()), get('bin').then((r) => r.arrayBuffer()), fetch('/data/objects.json').then((r) => (r.ok ? r.json() : {}))]);
  return parseWorld(j, b, o);
}

export async function loadWorld(chapter: number): Promise<World> { const [d, b] = await Promise.all([readWorld(chapter), readBiome(chapter)]); return buildWorld(d, b); }

export function buildWorld(d: WorldData, b: Biome | null = null): World {
  const soil = (x: number, z: number) => heightAt(d, x, z), height = (x: number, z: number) => footing(d.rail, x, z, soil(x, z)), water = (x: number, z: number) => cellAt(d, d.depth, x, z) / 20;
  const c = createCollide(d), sky = createSky(), weather = createWeather({ height: soil, water }), air = createAir(), post = airPost(air);
  const land = createTerrain(d), flora = createFlora(d, b?.closed?.length ? under(d, b) : null), things = createThings(d, (x, z, y) => Math.max(c.floor(x, z, y), height(x, z))), track = createTrack(d), parts: System[] = [land, track, flora, things, createLitter(d, land.canopy), createPlaces(d.places, '/assets/'), sky, weather];
  // Ночью зелень глохнет: числа из принятого кадра «лес».
  tint({ cap: new Color().setRGB(0.4, 0.34, 0.33), needle: new Color().setRGB(0.5, 0.53, 0.56) });
  const biome: Place | null = b && createBiome(b, d, { sky, weather, air }); if (biome) parts.push(biome);
  if (d.chapter === 1) parts.push(createLisova(d));
  let engine: Engine | null = null;
  weather.set(Weather.rain, 0.6, 0);
  return {
    data: d, sky, weather, air, biome, height, water,
    async init(e: Engine) { engine = e; e.post ??= post; await Promise.all(parts.map((p) => p.init?.(e))); },
    update(dt, e) { for (const p of parts) p.update(dt, e); wetness.follow(dt, weather.now.rain); },
    dispose() { for (const p of parts) p.dispose?.(); if (engine?.post === post) engine.post = null; post.dispose?.(); air.dispose(); },
    length: railLength(d.rail), railAt: (s, out) => railAt(d.rail, s, out), nearestS: (x, z) => nearestS(d.rail, x, z),
    walkable: c.walkable, slide: c.slide, bar: c.bar, floor: (x, z, y) => Math.max(c.floor(x, z, y), height(x, z)), nearestObject: c.nearest,
    objectType: (i) => d.types[d.type[i]!] ?? '',
    objectPos(i, out) { out.x = d.x[i]!; out.y = d.y[i]!; out.z = d.z[i]!; },
    setObject(i, state, hp) { if (i >= 0 && i < d.count) { c.state[i] = state; flora.setObject(i, state, hp); things.setObject(i, state, hp); } },
    hit(i, dx, dz) { flora.hit(i, dx, dz); },
    prop(type, state) { if (type === 'lever') track.setSwitch('points', lever(state)); else if (type === 'signal') track.setSignal('semaphore1', state > 0); },
    fall: (i, out) => flora.fall(i, out),
    hide(type, on) { flora.hide(type, on); },
    point: (name) => d.points[name],
  };
}
