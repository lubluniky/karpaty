/** Движок: сцена, свет, туман, тени, качество и цикл кадра. Договор — types.ts. */
import { Color, DepthTexture, FogExp2, HalfFloatType, HemisphereLight, NoToneMapping, PerspectiveCamera, PointLight as Lamp, Scene, UnsignedIntType, Vector3, WebGLRenderer, WebGLRenderTarget, type Object3D } from 'three';
import { fog as fogU } from './fog.ts';
import { Governor } from './governor.ts';
import { LightPicker } from './lights.ts';
import { plainPost } from './pass.ts';
import { MoonShadow } from './shadows.ts';
import { shared } from './shared.ts';
import type { Engine, EngineOptions, Frame, Mood, PointLight, Post, Quality, System } from './types.ts';

export { shared, LAYER_SHADOW } from './shared.ts';
export { fogUniforms } from './fog.ts';
export { drawFull, FULL_VERTEX } from './pass.ts';
export type * from './types.ts';

/** Плотность пикселей: на планшете и столе, на телефоне; ниже какой доли не опускаемся; карта теней. */
const LEVEL = {
  low: { pad: 1.3, phone: 1.25, floor: 0.6, shadow: 1024, radius: 26, every: 3, samples: 0 },
  mid: { pad: 1.6, phone: 1.5, floor: 0.65, shadow: 1280, radius: 28, every: 2, samples: 2 },
  high: { pad: 2, phone: 1.75, floor: 0.68, shadow: 1536, radius: 30, every: 2, samples: 2 },
} as const;
const ORDER: Quality[] = ['low', 'mid', 'high'];
const MAX_DT = 0.1;

interface Entry { s: System; ready: boolean; gone: boolean; mute: number }

export function createEngine(canvas: HTMLCanvasElement, opts: EngineOptions = {}): Engine { return new Core(canvas, opts); }

class Core implements Engine {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(50, 1, 0.1, 400);
  readonly focus = new Vector3();
  readonly mood: Mood = {
    sky: new Color('#4d7f8c'), ground: new Color('#16302c'), ambient: 0.55,
    moon: new Color('#9fc6e0'), moonPower: 0.9,
    fogLow: 0.03, fogAll: 0.006, fogHeight: 5, exposure: 1.1,
  };
  readonly stats = { frame: 16.7, js: 0, calls: 0, tris: 0, dpr: 1, programs: 0 };
  time = 0; night = 1; fog = 0.35; auto: boolean; lost = false; post: Post | null = null;

  private level: Quality;
  private readonly hemi = new HemisphereLight();
  private readonly lamps: Lamp[] = [];
  private readonly picker = new LightPicker();
  private readonly shadow: MoonShadow;
  private readonly governor = new Governor();
  private readonly plain = plainPost();
  private readonly entries: Entry[] = [];
  private readonly inits: Promise<unknown>[] = [];
  private readonly shape: Frame = { color: null!, depth: null, width: 0, height: 0, outWidth: 0, outHeight: 0 };
  private target: WebGLRenderTarget | null = null;
  private warmTarget: WebGLRenderTarget | null = null;
  private seen: Post | null = null;
  private readonly phone: boolean; private readonly pinned: number;
  private running = false; private raf = 0; private last = 0; private resized = true; private shapeChanged = true;
  private readonly observer: ResizeObserver; private lostTimer = 0;
  private readonly onLost?: () => void;

  constructor(private readonly canvas: HTMLCanvasElement, opts: EngineOptions) {
    const ask = new URLSearchParams(location.search);
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    const r = this.renderer, gl = r.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    r.info.autoReset = false; r.toneMapping = NoToneMapping;
    // На сервере рисует процессор: подстраиваться не под что, снимок нужен в полном качестве.
    const soft = /llvmpipe|swiftshader|softpipe/i.test(String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''));
    const q = (ask.get('q') ?? opts.quality ?? 'auto') as Quality | 'auto', fixed = Number(ask.get('dpr') ?? 0);
    this.auto = !ORDER.includes(q as Quality) && !soft;
    this.level = ORDER.includes(q as Quality) ? (q as Quality) : 'high';
    this.pinned = fixed || opts.dpr || (soft ? devicePixelRatio : 0);
    this.phone = Math.min(screen.width, screen.height) < 500;
    this.onLost = opts.onLost;

