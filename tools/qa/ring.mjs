// Вызовы, треугольники и видеопамять на готовых сохранениях: двое живых в одной игре, планшет @1,6 и телефон @1,75, каждый оглядывается на полный круг.
//   node tools/qa/ring.mjs --saves a.json,b.json      хост ./karpaty. Память сравниваем с потолком 240 после вычета 71,9 МБ (пересчёт на iPad, docs/textures.md).
// Код 1: вызовов больше 150, треугольников больше 400 тысяч, памяти больше потолка, кадр пустой, ошибка на странице.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { basename } from 'node:path';
import { launch, stats, vram } from './page.mjs';
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, out = arg('out', 'out/ring'), LESS = 71.9, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, ms = 60000) => { for (const e = Date.now() + ms; Date.now() < e; await sleep(80)) { const v = await f(); if (v) return v; } return null; };
const SCREENS = [['планшет', { viewport: { width: 1194, height: 834 }, deviceScaleFactor: 1.6 }, 1.6], ['телефон', { viewport: { width: 912, height: 420 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1.75 }, 1.75]]; mkdirSync(out, { recursive: true }); const b = await launch(); let bad = 0;
await Promise.all(arg('saves').split(',').map(async (f) => {
  const n = basename(f, '.json'); let log = ''; const h = spawn('./karpaty', ['-dir', '.', '-addr', '127.0.0.1:0', '-save', f, '-quiet', '-seed', '7', '-personal', ''], { stdio: ['ignore', 'ignore', 'pipe'] }); h.stderr.on('data', (x) => { log += x; }); const port = (await until(() => log.match(/http:\/\/127\.0\.0\.1:(\d+)/), 15000))?.[1]; if (!port) { bad++; console.log(`НЕТ ${n}: хост не встал ${log.slice(-200)}`); return; }
  const P = await Promise.all(SCREENS.map(async ([who, o, dpr], i) => { const c = await b.newContext(o); await c.addInitScript(vram); await c.addInitScript(() => { try { localStorage.setItem('kin.lit', '1'); } catch { /* закрыто */ } }); const p = await c.newPage(); p.on('pageerror', (e) => { bad++; console.log(`НЕТ ${n}, ${who}: ${e.message.slice(0, 160)}`); }); p.setDefaultNavigationTimeout(60000); await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=${i}&name=${'ab'[i]}&q=mid&dpr=${dpr}`); if (!(await until(() => p.evaluate(() => !!globalThis.karpaty?.game?.placed)))) { bad++; console.log(`НЕТ ${n}, ${who}: не вошёл`); } return p; }));
  await sleep(2500);
  await Promise.all(P.map(async (p, i) => { const top = { calls: 0, tris: 0, mb: 0 }; let px = ''; for (let k = 0; k < 12; k++) { await p.evaluate((y) => { const h = globalThis.karpaty.game.hero; h.yaw = y; h.pitch = -0.05; }, k * Math.PI / 6); await sleep(350); const s = await stats(p); for (const q of Object.keys(top)) top[q] = Math.max(top[q], s[q]); px = await p.evaluate(() => { const c = document.getElementById('view'); return `${c.width}×${c.height}`; }); if (k === 3) await p.screenshot({ path: `${out}/${n}-${SCREENS[i][0]}.jpg`, quality: 80 }); }
    const mb = top.mb - LESS, no = top.calls > 150 || top.tris > 400000 || mb > 240 || top.calls < 5 || !(top.mb > 0); if (no) bad++; console.log(`${no ? 'НЕТ' : 'да '} ${n}, глава ${await p.evaluate(() => globalThis.karpaty.net.state.chapter)}, ${SCREENS[i][0]} ${px}: вызовы до ${top.calls}, треугольники до ${Math.round(top.tris / 1000)} тыс., видеопамять до ${top.mb.toFixed(1)} (${mb.toFixed(1)}) МБ`); }));
  await Promise.all(P.map((p) => p.context().close())); h.kill('SIGTERM');
}));
await b.close(); process.exit(bad ? 1 : 0);
