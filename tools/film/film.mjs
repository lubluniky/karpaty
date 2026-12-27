// Съёмка кадр за кадром: страница стоит, пока не позовут; картинка сразу в ffmpeg, звук из самой игры тем же ходом часов.
//   node tools/film/film.mjs try --page 'index.html?auto=1&fake=1&bot=1&spot=forest' --from 60 --frames 300 --out out/film/try.mp4
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { openFrozen, serve } from '../qa/page.mjs';

// FILM_SOFT=1: проверить пилота без видеокарты (Builder). Только запись ленты, снимать так нельзя.
const SOFT = process.env.FILM_SOFT === '1', GL = ['--no-sandbox', '--use-gl=angle', '--ignore-gpu-blocklist', ...(SOFT ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--use-angle=gl-egl', '--js-flags=--expose-gc'])], KEY = '--disable-features=';
/** Через 120 с после запуска Chromium опрашивает видеокарту, и её процесс порой падает: кадры пропадают. Второй ключ --disable-features перебил бы список Playwright, поэтому берём его из живого браузера и дополняем. */
let calm = null; const flags = () => { for (const d of readdirSync('/proc')) { if (!/^\d+$/.test(d)) continue; try { const stat = readFileSync(`/proc/${d}/stat`, 'utf8'); if (Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]) === process.pid) { const a = readFileSync(`/proc/${d}/cmdline`, 'utf8').split('\0').filter((x) => x.startsWith(KEY)); if (a.length) return a; } } catch { /* уже ушёл */ } } throw new Error('не нашёл ключей браузера'); };
const start = async (o) => (await import('playwright')).chromium.launch({ ...(SOFT ? {} : { channel: 'chromium' }), ...o });
const launch = async () => { const o = await (calm ??= (async () => { const b = await start({ args: GL }); try { const was = flags(), all = [...new Set([...was.flatMap((x) => x.slice(KEY.length).split(',')), 'CollectWebGPUSupportMetrics'])].filter(Boolean); console.log(`браузер: отключено ${all.length} функций, среди них CollectWebGPUSupportMetrics`); return { args: [...GL, KEY + all.join(',')], ignoreDefaultArgs: was }; } finally { await b.close(); } })()); const b = await start(o); return b; };

const args = process.argv.slice(2), cmd = args[0], flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, has = (n) => args.includes(`--${n}`);
export const SIZE = flag('size', '1920x1080'), RATE = 48000, FPS = 60, read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8'), inject = read('./page.js'), pilot = read('./pilot.js');

