/**
 * Сколько видеопамяти занято и чем. Считаем там, где её просят: на вызовах WebGL, поэтому не теряется ничего,
 * даже текстура, о которой знает один шейдер. Чья она — по обходу сцены и по подписи own().
 */
import type { BufferGeometry, Material, Mesh, Object3D, Texture, WebGLRenderer } from 'three';
import { memory as counter } from './memory.ts';

export const LIMIT_MB = 250;
export type Kind = 'текстуры' | 'буферы кадра' | 'геометрия' | 'экран';
export interface MemoryReport { mb: number; over: boolean; kinds: Record<Kind, number>; owners: { owner: string; mb: number; textures: { name: string; mb: number; size: string }[] }[] }
export interface Memory {
  /** Всего МБ прямо сейчас. Дёшево, можно каждый кадр. */
  readonly mb: number;
  /** Подписать текстуру: чья она и откуда. */
  own(t: Texture, owner: string, name?: string): void;
  /** Полный разбор: roots — корни сцены, первый уровень детей даёт имена владельцев. Дорого, по запросу. */
  report(...roots: Object3D[]): MemoryReport;
  bytes(t: Texture): number;
}

/** Байт на блок и размер блока; для несжатых блок 1×1. */
export function formatSize(f: number): [bytes: number, w: number, h: number] {
  const ASTC = [[4, 4], [5, 4], [5, 5], [6, 5], [6, 6], [8, 5], [8, 6], [8, 8], [10, 5], [10, 6], [10, 8], [10, 10], [12, 10], [12, 12]];
  const a = f >= 0x93b0 && f <= 0x93bd ? f - 0x93b0 : f >= 0x93d0 && f <= 0x93dd ? f - 0x93d0 : -1;
  if (a >= 0) return [16, ASTC[a]![0]!, ASTC[a]![1]!];
  switch (f) {
    case 0x8e8c: case 0x8e8d: case 0x8e8e: case 0x8e8f: case 0x9278: case 0x9279: case 0x9272: case 0x9273: case 0x83f2: case 0x83f3: case 0x8c4e: case 0x8c4f: case 0x8dbd: case 0x8dbe: return [16, 4, 4];
    case 0x9274: case 0x9275: case 0x9276: case 0x9277: case 0x9270: case 0x9271: case 0x83f0: case 0x83f1: case 0x8c4c: case 0x8c4d: case 0x8d64: case 0x8dbb: case 0x8dbc: return [8, 4, 4];
    case 0x8229: case 0x8f94: case 0x8231: case 0x8232: case 0x1903: case 0x1906: case 0x1909: return [1, 1, 1]; // R8…
    case 0x822b: case 0x8f95: case 0x822d: case 0x8233: case 0x8234: case 0x8d62: case 0x8056: case 0x8057: case 0x81a5: case 0x190a: return [2, 1, 1]; // RG8, R16F, RGB565, D16…
    case 0x881a: case 0x8d76: case 0x8d88: case 0x8230: case 0x823b: case 0x823c: case 0x8cad: return [8, 1, 1]; // RGBA16F, RG32F, D32F_S8
    case 0x8814: case 0x8d70: case 0x8d82: return [16, 1, 1]; // RGBA32F
    case 0x881b: return [8, 1, 1]; // RGB16F хранится как RGBA16F
    case 0x8815: return [16, 1, 1];
    default: return [4, 1, 1]; // RGBA8, sRGB8, RGB8 (выравнивается до четырёх), RG16F, R32F, R11G11B10, RGB10A2, D24, D24S8, D32F
  }
}
const imageBytes = (f: number, w: number, h: number, d = 1) => { const [b, x, y] = formatSize(f); return Math.ceil(w / x) * Math.ceil(h / y) * b * d; };
const chainBytes = (f: number, levels: number, w: number, h: number, d = 1, volume = false) => { let s = 0; for (let l = 0; l < levels; l++) s += imageBytes(f, Math.max(1, w >> l), Math.max(1, h >> l), volume ? Math.max(1, d >> l) : d); return s; };

interface Rec { bytes: number; kind: Kind; w: number; h: number; d: number; f?: number; levels?: Map<string, number> }
const MB = 1 / 1048576, known = new WeakMap<object, Memory>();

