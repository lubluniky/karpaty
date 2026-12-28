// Бытовые беды: фон, Wi-Fi, звонок, севшая батарея, обновление, вторая вкладка, WebGL, падение хоста. Две настоящие страницы на настоящем хосте.
//   node tools/qa/drop.mjs --server <программа karpaty> [--part фон5,wifi30,…] [--jobs 4] [--out out/drop] [--long: честные 2 и 10 минут] [--slice 1/3: каждая третья часть, куски можно пускать на разных машинах]
//   На карте одной командой: tools/qa/gpu.sh drop --run 'cd server && CGO_ENABLED=0 go build -o ../karpaty ./cmd/karpaty && cd .. && node tools/qa/drop.mjs --server ./karpaty'
// Каждая часть — свой хост, своё сохранение, свои посредники сети, не дольше минуты; итог в out/drop/drop.json. Код 1, если хоть одна не прошла.
// Входим как человек: заполняем билет и жмём кнопку, без auto=1: он прячет половину бед.
import { NO_POLL } from './chrome.mjs';
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Proxy } from '../net/proxy.ts';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, has = (n) => process.argv.includes(`--${n}`);
const out = arg('out', 'out/drop'), bin = arg('server', './karpaty'), only = arg('part', ''), jobs = Number(arg('jobs', '4')), long = has('long');
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), 'drop-')), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 8000, step = 50) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(step)) { const v = await f(); if (v) return v; } return null; };
const { chromium } = await import('playwright').catch(() => import('playwright-core'));
const browser = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', NO_POLL, '--ignore-gpu-blocklist', '--autoplay-policy=document-user-activation-required'] });

/** Живёт на странице до её кода: фон понарошку, звуковые контексты, помощники. */
const INIT = () => {
  let hid = false; Object.defineProperty(document, 'hidden', { get: () => hid }); Object.defineProperty(document, 'visibilityState', { get: () => (hid ? 'hidden' : 'visible') });
  const ctxs = [], Real = globalThis.AudioContext; if (Real) globalThis.AudioContext = class extends Real { constructor(...a) { super(...a); ctxs.push(this); } };
  try { if (!location.search.includes('bright')) localStorage.setItem('kin.lit', '1'); } catch { /* закрыто */ }
  const z = () => globalThis.karpaty, shown = (q) => { const e = document.querySelector(q); return !!e && !e.hidden && e.getClientRects().length > 0; };
  document.addEventListener('webglcontextlost', () => console.log('qa: WebGL потерян'), true);
  // Занятый поток: сразу после первого письма хоста страница ничего не делает столько, сколько скажет kinBusy, как айпад на разборе моделей.
  const WS = globalThis.WebSocket, net = (globalThis.qaNet = { socks: 0, ready: 0, busy: '' });
  globalThis.WebSocket = class extends WS { constructor(...a) { super(...a); net.socks++; const ms = Number(sessionStorage.getItem('qa.busy') ?? 0); if (ms && net.socks === 1) super.addEventListener('message', () => { setTimeout(() => { net.busy = net.ready ? 'уже после ready' : 'до ready'; const end = performance.now() + ms; while (performance.now() < end); }, 0); }, { once: true }); } send(b) { if (b[0] === 3 && b[2] === 19) net.ready++; super.send(b); } };
  // Браузер не даёт картинку до этого времени, как Chromium после падения видеокарты.
  const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /webgl/.test(k) && Date.now() < Number(sessionStorage.getItem('qa.nogl') ?? 0) ? null : get.call(this, k, ...a); };
  globalThis.qa = {
    hide(on) { hid = on; document.dispatchEvent(new Event('visibilitychange')); if (on) dispatchEvent(new Event('blur')); else dispatchEvent(new Event('focus')); },
    sound: () => ctxs.map((c) => c.state).join() || 'нет', mute: () => Promise.all(ctxs.map((c) => c.suspend())), time: () => ctxs[0]?.currentTime ?? 0,
    in: () => !!z()?.game.placed && z().net.state.link === 'open' && !z().ui.busy && z().net.state.entities.has(z().net.state.me),
    me() { const s = z().net.state, h = z().game.hero, e = s.entities.get(s.me); return { frame: h.frame, x: h.x, y: h.y, z: h.z, wx: h.at.x, wz: h.at.z, hp: e?.hp ?? 0, down: !!(e && e.state & 2), hero: s.mates.find((m) => m.id === s.me)?.hero, link: s.link, reason: s.reason, s: s.train.s, v: s.train.v }; },
    bag: () => { const s = z().net.state, o = {}; for (const q of s.self.slots) if (q.n) o[s.items[q.item]] = (o[s.items[q.item]] ?? 0) + q.n; return JSON.stringify(Object.entries(o).sort()); },
    mate() { const s = z().net.state, m = s.mates.find((q) => q.id !== s.me); if (!m) return null; const e = s.entities.get(m.id); return { online: m.online, hero: m.hero, frame: e?.frame, x: e?.x, z: e?.z, hp: e?.hp, down: !!(e && e.state & 2) }; },
    paused: () => z().net.state.world.paused, act: (a) => z().net.act(a), wipe: () => shown('.end'),
    /** Что сказано о напарнике на экране, без меню. */
    away: () => { const e = document.querySelector('.mate-away'); return e && !e.hidden && e.getClientRects().length && getComputedStyle(e).opacity > 0.05 ? e.textContent.trim() : ''; },
    link: () => (shown('.link') ? document.querySelector('.link').textContent.trim() : ''),
    item: (n) => { const s = z().net.state, m = z().game.hero.at; let b = null, d = 1e9; for (const e of s.entities.values()) if (e.typeName === n) { const q = Math.hypot(e.wx - m.x, e.wz - m.z); if (q < d) { d = q; b = e.id; } } return b; },
    value: (n) => { for (const e of z().net.state.entities.values()) if (e.typeName === n) return e.value; return null; },
    pose: (f) => { const p = z().net.state.frames[f]; return { x: p.x, z: p.z, yaw: p.yaw }; }, move: () => z().game.hero.speed,
    /** Средняя яркость кадра: чёрный экран — 0. */
    lum() { const e = z().engine, c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); e.frame(1 / 60); g.drawImage(e.renderer.domElement, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] + d[i + 1] + d[i + 2]; return n / 3072; },
    gl(back) { const e = z().engine.renderer.getContext().getExtension('WEBGL_lose_context'); globalThis.qaGl = e; e.loseContext(); if (back) setTimeout(() => e.restoreContext(), back); },
  };
};

class Host {
  constructor(name, save) { this.name = name; this.save = join(dir, `${name}.json`); if (save) writeFileSync(this.save, save); this.port = 0; }
  async up() {
    this.log = ''; const p = (this.p = spawn(bin, ['-dir', '.', '-addr', `127.0.0.1:${this.port}`, '-save', this.save, '-quiet', '-seed', '7'], { stdio: ['ignore', 'ignore', 'pipe'] }));
    p.stderr.on('data', (b) => { this.log += b; }); this.gone = new Promise((r) => p.on('exit', r));
    const m = await until(() => this.log.match(/http:\/\/127\.0\.0\.1:(\d+)/), 10000, 20); if (!m) throw new Error(`хост не встал: ${this.log.slice(-300)}`);
    if (this.port && this.port !== Number(m[1])) throw new Error('порт заняли'); this.port = Number(m[1]);
  }
  async down(sig = 'SIGTERM') { this.p.kill(sig); await this.gone; }
  read() { return JSON.parse(readFileSync(this.save, 'utf8')); }
}

