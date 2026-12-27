/**
 * Видеопамять по самим вызовам WebGL: считаем то, что выделено, а не то, о чём вспомнил загрузчик.
 * Ставится до создания движка. В горячем коде ничего не трогает: только выделения и удаления.
 * tools/qa берёт этот же файл и вставляет его в страницу, поэтому импортов здесь нет.
 */
export interface Vram { tex: number; buf: number; rb: number; readonly textures: number; readonly buffers: number; /** Все текстуры: объект WebGL, байты, первое выделение словами. */ list(): [unknown, number, string][] }

export function watchVram(): Vram {
  const P = WebGL2RenderingContext.prototype as unknown as Record<string, (...a: unknown[]) => unknown>, G = WebGL2RenderingContext;
  const said = new Map<unknown, string>(), out = { tex: 0, buf: 0, rb: 0, textures: 0, buffers: 0, list: (): [unknown, number, string][] => [...tex].map(([o, m]) => [o, [...m.values()].reduce((a, b) => a + b, 0), said.get(o) ?? '']) };
  // Байт на пиксель; чего нет в списке — 4.
  const BPP: Record<number, number> = { [G.R8]: 1, [G.RG8]: 2, [G.R16F]: 2, [G.RGB565]: 2, [G.DEPTH_COMPONENT16]: 2, [G.RG16F]: 4, [G.RGBA16F]: 8, [G.RGB16F]: 8, [G.RG32F]: 8, [G.RGBA32F]: 16, [G.RGB32F]: 16, [G.RGBA32UI]: 16, [G.RGBA32I]: 16, [G.DEPTH32F_STENCIL8]: 8, [G.LUMINANCE]: 1, [G.ALPHA]: 1 };
  // Сжатые: ширина и высота блока, байт в блоке. ASTC идёт подряд от 0x93B0 (и sRGB от 0x93D0).
  const ASTC = [[4, 4], [5, 4], [5, 5], [6, 5], [6, 6], [8, 5], [8, 6], [8, 8], [10, 5], [10, 6], [10, 8], [10, 10], [12, 10], [12, 12]];
  const block = (f: number): [number, number, number] | null => {
    const a = f >= 0x93d0 ? f - 0x93d0 : f - 0x93b0; if (a >= 0 && a < 14 && f >= 0x93b0) return [ASTC[a]![0]!, ASTC[a]![1]!, 16];
    if (f === 0x83f0 || f === 0x83f1 || f === 0x8c4c || f === 0x8c4d || f === 0x9270 || f === 0x9271 || (f >= 0x9274 && f <= 0x9277) || f === 0x8d64) return [4, 4, 8];
    if ((f >= 0x83f2 && f <= 0x83f3) || (f >= 0x8c4e && f <= 0x8c4f) || (f >= 0x8e8c && f <= 0x8e8f) || f === 0x9272 || f === 0x9273 || f === 0x9278 || f === 0x9279) return [4, 4, 16];
    return null;
  };
  const size = (f: number, w: number, h: number): number => { const b = block(f); return b ? Math.ceil(w / b[0]) * Math.ceil(h / b[1]) * b[2] : w * h * (BPP[f] ?? 4); };
  const chain = (f: number, w: number, h: number, levels: number, d = 1, flat = true): number => { let s = 0; for (let i = 0; i < levels; i++) { s += size(f, Math.max(1, w >> i), Math.max(1, h >> i)) * (flat ? d : Math.max(1, d >> i)); } return s; };

  const tex = new Map<unknown, Map<string, number>>(), one = new Map<unknown, number>();
  const bound = (gl: WebGL2RenderingContext, t: number): unknown => gl.getParameter(t === gl.TEXTURE_2D ? gl.TEXTURE_BINDING_2D : t === gl.TEXTURE_3D ? gl.TEXTURE_BINDING_3D : t === gl.TEXTURE_2D_ARRAY ? gl.TEXTURE_BINDING_2D_ARRAY : gl.TEXTURE_BINDING_CUBE_MAP);
  const put = (gl: WebGL2RenderingContext, t: number, key: string, n: number, what = ''): void => {
    const o = bound(gl, t); if (!o) return; let m = tex.get(o); if (!m) { tex.set(o, (m = new Map())); out.textures++; said.set(o, what); }
    out.tex += n - (m.get(key) ?? 0); m.set(key, n);
  };
  const wrap = (name: string, after: (gl: WebGL2RenderingContext, a: any[]) => void): void => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const old = P[name]!; P[name] = function (this: WebGL2RenderingContext, ...a: unknown[]) { const r = old.apply(this, a); try { after(this, a); } catch { /* учёт не должен ломать игру */ } return r; };
  };
  wrap('texStorage2D', (gl, [t, levels, f, w, h]) => put(gl, t, 'all', chain(f, w, h, levels) * (t === gl.TEXTURE_CUBE_MAP ? 6 : 1), `${w}×${h}, 0x${Number(f).toString(16)}, уровней ${levels}`));
  wrap('texStorage3D', (gl, [t, levels, f, w, h, d]) => put(gl, t, 'all', chain(f, w, h, levels, d, t !== gl.TEXTURE_3D), `${w}×${h}×${d}, 0x${Number(f).toString(16)}, уровней ${levels}`));
  wrap('texImage2D', (gl, a) => { const src = a.length < 9 ? a[5] : null, w = src ? src.videoWidth ?? src.naturalWidth ?? src.width : a[3], h = src ? src.videoHeight ?? src.naturalHeight ?? src.height : a[4]; const wide = (a.length < 9 ? a[4] : a[7]) === gl.HALF_FLOAT && a[2] === gl.RGBA ? 2 : 1; put(gl, a[0], `${a[0]}:${a[1]}`, size(a[2], w, h) * wide); });
  wrap('texImage3D', (gl, a) => put(gl, a[0], `${a[0]}:${a[1]}`, size(a[2], a[3], a[4]) * a[5]));
  wrap('compressedTexImage2D', (gl, a) => put(gl, a[0], `${a[0]}:${a[1]}`, size(a[2], a[3], a[4])));
  wrap('generateMipmap', (gl, [t]) => { const m = tex.get(bound(gl, t)); if (!m || m.has('all')) return; let base = 0; for (const [k, n] of m) if (k.endsWith(':0')) base += n; put(gl, t, 'mips', base / 3); });
  wrap('bufferData', (gl, [t, d]) => {
    const o = gl.getParameter(t === gl.ELEMENT_ARRAY_BUFFER ? gl.ELEMENT_ARRAY_BUFFER_BINDING : t === gl.UNIFORM_BUFFER ? gl.UNIFORM_BUFFER_BINDING : gl.ARRAY_BUFFER_BINDING); if (!o) return;
    const n = typeof d === 'number' ? d : (d?.byteLength ?? 0), was = one.get(o); if (was === undefined) out.buffers++; out.buf += n - (was ?? 0); one.set(o, n);
  });
  const rb = (gl: WebGL2RenderingContext, n: number): void => { const o = gl.getParameter(gl.RENDERBUFFER_BINDING); if (!o) return; out.rb += n - (one.get(o) ?? 0); one.set(o, n); };
  wrap('renderbufferStorage', (gl, [, f, w, h]) => rb(gl, size(f, w, h)));
  wrap('renderbufferStorageMultisample', (gl, [, s, f, w, h]) => rb(gl, size(f, w, h) * Math.max(1, s)));
  wrap('deleteTexture', (_gl, [o]) => { const m = tex.get(o); if (!m) return; for (const n of m.values()) out.tex -= n; tex.delete(o); out.textures--; said.delete(o); });
  wrap('deleteBuffer', (_gl, [o]) => { const n = one.get(o); if (n === undefined) return; out.buf -= n; out.buffers--; one.delete(o); });
  wrap('deleteRenderbuffer', (_gl, [o]) => { const n = one.get(o); if (n === undefined) return; out.rb -= n; one.delete(o); });
  return out;
}
