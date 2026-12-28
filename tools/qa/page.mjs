// Общее для проверок: раздать dist, поднять Хромиум, остановить время и случайность, поставить камеру в точку.
//   import { serve, launch, openFrozen, goto } from './page.mjs'
//   const srv = await serve(), b = await launch(), p = await openFrozen(b, srv.url, POINTS.cab, { size: '1194x834', dpr: 1 });
//   await goto(p, POINTS.cab); const s = await stats(p); await p.screenshot({ path: 'out/a.png' })
// Замороженная страница: часы идут только шагами по 1/60 с, Math.random с зерном, после готовности кадр стоит, пока не позовут step. Два запуска дают один и тот же кадр.
import { NO_POLL } from './chrome.mjs';
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';

const root = new URL('../../', import.meta.url).pathname;
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4' };
export async function serve(dist = join(root, 'dist')) {
  const srv = createServer((q, s) => {
    if (q.url === '/favicon.ico') { s.writeHead(204).end(); return; }
    const f = join(dist, normalize(decodeURIComponent(q.url.split('?')[0])));
    if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) { s.writeHead(404).end(); return; }
    s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream', 'content-length': statSync(f).size, 'cache-control': 'max-age=3600' }); createReadStream(f).pipe(s);
  }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  return { url: `http://127.0.0.1:${srv.address().port}/`, close: () => srv.close() };
}
/** gpu: замер на настоящей карте. Рисует процессор (llvmpipe, SwiftShader) — падаем сразу: таким числам верить нельзя. */
let told = false;
export async function launch({ gpu = false } = {}) {
  // На маке рисует его видеокарта через установленный Chrome; сборка лежит в dist, пакет — где угодно, путь в PW.
  const mac = process.platform === 'darwin', { chromium } = await import(process.env.PW ?? 'playwright');
  const b = await chromium.launch(mac ? { channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', NO_POLL, '--js-flags=--expose-gc'] } : { channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', NO_POLL, '--ignore-gpu-blocklist', '--js-flags=--expose-gc', ...(process.env.CHROME_LOG ? ['--enable-logging=stderr'] : [])] });
  if (gpu) {
    const p = await b.newPage(), card = await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), i = g?.getExtension('WEBGL_debug_renderer_info'); return i ? String(g.getParameter(i.UNMASKED_RENDERER_WEBGL)) : 'нет WebGL2'; }); await p.close();
    if (!told) { told = true; console.log('RENDERER', card); }
    if (/llvmpipe|swiftshader|нет WebGL2/i.test(card)) { await b.close(); console.error('рисует процессор, а не карта: замер не считается'); process.exit(3); }
  }
  return b;
}

/** Сколько отрезков по 100 мс машина придерживала нас по квоте процессора. const t = throttle(); …; t() → доля от 0 до 1 или null, если узнать нельзя. Больше 0,02 — длинные кадры могут быть не от игры. */
export function throttle() {
  const look = () => { for (const f of ['/sys/fs/cgroup/cpu.stat', '/sys/fs/cgroup/cpu/cpu.stat']) { try { const t = readFileSync(f, 'utf8'), g = (k) => Number(new RegExp(`^${k} (\\d+)`, 'm').exec(t)?.[1]); if (g('nr_periods') >= 0) return [g('nr_periods'), g('nr_throttled')]; } catch { /* нет такого */ } } return null; };
  const a = look(); return () => { const b = look(); return a && b && b[0] > a[0] ? +((b[1] - a[1]) / (b[0] - a[0])).toFixed(3) : null; };
}

