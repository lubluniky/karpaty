/** Движок: сцена, свет, туман, руки, качество и цикл кадра. Договор — types.ts. */
import { BackSide, Color, DepthTexture, DoubleSide, FogExp2, FrontSide, Group, HalfFloatType, MeshDepthMaterial, NoToneMapping, PerspectiveCamera, RGBAFormat, RGBFormat, Scene, UnsignedInt101111Type, UnsignedIntType, Vector3, Vector4, WebGLRenderer, WebGLRenderTarget, type BatchedMesh, type InstancedMesh, type Material, type Mesh, type MeshStandardMaterial, type Object3D, type SkinnedMesh, type Texture } from 'three';
import { fogU, litU, MARKS, markU } from './chunks.ts';
import { Governor } from './governor.ts';
import { GpuClock } from './gpu.ts';
import { density, deviceOf, LEVEL, ORDER, type Device } from './level.ts';
import { Lighting, materials } from './light.ts';
import { memory } from './memory.ts';
import { plainPost } from './pass.ts';
import { shared } from './shared.ts';
import { Sight } from './sight.ts';
import { textures } from './textures.ts';
import type { Engine, EngineOptions, Frame, Glow, Light, Mark, Mood, Post, Quality, Room, System } from './types.ts';
import type { Memory } from './vram.ts';

export { shared, BEAMS, LAYER_SHADOW } from './shared.ts';
export { memory } from './memory.ts';
export { fogUniforms } from './chunks.ts';
export { drawFull, FULL_VERTEX } from './pass.ts';
export type * from './types.ts';

const MAX_DT = 0.1, CELL = 64, HANDS_FOV = 50;

interface Entry { s: System; ready: boolean; gone: boolean; mute: number }

export function createEngine(canvas: HTMLCanvasElement, opts: EngineOptions = {}): Engine { return new Core(canvas, opts); }

class Core implements Engine {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly world = new Group();
  readonly origin = new Vector3();
  readonly camera = new PerspectiveCamera(70, 1, 0.06, 420);
  readonly walkers = Array.from({ length: 6 }, () => new Vector4());
  readonly marks: Mark[] = Array.from({ length: MARKS }, () => ({ at: new Vector3(), r: 0, glow: new Vector4(), shake: new Vector3() }));
  readonly focus = new Vector3();
  readonly mood: Mood = {
    sky: new Color('#6f8797'), ground: new Color('#1c2226'), ambient: 0.16,
    moon: new Color('#9db4c8'), moonPower: 0.32,
    fogLow: 0.035, fogAll: 0.018, fogHeight: 6, beams: 0.002, exposure: 1,
  };
  readonly stats = { frame: 16.7, js: 0, gpu: 0, own: 0, calls: 0, tris: 0, dpr: 1, programs: 0, mb: 0 };
  time = 0; night = 1; fog = 0.35; clear = 0; lost = false; torn = 0; post: Post | null = null;

  private _auto: boolean;
  private level: Quality;
  private ceil: Quality;
  private readonly defaultCeil: Quality;
  private readonly mem: Memory;
  private readonly lighting: Lighting;
  private readonly governor = new Governor();
  private readonly gpu: GpuClock;
  private readonly sight: Sight; private redone = -1e9;
  private readonly plain = plainPost();
  private readonly entries: Entry[] = [];
  private readonly inits: Promise<unknown>[] = [];
  private readonly shape: Frame = { color: null!, depth: null, width: 0, height: 0, outWidth: 0, outHeight: 0 };
  private target: WebGLRenderTarget | null = null;
  private readonly warmTargets = new Map<string, WebGLRenderTarget>();
  private seen: Post | null = null;
  private readonly canvas: HTMLCanvasElement;
  /** R11G11B10: 4 байта на точку вместо 8 при той же яркости. Шаг виден только без зерна, а оно у нас есть. */
  private readonly packed: boolean;
  private readonly device: Device; private readonly pinned: number;
  private running = false; private raf = 0; private last = 0; private resized = true; private shapeChanged = true;
  private readonly observer: ResizeObserver; private lostTimer = 0;
  private readonly onLost?: () => void; private readonly onBack?: () => void;

