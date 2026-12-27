// Глава 1 вдвоём в настоящем времени: одна пара с чистой сетью, другая с задержкой 60–100 мс туда-обратно и потерей 1 % пакетов. Что видят руки.
//   tools/qa/gpu.sh lag --run '(cd server && CGO_ENABLED=0 go build -o ../karpaty ./cmd/karpaty </dev/null) && node tools/qa/lag.mjs --server ./karpaty </dev/null'
// --cap 420 предел в секундах, --only чисто|плохо. Играет brain.js только видимыми кнопками: первый клавишами, вторая пальцем. Часы не ускорены.
// Потеря в TCP — не дыра, а пауза всего потока: пакет задержан ещё на 250 мс, и всё, что за ним, ждёт (tools/net/proxy.ts, loss и rto).
// Для каждого дела: от просьбы (net.act) до ответа сервера, который видно. Своя рука двигается раньше, сразу по нажатию: это отдельный столбец.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Proxy } from '../net/proxy.ts';
import { launch } from './page.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, bin = arg('server', './karpaty'), cap = Number(arg('cap', '420')), only = arg('only', ''), out = arg('out', 'out/lag');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), brain = readFileSync(new URL('./brain.js', import.meta.url), 'utf8'), dir = mkdtempSync(join(tmpdir(), 'lag-')); mkdirSync(out, { recursive: true });
const NETS = { чисто: { min: 0, max: 0, rate: 0 }, плохо: { min: 30, max: 50, rate: 0, loss: 0.01, rto: 250 } };

