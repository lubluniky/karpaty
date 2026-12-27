/**
 * Текстуры KTX2: очередь с приоритетами, распаковка Basis в воркере под формат видеокарты, выгрузка порциями, счёт владельцев.
 *   const tx = textures(engine.renderer), g = tx.load('ground/color', { owner: 'земля', flat: ['#34382a', …] });
 *   material.uniforms.tGround = g;         // у Tex есть value: сперва ровный цвет, потом скан, шейдер тот же
 *   g.release();                           // кусок мира ушёл
 * Крутится сам, пока есть что везти. Счёт памяти уходит в engine.stats.mb. Наборы собирает tools/tex/pack.mjs, веса — docs/textures.md.
 */
import {
  CompressedArrayTexture, CompressedTexture, DataArrayTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, Loader, NoColorSpace, RepeatWrapping, RGBAFormat, RGBA_BPTC_Format, RGBA_ETC2_EAC_Format, RGB_ETC2_Format,
  SRGBColorSpace, UnsignedByteType, type CompressedPixelFormat, type Material, type Texture, type WebGLRenderer,
} from 'three';
import { trackMemory, type Memory } from './vram.ts';

export interface TexOptions {
  /** Чьё это: «земля», «лес». По этому имени текстура видна в отчёте о памяти. */
  owner: string;
  /** Больше — раньше. Можно менять на ходу. 100 — без неё не начинаем, 0 — обычная, −10 — следующая глава. */
  priority?: number;
  /** Ровный цвет, пока едет скан: один на все слои или по слою. Для нормалей и масок [r, g, b, a] 0–255. */
  flat?: (string | number[])[];
  /** Обязательно, если это массив: по нему заглушка получает тот же вид, и шейдер не пересобирается. */
  layers?: number;
  anisotropy?: number;
}
export interface Tex {
  /** Что класть в униформу. Меняется один раз, когда скан целиком в видеокарте. */
  readonly value: Texture;
  priority: number;
  /** true — скан на месте; false — отпустили раньше или не доехал (тогда остаётся ровный цвет). */
  readonly ready: Promise<boolean>;
  readonly loaded: boolean;
  /** Держать поле обычного материала в курсе замены: g.bind(m, 'map'). */
  bind(m: Material, key: string): Tex;
  /** То же для готовой униформы { value }. */
  follow(u: { value: Texture }): Tex;
  /** Больше не нужна. Последний владелец отпустил — уходит в запас, а при нехватке места из видеокарты. */
  release(): void;
}
export interface Textures {
  load(path: string, o: TexOptions): Tex;
  /** Байт за кадр в видеокарту, по одному слою за раз. */
  portion: number;
  readonly memory: Memory;
  /** Сколько ещё едет и во что распаковываем. */
  readonly pending: number; readonly format: string;
  /** Ждать, пока приедет всё, что просили. Нужно тем, кто снимает картинку с текстур: после потери контекста они едут заново. */
  idle(): Promise<void>;
  /** Самая долгая порция выгрузки, мс, и сколько байт приехало по сети. */
  readonly stats: { worst: number; portions: number; net: number; transcode: number };
  dispose(): void;
}

export type Target = 'astc' | 'bc7' | 'etc2' | 'rgba';
interface Mip { data: Uint8Array | null; width: number; height: number }
interface Unpacked { mips: Mip[]; width: number; height: number; layers: number; srgb: boolean; target: Target; block: [number, number]; alpha: boolean; ms: number }
interface Job { at: string; path: string; owners: Tex1[]; texture: Texture | null; stage: 'ждёт' | 'едет' | 'выгрузка' | 'готова' | 'сбой'; abort: AbortController | null; data: Unpacked | null; layer: number; idle: number; bytes: number }

/** Запас отпущенных текстур: вернулись в тот же кусок — не качаем заново. */
const SPARE = 24 * 1048576, NET = 4, RETRY = [600, 2500];

