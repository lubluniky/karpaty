/** Проверка обходов Safari. В прогоне tools/qa/webkit сверяет себя сама, на живом айпаде показывает касания, звук, клавиатуру и сон экрана. */
import { DataArrayTexture, DataTexture, DepthTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, UnsignedIntType, WebGLRenderer, WebGLRenderTarget } from 'three';
import { awake, icon, ios, keepAudio, keepAwake, lockPage, onTouchesLost, secure, slowJs, watchView } from '../src/platform/index.ts';

const list = document.getElementById('list')!, rows = new Map<string, HTMLElement>();
let bad = 0;
/** ok: true и false красят строку, null — просто сведения. false в прогоне считается ошибкой. */
function row(name: string, value: string, ok: boolean | null = null): void {
  let p = rows.get(name);
  if (!p) { p = document.createElement('p'); p.append(name, document.createElement('b')); list.append(p); rows.set(name, p); }
  p.className = ok === null ? '' : ok ? 'ok' : 'no'; p.lastElementChild!.textContent = value;
}
const must = (name: string, ok: boolean, value = ok ? 'да' : 'НЕТ') => { row(name, value, ok); if (!ok) { bad++; console.error(`не прошло: ${name} — ${value}`); } };

// ── видеокарта: то, на чём стоит движок ──
{
  const c = document.createElement('canvas'), r = new WebGLRenderer({ canvas: c, antialias: false, depth: false }), gl = r.getContext() as WebGL2RenderingContext;
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 2), scene = new Scene(), geo = new PlaneGeometry(2, 2), px = new Float32Array(4);
  const draw = (m: ShaderMaterial, t: WebGLRenderTarget | null) => { scene.clear(); scene.add(new Mesh(geo, m)); r.setRenderTarget(t); r.render(scene, cam); };
  const read = (t: WebGLRenderTarget, x = 0, y = 0) => { r.setRenderTarget(t); gl.readPixels(x, y, 1, 1, gl.RGBA, gl.FLOAT, px); return px[0]!; };
  const mat = (fragmentShader: string, uniforms = {}) => new ShaderMaterial({ uniforms, fragmentShader, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4( position.xy, 0.5, 1.0 ); }' });
  const near = (a: number, b: number) => Math.abs(a - b) < 0.02 * Math.max(1, Math.abs(b));
  const show = new WebGLRenderTarget(4, 4, { type: HalfFloatType });

  const hdr = new WebGLRenderTarget(64, 64, { type: HalfFloatType, samples: 4 }); hdr.depthTexture = new DepthTexture(64, 64, UnsignedIntType);
  draw(mat('void main(){ gl_FragColor = vec4( 40.0, 0.001, 0.0, 1.0 ); }'), hdr);
  draw(mat('uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = texture2D( t, vUv ); }', { t: { value: hdr.texture } }), show); must('яркость больше 1, сглаживание ×4', near(read(show), 40), read(show).toFixed(1) + ' из 40');
  hdr.depthTexture.minFilter = hdr.depthTexture.magFilter = NearestFilter;
  draw(mat('uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = vec4( texture2D( t, vUv ).r ); }', { t: { value: hdr.depthTexture } }), show); must('глубина текстурой', near(read(show), 0.75), read(show).toFixed(3) + ' из 0.750');

  const mips = new WebGLRenderTarget(64, 64, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  draw(mat('varying vec2 vUv; void main(){ gl_FragColor = vec4( vUv.x > 0.5 ? 20.0 : 0.0 ); }'), mips);
  draw(mat('uniform sampler2D t; void main(){ gl_FragColor = textureLod( t, vec2( 0.5 ), 6.0 ); }', { t: { value: mips.texture } }), show); must('уменьшенные копии половинной точности', near(read(show), 10), read(show).toFixed(1) + ' из 10');

  const d = new Uint8Array(4 * 4 * 4 * 3); for (let i = 0; i < d.length; i++) d[i] = Math.floor(i / 64) * 100;
  const arr = new DataArrayTexture(d, 4, 4, 3); arr.needsUpdate = true;
  draw(mat('precision highp sampler2DArray; uniform sampler2DArray t; void main(){ gl_FragColor = texture( t, vec3( 0.5, 0.5, 2.0 ) ); }', { t: { value: arr } }), show); must('массив текстур', near(read(show), 200 / 255), read(show).toFixed(3) + ' из 0.784');

  const f = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); f.needsUpdate = true;
  must('ASTC для KTX2', !!gl.getExtension('WEBGL_compressed_texture_astc'));
  const units = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) as number; row('карт в одном шейдере', String(units)); row('varying', String(gl.getParameter(gl.MAX_VARYING_VECTORS)));
  must('ошибок WebGL нет', gl.getError() === 0);
  // Потерять и вернуть: на айпаде так бывает после долгого сна.
  const ext = gl.getExtension('WEBGL_lose_context');
  if (ext) {
    const back = new Promise<boolean>((ok) => { c.addEventListener('webglcontextrestored', () => ok(true)); setTimeout(() => ok(false), 4000); });
    await new Promise<void>((ok) => { c.addEventListener('webglcontextlost', (e) => { e.preventDefault(); ok(); }, { once: true }); ext.loseContext(); });
    await new Promise((ok) => setTimeout(ok, 50)); ext.restoreContext(); const ok = await back;
    if (ok) { draw(mat('uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = texture2D( t, vUv ) * 3.0; }', { t: { value: f } }), show); }
    must('контекст потерян и вернулся', ok && near(read(show), 3));
  }
  r.dispose();
}