/** Один учёт на рисовальщик. Звать сразу после new WebGLRenderer. */
export function trackMemory(renderer: WebGLRenderer): Memory {
  const gl = renderer.getContext() as WebGL2RenderingContext, was = known.get(gl); if (was) return was;
  const rec = new Map<object, Rec>(), names = new WeakMap<Texture, { owner: string; name: string }>(); let total = 0;
  const set = (o: object | null, r: Rec) => { if (!o) return; total += r.bytes - (rec.get(o)?.bytes ?? 0); rec.set(o, r); };
  const drop = (o: object | null) => { const r = o && rec.get(o); if (r) { total -= r.bytes; rec.delete(o); } };
  const bound = (t: number): WebGLTexture | null => gl.getParameter(t === gl.TEXTURE_2D ? gl.TEXTURE_BINDING_2D : t === gl.TEXTURE_2D_ARRAY ? gl.TEXTURE_BINDING_2D_ARRAY : t === gl.TEXTURE_3D ? gl.TEXTURE_BINDING_3D : gl.TEXTURE_BINDING_CUBE_MAP) as WebGLTexture | null;
  /** Вклиниться после вызова. Обычные кадры этих вызовов не делают, цены в кадре нет. */
  const after = (name: string, f: (...a: number[]) => void) => { const g = gl as unknown as Record<string, (...a: unknown[]) => unknown>, old = g[name]!; g[name] = function (...a: unknown[]) { const r = old.apply(gl, a); f(...(a as number[])); return r; }; };
  const face = (t: number) => t >= gl.TEXTURE_CUBE_MAP_POSITIVE_X && t <= gl.TEXTURE_CUBE_MAP_NEGATIVE_Z;
  const level = (t: number, l: number, f: number, w: number, h: number, d: number) => {
    const o = bound(t); if (!o) return; const r = rec.get(o) ?? { bytes: 0, kind: 'текстуры' as Kind, w, h, d }, m = (r.levels ??= new Map());
    m.set(`${face(t) ? t : 0}:${l}`, imageBytes(f, w, h, d)); let s = 0; for (const b of m.values()) s += b; set(o, { ...r, bytes: s, levels: m, ...(l ? {} : { w, h, d, f }) });
  };
  after('texStorage2D', (t, n, f, w, h) => set(bound(t!), { bytes: chainBytes(f!, n!, w!, h!) * (t === gl.TEXTURE_CUBE_MAP ? 6 : 1), kind: 'текстуры', w: w!, h: h!, d: 1 }));
  after('texStorage3D', (t, n, f, w, h, d) => set(bound(t!), { bytes: chainBytes(f!, n!, w!, h!, d!, t === gl.TEXTURE_3D), kind: 'текстуры', w: w!, h: h!, d: d! }));
  after('texImage2D', (...a) => { if (a.length >= 9) level(a[0]!, a[1]!, a[2]!, a[3]!, a[4]!, 1); else { const i = a[5] as unknown as { width?: number; height?: number }; level(a[0]!, a[1]!, a[2]!, i?.width ?? 0, i?.height ?? 0, 1); } });
  after('texImage3D', (t, l, f, w, h, d) => level(t!, l!, f!, w!, h!, d!));
  after('compressedTexImage2D', (t, l, f, w, h) => level(t!, l!, f!, w!, h!, 1));
  after('compressedTexImage3D', (t, l, f, w, h, d) => level(t!, l!, f!, w!, h!, d!));
  // Мипы, которые дорисовала сама видеокарта: у целей рендера и картинок без texStorage это ещё треть.
  after('generateMipmap', (t) => { const o = bound(t!), r = o && rec.get(o); if (!r?.levels || r.f === undefined) return; const n = Math.floor(Math.log2(Math.max(r.w, r.h, 1))) + 1, b = chainBytes(r.f, n, r.w, r.h, r.d, t === gl.TEXTURE_3D) * (t === gl.TEXTURE_CUBE_MAP ? 6 : 1); if (b !== r.bytes) set(o, { ...r, bytes: b }); });
  after('deleteTexture', (o) => drop(o as unknown as object));
  after('renderbufferStorage', (_, f, w, h) => set(gl.getParameter(gl.RENDERBUFFER_BINDING) as object, { bytes: imageBytes(f!, w!, h!), kind: 'буферы кадра', w: w!, h: h!, d: 1 }));
  after('renderbufferStorageMultisample', (_, s, f, w, h) => set(gl.getParameter(gl.RENDERBUFFER_BINDING) as object, { bytes: imageBytes(f!, w!, h!) * Math.max(1, s!), kind: 'буферы кадра', w: w!, h: h!, d: 1 }));
  after('deleteRenderbuffer', (o) => drop(o as unknown as object));
  after('framebufferTexture2D', (_t, _a, _x, o) => { const r = o && rec.get(o as unknown as object); if (r) r.kind = 'буферы кадра'; });
  after('framebufferTextureLayer', (_t, _a, o) => { const r = o && rec.get(o as unknown as object); if (r) r.kind = 'буферы кадра'; });
  after('bufferData', (t, d) => {
    const q = t === gl.ARRAY_BUFFER ? gl.ARRAY_BUFFER_BINDING : t === gl.ELEMENT_ARRAY_BUFFER ? gl.ELEMENT_ARRAY_BUFFER_BINDING : t === gl.UNIFORM_BUFFER ? gl.UNIFORM_BUFFER_BINDING : 0; if (!q) return;
    set(gl.getParameter(q) as object, { bytes: typeof d === 'number' ? d : ((d as unknown as ArrayBufferView | null)?.byteLength ?? 0), kind: 'геометрия', w: 0, h: 0, d: 0 });
  });
  after('deleteBuffer', (o) => drop(o as unknown as object));
  // Потеря контекста забирает всё разом, three потом создаст заново.
  gl.canvas.addEventListener('webglcontextlost', () => { rec.clear(); total = 0; });

  const screenBytes = () => gl.drawingBufferWidth * gl.drawingBufferHeight * 4 * 3; // три кадра в очереди показа
  const props = renderer.properties as unknown as { get(o: object): { __webglTexture?: WebGLTexture } };
  const recOf = (t: Texture) => { const o = props.get(t).__webglTexture; return o ? rec.get(o) : undefined; };
  const memory: Memory = {
    get mb() { return (total + screenBytes()) * MB; },
    own(t, owner, name) { names.set(t, { owner, name: name ?? names.get(t)?.name ?? t.name }); },
    bytes: (t) => recOf(t)?.bytes ?? 0,
    report(...roots) {
      const kinds: Record<Kind, number> = { 'текстуры': 0, 'буферы кадра': 0, 'геометрия': 0, 'экран': screenBytes() * MB };
      for (const r of rec.values()) kinds[r.kind] += r.bytes * MB;
      const own = new Map<string, { mb: number; textures: Map<Rec, { name: string; mb: number; size: string }> }>(), seen = new Set<Rec>(), geo = new Set<object>(); let tex = 0;
      const at = (n: string) => own.get(n) ?? own.set(n, { mb: 0, textures: new Map() }).get(n)!;
      const take = (t: Texture, who: string) => {
        const r = recOf(t); if (!r || seen.has(r) || r.kind !== 'текстуры') return; seen.add(r); const sign = names.get(t), o = at(sign?.owner ?? who), mb = r.bytes * MB;
        o.mb += mb; tex += mb; o.textures.set(r, { name: sign?.name || t.name || 'без имени', mb, size: `${r.w}×${r.h}${r.d > 1 ? `×${r.d}` : ''}` });
      };
      const material = (m: Material, who: string) => {
        for (const v of Object.values(m)) if ((v as Texture | null)?.isTexture) take(v as Texture, who);
        const u = (m as unknown as { uniforms?: Record<string, { value: unknown }> }).uniforms, u2 = (props.get(m) as { uniforms?: Record<string, { value: unknown }> }).uniforms;
        for (const s of [u, u2]) if (s) for (const x of Object.values(s)) if ((x?.value as Texture | null)?.isTexture) take(x.value as Texture, who);
      };
      const geometry = (g: BufferGeometry, who: string) => { for (const a of [...Object.values(g.attributes), g.index]) { const d = a && ('data' in a ? a.data : a); if (d && !geo.has(d)) { geo.add(d); at(who).mb += d.array.byteLength * MB; } } };
      const walk = (o: Object3D, who: string) => {
        const m = o as Mesh; if (m.geometry) geometry(m.geometry, who); if (m.material) for (const x of Array.isArray(m.material) ? m.material : [m.material]) material(x, who);
        for (const c of o.children) walk(c, who);
      };
      for (const r of roots) for (const c of r.children) if (!roots.includes(c)) walk(c, c.name || c.type);
      if (kinds['текстуры'] - tex > 0.01) at('без хозяина').mb += kinds['текстуры'] - tex;
      const mb = memory.mb;
      return { mb, over: mb > LIMIT_MB, kinds, owners: [...own].map(([owner, v]) => ({ owner, mb: v.mb, textures: [...v.textures.values()].sort((a, b) => b.mb - a.mb) })).sort((a, b) => b.mb - a.mb) };
    },
  };
  // engine.stats.mb = tex + buf: оценку буферов движка вычитаем, и в сумме выходит точный счёт.
  Object.defineProperty(counter, 'tex', { configurable: true, get: () => total + screenBytes() - counter.buf, set: () => {} });
  known.set(gl, memory); return memory;
}
