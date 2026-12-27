// Обе страницы надолго замолчали (планшеты заняты или машина встала) — вернётся ли игра сама. Часы настоящие, сервер настоящий, без подмен.
//   tools/qa/gpu.sh silent --run '(cd server && go build -o ../karpaty-silent ./cmd/karpaty) && node tools/qa/silent.mjs --server ./karpaty-silent'
// Хост рвёт связь после 7 с молчания и, когда рядом никого, останавливает мир: так задумано. Проверяем, что после этого обе страницы на связи, снимки идут, а герой на том же месте. Код 1 — не вернулась за 10 с.
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, throttle } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), bad = [];
const port = await new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); }), save = join(mkdtempSync(join(tmpdir(), 'drop-')), 'save.json');
const host = spawn(flag('server', './karpaty'), ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-new'], { stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; host.stdout.on('data', (b) => (log += b)); host.stderr.on('data', (b) => (log += b));
for (let i = 0; i < 100 && !(await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)); i++) await sleep(100);
const b = await launch(), two = await Promise.all([0, 1].map(async (hero) => { const c = await b.newContext({ viewport: hero ? { width: 912, height: 420 } : { width: 1194, height: 834 } }), p = await c.newPage(); await p.addInitScript(() => localStorage.setItem('kin.lit', '1')); await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=${hero}&name=${hero ? 'B' : 'A'}&q=low&dpr=1`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1' && globalThis.karpaty.game.placed, null, { timeout: 90000 }); return p; }));
const look = (p) => p.evaluate(() => { const n = globalThis.karpaty.net, h = globalThis.karpaty.game.hero; return { link: n.state.link, silent: Math.round(performance.now() - n.heard), bytes: n.traffic.in, at: [h.frame, +h.x.toFixed(1), +h.z.toFixed(1)] }; });
await sleep(3000);
for (const [name, s, who] of [['обе по 9 с', 9, [0, 1]], ['обе по 20 с', 20, [0, 1]], ['одна 12 с', 12, [1]], ['обе ещё раз 9 с', 9, [0, 1]]]) {
  const was = await Promise.all(two.map(look)), held = throttle(), lines = log.split('\n').length;
  await Promise.all(who.map((i) => two[i].evaluate((ms) => { const t = performance.now(); while (performance.now() - t < ms); }, s * 1000)));
  const t0 = Date.now(); let ok = false, now, good = 0; while (Date.now() - t0 < 10000) { const a = await Promise.all(two.map(look)); await sleep(150); now = await Promise.all(two.map(look)); if (now.every((x, i) => x.link === 'open' && x.silent < 400 && x.bytes > a[i].bytes)) { if (++good >= 3) { ok = true; break; } } else good = 0; }
  const moved = now.some((x, i) => x.at[0] !== was[i].at[0] || Math.hypot(x.at[1] - was[i].at[1], x.at[2] - was[i].at[2]) > 0.5), left = log.split('\n').slice(lines - 1).filter((l) => /has left/.test(l)).length;
  console.log(`${name}: ${ok ? `снова играют через ${((Date.now() - t0) / 1000).toFixed(1)} с` : 'НЕ ВЕРНУЛИСЬ за 10 с'}; хост терял ${left}; место ${moved ? 'СМЕНИЛОСЬ' : 'то же'} ${JSON.stringify(now.map((x) => x.at))}; придержек ${held()}`);
  if (!ok) bad.push(`${name}: ${JSON.stringify(now)}`); if (moved) bad.push(`${name}: герой не там, где был: ${JSON.stringify(was.map((x) => x.at))} → ${JSON.stringify(now.map((x) => x.at))}`); await sleep(1500);
}
await b.close(); host.kill('SIGTERM'); if (/panic|fatal/i.test(log)) bad.push(log.slice(-800)); if (bad.length) { console.error(`Беды: ${bad.length}\n${bad.join('\n')}`); process.exit(1); }