  constructor(canvas: HTMLCanvasElement, opts: EngineOptions) {
    this.canvas = canvas;
    const ask = new URLSearchParams(location.search);
    this.renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    // Единый счётчик видеопамяти: ставится до первых буферов и текстур движка.
    this.mem = textures(this.renderer).memory;
    const r = this.renderer, gl = r.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    r.info.autoReset = false; r.toneMapping = NoToneMapping; this.gpu = new GpuClock(gl as WebGL2RenderingContext); this.sight = new Sight(gl as WebGL2RenderingContext);
    // На сервере рисует процессор: подстраиваться не под что, снимок нужен в полном качестве.
    const soft = /llvmpipe|swiftshader|softpipe/i.test(String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''));
    const q = (ask.get('q') ?? opts.quality ?? 'auto') as Quality | 'auto', fixed = Number(ask.get('dpr') ?? 0);
        // На iPad по умолчанию mid (плотность 1,6), high выбирают сами; стол, телефон и карта — high.
    const touch = (navigator.maxTouchPoints ?? 0) > 0 || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
    this.device = deviceOf(Math.min(screen.width, screen.height), touch); this.defaultCeil = this.device === 'pad' && !soft ? 'mid' : 'high';
    const start: Quality = ORDER.includes(q as Quality) ? (q as Quality) : this.defaultCeil;
    this._auto = !ORDER.includes(q as Quality) && !soft;
    this.level = start; this.ceil = start;
    this.pinned = fixed || opts.dpr || (soft ? devicePixelRatio : 0);
    this.onLost = opts.onLost; this.onBack = opts.onBack;
    this.packed = ask.get('hdr') !== 'half' && packs(gl as WebGL2RenderingContext);

    this.scene.background = new Color(); this.scene.fog = new FogExp2(0, 0.01);
    this.lighting = new Lighting(r, this.scene);
    this.camera.position.set(0, 1.62, 0);
    this.world.add(this.camera); this.scene.add(this.world);
    // Матрицы считаем сами до света: иначе фонарь отстаёт от руки на кадр.
    this.scene.matrixWorldAutoUpdate = false;
    this.applyLevel();

