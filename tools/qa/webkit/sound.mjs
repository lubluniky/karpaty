// Звук главы 1 в WebKit: вход пальцем, первое касание, первая реплика, все файлы, прерывание, немой 'running', сворачивание.
//   node tools/qa/webkit/sound.mjs [--server lin/karpaty-amd64] [--engine webkit|chromium] [--sec 8] [--out out/sound] [--part voice: без файлов и подделок; music: тема при сворачивании; memory: пять глав подряд]
// Нужны dist/ и сервер под эту машину. Прерывание и немой 'running' подделаны: проверяют игру, а не Safari. AAC здесь раскрывает не Apple, поэтому время и сдвиг на айпаде другие.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as pw from 'playwright';
import { ear } from '../ear.mjs';
import { ours } from '../host.mjs';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; }, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), out = arg('out', 'out/sound'), engine = arg('engine', 'webkit'), sec = Number(arg('sec', 8)); mkdirSync(out, { recursive: true });
let bad = 0; const t0 = Date.now(), all = {}, ok = (n, v, x = '') => { if (!v) bad++; console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}с  ${v ? 'хорошо' : 'ПЛОХО '}  ${n}  ${typeof x === 'string' ? x : JSON.stringify(x)}`); return !!v; }, say = (n, x) => { all[n] = x; console.log('       ', n, JSON.stringify(x)); };
const port = await new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
const srv = spawn(arg('server', 'lin/karpaty-amd64'), ['-quiet', '-dir', '.', '-addr', `127.0.0.1:${port}`, '-new', '-save', join(mkdtempSync(join(tmpdir(), 'sound-')), 's.json'), '-seed', '333'], { stdio: ['ignore', 'ignore', 'inherit'] }), base = `http://127.0.0.1:${port}/`; await ours(srv, port);