    this.scene.background = new Color(); this.scene.fog = new FogExp2(0, 0.01);
    this.shadow = new MoonShadow(r);
    for (let i = 0; i < 4; i++) { const l = new Lamp(0xffffff, 0, 1, 1.7); this.lamps.push(l); this.scene.add(l); }
    this.scene.add(this.hemi, this.shadow.light, this.shadow.light.target);
    this.camera.position.set(0, 6, 14);
    this.applyLevel();

    this.observer = new ResizeObserver(() => { this.resized = true; });
    this.observer.observe(canvas);
    canvas.addEventListener('webglcontextlost', this.lose);
    canvas.addEventListener('webglcontextrestored', this.regain);
    document.addEventListener('visibilitychange', this.visible);
    addEventListener('pageshow', this.visible);
  }

  get quality(): Quality { return this.level; }
  set quality(q: Quality) { this.auto = false; this.setLevel(q); }
  private setLevel(q: Quality): void { if (q !== this.level) { this.level = q; this.applyLevel(); this.governor.reset(0.84); } }
  private applyLevel(): void {
    const l = LEVEL[this.level], s = this.shadow;
    s.size(l.shadow); s.radius = l.radius; s.every = l.every; this.governor.floor = l.floor; this.resized = true;
  }

  add(s: System): void {
    const e: Entry = { s, ready: false, gone: false, mute: 0 };
    this.entries.push(e);
    try {
      const p = s.init?.(this);
      if (p) this.inits.push(p.then(() => { e.ready = true; }, (x) => { console.error('система не поднялась', x); }));
      else e.ready = true;
    } catch (x) { console.error('система не поднялась', x); }
  }
  remove(s: System): void {
    const i = this.entries.findIndex((e) => e.s === s);
    if (i >= 0) { this.entries[i]!.gone = true; this.entries.splice(i, 1); s.dispose?.(); }
  }
  light(l: PointLight): void { this.picker.add(l); }
  unlight(l: PointLight): void { this.picker.remove(l); }
  moving(o: Object3D): void { this.shadow.add(o); }
  still(o: Object3D): void { this.shadow.remove(o); }
  shadowsChanged(): void { this.shadow.dirty = true; }

  async start(): Promise<void> {
    if (this.running) return;
    while (this.inits.length) await Promise.all(this.inits.splice(0));
    this.applyWorld(0); this.fit();
    await this.warm();
    this.governor.reset(); this.running = true; this.last = 0; this.visible();
  }
  stop(): void { this.running = false; cancelAnimationFrame(this.raf); this.raf = 0; }

  /** Собирает шейдеры всего, что есть в сцене, даже спрятанного, вместе с тенью. Рисует в крошечный буфер. */
  async warm(root?: Object3D): Promise<void> {
    const r = this.renderer;
    if (this.lost) return;
    this.warmTarget ??= new WebGLRenderTarget(8, 8, { type: HalfFloatType });
    // Цвет и тон входят в ключ шейдера, поэтому собираем при том же виде буфера, что и в игре.
    r.setRenderTarget(this.warmTarget);
    const done = root ? r.compileAsync(root, this.camera, this.scene) : r.compileAsync(this.scene, this.camera);
    r.setRenderTarget(null);
    await done;
    if (this.lost) return;
    const back: [Object3D, boolean, boolean][] = [];
    (root ?? this.scene).traverse((o) => { back.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
    const outside = root && !inside(root, this.scene);
    if (outside) this.scene.add(root);
    this.shadow.dirty = true;
    try { r.setRenderTarget(this.warmTarget); r.render(this.scene, this.camera); } finally {
      r.setRenderTarget(null);
      if (outside) this.scene.remove(root);
      for (const [o, v, f] of back) { o.visible = v; o.frustumCulled = f; }
      this.shadow.dirty = true;
    }
  }

  private tick = (now: number): void => {
    this.raf = requestAnimationFrame(this.tick);
    const gap = this.last ? now - this.last : 1000 / 60;
    // Экран на 120 Гц: рисуем через раз. Ровные 60 и холодный айпад лучше.
    if (gap < 10.5) return;
    this.last = now;
    const t = performance.now(), dt = gap / 1000;
    this.frame(Math.min(dt, MAX_DT));
    const js = performance.now() - t, s = this.stats;
    s.js += (js - s.js) * 0.05;
    if (gap < 250) s.frame += (gap - s.frame) * 0.05;
    if (this.pinned && !this.auto) return;
    const wish = this.governor.push(dt, js / 1000);
    if (wish === 'none') return;
    if (wish === 'scale') this.resized = true;
    else if (this.auto) { const i = ORDER.indexOf(this.level) + (wish === 'lower' ? -1 : 1); if (i >= 0 && i < 3) this.setLevel(ORDER[i]!); }
  };

  frame(dt: number): void {
    this.time += dt;
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i]!;
      if (!e.ready || e.gone) continue;
      // Одна сломанная система не гасит игру; говорим о ней раз в пять секунд.
      try { e.s.update(dt, this); } catch (x) { if (this.time > e.mute) { e.mute = this.time + 5; console.error('система упала в кадре', x); } }
    }
    this.applyWorld(dt);
    if (this.lost) return;
    if (this.resized) this.fit();
    const r = this.renderer, post = this.post ?? this.plain;
    if (post !== this.seen) { this.seen = post; this.shapeChanged = true; this.build(); }
    if (this.shapeChanged) { this.shapeChanged = false; post.resize?.(this.shape, this); }
    r.info.reset();
    r.setRenderTarget(this.target); r.render(this.scene, this.camera);
    post.render(this.shape, this, dt);
    const s = this.stats, i = r.info;
    s.calls = i.render.calls; s.tris = i.render.triangles; s.programs = i.programs?.length ?? 0;
  }

  private applyWorld(dt: number): void {
    const { mood: m, picker: p, hemi, shadow } = this;
    shared.uTime.value = this.time; shared.uNight.value = this.night;
    hemi.color.copy(m.sky); hemi.groundColor.copy(m.ground); hemi.intensity = m.ambient * (1 + shared.uFlash.value * 5);
    shadow.light.color.copy(m.moon); shadow.light.intensity = m.moonPower * shared.uMoon.value.w;
    shadow.update(dt, this.focus, shared.uMoon.value);
    p.update(dt, this.focus, this.time);
    for (let i = 0; i < 4; i++) {
      const s = p.slots[i]!, l = this.lamps[i]!;
      l.intensity = s.power; l.position.copy(s.pos); l.distance = Math.max(0.1, s.range); l.color.setHex(s.color);
    }
    const f = p.fire, thick = 0.4 + this.fog * 1.7;
    shared.uFire.value.set(f.pos.x, f.pos.y, f.pos.z, f.range);
    fogU.uFogA.value.copy(shared.uFogLow.value); fogU.uFogB.value.copy(shared.uFogHigh.value);
    fogU.uFogFire.value.set(f.pos.x, f.pos.y, f.pos.z, f.range * 0.8);
    fogU.uFogWarm.value.setHex(f.color).multiplyScalar(Math.min(1.2, f.power * 0.012));
    const g = fogU.uFogShape.value, y = this.focus.y;
    // Слой тумана плавно едет за землёй под героем, а не прыгает на кочках.
    g.set(dt === 0 || Math.abs(y - g.x) > 20 ? y : g.x + (y - g.x) * Math.min(1, dt * 1.5), 1 / Math.max(0.5, m.fogHeight), m.fogLow * thick, m.fogAll * thick);
    (this.scene.background as Color | null)?.isColor && (this.scene.background as Color).copy(shared.uFogHigh.value);
  }

  private fit(): void {
    this.resized = false;
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight), l = LEVEL[this.level];
    const top = this.pinned || Math.min(devicePixelRatio || 1, this.phone ? l.phone : l.pad), dpr = this.pinned || Math.max(Math.min(top, 0.75), top * this.governor.scale);
    // Экран держим в полном размере: смена долей разрешения не трогает canvas и не мигает.
    const full = this.pinned || Math.min(devicePixelRatio || 1, this.phone ? LEVEL.high.phone : LEVEL.high.pad), f = this.shape, r = this.renderer;
    const ow = Math.round(w * full), oh = Math.round(h * full), tw = Math.max(1, Math.round(w * dpr)), th = Math.max(1, Math.round(h * dpr));
    if (f.outWidth !== ow || f.outHeight !== oh) { r.setPixelRatio(1); r.setSize(ow, oh, false); f.outWidth = ow; f.outHeight = oh; this.shapeChanged = true; }
    if (this.camera.aspect !== w / h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    this.stats.dpr = dpr;
    // Маленький экран может позволить себе сглаживание вчетверо.
    const samples = l.samples && tw * th < 1.4e6 ? 4 : l.samples;
    if (f.width !== tw || f.height !== th || this.target?.samples !== samples) { f.width = tw; f.height = th; this.build(samples); }
  }

  private build(samples = this.target?.samples ?? 0): void {
    const f = this.shape, deep = !!(this.post ?? this.plain).depth, t = this.target;
    if (t && t.samples === samples && !!t.depthTexture === deep) { if (t.width !== f.width || t.height !== f.height) t.setSize(f.width, f.height); }
    else {
      t?.depthTexture?.dispose(); t?.dispose();
      this.target = new WebGLRenderTarget(f.width, f.height, { type: HalfFloatType, samples });
      if (deep) this.target.depthTexture = new DepthTexture(f.width, f.height, UnsignedIntType);
    }
    f.color = this.target!.texture; f.depth = this.target!.depthTexture; this.shapeChanged = true;
  }

  private visible = (): void => {
    const on = this.running && !document.hidden;
    if (on && !this.raf) { this.last = 0; this.resized = true; this.governor.reset(); this.raf = requestAnimationFrame(this.tick); }
    else if (!on && this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
  };
  private lose = (e: Event): void => {
    e.preventDefault(); this.lost = true;
    clearTimeout(this.lostTimer);
    this.lostTimer = window.setTimeout(() => { if (this.lost && !document.hidden) this.onLost?.(); }, 5000);
  };
  private regain = (): void => {
    clearTimeout(this.lostTimer); this.lost = false; this.shadow.hook(); this.renderer.info.autoReset = false;
    this.governor.reset(); this.shapeChanged = true;
    void this.warm();
  };

  dispose(): void {
    this.stop(); this.observer.disconnect(); clearTimeout(this.lostTimer);
    this.canvas.removeEventListener('webglcontextlost', this.lose); this.canvas.removeEventListener('webglcontextrestored', this.regain);
    document.removeEventListener('visibilitychange', this.visible); removeEventListener('pageshow', this.visible);
    for (const e of this.entries.splice(0)) e.s.dispose?.();
    this.post?.dispose?.(); this.plain.dispose?.(); this.target?.depthTexture?.dispose(); this.target?.dispose(); this.warmTarget?.dispose();
    this.shadow.dispose(); this.renderer.dispose();
  }
}

function inside(o: Object3D, top: Object3D): boolean { for (let p: Object3D | null = o; p; p = p.parent) if (p === top) return true; return false; }