/** Двое за столом: хост, у каждого свой посредник, свой браузерный профиль. */
class Rig {
  constructor(name, save) { this.host = new Host(name, save); this.name = name; this.bad = []; }
  async start(o = {}) {
    await this.host.up(); this.pa = new Proxy(this.host.port); this.pb = new Proxy(this.host.port); await this.pa.listen(); await this.pb.listen();
    this.ca = await browser.newContext({ viewport: { width: 1194, height: 834 } }); this.cb = await browser.newContext({ viewport: { width: 912, height: 420 }, hasTouch: true, isMobile: true });
    for (const c of [this.ca, this.cb]) await c.addInitScript(INIT);
    [this.a, this.b] = await Promise.all([this.page(this.ca, this.pa, 'А'), this.page(this.cb, this.pb, 'Б')]);
    // Раненый без друга через 4 с встаёт сам, поэтому в подъёме друг входит первым (o.second).
    if (o.second) { await enter(this.b, 'Друга', 1); await enter(this.a, 'Перший', 0); }
    else await Promise.all([o.wait === 'a' ? null : enter(this.a, 'Перший', 0), enter(this.b, 'Друга', 1)]);
    if (!o.wait) { await until(async () => (await q(this.a, 'mate'))?.online && (await q(this.b, 'mate'))?.online, 10000); await sleep(600); }
    return this;
  }
  async page(c, proxy, who, more = '') { const p = await c.newPage(); p.on('pageerror', (e) => this.bad.push(`${who}: ${e.message}`)); p.on('crash', () => this.bad.push(`${who}: страница упала`)); tale(p, who, this); p.setDefaultNavigationTimeout(90000); await p.goto(`http://127.0.0.1:${proxy.port}/index.html?q=low&who=3${more}`); return p; }
  async stop() { await Promise.all([this.ca?.close(), this.cb?.close()]).catch(() => {}); this.pa?.close(); this.pb?.close(); await this.host.down('SIGKILL').catch(() => {}); }
}
/** Что было со страницей: переходы, потерянный WebGL, ошибки. Печатаем у провалившейся части. */
function tale(p, who, r) { const t0 = (r.t0 ??= Date.now()), put = (t) => (r.story ??= []).push(`${((Date.now() - t0) / 1000).toFixed(1)} ${who} ${t}`); p.on('framenavigated', (f) => { if (f === p.mainFrame()) put('страница открыта заново'); }); p.on('console', (m) => { if (m.type() === 'error' || m.text().startsWith('qa:')) put(m.text().slice(0, 200)); }); p.on('requestfailed', (q) => { if (!new URL(q.url()).pathname.endsWith('/stats')) put(`не пришло ${new URL(q.url()).pathname} ${q.failure()?.errorText}`); }); }
const q = (p, f, ...a) => p.evaluate(([n, v]) => globalThis.qa[n](...v), [f, a]);
/** Как человек: имя, куртка, кнопка. Вернула страница в игру сама — ничего не жмём. Отдаёт, сколько нажатий понадобилось. */
async function enter(p, name, hero, ms = 90000) {
  const end = Date.now() + ms; let taps = 0;
  while (Date.now() < end) {
    if (await p.evaluate(() => !!globalThis.karpaty && globalThis.qa.in()).catch(() => false)) return taps;
    if (!taps && (await p.locator('.start form').isVisible().catch(() => false)) && (await p.evaluate(() => !!globalThis.karpaty).catch(() => false))) {
      await p.waitForTimeout(400); if (!(await p.locator('.start form').isVisible())) continue; // входит сама
      const inp = p.locator('.start form input:not([type=radio])'); if (!(await inp.inputValue())) { await inp.fill(name); if (hero !== undefined) await p.evaluate((h) => document.querySelector(`.start input[name=jacket][value="${h}"]`).click(), hero); }
      await p.locator('.start button.go').click(); taps++;
    }
    await sleep(100);
  }
  throw new Error(`не вошёл за ${ms / 1000} с: ${await p.evaluate(() => `${document.body.innerText.slice(0, 160)} ${JSON.stringify(globalThis.karpaty?.net.state.link)}`).catch((e) => e.message)}`);
}
/** Вкладка ушла в фон и заморожена, как в Safari. */
async function sleepTab(p, on) { p.cdp ??= await p.context().newCDPSession(p); if (on) { await q(p, 'hide', true); await sleep(150); await p.cdp.send('Page.setWebLifecycleState', { state: 'frozen' }); } else { await p.cdp.send('Page.setWebLifecycleState', { state: 'active' }); await q(p, 'hide', false); } }
const memo = async (p) => ({ me: await q(p, 'me'), bag: await q(p, 'bag') });
/** Герой, вещи, место и куртка те же. */
function same(was, now, far = 0.6) {
  const w = was.me, n = now.me, d = w.frame === n.frame ? Math.hypot(w.x - n.x, w.z - n.z) : 99, no = [];
  if (d > far) no.push(`место ${w.frame}:${w.x.toFixed(1)},${w.z.toFixed(1)} → ${n.frame}:${n.x.toFixed(1)},${n.z.toFixed(1)}`); if (was.bag !== now.bag) no.push(`вещи ${was.bag} → ${now.bag}`); if (w.hero !== n.hero) no.push(`куртка ${w.hero} → ${n.hero}`); if (n.hp < w.hp - 1) no.push(`здоровье ${w.hp} → ${n.hp}`); if (n.down && !w.down) no.push('упал');
  return no;
}
/** Второй заметил пропажу: через сколько и какими словами. */
async function noticed(p, ms) { const t = Date.now(), text = await until(async () => { const w = await q(p, 'away').catch(() => ''); return /зв’язку/.test(w) ? w : ''; }, ms, 100); if (text) await p.screenshot({ path: `${out}/away.png`, timeout: 8000 }).catch(() => {}); return text ? { ok: true, text: `второй видит «${text}» через ${((Date.now() - t) / 1000).toFixed(1)} с` } : { ok: false, text: 'второй ничего не видит' }; }
async function settled(r, ms = 15000) { const t = Date.now(), ok = await until(async () => (await q(r.a, 'in')) && (await q(r.b, 'in')) && (await q(r.a, 'mate'))?.online && (await q(r.b, 'mate'))?.online && !(await q(r.b, 'away')), ms); return { ok: !!ok, sec: (Date.now() - t) / 1000 }; }
async function verdict(r, was, back, extra = []) { await sleep(700); const now = await memo(r.a), no = [...same(was, now), ...extra.filter(Boolean)], seen = await q(r.b, 'mate'); if (seen && now.me.frame === seen.frame && Math.hypot(seen.x - now.me.x, seen.z - now.me.z) > 0.5) no.push(`напарник видит его в ${Math.hypot(seen.x - now.me.x, seen.z - now.me.z).toFixed(1)} м от места`); if (!back.ok) no.unshift('не вернулись оба'); return [no.length === 0, `вернулись за ${back.sec.toFixed(1)} с; ${no.join('; ') || 'место, вещи, куртка, здоровье те же'}`]; }

