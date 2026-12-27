// Ставится в страницу до её кода. Записывает всё, что браузер говорит о WebGL: шейдеры, буферы, форматы, порядок проходов.
(() => {
  const P = globalThis.WebGL2RenderingContext?.prototype;
  const S = globalThis.__probe = { gl2: !!P, secure: isSecureContext, programs: 0, shaderLogs: [], programLogs: [], fb: [], glErrors: [], noExt: [], formats: {}, lost: 0, maxVarying: [0, ''], maxSamplers: [0, ''], discard: 0, frame: null, limits: null };
  if (!P) return;
  const o = {}, wrap = (n, f) => { if (P[n]) { o[n] = P[n]; P[n] = f; } };
  const src = new WeakMap(), logged = new WeakSet(), parts = new WeakMap(), done = new WeakSet(), live = new Set(), names = new WeakMap(), alive = new Set();
  let dbg = null, ctx = null, id = 0;
  const push = (a, v) => { if (a.length < 60 && !a.includes(v)) a.push(v); };
  const nameOf = (s) => /#define SHADER_NAME (\S+)/.exec(s ?? '')?.[1] ?? /#define SHADER_TYPE (\S+)/.exec(s ?? '')?.[1] ?? '?';
  const shader = (gl, s) => {
    if (!s || logged.has(s) || !src.has(s)) return; logged.add(s);
    const text = src.get(s), ok = o.getShaderParameter.call(gl, s, gl.COMPILE_STATUS), log = (o.getShaderInfoLog.call(gl, s) || '').replace(/\0/g, '').trim();
    if (!ok || log) push(S.shaderLogs, `${ok ? 'предупреждение' : 'ОШИБКА'} ${nameOf(text)}: ${log.slice(0, 600)}`);
  };
  const SIZE = { float: 1, vec2: 2, vec3: 3, vec4: 4, mat3: 9, mat4: 16 };
  const program = (gl, p) => {
    if (!p || done.has(p)) return; done.add(p);
    const [v, f] = parts.get(p) ?? [], name = nameOf(src.get(f)) ;
    shader(gl, v); shader(gl, f);
    const ok = o.getProgramParameter.call(gl, p, gl.LINK_STATUS), log = (o.getProgramInfoLog.call(gl, p) || '').replace(/\0/g, '').trim();
    if (!ok || log) push(S.programLogs, `${ok ? 'предупреждение' : 'ОШИБКА'} ${name}: ${log.slice(0, 600)}`);
    if (!ok) return;
    S.programs++;
    let units = 0; const n = o.getProgramParameter.call(gl, p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const u = gl.getActiveUniform(p, i); if (u && u.type >= 0x8B5E && u.type <= 0x8B62 || u && u.type >= 0x8DC1 && u.type <= 0x8DD7) units += u.size; }
    if (units > S.maxSamplers[0]) S.maxSamplers = [units, name];
    // Настоящий размер varying — в переведённом шейдере: там раскрыты #ifdef и выброшено лишнее.
    dbg ??= gl.getExtension('WEBGL_debug_shaders');
    const plain = (x) => (dbg && x && gl.isShader(x) ? dbg.getTranslatedShaderSource(x) : src.get(x)) || ''; // three удаляет шейдеры сразу после сборки
    const t = plain(v); let sum = 0;
    for (const m of t.matchAll(/^\s*(?:layout\([^)]*\)\s*)?(?:flat |smooth )?out (?:(?:highp|mediump|lowp) )?(float|vec[234]|mat[34]) \w+(?:\[(\d+)\])?;/gm)) sum += SIZE[m[1]] * (Number(m[2]) || 1);
    if (sum > S.maxVarying[0]) S.maxVarying = [sum, name];
    if (/\bdiscard\b/.test(plain(f))) S.discard++;
  };
  wrap('shaderSource', function (s, t) { src.set(s, t); ctx = this; return o.shaderSource.call(this, s, t); });
  wrap('getShaderParameter', function (...a) { return o.getShaderParameter.apply(this, a); });
  wrap('getShaderInfoLog', function (...a) { return o.getShaderInfoLog.apply(this, a); });
  wrap('getProgramParameter', function (...a) { return o.getProgramParameter.apply(this, a); });
  wrap('getProgramInfoLog', function (...a) { return o.getProgramInfoLog.apply(this, a); });
  wrap('attachShader', function (p, s) { const a = parts.get(p) ?? []; a.push(s); parts.set(p, a); alive.add(p); return o.attachShader.call(this, p, s); });
  wrap('deleteShader', function (s) { return o.deleteShader.call(this, s); });
  wrap('deleteProgram', function (p) { alive.delete(p); return o.deleteProgram.call(this, p); });
  wrap('getExtension', function (n) { const e = o.getExtension.call(this, n); if (!e) push(S.noExt, n); return e; });

  // Буферы и проходы: для плиточной видеокарты каждая смена буфера — выгрузка и загрузка плиток.
  const tex = new WeakMap(), rb = new WeakMap(), att = new WeakMap(), checked = new WeakSet();
  let cur = null, boundTex = {}, boundRb = null, pass = null, frame = [], active = 0;
  const fmt = (gl, v) => { for (const k of ['RGBA16F', 'RGBA8', 'SRGB8_ALPHA8', 'R11F_G11F_B10F', 'RGBA32F', 'R8', 'RG8', 'RED', 'RGBA', 'R16F', 'RG16F', 'DEPTH_COMPONENT16', 'DEPTH_COMPONENT24', 'DEPTH_COMPONENT32F', 'DEPTH24_STENCIL8', 'DEPTH32F_STENCIL8']) if (gl[k] === v) return k; if (v >= 0x93B0 && v <= 0x93BD) return 'ASTC'; if (v >= 0x93D0 && v <= 0x93DD) return 'ASTC sRGB'; if (v >= 0x9270 && v <= 0x9279) return 'ETC2'; return '0x' + v.toString(16); };
  const seen = (k) => { S.formats[k] = (S.formats[k] ?? 0) + 1; };
  const texStore = (n, dims) => wrap(n, function (...a) { const f = fmt(this, a[2]); seen((dims === 3 ? 'массив ' : '') + f); const t = boundTex[active + ':' + a[0]]; if (t) tex.set(t, `${f} ${a[3]}x${a[4]}${dims === 3 ? 'x' + a[5] : ''}`); return o[n].apply(this, a); });
  texStore('texStorage2D', 2); texStore('texStorage3D', 3);
  for (const n of ['texImage2D', 'texImage3D', 'compressedTexImage2D', 'compressedTexImage3D']) wrap(n, function (...a) { const f = fmt(this, a[2]); if (a[1] === 0) { seen((n.endsWith('3D') ? 'массив ' : '') + f); const t = boundTex[active + ':' + a[0]] ?? boundTex[active + ':' + 0x8513]; if (t && typeof a[3] === 'number' && a.length > 6) tex.set(t, `${f} ${a[3]}x${a[4]}`); } return o[n].apply(this, a); });
  wrap('activeTexture', function (u) { active = u; return o.activeTexture.call(this, u); });
  wrap('bindTexture', function (t, x) { boundTex[active + ':' + t] = x; return o.bindTexture.call(this, t, x); });
  wrap('bindRenderbuffer', function (t, x) { boundRb = x; return o.bindRenderbuffer.call(this, t, x); });
  wrap('renderbufferStorage', function (t, f, w, h) { if (boundRb) rb.set(boundRb, `${fmt(this, f)} ${w}x${h}`); return o.renderbufferStorage.call(this, t, f, w, h); });
  wrap('renderbufferStorageMultisample', function (t, s, f, w, h) { if (boundRb) rb.set(boundRb, `${fmt(this, f)} ${w}x${h} MSAA${s}`); return o.renderbufferStorageMultisample.call(this, t, s, f, w, h); });
  const put = (fb, slot, what) => { if (!fb) return; const m = att.get(fb) ?? {}; m[slot] = what; att.set(fb, m); };
  wrap('framebufferTexture2D', function (t, a, tt, x, l) { put(cur, a, x && (tex.get(x) ?? 'текстура')); return o.framebufferTexture2D.call(this, t, a, tt, x, l); });
  wrap('framebufferRenderbuffer', function (t, a, rt, x) { put(cur, a, x && (rb.get(x) ?? 'буфер')); return o.framebufferRenderbuffer.call(this, t, a, rt, x); });
  const label = (fb) => fb ? Object.values(att.get(fb) ?? {}).filter(Boolean).join(' + ') || 'буфер' : 'экран';
  const endFrame = () => { if (frame.length) S.frame = frame; frame = []; pass = null; };
  wrap('bindFramebuffer', function (t, fb) { if (t !== this.READ_FRAMEBUFFER) { if (cur === null && fb && pass && pass.fb === null) endFrame(); cur = fb; } return o.bindFramebuffer.call(this, t, fb); });
  const touch = () => { if (!pass || pass.fb !== cur) { pass = { fb: cur, to: label(cur), draws: 0 }; if (frame.length < 80) frame.push(pass); } return pass; };
  const draw = (n) => wrap(n, function (...a) {
    touch().draws++; ctx = this;
    if (cur && !checked.has(cur)) { checked.add(cur); const s = this.checkFramebufferStatus(this.FRAMEBUFFER); if (s !== this.FRAMEBUFFER_COMPLETE) push(S.fb, `${label(cur)}: 0x${s.toString(16)}`); }
    return o[n].apply(this, a);
  });
  ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements'].forEach(draw);
  wrap('clear', function (m) { const p = touch(); p.clear = (p.clear ?? 0) + 1; return o.clear.call(this, m); });
  wrap('blitFramebuffer', function (...a) { frame.push(pass = { fb: undefined, to: `копия ${a[8] & 0x4000 ? 'цвета ' : ''}${a[8] & 0x100 ? 'глубины ' : ''}${a[6] - a[4]}x${a[7] - a[5]}`, draws: 0 }); return o.blitFramebuffer.apply(this, a); });
  wrap('invalidateFramebuffer', function (t, a) { if (pass) pass.drop = (pass.drop ?? 0) + a.length; return o.invalidateFramebuffer.call(this, t, a); });
  wrap('generateMipmap', function (t) { frame.push(pass = { fb: undefined, to: `уменьшенные копии ${tex.get(boundTex[active + ':' + t]) ?? ''}`, draws: 0 }); return o.generateMipmap.call(this, t); });
  wrap('readPixels', function (...a) { frame.push(pass = { fb: undefined, to: 'ЧТЕНИЕ ПИКСЕЛЕЙ', draws: 0 }); return o.readPixels.apply(this, a); });
  addEventListener('webglcontextlost', () => S.lost++, true);

  /** Отобрать контекст и вернуть, как делает iOS, когда не хватает памяти. */
  S.lose = async () => {
    const gl = ctx, ext = gl && o.getExtension.call(gl, 'WEBGL_lose_context'), wait = (ms) => new Promise((f) => setTimeout(f, ms)); if (!ext) return 'нечего терять';
    ext.loseContext(); await wait(400); if (!gl.isContextLost()) return 'контекст не потерялся'; ext.restoreContext(); await wait(4000);
    return gl.isContextLost() ? 'контекст НЕ ВЕРНУЛСЯ: страница не зовёт preventDefault на webglcontextlost' : 'вернулся';
  };
  S.collect = () => {
    const gl = ctx;
    if (gl && !gl.isContextLost()) {
      for (const p of alive) program(gl, p);
      for (let e, i = 0; i < 8 && (e = gl.getError()); i++) push(S.glErrors, '0x' + e.toString(16));
      const g = (n) => gl.getParameter(gl[n]), d = o.getExtension.call(gl, 'WEBGL_debug_renderer_info');
      S.limits = { renderer: d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : '', units: g('MAX_TEXTURE_IMAGE_UNITS'), varying: g('MAX_VARYING_VECTORS'), tex: g('MAX_TEXTURE_SIZE'), layers: g('MAX_ARRAY_TEXTURE_LAYERS'), samples: [...gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)], fragUniforms: g('MAX_FRAGMENT_UNIFORM_VECTORS'), ext: gl.getSupportedExtensions() };
    }
    if (!S.frame && frame.length) S.frame = frame;
    const st = globalThis.karpaty?.engine?.stats;
    return JSON.parse(JSON.stringify({ ...S, collect: undefined, frame: (S.frame ?? []).map(({ fb, ...x }) => x), stats: st ? { calls: st.calls, tris: st.tris, mb: st.mb, dpr: st.dpr } : null, proof: globalThis.karpaty?.proof ?? null }));
  };
})();