/** В странице: когда нажали, когда рука пошла, когда ушла просьба, когда пришёл видимый ответ. */
function watch() {
  const z = globalThis.karpaty, net = z.net, s = net.state, h = z.game.hero, L = (globalThis.lag = { rows: [], place: [], mate: [], frames: [], twice: 0, sent: { work: 0, attack: 0 }, got: { work: 0, attack: 0 }, fails: {}, ping: [] }), now = () => performance.now();
  const names = ['attack', 'use', 'pick', 'work', 'craft', 'build', 'demolish', 'equip', 'drop', 'eat', 'revive', 'give', 'talk', 'light', 'throttle', 'brake', 'stoke', 'whistle', 'door'], What = { hit: 1, miss: 2, die: 3, chop: 6, pry: 7, pick: 8, craft: 9, build: 10, door: 12, revive: 16, say: 19, radio: 20, stoke: 28, click: 37, fail: 40 };
  const hits = new Map(); let swing = -1e9; L.swings = L.idle = 0; L.hops = {}; L.back = 0; // один замах задевает до двух врагов: замахи считаем отдельно от задетых
  let pressed = 0, open = [], hopAt = 0; const press = () => { pressed = now(); };
  addEventListener('keydown', (e) => { if (e.code === 'KeyE') press(); }, true); addEventListener('pointerdown', press, true);
  // Рука: первое движение после нажатия. Старше 700 мс — нажали там, где делать нечего, и это рука уже от другого дела.
  const play = h.play.bind(h); h.play = (...a) => { if (pressed && a[0]) { if (now() - pressed < 700) L.rows.push(['рука', now() - pressed]); else L.idle++; pressed = 0; } return play(...a); };
  const bags = () => JSON.stringify(s.self.slots.map((q) => (q.n ? [q.item, q.n] : 0)));
  const act = net.act.bind(net); net.act = (a) => {
    const n = names[a.do], e = a.id !== undefined ? s.entities.get(a.id) : null; act(a); if (!n || n === 'light') return;
    if (n in L.sent) L.sent[n]++; const type = e?.typeName ?? '';
    open.push({ n: n === 'use' ? `use ${type}` : n, do: n, id: a.id, obj: a.obj, t: now(), state: e?.state, value: e?.value, bag: bags(), held: s.self.held, throttle: s.train.throttle, brake: s.train.brake, fire: s.train.fire, wood: 0, hp: a.obj !== undefined ? s.objects.get(a.obj)?.hp : 0 });
  };
  const close = (f) => { const i = open.findIndex(f); if (i < 0) return false; const o = open.splice(i, 1)[0]; L.rows.push([o.n, now() - o.t]); return true; };
  net.on('object', (i) => { close((o) => o.do === 'work' && o.obj === i); });
  net.on('event', (e) => { const own = e.src === s.me && (e.has & 1); if (e.what === What.fail) { const k = e.key || '?'; L.fails[k] = (L.fails[k] ?? 0) + 1; if (open.length) { const o = open.pop(); L.rows.push([`отказ ${o.n} ${k}`, now() - o.t]); } return; }
    if (own && (e.what === What.chop || e.what === What.pry)) L.got.work++; if (own && (e.what === What.hit || e.what === What.miss)) { L.got.attack++; close((o) => o.do === 'attack'); const t = now(), k = e.what === What.hit ? e.dst : 0; if (t - (hits.get(k) ?? -1e9) < 300) L.twice++; hits.set(k, t); if (t - swing > 60) L.swings++; swing = t; }
    if (own && e.what === What.click) close((o) => o.do === 'talk'); // рация щёлкает сразу, слова ждут очереди эфира
    if (own && e.what === What.pick) close((o) => o.do === 'pick' || o.do === 'use'); if (own && e.what === What.stoke) close((o) => o.do === 'stoke'); if (own && e.what === What.craft) close((o) => o.do === 'craft'); if (e.what === What.revive) close((o) => o.do === 'revive'); if (e.what === What.build) close((o) => o.do === 'use' && o.n.includes('window')); });
  // Откат: сервер переставил стоящего на ногах. Считаем, на сколько.
  net.on('place', (f, x, y, zz) => { const me = s.entities.get(s.me); if (me && me.state & 2) return; L.place.push({ t: Math.round(now()), hop: now() - hopAt < 1500, from: h.frame, to: f, d: f === h.frame ? Math.hypot(x - h.x, zz - h.z) : -1, led: s.led }); });
  // Переход между вагонами, посадка, сход: прыжок свой, сразу; считаем, когда с ним согласился хост и не вернул ли назад.
  let hopT = 0, hopK = ''; const onHop = h.onHop; h.onHop = (k) => { onHop?.call(h, k); hopT = now(); hopK = k; L.hops[k] = (L.hops[k] ?? 0) + 1; };
  const agreed = (t) => { if (!hopT) return; const f = s.entities.get(s.me)?.frame; if (h.hop < 0 && f === h.frame) { L.rows.push([`переход ${hopK}: хост согласен`, t - hopT]); hopT = 0; } else if (t - hopT > 3000) { L.back++; hopT = 0; } };
  let last = 0, mf = -1, mx = 0, mz = 0, ma = 0, led = false; const tick = () => {
    requestAnimationFrame(tick); const t = now(), dt = last ? t - last : 0; last = t; if (dt) L.frames.push(dt); if (h.hop >= 0) hopAt = t; agreed(t);
    for (const o of [...open]) { const e = o.id !== undefined ? s.entities.get(o.id) : null; let ok = false;
      if (o.do === 'door') ok = !e || ((e.state ^ o.state) & 2) !== 0; else if (o.do === 'throttle') ok = s.train.throttle !== o.throttle; else if (o.do === 'brake') ok = s.train.brake !== o.brake || !!e && e.state !== o.state; else if (o.do === 'stoke') ok = s.train.fire > o.fire + 1; else if (o.do === 'equip') ok = s.self.held !== o.held; else if (o.do === 'pick' || o.do === 'craft') ok = bags() !== o.bag; else if (o.do === 'use') ok = !e || e.state !== o.state || e.value !== o.value || bags() !== o.bag;
      if (ok) close((q) => q === o); else if (t - o.t > 3000) { open.splice(open.indexOf(o), 1); L.rows.push([`без ответа ${o.n}`, 3000]); } }
    // Напарник: шаг за кадр сверх того, что прошёл бы бегом (6 м/с). Смену вагона не считаем.
    const m = s.mates.find((q) => q.id !== s.me), e = m && s.entities.get(m.id); if (e) { if (mf === e.frame && !(e.state & 2) && dt) { const d = Math.hypot(e.x - mx, e.z - mz), over = d - 6 * Math.max(dt, 16) / 1000; if (over > 0.25) L.mate.push({ t: Math.round(t), d: +d.toFixed(2), dt: Math.round(dt), led }); } mf = e.frame; mx = e.x; mz = e.z; ma = e.anim; led = s.led; } void ma;
  }; tick(); setInterval(() => L.ping.push(s.ping), 1000);
}

