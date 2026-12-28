// Плавность экрана выбора: обычный Chrome, обычное время, видеокарта Mini. Планшет 1194×834 и телефон 912×420, оба за столом выбора.
//   node tools/qa/smooth.mjs --build main [--dpr 2] [--sec 5] [--burn 30]      --burn — занять столько мс в каждом кадре: проверка обязана покраснеть
// Три отрезка: сразу после билета (мир ещё грузится), спокойно, листаем всех шестерых раз в 0,7 с. Код 1: меньше 55 к/с в спокойном или при листании, либо кадр дольше 100 мс там же. Загрузку только называем.
// Это Mini, а не iPad: зелёное здесь значит «слои не дороже прежних», живого планшета не заменяет.
import { BUILDS, SIZES, Stand, calm, sleep } from './stand.mjs';
import { NO_POLL } from './chrome.mjs';
import { ours } from './host.mjs';
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; }, build = arg('build', 'main'), root = join(BUILDS, build), sec = Number(arg('sec', '5')), dpr = Number(arg('dpr', '2')), burn = Number(arg('burn', '0')), out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty.shots/check', build, 'плавность')));
const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
rmSync(join(out, 'save.json'), { force: true }); mkdirSync(out, { recursive: true }); const lock = new Stand(); let red = 0, host = null, browser = null; await calm(); await lock.take();
try {
  const port = await free(), beat = await free(); host = spawn(join(root, 'host'), ['-dir', root, '-addr', `127.0.0.1:${port}`, '-save', join(out, 'save.json'), '-quiet', '-seed', '7', '-personal', '', '-new', '-chapter', '1'], { stdio: 'ignore', env: { ...process.env, FILM_TICK: String(beat) } }); process.on('exit', () => host?.kill('SIGTERM')); await ours(host, port, { root, quiet: true });
  const { chromium } = createRequire(join(process.env.PLAYWRIGHT ?? '/private/tmp/claude-501/pw', 'x.js'))('playwright-core'); browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', NO_POLL] });
  const pages = await Promise.all([0, 1].map(async (i) => { const c = await browser.newContext({ viewport: { width: SIZES[i][0], height: SIZES[i][1] }, deviceScaleFactor: dpr, hasTouch: true, isMobile: true }), p = await c.newPage(); await p.addInitScript((ms) => { const T = globalThis.beats = []; const f = (t) => { T.push(t); if (ms) for (const e = performance.now() + ms; performance.now() < e;); requestAnimationFrame(f); }; requestAnimationFrame(f); }, burn); await p.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 }); await p.locator('.tk-jackets label').nth(i).tap(); await p.locator('.tk-name').tap(); await p.keyboard.type(['Перший', 'Друга'][i]); return p; }));
  for (const p of pages) { await p.locator('form button.go').tap(); await sleep(300); const b = p.locator('.brightbar button.go'); if (await b.isVisible()) await b.tap(); }
  for (const p of pages) await p.locator('.choose').waitFor({ state: 'visible', timeout: 45000 });
  const part = async (name, strict, act) => { for (const p of pages) await p.evaluate(() => { globalThis.beats.length = 0; }); await act(); for (const [i, p] of pages.entries()) { const t = await p.evaluate(() => globalThis.beats.slice()), d = t.slice(1).map((v, k) => v - t[k]).sort((a, b) => a - b), fps = d.length ? 1000 * d.length / (t.at(-1) - t[0]) : 0, at = (q) => d[Math.min(d.length - 1, Math.floor(d.length * q))] ?? 0, r = { build, dpr, burn, part: name, screen: SIZES[i].join('×'), fps: +fps.toFixed(1), p95: +at(0.95).toFixed(1), worst: +(d.at(-1) ?? 0).toFixed(1), late: d.filter((v) => v > 25).length, frames: d.length }, ok = !strict || (fps >= 55 && r.worst <= 100); if (!ok) red++; appendFileSync(join(out, 'плавность.jsonl'), `${JSON.stringify(r)}\n`); console.log(`${strict ? (ok ? 'да ' : 'НЕТ') : '   '} ${name}, ${r.screen}: ${r.fps} к/с, 95 % кадров до ${r.p95} мс, худший ${r.worst} мс, дольше 25 мс ${r.late} из ${r.frames}`); } };
  await part('сразу после билета', false, () => sleep(sec * 600)); await sleep(4000);
  await part('спокойно', true, () => sleep(sec * 1000));
  await part('листаем шестерых', true, async () => { for (let k = 0; k < 6; k++) { await Promise.all(pages.map((p, i) => p.locator('.cz-zone').nth((k + i * 3) % 6).tap())); await sleep(700); } });
  for (const [i, p] of pages.entries()) await p.screenshot({ path: join(out, `${i}.jpg`), quality: 86 });
} catch (e) { red++; console.log(`НЕТ ${e.message.split('\n')[0]}`); } finally { await browser?.close().catch(() => {}); host?.kill('SIGTERM'); host = null; await sleep(200); lock.lend(); }
process.exit(red ? 1 : 0);
