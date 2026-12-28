// Один человек открывает игру в настоящем Chrome: входит через билет, идёт, перезагружает, оказывается там же.
//   node tools/qa/evening.mjs <адрес> <снимок.png>     PLAYWRIGHT=<папка, где стоит playwright-core>
// Код 1, если что-то не вышло. Без окна, видеокарта под общим замком (см. tools/shot.mjs).
import { createRequire } from 'node:module';
import { mkdirSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';

const [url, png] = process.argv.slice(2), lock = '/tmp/karpaty-gpu.lock', sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { chromium } = createRequire(join(process.env.PLAYWRIGHT ?? process.cwd(), 'x.js'))('playwright-core');
for (const end = Date.now() + 240e3; ; ) { try { mkdirSync(lock); break; } catch { if (Date.now() > end) { console.error('видеокарта занята, замок', lock); process.exit(3); } await sleep(10); } } // стенды спрашивают каждые 10 мс: раз в секунду карту не взять никогда
let browser, code = 0; const bad = [], lost = new Set();
try {
  browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
  const p = await browser.newPage({ viewport: { width: 1440, height: 810 } });
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) bad.push(m.text()); }); p.on('pageerror', (e) => bad.push(e.message));
  p.on('response', (r) => { const f = new URL(r.url()).pathname; if (r.status() < 400 || f === '/favicon.ico') return; if (/^\/assets\//.test(f)) lost.add(f); else bad.push(`${r.status()} ${f}`); }); // вместо моделей, которых ещё нет, клиент ставит болванки
  const me = () => p.evaluate(() => { const z = globalThis.karpaty, h = z?.game?.hero, s = z?.net?.state; return h && s ? { frame: h.frame, x: h.x, z: h.z, link: s.link, placed: z.game.placed, chapter: s.chapter, quests: s.quests.length } : null; });
  let early = false; const enter = async (name) => {
    // Жмём, как только билет виден, не дожидаясь загрузки: однажды такие игроки оставались стоять. После перезагрузки билета может не быть, игра сама сажает на место.
    const t = Date.now(), form = p.locator('form').first(), box = form.locator('input:not([type=radio])').first(); let had = '';
    for (let i = 0; !(await box.isVisible().catch(() => false)) && !(await me().catch(() => null))?.placed; i++) { if (i > 900) throw new Error('нет ни билета, ни игры'); await sleep(100); }
    if (await box.isVisible()) {
      had = await box.inputValue(); if (!had) await box.fill(name); early ||= await p.evaluate(() => document.documentElement.dataset.ready !== '1');
      await form.locator('button[type=submit]').click();
    } else had = name;
    // Первый вход спрашивает яркость: жмём то же, что и человек.
    for (let i = 0; i < 600; i++) { const m = await me(), more = p.locator('button.go:visible'); if (!m?.placed) for (const x of await more.all()) if (!(await x.evaluate((e) => !!e.closest('form'), null, { timeout: 300 }).catch(() => true))) await x.click({ timeout: 2000 }).catch(() => {}); if (m?.placed && m.link === 'open') return { ...m, had, sec: ((Date.now() - t) / 1000).toFixed(1) }; await sleep(100); }
    throw new Error(`не вошёл: ${JSON.stringify(await me())}`);
  };
  // Экран выбора попутчика: один человек берёт первого и едет. После перезагрузки персонаж уже есть, экрана не будет.
  const pick = async () => {
    const box = p.locator('.choose'), go = p.locator('.cz-deeds .go'); let took = false;
    for (let i = 0; i < 300; i++) {
      if (!(await box.isVisible().catch(() => false))) { if (took || i > 20) return took; await sleep(100); continue; }
      if (!took) { await p.locator('.cz-zone').first().click({ timeout: 2000 }).catch(() => {}); await sleep(700); }
      if (await go.isVisible().catch(() => false)) { await go.click({ timeout: 2000 }).catch(() => {}); took = true; }
      await sleep(500);
    }
    throw new Error('экран выбора не отпускает одного игрока');
  };
  const net = await p.context().newCDPSession(p), slow = (v) => net.send('Network.emulateNetworkConditions', { offline: false, latency: v ? 5 : 0, downloadThroughput: v, uploadThroughput: v }); await net.send('Network.enable'); await slow(8e6); // как домашний Wi-Fi, 64 Мбит/с
  const t0 = Date.now(); await p.goto(url, { timeout: 60000 }); const a = await enter('Гість'); await slow(-1);
  console.log(`вошёл за ${((Date.now() - t0) / 1000).toFixed(1)} с: глава ${a.chapter}, вагон ${a.frame}${early ? ', нажал ещё во время загрузки' : ''}`);
  console.log((await pick()) ? 'персонаж выбран, поехали' : 'экрана выбора не было');
  await sleep(1500); Object.assign(a, await me());
  let far = 0, b = a; for (const k of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) { await p.keyboard.down(k); await sleep(900); await p.keyboard.up(k); await sleep(200); b = await me(); far = Math.max(far, Math.hypot(b.x - a.x, b.z - a.z)); if (far > 0.8) break; }
  if (far < 0.5) throw new Error(`не ходит: сдвинулся на ${far.toFixed(2)} м`);
  console.log(`прошёлся: ${far.toFixed(2)} м, вагон ${b.frame}`);
  // Клиент говорит «загрузился», и глава начинается; старый молчит, тогда она ждёт первого нажатия.
  const own = (await me()).quests; for (let i = 0; i < 25 && !(await me()).quests; i++) { await p.keyboard.press('KeyE'); await sleep(200); }
  const q = (await me()).quests; if (!q) throw new Error('глава не дала ни одного задания');
  console.log(`заданий ${q}${own ? '' : ', но только после первого нажатия'}`);
  if (png) await p.screenshot({ path: png, timeout: 60000 });
  await sleep(1200); b = await me(); await p.reload(); const c = await enter('Гість'), off = Math.hypot(c.x - b.x, c.z - b.z);
  if (c.frame !== b.frame || off > 0.4) throw new Error(`после перезагрузки не там: ${JSON.stringify(b)} → ${JSON.stringify(c)}`);
  console.log(`перезагрузил и вернулся: ${off.toFixed(2)} м от прежнего места, имя ${c.had ? 'помнит' : 'ЗАБЫЛ'}, ${c.sec} с`);
  if (lost.size) console.log(`нет файлов: ${lost.size}, например ${[...lost].slice(0, 3).join(', ')}`);
  if (bad.length) throw new Error(`страница ругалась: ${[...new Set(bad)].slice(0, 6).join(' | ')}`);
} catch (e) { code = 1; console.error('НЕТ:', String(e.message ?? e).split('\n')[0]); if (bad.length) console.error([...new Set(bad)].slice(0, 6).join('\n')); } finally { await browser?.close().catch(() => {}); rmdirSync(lock); }
process.exit(code);
