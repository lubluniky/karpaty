// Холст пуст при живой видеокарте: сторож движка (client/src/engine/sight.ts) должен заметить это сам и вернуть картинку. Две страницы, каждая со своим хостом и браузером:
// «раз» — последний проход не рисует, пока карту не отберут: ждём экран со словами и целую картинку без обновления страницы; «всегда» — не рисует и после: ждём обновления страницы.
// Перед поломкой каждая 12 с играет здоровой: сторож обязан молчать. gpu.sh <папка> --run 'node tools/qa/sight.mjs'
import { NO_POLL } from './chrome.mjs';
import { chromium } from 'playwright'; import { spawn, spawnSync } from 'node:child_process'; import { mkdirSync } from 'node:fs'; import { voidSpy } from './void.mjs';
const sleep = (t) => new Promise((r) => setTimeout(r, t)), out = 'out/sight', bin = `/tmp/sight-host-${process.pid}`, T0 = Date.now(), el = () => ((Date.now() - T0) / 1000).toFixed(1).padStart(6); mkdirSync(out, { recursive: true });
const go = spawnSync('go', ['build', '-p', '4', '-o', bin, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (go.status) { console.log(go.stderr); process.exit(1); }
let bad = 0;
await Promise.all([['раз', '&q=low', {}], ['всегда', '', { hasTouch: true, isMobile: true }]].map(async ([tag, query, how], i) => {
  const port = 26000 + i * 200 + Math.floor(Math.random() * 190), host = spawn(bin, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', `/tmp/sight-${port}.json`, '-quiet', '-new', '-seed', '5'], { stdio: 'ignore' }); await sleep(1200);
  const b = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', NO_POLL, '--ignore-gpu-blocklist'] }), said = []; let opened = 0; const need = (name, ok, more = '') => { if (!ok) bad++; console.log(`${el()} ${tag}: ${ok ? 'есть' : 'НЕТ '} ${name}${more && ` — ${more}`}`); };
  try {
    const p = await (await b.newContext({ viewport: { width: 1194, height: 834 }, deviceScaleFactor: 1, ...how })).newPage(); await p.addInitScript(voidSpy);
    p.on('console', (m) => { if (/холст пуст/.test(m.text())) { said.push(m.text()); console.log(`${el()} ${tag} консоль: ${m.text()}`); } }); p.on('framenavigated', () => opened++);
    const ready = () => p.waitForFunction(() => document.documentElement.dataset.ready === '1' && globalThis.karpaty?.game.placed, null, { timeout: 150000 });
    await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=0&name=A${query}`); await ready(); console.log(`${el()} ${tag} в игре`); await sleep(12000); need('сторож молчит на здоровой картинке', !said.length);
    await p.evaluate((once) => {
      const P = WebGL2RenderingContext.prototype; let on = true; if (once) karpaty.engine.renderer.domElement.addEventListener('webglcontextlost', () => { on = false; }, { capture: true });
      for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'clear']) { const real = P[k]; P[k] = function (...a) { if (on && this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) === null) return; return real.apply(this, a); }; }
    }, tag === 'раз'); const t = Date.now(), was = opened; await sleep(700); await p.screenshot({ path: `${out}/${tag}-пусто.jpg`, type: 'jpeg', quality: 80, timeout: 15000 }).catch(() => {});
    while (!said.length && Date.now() - t < 15000) await sleep(100); need('сторож заметил', said.length > 0, `${((Date.now() - t) / 1000).toFixed(1)} с`);
    if (tag === 'раз') {
      let ok = 0; while (ok < 6 && Date.now() - t < 45000) { const n = await p.evaluate(() => !karpaty.engine.lost && !karpaty.engine.renderer.getContext().isContextLost() && !globalThis.voids?.empty && karpaty.engine.stats.calls > 0).catch(() => false); ok = n ? ok + 1 : 0; await sleep(400); }
      need('картинка вернулась', ok >= 6, `${((Date.now() - t) / 1000).toFixed(1)} с`); need('страница не обновлялась', opened === was); await sleep(8000); need('второй раз не отбирал', said.length === 1);
    } else { while (opened === was && Date.now() - t < 60000) await sleep(200); need('страница обновилась', opened > was, `${((Date.now() - t) / 1000).toFixed(1)} с`); await ready(); await sleep(3000); need('после обновления холст не пуст', await p.evaluate(() => !globalThis.voids?.empty)); }
    await p.screenshot({ path: `${out}/${tag}-после.jpg`, type: 'jpeg', quality: 80, timeout: 20000 }).catch(() => {});
  } catch (e) { bad++; console.log(`${el()} ${tag} СБОЙ: ${e.message.slice(0, 300)}`); }
  await b.close().catch(() => {}); host.kill('SIGKILL');
}));
spawnSync('rm', ['-f', bin]); console.log(bad ? `НЕ ТАК: ${bad}` : 'ВСЁ ТАК'); process.exit(bad ? 1 : 0);