/** До кода игры: без рисования, события пальца, раскрытие файлов, рычаги для подделки. */
const spy = () => {
  for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements', 'clear', 'blitFramebuffer', 'generateMipmap']) WebGL2RenderingContext.prototype[k] = () => {};
  const read = WebGL2RenderingContext.prototype.getBufferSubData; WebGL2RenderingContext.prototype.getBufferSubData = function (t, o, a, ...r) { read.call(this, t, o, a, ...r); if (a instanceof Uint8Array) a.fill(255); };
  const s = (globalThis.spy = { ctx: null, made: 0, ev: [], st: [], calls: [], dec: { n: 0, bad: 0, ms: 0, max: 0 } });
  for (const e of ['pointerdown', 'touchstart', 'pointerup', 'touchend', 'click']) addEventListener(e, (q) => { if (s.ev.length < 40) s.ev.push([e, Math.round(performance.now()), q.isTrusted, s.ctx?.state ?? 'нет']); }, true);
  for (const e of ['pointerup', 'touchend', 'click', 'keydown']) addEventListener(e, (q) => { if (q.isTrusted) { s.gesture = e; setTimeout(() => { s.gesture = null; }); } }, true);
  const A = globalThis.AudioContext; globalThis.AudioContext = class extends A { constructor(...a) { super(...a); s.made++; s.ctx = this; s.st.push(['создан ' + super.state, Math.round(performance.now())]); this.addEventListener('statechange', () => s.st.push([this.state, Math.round(performance.now())])); }
    get state() { return s.fake ?? super.state; } get currentTime() { return s.frozen ?? super.currentTime; }
    // Этот WebKit касания не требует, живой Safari требует. Ставим его правило сами: до касания resume() висит. pointerdown и touchstart касанием не считаются.
    resume() { s.calls.push('resume'); if (!s.touched) { if (!s.gesture) return new Promise(() => {}); s.touched = true; s.woke = s.gesture; } s.fake = undefined; return super.resume(); } suspend() { s.calls.push('suspend'); s.frozen = undefined; return super.suspend(); } };
  const d = OfflineAudioContext.prototype.decodeAudioData; OfflineAudioContext.prototype.decodeAudioData = async function (b) { const t = performance.now(); s.dec.n++; try { return await d.call(this, b); } catch (e) { s.dec.bad++; throw e; } finally { const m = performance.now() - t; s.dec.ms += m; s.dec.max = Math.max(s.dec.max, m); } };
  globalThis.level = async (ms) => { const n = globalThis.karpaty.game.q.audio.stats().tap, a = n.context.createAnalyser(), f = new Float32Array(2048); a.fftSize = 2048; n.connect(a); let q = 0, k = 0; for (const end = performance.now() + ms; performance.now() < end;) { await new Promise((r) => setTimeout(r, 40)); a.getFloatTimeDomainData(f); for (const v of f) q += v * v; k += f.length; } n.disconnect(a); return +(10 * Math.log10(q / k + 1e-12)).toFixed(1); };
  let away = false; Object.defineProperty(document, 'hidden', { get: () => away }); Object.defineProperty(document, 'visibilityState', { get: () => (away ? 'hidden' : 'visible') }); globalThis.fold = (v) => { away = v; document.dispatchEvent(new Event('visibilitychange')); };
};
const b = await pw[engine].launch(engine === 'chromium' ? { args: ['--autoplay-policy=user-gesture-required'] } : {});
const c = await b.newContext({ viewport: { width: 1194, height: 834 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, locale: 'uk-UA' }), errors = [];
const clean = await c.newPage(); await clean.goto(base + 'stats');
say('контроль: чистая страница без касания', await clean.evaluate(async () => { const x = new AudioContext(), a = x.state; void x.resume().catch(() => {}); await new Promise((r) => setTimeout(r, 1000)); return { сразу: a, через1с: x.state, время: x.currentTime, Гц: x.sampleRate, session: !!navigator.audioSession }; })); await clean.close();
const p = await c.newPage(); p.setDefaultTimeout(90000); await p.addInitScript(ear); await p.addInitScript(spy);
p.on('pageerror', (e) => errors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' || /звук не/.test(m.text())) errors.push(m.text().slice(0, 200)); }); p.on('response', (r) => { if (r.status() >= 400 && !/favicon|personal/.test(r.url())) errors.push(`${r.status()} ${r.url()}`); });
const mid = async (s) => { const q = await p.locator(s).first().boundingBox(); await p.touchscreen.tap(q.x + q.width / 2, q.y + q.height / 2); }, S = () => p.evaluate(() => ({ state: spy.ctx?.state, t: spy.ctx?.currentTime, calls: spy.calls.splice(0) }));
try {
  await p.goto(`${base}?q=low&dpr=0.5&who=3`, { waitUntil: 'commit' }); await p.waitForSelector('.start .go'); await sleep(800);
  ok('до касания звука нет', await p.evaluate(() => spy.made === 0));
  await p.touchscreen.tap(600, 60); await sleep(1500); const a = await p.evaluate(() => ({ made: spy.made, st: spy.st, ev: spy.ev, t: spy.ctx?.currentTime, state: spy.ctx?.state, woke: spy.woke })); ok('первое касание титула: контекст один и идёт', a.made === 1 && a.state === 'running' && a.t > 0, a);
  if (arg('part') === 'music') {
    const themes = () => p.evaluate(() => ({ t: spy.ctx.currentTime, раз: globalThis.ear.starts.filter(([, d]) => d > 22 && d < 24).length })), hear = () => p.evaluate(() => globalThis.level(1500));
    await p.waitForFunction(() => globalThis.karpaty?.game?.q?.audio?.stats().tap && globalThis.ear.starts.some(([, d]) => d > 22 && d < 24), null, { timeout: 120000 }); await p.evaluate(() => { const a = globalThis.karpaty.game.q.audio; a.theme(null); globalThis.ear.starts.length = 0; a.theme('open'); }); await sleep(2500); /* первая за время загрузки уже доиграла */ const before = await themes(), l0 = await hear(); await p.evaluate(() => globalThis.fold(true)); await sleep(500); const x = await themes(), hid = await p.evaluate(() => spy.ctx.state); await sleep(4000); const y = await themes(); await p.evaluate(() => globalThis.fold(false)); await sleep(500); const l1 = await hear(), z = await themes();
    ok('тема: свернули на 4,5 с и вернули, продолжилась с места и одна', before.раз === 1 && z.раз === 1 && hid === 'suspended' && y.t === x.t && z.t > y.t && l1 > -60, { before, свёрнуто: [x, y], z, дБ: [l0, l1] });
    // Свернули, пока тема ещё едет: просим заново и тут же уходим.
    await p.evaluate(() => { const a = globalThis.karpaty.game.q.audio; a.theme(null); a.theme('open'); globalThis.fold(true); }); await sleep(2500); await p.evaluate(() => globalThis.fold(false)); await sleep(4500); const w = await themes(), l2 = await hear(); ok('тема: свернули сразу после просьбы, звучит одна', w.раз === 2 && l2 > -60, { w, дБ: l2 });
    await p.evaluate(() => globalThis.karpaty.game.q.audio.theme(null)); await sleep(4500); const l3 = await hear(); ok('тема убрана: второй копии под ней не было', l3 < l2 - 15, { дБ: l3 }); throw null;
  }
  if (arg('part') === 'memory') {
    await p.waitForFunction(() => globalThis.karpaty?.game?.q?.audio?.stats().tap, null, { timeout: 120000 });
    const rows = await p.evaluate(async () => { const a = globalThis.karpaty.game.q.audio, r = [], size = new Map(), f0 = globalThis.fetch; let ever = 0; const wait = (ms) => new Promise((q) => setTimeout(q, ms));
      globalThis.fetch = async (...q) => { const x = await f0(...q), k = /audio\/(?:voice|rare)\/(.+)\.m4a/.exec(String(q[0]))?.[1]; if (k && x.ok && !size.has(k)) { size.set(k, (await x.clone().arrayBuffer()).byteLength / 1e6); ever += size.get(k); } return x; };
      for (const n of [1, 2, 3, 4, 5, 1]) { a.warmup(n); await a.preload(n); const v = a.stats().bank.voice, own = Object.keys(v).filter((k) => k.startsWith(`scene.ch${n}.`)).slice(0, 8); for (const k of own) a.play(k); await wait(2500); const s = a.stats(), g = {}; for (const k of s.files) { const q = s.bank.files[k].group; g[q] = (g[q] ?? 0) + 1; } r.push({ глава: n, раскрыто: +s.pcm.toFixed(1), реплики: +s.said.toFixed(1), сжато: +s.held.reduce((q, k) => q + (size.get(k) ?? 0), 0).toFixed(2), безОчистки: +ever.toFixed(2), файлов: s.held.length, чужое: s.held.filter((k) => k.startsWith('scene.') && !k.startsWith(`scene.ch${n}.`)).length, группы: g }); } return r; });
    for (const q of rows) say('память', q); ok('прошлые главы отпущены', rows.every((q) => !q.чужое) && Math.abs(rows[5].раскрыто - rows[0].раскрыто) < 3 && Math.abs(rows[5].сжато - rows[0].сжато) < 0.5); throw null;
  }
  await mid('.tk-punch input'); await p.keyboard.type('Тарас'); await mid('.start .go'); if (await p.waitForSelector('.brightbar .go', { timeout: 8000 }).catch(() => null)) await mid('.brightbar .go'); const enter = Date.now();
  await p.waitForFunction(() => globalThis.ear.t0 > 0, null, { timeout: 180000 }); say('от входа до игры, с', (Date.now() - enter) / 1000);
  say('раскрыто к первому кадру', await p.evaluate(() => ({ ...spy.dec, pcm: globalThis.karpaty.game.q.audio.stats().pcm })));
  await sleep(sec * 1000);
  const q = await p.evaluate(() => { const E = globalThis.ear, r = (x) => +((x - E.t0) / 1000).toFixed(2); return { state: E.state.map(([t, s]) => [r(t), s]), level: E.level, quiet: E.quiet.map((x) => x.map(r)), asked: E.asked.map((o) => [r(o.t), o.name, o.sync, o.state, o.came?.[1]]), starts: E.starts.map(([t, d]) => [r(t), +d.toFixed(2)]), voice: globalThis.karpaty.game.q.audio.stats().bank.voice, pcm: globalThis.karpaty.game.q.audio.stats().pcm, dec: spy.dec }; });
  writeFileSync(join(out, engine + '-asked.json'), JSON.stringify(q)); say('звук', { просьб: q.asked.length, состояния: q.state, пик: q.level, тишина: q.quiet, pcm: q.pcm, dec: q.dec });
  // Реплику игра даёт после дел вдвоём, поэтому просим её сами, тем же audio.play, каким просит игра, впервые за страницу. По одной, чтобы не встали в очередь.
  const first = await p.evaluate(async () => { const au = globalThis.karpaty.game.q.audio, v = au.stats().bank.voice, E = globalThis.ear, r = []; for (const n of ['radio', 'scene.ch1.call.1', 'scene.ch1.first.2', 'scene.ch1.call.1']) { const k = E.starts.length, t = performance.now(), d = v[n]; au.play(n); let hit = null; while (!hit && performance.now() - t < 6000) { await new Promise((q) => setTimeout(q, 15)); hit = E.starts.slice(k).find(([, x]) => (d ? Math.abs(x - d) < 0.15 : true)); } const db = await globalThis.level(1000); r.push({ n, черезМс: hit && Math.round(hit[0] - t), дБ: db }); await new Promise((q) => setTimeout(q, ((d ?? 1) + 0.5) * 1000)); } return r; });
  ok('рация и первая реплика звучат с первой просьбы', first.every((x) => x.черезМс !== null && x.черезМс < 1500), first);
  if (arg('part') === 'voice') throw null;

  // Каждый файл главы 1, как его раскрывает игра.
  const f = await p.evaluate(async () => {
    const b = globalThis.karpaty.game.q.audio.stats().bank, list = [...Object.entries(b.files).filter(([, v]) => ['core', 'train', 'bed', 'more', 'ch1', 'music'].includes(v.group)).map(([k, v]) => [k, v.url, v.rate, v.sec, true]), ...Object.entries(b.voice).filter(([k]) => !k.startsWith('scene.') || k.startsWith('scene.ch1.')).map(([k, d]) => [k, `voice/${k}.m4a`, 24000, d, false])], root = performance.getEntriesByType('resource').find((r) => r.name.endsWith('/bank.json')).name.replace('bank.json', ''), r = { n: 0, voice: 0, errors: [], short: [], nomark: [], mark: [], ms: [], mb: 0 };
    for (const [k, u, rate, sec, bank] of list) try {
      const d = await (await fetch(root + u)).arrayBuffer(); r.mb += d.byteLength / 1e6; const t = performance.now(), x = await new OfflineAudioContext(1, 1, rate).decodeAudioData(d); r.ms.push(performance.now() - t); r.n++; if (!bank) r.voice++;
      if (Math.abs(x.duration - sec) > 0.15) r.short.push([k, sec, +x.duration.toFixed(3)]); if (x.sampleRate !== rate) r.errors.push([k, 'частота ' + x.sampleRate]);
      if (bank) { const c = x.getChannelData(0), e = Math.min(c.length, Math.floor((b.mark + 0.12) * rate)); let m = 0, at = 0; for (let i = 0; i < e; i++) if (Math.abs(c[i]) > m) { m = Math.abs(c[i]); at = i; } if (m > 0.2) r.mark.push((at / rate - b.mark) * 1000); else r.nomark.push([k, +m.toFixed(3)]); }
    } catch (e) { r.errors.push([k, String(e)]); }
    const s = r.ms.toSorted((a, z) => a - z); return { всего: list.length, раскрыто: r.n, голос: r.voice, errors: r.errors, длина: r.short, безМетки: r.nomark, сдвигМс: [Math.min(...r.mark), Math.max(...r.mark)], мсВсего: Math.round(s.reduce((a, z) => a + z, 0)), мсСредний: s[s.length >> 1], мсХудший: s.at(-1), мб: r.mb };
  }); ok('все файлы главы 1 раскрылись', f.раскрыто === f.всего && !f.errors.length, f);

  // Прерывание. Настоящий контекст остановлен, игре говорят 'interrupted'. Касаний нет.
  await p.evaluate(async () => { const c = spy.ctx; await AudioContext.prototype.suspend.call(c); }); await sleep(300); await S();
  await p.evaluate(() => { spy.calls = []; spy.fake = 'interrupted'; spy.ctx.dispatchEvent(new Event('statechange')); }); await sleep(1200); let s = await S(), t = s.t; const l1 = await p.evaluate(() => globalThis.level(1500)); s = { ...s, ...{ потом: (await S()).t } }; ok('1. interrupted: вернулся сам, без касания', s.state === 'running' && s.потом > t && l1 > -70, { ...s, дБ: l1 });
  // Говорит running, время стоит.
  await sleep(700); await S(); await p.evaluate(() => { spy.frozen = spy.ctx.currentTime; spy.ctx.dispatchEvent(new Event('statechange')); }); await sleep(2500); s = await S(); await sleep(500); const s2 = await S(); ok('2. running, а время стоит: один перезапуск, время пошло', s.calls.filter((x) => x === 'suspend').length === 1 && s.state === 'running' && s2.t > s.t, s);
  // Свернули на 3 с и вернули.
  const loops = () => p.evaluate(() => { const q = globalThis.karpaty.game.q.audio.stats(); return { t: spy.ctx.currentTime, st: spy.ctx.state, loops: q.loops.slice().sort().join(), starts: globalThis.ear.starts.length, long: globalThis.ear.starts.filter(([, d]) => d > 4).length }; });
  const l0 = await p.evaluate(() => globalThis.level(1500)); await S(); const x0 = await loops(); await p.evaluate(() => globalThis.fold(true)); await sleep(400); const x1 = await loops(); await sleep(3000); const x2 = await loops(); await p.evaluate(() => globalThis.fold(false)); await sleep(400); const x3 = await loops(), l2 = await p.evaluate(() => globalThis.level(1500));
  ok('3. свернули и вернули: время стояло, петли те же, второй раз не запущены', x1.st === 'suspended' && x2.t === x1.t && x3.st === 'running' && x3.loops === x0.loops && x3.long === x0.long && l2 > -70, { до: x0, свёрнуто: x2, после: x3, дБ: [l0, l2] });
  await p.evaluate(() => { globalThis.fold(true); globalThis.fold(false); }); await sleep(600); s = await S(); ok('3б. свернули и сразу вернули', s.state === 'running', s);
} catch (e) { if (e) ok('сценарий дошёл до конца', false, e.message.slice(0, 600)); }
ok('ошибок нет', !errors.length, [...new Set(errors)].slice(0, 8)); await b.close(); srv.kill(); console.log(bad ? `НЕ ПРОШЛО: ${bad}` : 'ВСЁ ПРОШЛО'); process.exit(bad ? 1 : 0);
