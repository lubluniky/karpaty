// Оба оставили на билете место 13 и нажали «Сесть». Обычный Chrome и обычное время, без часов стенда: здесь важен настоящий порядок «отказ, потом закрытие связи».
//   node tools/qa/place13.mjs --build main [--gap 0,3000]      gap — на сколько мс второй нажал позже. Код 1 — второго не пересадило или он увидел поломку
import { BUILDS, SIZES, Stand, calm, sleep } from './stand.mjs';
import { NO_POLL } from './chrome.mjs';
import { ours } from './host.mjs';
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; }, build = arg('build', 'main'), root = join(BUILDS, build), out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty.shots/check', build, 'место')));
const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
/** Что видно человеку: слова поверх мира и состояние связи. */
const look = () => { const see = (q) => { const e = document.querySelector(q); return e && !e.hidden && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, s = globalThis.karpaty?.net?.state; return { link: s?.link ?? '', reason: s?.reason ?? '', me: s?.me ?? 0, screen: ['.link', '.choose', '.load', '.brightbar', '.start'].find((q) => see(q)) ?? '', said: see('.link') || (see('.load') && document.querySelector('.load').innerText.match(/Поїзд[^\n]*|Поезд[^\n]*/)?.[0]) || '' }; };
let red = 0; const lock = new Stand();
for (const gap of arg('gap', '0,3000').split(',').map(Number)) {
  const dir = join(out, String(gap)); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); let host = null, browser = null; await calm(); await lock.take();
  try {
    const port = await free(), beat = await free(); host = spawn(join(root, 'host'), ['-dir', root, '-addr', `127.0.0.1:${port}`, '-save', join(dir, 'save.json'), '-quiet', '-seed', '7', '-personal', '', '-new', '-chapter', '1'], { stdio: 'ignore', env: { ...process.env, FILM_TICK: String(beat) } }); process.on('exit', () => host?.kill('SIGTERM')); await ours(host, port, { root, quiet: true });
    const { chromium } = createRequire(join(process.env.PLAYWRIGHT ?? '/private/tmp/claude-501/pw', 'x.js'))('playwright-core'); browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', NO_POLL] });
    const pages = await Promise.all([0, 1].map(async (i) => { const c = await browser.newContext({ viewport: { width: SIZES[i][0], height: SIZES[i][1] }, hasTouch: true, isMobile: true }), p = await c.newPage(); p.socks = 0; p.no = 0; p.on('websocket', (w) => { p.socks++; w.on('framereceived', (e) => { if (typeof e.payload !== 'string' && e.payload[0] === 2) p.no++; /* TagRefuse */ }); }); await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 }); await p.locator('.tk-name').tap(); await p.keyboard.type(['Перший', 'Друга'][i]); p.seat = await p.evaluate(() => [...document.querySelectorAll('.tk-jackets input')].findIndex((e) => e.checked)); return p; }));
    // к серверу стучится первая же кнопка после билета и яркости, поэтому оба доходят до неё и ждут друг друга
    for (const p of pages) { await p.locator('form button.go').tap(); await sleep(300); } const t0 = Date.now(), tale = []; const press = async (p) => { const b = p.locator('.brightbar button.go'); if (await b.isVisible()) await b.tap(); };
    await Promise.all(pages.map(async (p, i) => { await sleep(i * gap); await press(p); })); let was = ['', '']; let done = false;
    for (; Date.now() - t0 < 45000 && !done; await sleep(60)) { const v = await Promise.all(pages.map((p) => p.evaluate(look))); for (const [i, x] of v.entries()) { const k = JSON.stringify(x); if (k !== was[i]) { was[i] = k; tale.push([i, x]); console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(5)} с, экран ${i}: связь ${x.link}${x.reason && ` (${x.reason})`}, номер ${x.me}, видно ${x.screen || 'мир'}${x.said && ` «${x.said.slice(0, 90)}»`}`); } } done = v.every((x) => x.link === 'open' && x.screen === '.choose'); }
    await sleep(700); for (const [i, p] of pages.entries()) await p.screenshot({ path: join(dir, `${i}.jpg`), quality: 86 }); const seats = (await (await fetch(`http://127.0.0.1:${port}/stats`)).json()).seats, scare = tale.filter(([, x]) => x.link === 'refused' || x.screen === '.link').length;
    if (done) { // второго пересадили молча: вспомнит ли страница после обновления, где он теперь сидит
      const p = pages[1], say = async (t) => { let v = null; for (let k = 0; k < 100; k++) { v = await p.evaluate(look).catch(() => null); if (v && ((v.link === 'open' && v.screen === '.choose') || v.screen === '.link' || v.screen === '.start')) break; await sleep(100); } await sleep(500); v = await p.evaluate(look); console.log(`      ${t}: связь ${v.link}${v.reason && ` (${v.reason})`}, видно ${v.screen || 'мир'}${v.said && ` «${v.said}»`}`); return v; };
      await p.reload({ waitUntil: 'domcontentloaded' }); const v = await say('второй обновил страницу'); await p.screenshot({ path: join(dir, '1-обновил.jpg'), quality: 86 }); if (v.screen !== '.choose') { red++; console.log('НЕТ после обновления второй не вернулся на своё место сам'); }
      if (v.screen === '.link') { await p.locator('.link button').tap(); await sleep(400); await say('нажал кнопку на этом экране'); await p.screenshot({ path: join(dir, '1-нажал.jpg'), quality: 86 }); }
    }
    if (!done || scare) red++; console.log(`${done && !scare ? 'да ' : 'НЕТ'} разница ${gap} мс: ${done ? 'оба дошли до выбора' : 'до выбора дошли не оба'}, места ${JSON.stringify(seats)}, на билете оба на ${pages.map((p) => 13 + p.seat).join(' и ')}, подключений ${pages.map((p) => p.socks).join(' и ')}, отказов ${pages.map((p) => p.no).join(' и ')}, поломку видели ${scare} раз, снимки ${dir}`);
  } catch (e) { red++; console.log(`НЕТ разница ${gap} мс: ${e.message.split('\n')[0]}`); } finally { await browser?.close().catch(() => {}); host?.kill('SIGTERM'); host = null; await sleep(200); lock.lend(); }
}
process.exit(red ? 1 : 0);
