// Стенд: настоящий сервер и два экрана в Chrome на Mini, время идёт только тактами. Такт — 50 мс игры: шаг сервера, его ответ, три кадра на каждой странице; таймеры, CSS и время касаний идут по тем же часам.
// Поэтому ход честный на любой машине: медленный кадр не съедает время боя, а пока игрок думает, не движется ничего. Быстрее жизни такт не идёт, чтобы звук не отставал.
//   import { Stand } from './stand.mjs'; const s = await Stand.open({ build: 'main', dir: 'out/x' }); await s.play([[['tap', 600, 400]], []]); await s.shot('1'); await s.close();
// Видеокарта общая: замок /tmp/karpaty-gpu.lock держим, только пока идёт ход (lend/take). Браузер один, без окон, закрывается вместе со стендом.
// Playwright в копии не ставим: PLAYWRIGHT=<папка с node_modules/playwright-core>, по умолчанию /private/tmp/claude-501/pw.
import { NO_POLL } from './chrome.mjs';
import { voidSpy } from './void.mjs';
import { watcher } from './alive.mjs';
import { ours } from './host.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

export const SIZES = [[1194, 834], [912, 420]], TICK = 50, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const BUILDS = join(homedir(), 'ensemble-work/karpaty.shots/stand');
const LOCK = '/tmp/karpaty-gpu.lock', free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });

