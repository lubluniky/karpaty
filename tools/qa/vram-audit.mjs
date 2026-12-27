// Exact WebGL2 VRAM profiler for the real game (index.html?fake=1&auto=1&spot=...) and K1 stand (sandbox/k1.html).
// Run on GPU box: tools/qa/gpu.sh neon --run "node tools/qa/vram-audit.mjs"
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';

const args = process.argv.slice(2);
const arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const dist = new URL('../../dist/', import.meta.url).pathname;
const outDir = join(new URL('../../', import.meta.url).pathname, arg('out', 'out/vram-audit'));
mkdirSync(outDir, { recursive: true });

const mime = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.ktx2': 'application/octet-stream',
  '.bin': 'application/octet-stream', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4',
};

const srv = createServer((req, res) => {
  if (req.url === '/favicon.ico') { res.writeHead(204).end(); return; }
  const f = join(dist, normalize(decodeURIComponent(req.url.split('?')[0])));
  if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404).end(); return; }
  res.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream', 'content-length': statSync(f).size });
  createReadStream(f).pipe(res);
}).listen(0, '127.0.0.1');
await new Promise((r) => srv.once('listening', r));
const baseUrl = `http://127.0.0.1:${srv.address().port}/`;

const HOOK_SCRIPT = () => {
  const G = WebGL2RenderingContext;
  const P = G.prototype;

  const FMT_NAME = {
    [G.R8]: 'R8', [G.RG8]: 'RG8', [G.RGB8]: 'RGB8', [G.RGBA8]: 'RGBA8',
    [G.SRGB8]: 'SRGB8', [G.SRGB8_ALPHA8]: 'SRGB8_ALPHA8',
    [G.R16F]: 'R16F', [G.RG16F]: 'RG16F', [G.RGB16F]: 'RGB16F', [G.RGBA16F]: 'RGBA16F',
    [G.R32F]: 'R32F', [G.RG32F]: 'RG32F', [G.RGB32F]: 'RGB32F', [G.RGBA32F]: 'RGBA32F',
    [G.R11F_G11F_B10F]: 'R11F_G11F_B10F', [G.RGB9_E5]: 'RGB9_E5',
    [G.RGB565]: 'RGB565', [G.RGBA4]: 'RGBA4', [G.RGB5_A1]: 'RGB5_A1', [G.RGB10_A2]: 'RGB10_A2',
    [G.DEPTH_COMPONENT16]: 'DEPTH_COMPONENT16', [G.DEPTH_COMPONENT24]: 'DEPTH_COMPONENT24',
    [G.DEPTH_COMPONENT32F]: 'DEPTH_COMPONENT32F', [G.DEPTH24_STENCIL8]: 'DEPTH24_STENCIL8',
    [G.DEPTH32F_STENCIL8]: 'DEPTH32F_STENCIL8', [G.DEPTH_COMPONENT]: 'DEPTH_COMPONENT',
    [G.DEPTH_STENCIL]: 'DEPTH_STENCIL', [G.RGBA]: 'RGBA', [G.RGB]: 'RGB', [G.RG]: 'RG', [G.RED]: 'RED',
    [G.LUMINANCE]: 'LUMINANCE', [G.ALPHA]: 'ALPHA', [G.LUMINANCE_ALPHA]: 'LUMINANCE_ALPHA',
    [G.RGBA32UI]: 'RGBA32UI', [G.RGBA32I]: 'RGBA32I', [G.RGBA16UI]: 'RGBA16UI', [G.RGBA8UI]: 'RGBA8UI',
    0x83f0: 'COMPRESSED_RGB_S3TC_DXT1', 0x83f1: 'COMPRESSED_RGBA_S3TC_DXT1',
    0x83f2: 'COMPRESSED_RGBA_S3TC_DXT3', 0x83f3: 'COMPRESSED_RGBA_S3TC_DXT5',
    0x8c4c: 'COMPRESSED_SRGB_S3TC_DXT1', 0x8c4d: 'COMPRESSED_SRGB_ALPHA_S3TC_DXT1',
    0x8c4e: 'COMPRESSED_SRGB_ALPHA_S3TC_DXT3', 0x8c4f: 'COMPRESSED_SRGB_ALPHA_S3TC_DXT5',
    0x8e8c: 'COMPRESSED_RGBA_BPTC_UNORM', 0x8e8d: 'COMPRESSED_SRGB_ALPHA_BPTC_UNORM',
    0x8e8e: 'COMPRESSED_RGB_BPTC_SIGNED_FLOAT', 0x8e8f: 'COMPRESSED_RGB_BPTC_UNSIGNED_FLOAT',
    0x9274: 'COMPRESSED_RGB8_ETC2', 0x9275: 'COMPRESSED_SRGB8_ETC2',
    0x9276: 'COMPRESSED_RGB8_PUNCHTHROUGH_ALPHA1_ETC2', 0x9277: 'COMPRESSED_SRGB8_PUNCHTHROUGH_ALPHA1_ETC2',
    0x9278: 'COMPRESSED_RGBA8_ETC2_EAC', 0x9279: 'COMPRESSED_SRGB8_ALPHA8_ETC2_EAC',
    0x93b0: 'COMPRESSED_RGBA_ASTC_4x4', 0x93d0: 'COMPRESSED_SRGB8_ALPHA8_ASTC_4x4',
    0x93b4: 'COMPRESSED_RGBA_ASTC_6x6', 0x93d4: 'COMPRESSED_SRGB8_ALPHA8_ASTC_6x6',
  };

  const BPP = {
    [G.R8]: 1, [G.RG8]: 2, [G.RGB8]: 4, [G.RGBA8]: 4, [G.SRGB8]: 4, [G.SRGB8_ALPHA8]: 4,
    [G.R16F]: 2, [G.RG16F]: 4, [G.RGB16F]: 8, [G.RGBA16F]: 8,
    [G.R32F]: 4, [G.RG32F]: 8, [G.RGB32F]: 16, [G.RGBA32F]: 16,
    [G.R11F_G11F_B10F]: 4, [G.RGB9_E5]: 4, [G.RGB10_A2]: 4,
    [G.RGB565]: 2, [G.RGBA4]: 2, [G.RGB5_A1]: 2,
    [G.DEPTH_COMPONENT16]: 2, [G.DEPTH_COMPONENT24]: 4, [G.DEPTH_COMPONENT32F]: 4,
    [G.DEPTH24_STENCIL8]: 4, [G.DEPTH32F_STENCIL8]: 8,
    [G.RGBA32UI]: 16, [G.RGBA32I]: 16, [G.LUMINANCE]: 1, [G.ALPHA]: 1, [G.LUMINANCE_ALPHA]: 2,
    [G.RED]: 1, [G.RG]: 2, [G.RGB]: 4, [G.RGBA]: 4,
  };

  const ASTC = [[4,4],[5,4],[5,5],[6,5],[6,6],[8,5],[8,6],[8,8],[10,5],[10,6],[10,8],[10,10],[12,10],[12,12]];
  const block = (f) => {
    const a = f >= 0x93d0 ? f - 0x93d0 : f - 0x93b0;
    if (a >= 0 && a < 14 && f >= 0x93b0) return [ASTC[a][0], ASTC[a][1], 16];
    if (f === 0x83f0 || f === 0x83f1 || f === 0x8c4c || f === 0x8c4d || f === 0x9270 || f === 0x9271 || (f >= 0x9274 && f <= 0x9277) || f === 0x8d64) return [4, 4, 8];
    if ((f >= 0x83f2 && f <= 0x83f3) || (f >= 0x8c4e && f <= 0x8c4f) || (f >= 0x8e8c && f <= 0x8e8f) || f === 0x9272 || f === 0x9273 || f === 0x9278 || f === 0x9279) return [4, 4, 16];
    return null;
  };
  const fmtName = (f) => FMT_NAME[f] ?? `0x${f.toString(16)}`;
  const texelSize = (f, w, h, type) => {
    const b = block(f);
    if (b) return Math.ceil(w / b[0]) * Math.ceil(h / b[1]) * b[2];
    let bpp = BPP[f] ?? 4;
    if (f === G.RGBA && type === G.HALF_FLOAT) bpp = 8;
    else if (f === G.RGBA && type === G.FLOAT) bpp = 16;
    else if (f === G.DEPTH_COMPONENT && type === G.UNSIGNED_SHORT) bpp = 2;
    return w * h * bpp;
  };
  const chain = (f, w, h, levels, d = 1, flat = true, type = 0) => {
    let s = 0;
    for (let i = 0; i < levels; i++) {
      s += texelSize(f, Math.max(1, w >> i), Math.max(1, h >> i), type) * (flat ? d : Math.max(1, d >> i));
    }
    return s;
  };

  const shortStack = () => {
    const lines = String(new Error().stack || '').split('\n').slice(3);
    const out = [];
    for (const l of lines) {
      const m = l.trim();
      if (!m) continue;
      out.push(m.replace(/http:\/\/127\.0\.0\.1:\d+\//g, ''));
      if (out.length >= 6) break;
    }
    return out.join(' <- ');
  };

  let nextId = 1;
  const texMap = new Map();
  const rbMap = new Map();
  const bufMap = new Map();
  const contexts = [];
  const fetched = [];

  // Track fetched resources
  const origFetch = window.fetch.bind(window);
  window.fetch = async (...args) => {
    const url = typeof args[0] === 'string' ? args[0] : args[0]?.url ?? '';
    const r = await origFetch(...args);
    fetched.push({ url: url.replace(/http:\/\/127\.0\.0\.1:\d+/, ''), status: r.status, ct: r.headers.get('content-type') || '', len: Number(r.headers.get('content-length') || 0) });
    return r;
  };

  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, attrs) {
    const ctx = origGetContext.call(this, kind, attrs);
    if (kind === 'webgl2' && ctx && !contexts.includes(ctx)) {
      contexts.push({ ctx, canvas: this, attrs: attrs || {} });
      this.addEventListener('webglcontextlost', () => { texMap.clear(); rbMap.clear(); bufMap.clear(); });
    }
    return ctx;
  };

  const boundTex = (gl, t) => {
    if (t === gl.TEXTURE_2D || (t >= gl.TEXTURE_CUBE_MAP_POSITIVE_X && t <= gl.TEXTURE_CUBE_MAP_NEGATIVE_Z)) {
      return gl.getParameter(t === gl.TEXTURE_2D ? gl.TEXTURE_BINDING_2D : gl.TEXTURE_BINDING_CUBE_MAP);
    }
    if (t === gl.TEXTURE_2D_ARRAY) return gl.getParameter(gl.TEXTURE_BINDING_2D_ARRAY);
    if (t === gl.TEXTURE_3D) return gl.getParameter(gl.TEXTURE_BINDING_3D);
    if (t === gl.TEXTURE_CUBE_MAP) return gl.getParameter(gl.TEXTURE_BINDING_CUBE_MAP);
    return gl.getParameter(gl.TEXTURE_BINDING_2D);
  };

  const targetName = (gl, t) => {
    if (t === gl.TEXTURE_2D) return '2D';
    if (t === gl.TEXTURE_2D_ARRAY) return '2D_ARRAY';
    if (t === gl.TEXTURE_3D) return '3D';
    if (t === gl.TEXTURE_CUBE_MAP || (t >= gl.TEXTURE_CUBE_MAP_POSITIVE_X && t <= gl.TEXTURE_CUBE_MAP_NEGATIVE_Z)) return 'CUBE';
    return String(t);
  };

  const ensureTex = (gl, t) => {
    const o = boundTex(gl, t);
    if (!o) return null;
    let rec = texMap.get(o);
    if (!rec) {
      rec = { id: nextId++, target: targetName(gl, t), w: 0, h: 0, d: 1, levels: 1, fmt: 0, fmtName: '', compressed: false, hasMips: false, parts: new Map(), bytes: 0, src: '', fboAttach: '', stack: shortStack() };
      texMap.set(o, rec);
    }
    return rec;
  };
  const recomputeTex = (rec) => {
    let s = 0;
    for (const v of rec.parts.values()) s += v;
    rec.bytes = s;
  };

  const wrap = (name, after) => {
    const old = P[name];
    if (!old) return;
    P[name] = function (...a) {
      const r = old.apply(this, a);
      try { after(this, a, r); } catch { /* ignore */ }
      return r;
    };
  };

  wrap('texStorage2D', (gl, [t, levels, f, w, h]) => {
    const rec = ensureTex(gl, t); if (!rec) return;
    rec.target = targetName(gl, t); rec.w = w; rec.h = h; rec.d = t === gl.TEXTURE_CUBE_MAP ? 6 : 1;
    rec.levels = levels; rec.hasMips = levels > 1; rec.fmt = f; rec.fmtName = fmtName(f); rec.compressed = !!block(f);
    rec.parts.clear();
    rec.parts.set('all', chain(f, w, h, levels) * (t === gl.TEXTURE_CUBE_MAP ? 6 : 1));
    recomputeTex(rec);
  });

  wrap('texStorage3D', (gl, [t, levels, f, w, h, d]) => {
    const rec = ensureTex(gl, t); if (!rec) return;
    rec.target = targetName(gl, t); rec.w = w; rec.h = h; rec.d = d;
    rec.levels = levels; rec.hasMips = levels > 1; rec.fmt = f; rec.fmtName = fmtName(f); rec.compressed = !!block(f);
    rec.parts.clear();
    rec.parts.set('all', chain(f, w, h, levels, d, t !== gl.TEXTURE_3D));
    recomputeTex(rec);
  });

  wrap('texImage2D', (gl, a) => {
    const rec = ensureTex(gl, a[0]); if (!rec) return;
    const isShort = a.length < 9;
    const src = isShort ? a[5] : null;
    const w = src ? (src.videoWidth ?? src.naturalWidth ?? src.width ?? 0) : a[3];
    const h = src ? (src.videoHeight ?? src.naturalHeight ?? src.height ?? 0) : a[4];
    const type = isShort ? a[4] : a[7];
    const lvl = a[1];
    const f = a[2];
    if (lvl === 0) {
      rec.w = w; rec.h = h; rec.fmt = f; rec.fmtName = fmtName(f) + (f === G.RGBA && type === G.HALF_FLOAT ? '(HF)' : '');
      rec.compressed = !!block(f);
      if (src?.currentSrc || src?.src) rec.src = (src.currentSrc || src.src).replace(/http:\/\/127\.0\.0\.1:\d+/, '');
      else if (src?.tagName) rec.src = `<${src.tagName.toLowerCase()} ${w}x${h}>`;
    }
    rec.levels = Math.max(rec.levels, lvl + 1);
    rec.parts.set(`${a[0]}:${lvl}`, texelSize(f, w, h, type));
    recomputeTex(rec);
  });

  wrap('texImage3D', (gl, a) => {
    const rec = ensureTex(gl, a[0]); if (!rec) return;
    const lvl = a[1], f = a[2], w = a[3], h = a[4], d = a[5], type = a[8];
    if (lvl === 0) {
      rec.target = targetName(gl, a[0]); rec.w = w; rec.h = h; rec.d = d; rec.fmt = f; rec.fmtName = fmtName(f);
      rec.compressed = !!block(f);
    }
    rec.levels = Math.max(rec.levels, lvl + 1);
    rec.parts.set(`${a[0]}:${lvl}`, texelSize(f, w, h, type) * d);
    recomputeTex(rec);
  });

  wrap('compressedTexImage2D', (gl, a) => {
    const rec = ensureTex(gl, a[0]); if (!rec) return;
    const lvl = a[1], f = a[2], w = a[3], h = a[4];
    if (lvl === 0) { rec.w = w; rec.h = h; rec.fmt = f; rec.fmtName = fmtName(f); rec.compressed = true; }
    rec.levels = Math.max(rec.levels, lvl + 1);
    rec.parts.set(`${a[0]}:${lvl}`, texelSize(f, w, h, 0));
    recomputeTex(rec);
  });

  wrap('compressedTexImage3D', (gl, a) => {
    const rec = ensureTex(gl, a[0]); if (!rec) return;
    const lvl = a[1], f = a[2], w = a[3], h = a[4], d = a[5];
    if (lvl === 0) { rec.target = targetName(gl, a[0]); rec.w = w; rec.h = h; rec.d = d; rec.fmt = f; rec.fmtName = fmtName(f); rec.compressed = true; }
    rec.levels = Math.max(rec.levels, lvl + 1);
    rec.parts.set(`${a[0]}:${lvl}`, texelSize(f, w, h, 0) * d);
    recomputeTex(rec);
  });

  wrap('generateMipmap', (gl, [t]) => {
    const rec = ensureTex(gl, t); if (!rec || rec.parts.has('all')) return;
    let base = 0;
    for (const [k, n] of rec.parts) if (k.endsWith(':0')) base += n;
    rec.hasMips = true;
    rec.parts.set('mips', Math.round(base / 3));
    recomputeTex(rec);
  });

  const attName = (gl, a) => a === gl.COLOR_ATTACHMENT0 ? 'COLOR0' : a === gl.DEPTH_ATTACHMENT ? 'DEPTH' : a === gl.DEPTH_STENCIL_ATTACHMENT ? 'DEPTH_STENCIL' : `0x${a.toString(16)}`;

  wrap('framebufferTexture2D', (gl, [, att, , tex]) => {
    if (!tex) return;
    const rec = texMap.get(tex);
    if (rec) rec.fboAttach = attName(gl, att);
  });

  const setRb = (gl, samples, f, w, h) => {
    const o = gl.getParameter(gl.RENDERBUFFER_BINDING); if (!o) return;
    const bytes = texelSize(f, w, h, 0) * Math.max(1, samples);
    let rec = rbMap.get(o);
    if (!rec) { rec = { id: nextId++, w, h, samples: Math.max(1, samples), fmt: f, fmtName: fmtName(f), bytes, fboAttach: '', stack: shortStack() }; rbMap.set(o, rec); }
    else { rec.w = w; rec.h = h; rec.samples = Math.max(1, samples); rec.fmt = f; rec.fmtName = fmtName(f); rec.bytes = bytes; }
  };
  wrap('renderbufferStorage', (gl, [, f, w, h]) => setRb(gl, 1, f, w, h));
  wrap('renderbufferStorageMultisample', (gl, [, s, f, w, h]) => setRb(gl, s, f, w, h));
  wrap('framebufferRenderbuffer', (gl, [, att, , rb]) => {
    if (!rb) return;
    const rec = rbMap.get(rb);
    if (rec) rec.fboAttach = attName(gl, att);
  });

  wrap('bufferData', (gl, [t, d]) => {
    const o = gl.getParameter(t === gl.ELEMENT_ARRAY_BUFFER ? gl.ELEMENT_ARRAY_BUFFER_BINDING : t === gl.UNIFORM_BUFFER ? gl.UNIFORM_BUFFER_BINDING : gl.ARRAY_BUFFER_BINDING);
    if (!o) return;
    const bytes = typeof d === 'number' ? d : (d?.byteLength ?? 0);
    let rec = bufMap.get(o);
    if (!rec) { rec = { id: nextId++, target: t === gl.ELEMENT_ARRAY_BUFFER ? 'INDEX' : t === gl.UNIFORM_BUFFER ? 'UBO' : 'VERTEX', bytes, stack: shortStack() }; bufMap.set(o, rec); }
    else rec.bytes = bytes;
  });

  wrap('deleteTexture', (_gl, [o]) => { texMap.delete(o); });
  wrap('deleteRenderbuffer', (_gl, [o]) => { rbMap.delete(o); });
  wrap('deleteBuffer', (_gl, [o]) => { bufMap.delete(o); });

  window.__vramAudit = () => {
    // Try to correlate WebGLTexture with Three.js Texture objects if available
    const texLabels = new Map();
    const geoSummary = [];
    const seenGeo = new Set();
    const karpaty = window.karpaty;
    const engine = karpaty?.engine;
    const renderer = engine?.renderer;
    const scene = engine?.scene || karpaty?.scene;

    if (renderer && scene) {
      const props = renderer.properties;
      const tagTex = (t, label) => {
        if (!t || !t.isTexture) return;
        const p = props.get(t);
        const glTex = p?.__webglTexture;
        if (glTex && !texLabels.has(glTex)) {
          const img = t.image;
          const imgSrc = img?.currentSrc || img?.src || '';
          texLabels.set(glTex, `${label}${t.name ? `[${t.name}]` : ''}${imgSrc ? `(${imgSrc.split('/').pop()})` : ''}`);
        }
      };
      const scanMat = (m, owner) => {
        if (!m) return;
        for (const [k, v] of Object.entries(m)) {
          if (v?.isTexture) tagTex(v, `${owner}.${k}`);
        }
        if (m.uniforms) {
          for (const [k, u] of Object.entries(m.uniforms)) {
            if (u?.value?.isTexture) tagTex(u.value, `${owner}.u.${k}`);
          }
        }
        const progProps = props.get(m);
        if (progProps?.uniforms) {
          for (const [k, u] of Object.entries(progProps.uniforms)) {
            if (u?.value?.isTexture) tagTex(u.value, `${owner}.pu.${k}`);
          }
        }
      };
      if (scene.environment) tagTex(scene.environment, 'scene.env');
      if (scene.background?.isTexture) tagTex(scene.background, 'scene.bg');
      scene.traverse((o) => {
        const path = [];
        let cur = o;
        while (cur && cur !== scene && path.length < 4) {
          if (cur.name) path.unshift(cur.name);
          cur = cur.parent;
        }
        const label = path.join('/') || o.type;
        if (o.isLight && o.shadow?.map) {
          tagTex(o.shadow.map.texture, `shadow:${label}.color`);
          if (o.shadow.map.depthTexture) tagTex(o.shadow.map.depthTexture, `shadow:${label}.depth`);
        }
        if (o.isMesh || o.isPoints || o.isLine) {
          const g = o.geometry;
          if (g && !seenGeo.has(g)) {
            seenGeo.add(g);
            let b = 0;
            for (const a of Object.values(g.attributes || {})) b += a.array?.byteLength ?? 0;
            if (g.index?.array) b += g.index.array.byteLength;
            geoSummary.push({ label, name: g.name || o.name || '', bytes: b, tris: g.index ? Math.round(g.index.count / 3) : Math.round((g.attributes?.position?.count ?? 0) / 3), count: o.count ?? 1 });
          }
          if (Array.isArray(o.material)) o.material.forEach((m) => scanMat(m, label));
          else scanMat(o.material, label);
        }
      });
      // Also check post / air / target if accessible
      if (engine?.post) {
        const p = engine.post;
        if (p.uniforms) for (const [k, u] of Object.entries(p.uniforms)) if (u?.value?.isTexture) tagTex(u.value, `post.${k}`);
      }
      if (karpaty?.world?.air?.uniforms) {
        for (const [k, u] of Object.entries(karpaty.world.air.uniforms)) if (u?.value?.isTexture) tagTex(u.value, `air.${k}`);
      }
      if (karpaty?.world?.sky) {
        // sky uniforms are in shared module, textures may be tagged via scene meshes
      }
    }

    const textures = [];
    for (const [glTex, rec] of texMap) {
      textures.push({
        id: rec.id, target: rec.target, w: rec.w, h: rec.h, d: rec.d, levels: rec.levels,
        fmtName: rec.fmtName, compressed: rec.compressed, hasMips: rec.hasMips,
        bytes: rec.bytes, mb: +(rec.bytes / 1048576).toFixed(3),
        src: rec.src, fboAttach: rec.fboAttach, label: texLabels.get(glTex) || '',
        stack: rec.stack,
      });
    }
    textures.sort((a, b) => b.bytes - a.bytes);

    const renderbuffers = [...rbMap.values()].map((r) => ({
      id: r.id, w: r.w, h: r.h, samples: r.samples, fmtName: r.fmtName,
      bytes: r.bytes, mb: +(r.bytes / 1048576).toFixed(3), fboAttach: r.fboAttach, stack: r.stack,
    })).sort((a, b) => b.bytes - a.bytes);

    const buffers = [...bufMap.values()].sort((a, b) => b.bytes - a.bytes);
    const totalTex = textures.reduce((s, x) => s + x.bytes, 0);
    const totalRb = renderbuffers.reduce((s, x) => s + x.bytes, 0);
    const totalBuf = buffers.reduce((s, x) => s + x.bytes, 0);

    const canvases = contexts.map(({ ctx, canvas, attrs }) => ({
      id: canvas.id || '', w: ctx.drawingBufferWidth, h: ctx.drawingBufferHeight,
      cssW: canvas.clientWidth, cssH: canvas.clientHeight,
      attrs,
      swapchain1xBytes: ctx.drawingBufferWidth * ctx.drawingBufferHeight * (4 + (attrs.depth === false ? 0 : 4)),
      swapchain2xBytes: ctx.drawingBufferWidth * ctx.drawingBufferHeight * 4 * 2 + (attrs.depth === false ? 0 : ctx.drawingBufferWidth * ctx.drawingBufferHeight * 4),
    }));

    geoSummary.sort((a, b) => b.bytes - a.bytes);

    return {
      totals: {
        texMB: +(totalTex / 1048576).toFixed(2),
        rbMB: +(totalRb / 1048576).toFixed(2),
        bufMB: +(totalBuf / 1048576).toFixed(2),
        glTotalMB: +((totalTex + totalRb + totalBuf) / 1048576).toFixed(2),
        texCount: textures.length,
        rbCount: renderbuffers.length,
        bufCount: buffers.length,
      },
      canvases,
      engineStats: engine?.stats ? { ...engine.stats } : null,
      rendererInfo: renderer?.info ? {
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs?.length ?? 0,
      } : null,
      k1Mb: karpaty?.mb ?? null,
      textures,
      renderbuffers,
      topBuffers: buffers.slice(0, 20).map((b) => ({ ...b, mb: +(b.bytes / 1048576).toFixed(3) })),
      topGeometries: geoSummary.slice(0, 25).map((g) => ({ ...g, mb: +(g.bytes / 1048576).toFixed(3) })),
      fetchedAssets: fetched.filter((f) => /\.(webp|ktx2|glb|bin|png|jpg)/i.test(f.url)),
    };
  };
};

const FREEZE_SCRIPT = () => {
  let s = 333 >>> 0, V = 1000, q = [], id = 0, held = false, booked = false;
  Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const D = Date, T = Date.UTC(2026, 11, 27, 3, 33); performance.now = () => V;
  globalThis.Date = new Proxy(D, { construct: (_, a) => (a.length ? new D(...a) : new D(T + V)), get: (_, k) => (k === 'now' ? () => T + V : D[k]) });
  const raf = globalThis.requestAnimationFrame.bind(globalThis);
  const run = () => { V += 1000 / 60; const a = q; q = []; for (const e of a) if (e.f) { try { e.f(V); } catch (x) { console.error(x); } } };
  const book = () => { if (!booked && !held) { booked = true; raf(() => { booked = false; if (held) return; run(); if (q.length) book(); }); } };
  let all = []; globalThis.requestAnimationFrame = (f) => { const e = { id: ++id, f }; q.push(e); all = q; book(); return e.id; };
  globalThis.cancelAnimationFrame = (i) => { for (const e of [...q, ...all]) if (e.id === i) e.f = null; };
  new MutationObserver(() => { if (document.documentElement?.dataset.ready === '1') held = true; }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-ready'] });
  globalThis.karpatyStep = (n = 1) => { held = true; for (let i = 0; i < n; i++) run(); };
};

const ALL_CASES = [
  { name: 'game-forest-ipad-16', page: 'index.html?fake=1&auto=1&spot=forest&q=mid&dpr=1.6', w: 1194, h: 834, dpr: 2, freeze: true },
  { name: 'game-wagon-ipad-16', page: 'index.html?fake=1&auto=1&spot=wagon&q=mid&dpr=1.6', w: 1194, h: 834, dpr: 2, freeze: true },
  { name: 'game-cab-ipad-16', page: 'index.html?fake=1&auto=1&spot=cab&q=mid&dpr=1.6', w: 1194, h: 834, dpr: 2, freeze: true },
  { name: 'game-wagon-ipad-20', page: 'index.html?fake=1&auto=1&spot=wagon&q=high&dpr=2', w: 1194, h: 834, dpr: 2, freeze: true },
  { name: 'game-forest-phone', page: 'index.html?fake=1&auto=1&spot=forest&q=high&dpr=1.75', w: 912, h: 420, dpr: 1.75, freeze: true },
  { name: 'game-wagon-phone', page: 'index.html?fake=1&auto=1&spot=wagon&q=high&dpr=1.75', w: 912, h: 420, dpr: 1.75, freeze: true },
  { name: 'game-cab-phone', page: 'index.html?fake=1&auto=1&spot=cab&q=high&dpr=1.75', w: 912, h: 420, dpr: 1.75, freeze: true },
  { name: 'sky-forest-phone', page: 'sandbox/sky.html?still=1&view=forest&q=high&dpr=1.75', w: 912, h: 420, dpr: 1.75, freeze: false },
  { name: 'game-ipad-auto', page: 'index.html?fake=1&auto=1&spot=wagon', w: 1194, h: 834, dpr: 2, touch: true, freeze: true },
  { name: 'game-desk-auto', page: 'index.html?fake=1&auto=1&spot=wagon', w: 1194, h: 834, dpr: 2, touch: false, freeze: true },
  { name: 'eng-proof', page: 'sandbox/engine.html?view=forest&proof=1', w: 1194, h: 834, dpr: 2, freeze: false, proof: true },
];
const only = arg('only', '');
const CASES = only ? ALL_CASES.filter((c) => only.split(',').includes(c.name)) : ALL_CASES;

const { chromium } = await import('playwright-core').catch(() => import('playwright'));
const browser = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] });