/** В какой вид распаковывать. Mesa на Linux показывает ASTC и ETC2, но разжимает их процессором, поэтому там BC7. */
export function pickTarget(has: (ext: string) => boolean, linux: boolean, ask?: string | null): Target {
  const can: Record<Target, boolean> = { astc: has('WEBGL_compressed_texture_astc'), bc7: has('EXT_texture_compression_bptc'), etc2: has('WEBGL_compressed_texture_etc'), rgba: true };
  if (ask && can[ask as Target]) return ask as Target;
  return linux && can.bc7 ? 'bc7' : can.astc ? 'astc' : can.bc7 ? 'bc7' : can.etc2 ? 'etc2' : 'rgba';
}
/** Номер формата three: RGBA_ASTC_4x4_Format = 37808 и дальше по порядку. */
export function astcFormat(w: number, h: number): number {
  const i = ['4x4', '5x4', '5x5', '6x5', '6x6', '8x5', '8x6', '8x8', '10x5', '10x6', '10x8', '10x10', '12x10', '12x12'].indexOf(`${w}x${h}`); if (i < 0) throw new Error(`нет ASTC ${w}x${h}`); return 37808 + i;
}

/** Живёт в воркере. Своими силами: только BASIS из assets/basis/basis_transcoder.js. */
export function workerMain(): void {
  const w = globalThis as unknown as { BASIS(o: object): Promise<any>; onmessage: unknown; postMessage(m: unknown, t?: Transferable[]): void }; let mod: Promise<any>; // eslint-disable-line
  w.onmessage = async (e: MessageEvent) => {
    const { wasm, id, file, target } = e.data as { wasm?: ArrayBuffer; id: number; file: ArrayBuffer; target: string };
    if (wasm) { mod = w.BASIS({ wasmBinary: wasm }).then((m) => { m.initializeBasis(); return m; }); return; }
    let k: any; // eslint-disable-line
    try {
      const m = await mod, F = m.transcoder_texture_format, t0 = performance.now(); k = new m.KTX2File(new Uint8Array(file));
      if (!k.isValid() || !k.startTranscoding()) throw new Error('файл не читается');
      const bw = k.getBlockWidth(), bh = k.getBlockHeight(), alpha = !!k.getHasAlpha(), etc1s = k.isETC1S(), layers = k.getLayers(), n = Math.max(1, layers);
      const to = etc1s && !alpha && target === 'astc' ? 'etc2' : target;
      // Функции ждут номер: объект перечисления молча превращается в 0, то есть в ETC1.
      const name = to === 'astc' ? (bw === 4 && bh === 4 ? 'cTFASTC_4x4_RGBA' : `cTFASTC_LDR_${bw}x${bh}_RGBA`) : to === 'bc7' ? 'cTFBC7_RGBA' : to === 'etc2' ? (alpha ? 'cTFETC2_RGBA' : 'cTFETC1_RGB') : 'cTFRGBA32', f = F[name]?.value as number; if (typeof f !== 'number') throw new Error(`распаковщик не знает ${name}`);
      const [fw, fh, fb] = to === 'rgba' ? [1, 1, 4] : [to === 'astc' ? bw : 4, to === 'astc' ? bh : 4, to === 'etc2' && !alpha ? 8 : 16], mips = [], send: ArrayBuffer[] = [];
      for (let l = 0; l < k.getLevels(); l++) {
        const size = k.getImageTranscodedSizeInBytes(l, 0, 0, f), data = new Uint8Array(size * n), i = k.getImageLevelInfo(l, 0, 0);
        if (size !== Math.ceil(i.origWidth / fw) * Math.ceil(i.origHeight / fh) * fb) throw new Error(`${name}: мип ${l} весит ${size}`);
        for (let a = 0; a < n; a++) if (!k.transcodeImageWithFlags(data.subarray(a * size, (a + 1) * size), l, a, 0, f, 0, -1, -1)) throw new Error(`слой ${a}, мип ${l}`);
        mips.push({ data, width: i.origWidth, height: i.origHeight }); send.push(data.buffer as ArrayBuffer);
      }
      w.postMessage({ id, data: { mips, width: k.getWidth(), height: k.getHeight(), layers, srgb: k.isSRGB(), target: to, block: [bw, bh], alpha, ms: performance.now() - t0 } }, send);
    } catch (x) { w.postMessage({ id, error: String(x) }); } finally { if (k) { k.close(); k.delete(); } }
  };
}

const MAX_WORKERS = 2, WORKER_IDLE_MS = 1500;
interface Slot { p: Promise<Worker>; busy: number }