/** Часы страницы. Ставятся до её кода. До hold() время обычное, после — только шагами. */
function clock() {
  const W = globalThis, now0 = performance.now.bind(performance), raf0 = requestAnimationFrame.bind(W), st0 = setTimeout.bind(W), ct0 = clearTimeout.bind(W), D = Date;
  /** Часы не идут назад: после обновления страница продолжает с того времени, на котором её закрыли, даже если такты шли быстрее жизни. Иначе свои же метки в памяти браузера окажутся из будущего. */
  let last = 0; try { last = Number(sessionStorage.getItem('stand.now')) || 0; } catch { /* about:blank */ } const T0 = Math.max(D.now(), last) - now0();
  let held = false, V = 0, n = 1e6, frames = [], booked = false; const timers = new Map(), now = () => (held ? V : now0());
  performance.now = now; W.Date = new Proxy(D, { construct: (_, a) => (a.length ? new D(...a) : new D(T0 + now())), apply: () => new D(T0 + now()).toString(), get: (_, k) => (k === 'now' ? () => Math.round(T0 + now()) : D[k]) });
  const stamp = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp').get; Object.defineProperty(Event.prototype, 'timeStamp', { configurable: true, get() { return held ? V : stamp.call(this); } });
  const fire = (t) => { if (!timers.has(t.id)) return; if (t.every) { t.at = Math.max(t.at + t.every, now()); if (!held) arm(t); } else timers.delete(t.id); try { t.f(...t.a); } catch (e) { console.error(e); } };
  const arm = (t) => { t.real = st0(() => fire(t), Math.max(0, t.at - now0())); };
  const add = (f, ms, every, a) => { const d = Math.max(every ? 4 : 0, Number(ms) || 0), t = { id: ++n, f: typeof f === 'function' ? f : () => {}, a, at: now() + d, every: every ? d : 0 }; timers.set(t.id, t); /* уступка потока, а не ожидание: загрузчики живут и на остановленных часах */ if (!held || (!every && d < 2)) { t.real = st0(() => fire(t), held ? 0 : d); t.soon = held; } return t.id; };
  const drop = (id) => { const t = timers.get(id); if (t) { ct0(t.real); timers.delete(id); } else ct0(id); };
  W.setTimeout = (f, ms, ...a) => add(f, ms, false, a); W.setInterval = (f, ms, ...a) => add(f, ms, true, a); W.clearTimeout = W.clearInterval = drop;
  const run = () => { const a = frames; frames = []; for (const e of a) if (e.f) try { e.f(now()); } catch (x) { console.error(x); } };
  const book = () => { if (booked || held) return; booked = true; raf0(() => { booked = false; if (held) return; run(); if (frames.length) book(); }); };
  W.requestAnimationFrame = (f) => { const e = { id: ++n, f }; frames.push(e); book(); return e.id; }; W.cancelAnimationFrame = (id) => { const e = frames.find((q) => q.id === id); if (e) e.f = null; };
  addEventListener('pagehide', () => { try { sessionStorage.setItem('stand.now', String(Math.max(T0 + now(), Number(sessionStorage.getItem('stand.now')) || 0))); } catch { /* about:blank */ } });
  // сеть: сообщения ждут начала шага, и конец связи тоже: обгонит последнее письмо — страница не узнает, почему ей отказали
  const Real = W.WebSocket; let box = [], sock = null; const S = (W.stand = { soon: (f) => st0(f, 20), heard: 0, bytes: 0, get now() { return now(); }, get online() { return sock?.readyState === 1; } });
  W.WebSocket = class extends Real { constructor(...a) { super(...a); sock = this; box = []; let f = null; Object.defineProperty(this, 'onmessage', { get: () => f, set: (g) => { f = g; } }); super.addEventListener('message', (e) => { S.heard++; S.bytes += e.data.byteLength ?? e.data.length; if (held) box.push([this, 'onmessage', { data: e.data }]); else f?.({ data: e.data }); });
    for (const k of ['close', 'error']) { let g = null; Object.defineProperty(this, `on${k}`, { get: () => g, set: (q) => { g = q; } }); super.addEventListener(k, (e) => { if (held) box.push([this, `on${k}`, e]); else g?.(e); }); } } };
  const seen = new WeakSet();
  const css = (dt) => { for (const a of document.getAnimations()) { if (a.playState === 'finished') continue; if (a.playState !== 'paused') { seen.add(a); a.pause(); } else if (!seen.has(a)) continue; /* остановила сама игра */ const end = a.effect?.getComputedTiming().endTime ?? 0, at = Number(a.currentTime ?? 0) + dt * (a.playbackRate || 1); try { if (at >= end) a.finish(); else a.currentTime = at; } catch { /* уже убрали */ } } };
  S.hold = () => { if (held) return; V = now0(); held = true; for (const t of timers.values()) ct0(t.real); css(0); };
  let was = 0;
  /** Один такт: ответ сервера, таймеры, три кадра, CSS. Рисуем последний кадр из трёх. */
  S.step = async (wait) => {
    for (let k = 0; wait && k < 40 && S.heard === was; k++) await new Promise((r) => st0(r, 1)); was = S.heard;
    const a = box; box = []; for (const [w, k, e] of a) if (w === sock) w[k]?.(e);
    const e = W.karpaty?.engine, r = e?.renderer; if (e?.sight) e.sight.look = () => false;
    for (let k = 0; k < 3; k++) { V += 50 / 3; for (const t of [...timers.values()].filter((t) => t.at <= V && !t.soon).sort((x, y) => x.at - y.at)) fire(t); if (r && k < 2) { const own = r.render; r.render = () => {}; try { run(); } finally { r.render = own; } } else run(); }
    css(50); await new Promise((r) => st0(r, 0));
  };
  /** Ждать нечего: загрузки на экране нет, а кто вошёл, тот стоит в мире или выбирает. */
  S.idle = () => { const on = (q) => { const e = document.querySelector(q); return !!e && !e.hidden && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); }; return on('.choose') || on('.link button') || on('.load button') /* игра сама просит нажать: решать игроку */ || (!on('.load') && (on('.start') || on('.brightbar') || !!W.karpaty?.game?.placed)); }; // под экраном выбора глава догружается до 99 % и ждёт, кого выберут: это не загрузка, которую надо пережидать
}

