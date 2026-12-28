// Что появилось после экрана загрузки: программы шейдеров, текстуры, большие буферы, долгие кадры. Каждое такое событие на айпаде — замерший кадр.
//   m1.mjs --late            полный проход вдвоём на настоящем хосте, отчёт по каждой странице
//   import { watchLate, late } from './late.mjs'; await p.addInitScript(watchLate) до goto, после готовности и прохода: await late(p)
// Имена читаются, если собрать без сжатия: npx vite build --minify false

/** Живёт в странице, ставится до её кода. Счёт начинается, когда страница сказала «готово». */
export function watchLate() {
  const P = WebGL2RenderingContext.prototype, now = performance.now.bind(performance), L = (globalThis.karpatyLate = { on: false, t0: 0, load: 0, step: '', programs: [], textures: [], buffers: [], frames: [], long: [], work: [], busy: [] });
  Error.stackTraceLimit = 40;
  const from = () => (new Error().stack ?? '').split('\n').slice(3).map((q) => (/at (?:async )?(\S+) .*\/([^/:]+?)(?:-[\w-]{8})?\.js:(\d+)/.exec(q) ?? []).slice(1, 4)).filter((q) => q.length && !/^three/.test(q[1]) && !/<computed>/.test(q[0])).slice(0, 4).map((q) => `${q[0]}@${q[1]}:${q[2]}`).join(' < ');
  const wrap = (name, f) => { const old = P[name]; P[name] = function (...a) { if (!L.on) return old.apply(this, a); const t = now(), r = old.apply(this, a); try { f(this, a, now() - t); } catch { /* датчик не ломает игру */ } return r; }; };
  const at = () => ({ t: Math.round(now() - L.t0) / 1000, step: L.step });
  wrap('linkProgram', (_gl, [o]) => L.programs.push({ ...at(), o, from: from() }));
  const size = (w, h, d = 1) => Math.round(w * h * d / 1024), seen = new WeakSet();
  const tex = (gl, a, w, h, d, f) => { const o = gl.getParameter({ [gl.TEXTURE_2D]: gl.TEXTURE_BINDING_2D, [gl.TEXTURE_3D]: gl.TEXTURE_BINDING_3D, [gl.TEXTURE_2D_ARRAY]: gl.TEXTURE_BINDING_2D_ARRAY }[a] ?? gl.TEXTURE_BINDING_CUBE_MAP); if (!o || seen.has(o)) return; seen.add(o); L.textures.push({ ...at(), what: `${w}×${h}${d > 1 ? `×${d}` : ''} 0x${Number(f).toString(16)}`, kpx: size(w, h, d), from: from() }); };
  wrap('texStorage2D', (gl, [t, , f, w, h]) => tex(gl, t, w, h, 1, f)); wrap('texStorage3D', (gl, [t, , f, w, h, d]) => tex(gl, t, w, h, d, f));
  wrap('texImage2D', (gl, a) => { const s = a.length < 9 ? a[5] : null; tex(gl, a[0], s ? s.width : a[3], s ? s.height : a[4], 1, a[2]); }); wrap('compressedTexImage2D', (gl, a) => tex(gl, a[0], a[3], a[4], 1, a[2]));
  wrap('bufferData', (_gl, [, d]) => { const n = typeof d === 'number' ? d : d?.byteLength ?? 0; if (n > 65536) L.buffers.push({ ...at(), kb: Math.round(n / 1024), from: from() }); });
  let last = 0; const raf = requestAnimationFrame.bind(globalThis);
  // Промежуток между кадрами на общей машине меряет соседей. Работа самой игры в кадре — отдельно, и за вычетом пауз, когда машина остановила весь процесс: их слышит сторож, поток рядом, которому игра не мешает.
  const zero = performance.timeOrigin, pulse = new Worker(URL.createObjectURL(new Blob(['let l = performance.timeOrigin + performance.now(), g = []; setInterval(() => { const t = performance.timeOrigin + performance.now(); if (t - l > 12) g.push([l + 4, t]); l = t; }, 4); onmessage = () => { postMessage(g); };'])));
  L.gaps = () => new Promise((ok) => { pulse.onmessage = (e) => ok(e.data.map(([a, b]) => [a - zero, b - zero])); pulse.postMessage(0); });
  globalThis.requestAnimationFrame = (f) => raf((t) => { const a = now(); f(t); const d = now() - a; if (L.on) { L.work.push(d); if (d > 33.4) L.busy.push({ ...at(), ms: Math.round(d), a, b: a + d }); } });
  const tick = () => { const t = now(); if (L.on) { if (last) { const d = t - last; L.frames.push(d); if (d > 33.4) L.long.push({ ...at(), ms: Math.round(d) }); } last = t; } else last = 0; raf(tick); }; raf(tick);
  new MutationObserver(() => { if (!L.on && document.documentElement?.dataset.ready === '1') { L.load = Math.round(now()); L.t0 = now(); L.on = true; } }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-ready'] });
}
/** Отчёт: у программы имя материала и ключ от three, у остального место в коде, откуда позвали. */
export const late = (p) => p.evaluate(async () => {
  const L = globalThis.karpatyLate, gaps = await L.gaps(), own = L.busy.map((e) => ({ t: e.t, step: e.step, all: e.ms, ms: Math.round(e.b - e.a - gaps.reduce((s, [x, y]) => s + Math.max(0, Math.min(y, e.b) - Math.max(x, e.a)), 0)) })).filter((e) => e.ms > 33), w = [...L.work].sort((a, b) => a - b), info = globalThis.karpaty?.engine?.renderer.info.programs ?? [], f = [...L.frames].sort((a, b) => a - b), q = (k) => Math.round((f[Math.min(f.length - 1, Math.floor(f.length * k))] ?? 0) * 10) / 10;
  return { load: L.load, frames: f.length, p50: q(0.5), p99: q(0.99), max: q(1), work: [0.5, 0.99, 1].map((k) => Math.round((w[Math.min(w.length - 1, Math.floor(w.length * k))] ?? 0) * 10) / 10), busy: own, stalled: L.busy.length - own.length, long: L.long, buffers: L.buffers, textures: L.textures,
    programs: L.programs.map(({ o, ...e }) => { const m = info.find((k) => k.program === o); const cut = (k) => k.cacheKey.split(','), near = m && info.filter((k) => k !== m && k.type === m.type && k.name === m.name).map((k) => { const a = cut(m), b = cut(k); return a.map((v, i) => (v === b[i] ? '' : `${i}: ${String(b[i]).slice(0, 40)} → ${v.slice(0, 40)}`)).filter(Boolean); }).sort((a, b) => a.length - b.length)[0];
      return { ...e, name: m?.name ?? '?', type: m?.type, key: m?.cacheKey?.slice(0, 700) ?? '', near: near?.slice(0, 6).join('; ') }; }) };
});
export function tell(name, r) {
  console.log(`${name}: загрузка ${(r.load / 1000).toFixed(1)} с; после неё программ ${r.programs.length}, текстур ${r.textures.length}, больших буферов ${r.buffers.length}; кадров ${r.frames}, половина ${r.p50} мс, 99% ${r.p99} мс, худший ${r.max} мс, дольше 33 мс ${r.long.length}; работа игры в кадре: половина ${r.work[0]} мс, 99% ${r.work[1]}, худшая ${r.work[2]}; дольше 33 мс по вине игры ${r.busy.length}, по вине машины ${r.stalled}`);
  for (const e of r.programs) console.log(`  программа ${e.t} с [${e.step}] ${e.name} ${e.type ?? ''} | ${e.from}${e.near ? ` | отличие ${e.near}` : ''}`);
  const by = new Map(); for (const e of [...r.textures.filter((q) => q.kpx >= 16).map((q) => ({ ...q, k: `текстура ${q.what}` })), ...r.buffers.map((q) => ({ ...q, k: `буфер ${q.kb} КБ` }))]) { const k = `${e.k} | ${e.from}`, v = by.get(k) ?? { n: 0, e }; v.n++; by.set(k, v); }
  for (const [k, v] of by) console.log(`  ${v.e.t} с [${v.e.step}] ×${v.n} ${k}`);
  for (const e of [...r.busy].sort((a, b) => b.ms - a.ms).slice(0, 12)) console.log(`  работа ${e.ms} мс (всего ${e.all}) на ${e.t} с [${e.step}]`);
  for (const e of [...r.long].sort((a, b) => b.ms - a.ms).slice(0, 12)) console.log(`  кадр ${e.ms} мс на ${e.t} с [${e.step}]`);
}

// Отдельный запуск: показать в главе 1 всё, что вообще может появиться, за минуту и без сценария.
//   tools/qa/gpu.sh late --run 'npx vite build --logLevel warn --minify false && node tools/qa/late.mjs'     --q high|low|mid  --out out/late
// Код 1: что-то собралось или залилось впервые уже после загрузки.
if (process.argv[1]?.endsWith('late.mjs')) {
  const { POINTS, goto, launch, serve, openFrozen } = await import('./page.mjs'), { mkdirSync, readFileSync, writeFileSync } = await import('node:fs');
  const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, qs = arg('q', 'high,low').split(','), out = arg('out', 'out/late'), json = (f) => JSON.parse(readFileSync(new URL(`../../data/${f}.json`, import.meta.url), 'utf8'));
  const items = Object.keys(json('items')), props = Object.entries(json('props')).filter(([, v]) => v.chapter <= 1).map(([k]) => k), srv = await serve(), b = await launch(), all = {}; mkdirSync(out, { recursive: true }); let bad = 0;
  // --load 6: только время загрузки, без показа. Первая идёт с пустым кэшем шейдеров. Сравнивать две сборки — запускать обе разом: машина общая.
  const loads = Number(arg('load', 0)); if (loads) {
    const t = []; for (let i = 0; i < loads; i++) { const c = await b.newContext({ viewport: { width: 1194, height: 834 } }); await c.addInitScript(watchLate); const p = await openFrozen({ newContext: () => c }, srv.url, { page: `${POINTS.wagon.page}&q=${qs[0]}`, frozen: false }); await p.waitForFunction(() => globalThis.karpatyLate.load > 0, null, { timeout: 120000 }); t.push(await p.evaluate(() => globalThis.karpatyLate.load)); await c.close(); }
    const w = t.slice(1).sort((x, y) => x - y); console.log(`загрузка, мс: первая ${t[0]}, дальше половина ${w[w.length >> 1]}, лучшая ${w[0]} (${t.join(' ')})`); await b.close(); srv.close(); process.exit(0);
  }
  await Promise.all(qs.map(async (quality) => {
    // Обёртка ставится раньше остановленных часов, поэтому время кадров здесь настоящее.
    const c = await b.newContext({ viewport: { width: 1194, height: 834 } }); await c.addInitScript(watchLate); const own = { newContext: () => c }, p = await openFrozen(own, srv.url, { page: `${POINTS.wagon.page.replace('n=3', 'n=4')}&q=${quality}` });
    const mark = (s) => p.evaluate((n) => { globalThis.karpatyLate.step = n; }, s), run = async (s, f, a) => { await mark(s); await p.evaluate(f, a).catch((e) => { console.log(`  ${quality} ${s}: ${String(e).split('\n')[0]}`); bad++; }); };
    for (const n of ['wagon', 'window', 'cab', 'torch', 'train', 'logs', 'suitcases', 'fallen', 'lisova']) { await mark(`место ${n}`); await goto(p, POINTS[n], 20); }
    await mark('чужие'); await goto(p, POINTS.attack, 240); await mark('место wagon'); await goto(p, POINTS.wagon, 10);
    await run('вещь в руке', (l) => { const s = karpaty.net.state, me = s.entities.get(s.me); for (const n of l) { const i = s.items.indexOf(n); if (i < 1) continue; karpatyLate.step = `в руке ${n}`; me.state = me.state & 255 | i << 8; karpatyStep(40); if (karpaty.game.hands.item !== n) throw new Error(`вещь ${n} в руку не легла`); } me.state &= 255; karpatyStep(40); }, items);
    const put = `(root, n) => { const c = karpaty.engine.camera, w = karpaty.engine.world, v = c.getWorldDirection(root.position.clone()), at = c.getWorldPosition(root.position.clone()); w.add(root); root.position.copy(w.worldToLocal(at.addScaledVector(v, 1.6))); karpatyStep(n); root.removeFromParent(); }`;
    await run('вещи', ([l, f]) => { const put = eval(f), art = karpaty.game.beings.art; for (const n of l) { karpatyLate.step = `вещь ${n}`; const v = art.createProp(n, 0); karpatyStep(1); put(v.root, 3); v.setDamage(1); put(v.root, 2); v.dispose(); } }, [props, put]);
    await run('напарник', ([l, f]) => { const put = eval(f), art = karpaty.game.beings.art; for (const m of karpaty.net.state.mates.filter((m) => m.id !== karpaty.net.state.me)) { /* грузят только того, кто рядом */ const v = art.createPartner(m.hero ? 'navy' : 'mustard', m.who); karpatyLate.step = `напарник ${m.who}`; put(v.root, 3); for (const n of l) { karpatyLate.step = `напарник ${m.who} держит ${n}`; v.setItem(n); put(v.root, 2); } v.dispose(); } }, [items, put]);
    await run('безбилетник тает', (f) => { const put = eval(f), v = karpaty.game.beings.art.createMonster('passenger'); put(v.root, 3); v.setDissolve?.(0.5); put(v.root, 3); v.dispose(); }, put);
    await run('вспышки', () => { const f = karpaty.game.beings.art.fx, c = karpaty.engine.camera, e = karpaty.engine.origin, at = c.getWorldPosition(c.position.clone()).add(e); for (const k of ['chips', 'sparks', 'dust', 'fade', 'window', 'blood', 'steam', 'glass', 'breath', 'snow', 'rust', 'ash']) { karpatyLate.step = `вспышка ${k}`; f.burst(k, at); karpatyStep(4); } });
    await run('окна', () => { const r = karpaty.game.roll; for (const [n, br, bo, w] of [['разбито', true, false, 0], ['щит', false, true, 0], ['щит шатается', true, true, 0.8]]) { karpatyLate.step = `окно: ${n}`; for (const g of r.glass) for (const q of g.panes) r.window(g.f, q.x, q.z, br, bo, w); karpatyStep(6); } for (const g of r.glass) for (const q of g.panes) r.window(g.f, q.x, q.z, false, false, 0); karpatyLate.step = 'лицо в окне'; for (const s of r.saloons.values()) for (const g of r.glass) for (const q of g.panes) s.figure(q.id, 1); karpatyStep(90); });
    for (const w of [2, 3, 1]) await run(`погода ${w}`, (w) => { karpaty.net.state.world.weather = w; karpatyStep(60); }, w);
    await mark('рубка ели'); await goto(p, POINTS.torch, 10);
    await run('рубка ели', () => { const d = karpaty.world.data, h = karpaty.game.hero.at; let k = -1, m = 1e9; for (let i = 0; i < d.count; i++) if (d.types[d.type[i]] === 'spruce') { const q = Math.hypot(d.x[i] - h.x, d.z[i] - h.z); if (q < m) { m = q; k = i; } } karpaty.world.hit(k, 1, 0); karpatyStep(10); karpaty.world.setObject(k, 1, 0); karpatyStep(400); });
    await mark('ель на путях'); await goto(p, POINTS.fallen, 10); await run('ель распилена', () => { const d = karpaty.world.data; for (let i = 0; i < d.count; i++) if (d.types[d.type[i]] === 'fallen') karpaty.world.setObject(i, 1, 0); karpatyStep(60); });
    for (const n of ['low', 'mid', 'high']) await run(`качество ${n}`, (n) => { karpaty.engine.quality = n; karpatyStep(20); }, n);
    const r = (all[quality] = await late(p)); r.long = []; tell(quality, r); bad += r.programs.length + r.buffers.length + r.textures.filter((q) => q.kpx >= 64 && !q.step.startsWith('качество')).length; // смена качества пересоздаёт буферы кадра: это не загрузка
    for (const e of new Set(p.errors)) console.log(`  консоль: ${e.slice(0, 200)}`);
  }));
  await b.close(); srv.close(); writeFileSync(`${out}/late.json`, JSON.stringify(all, null, 1)); console.log(bad ? `после загрузки появилось: ${bad}` : 'после загрузки не собралось и не залилось ничего'); process.exit(bad ? 1 : 0);
}