const parts = {};
// ---------- 1. фон и блокировка экрана
const back = (sec) => async (r) => { await r.start(); const was = await memo(r.a); await sleepTab(r.a, true); const t = Date.now(), see = sec > 3 ? await noticed(r.b, Math.min(sec * 1000 - 500, 14000)) : { ok: true, text: '' }; await sleep(Math.max(0, sec * 1000 - (Date.now() - t))); await sleepTab(r.a, false); const [ok, text] = await verdict(r, was, await settled(r)); return [ok && see.ok, `${see.text}; ${text}`]; };
parts['фон5'] = back(5); parts['фон20'] = back(20);
// Другая вкладка на компьютере: страница скрыта, но не заморожена, таймеры идут. Друг видит одну пропажу, а не мигание раз в семь секунд.
parts['вкладка'] = async (r) => {
  await r.start(); const was = await memo(r.a), socks = () => r.a.evaluate(() => globalThis.qaNet.socks), n0 = await socks();
  await r.b.evaluate(() => { const w = (globalThis.qaV = { gone: 0, back: 0, on: true }), z = globalThis.karpaty.net; z.on('mates', () => { const m = globalThis.qa.mate(); if (m && m.online !== w.on) { w.on = m.online; w[w.on ? 'back' : 'gone']++; } }); });
  await q(r.a, 'hide', true); await sleep(26000); const hid = await r.b.evaluate(() => ({ ...globalThis.qaV })), n1 = await socks();
  await q(r.a, 'hide', false); const [ok, text] = await verdict(r, was, await settled(r)), n2 = await socks();
  return [ok && hid.gone === 1 && hid.back === 0 && n1 === n0 && n2 === n0 + 1, `скрыта 26 с: у друга пропал ${hid.gone} раз, «вернулся» ${hid.back}, подключений за это время ${n1 - n0}; показали снова: подключений ${n2 - n1}, ${text}`];
};
// ---------- 2. Wi-Fi
const wifi = (sec, kind = 'dead') => async (r) => {
  await r.start(); const was = await memo(r.a); if (kind === 'stall') r.pa.stall(sec * 1000); else r.pa.dead = true;
  const t = Date.now(), see = sec > 3 ? await noticed(r.b, Math.min(sec * 1000 - 300, 14000)) : { ok: true, text: '' }; const word = sec > 6 ? await until(() => q(r.a, 'link'), 4000) : ' '; await sleep(Math.max(0, sec * 1000 - (Date.now() - t))); if (kind !== 'stall') r.pa.revive();
  const [ok, text] = await verdict(r, was, await settled(r)); return [ok && see.ok && !!word, `${see.text}; у пропавшего на экране «${(word ?? 'ничего').trim()}»; ${text}`];
};
parts['wifi3'] = wifi(3, 'stall'); parts['wifi30'] = wifi(30);
// Домашний Wi-Fi: на ходу провалы на 1, 2, 3 и 5 с. Своего героя не отбрасывает, напарник не прыгает через вагон.
parts['рваный'] = async (r) => {
  await r.start(); const p = r.a, was = await memo(p); await p.evaluate(() => { const z = globalThis.karpaty, w = globalThis.qaW = { back: 0, lost: 0 }; z.net.on('place', () => { w.back++; }); z.net.on('link', () => { if (z.net.state.link === 'lost') w.lost++; }); });
  await r.b.evaluate(() => { const w = globalThis.qaJ = { max: 0, x: NaN, z: 0, f: -1 }; const step = () => { const m = globalThis.qa.mate(); if (m && m.x !== undefined) { if (w.f === m.frame && !Number.isNaN(w.x)) w.max = Math.max(w.max, Math.hypot(m.x - w.x, m.z - w.z)); w.x = m.x; w.z = m.z; w.f = m.frame; } requestAnimationFrame(step); }; step(); });
  for (const [ms, key] of [[1000, 'KeyW'], [2000, 'KeyS'], [3000, 'KeyW'], [5000, 'KeyS']]) { await p.keyboard.down(key); await sleep(300); r.pa.stall(ms); await sleep(900); await p.keyboard.up(key); await sleep(ms + 300); }
  const back = await settled(r); await sleep(1500); const w = await p.evaluate(() => globalThis.qaW), j = await r.b.evaluate(() => globalThis.qaJ.max), now = await memo(p), seen = await q(r.b, 'mate'), gap = seen.frame === now.me.frame ? Math.hypot(seen.x - now.me.x, seen.z - now.me.z) : 99;
  const fix = w.back - w.lost; return [back.ok && fix <= 0 && gap < 0.4 && was.bag === now.bag, `провалы 1, 2, 3, 5 с на ходу: переподключений ${w.lost}, откатов героя сверх них ${Math.max(0, fix)}, самый большой шаг напарника за кадр ${j.toFixed(2)} м, расхождение в конце ${gap.toFixed(2)} м`];
};
parts['сеть'] = async (r) => { await r.start(); const was = await memo(r.a); r.pa.vanish(); const back = await settled(r, 15000); await sleep(4500); return verdict(r, was, await settled(r)); };
// ---------- честные 1–2 минуты, пока второй играет: вечер на двоих. Что видел второй, пишем по секундам.
/** Второй ходит туда-сюда sec секунд; отдаёт рассказ: что было на его экране и где для него лежал герой пропавшего. */
async function plays(p, sec, name) {
  const t = Date.now(), at = () => ((Date.now() - t) / 1000).toFixed(0), tale = [], hp = (await q(p, 'me')).hp; let last = '', way = 0, was = await q(p, 'me'), body = null, moved = 0, i = 0;
  while (Date.now() - t < sec * 1000) {
    const key = i++ % 2 ? 'KeyS' : 'KeyW'; await p.keyboard.down(key); await sleep(500); await p.keyboard.up(key); await sleep(500);
    const me = await q(p, 'me'), m = await q(p, 'mate'), now = [(await q(p, 'away')) || 'без строки', m?.online ? 'друг в сети' : 'друг не в сети', m?.frame === undefined ? 'героя нет' : 'герой виден', (await q(p, 'paused')) ? 'мир стоит' : 'мир идёт', (await q(p, 'wipe')) ? 'КОНЕЦ' : ''].filter(Boolean).join(', ');
    if (now !== last) { tale.push(`${at()} с: ${now}`); last = now; }
    if (me.frame === was.frame) way += Math.hypot(me.x - was.x, me.z - was.z); was = me;
    if (m?.x !== undefined) { if (body && body.frame === m.frame) moved = Math.max(moved, Math.hypot(m.x - body.x, m.z - body.z)); body ??= m; }
    if (i === Math.min(20, sec - 5)) await p.screenshot({ path: `${out}/${name}-второй.png`, timeout: 8000 }).catch(() => {});
  }
  const end = await q(p, 'me'); return { text: `второй: ${tale.join(' → ')}; прошёл ${way.toFixed(0)} м, здоровье ${hp} → ${end.hp}, герой пропавшего сдвинулся на ${moved.toFixed(1)} м`, ok: way > 1 && !end.down && !/КОНЕЦ/.test(tale.join()) };
}
/** Пропал на sec секунд: net — сеть, sleep — айпад уснул (скрипт стоит и сеть молчит), hide — ушёл в другую вкладку компьютера, gone — айпад выгрузил страницу. ride — на ходу, out — стоял на земле, а поезд ушёл. */
const evening = (how, sec, name, ride, out1) => async (r) => {
  await r.start(); if (out1) { if ((await q(r.a, 'me')).frame) return [false, 'сцена не собралась: герой не на земле']; await q(r.b, 'act', { do: 14, n: 100, id: await q(r.b, 'item', 'throttle') }); } const was = await memo(r.a), s0 = was.me.s, link = async () => (how === 'net' ? `; у пропавшего на экране «${await q(r.a, 'link')}»` : '');
  if (how === 'sleep' || how === 'hide') await sleepTab(r.a, true); if (how === 'net' || how === 'sleep') r.pa.dead = true; if (how === 'gone') await r.a.close();
  const see = await plays(r.b, sec, name), word = await link(); const t = Date.now(); let taps = 0;
  if (how === 'net' || how === 'sleep') r.pa.revive(); if (how === 'sleep' || how === 'hide') await sleepTab(r.a, false); if (how === 'gone') { r.a = await r.page(r.ca, r.pa, 'А'); taps = await enter(r.a, 'Чужий', 1); }
  const b = await settled(r, 60000); b.sec = (Date.now() - t) / 1000; if (out1) { await sleep(700); const n = await memo(r.a); was.me = { ...n.me, hp: was.me.hp, hero: was.me.hero, frame: n.me.frame || 99, down: false }; } const [ok, text] = await verdict(r, was, b), s = (await q(r.a, 'me')).s; await r.a.screenshot({ path: `${out}/${name}-вернулся.png`, timeout: 8000 }).catch(() => {});
  return [ok && see.ok && !taps && (!ride || s > s0 + 15), `${see.text}${word}; поезд ${s0.toFixed(0)} → ${s.toFixed(0)} м; ${text}; ${out1 ? 'с земли в ' : ''}вагон ${was.me.frame}, нажатий ${taps}`];
};
if (long) for (const [ride, tag] of [[false, ''], [true, 'ход-']]) for (const [how, n] of [['net', 'сеть'], ['sleep', 'сон'], ['gone', 'выгружен'], ['hide', 'вкладка']]) for (const sec of [60, 120]) { parts[`${tag}${n}${sec}`] = evening(how, sec, `${tag}${n}${sec}`, ride); if (ride) parts[`земля-${n}${sec}`] = evening(how, sec, `земля-${n}${sec}`, true, true); }
if (long) { parts['фон60'] = back(60); parts['фон600'] = back(600); parts['wifi120'] = wifi(120); }
// Сеть оборвалась посреди загрузки: запросы упали, страница обязана начать заново сама.
parts['загрузка'] = async (r) => { await r.start({ wait: 'a' }); await r.a.close(); await r.ca.clearCookies(); const p = (r.a = await r.ca.newPage()); p.setDefaultNavigationTimeout(90000); tale(p, 'А', r); let cuts = 0, first = 0; await p.route('**/js/*.js', async (route) => { if (!first++) await route.abort('internetdisconnected'); else await route.continue(); }); await p.route('**/assets/**', async (route) => { if (cuts < 3) { cuts++; await route.abort('internetdisconnected'); } else await route.continue(); }); await p.goto(`http://127.0.0.1:${r.pa.port}/index.html?q=low&who=3`); const t = Date.now(), taps = await enter(p, 'Перший', 0), m = await q(p, 'me'); return [m.hero === 0 && first > 1 && cuts === 3, `оборвали сам скрипт игры и ещё ${cuts} запроса: в игре через ${((Date.now() - t) / 1000).toFixed(0)} с, нажатий ${taps}, руками страницу не обновляли`]; };
// Айпад разбирает модели: вошёл, и 20 с главный поток занят, ни одного слова хосту. Выкидывать нельзя.
parts['занят20'] = async (r) => {
  await r.start({ wait: 'a' }); await r.a.close(); const p = (r.a = await r.ca.newPage()); p.setDefaultNavigationTimeout(90000); tale(p, 'А', r); await p.addInitScript(() => sessionStorage.setItem('qa.busy', '20000')); await p.goto(`http://127.0.0.1:${r.pa.port}/index.html?q=low&who=3`);
  const inp = p.locator('.start form input:not([type=radio])'); await inp.waitFor({ timeout: 90000 }); await inp.fill('Перший'); await p.evaluate(() => document.querySelector('.start input[name=jacket][value="0"]').click()); await p.locator('.start button.go').click(); // не ждём загрузки: жмём сразу
  const t = Date.now(), ok = await until(() => p.evaluate(() => !!globalThis.karpaty && globalThis.qa.in() && globalThis.qaNet.ready > 0).catch(() => false), 120000, 200), sec = (Date.now() - t) / 1000; await sleep(1500); const n = await p.evaluate(() => globalThis.qaNet), link = (await q(p, 'me')).link;
  return [!!ok && n.busy === 'до ready' && n.socks === 1 && link === 'open' && sec > 20, `молчал 20 с ${n.busy || 'не молчал'}: соединений ${n.socks}, в игре через ${sec.toFixed(0)} с, связь ${link}`];
};
// ---------- 3. звонок
parts['звонок'] = async (r) => {
  await r.start(); const p = r.b, cdp = await p.context().newCDPSession(p), no = []; const box = await p.evaluate(() => ({ w: innerWidth, h: innerHeight })), x = 150, y = box.h - 110;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, x, y }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, x, y: y - 40 }] });
  const went = await until(async () => (await q(p, 'move')) > 0.5, 2000); if (!went) no.push('стик не пошёл'); const sound = await q(p, 'sound');
  // Звонок: фокус и звук забрали, а палец так и лежит, отпускания не будет.
  await q(p, 'mute'); await p.evaluate(() => dispatchEvent(new Event('blur'))); const from = Date.now(), stood = await until(async () => (await q(p, 'move')) < 0.1, 2500), halt = ((Date.now() - from) / 1000).toFixed(1); if (!stood) no.push(`идёт сам, ${(await q(p, 'move')).toFixed(1)} м/с`);
  await q(p, 'hide', true); await sleep(3000); const at = await q(p, 'me'); await q(p, 'hide', false); await sleep(1500); const end = await q(p, 'me'), run = Math.hypot(end.x - at.x, end.z - at.z); if (run > 0.3) no.push(`ушёл сам на ${run.toFixed(1)} м`);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); const alone = await q(p, 'sound'); await p.touchscreen.tap(box.w * 0.7, box.h * 0.4); await sleep(600); const s2 = await q(p, 'sound'); if (!/running/.test(s2)) no.push(`звук ${s2}`);
  const t0 = await q(p, 'time'); await sleep(300); if ((await q(p, 'time')) <= t0) no.push('время звука стоит'); const back = await settled(r); if (!back.ok) no.push('связь не вернулась');
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 2, x, y }] }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 2, x, y: y - 40 }] }); if (!(await until(async () => (await q(p, 'move')) > 0.5, 2500))) no.push('после звонка стик не работает'); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  return [no.length === 0, `звук ${sound} → без касания ${alone} → ${s2}; встал за ${halt} с; ${no.join('; ') || 'стик отпущен, потом снова слушается'}`];
};
// ---------- 4. батарея
const battery = (sec) => async (r) => {
  await r.start(); const was = await memo(r.a); await r.a.close(); const see = await noticed(r.b, 14000), t = Date.now(), hp = (await q(r.b, 'me')).hp; await sleep(Math.max(0, sec * 1000 - 14000));
  r.a = await r.page(r.ca, r.pa, 'А'); const taps = await enter(r.a, 'Чужий', 1); const sec2 = ((Date.now() - t) / 1000).toFixed(0), [ok, text] = await verdict(r, was, await settled(r)), wipe = await q(r.b, 'wipe'); void hp;
  return [ok && see.ok && !wipe, `${see.text}; закрыта ${sec2} с, вошёл ${taps ? 'кнопкой билета' : 'сам, без нажатий'}; ${text}${wipe ? '; второй проиграл' : ''}`];
};
parts['батарея'] = battery(20); if (long) parts['батарея600'] = battery(600);
// ---------- 5. обновление и вторая вкладка
parts['обновил'] = async (r) => { await r.start(); const was = await memo(r.a), t = Date.now(); await r.a.reload(); const taps = await enter(r.a, 'Чужий', 1), sec = (Date.now() - t) / 1000, [ok, text] = await verdict(r, was, await settled(r)); return [ok && taps === 0, `${taps ? 'опять билет, нужна кнопка' : 'вошёл сам'} за ${sec.toFixed(1)} с; ${text}`]; };
parts['вкладка2'] = async (r) => {
  await r.start(); const was = await memo(r.a), old = r.a; const two = await r.page(r.ca, r.pa, 'А2'); await enter(two, 'Чужий', 1); r.a = two; const [ok, text] = await verdict(r, was, await settled(r)); await sleep(3000);
  const word = await q(old, 'link'), calm = (await q(two, 'me')).link === 'open'; await two.close(); await old.locator('.link button.go').click({ timeout: 5000 }).catch(() => {}); await old.waitForTimeout(500); r.a = old; await enter(old, 'Чужий', 1); const [ok2, text2] = await verdict(r, was, await settled(r));
  return [ok && ok2 && !!word && calm, `в старой «${word}», друг у друга не отбирают: ${calm ? 'да' : 'НЕТ'}; новая: ${text}; вернулся в старую кнопкой: ${text2}`];
};
// ---------- 6. WebGL
const gl = (kind) => async (r) => {
  await r.start(); const was = await memo(r.a), before = await q(r.a, 'lum'), t = Date.now(); let word = '';
  if (kind === 'вернулся') await q(r.a, 'gl', 400); else if (kind === 'нет') await q(r.a, 'gl', 0); else { await q(r.a, 'hide', true); await q(r.a, 'gl', 0); await sleep(7000); await q(r.a, 'hide', false); word = 'потерян в фоне; '; }
  await sleep(1500); const ok1 = await until(async () => (await r.a.evaluate(() => !!globalThis.karpaty && globalThis.qa.in() && !globalThis.karpaty.engine.lost && !globalThis.karpaty.engine.renderer.getContext().isContextLost()).catch(() => false)), 90000), sec = ((Date.now() - t) / 1000).toFixed(1);
  if (!ok1) return [false, `${word}за 90 с сама не поднялась: ${await r.a.evaluate(() => (globalThis.karpaty?.engine.lost ? 'чёрный экран' : 'билет')).catch(() => '?')}`]; await sleep(1200); const lum = await q(r.a, 'lum'), [ok, text] = await verdict(r, was, await settled(r));
  return [ok && lum > before * 0.4, `${word}картинка снова через ${sec} с, яркость ${before.toFixed(1)} → ${lum.toFixed(1)}; ${text}`];
};
// Экран на время потери: у одного (кто = 1) или у обоих сразу (2). Карта вернулась через 5 с, и ещё 6 с страница дёргается по 400 мс, как у слепого прохода.
const screen = (who) => async (r) => {
  await r.start(); if (!who) [r.a, r.b, r.pa, r.pb] = [r.b, r.a, r.pb, r.pa]; const no = [], /* 0 — у второго, с телефона */ was = [await memo(r.a), await memo(r.b)], hit = who > 1 ? [r.a, r.b] : [r.a], train = (await q(r.b, 'me')).s;
  const watch = (p) => p.evaluate(() => { const w = (globalThis.qaG = { lost: 0, on: 0, off: 0, back: 0, press: 0, holes: 0, ev: 0, long: [] }), c = globalThis.karpaty.engine.renderer.domElement, now = () => performance.now(), up = () => { const e = document.querySelector('.load.gl'); return !!e && !e.hidden && e.getClientRects().length > 0; };
    c.addEventListener('webglcontextlost', () => { w.ev ||= now(); }); new PerformanceObserver((l) => { for (const e of l.getEntries()) w.long.push([e.startTime, e.duration]); }).observe({ type: 'longtask' });
    c.addEventListener('webglcontextrestored', () => { w.back = now(); const end = now() + 6000, jam = () => { if (now() > end) return; const t = now() + 400; while (now() < t); requestAnimationFrame(jam); }; jam(); });
    const act = globalThis.karpaty.net.act; globalThis.karpaty.net.act = function (a) { if (w.on && !w.off && a.do !== 25) w.press++; return act.call(this, a); };
    setInterval(() => { if (up()) { if (!w.on) w.on = now(); if (w.off) { w.holes++; w.off = 0; } } else if (w.on && !w.off) w.off = now(); }, 20); w.x = c.getContext('webgl2').getExtension('WEBGL_lose_context'); });
  await Promise.all(hit.map(watch)); const t = Date.now(); await Promise.all(hit.map((p) => p.evaluate(() => { globalThis.qaG.lost = performance.now(); globalThis.qaG.x.loseContext(); setTimeout(() => globalThis.qaG.x.restoreContext(), 5000); })));
  await sleep(1200); await r.a.screenshot({ path: `${out}/lost-${who}.png`, timeout: 8000 }).catch(() => {});
  // Жмём во всё подряд: ход, удар, фонарь, сумка, пауза, касания по кнопкам.
  for (const k of ['KeyW', 'KeyE', 'KeyF', 'KeyB', 'KeyI', 'Escape']) { await r.a.keyboard.down(k); await sleep(120); await r.a.keyboard.up(k); } if (who) { await r.a.mouse.click(600, 420); await r.a.mouse.click(1140, 760); } if (who !== 1) for (const [x, y] of [[840, 350], [760, 380], [880, 30]]) await (who ? r.b : r.a).touchscreen.tap(x, y);
  if (await r.a.evaluate(() => globalThis.karpaty.ui.settings && !!document.querySelector('.win:not([hidden])'))) no.push('открылось меню');
  if (!(await q(r.a, 'paused')) || !(await q(r.b, 'paused'))) no.push('мир не стоит'); let see = '';
  if (who < 2) { see = await until(async () => (/Чекаємо/.test(await q(r.b, 'link')) ? q(r.b, 'link') : ''), 3000, 100); if (!see) no.push('второй не видит, кого ждём'); await r.b.screenshot({ path: `${out}/waits.png`, timeout: 8000 }).catch(() => {}); if (!(await r.b.evaluate(() => globalThis.karpaty.ui.busy))) no.push('второй может ходить в стоящем мире'); }
  await sleep(Math.max(0, 9000 - (Date.now() - t))); if (!(await q(r.a, 'paused'))) no.push('мир пошёл, пока картинка дёргается');
  const W = await Promise.all(hit.map(async (p) => { await until(() => p.evaluate(() => globalThis.qaG.off > 0), 40000, 100); await sleep(500); return p.evaluate(() => { const w = globalThis.qaG; return { ev: w.ev - w.lost, long: w.long.filter((x) => x[0] + x[1] > w.lost && x[0] < w.on + 5).map((x) => `${(x[0] - w.lost).toFixed(0)}+${x[1].toFixed(0)}`).join(' '), show: w.on - w.lost, calm: w.off - w.back - 6000, all: w.off - w.lost, press: w.press, holes: w.holes, off: w.off }; }); }));
  for (const w of W) { if (!(w.show >= 0 && w.show < 500)) no.push(`экран через ${w.show.toFixed(0)} мс: событие на ${w.ev.toFixed(0)}, поток занят ${w.long || 'не был'}`); if (!w.off) no.push('экран не ушёл'); else if (w.calm < 0) no.push('экран ушёл посреди рывков'); if (w.press) no.push(`нажатий прошло ${w.press}`); if (w.holes) no.push(`экран мигал ${w.holes}`); }
  const go = await until(async () => !(await q(r.a, 'paused')) && !(await q(r.b, 'paused')) && !(await q(r.a, 'link')) && !(await q(r.b, 'link')), 5000, 100); if (!go) no.push('мир не пошёл дальше'); if (Math.abs((await q(r.b, 'me')).s - train) > 60) no.push('поезд уехал без них');
  const [ok, tail] = await verdict(r, was[0], await settled(r)); no.push(...same(was[1], await memo(r.b)).map((x) => `у второго ${x}`));
  return [ok && !no.length, `экран через ${W.map((w) => w.show.toFixed(0)).join(' и ')} мс, ушёл сам через ${W.map((w) => (w.all / 1000).toFixed(1)).join(' и ')} с, на ${W.map((w) => (w.calm / 1000).toFixed(1)).join(' и ')} с позже последнего рывка; ${see ? `второй видит «${see}»; ` : ''}${no.join('; ') || 'мир стоял у обоих, нажатия не прошли, меню не открылось, потом мир пошёл'}; ${tail}`];
};
parts['webgl-экран'] = screen(1); parts['webgl-второй'] = screen(0); parts['webgl-оба'] = screen(2);
// Карта вернулась, через 2 с пропала опять, вернулась и пропала в третий раз уже в игре: экран не мигает, мир идёт только когда всё ровно, страница не перезагружается.
parts['webgl-дважды'] = async (r) => {
  await r.start(); const was = await memo(r.a), no = []; let loads = 0; r.a.on('framenavigated', (f) => { if (f === r.a.mainFrame()) loads++; });
  await r.a.evaluate(() => { const w = (globalThis.qaG = { on: [], off: [] }), x = globalThis.karpaty.engine.renderer.getContext().getExtension('WEBGL_lose_context'); let was = false; setInterval(() => { const e = document.querySelector('.load.gl'), up = !!e && !e.hidden && e.getClientRects().length > 0; if (up !== was) { was = up; (up ? w.on : w.off).push(performance.now()); } }, 20); w.x = x; w.t = performance.now(); const c = globalThis.karpaty.engine.renderer.domElement; let lost = 0, back = 0; /* по событиям, а не по часам: на занятой машине они опаздывают */ c.addEventListener('webglcontextlost', () => { if (++lost < 3) setTimeout(() => x.restoreContext(), 4000); }); c.addEventListener('webglcontextrestored', () => { if (++back === 1) setTimeout(() => { w.held = w.off.length === 0; x.loseContext(); }, 900); }); x.loseContext(); });
  const calm = await until(() => r.a.evaluate(() => globalThis.qaG.off.length > 0), 40000, 100), w1 = await r.a.evaluate(() => ({ on: globalThis.qaG.on.length, off: globalThis.qaG.off[0] - globalThis.qaG.t, held: globalThis.qaG.held })); if (!calm) return [false, 'экран не ушёл']; if (w1.on !== 1 || !w1.held || w1.off < 8900) no.push(`экран вставал ${w1.on} раз, ушёл через ${(w1.off / 1000).toFixed(1)} с`);
  if (!(await until(async () => !(await q(r.b, 'paused')), 3000, 100))) no.push('мир не пошёл после второй потери'); await sleep(2500);
  await r.a.evaluate(() => { const x = globalThis.qaG.x; x.loseContext(); setTimeout(() => x.restoreContext(), 3000); }); await sleep(1000); if (!(await q(r.b, 'paused'))) no.push('на третьей потере мир не встал');
  if (!(await until(() => r.a.evaluate(() => globalThis.qaG.off.length > 1), 30000, 100))) no.push('после третьей экран не ушёл'); if (!(await until(async () => !(await q(r.b, 'paused')) && !(await q(r.b, 'link')), 4000, 100))) no.push('мир не пошёл после третьей'); if (loads) no.push(`перезагрузок ${loads}`);
  await sleep(1200); const lum = await q(r.a, 'lum'), [ok, tail] = await verdict(r, was, await settled(r)); if (lum < 5) no.push(`картинка тёмная: ${lum.toFixed(1)}`); return [ok && !no.length, `две потери подряд: экран один и тот же, ушёл через ${(w1.off / 1000).toFixed(1)} с; третья уже в игре: ${no.join('; ') || 'мир встал и пошёл, перезагрузок нет'}; яркость ${lum.toFixed(1)}; ${tail}`];
};
// Карта не вернулась: на 15-й секунде кнопка, нажали — назад на своё место.
parts['webgl-кнопка'] = async (r) => {
  await r.start(); const was = await memo(r.a), t = Date.now(); await q(r.a, 'gl', 0); const b = r.a.locator('.load.gl button.go'); await b.waitFor({ timeout: 17500 }).catch(() => {}); const sec = (Date.now() - t) / 1000, ok = await b.isVisible().catch(() => false); if (!ok) return [false, 'кнопки нет'];
  await r.a.screenshot({ path: `${out}/lost-button.png`, timeout: 8000 }).catch(() => {}); await b.click({ timeout: 2000 }).catch(() => {}); const back = await until(() => r.a.evaluate(() => !!globalThis.karpaty && globalThis.qa.in()).catch(() => false), 90000, 100), [good, tail] = await verdict(r, was, await settled(r));
  return [sec > 14 && sec < 17 && !!back && good, `кнопка через ${sec.toFixed(1)} с, нажали, в игре через ${((Date.now() - t) / 1000).toFixed(0)} с от потери; ${tail}`];
};
parts['webgl'] = gl('вернулся'); parts['webgl-нет'] = gl('нет'); parts['webgl-фон'] = gl('фон');
// Картинку отняли и 65 с не дают новую: слова и кнопка, ни одной лишней перезагрузки, второй играет, потом назад само.
parts['webgl-запрет'] = async (r) => {
  await r.start(); const was = await memo(r.a), no = []; let loads = 0; r.a.on('framenavigated', (f) => { if (f === r.a.mainFrame()) loads++; });
  await r.a.evaluate(() => sessionStorage.setItem('qa.nogl', String(Date.now() + 65000))); const t = Date.now(); await q(r.a, 'gl', 0); await sleep(1200); const first = await r.a.evaluate(() => (document.querySelector('.load')?.hidden === false ? document.querySelector('.load-what').textContent : 'ничего')); if (!/Картинка/.test(first)) no.push(`сразу после потери на экране: ${first}`);
  const blank = r.a.locator('.blank'); if (!(await blank.waitFor({ timeout: 30000 }).then(() => true, () => false))) no.push('экрана со словами нет'); else await r.a.screenshot({ path: `${out}/blank.png` }).catch(() => {});
  const text = (await blank.innerText().catch(() => '')).replace(/\n+/g, ' '), button = await blank.locator('button.go').isVisible().catch(() => false), see = await noticed(r.b, 10000); if (!button) no.push('кнопки нет'); if (!see.ok) no.push(see.text); const free = await until(async () => !(await q(r.b, 'paused')), 30000, 100), wait = ((Date.now() - t) / 1000).toFixed(0); if (!free) no.push('мир второго так и стоит'); const had = await q(r.b, 'bag'), id = await q(r.b, 'item', 'ticket_right'); await q(r.b, 'act', { do: 2, id }); if (!(await until(async () => (await q(r.b, 'bag')) !== had, 5000))) no.push('второй не смог поднять свой билет: мир стоит');
  await sleep(Math.max(0, 63000 - (Date.now() - t))); if (loads !== 1) no.push(`перезагрузок за это время ${loads}`);
  const back = await until(() => r.a.evaluate(() => !!globalThis.karpaty && globalThis.qa.in()).catch(() => false), 90000, 100); if (!back) return [false, `не вернулась сама; ${no.join('; ')}`]; const sec = ((Date.now() - t) / 1000).toFixed(0); if (loads !== 2) no.push(`перезагрузок всего ${loads}`);
  const [ok, tail] = await verdict(r, was, await settled(r)); return [ok && !no.length, `на экране «${text}»; ${see.text}; ${no.join('; ') || `мир ждал ${wait} с, дальше второй играл один и поднял свой билет, лишних перезагрузок нет`}; назад сама через ${sec} с при запрете 65 с; ${tail}`];
};
// Видеокарта отнимает картинку снова и снова: каждый раз назад на место без билета, второй раз уже с низким качеством, а после четырёх раз страница не крутится, а просит нажать.
parts['webgl-круг'] = async (r) => {
  await r.start(); const was = await memo(r.a), no = [], secs = []; let loads = 0; r.a.on('framenavigated', (f) => { if (f === r.a.mainFrame()) loads++; });
  for (let i = 1; i <= 4; i++) {
    const t = Date.now(); await q(r.a, 'gl', 0); if (!(await until(() => loads === i, 26000))) { no.push(`${i}-й раз не перезагрузилась`); break; }
    if (!(await until(() => r.a.evaluate(() => !!globalThis.karpaty && globalThis.qa.in()).catch(() => false), 90000, 100))) { no.push(`${i}-й раз не вошла сама`); break; } secs.push(((Date.now() - t) / 1000).toFixed(0)); await sleep(700);
    const d = same(was, await memo(r.a)); if (d.length) no.push(`${i}-й раз: ${d.join(', ')}`);
  }
  if (!no.length) { await q(r.a, 'gl', 0); await sleep(21000); if (loads !== 4) no.push(`пятый раз: перезагрузок ${loads}`); const b = r.a.locator('.load button.go'); if (!(await b.isVisible().catch(() => false))) no.push('кнопки нет'); else { await b.click(); if (!(await until(() => r.a.evaluate(() => !!globalThis.karpaty && globalThis.qa.in()).catch(() => false), 90000, 100))) no.push('после кнопки не вошла'); else { await sleep(700); no.push(...same(was, await memo(r.a))); } } }
  await sleep(300); const said = r.host.log.split('\n').filter((l) => /page /.test(l)).map((l) => l.replace(/^.*?page /, '')); if (said.filter((l) => l.includes('anew: gl')).length !== 4 || !said.some((l) => l.includes('gives up: gl')) || !said.some((l) => l.includes('back: gl'))) no.push(`в журнале не всё: ${said.join(' | ')}`);
  return [!no.length, `четыре потери подряд: назад за ${secs.join(', ')} с; ${no.join('; ') || 'всё своё на месте, пятый раз ждёт кнопки, после неё снова в игре'}; журнал: ${said.join(' | ')}`];
};
// ---------- 7. хост упал
const crash = (sig, wait) => async (r) => {
  await r.start(); await sleep(1200); const id = await q(r.a, 'item', 'ticket_left'); await q(r.a, 'act', { do: 2, id }); const got = await until(async () => /ticket_left/.test(await q(r.a, 'bag')), 3000); if (!got) return [false, 'не поднял билет']; await sleep(sig === 'SIGKILL' ? 5600 : 100);
  const was = await memo(r.a), wasB = await memo(r.b), t = Date.now(); await r.host.down(sig); const word = await until(() => q(r.b, 'link'), 4000); await sleep(Math.max(0, wait * 1000 - (Date.now() - t))); await r.host.up();
  const back = await settled(r, 20000), [ok, text] = await verdict(r, was, back), b = same(wasB, await memo(r.b)); return [ok && !b.length, `пока лежал: «${word ?? ''}»; ${text}${b.length ? `; у второго ${b.join('; ')}` : ''}`];
};
parts['хост-kill9'] = crash('SIGKILL', 6); parts['хост-выход'] = crash('SIGTERM', 3);
// ---------- 8. плохие моменты
parts['подъём-лежащий'] = async (r) => { await r.start({ second: true }); const m = await q(r.b, 'me'); if (!(await q(r.a, 'me')).down) return [false, 'сцена не собралась: первый не лежит']; void m; const id = await r.a.evaluate(() => globalThis.karpaty.net.state.me); await q(r.b, 'act', { do: 10, id }); await sleep(900); r.pa.dead = true; const see = await noticed(r.b, 6000); await q(r.b, 'act', { do: 10, id }); await sleep(8000); r.pa.revive(); const back = await settled(r); await sleep(500); const now = await q(r.a, 'me'), wipe = (await q(r.b, 'wipe')) || (await q(r.a, 'wipe')); return [back.ok && see.ok && !wipe && !now.down, `${see.text}; вернулся за ${back.sec.toFixed(1)} с, ${now.down ? 'ещё лежит' : `на ногах, здоровье ${now.hp}`}${wipe ? ', поражение' : ''}`]; };
parts['подъём-лекарь'] = async (r) => { await r.start({ second: true }); const id = await r.a.evaluate(() => globalThis.karpaty.net.state.me); if (!(await q(r.a, 'me')).down) return [false, 'сцена не собралась']; await q(r.b, 'act', { do: 10, id }); await sleep(900); r.pb.dead = true; const wipe = await until(() => q(r.a, 'wipe'), 12000, 100), t = Date.now(); if (wipe) { await r.a.screenshot({ path: `${out}/wipe.png`, timeout: 8000 }).catch(() => {}); await sleep(Math.max(0, 9000 - (Date.now() - t))); } r.pb.revive(); const ok = await until(async () => (await q(r.b, 'in')) && (await q(r.a, 'mate'))?.online, 15000); if ((await q(r.a, 'me')).down) await q(r.b, 'act', { do: 10, id }); const up = await until(async () => !(await q(r.a, 'me')).down, 9000); return [!!ok && !!up && !wipe, `лекарь пропал на 12 с и вернулся: ${ok ? 'да' : 'НЕТ'}, раненый на ногах: ${up ? 'да' : 'НЕТ'}${wipe ? ', поражение' : ''}`]; };
parts['отход'] = async (r) => { await r.start(); const was = await memo(r.a), s0 = was.me.s; r.pa.dead = true; const see = await noticed(r.b, 9000); await sleep(4000); r.pa.revive(); const back = await settled(r), [ok, text] = await verdict(r, was, back), s = (await q(r.a, 'me')).s; return [ok && see.ok && s > s0 + 15, `поезд ${s0.toFixed(0)} → ${s.toFixed(0)} м; ${see.text}; ${text}`]; };
parts['отход-снаружи'] = async (r) => { await r.start(); const m0 = await q(r.a, 'me'); if (m0.frame) return [false, 'сцена не собралась: герой не на земле']; r.pa.dead = true; const id = await q(r.b, 'item', 'throttle'); await q(r.b, 'act', { do: 14, n: 100, id }); const see = await noticed(r.b, 9000); await sleep(11000); r.pa.revive(); const back = await settled(r); await sleep(1500); const m = await q(r.a, 'me'); return [back.ok && see.ok && m.s > m0.s + 15 && m.frame > 0 && !m.down && m.hp >= m0.hp - 1, `стоял на земле, поезд ушёл на ${(m.s - m0.s).toFixed(0)} м; ${see.text}; вернулся в вагон ${m.frame}, здоровье ${m0.hp} → ${m.hp}`]; };
parts['ель'] = async (r) => { await r.start(); const id = await q(r.a, 'item', 'fallen_tree'); if (!id) return [false, 'сцена не собралась: ели нет']; for (const p of [r.a, r.b]) await q(p, 'act', { do: 3, id }); const v0 = await until(async () => (await q(r.b, 'value', 'fallen_tree')) >= 12 && (await q(r.b, 'value', 'fallen_tree')), 9000); if (!v0) return [false, `не пилят: ${await q(r.b, 'value', 'fallen_tree')}`]; const was = await memo(r.a); r.pa.dead = true; const see = await noticed(r.b, 9000); await sleep(4000); const v1 = await q(r.b, 'value', 'fallen_tree'); r.pa.revive(); const [ok, text] = await verdict(r, was, await settled(r)), v2 = (await q(r.b, 'value', 'fallen_tree')) ?? 100; for (const p of [r.a, r.b]) await q(p, 'act', { do: 3, id }).catch(() => {}); const v3 = await until(async () => { const v = await q(r.b, 'value', 'fallen_tree'); return v === null || v > v2 + 5; }, 9000); return [ok && see.ok && v1 >= v0 && v2 >= v1 && !!v3, `распил ${v0} → ${v1} (один) → ${v2} % и дальше: ${v3 ? 'да' : 'НЕТ'}; ${see.text}; ${text}`]; };
parts['билет'] = async (r) => { await r.start({ wait: 'a' }); const p = r.a; await p.locator('.start form').waitFor(); await p.locator('.start form input:not([type=radio])').fill('Перший'); await sleepTab(p, true); await sleep(5000); await sleepTab(p, false); await p.reload(); r.pa.dead = false; await p.waitForFunction(() => !!globalThis.karpaty, null, { timeout: 90000 }); await p.locator('.start form input:not([type=radio])').fill('Перший'); r.pa.dead = true; await p.locator('.start button.go').click(); await sleep(6000); const word = await p.evaluate(() => document.querySelector('.load')?.innerText ?? ''); r.pa.revive(); const ok = await until(() => q(p, 'in'), 15000), m = await q(p, 'me').catch(() => null); return [!!ok && m?.hero === 0, `фон и обновление на билете, кнопка без сети: «${word.replace(/\s+/g, ' ').trim().slice(0, 90)}», сеть вернулась — вошёл: ${ok ? 'да' : 'НЕТ'}`]; };
parts['яркость'] = async (r) => { await r.start({ wait: 'a' }); await r.a.close(); const p = (r.a = await r.page(r.ca, r.pa, 'А', '&bright=1')); await p.evaluate(() => localStorage.removeItem('kin.lit')); await p.waitForFunction(() => !!globalThis.karpaty, null, { timeout: 90000 }); const go = async () => { await p.locator('.start form input:not([type=radio])').fill('Перший'); await p.locator('.start button.go').click(); await sleep(500); return p.evaluate(() => globalThis.karpaty.ui.busy && !globalThis.karpaty.game.placed); }; const seen = await go(); await sleepTab(p, true); await sleep(5000); await sleepTab(p, false); await p.reload(); await p.waitForFunction(() => !!globalThis.karpaty, null, { timeout: 90000 }); const again = await go(); await p.screenshot({ path: `${out}/bright.png` }); const btn = p.locator('.brightbar button.go'); await btn.click({ timeout: 5000 }); const ok = await until(() => q(p, 'in'), 20000), m = await q(p, 'me').catch(() => null); return [seen && again && !!ok && m?.hero === 0, `экран яркости пережил фон и обновление, вошёл: ${ok ? 'да' : 'НЕТ'}`]; };

