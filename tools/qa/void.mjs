// Датчик пустого холста. Ставится до кода страницы: await p.addInitScript(voidSpy); потом await p.evaluate(() => globalThis.voids).
// После каждого десятого кадра игры читает 9 точек холста. Прозрачно и при этом видеокарта цела — значит, последний проход ничего не нарисовал: пишет состояние WebGL в этот миг.
export function voidSpy() {
  const V = (globalThis.voids = { lost: 0, back: 0, empty: 0, frames: 0, first: null, log: [] }), G = WebGL2RenderingContext.prototype, own = requestAnimationFrame.bind(globalThis); let draws = 0, last = [], n = 0;
  const t = () => +(performance.now() / 1000).toFixed(2), say = (s) => { if (V.log.length < 60) V.log.push([t(), s]); };
  addEventListener('webglcontextlost', () => { V.lost++; say('lost'); console.warn('ПУСТО: событие lost'); }, true); addEventListener('webglcontextrestored', () => { V.back++; say('restored'); console.warn('ПУСТО: событие restored'); }, true);
  for (const k of ['drawArrays', 'drawElements', 'drawElementsInstanced', 'drawArraysInstanced']) { const f = G[k]; G[k] = function (...a) { draws++; return f.apply(this, a); }; }
  { const f = G.linkProgram; G.linkProgram = function (p) { f.call(this, p); last.push(p); if (last.length > 6) last.shift(); }; }
  const check = () => {
    const e = globalThis.karpaty?.engine; if (!e || document.documentElement.dataset.ready !== '1') return; const g = e.renderer.getContext(), c = g.canvas, was = V.empty; V.frames++;
    const fb = g.getParameter(g.DRAW_FRAMEBUFFER_BINDING), rb = g.getParameter(g.READ_FRAMEBUFFER_BINDING), q = new Uint8Array(4), px = []; g.bindFramebuffer(g.READ_FRAMEBUFFER, null);
    for (let i = 0; i < 9; i++) { g.readPixels(c.width * (i % 3 + 0.5) / 3 | 0, c.height * ((i / 3 | 0) + 0.5) / 3 | 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, q); px.push([...q].join()); } g.bindFramebuffer(g.READ_FRAMEBUFFER, rb);
    const gone = g.isContextLost(), clear = px.every((v) => v.endsWith(',0')); if (!clear && !gone) { if (was) { say(`снова видно после ${was} пустых проверок`); V.empty = 0; } return; }
    V.empty++; if (V.empty !== 1 && V.empty !== 30) return; const err = []; for (let x; err.length < 5 && (x = g.getError());) err.push(x); const P = g.getParameter(g.CURRENT_PROGRAM), prog = (p) => p && { link: g.getProgramParameter(p, g.LINK_STATUS), valid: (g.validateProgram(p), g.getProgramParameter(p, g.VALIDATE_STATUS)), log: (g.getProgramInfoLog(p) ?? '').slice(0, 200) };
    const s = { t: t(), gone, lost: e.lost, torn: e.torn, px, err, draw: fb === null, mask: [...(g.getParameter(g.COLOR_WRITEMASK) ?? [])], view: [...(g.getParameter(g.VIEWPORT) ?? [])], scissor: g.getParameter(g.SCISSOR_TEST), box: [...(g.getParameter(g.SCISSOR_BOX) ?? [])], depth: g.getParameter(g.DEPTH_TEST), blend: g.getParameter(g.BLEND), func: [g.getParameter(g.BLEND_SRC_RGB), g.getParameter(g.BLEND_DST_RGB)], cull: g.getParameter(g.CULL_FACE), stencil: g.getParameter(g.STENCIL_TEST), size: [c.width, c.height, c.clientWidth, c.clientHeight], stats: { ...e.stats }, draws, prog: gone ? null : prog(P), links: gone ? null : last.map(prog), raster: g.getParameter(g.RASTERIZER_DISCARD), quality: e.quality, frame: globalThis.karpaty.game?.hero?.frame };
    V.first ??= s; say(JSON.stringify(s)); console.warn(`ПУСТО: ${JSON.stringify(s)}`);
  };
  globalThis.requestAnimationFrame = (f) => own((now) => { draws = 0; f(now); if (draws > 3 && ++n % 10 === 0) { try { check(); } catch (x) { say(`датчик: ${x.message}`); } } });
}
