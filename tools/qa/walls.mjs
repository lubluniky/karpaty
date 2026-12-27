// Сквозь стены: герой в каждом вагоне жмёт вперёд по 3 с из многих мест и в 16 сторон. Наружу без кнопки не выходит никто, кроме как в открытый проём кабины на стоянке. На сервер не ходит: гоняет сам Hero.
//   node tools/qa/walls.mjs [--out out]      (страница ?fake=1 из dist, адрес — --url)
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';
const T = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.wasm': 'application/wasm' };
const srv = createServer((q, r) => { const f = join('dist', decodeURIComponent(new URL(q.url, 'http://x').pathname)); try { const b = readFileSync(f); r.writeHead(200, { 'content-type': T[extname(f)] ?? 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); } }).listen(0, '127.0.0.1');
await new Promise((r) => srv.once('listening', r));
const { chromium } = await import('playwright').catch(() => import('playwright-core')), b = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] }), p = await b.newPage();
await p.goto(`http://127.0.0.1:${srv.address().port}/index.html?fake=1&auto=1&calm=1&q=low`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 120000 });
const res = await p.evaluate(() => {
  const g = karpaty.game, h = g.hero, s = karpaty.net.state, w = g.world, net = { ...karpaty.net, state: s, sendMove() {}, act() {} }, bad = []; let n = 0, near = 9;
  const it = { moveX: 0, moveY: 1, lookX: 0, lookY: 0, sprint: false, attack: false, use: false, dodge: false, crouch: false, light: false };
  for (const run of [false, true]) for (const [f, zs] of [[1, [-2.9, -2, -1.5]], [2, [-4.75, -3.4, -2, -0.6, 0.7, 2.1, 3.5, 4.75]], [3, [-4.75, -3.6, -2.2, -0.8, 0.8, 2.4, 3.8, 4.75]]]) for (const z of zs) for (let k = 0; k < 16; k++) {
    h.place(f, 0, 0, z, k / 16 * Math.PI * 2, s.frames, w); it.sprint = run; n++; let out = '';
    for (let i = 0; i < 180 && !out; i++) { const px = h.x, pz = h.z, pf = h.frame; h.update(1 / 60, it, w, s.frames, 0, net); if (h.frame === 0) { if (pf === 1 && Math.abs(px) > 0.7 && Math.abs(pz + 2) < 0.3) break; out = 'снаружи'; } else if (h.hop < 0 && Math.abs(h.x) > (h.frame === 3 && h.z > -2.95 && h.z < -1.45 ? 1.15 : 1.02))   // у мастерской сбоку проём двери
        out = `в стене x=${h.x.toFixed(2)}`; else if (Math.abs(h.x) > 0.5) near = Math.min(near, 1.2 - Math.abs(h.x)); }
    if (out) bad.push(`вагон ${f} z=${z} сторона ${k}${run ? ' бегом' : ''}: ${out} (${h.x.toFixed(2)}, ${h.z.toFixed(2)})`);
  }
  return { n, bad, near };
});
console.log(`проверено ${res.n} проходов, наружу или в стену ${res.bad.length}, ближе всего к борту ${res.near.toFixed(2)} м`); for (const q of res.bad.slice(0, 20)) console.log('  ' + q);
await b.close(); srv.close(); process.exit(res.bad.length ? 1 : 0);