// ── страница ──
const slow = slowJs();
row('скорость JavaScript', slow ? 'МЕДЛЕННО, без JIT' : 'быстро', !slow);
row('адрес', secure ? 'https или свой' : 'http', secure); row('откуда', icon ? 'значок «Домой»' : 'браузер');
row('запись экрана в сон', 'wakeLock' in navigator ? 'Wake Lock' : 'видео');

lockPage();
let lost = 0; const rings: HTMLElement[] = [];
const ring = (e: TouchEvent) => {
  row('пальцев', String(e.touches.length));
  while (rings.length < e.touches.length) { const i = document.createElement('i'); document.body.append(i); rings.push(i); }
  rings.forEach((r, k) => { const t = e.touches[k]; r.hidden = !t; if (t) { r.style.left = `${t.clientX}px`; r.style.top = `${t.clientY}px`; } });
};
for (const n of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) document.addEventListener(n, ring, { passive: true });
row('пальцев', '0');
onTouchesLost(document.body, () => { lost++; rings.forEach((r) => (r.hidden = true)); row('касаний отобрала система', String(lost)); });
row('касаний отобрала система', '0');
{ // самопроверка: палец исчез без touchend
  if (typeof Touch === 'function') try {
    const at = (id: number) => new Touch({ identifier: id, target: document.body, clientX: 5, clientY: 5 }), fire = (n: string, ...t: Touch[]) => document.body.dispatchEvent(new TouchEvent(n, { touches: t, changedTouches: t, bubbles: true, cancelable: true }));
    fire('touchstart', at(1)); fire('touchstart', at(2)); const seen = lost === 1; fire('touchcancel'); must('потерянный палец замечен', seen && lost === 2, `${lost} из 2`);
    lost = 0; row('касаний отобрала система', '0');
  } catch { row('потерянный палец замечен', 'проверить руками'); }
}

const ctx = new AudioContext(), osc = ctx.createOscillator(), gain = ctx.createGain(); gain.gain.value = 0.04; osc.frequency.value = 220; osc.connect(gain).connect(ctx.destination); osc.start();
let runs = 0; keepAudio(ctx, (on) => { if (on) runs++; });
keepAwake(true);
watchView((v) => row('окно', `${v.width}×${v.height}${v.keyboard ? `, клавиатура ${v.keyboard}` : ''}${v.portrait ? ', стоя' : ''}`));
const box = document.createElement('p'), name = document.createElement('input'); name.placeholder = 'проверь клавиатуру'; name.setAttribute('autocorrect', 'off'); box.append('имя', name); list.append(box);
setInterval(() => { row('звук', `${ctx.state as string}, включался ${runs}`, (ctx.state as string) === 'running'); row('экран не гаснет', awake() ? 'держим' : 'коснись экрана', awake()); }, 400);
row('устройство', ios ? 'iPad или iPhone' : 'другое');
if (bad) row('ИТОГ', `не прошло: ${bad}`, false);
(globalThis as Record<string, unknown>).karpaty = {};
document.documentElement.dataset.ready = '1';