/** Сохранение, где прошлая глава в последних секундах: всё сделано, поезд на конечной, оба в вагоне. Через 15 с выйдет страница итогов, ещё через 12 сервер сам повезёт в главу chapter, вещи остаются у пары. */
export function ending(file, chapter, root) {
  const g = JSON.parse(readFileSync(file, 'utf8')), r = g.rules, was = g.world.Chapter; if (was === chapter) return g; if (was !== chapter - 1) throw new Error(`в ${file} глава ${was}, а начать надо ${chapter}`);
  const read = (n) => JSON.parse(readFileSync(join(root, `data/chapters/ch${n}.json`), 'utf8')), c = read(was), next = read(chapter); if (c.next !== chapter || next.draft) throw new Error(`глава ${was} не ведёт в ${chapter}: next ${c.next}, draft ${next.draft}`);
  const end = c.track.stops.length - 1, s = c.track.stops[end].s; g.train.S = r.Engine.S = s; g.train.V = r.Engine.V = g.train.Throttle = r.Engine.Throttle = 0; g.world.Stop = r.Stop = end; g.world.Danger = 0; g.entities = g.entities.filter((e) => e.Kind !== 2);
  for (const q of r.Quests) q.On = q.Done = true; r.Done = true; r.Over = -9; r.Next = 0; r.Fired[`siege:${c.track.stops[end].id}`] = true;
  for (const p of g.players) { p.Token = ''; p.Frame = 2; p.X = 0; p.Y = 1.2; p.Z = 1 - 2 * p.Hero; } return g;
}

/** Стадия главы 4 для места: без неё сервер вернёт поезд к стрелке или к будке. ride — место не остановка, поезд едет. */
const PASS = { booth: { stage: 4 }, chase: { stage: 5, ride: 2150 }, away: { stage: 7, ride: 3050 } };
/** То же сохранение, но поезд на остановке stop своей главы (номер) или на месте из PASS (имя), оба в вагоне: мерить тяжёлые места, не проезжая всю главу. */
export function standing(file, stop, root) {
  const g = JSON.parse(readFileSync(file, 'utf8')), r = g.rules, c = JSON.parse(readFileSync(join(root, `data/chapters/ch${g.world.Chapter}.json`), 'utf8')), ch4 = g.world.Chapter === 4, at = ch4 && PASS[stop]?.ride ? { id: stop, s: PASS[stop].ride } : c.track.stops[stop]; if (!at) throw new Error(`в главе ${g.world.Chapter} остановок ${c.track.stops.length}`);
  const p4 = ch4 ? PASS[at.id] : null, go = !!p4?.ride; if (p4) { r.Ch4.Stage = p4.stage; r.Ch4.T = 0; r.Ch4.Wait = false; }
  g.train.S = r.Engine.S = at.s; g.train.V = r.Engine.V = go ? 14 : 0; g.train.Throttle = r.Engine.Throttle = go ? 100 : 0; if (go) Object.assign(r.Engine, { Fire: 90, Water: 90, Pressure: 90 }); g.world.Phase = r.Phase = go ? 2 : 0; /* PhaseRide, PhaseStop */ g.world.Stop = r.Stop = go ? 2 : stop; g.world.Danger = 0; g.entities = g.entities.filter((e) => e.Kind !== 2); for (const p of g.players) { p.Token = ''; p.Frame = 2; p.X = 0; p.Y = 1.2; p.Z = 1 - 2 * p.Hero; } return { save: g, id: at.id, s: at.s };
}

let mine = false; const give = () => { if (mine) { mine = false; try { rmdirSync(LOCK); } catch { /* уже убрали */ } } }; process.on('exit', give);
/** Ход слепого игрока идёт первым: blind.mjs turn кладёт сюда свой PID, остальные стенды до конца хода карту не берут, а взятую отдают. */
export const FIRST = '/tmp/karpaty-gpu.first'; let polite = true;
const guest = () => { let on = false; try { for (const f of readdirSync(FIRST)) try { process.kill(Number(f), 0); on = true; } catch { rmSync(join(FIRST, f), { force: true }); /* игрок ушёл, метка осталась */ } } catch { /* меток ещё не было */ } return on; };
/** Взять видеокарту. Ждём честно, очередь общая с tools/shot.mjs --gpu. */
const take = async (ms = 600000) => { if (mine) return; for (const end = Date.now() + ms; ; await sleep(10)) { if (polite && guest()) { if (Date.now() > end) throw new Error(`слепой игрок ходит дольше ${ms / 1000} с`); await sleep(90); continue; } try { mkdirSync(LOCK); mine = true; return; } catch { if (Date.now() > end) throw new Error(`видеокарта занята дольше ${ms / 1000} с: ${LOCK}`); } } };