class Unpacker {
  private code: Promise<{ js: string; wasm: ArrayBuffer }> | null = null;
  private readonly slots: (Slot | null)[];
  private n = 0; private active = 0;
  private readonly wait = new Map<number, { ok: (d: Unpacked) => void; no: (e: Error) => void; slot: Slot }>();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly base: string;
  constructor(base: string, limit = MAX_WORKERS) {
    this.base = base;
    this.slots = Array.from({ length: Math.max(1, Math.min(MAX_WORKERS, limit)) }, () => null);
  }
  private loadCode(): Promise<{ js: string; wasm: ArrayBuffer }> {
    return (this.code ??= (async () => {
      const get = async (f: string) => { const r = await fetch(`${this.base}basis/basis_transcoder.${f}`); if (!r.ok) throw new Error(`распаковщик: ${r.status}`); return r; };
      const [js, wasm] = await Promise.all([get('js').then((r) => r.text()), get('wasm').then((r) => r.arrayBuffer())]);
      return { js, wasm };
    })().catch((e) => { this.code = null; throw e; }));
  }
  private spawn(idx: number): Slot {
    const slot: Slot = { p: null as unknown as Promise<Worker>, busy: 0 };
    slot.p = this.loadCode().then(({ js, wasm }) => {
      // Воркер из строки: работает по http, без модулей и без разделяемой памяти.
      const url = URL.createObjectURL(new Blob([js, `\n;(${workerMain.toString()})();`], { type: 'text/javascript' })), w = new Worker(url);
      w.onmessage = (e: MessageEvent<{ id: number; data?: Unpacked; error?: string }>) => {
        const q = this.wait.get(e.data.id); if (!q) return;
        this.wait.delete(e.data.id); q.slot.busy = Math.max(0, q.slot.busy - 1); this.active = Math.max(0, this.active - 1);
        if (e.data.data) q.ok(e.data.data); else q.no(new Error(e.data.error));
        this.armIdle();
      };
      w.onerror = (e) => {
        if (this.slots[idx] === slot) this.slots[idx] = null;
        for (const [id, q] of [...this.wait]) if (q.slot === slot) { this.wait.delete(id); this.active = Math.max(0, this.active - 1); q.no(new Error(e.message || 'воркер упал')); }
        slot.busy = 0; w.terminate(); this.armIdle();
      };
      const copy = wasm.slice(0);
      w.postMessage({ wasm: copy }, [copy]); URL.revokeObjectURL(url);
      return w;
    }).catch((e) => { if (this.slots[idx] === slot) this.slots[idx] = null; throw e; });
    this.slots[idx] = slot;
    return slot;
  }
  private pick(): Slot {
    let best: Slot | null = null, empty = -1;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i];
      if (!s) { if (empty < 0) empty = i; continue; }
      if (s.busy === 0) return s;
      if (!best || s.busy < best.busy) best = s;
    }
    return empty >= 0 ? this.spawn(empty) : best!;
  }
  private armIdle(): void {
    if (this.active || this.idleTimer !== null) return;
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null;
      if (this.active) return;
      // Загрузка кончилась: закрываем воркеры и отдаём память WASM обратно системе (особенно важно для iPad).
      this.code = null;
      for (let i = 0; i < this.slots.length; i++) {
        const s = this.slots[i]; if (!s) continue;
        this.slots[i] = null;
        void s.p.then((w) => w.terminate(), () => {});
      }
    }, WORKER_IDLE_MS);
  }
  async run(file: ArrayBuffer, target: Target): Promise<Unpacked> {
    if (this.idleTimer !== null) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    const slot = this.pick();
    slot.busy++; this.active++;
    let w: Worker;
    try { w = await slot.p; } catch (e) { slot.busy = Math.max(0, slot.busy - 1); this.active = Math.max(0, this.active - 1); this.armIdle(); throw e; }
    const id = ++this.n;
    return new Promise((ok, no) => { this.wait.set(id, { ok, no, slot }); w.postMessage({ id, file, target }, [file]); });
  }
  close(): void {
    if (this.idleTimer !== null) { clearTimeout(this.idleTimer); this.idleTimer = null; }
    this.code = null; this.active = 0;
    for (let i = 0; i < this.slots.length; i++) {
      const s = this.slots[i]; if (!s) continue;
      this.slots[i] = null;
      void s.p.then((w) => w.terminate(), () => {});
    }
    for (const q of this.wait.values()) q.no(new Error('закрыто'));
    this.wait.clear();
  }
}