    this.observer = new ResizeObserver(() => { this.resized = true; });
    this.observer.observe(canvas);
    canvas.addEventListener('webglcontextlost', this.lose);
    canvas.addEventListener('webglcontextrestored', this.regain);
    document.addEventListener('visibilitychange', this.visible);
    addEventListener('pageshow', this.visible);
  }

  get auto(): boolean { return this._auto; }
  set auto(v: boolean) {
    this._auto = v;
    if (v) {
      this.ceil = this.defaultCeil;
      if (ORDER.indexOf(this.level) > ORDER.indexOf(this.ceil)) this.setLevel(this.ceil);
      else this.resized = true;
    }
  }
  get quality(): Quality { return this.level; }
  set quality(q: Quality) { this._auto = false; this.ceil = q; if (q !== this.level) this.setLevel(q); else this.resized = true; }
  private setLevel(q: Quality): void { if (q !== this.level) { this.level = q; this.applyLevel(); this.governor.reset(0.84); } }
  private applyLevel(): void {
    const l = LEVEL[this.level], s = this.lighting.key.shadow;
    s.mapSize.set(l.shadow, l.shadow); s.needsUpdate = true; this.governor.floor = l.floor; this.resized = true;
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
  light(l: Light): void { this.lighting.add(l); }
  unlight(l: Light): void { this.lighting.remove(l); }
  room(r: Room): void { this.lighting.addRoom(r); }
  unroom(r: Room): void { this.lighting.removeRoom(r); }
  glow(name: string): Glow { return this.lighting.glow(name); }
  reflects(root: Object3D): void { this.lighting.reflects(root); }
  capture(at: Vector3): Texture { this.place(0); return this.lighting.capture(new Vector3().subVectors(at, this.origin), this.camera); }

  private readonly inHand = new WeakMap<Material, Material>();
  hold(root: Object3D): void {
    const own = (m: Material): Material => {
      if (m.defines && 'HANDS' in m.defines) return m;
      let h = this.inHand.get(m);
      if (!h) { h = m.clone(); h.onBeforeCompile = m.onBeforeCompile; h.customProgramCacheKey = m.customProgramCacheKey; h.defines = { ...h.defines, HANDS: '' }; this.inHand.set(m, h); this.inHand.set(h, h); }
      return h;
    };
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (!materials(o).length) return;
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material);
      // Рисуем первыми: они закрывают больше всех.
      o.frustumCulled = false; o.castShadow = false; o.renderOrder = -10;
    });
    this.camera.add(root);
  }
  drop(root: Object3D): void { if (root.parent === this.camera) this.camera.remove(root); }

  async start(ready?: () => void): Promise<void> {
    while (this.inits.length) await Promise.all(this.inits.splice(0));
    this.place(0); this.fit();
    await this.warm(); ready?.(); this.trial();
    if (this.running) return;
    this.governor.reset(); this.running = true; this.last = 0; this.visible();
  }
  stop(): void { this.running = false; cancelAnimationFrame(this.raf); this.raf = 0; }

  /** Плёнка и воздух собирают свои программы в первом кадре, у низкого качества они другие. Рисуем оба кадра под экраном загрузки. */
  private trial(): void {
    const l = this.level;
    for (const q of [l === 'low' ? 'high' : 'low', l] as const) { this.level = q; this.place(0); this.draw(0); }
  }

  /**
   * Материал тени у three один на всех, а программу он выбирает заново, только когда меняется вид сетки (скелет, копии, пачка). Какая из них соберётся, решает порядок предметов в кадре,
   * и недостающая вылезет посреди игры. Собираем каждое сочетание, какое есть в сцене.
   */
  private shades(root: Object3D): void {
    const fog = this.scene.fog; this.scene.fog = null; // в проходе тени тумана нет
    root.traverse((o) => {
      const m = o as Mesh & Partial<InstancedMesh & SkinnedMesh & BatchedMesh>, g = m.geometry; if (!m.isMesh || !g || m.customDepthMaterial || (!m.castShadow && !m.isBatchedMesh)) return;
      for (const src of materials(o) as MeshStandardMaterial[]) {
        if (src.alphaTest > 0) continue;
        const side = src.shadowSide ?? (src.side === DoubleSide ? DoubleSide : src.side === BackSide ? FrontSide : BackSide), key = [side, !!src.map, src.map?.channel, m.isBatchedMesh, m.isInstancedMesh, !!m.instanceColor, m.isSkinnedMesh, g.morphAttributes.position?.length, !!g.attributes.tangent].join();
        if (this.shaded.has(key)) continue; this.shaded.add(key);
        const own = m.material; m.material = new MeshDepthMaterial({ side, map: src.map }); this.renderer.compile(m, this.camera, this.scene); m.material = own;
      }
    });
    this.scene.fog = fog;
  }
  private readonly shaded = new Set<string>();

  /** Крошечный буфер того же устройства, что и кадр. Metal на айпаде собирает шейдер под буфер целиком: сглаживание и глубина другие — в игре соберёт ещё раз, посреди кадра. */
  private tiny(samples: number): WebGLRenderTarget {
    const deep = !!(this.post ?? this.plain).depth, k = `${samples}${deep}`; let t = this.warmTargets.get(k);
    if (!t) { t = new WebGLRenderTarget(8, 8, { ...this.hdr(), samples, resolveDepthBuffer: deep }); if (deep) t.depthTexture = new DepthTexture(8, 8, UnsignedIntType); this.warmTargets.set(k, t); }
    return t;
  }

  /** Собирает шейдеры всего, что есть в сцене, даже спрятанного, вместе с тенью. Рисует в крошечный буфер. */
  async warm(root?: Object3D): Promise<void> {
    const r = this.renderer;
    if (this.lost) return;
    // Цвет и тон входят в ключ шейдера, поэтому собираем при том же виде буфера, что и в игре.
    const like = this.tiny(this.target?.samples ?? 0); r.setRenderTarget(like); this.shades(root ?? this.scene);
    const done = root ? r.compileAsync(root, this.camera, this.scene) : r.compileAsync(this.scene, this.camera);
    r.setRenderTarget(null);
    await done;
    if (this.lost) return;
    const back: [Object3D, boolean, boolean][] = [];
    (root ?? this.scene).traverse((o) => { if ((o as { isLight?: boolean }).isLight) return; back.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
    const outside = root && !inside(root, this.scene);
    if (outside) this.world.add(root);
    this.place(0); this.lighting.key.shadow.needsUpdate = true;
    // Авто может опуститься до низкого качества, где сглаживания нет: это другой буфер и другая сборка.
    try { for (const t of !root && this.auto && like.samples ? [this.tiny(0), like] : [like]) { r.setRenderTarget(t); r.render(this.scene, this.camera); } } finally {
      r.setRenderTarget(null);
      if (outside) this.world.remove(root);
      for (const [o, v, f] of back) { o.visible = v; o.frustumCulled = f; }
    }
  }

  private tick = (now: number): void => {
    this.raf = requestAnimationFrame(this.tick);
    const gap = this.last ? now - this.last : 1000 / 60;
    // Экран на 120 Гц: рисуем через раз. Ровные 60 и холодный айпад лучше.
    if (gap < 10.5) return;
    this.last = now;
    this.gpu.peek();
    const t = performance.now(), dt = gap / 1000;
    try { this.frame(Math.min(dt, MAX_DT)); this.torn = 0; } catch (x) { this.torn++; throw x; }
    const js = performance.now() - t, s = this.stats;
    s.js += (js - s.js) * 0.05;
    if (gap < 250) s.frame += (gap - s.frame) * 0.05;
    if (this.pinned && !this._auto) return;
    const g = this.gpu; g.mark();
    if (g.fresh) { g.fresh = false; if (g.hi - g.lo < 6) s.gpu += (g.hi - s.gpu) * 0.2; this.governor.gpu(g.lo / 1000, g.hi / 1000); }
    const wish = this.governor.push(dt, js / 1000);
    if (wish === 'none') return;
    if (wish === 'scale') this.resized = true;
    else if (this._auto) { const top = ORDER.indexOf(this.ceil), i = ORDER.indexOf(this.level) + (wish === 'lower' ? -1 : 1); if (i >= 0 && i <= top) this.setLevel(ORDER[i]!); }
  };

  frame(dt: number): void {
    this.time += dt;
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i]!;
      if (!e.ready || e.gone) continue;
      // Одна сломанная система не гасит игру; говорим о ней раз в пять секунд.
      try { e.s.update(dt, this); } catch (x) { if (this.time > e.mute) { e.mute = this.time + 5; console.error('система упала в кадре', x); } }
    }
    const t = performance.now();
    this.place(dt);
    this.stats.own += (performance.now() - t - this.stats.own) * 0.05;
    // Карту уже отняли, а событие ещё в очереди: кадр на мёртвой карте может занять полсекунды, и экран со словами всё это время не виден.
    if (this.lost || this.renderer.getContext().isContextLost()) return;
    this.draw(dt);
    this.focus.setFromMatrixPosition(this.camera.matrixWorld).add(this.origin);
  }

  private draw(dt: number): void {
    if (this.resized) this.fit();
    const r = this.renderer, post = this.post ?? this.plain;
    if (post !== this.seen) { this.seen = post; this.shapeChanged = true; this.build(); }
    if (this.shapeChanged) { this.shapeChanged = false; post.resize?.(this.shape, this); }
    r.info.reset();
    r.setRenderTarget(this.target); r.render(this.scene, this.camera);
    post.render(this.shape, this, dt);
    if (this.running && !this.lost) { const now = performance.now(); r.state.bindFramebuffer(r.getContext().FRAMEBUFFER, null); if (this.sight.look(now)) this.redo(now); }
    const s = this.stats, i = r.info;
    s.calls = i.render.calls; s.tris = i.render.triangles; s.programs = i.programs?.length ?? 0; s.mb = this.mem.mb;
  }

  /** Всё, что движок ставит в сцену перед отрисовкой. */
  private place(dt: number): void {
    const { mood: m, origin: o, camera: c } = this;
    c.updateWorldMatrix(true, false);
    const cx = c.matrixWorld.elements[12]!, cz = c.matrixWorld.elements[14]!;
    if (Math.abs(cx) > CELL || Math.abs(cz) > CELL) {
      const dx = Math.round(cx / CELL) * CELL, dz = Math.round(cz / CELL) * CELL;
      o.x += dx; o.z += dz; this.world.position.set(-o.x, 0, -o.z); this.lighting.shift(dx, dz);
      // Горы место уже посчитало в старых осях, а рисуем в новых.
      for (const u of [shared.uCaveA, shared.uCaveB]) { u.value.x -= dx; u.value.y -= dz; } shared.uCaveGlow.value.x -= dx; shared.uCaveGlow.value.z -= dz;
    }
    this.scene.updateMatrixWorld();
    shared.uTime.value = this.time; shared.uNight.value = this.night; shared.uOrigin.value.copy(o);
    for (let i = 0; i < 6; i++) { const w = this.walkers[i]!; shared.uWalkers.value[i]!.set(w.x - o.x, w.y, w.z - o.z, w.w); }
    let lit = 0; for (const w of this.marks) if (w.r > 0) { markU.uMarkAt.value[lit]!.set(w.at.x - o.x, w.at.y, w.at.z - o.z, 1 / w.r); markU.uMarkGlow.value[lit]!.copy(w.glow); markU.uMarkShake.value[lit++]!.copy(w.shake); }
    if (lit || markU.uMarkInfo.value.x) for (let i = lit; i < MARKS; i++) { markU.uMarkGlow.value[i]!.set(0, 0, 0, 0); markU.uMarkShake.value[i]!.set(0, 0, 0); } markU.uMarkInfo.value.x = lit;
    this.lighting.clear = this.clear; this.lighting.update(dt, c, o, this.time, m);
    const thick = (0.4 + this.fog * 1.7) * (1 - 0.35 * this.clear), g = fogU.uFogShape.value, y = c.matrixWorld.elements[13]! - 1.6;
    // Слой тумана плавно едет за землёй под ногами, а не прыгает на кочках.
    g.set(dt === 0 || !(Math.abs(y - g.x) <= 20) ? y : g.x + (y - g.x) * Math.min(1, dt * 1.5), 1 / Math.max(0.5, m.fogHeight), m.fogLow * thick, m.fogAll * thick);
    litU.uHands.value.x = Math.tan((c.fov * Math.PI) / 360) / Math.tan((HANDS_FOV * Math.PI) / 360);
    const back = this.scene.background as Color | null;
    if (back?.isColor) back.copy(shared.uFogHigh.value);
  }

  private fit(): void {
    this.resized = false;
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight), l = LEVEL[this.level];
    const top = this.pinned || Math.min(devicePixelRatio || 1, density(this.level, this.device)), dpr = this.pinned || Math.max(Math.min(top, 0.75), top * this.governor.scale);
    // Экран держим по потолку этого запуска: на ходу canvas не меняется и не мигает.
    const full = this.pinned || Math.min(devicePixelRatio || 1, density(this.ceil, this.device)), f = this.shape, r = this.renderer;
    const ow = Math.round(w * full), oh = Math.round(h * full), tw = Math.max(1, Math.round(w * dpr)), th = Math.max(1, Math.round(h * dpr));
    if (f.outWidth !== ow || f.outHeight !== oh) { r.setPixelRatio(1); r.setSize(ow, oh, false); f.outWidth = ow; f.outHeight = oh; this.shapeChanged = true; }
    if (this.camera.aspect !== w / h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    this.stats.dpr = dpr;
    const samples = l.samples;
    if (f.width !== tw || f.height !== th || this.target?.samples !== samples) { f.width = tw; f.height = th; this.build(samples); }
  }

  private build(samples = this.target?.samples ?? 0): void {
    const f = this.shape, deep = !!(this.post ?? this.plain).depth, t = this.target;
    if (t && t.samples === samples && !!t.depthTexture === deep) { if (t.width !== f.width || t.height !== f.height) t.setSize(f.width, f.height); }
    else {
      t?.depthTexture?.dispose(); t?.dispose();
      this.target = new WebGLRenderTarget(f.width, f.height, { ...this.hdr(), samples, resolveDepthBuffer: deep });
      if (deep) this.target.depthTexture = new DepthTexture(f.width, f.height, UnsignedIntType);
    }
    // Точный счёт идёт через WebGL2-перехват (this.mem); memory.buf не прибавляем, чтобы не считать дважды.
    memory.buf = 0;
    f.color = this.target!.texture; f.depth = this.target!.depthTexture; this.shapeChanged = true;
  }

  private hdr() { return this.packed ? { format: RGBFormat, type: UnsignedInt101111Type } as const : { format: RGBAFormat, type: HalfFloatType } as const; }

  private visible = (): void => {
    const on = this.running && !document.hidden;
    if (on && this.lost) this.doom(3000); // потерян в фоне: вернётся сам или перезагрузимся
    if (on && !this.raf) { this.last = 0; this.resized = true; this.governor.reset(); this.raf = requestAnimationFrame(this.tick); }
    else if (!on && this.raf) { cancelAnimationFrame(this.raf); this.raf = 0; }
  };
  private lose = (e: Event): void => {
    e.preventDefault(); this.lost = true; this.gpu.drop(); this.sight.drop();
    this.doom(18e3); // Chromium возвращает карту и через пять секунд; раньше человеку дают кнопку (game/blind.ts)
  };
  private doom(ms: number): void { clearTimeout(this.lostTimer); this.lostTimer = window.setTimeout(() => { if (this.lost && !document.hidden) this.onLost?.(); }, ms); }
  /** Кадры идут, а холст пуст. Сами отбираем у страницы видеокарту и тут же возвращаем: всё собирается заново тем же путём, что после настоящей потери. Не помогло за минуту — страница. */
  private redo(now: number): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext, ext = gl.getExtension('WEBGL_lose_context'), again = now - this.redone < 60e3; this.redone = now; this.sight.drop();
    // Причина ещё не найдена: пишем, в каком виде застали карту.
    console.warn(`картинка сломалась: холст пуст, ${again || !ext ? 'обновляю страницу' : 'собираю заново'}. Ошибка ${gl.getError()}, цвет ${gl.getParameter(gl.COLOR_WRITEMASK)}, область ${gl.getParameter(gl.VIEWPORT)}, ножницы ${gl.getParameter(gl.SCISSOR_TEST)}, вызовов ${this.renderer.info.render.calls}, программ ${this.stats.programs}`);
    if (again || !ext) { this.onLost?.(); return; }
    ext.loseContext(); setTimeout(() => ext.restoreContext(), 300);
  }
  private regain = (): void => {
    clearTimeout(this.lostTimer); this.lost = false; this.shaded.clear(); this.renderer.shadowMap.enabled = true; this.renderer.info.autoReset = false; this.lighting.regain();
    this.governor.reset(); this.shapeChanged = true;
    void this.warm().then(() => { if (!this.lost) this.onBack?.(); });
  };

  dispose(): void {
    this.stop(); this.observer.disconnect(); clearTimeout(this.lostTimer);
    this.canvas.removeEventListener('webglcontextlost', this.lose); this.canvas.removeEventListener('webglcontextrestored', this.regain);
    document.removeEventListener('visibilitychange', this.visible); removeEventListener('pageshow', this.visible);
    for (const e of this.entries.splice(0)) e.s.dispose?.();
    this.post?.dispose?.(); this.plain.dispose?.(); this.target?.depthTexture?.dispose(); this.target?.dispose(); for (const t of this.warmTargets.values()) { t.depthTexture?.dispose(); t.dispose(); }
    this.lighting.dispose(); this.renderer.dispose();
  }
}

function inside(o: Object3D, top: Object3D): boolean { for (let p: Object3D | null = o; p; p = p.parent) if (p === top) return true; return false; }

/** Умеет ли видеокарта рисовать в R11G11B10 со сглаживанием. */
function packs(gl: WebGL2RenderingContext): boolean {
  if (!gl.getExtension('EXT_color_buffer_float')) return false;
  const n = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.R11F_G11F_B10F, gl.SAMPLES) as Int32Array | null;
  if (!n || !Array.from(n).some((v) => v >= 2)) return false;
  const t = gl.createTexture(), f = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R11F_G11F_B10F, 4, 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); gl.deleteFramebuffer(f); gl.deleteTexture(t);
  return ok;
}