/** Живёт в странице. Ставится до её кода. */
function freeze({ seed, frozen }) {
  if (!frozen) return;
  let s = seed >>> 0, V = 1000, q = [], id = 0, held = false, booked = false;
  Math.random = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  let ago = 0; try { ago = Number(sessionStorage.getItem('film.ago') ?? 0); } catch { /* about:blank */ } // страницу обновили посреди прохода: календарь идёт дальше, а не с начала
  const D = Date, T = Date.UTC(2026, 11, 27, 3, 33) + ago; performance.now = () => V;
  globalThis.Date = new Proxy(D, { construct: (_, a) => (a.length ? new D(...a) : new D(T + V)), get: (_, k) => (k === 'now' ? () => T + V : D[k]) });
  const raf = globalThis.requestAnimationFrame.bind(globalThis);
  const run = () => { V += 1000 / 60; const a = q; q = []; for (const e of a) if (e.f) { try { e.f(V); } catch (x) { console.error(x); } } };
  const book = () => { if (!booked && !held) { booked = true; raf(() => { booked = false; if (held) return; run(); if (q.length) book(); }); } };
  let all = []; globalThis.requestAnimationFrame = (f) => { const e = { id: ++id, f }; q.push(e); all = q; book(); return e.id; };
  globalThis.cancelAnimationFrame = (i) => { for (const e of [...q, ...all]) if (e.id === i) e.f = null; };
  new MutationObserver(() => { if (document.documentElement?.dataset.ready === '1') held = true; }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-ready'] });
  globalThis.karpatyStep = (n = 1) => { held = true; for (let i = 0; i < n; i++) run(); };
}
export const vram = `${stripTypeScriptTypes(readFileSync(join(root, 'client/src/bench/vram.ts'), 'utf8')).replace(/^export /gm, '')}\nglobalThis.karpatyVram = watchVram();`;

/** Открыть страницу точки. errors копит всё, что сказала консоль. */
export async function openFrozen(browser, base, point, { size = '1194x834', dpr = 1, frozen = true, seed = 333, touch = false, lit = true, /** плотность выбирает движок по q, как на живом планшете */ own = false } = {}) {
  const [width, height] = size.split('x').map(Number), key = `${size}@${dpr}${touch}`;
  // Один контекст на Хромиум: файлы и шейдеры второй точки берутся из кэша.
  const c = ((browser.karpaty ??= {})[key] ??= await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: touch, isMobile: touch })), p = await c.newPage();
  p.errors = []; /** Моделей ещё нет в сборке, вместо них заглушки: это заметка, а не поломка. */ p.missing = new Set();
  p.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) p.errors.push(m.text()); }); p.on('pageerror', (e) => p.errors.push(e.message)); p.on('response', (r) => { if (r.status() < 400) return; const f = new URL(r.url()).pathname; if (f.startsWith('/assets/models/')) p.missing.add(f.slice(15)); else p.errors.push(`${r.status()} ${f}`); });
  // Яркость «уже настроена»: иначе её экран встанет перед игрой, ведь каждый evaluate для страницы — касание.
  if (lit) await p.addInitScript(() => { try { localStorage.setItem('kin.lit', '1'); } catch { /* нет хранилища */ } });
  await p.addInitScript(freeze, { seed, frozen }); await p.addInitScript({ content: vram });
  const u = new URL(point.page, base); if (!u.searchParams.has('q')) u.searchParams.set('q', 'high'); if (!own && !u.searchParams.has('dpr')) u.searchParams.set('dpr', String(dpr));
  await p.goto(u.href); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: +(process.env.LOAD_MS ?? 90000), polling: 50 }); await p.waitForLoadState('networkidle');
  return p;
}
/** Поставить поезд и героя, дать сцене устояться. Для песочниц (без place) просто шагает. */
/** Захват курсора для скриптов: в headless браузер отдаёт его через раз, а без него игра не принимает удар мышью. Ставить через addInitScript. Первый щелчок, как у людей, только захватывает. */
export const grab = () => {
  let el = null; const say = () => setTimeout(() => document.dispatchEvent(new Event('pointerlockchange')), 0);
  Object.defineProperty(Document.prototype, 'pointerLockElement', { configurable: true, get: () => el });
  Element.prototype.requestPointerLock = function () { el = this; say(); return Promise.resolve(); }; Document.prototype.exitPointerLock = () => { el = null; say(); };
};
export const goto = (p, point, steps = point.steps ?? 45) => p.evaluate(([q, n]) => {
  const a = globalThis.karpaty, step = globalThis.karpatyStep, ui = document.getElementById('ui'); if (ui) ui.style.visibility = 'hidden';
  if (q.at && a?.game) {
    const t = a.net.state.train, h = a.game.hero, w = a.world, o = q.at; t.s = o.s; t.v = o.v ?? 0; t.drive = t.v ? 100 : 0; t.brake = 0; step(3);
    if (o.held !== undefined && a.net.state.self.held !== o.held) a.net.act({ do: 7, n: o.held - 1 });
    if (o.frame) h.place(o.frame, o.x, 1.05, o.z, (o.yaw ?? 0) / 57.29578, a.net.state.frames, w);
    else { const r = { x: 0, y: 0, z: 0, yaw: 0 }; const m = o.point ? w.point(o.point) : (w.railAt(o.near ?? o.s, r), r); if (!m) throw new Error(`в мире нет точки ${o.point}`); const off = o.off ?? 0, x = m.x + Math.cos(m.yaw ?? 0) * off, z = m.z - Math.sin(m.yaw ?? 0) * off; h.place(0, x, 0, z, (m.yaw ?? 0) + (o.yaw ?? 0) / 57.29578, a.net.state.frames, w); }
    h.pitch = (o.pitch ?? 0) / 57.29578; step(n);
  } else step(n);
}, [point, steps]);
export const stats = (p) => p.evaluate(() => { const e = globalThis.karpaty?.engine, v = globalThis.karpatyVram, g = e?.renderer.getContext(), i = e?.renderer.info, own = e?.stats ?? {}; return { calls: own.calls ?? i?.render.calls ?? 0, tris: own.tris ?? i?.render.triangles ?? 0, programs: own.programs ?? i?.programs?.length ?? 0, geometries: i?.memory.geometries ?? 0, textures: i?.memory.textures ?? 0, mb: Math.round((v.tex + v.buf + v.rb + (g ? g.drawingBufferWidth * g.drawingBufferHeight * 8 : 0)) / 104857.6) / 10, texMb: Math.round(v.tex / 104857.6) / 10, engineMb: Math.round((own.mb ?? 0) * 10) / 10 }; });