/** Страница с кино внутри. frames — сколько кадров звука заготовить. */
export async function open(browser, base, page, { mode, frames = 60, size = SIZE, hero = 0, tape = null, story = hero, prepare } = {}) {
  const [width, height] = size.split('x').map(Number), c = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  await c.addInitScript({ content: `(${inject})(${JSON.stringify({ mode, frames, rate: RATE, fps: FPS })});\n(${mode === 'record' || mode === 'replay' ? `(${pilot})(${JSON.stringify({ hero, fps: FPS, story })})` : '0'});${tape ? `globalThis.karpatyFilm.tape = ${tape};` : ''}\ntry { localStorage.setItem('kin.set', JSON.stringify({ fov: 60, quality: 'high' })); localStorage.setItem('kin.lit', '1'); } catch {}` }); // обзор из настроек игры: на 16:9 по ширине выходит 91°, как на iPad при обычных 70° по вертикали
  if (SOFT) await c.addInitScript(() => { for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements']) { const f = WebGL2RenderingContext.prototype[k]; WebGL2RenderingContext.prototype[k] = function (...a) { if (globalThis.karpatyDraws) f.apply(this, a); }; } });
  // В кадре остаётся мир и реплики: подсказки, задания и подписи игра рисует, но мы их прячем.
  // Для ролика: подсказки спрятаны, субтитры в полтора раза крупнее (читать с телефона), на последнем экране только объявление.
  if (mode === 'replay') await c.addInitScript(() => { const go = () => { const q = document.createElement('style'); q.textContent = '.hud>*:not(.radio):not(.dim):not(.hit){visibility:hidden!important}.hud .radio{top:auto!important;width:min(51em,72vw)!important;margin-left:calc(min(51em,72vw)/-2)!important}.radio b{font-size:22.5px!important}.radio p{font-size:25px!important}.end small{display:none}'; document.head.append(q); }; if (document.head) go(); else addEventListener('DOMContentLoaded', go); });
  if (prepare) await prepare(c);
  browser.karpaty = { [`${size}@1false`]: c }; const p = await openFrozen(browser, base, { page }, { size, dpr: 1 }).catch(async (e) => { const q = c.pages()[0]; if (q) { console.error(`герой ${hero} не поднялся:`, q.errors, await q.evaluate(() => [document.documentElement.outerHTML.slice(0, 200), document.body.innerText.slice(0, 300), globalThis.karpaty?.net?.state?.link]).catch((x) => x.message)); await q.screenshot({ path: `out/film/stuck${hero}.png`, timeout: 5000 }).catch(() => 0); } throw e; });
  const name = await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), i = g?.getExtension('WEBGL_debug_renderer_info'); return i ? String(g.getParameter(i.UNMASKED_RENDERER_WEBGL)) : '?'; });
  if (/llvmpipe|swiftshader/i.test(name) && !(SOFT && cmd !== 'reel')) throw new Error(`рисует процессор: ${name}`);
  await p.evaluate(() => globalThis.karpatyFilm.idle()); return p;
}
/** ffmpeg, который ест кадры со входа. */
export function reel(file) {
  mkdirSync(dirname(file), { recursive: true });
  const f = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',  '-c:v', 'libx264', '-threads', '3', '-preset', 'medium', '-crf', '19', '-maxrate', '7500k', '-bufsize', '12M', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-bf', '2', file], { stdio: ['pipe', 'inherit', 'inherit'] });
  const end = new Promise((ok, no) => f.on('exit', (c) => (c ? no(new Error(`ffmpeg: код ${c}`)) : ok())));
  return { write: (b) => new Promise((r) => { if (f.stdin.write(b)) r(); else f.stdin.once('drain', r); }), end: () => { f.stdin.end(); return end; } };
}
/** Зависшая вкладка не должна держать съёмку вечно: называем кадр и падаем. */
const soon = (what, name) => { let t; return Promise.race([what, new Promise((_, no) => { t = setTimeout(() => no(new Error(name)), 40e3); })]).finally(() => clearTimeout(t)); };
export async function shoot(p, file, from, frames) {
  const t0 = Date.now(), cdp = await p.context().newCDPSession(p), r = reel(file.replace(/\.mp4$/, '.v.mp4')), rolled = await p.evaluate(() => globalThis.karpatyFilm.roll());
  if (from) { await p.evaluate(async (n) => { const f = globalThis.karpatyFilm; f.blind(true); await f.ticks(n - 2); f.blind(false); await f.ticks(2); }, from); }
  const t1 = Date.now(), size = [], thin = []; let bytes = 0;
  const grab = () => cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 98, optimizeForSpeed: true });
  try { for (let i = 0; i < frames; i++) {
    await soon(p.evaluate(() => globalThis.karpatyFilm.tick()), `кадр ${i}: игра не дошла`);
    const s = await soon(grab().catch(() => new Promise((ok) => setTimeout(ok, 500)).then(grab)), `кадр ${i}: снимок не пришёл`), b = Buffer.from(s.data, 'base64'); bytes += b.length; await r.write(b);
    // Пустой тёмный экран без мира весит в разы меньше соседних кадров: сохраняем его и состояние игры. Финальный экран попадёт сюда же, это нормально.
    size.push(b.length); const usual = [...size].sort((x, y) => x - y)[size.length >> 1]; if (b.length < Math.max(usual * 0.35, 90e3)) { if (!thin.length) { writeFileSync(file.replace(/\.mp4$/, `.pusto-${i}.jpg`), b); console.log(`ПУСТОЙ КАДР? ${file} кадр ${i}, шаг ${from + i}:`, JSON.stringify(await p.evaluate(() => globalThis.karpatyFilm.look?.() ?? null)), [...new Set(p.errors)].slice(-3)); } thin.push(i); }
  } } catch (e) { await r.end().catch(() => 0); throw e; }
  await r.end(); const t2 = Date.now(), n = await p.evaluate(() => globalThis.karpatyFilm.wav()); let pcm = null;
  if (n) { const a = []; for (let i = 0; i < n; i += 6e6) a.push(Buffer.from(await p.evaluate(([x, k]) => globalThis.karpatyFilm.chunk(x, k), [i, 6e6]), 'base64')); pcm = Buffer.concat(a).subarray(Math.round(from * RATE / FPS) * 8); writeFileSync(file.replace(/\.mp4$/, '.f32'), pcm); }
  // Сборка без звука: дорожка честно немая, и об этом сказано вслух. Чужого не подкладываем.
  if (!pcm) { console.error('В ЭТОЙ СБОРКЕ НЕТ ЗВУКА: дорожка будет немой'); writeFileSync(file.replace(/\.mp4$/, '.f32'), Buffer.alloc(Math.round(frames * RATE / FPS) * 8)); }
  const seen = await p.evaluate(([a, b]) => (globalThis.karpatyFilm.heardPlays ?? []).filter((x) => x[0] >= a && x[0] < b), [from, from + frames]); writeFileSync(file.replace(/\.mp4$/, '.plays.json'), JSON.stringify(seen.map((x) => [x[0] - from, ...x.slice(1)])));
  console.log(JSON.stringify({ file, frames, rolled, skipMs: t1 - t0, perFrameMs: Math.round((t2 - t1) / frames), jpegMB: Math.round(bytes / 1e6), thin: thin.length ? [thin[0], thin.at(-1), thin.length] : 0, pcm: pcm?.length ?? 0, errors: [...new Set(p.errors)].filter((e) => !/Failed to load/.test(e)).map((e) => e.slice(0, 120)).slice(0, 8) }));
}
/** Склеить картинку со звуком. */
export const mux = (file) => new Promise((ok, no) => {
  const a = file.replace(/\.mp4$/, '.f32'), v = file.replace(/\.mp4$/, '.v.mp4');
  spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', v, '-f', 'f32le', '-ar', String(RATE), '-ac', '2', '-i', a, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', file], { stdio: 'inherit' }).on('exit', (c) => (c ? no(new Error('mux')) : ok()));
});