function setup(t: Texture, o: TexOptions, srgb: boolean): void {
  t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.anisotropy = o.anisotropy ?? 4; t.generateMipmaps = false;
}
function placeholder(o: TexOptions): Texture {
  const n = o.layers ?? 0, d = new Uint8Array(4 * Math.max(1, n)), flat = o.flat ?? ['#5a564e'];
  for (let i = 0; i < d.length / 4; i++) { const c = flat[Math.min(i, flat.length - 1)]!; d.set(typeof c === 'string' ? [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)).concat(255) : c, i * 4); }
  const t = n ? new DataArrayTexture(d, 1, 1, n) : new DataTexture(d, 1, 1); t.format = RGBAFormat; t.type = UnsignedByteType; setup(t, o, typeof flat[0] === 'string'); t.minFilter = LinearFilter; t.needsUpdate = true; return t;
}

function build(d: Unpacked): Texture {
  const f = (d.target === 'astc' ? astcFormat(...d.block) : d.target === 'bc7' ? RGBA_BPTC_Format : d.target === 'etc2' ? (d.alpha ? RGBA_ETC2_EAC_Format : RGB_ETC2_Format) : RGBAFormat) as CompressedPixelFormat;
  const t = d.layers ? new CompressedArrayTexture(d.mips as never, d.width, d.height, d.layers, f, UnsignedByteType) : new CompressedTexture(d.mips as never, d.width, d.height, f, UnsignedByteType);
  t.minFilter = d.mips.length > 1 ? LinearMipmapLinearFilter : LinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = false; t.colorSpace = d.srgb ? SRGBColorSpace : NoColorSpace; return t;
}

class Tex1 implements Tex {
  value: Texture; loaded = false; readonly ready: Promise<boolean>; settle!: (ok: boolean) => void; private readonly bound: [object, string][] = [];
  readonly job: Job; readonly o: TexOptions; readonly flat: Texture; priority: number; private readonly gone: (t: Tex1) => void;
  constructor(job: Job, o: TexOptions, gone: (t: Tex1) => void) { this.job = job; this.o = o; this.gone = gone; this.priority = o.priority ?? 0; this.value = this.flat = placeholder(o); this.ready = new Promise((r) => { this.settle = r; }); }
  show(t: Texture, ok: boolean): void { this.value = t; this.loaded = ok; for (const [m, k] of this.bound) (m as unknown as Record<string, Texture>)[k] = t; }
  bind(m: Material, key: string): Tex { this.bound.push([m, key]); (m as unknown as Record<string, Texture>)[key] = this.value; return this; }
  follow(u: { value: Texture }): Tex { this.bound.push([u, 'value']); u.value = this.value; return this; }
  release(): void { this.gone(this); }
}

class Manager implements Textures {
  portion = 1.5 * 1048576; readonly memory: Memory; readonly format: Target; private raf = 0; readonly stats = { worst: 0, portions: 0, net: 0, transcode: 0 };
  private readonly jobs = new Map<string, Job>(); private readonly unpacker: Unpacker; private clock = 0; private closed = false; private warned = 0;
  private readonly renderer: WebGLRenderer; private readonly base: string;
  constructor(renderer: WebGLRenderer, base: string) {
    this.renderer = renderer; this.base = base;
    this.memory = trackMemory(renderer);
    const askW = Number(typeof location !== 'undefined' ? new URLSearchParams(location.search).get('workers') : 0);
    this.unpacker = new Unpacker(base, askW || MAX_WORKERS);
    const linux = /Linux/.test(navigator.platform) && !/Android/.test(navigator.userAgent);
    this.format = pickTarget((e) => renderer.extensions.has(e), linux, new URLSearchParams(location.search).get('fmt'));
    renderer.domElement.addEventListener('webglcontextrestored', this.regain);
  }
  async idle(): Promise<void> { while (this.pending && !this.closed) await new Promise((ok) => setTimeout(ok, 50)); }
  get pending(): number { let n = 0; for (const j of this.jobs.values()) if (j.owners.length && j.stage !== 'готова' && j.stage !== 'сбой') n++; return n; }

