// Сколько секунд страница молчит в сети и что в это время читает напарник. Молчит — значит, поток занят разбором главы или шейдерами: «я тут» уходит из него же раз в 0,45 с.
//   tools/qa/gpu.sh quiet --run 'node tools/qa/quiet.mjs'     вход вдвоём (второй на 3 с позже), 15 с игры, второй обновил страницу
//   --slow 4        процессор страницы медленнее вчетверо: прикидка для планшета, не замер
//   --save файл     конец прошлой главы (blind.mjs --save): заодно тишина на переходе; --exe ./host готовая программа; --limit 170 секунд на всё
// Код 1: напарник прочёл «не на зв’язку» про того, кто просто грузится. Настоящий разрыв при обновлении страницы не в счёт: сокет закрыт.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { NO_POLL } from './chrome.mjs';
import { ours } from './host.mjs';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : args[i + 1]; }, sleep = (t) => new Promise((r) => setTimeout(r, t));
const out = arg('out', 'out/quiet'), port = arg('port', '18460'), slow = Number(arg('slow', '1')), from = arg('save', ''), limit = Number(arg('limit', '170')) * 1000, born = Date.now(), sec = (t) => ((t - born) / 1000).toFixed(1);
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); if (from) copyFileSync(from, `${out}/save.json`);
/** В странице до её кода: когда ушло каждое слово хосту, когда она сказала «готово», что написано про напарника. */
function spy() {
  const S = (globalThis.quiet = { sent: [], open: [], shut: [], said: [], ready: [] }), now = () => performance.timeOrigin + performance.now(), Real = globalThis.WebSocket;
  globalThis.WebSocket = class extends Real { constructor(...a) { super(...a); this.addEventListener('close', () => S.shut.push(now())); this.addEventListener('open', () => S.open.push(now())); } send(b) { S.sent.push(now()); return super.send(b); } };
  let was = '', ch = 0; setInterval(() => { const e = document.querySelector('.mate-away'), t = e && !e.hidden ? e.textContent : ''; if (t !== was) { was = t; S.said.push([now(), t]); } const z = globalThis.karpaty, c = z?.game?.placed && !z.ui?.busy ? z.net.state.chapter : 0; if (c !== ch) { ch = c; S.ready.push([now(), c]); } }, 100);
}
const host = spawn(arg('exe', './karpaty-quiet'), ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', `${out}/save.json`, '-quiet', '-seed', '5', ...(from ? [] : ['-new'])], { stdio: 'ignore' }); await ours(host, port);
const b = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', NO_POLL, '--ignore-gpu-blocklist'] }), P = [], bad = [], who = ['планшет', 'телефон'];
const stop = setTimeout(() => { console.log('время вышло'); void end(3); }, limit), end = async (c) => { clearTimeout(stop); await b.close().catch(() => {}); host.kill('SIGTERM'); process.exit(c); };
const url = (i) => `http://127.0.0.1:${port}/?auto=1&hero=${i}&name=${i ? 'B' : 'A'}`, inside = (i, n) => P[i].waitForFunction((n) => { const z = globalThis.karpaty, l = document.querySelector('.load'); return z?.game?.placed && z.net.state.chapter === n && !(l && l.checkVisibility()); }, n, { timeout: limit, polling: 200 });
/** Билет настоящими касаниями и сразу, пока модели ещё едут: так игра подключается до сборки шейдеров. С auto=1 она подключилась бы после, и тишины не было бы видно. */
async function ticket(i) {
  const p = P[i]; await p.goto(`http://127.0.0.1:${port}/?who=3`); await p.waitForSelector('.tk-name'); if (i) await p.locator('.tk-jackets label').nth(1).tap(); await p.locator('.tk-name').tap(); await p.keyboard.type(i ? 'B' : 'A'); await p.locator('form button.go').tap(); const early = await p.evaluate(() => !globalThis.karpaty);
  const l = p.locator('.brightbar button.go'); await l.waitFor({ timeout: 4000 * slow }).catch(() => {}); if (await l.count()) await l.tap(); console.log(`${who[i]}: «Грати» ${early ? 'нажал до конца загрузки' : 'нажал, когда всё уже загружено'}, ${sec(Date.now())} с`);
}
/** Тишина длиннее секунды с момента t: отдельно под загрузкой и в игре. */
async function told(i, t, name) {
  const s = await P[i].evaluate(() => globalThis.quiet), o = s.open.filter((x) => x >= t)[0] ?? t, g = s.ready.filter((x) => x[1] && x[0] >= t)[0]?.[0] ?? Infinity, a = s.sent.filter((x) => x >= o), gaps = a.slice(1).map((x, k) => [a[k], (x - a[k]) / 1000]), load = gaps.filter((x) => x[0] < g), game = gaps.filter((x) => x[0] >= g), top = (l) => Math.max(0, ...l.map((x) => x[1])).toFixed(1);
  console.log(`${name}, ${who[i]}: связь с ${sec(o)} с, в игре с ${g === Infinity ? '—' : sec(g)} с; самая долгая тишина под загрузкой ${top(load)} с (длиннее 2 с: ${load.filter((x) => x[1] > 2).map((x) => x[1].toFixed(1)).join(', ') || 'нет'}), в игре ${top(game)} с`);
}
async function read(i, t, name, real) { const s = await P[i].evaluate(() => globalThis.quiet.said), l = s.filter((x) => x[0] >= t && x[1]); for (const [at, w] of l) console.log(`   ${name}: ${who[i]} на ${sec(at)} с читает «${w}»`); if (!real && l.some((x) => /не на/.test(x[1]))) bad.push(name); }
try {
  for (const i of [0, 1]) { const c = await b.newContext({ viewport: i ? { width: 912, height: 420 } : { width: 1194, height: 834 }, deviceScaleFactor: i ? 1.75 : 2, hasTouch: true, isMobile: true }); await c.addInitScript(spy); P.push(await c.newPage()); if (slow > 1) await (await c.newCDPSession(P[i])).send('Emulation.setCPUThrottlingRate', { rate: slow }); }
  if (from) { // переход: оба входят в конец прошлой главы, сервер сам везёт дальше
    const n = JSON.parse((await import('node:fs')).readFileSync(from, 'utf8')).world.Chapter; await Promise.all([0, 1].map((i) => P[i].goto(url(i)))); await Promise.all([0, 1].map((i) => P[i].waitForFunction((n) => globalThis.karpaty?.net.state.chapter === n + 1, n, { timeout: limit, polling: 100 }))); const t = Date.now() - 200; await Promise.all([0, 1].map((i) => inside(i, n + 1))); await sleep(8000);
    for (const i of [0, 1]) { await told(i, t, `переход ${n}→${n + 1}`); await read(i, t, `переход ${n}→${n + 1}`); }
  } else {
    let t = Date.now(); await Promise.all([ticket(0), sleep(3000).then(() => ticket(1))]); await Promise.all([0, 1].map((i) => inside(i, 1))); await sleep(15000 / Math.min(slow, 2)); for (const i of [0, 1]) await told(i, t, 'первый вход'); for (const i of [0, 1]) await read(i, t, 'первый вход');
    t = Date.now(); await P[1].reload(); await inside(1, 1); await sleep(4000); await told(1, t, 'обновил страницу'); const back = (await P[1].evaluate(() => globalThis.quiet.open))[0]; await read(0, t, 'обновил страницу, сокет закрыт', true); await read(0, back + 3000, 'обновил страницу, снова на связи и грузится'); // первые 3 с после возврата договаривает старая надпись
  }
  await Promise.all(P.map((p, i) => p.screenshot({ path: `${out}/${i}.jpg`, quality: 80 })));
  writeFileSync(`${out}/log.json`, JSON.stringify(await Promise.all(P.map((p) => p.evaluate(() => globalThis.quiet))))); console.log(bad.length ? `ПЛОХО: напарник зря прочёл «не на зв’язку»: ${bad.join('; ')}` : 'хорошо: зря никого не вычеркнули', `(${sec(Date.now())} с${slow > 1 ? `, процессор медленнее в ${slow} раза, прикидка` : ''})`); await end(bad.length ? 1 : 0);
} catch (e) { console.log('сорвалось:', String(e).slice(0, 300)); await end(2); }