/** Сохранения для сцен: одно настоящее, дальше правим числа. */
async function scenes() {
  const r = new Rig('scene'); try { await r.start(); const pose = await q(r.a, 'pose', 2); await r.host.down(); const base = r.host.read(), all = JSON.stringify(base), items = base.tables.Items ?? base.tables.items, it = (n) => items.indexOf(n);
    const make = (f) => { const j = JSON.parse(all); f(j, (h) => j.players.find((p) => p.Hero === h)); return JSON.stringify(j); }, goods = (p) => { const s = (p.Self.Slots ?? p.Self.slots); s[2] = { Item: it('wood'), N: 7, Wear: 0 }; s[3] = { Item: it('bandage'), N: 2, Wear: 0 }; };
    const go = (j) => { Object.assign(j.rules.Engine, { Fire: 90, Pressure: 100, Water: 90, Hand: false, Throttle: 100, Brake: 0 }); };
    const out1 = (p) => { p.Frame = 0; p.X = pose.x + 4 * Math.cos(pose.yaw); p.Z = pose.z - 4 * Math.sin(pose.yaw); p.Y = 0; };
    const lie = (p) => { p.HP = 0; p.PData = { ...p.PData, HP: 0, Down: 1, Wind: 0 }; };
    const tree = JSON.parse(readFileSync('assets/world/ch1.json', 'utf8')).points.tree, at = (p, dx) => { p.Frame = 0; p.X = tree.x + dx; p.Z = tree.z - 1.1; p.Y = 0; (p.Self.Slots ?? p.Self.slots)[4] = { Item: it('saw'), N: 1, Wear: 0 }; };
    const plain = make((j, p) => { goods(p(0)); goods(p(1)); });
    return { '': plain, 'подъём-лежащий': make((j, p) => { goods(p(0)); lie(p(0)); }), 'подъём-лекарь': make((j, p) => lie(p(0))), 'отход': make((j, p) => { goods(p(0)); go(j); }), 'отход-снаружи': make((j, p) => { go(j); Object.assign(j.rules.Engine, { Throttle: 0, V: 0 }); out1(p(0)); Object.assign(p(1), { Frame: 1, X: 0.35, Z: -1.7 }); }), 'ель': make((j, p) => { goods(p(0)); at(p(0), -0.4); at(p(1), 0.5); j.rules.Engine.S = 1497; j.train.S = 1497; }) };
  } finally { await r.stop(); }
}