  load(path: string, o: TexOptions): Tex {
    let j = this.jobs.get(path);
    if (!j) this.jobs.set(path, j = { at: `${this.base}textures/${path}.ktx2`, path, owners: [], texture: null, stage: 'ждёт', abort: null, data: null, layer: 0, idle: 0, bytes: 0 });
    if (j.stage === 'сбой') j.stage = 'ждёт';
    const t = new Tex1(j, o, this.gone); j.owners.push(t);
    if (j.stage === 'готова') { t.show(j.texture!, true); t.settle(true); this.sign(j); } else this.pump();
    return t;
  }
  /** Файл целиком, без очереди и порций: для GLTFLoader и карт света. */
  async direct(url: string): Promise<Texture> { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); const t = build(await this.unpacker.run(await r.arrayBuffer(), this.format)); t.name = url.split('/').pop()!; t.needsUpdate = true; return t; }
  private gone = (t: Tex1): void => {
    const j = t.job, i = j.owners.indexOf(t); if (i < 0) return;
    j.owners.splice(i, 1); t.settle(false); t.flat.dispose();
    if (j.owners.length) { this.sign(j); return; }
    j.idle = ++this.clock;
    // Недоехавшую бросаем сразу: сеть нужна тем, кто ближе.
    if (j.stage !== 'готова') this.forget(j); else this.trim();
  };
  private forget(j: Job): void { j.abort?.abort(); j.texture?.dispose(); j.texture = null; j.data = null; this.jobs.delete(j.path); this.pump(); }
  private trim(): void {
    const spare = [...this.jobs.values()].filter((j) => !j.owners.length).sort((a, b) => a.idle - b.idle); let s = spare.reduce((q, j) => q + j.bytes, 0);
    for (const j of spare) { if (s <= SPARE && !this.memoryTight()) break; s -= j.bytes; this.forget(j); }
  }
  private memoryTight(): boolean { return this.memory.mb > 235; }
  private rank(j: Job): number { let p = -Infinity; for (const t of j.owners) p = Math.max(p, t.priority); return p; }
  private best(stage: Job['stage']): Job | null { let b: Job | null = null; for (const j of this.jobs.values()) if (j.stage === stage && j.owners.length && (!b || this.rank(j) > this.rank(b))) b = j; return b; }

  private pump(): void {
    if (this.closed) return;
    let busy = 0; for (const j of this.jobs.values()) if (j.stage === 'едет') busy++;
    for (; busy < NET; busy++) { const j = this.best('ждёт'); if (!j) return; j.stage = 'едет'; void this.fetch(j); }
  }
  private async fetch(j: Job): Promise<void> {
    const a = j.abort = new AbortController(), alive = () => !this.closed && !a.signal.aborted && this.jobs.get(j.path) === j;
    for (let k = 0; ; k++) try {
      const r = await fetch(j.at, { signal: a.signal, priority: this.rank(j) > 0 ? 'high' : 'auto' } as RequestInit); if (!r.ok) throw new Error(`${r.status}`);
      const file = await r.arrayBuffer(); if (!alive()) return; this.stats.net += file.byteLength;
      const d = await this.unpacker.run(file, this.format); if (!alive()) return;
      this.stats.transcode += d.ms; j.data = d; j.layer = -1; j.stage = 'выгрузка'; this.wake(); this.pump(); return;
    } catch (e) {
      if (!alive()) return;
      if (k < RETRY.length) { await new Promise((ok) => setTimeout(ok, RETRY[k])); if (!alive()) return; continue; }
      console.error(`текстура ${j.path} не приехала`, e); j.stage = 'сбой'; for (const t of j.owners) t.settle(false); this.pump(); return;
    }
  }

  private wake(): void { if (!this.raf && !this.closed) this.raf = requestAnimationFrame(this.tick); }
  private tick = (): void => {
    this.raf = 0; if (this.closed || this.renderer.getContext().isContextLost()) return;
    for (let left = this.portion; left > 0;) { const j = this.best('выгрузка'); if (!j) break; const t0 = performance.now(); left -= this.step(j); const ms = performance.now() - t0; this.stats.portions++; if (ms > this.stats.worst) this.stats.worst = ms; }
    if (performance.now() > this.warned && this.memory.mb > 250) { this.warned = performance.now() + 30000; console.warn(`видеопамять ${this.memory.mb.toFixed(0)} МБ, потолок 250`); }
    if (this.best('выгрузка')) this.wake();
  };
  /** Одна порция: сперва место под всё, потом по слою со всеми мипами. Штатными средствами three. */
  private step(j: Job): number {
    const d = j.data!, n = Math.max(1, d.layers);
    if (!j.texture) {
      const o = j.owners[0]!.o, t = build(d);
      if (!!o.layers !== !!d.layers || (o.layers && o.layers !== d.layers)) console.error(`текстура ${j.path}: слоёв ${d.layers}, просили ${o.layers ?? 0}`);
      const min = t.minFilter; setup(t, o, d.srgb); t.minFilter = min; t.name = j.path; for (const x of j.owners) t.anisotropy = Math.max(t.anisotropy, x.o.anisotropy ?? 4);
      j.texture = t; j.bytes = d.mips.reduce((s, m) => s + m.data!.byteLength, 0);
      if (d.target === 'rgba') { t.needsUpdate = true; this.renderer.initTexture(t); this.done(j); return j.bytes; } // несжатое three по слоям не умеет, это запасной путь
      t.source.dataReady = false; t.needsUpdate = true; this.renderer.initTexture(t); t.source.dataReady = true; j.layer = 0; return 1;
    }
    const t = j.texture; if (d.layers) (t as CompressedArrayTexture).addLayerUpdate(j.layer);
    t.needsUpdate = true; this.renderer.initTexture(t);
    if (++j.layer >= n) this.done(j); return j.bytes / n;
  }
  private done(j: Job): void {
    const t = j.texture!; j.stage = 'готова'; j.data = null;
    // Копия в обычной памяти больше не нужна. После потери контекста качаем заново: regain().
    for (const m of t.mipmaps as unknown as Mip[]) m.data = null; t.source.dataReady = false;
    this.sign(j); for (const x of j.owners) { x.show(t, true); x.flat.dispose(); x.settle(true); }
    if (this.memoryTight()) this.trim();
  }
  private sign(j: Job): void { if (j.texture) this.memory.own(j.texture, [...new Set(j.owners.map((x) => x.o.owner))].join(' + '), j.path); }
  private regain = (): void => {
    for (const j of [...this.jobs.values()]) {
      if (!j.owners.length) { this.forget(j); continue; }
      j.texture?.dispose(); j.texture = null; if (j.stage === 'готова') j.stage = 'ждёт'; else if (j.stage === 'выгрузка') j.layer = -1;
      for (const x of j.owners) { x.flat.needsUpdate = true; x.show(x.flat, false); }
    }
    this.pump(); this.wake();
  };
  dispose(): void { this.closed = true; cancelAnimationFrame(this.raf); this.renderer.domElement.removeEventListener('webglcontextrestored', this.regain); for (const j of this.jobs.values()) { j.abort?.abort(); j.texture?.dispose(); for (const x of j.owners) { x.flat.dispose(); x.settle(false); } } this.jobs.clear(); this.unpacker.close(); all.delete(this.renderer); }
}