async function run(name) {
  const say = (t) => console.log(`[${name}] ${t}`), b = await launch(), p = spawn(bin, ['-dir', '.', '-addr', '127.0.0.1:0', '-save', join(dir, `${name === 'чисто' ? 'a' : 'b'}.json`), '-quiet', '-seed', '7', '-new'], { stdio: ['ignore', 'ignore', 'pipe'] }); let log = '', port = 0; p.stderr.on('data', (d) => { log += d; });
  const prox = [], bad = []; try {
    for (let i = 0; i < 200 && !port; i++) { port = Number(log.match(/http:\/\/127\.0\.0\.1:(\d+)/)?.[1] ?? 0); await sleep(50); } if (!port) throw new Error(`хост не встал ${log.slice(-200)}`);
    const pages = await Promise.all([0, 1].map(async (i) => { const x = new Proxy(port); prox.push(x); await x.listen(); const c = await b.newContext(i ? { viewport: { width: 912, height: 420 }, hasTouch: true, isMobile: true } : { viewport: { width: 1194, height: 834 } }), g = await c.newPage(); g.on('pageerror', (e) => bad.push(e.message)); await c.addInitScript(() => { try { localStorage.setItem('kin.lit', '1'); } catch { /* */ } }); await g.goto(`http://127.0.0.1:${x.port}/index.html?auto=1&hero=${i}&name=${i ? 'B' : 'A'}&q=low`, { timeout: 120000 }); await g.waitForFunction(() => globalThis.karpaty?.game?.placed, null, { timeout: 120000, polling: 100 }); return g; }));
    for (const x of prox) x.weather = NETS[name]; await Promise.all(pages.map(async (g, i) => { await g.evaluate(watch); await g.addScriptTag({ content: brain }); await g.evaluate(async ([first, hands]) => { await globalThis.startBrain(first, false, hands); Object.defineProperty(globalThis.bot, 'peek', { get: () => '', set() {} }); }, [i === 0, i ? 'touch' : 'keys']); }));
    const t0 = Date.now(); let quest = '', end = 'не дошли'; while ((Date.now() - t0) / 1000 < cap) { await sleep(1000); const r = await pages[0].evaluate(() => { const s = globalThis.karpaty.net.state; return { q: s.quests.filter((x) => !x.done).map((x) => x.id).join('+'), n: s.quests.length, ch: s.chapter, s: Math.round(s.train.s), job: globalThis.bot.job, err: globalThis.bot.error }; }); if (r.q !== quest) { say(`${Math.round((Date.now() - t0) / 1000)} с: ${quest || 'начало'} → ${r.q || 'ничего'}, поезд ${r.s} м`); quest = r.q; } if (r.err) bad.push(`мозг: ${r.err}`); if (r.ch > 1 || (!r.q && r.s > 2500)) { end = 'станция'; break; } }
    const L = await Promise.all(pages.map((g) => g.evaluate(() => ({ ...globalThis.lag, bot: { downs: globalThis.bot.downs, missed: globalThis.bot.missed.length } })))), sec = (Date.now() - t0) / 1000;
    return { name, end, quest, sec, L, bad: [...new Set(bad)], sent: prox.reduce((a, x) => a + x.sent, 0), lost: prox.reduce((a, x) => a + x.lost, 0) };
  } finally { await b.close(); p.kill('SIGKILL'); for (const x of prox) x.close(); }
}
const names = Object.keys(NETS).filter((n) => !only || n === only), all = (await Promise.all(names.map((n) => run(n).catch((e) => { console.log(`[${n}] сломалось: ${String(e.message).slice(0, 300)}`); return null; })))).filter(Boolean);
const mid = (a, k) => { const v = [...a].sort((x, y) => x - y); return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * k))] : NaN; }, sums = {};
for (const r of all) { console.log(`\n== ${r.name}: ${r.end}, ${r.sec.toFixed(0)} с, задание ${r.quest || 'нет'}; пакетов ${r.sent}, потеряно ${r.lost}`);
  const rows = {}; for (const l of r.L) for (const [n, ms] of l.rows) (rows[n] ??= []).push(ms); sums[r.name] = rows; const fr = r.L.flatMap((l) => l.frames);
  for (const n of Object.keys(rows).sort()) console.log(`  ${n.padEnd(28)} раз ${String(rows[n].length).padStart(4)}  середина ${mid(rows[n], 0.5).toFixed(0).padStart(5)} мс  95 % ${mid(rows[n], 0.95).toFixed(0).padStart(5)}  худший ${Math.max(...rows[n]).toFixed(0).padStart(5)}`);
  console.log(`  кадр: середина ${mid(fr, 0.5).toFixed(0)} мс, 95 % ${mid(fr, 0.95).toFixed(0)}; пинг по игре ${mid(r.L.flatMap((l) => l.ping), 0.5).toFixed(0)} мс`);
  for (const [i, l] of r.L.entries()) console.log(`  ${i ? 'палец' : 'клавиши'}: рубка: просьб ${l.sent.work}, ударов по ели ${l.got.work}; бой: просьб ${l.sent.attack}, замахов ${l.swings}, задето ${l.got.attack}, по одному врагу дважды ${l.twice}; откатов ${l.place.length} ${JSON.stringify(l.place.slice(0, 6))}; переходы ${JSON.stringify(l.hops)}, без согласия хоста ${l.back}; нажатий впустую ${l.idle}; рывков напарника ${l.mate.length}, самый большой ${Math.max(0, ...l.mate.map((m) => m.d)).toFixed(2)} м; отказы ${JSON.stringify(l.fails)}; падал ${l.bot.downs}, кнопка не нашлась ${l.bot.missed}`);
  for (const e of r.bad) console.log(`  беда: ${e}`); }
writeFileSync(`${out}/lag.json`, JSON.stringify(all.map((r) => ({ ...r, L: r.L.map(({ frames, ...l }) => l) }))));
rmSync(dir, { recursive: true, force: true }); process.exit(all.length === names.length && all.every((r) => r.end === 'станция' && !r.bad.length) ? 0 : 1);