const summary = [];
try {
  for (const c of CASES) {
    const ctx = await browser.newContext({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: c.dpr, hasTouch: c.touch || false, isMobile: c.touch || false });
    const page = await ctx.newPage();
    if (c.freeze) await page.addInitScript(FREEZE_SCRIPT);
    await page.addInitScript(HOOK_SCRIPT);
    const errs = [];
    const dl = new Map();
    page.on('pageerror', (e) => errs.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) errs.push(m.text()); });
    page.on('response', (res) => {
      if (res.status() !== 200 || !res.url().startsWith('http://127.0.0.1')) return;
      const p = new URL(res.url()).pathname;
      const len = Number(res.headers()['content-length'] || 0);
      if (len > 0 && !dl.has(p)) dl.set(p, len);
    });

    await page.goto(new URL(c.page, baseUrl).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000, polling: 50 });
    await page.waitForLoadState('networkidle');
    if (c.freeze) {
      await page.evaluate(() => { globalThis.karpatyStep?.(45); });
    } else {
      await page.waitForTimeout(800);
    }

    const data = await page.evaluate((isProof) => {
      const ui = document.getElementById('ui');
      if (ui) ui.style.visibility = 'hidden';
      if (!isProof && window.karpaty?.engine?.frame) {
        window.karpaty.engine.stop?.();
        window.karpaty.engine.time = 2.0;
        window.karpaty.engine.frame(0);
      }
      const gl = window.karpaty?.engine?.renderer?.getContext?.();
      gl?.finish?.();
      return { ...window.__vramAudit(), engineQuality: window.karpaty?.engine?.quality ?? null, proof: isProof ? (window.karpaty?.proof ?? null) : null };
    }, !!c.proof);

    const dlEntries = [...dl.entries()].map(([p, b]) => ({ p, mb: +(b / 1048576).toFixed(3), b })).sort((a, b) => b.b - a.b);
    const dlBytes = dlEntries.reduce((s, x) => s + x.b, 0);
    const dlGroups = {};
    for (const { p, b } of dlEntries) {
      const g = /surf-/.test(p) ? 'surf-*'
        : /textures\/(ground|flora)/.test(p) ? 'ground+flora'
        : /faceless/.test(p) ? 'faceless'
        : /models\/props/.test(p) ? 'props'
        : /models\//.test(p) ? 'train+models'
        : /\/world\//.test(p) ? 'world+places'
        : /\/audio\//.test(p) ? 'audio'
        : /\/basis\//.test(p) ? 'basis'
        : 'js+css+ui+fonts';
      dlGroups[g] = +(((dlGroups[g] || 0) * 1048576 + b) / 1048576).toFixed(2);
    }
    await page.screenshot({ path: join(outDir, `${c.name}.png`), timeout: 120000 });
    writeFileSync(join(outDir, `${c.name}.json`), JSON.stringify({ case: c, errors: errs, download: { files: dlEntries.length, mb: +(dlBytes / 1048576).toFixed(2), groups: dlGroups, top: dlEntries.slice(0, 20) }, ...data }, null, 2));
    summary.push({
      name: c.name,
      glTotalMB: data.totals.glTotalMB,
      texMB: data.totals.texMB,
      rbMB: data.totals.rbMB,
      bufMB: data.totals.bufMB,
      engineMb: data.engineStats?.mb != null ? +data.engineStats.mb.toFixed(1) : null,
      dlMB: +(dlBytes / 1048576).toFixed(2),
      dlFiles: dlEntries.length,
      quality: data.engineQuality ?? null,
      dpr: data.engineStats?.dpr != null ? +data.engineStats.dpr.toFixed(2) : null,
      canvas: data.canvases[0] ? `${data.canvases[0].w}x${data.canvases[0].h}` : '-',
      calls: data.rendererInfo?.calls ?? data.engineStats?.calls ?? 0,
      tris: data.rendererInfo?.triangles ?? data.engineStats?.tris ?? 0,
      proof: data.proof,
      errors: errs.length,
    });
    console.log(JSON.stringify(summary[summary.length - 1]));
    await ctx.close();
  }
  writeFileSync(join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
} finally {
  await browser.close();
  srv.close();
}