/** Mini перегружен — ждём, а не добавляем: на нём живут все агенты. mac-load отвечает кодом 0, когда можно. */
export async function calm(ms = 600000) { for (let k = 0, end = Date.now() + ms; ; k++) { const r = spawnSync('mac-load', { encoding: 'utf8' }); if (r.error || r.status === 0) return; if (Date.now() > end) throw new Error(`Mini занят: ${r.stdout.trim()}`); if (!k) console.log(`жду Mini: ${r.stdout.trim()}`); await sleep(10000); } }

/** Касания одного экрана: несколько пальцев сразу. */
class Hand {
  constructor(d) { this.d = d; this.on = new Map(); }
  send(type) { return this.d.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [...this.on].map(([id, [x, y]]) => ({ id, x, y })) }); }
  async down(id, x, y) { this.on.set(id, [x, y]); await this.send('touchStart'); }
  async move(id, x, y) { this.on.set(id, [x, y]); await this.send('touchMove'); }
  async up(id) { this.on.delete(id); await this.send(this.on.size ? 'touchMove' : 'touchEnd'); }
}

export class Stand {
  /** build — имя из tools/qa/stand.sh или папка; dir — куда класть снимки и журнал; from — сохранение; query — добавка к адресу. */
  static async open({ build = 'main', dir, chapter = 1, seed = 7, from = '', query = '', q = 'high', dpr = 1, log = dir, hook = null, /** мс жизни на такт: 50 — как в жизни, 0 — как успеет машина */ pace = TICK, /** второй экран откроет join(), когда придёт время */ late = false, /** это стенд слепого игрока: карту никому не уступает */ first = false }) {
    const s = new Stand(), root = existsSync(build) ? resolve(build) : join(BUILDS, build); Object.assign(s, { root, dir, log, bad: [], errors: [], missing: new Set(), ticks: 0, busy: 0, name: 0, pace }); mkdirSync(dir, { recursive: true }); mkdirSync(log, { recursive: true });
    if (!existsSync(join(root, 'host'))) throw new Error(`нет сборки ${root}: tools/qa/stand.sh ${build}`);
    polite = !first; await calm();
    const { chromium } = createRequire(join(process.env.PLAYWRIGHT ?? '/private/tmp/claude-501/pw', 'x.js'))('playwright-core');
    await take(); process.on('SIGTERM', () => process.exit(143)); process.on('SIGINT', () => process.exit(130));
    try {
      const [port, beat] = [await free(), await free()], save = join(log, 'save.json'); if (from) copyFileSync(from, save); s.beat = beat; s.save = save;
      s.host = spawn(join(root, 'host'), ['-dir', root, '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', String(seed), '-personal', '', ...(from ? [] : ['-new', '-chapter', String(chapter)])], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, FILM_TICK: String(beat) } });
      process.on('exit', () => s.host.kill('SIGTERM')); for (const o of [s.host.stdout, s.host.stderr]) o.on('data', (b) => appendFileSync(join(log, 'host.log'), b)); await ours(s.host, port, { root, quiet: true });
      s.browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio', NO_POLL] }); s.pages = [];
      s.eye = watcher(log, s.bad, () => {});
      s.url = `http://127.0.0.1:${port}/?q=${q}&dpr=${dpr}${query}`; s.dpr = dpr; s.hook = hook; s.pages = await Promise.all((late ? [0] : [0, 1]).map((i) => s.enter(i)));
      const card = await s.pages[0].evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), i = g?.getExtension('WEBGL_debug_renderer_info'); return i ? String(g.getParameter(i.UNMASKED_RENDERER_WEBGL)) : 'нет'; }); if (!/metal|apple/i.test(card)) throw new Error(`рисует не видеокарта: ${card}`); s.card = card;
      await s.wait(500); return s;
    } catch (e) { await s.close(); throw e; }
  }
  /** Новая страница экрана i: своя память браузера, часы стоят с мига, как показан билет. */
  async enter(i) {
    const [width, height] = SIZES[i], c = await this.browser.newContext({ viewport: { width, height }, deviceScaleFactor: this.dpr, hasTouch: true, isMobile: true }), p = await c.newPage(); p.on('framenavigated', (f) => { if (p.live && f === p.mainFrame()) { p.live = false; p.gone = (async () => { for (let k = 0; k < 30; k++) await fetch(`http://127.0.0.1:${this.beat}/tick`).catch(() => {}); })(); } }); await p.addInitScript(clock); await p.addInitScript(voidSpy); if (this.hook) await this.hook(p, i);
    const tell = (t) => { this.errors.push(`${i}: ${t}`); appendFileSync(join(this.log, 'errors.log'), `${i} такт ${this.ticks}: ${t}\n`); };
    p.on('pageerror', (e) => tell(e.message)); p.on('crash', () => tell('вкладка упала')); p.on('console', (m) => { if (/^Failed to load resource/.test(m.text())) return; /* адрес скажет ответ ниже */ if (m.type() === 'error' || /CONTEXT_LOST|Context Lost|^ПУСТО|^картинка/.test(m.text())) tell(m.text().slice(0, 500)); }); p.on('response', (r) => { if (r.status() < 400) return; const f = new URL(r.url()).pathname; /* модели ещё нет в сборке, вместо неё заглушка: заметка, а не поломка */ if (f.startsWith('/assets/models/')) this.missing.add(f.slice(15)); else tell(`${r.status()} ${f}`); });
    await p.goto(this.url, { waitUntil: 'domcontentloaded' }); await this.stop(p); p.hand = new Hand(await c.newCDPSession(p)); return p;
  }
  async stop(p) { await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000, polling: 50 }); await p.evaluate(() => globalThis.stand.hold()); p.live = true; }
  /** Второй пришёл позже: стенд открыт с late: true, первый уже где-то в игре. Дальше обычные tap(1, …). */
  async join() { this.pages[1] = await this.enter(1); await this.wait(300); }
  /** Обновить страницу экрана i посреди прохода. Память браузера остаётся, второй экран и сервер в это время стоят. gone — сколько мс игры сервер прожил без неё. */
  async reload(i, gone = 0) { const p = this.pages[i]; p.live = false; p.hand.on.clear(); await p.evaluate((ms) => sessionStorage.setItem('stand.now', String(Date.now() + ms)), gone); await p.goto('about:blank'); if (gone) { const all = this.pages; this.pages = all.filter((q) => q !== p); await this.wait(gone); this.pages = all; } await p.goto(this.url, { waitUntil: 'domcontentloaded' }); await this.stop(p); await this.wait(300); }
  take = take; lend = give; /** Держим карту, а слепой игрок пришёл — пропустить его ход. Для долгих проходов со своими часами. */ async yield() { if (mine && polite && guest()) { give(); await take(); } }
  /** Игрок сам нажал «Обновить»: страница открылась заново, со своими живыми часами. Сервер с мига перехода живёт 1,5 с сам и замечает уход, потом снова берём часы в руки. */
  async back(p) { p.hand.on.clear(); await p.gone; p.gone = null; await p.waitForLoadState('domcontentloaded'); await this.stop(p); }
  /** Спросить страницу; ушла посреди вопроса — дождаться новой и спросить ещё раз. */
  async ask(p, f, a) { if (p.gone) await this.back(p); try { return await p.evaluate(f, a); } catch (e) { if (!/context was destroyed|because of a navigation|Cannot find context/.test(e.message)) throw e; await this.back(p); return p.evaluate(f, a); } }
  /** 50 мс игры на сервере и обеих страницах. */
  async tick() {
    if (mine && polite && guest()) { give(); await take(); }
    const t = performance.now(), on = await Promise.all(this.pages.map((p) => this.ask(p, () => globalThis.stand.online))); let ok = false;
    if (on.some(Boolean)) ok = await fetch(`http://127.0.0.1:${this.beat}/tick`).then((r) => r.ok, () => false); if (this.host.exitCode !== null) throw new Error(`сервер вышел с кодом ${this.host.exitCode}`);
    await Promise.all(this.pages.map((p, i) => this.ask(p, (w) => globalThis.stand.step(w), ok && on[i]))); this.ticks++; const d = performance.now() - t; this.busy += d; if (d < this.pace) await sleep(this.pace - d);
  }
  async wait(ms) { for (let i = 0; i < Math.round(ms / TICK); i++) await this.tick(); }
  /** Пока на экране загрузка, живой игрок просто ждёт. */
  async settle(ms = 180000) { const end = this.ticks + ms / TICK, own = this.pace; let k = 0; this.pace = TICK; /* загрузке нужно время жизни */ for (;;) { const ok = (await Promise.all(this.pages.map((p) => this.ask(p, () => globalThis.stand.idle())))).every(Boolean); k = ok ? k + 1 : 0; if (k > 6 || this.ticks > end) { this.pace = own; return k > 6; } await this.tick(); } }
  /** Что мешает экранам ожить: одна строка на каждый, кто не готов. */
  async stuck() { return (await Promise.all(this.pages.map((p, i) => this.ask(p, () => (globalThis.stand.idle() ? '' : `связь ${globalThis.karpaty?.net?.state?.link ?? 'не начата'}, на экране «${(document.querySelector('.load')?.checkVisibility() ? document.querySelector('.load') : document.body).innerText.replace(/\s+/g, ' ').trim().slice(0, 120)}»`)).then((v) => v && `экран ${i}: ${v}`)))).filter(Boolean).join('; '); }
  /** Действия одного экрана: отдаёт управление на каждом такте. */
  async *run(i, steps, id = 1) {
    const p = this.pages[i]; if (!p) return; const [W, H] = SIZES[i], h = p.hand, n = (ms, max = 30000) => Math.max(1, Math.round(Math.min(Number(ms) || 0, max) / TICK));
    const drag = async function* (x, y, a, b, ms, hold) { await h.down(id, x, y); const k = n(ms); for (let j = 1; j <= k; j++) { yield; await h.move(id, x + (a - x) * j / k, y + (b - y) * j / k); } for (let j = 0; j < hold; j++) yield; await h.up(id); yield; };
    for (const [cmd, ...v] of steps) {
      if (cmd === 'tap') { await h.down(id, v[0], v[1]); yield; yield; await h.up(id); yield; }
      else if (cmd === 'hold') { await h.down(id, v[0], v[1]); for (let j = n(v[2]); j--;) yield; await h.up(id); yield; }
      else if (cmd === 'walk' || cmd === 'run') { const r = Math.hypot(v[0], v[1]) || 1, R = cmd === 'run' ? 90 : 54, x = W * 0.16, y = H * 0.68; yield* drag(x, y, x + v[0] / r * R, y - v[1] / r * R, 100, n(v[2], 15000)); }
      else if (cmd === 'look') { const x = W * 0.62, y = H * 0.45; yield* drag(x, y, x + Math.max(-W * 0.35, Math.min(W * 0.35, v[0])), y + Math.max(-H * 0.4, Math.min(H * 0.4, v[1])), 250, 1); }
      else if (cmd === 'wait') for (let j = n(v[0]); j--;) yield;
      else if (cmd === 'type') { await p.keyboard.type(String(v[0])); yield; }
      else if (cmd === 'key') { await p.keyboard.down(String(v[0])); yield; yield; await p.keyboard.up(String(v[0])); yield; }
      else if (cmd === 'snap') { await this.photo(i, `${this.name}-${i}-${v[0] ?? 'a'}`); }
      else if (cmd === 'both') { const all = v.map((q, k) => this.run(i, [q], id + k + 1)); for (let left = all; left.length;) { left = (await Promise.all(left.map(async (g) => ((await g.next()).done ? null : g)))).filter(Boolean); if (left.length) yield; } }
      else throw new Error(`непонятное действие ${JSON.stringify(cmd)}`);
    }
  }
  /** Оба экрана сразу, действия идут одновременно. Ошибка в одном не мешает другому. Возвращает жалобы. */
  async play(steps) { const bad = []; let g = steps.map((q, i) => [i, this.run(i, q ?? [])]); while (g.length) { const next = []; for (const [i, a] of g) { try { if (!(await a.next()).done) next.push([i, a]); } catch (e) { bad.push(`экран ${i}: ${e.message.split('\n')[0]}`); for (const id of [...this.pages[i].hand.on.keys()]) await this.pages[i].hand.up(id).catch(() => {}); } } g = next; if (g.length) await this.tick(); } return bad; }
  photo(i, name) { return this.pages[i].screenshot({ path: join(this.dir, `${name}.jpg`), quality: 86, timeout: 30000 }); }
  /** Снимок обоих экранов. Мира нет хоть на одном — ложь: слепой не должен играть вслепую по-настоящему. */
  async shot(tag) { await Promise.all(this.pages.map((_, i) => this.photo(i, `${tag}-${i}`))); const v = []; for (const [i, p] of this.pages.entries()) v.push(await this.eye(p, String(i), String(tag))); return v.every((q) => q !== false); }
  /** Правда сервера для журнала; игроку не показывать. */
  facts() { return Promise.all(this.pages.map((p) => p.evaluate(() => { const z = globalThis.karpaty, s = z?.net?.state; if (!s) return null; const h = z.game?.hero, me = s.mates.find((m) => m.id === s.me), f = s.entities.get(s.mates.find((m) => m.id !== s.me)?.id); return { link: s.link, ch: s.chapter, t: +s.world.t.toFixed(2), paused: s.world.paused, s: Math.round(s.train.s), v: +s.train.v.toFixed(1), who: me?.who ?? 0, eye: me?.eye ?? 0, placed: !!z.game?.placed, at: h?.at ? [h.frame, +h.at.x.toFixed(2), +h.at.y.toFixed(2), +h.at.z.toFixed(2), +h.yaw.toFixed(3), +h.pitch.toFixed(3)] : null, hp: s.self.hp, cool: s.self.cool, fx: s.entities.get(s.me)?.fx ?? 0, mateFx: f?.fx ?? 0, q: s.quests.map((q) => `${q.id}.${q.step}:${q.n}/${q.need}${q.done ? '+' : ''}`).join(' '), foes: [...s.entities.values()].filter((e) => e.kind === 2).length }; }))); }
  /** Середина элемента в точках экрана или null, если его не видно. */
  async spot(i, css, k = 0) { const l = this.pages[i].locator(css).nth(k); if (!(await l.isVisible().catch(() => false))) return null; const b = await l.boundingBox(); return b && [Math.round(b.x + b.width / 2), Math.round(b.y + b.height / 2)]; }
  /** Нажать пальцем то, что видно. */
  async tap(i, css, k = 0) { const at = await this.spot(i, css, k); if (!at) throw new Error(`экран ${i}: не видно ${css}`); const q = [[], []]; q[i] = [['tap', ...at], ['wait', 100]]; const bad = await this.play(q); if (bad.length) throw new Error(bad.join('; ')); }
  /** Билет и яркость за обоих, теми же касаниями. Дальше выбор персонажа. */
  async board(names = ['Перший', 'Друга'], seen = null, who = [0, 1]) {
    for (const i of who) { await this.tap(i, '.tk-jackets label', i); await this.tap(i, '.tk-name'); await this.pages[i].keyboard.type(names[i]); await this.wait(100); if (seen) await seen(i); await this.tap(i, 'form button.go'); await this.wait(200); if (await this.spot(i, '.brightbar button.go')) await this.tap(i, '.brightbar button.go'); }
    if (!(await this.settle(60000))) throw new Error('после билета загрузка не кончилась за 60 с');
  }
  async close() { for (const p of this.pages ?? []) await this.eye?.(p, '?', 'конец').catch(() => {}); await this.browser?.close().catch(() => {}); if (this.host) { this.host.kill('SIGTERM'); await sleep(200); } give(); }
}