const all = new WeakMap<WebGLRenderer, Manager>();
/** Один загрузчик на рисовальщик: у всех частей общая очередь, запас и счёт памяти. */
export function textures(renderer: WebGLRenderer, base = '/assets/'): Textures { let m = all.get(renderer); if (!m) all.set(renderer, m = new Manager(renderer, base)); return m; }

/** Замена KTX2Loader из three: тот же распаковщик, что у textures(), и он знает XUASTC. new GLTFLoader().setKTX2Loader(ktx2(renderer) as never), await ktx2(renderer).loadAsync(url). */
export class Ktx2 extends Loader<Texture> {
  private readonly m: Manager;
  constructor(m: Manager) { super(); this.m = m; }
  override load(url: string, onLoad: (t: Texture) => void, _?: unknown, onError?: (e: unknown) => void): void { const at = this.path + url; this.manager.itemStart(at); this.m.direct(at).then((t) => { onLoad(t); this.manager.itemEnd(at); }, (e) => { this.manager.itemError(at); this.manager.itemEnd(at); if (onError) onError(e); else console.error(e); }); }
}
const loaders = new WeakMap<Manager, Ktx2>();
export function ktx2(renderer: WebGLRenderer): Ktx2 { const m = textures(renderer) as Manager; let l = loaders.get(m); if (!l) loaders.set(m, l = new Ktx2(m)); return l; }
