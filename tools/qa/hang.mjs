// Не виснет ли вход: по двое, с поломкой прямо во время входа — замерла страница, замерла или оборвалась связь, сокет молчит, ползут кадры, поезд едет, хост перезапустили.
//   tools/qa/gpu.sh hang --run '(cd server && go build -o ../karpaty-host ./cmd/karpaty) && node tools/qa/hang.mjs'      журнал каждой страницы и хоста в out/hang; ONLY=0,5 — случаи по номерам, AT=3 — столько входов разом
// Плохо: через LIMIT секунд после сборки мира герой не на месте. Рядом — сколько настоящих секунд висели слова «Шукаємо твоє місце» и «Господар не відповідає».
import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ours } from './host.mjs';
import { launch } from './page.mjs';

const LIMIT = Number(process.env.LIMIT ?? 45), AT = Number(process.env.AT ?? 3), wait = (ms) => new Promise((f) => setTimeout(f, ms)), dir = mkdtempSync(join(tmpdir(), 'hang-')), OUT = 'out/hang'; mkdirSync(OUT, { recursive: true });
/** when: socket — сокет создан, open — открыт, hello — пришло первое письмо; потом ms паузы. Что: page — страница стоит sec секунд; crawl — sec секунд каждый кадр по 1,3 с; ice — связь замерла на sec; cut — оборвалась; dead — этот сокет молчит навсегда, следующий живой. */
const f = (when, what, sec = 0, ms = 0) => ({ when, what, sec, ms }), CASES = [
  ['без поломок'], ['без поломок'], ['без поломок'],
  ['страница замерла до ответа', f('socket', 'page', 6)], ['страница замерла после ответа', f('hello', 'page', 6)], ['страница замерла на 15 с', f('open', 'page', 15)], ['кадры по 1,3 с', f('socket', 'crawl', 40)],
  ['связь замерла на 3 с', f('open', 'ice', 3)], ['связь замерла на 8 с', f('open', 'ice', 8)], ['связь замерла после ответа', f('hello', 'ice', 10)], ['связь замерла на 20 с', f('hello', 'ice', 20, 300)],
  ['обрыв до ответа', f('socket', 'cut')], ['обрыв после ответа', f('hello', 'cut')], ['обрыв через секунду', f('hello', 'cut', 0, 1000)],
  ['сокет молчит', f('socket', 'dead')], ['сокет замолчал после ответа', f('hello', 'dead')], ['сокет молчит, кадры по 1,3 с', f('socket', 'dead'), f('socket', 'crawl', 40)], ['сокет замолчал, кадры по 1,3 с', f('hello', 'dead'), f('hello', 'crawl', 40)],
  ['на ходу', 'move'], ['на ходу, страница замерла', 'move', f('hello', 'page', 5)], ['на ходу, обрыв', 'move', f('hello', 'cut')], ['на ходу, хост перезапущен при входе', 'move', f('hello', 'host')],
  ['обновил после обрыва', 'again'], ['обновил на ходу после обрыва', 'move', 'again'], ['мир не скачался, потом скачался', 'broken'], ['поезд молчит до кнопки, потом отвечает', 'mute'],
];
/** Посредник сети у каждой страницы свой. */
const proxy = async (to) => {
  const me = { mute: false }, all = new Set(), srv = createServer((a) => { const b = connect(to, '127.0.0.1'), pair = { a, b, ws: false }; all.add(pair); a.once('data', (d) => { pair.ws = /upgrade: websocket/i.test(d); if (pair.ws && me.mute) a.destroy(); }); for (const [p, q] of [[a, b], [b, a]]) { p.pipe(q); p.on('error', () => q.destroy()); p.on('close', () => { q.destroy(); all.delete(pair); }); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); const each = (g) => { for (const p of all) g(p); };
  return { me, port: srv.address().port, ice(on) { each((p) => { for (const s of [p.a, p.b]) on ? s.pause() : s.resume(); }); }, cut() { each((p) => p.a.destroy()); }, dead() { each((p) => { if (p.ws) { p.a.pause(); p.b.pause(); } }); }, close() { srv.close(); each((p) => p.a.destroy()); } };
};
/** В странице до её кода: журнал экрана по настоящим часам и поломки в нужный миг. */
const SPY = (faults) => {
  const L = (globalThis.hangs = { log: [], text: {}, made: 0, in: 0, frames: 0, socks: 0 }), T0 = performance.now(), now = () => +((performance.now() - T0) / 1000).toFixed(1); let was = '', last = performance.now(), crawl = 0;
  try { localStorage.setItem('kin.lit', '1'); } catch { /* закрыто */ }
  const raf = globalThis.requestAnimationFrame.bind(globalThis); globalThis.requestAnimationFrame = (g) => raf((t) => { g(t); }); const beat = () => { raf(beat); L.frames++; if (performance.now() < crawl) { const e = performance.now() + 1300; while (performance.now() < e); } }; raf(beat);
  const hit = (when) => { for (const q of faults) if (q.when === when && !q.used && !sessionStorage.getItem('hurt')) { q.used = true; setTimeout(() => sessionStorage.setItem('hurt', '1')); /* страница могла открыться заново: ломаем один раз */ setTimeout(() => { L.log.push(`${now()} ПОЛОМКА ${q.what} ${q.sec}`); if (q.what === 'page') { const e = performance.now() + q.sec * 1000; while (performance.now() < e); } else if (q.what === 'crawl') crawl = performance.now() + q.sec * 1000; else void globalThis.fault(q.what, q.sec); }, q.ms); } };
  const Real = globalThis.WebSocket; globalThis.WebSocket = class extends Real { constructor(...a) { super(...a); const n = ++L.socks; L.log.push(`${now()} сокет ${n}`); hit('socket'); this.addEventListener('open', () => { L.log.push(`${now()} сокет ${n} открыт`); hit('open'); }); this.addEventListener('message', () => { L.log.push(`${now()} сокет ${n}: первое письмо`); hit('hello'); }, { once: true }); this.addEventListener('close', (e) => L.log.push(`${now()} сокет ${n} закрыт ${e.code} ${e.reason}`)); } };
  setInterval(() => {
    const z = globalThis.karpaty, d = document.querySelector('.load'), s = z?.net.state, t = !d || d.hidden ? '' : d.querySelector('.load-what')?.textContent ?? '', b = d?.querySelector('button.go'), p = performance.now(), dt = (p - last) / 1000; last = p;
    if (t) L.text[t] = (L.text[t] ?? 0) + dt; const me = !!s && s.entities.has(s.me), on = !!z?.game.placed && me && s.link === 'open' && !t; if (z?.game.world && !L.made) L.made = now(); if (on && !L.in) L.in = now();
    const line = `«${t}»${b && !b.hidden ? ' КНОПКА' : ''} связь ${s?.link ?? '-'} ${s?.reason ?? ''} я ${me ? 'есть' : 'нет'} место ${z?.game.placed ? 'есть' : 'нет'} мир ${z?.game.world ? 'есть' : 'нет'}`; if (line !== was) { was = line; L.log.push(`${now()} кадр ${L.frames} ${line}`); }
  }, 100);
  const go = setInterval(() => { const q = document.querySelector('.tk-name input'), form = q?.closest('form'); if (!form || form.closest('section').hidden) return; clearInterval(go); setTimeout(() => { L.log.push(`${now()} нажал «Грати»`); if (globalThis.hero) form.querySelectorAll('input[name=jacket]')[1]?.click(); q.value = globalThis.hero ? 'Макс' : 'Оля'; q.dispatchEvent(new Event('input', { bubbles: true })); form.requestSubmit(); }, 300 + globalThis.hero * 400); }, 50);
};
const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
const kids = new Set(); process.on('exit', () => { for (const k of kids) k.kill('SIGKILL'); });
const host = async (save, port, log, ...more) => { const p = spawn('./karpaty-host', ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', ...more], { stdio: ['ignore', 'pipe', 'pipe'] }); kids.add(p); p.stdout.pipe(log, { end: false }); p.stderr.pipe(log, { end: false }); await ours(p, port); return { async down() { const o = new Promise((r) => p.once('exit', r)); p.kill('SIGTERM'); await Promise.race([o, wait(4000)]); kids.delete(p); } }; };
const browsers = []; const state = (p) => p.evaluate(() => ({ ...globalThis.hangs, world: !!globalThis.karpaty?.game.world })).catch(() => null);

async function run(n, name, opts, seed) {
  const faults = opts.filter((o) => typeof o === 'object'), move = opts.includes('move'), save = join(dir, `${n}.json`), log = createWriteStream(`${OUT}/${n}-host.txt`), port = await free(), nets = [], t0 = Date.now(); let h, b; const bad = [], seen = [];
  try {
    if (move) { const j = JSON.parse(seed); for (const p of j.players) Object.assign(p, { Frame: 2, X: 0, Y: 1.05, Z: p.Hero }); Object.assign(j.rules.Engine, { Fire: 95, Pressure: 100, Water: 95, Hand: false, Throttle: 26, Brake: 0, S: 300, V: 8 }); j.train.S = 300; writeFileSync(save, JSON.stringify(j)); }
    h = await host(save, port, log, ...(move ? [] : ['-new'])); b = await launch(); browsers.push(b);
    const pages = await Promise.all([0, 1].map(async (i) => {
      const net = await proxy(port); nets.push(net); net.me.mute = opts.includes('mute'); const c = await b.newContext({ viewport: { width: 640, height: 420 } }), p = await c.newPage(); p.bad = []; p.on('pageerror', (e) => p.bad.push(e.message)); p.on('console', (m) => { if (/сломалась|^сеть|вхожу/.test(m.text())) p.bad.push(m.text()); });
      await p.exposeFunction('fault', async (what, sec) => { if (what === 'ice') { net.ice(true); await wait(sec * 1000); net.ice(false); } else if (what === 'host') { if (i) return; await h.down(); h = await host(save, port, log); } else net[what](); });
      await p.addInitScript(`globalThis.hero=${i};(${SPY})(${JSON.stringify(faults)})`); await p.goto(`http://127.0.0.1:${net.port}/?q=low&dpr=1&who=3`, { timeout: 120000 }); if (opts.includes('broken')) await p.route('**/assets/world/ch1.bin', (r) => r.abort()); return p;
    }));
    // Загрузка сорвалась: слова и кнопка сразу, а не «Подаємо потяг» без конца. Потом сеть вернулась, страница обязана войти сама.
    if (opts.includes('broken')) await Promise.all(pages.map(async (p, i) => { const ok = await p.waitForFunction(() => { const d = document.querySelector('.load'), b = d?.querySelector('button.go'); return d && !d.hidden && b && !b.hidden; }, null, { timeout: 120000 }).then(() => true, () => false); if (!ok) bad.push(`${i ? 'второй' : 'первый'}: кнопки нет`); seen.push(`   кнопка ${ok ? 'есть' : 'НЕТ'}: ${await p.evaluate(() => document.querySelector('.load-what')?.textContent).catch(() => '?')}`); await p.unroute('**/assets/world/ch1.bin'); }));
    // Мир собран, а поезд молчит: на 20-й секунде кнопка, раньше её нет. Ответил — входим сами, без неё.
    if (opts.includes('mute')) await Promise.all(pages.map(async (p, i) => { const s = await p.waitForFunction(() => { const d = document.querySelector('.load'), b = d?.querySelector('button.go'), h = globalThis.hangs; return d && !d.hidden && b && !b.hidden && h.made ? [performance.now() / 1000 - h.made, d.querySelector('.load-what').textContent] : null; }, null, { timeout: 200000 }).then((q) => q.jsonValue(), () => null); if (!s || s[0] < 19 || s[0] > 25) bad.push(`${i ? 'второй' : 'первый'}: кнопка ${s ? `на ${s[0].toFixed(1)} с` : 'не появилась'}`); seen.push(`   кнопка через ${s?.[0].toFixed(1)} с после сборки мира: ${s?.[1]}`); await p.screenshot({ path: `${OUT}/${n}-knopka-${i}.png`, timeout: 20000 }).catch(() => {}); nets[i].me.mute = false; }));
    const arrive = async (tag) => { await Promise.all(pages.map(async (p, i) => {
      let made = 0, s; const from = Date.now(); for (;;) { s = await state(p); if (s?.in) break; if (s?.world && !made) made = Date.now(); if (made && Date.now() - made > LIMIT * 1000) break; if (Date.now() - from > 240000) break; await wait(500); }
      const words = Object.entries(s?.text ?? {}).map(([k, v]) => `${k} ${v.toFixed(1)} с`).join(', '); seen.push(`   ${tag}${i ? 'второй' : 'первый'}: мир на ${s?.made || '—'} с, в игре на ${s?.in || '—'} с, кадров ${s?.frames}, сокетов ${s?.socks}; ${words}${p.bad.length ? `; ${[...new Set(p.bad)].join('; ').slice(0, 300)}` : ''}`);
      writeFileSync(`${OUT}/${n}-${tag.trim() || 'вход'}-${i}.txt`, `${name}\n${(s?.log ?? []).join('\n')}\n`); if (!s?.in) { bad.push(`${tag}${i ? 'второй' : 'первый'} ${s?.world ? 'НЕ ВОШЁЛ' : 'мир не собрался'}`); await p.screenshot({ path: `${OUT}/${n}-${i}.jpg`, quality: 80, timeout: 20000 }).catch(() => {}); }
    })); };
    await arrive('');
    if (opts.includes('again') && !bad.length) { await wait(2000); nets[1].cut(); await wait(300); await Promise.all(pages.map((p) => p.reload({ timeout: 60000 }))); await arrive('снова '); }
  } catch (e) { bad.push(String(e.message).split('\n')[0]); } finally { await b?.close(); for (const q of nets) q.close(); await h?.down(); log.end(); }
  console.log(`${bad.length ? 'ПЛОХО ' : 'хорошо'} ${n}. ${name}, ${((Date.now() - t0) / 1000).toFixed(0)} с ${bad.join('; ')}\n${seen.join('\n')}`); return !bad.length;
}
const only = process.env.ONLY?.split(',').map(Number), list = CASES.map(([name, ...o], n) => [n, name, o]).filter(([n]) => !only || only.includes(n)); let seed = '';
if (list.some(([, , o]) => o.includes('move'))) { // одно настоящее сохранение на двоих, дальше правим числа
  const save = join(dir, 'seed.json'), log = createWriteStream(`${OUT}/seed-host.txt`), port = await free(), h = await host(save, port, log, '-new'), b = await launch();
  const pp = await Promise.all([0, 1].map(async (i) => { const p = await (await b.newContext({ viewport: { width: 320, height: 240 } })).newPage(); await p.goto(`http://127.0.0.1:${port}/?auto=1&q=low&hero=${i}`, { timeout: 120000 }); await p.waitForFunction(() => globalThis.karpaty?.game.placed, null, { timeout: 150000 }); return p; })); void pp; await wait(2000); await b.close(); await h.down(); seed = readFileSync(save, 'utf8'); console.log(`сохранение готово, игроков ${JSON.parse(seed).players?.length}`);
}
let good = 0; const q = [...list]; await Promise.all(Array.from({ length: AT }, async (_, k) => { await wait(k * 1500); for (let c; (c = q.shift());) if (await run(...c, seed)) good++; })); console.log(`${good} из ${list.length} входов по двое целы`); process.exit(good === list.length ? 0 : 1);