const [k, of] = arg('slice', '1/1').split('/').map(Number), names = only ? only.split(',') : Object.keys(parts).filter((_, i) => i % of === k - 1), rows = [], t0 = Date.now(); for (const n of names) if (!parts[n]) { console.error(`нет части «${n}», есть: ${Object.keys(parts).join(', ')}`); process.exit(2); }
const saves = await scenes(), queue = [...names];
await Promise.all(Array.from({ length: jobs }, async () => {
  while (queue.length) {
    const n = queue.shift(), t = Date.now(), r = new Rig(`p${names.indexOf(n)}`, saves[n] ?? (n.startsWith('ход-') ? saves['отход'] : n.startsWith('земля-') ? saves['отход-снаружи'] : saves[''])); let ok = false, text = '';
    try { [ok, text] = await Promise.race([parts[n](r), sleep(n.endsWith('600') ? 9e5 : 24e4).then(() => { throw new Error('висит дольше четырёх минут'); })]); } catch (e) { text = `сломалось: ${String(e.message ?? e).split('\n')[0]}`; }
    if (!ok) await Promise.all([r.a, r.b].map((p, i) => p?.screenshot({ path: `${out}/${n}-${'ab'[i]}.png`, timeout: 8000 }).catch(() => {})));
    if (r.bad.length) { ok = false; text += ` | ошибки: ${[...new Set(r.bad)].slice(0, 3).join(' / ')}`; } await r.stop().catch(() => {});
    const told = (r.host.log ?? '').split('\n').filter((l) => / page /.test(l)).map((l) => l.replace(/^.*? page /, '')); if (told.length && n !== 'webgl-круг') text += ` | журнал: ${told.slice(0, 6).join(' / ')}`;
    const sec = (Date.now() - t) / 1000; rows.push({ name: n, ok: !!ok, text, sec }); console.log(`${ok ? 'да ' : 'НЕТ'} ${n}: ${text} (${sec.toFixed(0)} с)`); if (!ok) for (const l of (r.story ?? []).slice(-14)) console.log(`      ${l}`);
  }
}));
rows.sort((x, y) => names.indexOf(x.name) - names.indexOf(y.name)); writeFileSync(`${out}/drop.json`, JSON.stringify(rows, null, 1)); void existsSync;
const no = rows.filter((x) => !x.ok).length; console.log(`\n${rows.length - no} из ${rows.length} прошли за ${((Date.now() - t0) / 1000).toFixed(0)} с`); await browser.close(); process.exit(no ? 1 : 0);