/** Самые тяжёлые текстуры: имя берём у three (или у того, кто её держит), размер из вызовов WebGL. */
export const heavy = (p, n = 24) => p.evaluate((n) => {
  const e = globalThis.karpaty?.engine, names = new Map(), seen = new Set(), props = e?.renderer.properties, tell = (t, who) => { const g = t?.isTexture && props.get(t)?.__webglTexture; if (g && !names.has(g)) names.set(g, `${t.name || String(t.image?.currentSrc ?? t.image?.src ?? t.source?.data?.src ?? '').split('/').pop() || 'без имени'} — ${who}`); };
  const dig = (v, who, deep) => { if (!v || typeof v !== 'object' || seen.has(v) || deep > 5 || v instanceof Node || ArrayBuffer.isView(v)) return; seen.add(v); if (v.isTexture) return tell(v, who); if (v.isWebGLRenderTarget) { for (const t of [...(v.textures ?? [v.texture]), v.depthTexture]) tell(t, `буфер ${who}`); return; } for (const k of Object.keys(v)) { if (k === 'parent' || k === 'renderer') continue; let x; try { x = v[k]; } catch { continue; } dig(x, `${who}.${k}`.slice(-70), deep + 1); } };
  const all = (o) => o?.traverse?.((m) => { for (const q of [m.material, m.customDepthMaterial].flat()) if (q) { for (const k of Object.keys(q)) tell(q[k], `${m.name || m.type}.${k}`); for (const k of Object.keys(q.uniforms ?? {})) tell(q.uniforms[k]?.value, `${m.name || q.name || m.type}.${k}`); } });
  all(e?.scene); all(e?.world); dig(e, 'engine', 0); dig(globalThis.karpaty?.world, 'world', 0); dig(globalThis.karpaty?.game, 'game', 0);
  return globalThis.karpatyVram.list().sort((a, b) => b[1] - a[1]).slice(0, n).map(([g, b, what]) => [Math.round(b / 104857.6) / 10, what, names.get(g) ?? 'не нашёл хозяина']);
}, n);

const game = 'index.html?auto=1&fake=1&spot=wagon&speed=12&n=3';
/** Закреплённые точки. at: frame 1 паровоз, 2 вагон, 0 мир; углы в градусах; off — метры вбок от пути или точки. */
export const POINTS = {
  cab: { page: game, at: { s: 180, v: 12, frame: 1, x: 0.55, z: -2.2, yaw: 0, pitch: -3 } },
  wagon: { page: game, at: { s: 620, v: 12, frame: 2, x: 0, z: -2.6, yaw: 0, pitch: -4, held: 4 } },
  window: { page: game, at: { s: 900, v: 12, frame: 2, x: -0.2, z: 0.7, yaw: 90, held: 4 } },
  torch: { page: game, at: { s: 120, frame: 0, off: 9, yaw: 40, pitch: -2, held: 2 } },
  train: { page: game, at: { s: 120, frame: 0, near: 95, off: 12, yaw: -35, held: 2 } },
  attack: { page: `${game}&n=6`, steps: 540, at: { s: 120, frame: 0, off: 6, yaw: 60, held: 1 } },
  ...Object.fromEntries(['logs', 'suitcases', 'fallen', 'lisova'].map((n) => [n, { page: game, at: { s: { fallen: 1480, lisova: 2920 }[n] ?? 120, frame: 0, point: n, yaw: 20 } }])),
  ...Object.fromEntries(Array.from({ length: 15 }, (_, i) => 60 + i * 200).map((s) => [`s${s}`, { page: game, at: { s: Math.max(60, s), frame: 0, near: s + 14, off: 3.2, yaw: s % 400 ? 0 : 180 } }])),
};