if (cmd === 'try') {
  const srv = await serve(), b = await launch(), from = Number(flag('from', '60')), frames = Number(flag('frames', '300')), out = flag('out', 'out/film/try.mp4');
  try { const p = await open(b, srv.url, flag('page', 'index.html?auto=1&fake=1&bot=1&spot=forest'), { mode: 'fake', frames: from + frames, prepare: flag('init') ? (c) => c.addInitScript({ content: flag('init') }) : null }); await shoot(p, out, from, frames); await mux(out); } finally { await b.close(); srv.close(); }
}

const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
/** Запись: оба героя играют на настоящем сервере, такт сервера — каждый третий кадр. Рисовать не нужно, поэтому быстрее жизни. */
if (cmd === 'record') {
  const out = flag('out', 'out/film/tape'), [port, beat] = await Promise.all([free(), free()]), seed = flag('seed', '333'), max = Number(flag('sec', '240')) * FPS, t0 = Date.now(); mkdirSync(out, { recursive: true });
  const srv = spawn(flag('server', '../../film-bin/karpaty-film'), ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', `${out}/save-${process.pid}.json`, '-new', '-quiet', '-seed', seed, ...(flag('story') ? ['-mate'] : [])], { stdio: ['ignore', 'inherit', 'inherit'], env: { ...process.env, FILM_TICK: String(beat) } }), base = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) { if (await fetch(base).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }
  const solo = flag('story'), bs = await Promise.all(solo ? [launch()] : [launch(), launch()]);
  try {
    const ps = await Promise.all(bs.map((b, hero) => open(b, base, `index.html?auto=1&hero=${hero}&name=${hero ? 'Друга' : 'Перший'}&q=low`, { mode: 'record', hero, size: '960x540', story: solo ?? hero })));
    await Promise.all(ps.map((p) => p.evaluate(() => { globalThis.karpatyFilm.blind(true); }))); console.log('обе страницы готовы', Date.now() - t0, 'мс');
    let n = 0; for (; n < max; n += 3) {
      const heard = await Promise.all(ps.map((p) => p.evaluate(async () => { await globalThis.karpatyFilm.ticks(3); return globalThis.karpatyFilm.heard; })));
      if (!(await fetch(`http://127.0.0.1:${beat}/tick`)).ok) throw new Error('сервер не сделал такт');
      await Promise.all(ps.map((p, i) => p.evaluate(async (was) => { const f = globalThis.karpatyFilm; for (let k = 0; k < 40 && f.heard === was; k++) await new Promise((r) => setTimeout(r, 1)); }, heard[i])));
      if (n % 1200 === 0) console.log(n / FPS, 'с игры,', Math.round((Date.now() - t0) / 1000), 'с жизни', JSON.stringify(await ps[0].evaluate(() => globalThis.karpatyFilm.look())));
      if (await ps[0].evaluate(() => globalThis.karpatyFilm.done)) break;
    }
    for (const [i, p] of ps.entries()) { writeFileSync(`${out}/${i}.json`, await p.evaluate(() => JSON.stringify(globalThis.karpatyFilm.tape))); console.log(`— герой ${i}:`, (await p.evaluate(() => (globalThis.karpatyFilm.tape.notes ?? []).map((x) => `${(x[0] / 60).toFixed(1)} ${x.slice(1).map((y) => (typeof y === 'number' ? Math.round(y * 100) / 100 : typeof y === 'string' ? y : JSON.stringify(y))).join(' ')}`))).join('\n   ')); console.log([...new Set(p.errors)].slice(0, 6)); }
    console.log(`записано ${n / FPS} с за ${Math.round((Date.now() - t0) / 1000)} с`);
  } finally { await Promise.all(bs.map((b) => b.close())); srv.kill('SIGTERM'); }
}
if (cmd === 'cut') {
  const srv = await serve(), b = await launch(), hero = Number(flag('hero', '0')), from = Math.round(Number(flag('at', '0')) * FPS), frames = Math.round(Number(flag('len', '5')) * FPS), out = flag('out', 'out/film/cut.mp4');
  try { const p = await open(b, srv.url, `index.html?auto=1&hero=${hero}&name=${hero ? 'Друга' : 'Перший'}`, { mode: 'replay', hero, tape: readFileSync(`${flag('tape', 'out/film/tape')}/${hero}.json`, 'utf8'), frames: from + frames }); await shoot(p, out, from, frames); } finally { await b.close(); srv.close(); }
}

/** Обзор ленты: кадр каждые --every секунд, общими листами 5×6. */
if (cmd === 'peek') {
  const srv = await serve(), b = await launch(), hero = Number(flag('hero', '0')), tape = JSON.parse(readFileSync(`${flag('tape', 'out/film/tape')}/${hero}.json`, 'utf8')), from = Math.round(Number(flag('at', '0')) * FPS), to = Math.min(tape.keys.length, Math.round(Number(flag('to', '999')) * FPS)), every = Math.round(Number(flag('every', '2')) * FPS), dir = `out/film/peek${hero}${flag('tag', '')}`, t0 = Date.now();
  mkdirSync(dir, { recursive: true });
  try {
    const p = await open(b, srv.url, `index.html?auto=1&hero=${hero}&name=${hero ? 'Друга' : 'Перший'}`, { mode: 'replay', hero, tape: JSON.stringify(tape), size: flag('size', '960x540') }), jump = (n) => p.evaluate(async (k) => { const f = globalThis.karpatyFilm; f.blind(true); await f.ticks(Math.max(0, k - f.step - 3)); f.blind(false); await f.ticks(k - f.step); }, n);
    let i = 0; for (let n = from; n < to; n += every) { await jump(n || 1); writeFileSync(`${dir}/${String(i++).padStart(3, '0')}.jpg`, await p.screenshot({ type: 'jpeg', quality: 90 })); }
    await new Promise((r) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${dir}/%03d.jpg`, '-vf', `scale=480:-1,tile=${flag('tile', '4x5')}`, `${dir}/sheet%d.jpg`]).on('exit', r)); console.log(`герой ${hero}: ${i} кадров за ${Math.round((Date.now() - t0) / 1000)} с`, [...new Set(p.errors)].slice(0, 4));
  } finally { await b.close(); srv.close(); }
}

/** Весь ролик из ленты: сцены scenes.json снимаются одновременно, каждая своим Хромиумом, потом встык. Вкладка упала на занятой карте — сцена снимается заново целиком, до трёх раз. */
if (cmd === 'reel' || cmd === 'scout') {
  const t0 = Date.now(), dir = flag('tape', 'out/film/tape'), list = JSON.parse(read(flag('scenes', './scenes.json'))).filter((s) => !flag('only') || flag('only').split(',').includes(s.name)), out = flag('out', 'out/film/kintseva.mp4'), reels = {}, roll = (s) => (reels[`${s.tape ?? ''}${s.hero}`] ??= JSON.parse(readFileSync(`${dir}${s.tape ? `-${s.tape}` : ''}/${s.hero}.json`, 'utf8'))), srv = await serve(), jobs = Number(flag('jobs', '6')), queue = [], parts = flag('parts', 'out/film/parts'), build = readFileSync('dist/index.html', 'utf8'), own = readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((x) => x.includes("mode === 'replay'")).join(''); mkdirSync(parts, { recursive: true });
  for (const s of list) { const n = roll(s).notes.filter((x) => x[1] === s.after)[s.nth ?? 0]; if (!n && s.maybe) { console.log(`сцены ${s.name} в этот раз не случилось`); s.skip = true; continue; } if (!n) throw new Error(`сцена ${s.name}: на ленте нет «${s.after}»`); s.from = Math.max(0, Math.round(n[0] + s.shift * FPS)); s.frames = Math.round(s.len * FPS); s.file = `${parts}/part-${s.name}.mp4`; s.key = createHash('sha256').update(JSON.stringify([s.name, s.hero, s.from, s.frames, SIZE]) + readFileSync(`${dir}${s.tape ? `-${s.tape}` : ''}/${s.hero}.json`) + build + inject + own).digest('hex'); if (s.from + s.frames > roll(s).keys.length) throw new Error(`сцена ${s.name}: лента короче`); const kept = existsSync(`${s.file}.key`) && readFileSync(`${s.file}.key`, 'utf8') === s.key; if (kept && cmd === 'reel') console.log(`сцена ${s.name}: уже снята`); else queue.push(s); }
  for (const x of list.filter((y) => y.skip)) list.splice(list.indexOf(x), 1);
  // Прикинуть сцены до съёмки: по кадру в секунду (--per — чаще), без звука, лист на сцену.
  if (cmd === 'scout') {
    const step = Math.round(FPS / Number(flag('per', '1'))); rmSync('out/film/scout', { recursive: true, force: true });
    const by = {}; for (const s of [...list].sort((a, b) => a.from - b.from)) (by[`${s.tape ?? ''}${s.hero}`] ??= []).push(s);
    await Promise.all(Object.values(by).map(async (set) => { const b = await launch(); try {
      const h = set[0].hero, p = await open(b, srv.url, `index.html?auto=1&hero=${h}&name=${h ? 'Друга' : 'Перший'}${SOFT ? '&q=low' : ''}`, { mode: 'replay', hero: h, tape: JSON.stringify(roll(set[0])), size: SOFT ? '640x360' : '960x540' }); await p.evaluate(() => { globalThis.karpatyDraws = true; });
      for (const s of set) { const d = `out/film/scout/${s.name}`; mkdirSync(d, { recursive: true }); let i = 0;
        for (let n = s.from; n < s.from + s.frames; n += step) { await p.evaluate(async (k) => { const f = globalThis.karpatyFilm; f.blind(true); await f.ticks(Math.max(0, k - f.step - 3)); f.blind(false); await f.ticks(k - f.step); }, n || 1); writeFileSync(`${d}/${String(i++).padStart(3, '0')}.jpg`, await p.screenshot({ type: 'jpeg', quality: 88, timeout: 300e3 })); }
        await new Promise((ok) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${d}/%03d.jpg`, '-vf', `scale=640:-1,tile=3x${Math.ceil(i / 3)}`, '-frames:v', '1', `out/film/scout/${s.name}.jpg`]).on('exit', ok).on('error', ok)); console.log(s.name, i, `${Math.round((Date.now() - t0) / 1000)} с`, [...new Set(p.errors)].slice(0, 3)); }
    } finally { await b.close(); } })); srv.close(); process.exit(0);
  }
  queue.sort((a, b) => b.from / 8 + b.frames - a.from / 8 - a.frames); // долгие первыми: хвост короче
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => { for (let s; (s = queue.shift()); ) for (let go = 1; go; ) { const b = await launch(); try { const p = await open(b, srv.url, `index.html?auto=1&hero=${s.hero}&name=${s.hero ? 'Друга' : 'Перший'}`, { mode: 'replay', hero: s.hero, tape: JSON.stringify(roll(s)), frames: s.from + s.frames }); rmSync(`${s.file}.key`, { force: true }); await shoot(p, s.file, s.from, s.frames); writeFileSync(`${s.file}.key`, s.key); go = 0; } catch (e) { console.log(`сцена ${s.name}, попытка ${go}: ${e.message.split('\n')[0]}`); if (++go > 3) throw e; } finally { await b.close(); } } })); srv.close();
  // Звук режем по тем же кадрам; на стыке 8 мс схода к нулю, чтобы не щёлкало.
  const F = Math.round(RATE * 0.008), pcm = list.map((s) => { const b = readFileSync(s.file.replace('.mp4', '.f32')), a = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = a.length / 2; for (let i = 0; i < F; i++) for (const k of [i, n - 1 - i]) { a[k * 2] *= i / F; a[k * 2 + 1] *= i / F; } if (n !== s.frames * RATE / FPS) throw new Error(`${s.name}: звука ${n}, а кадров на ${s.frames * RATE / FPS}`); return Buffer.from(a.buffer); });
  writeFileSync(out.replace('.mp4', '.f32'), Buffer.concat(pcm)); writeFileSync('out/film/list.txt', list.map((s) => `file '${resolve(s.file.replace('.mp4', '.v.mp4'))}'\n`).join(''));
  await new Promise((ok, no) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', 'out/film/list.txt', '-c', 'copy', out.replace('.mp4', '.v.mp4')], { stdio: 'inherit' }).on('exit', (c) => (c ? no(new Error('склейка')) : ok()))); await mux(out); for (const e of ['.v.mp4', '.f32']) rmSync(out.replace('.mp4', e), { force: true });
  console.log(`ролик ${out}: ${list.reduce((n, s) => n + s.frames, 0) / FPS} с, снят за ${Math.round((Date.now() - t0) / 1000)} с`);
}
