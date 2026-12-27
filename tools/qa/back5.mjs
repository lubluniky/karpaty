// Последняя глава и беды: обновили страницу, пропала сеть, потерялась видеокарта. Две настоящие страницы, настоящие часы (pair.mjs так не умеет: там время ведёт проход).
//   tools/qa/gpu.sh имя --run 'cd server && CGO_ENABLED=0 go build -o ../karpaty ./cmd/karpaty && cd .. && node tools/qa/back5.mjs --saves tools/qa/tmp5 [--part …]'
// Сохранения check, half и dawn пишет `CH5_SAVES=папка go test -run Ch5ForTwo ./internal/rules`. Каждая часть — свой хост. Код 1, если хоть одна не прошла. Личный файл хосту не даём.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './page.mjs';
import { Proxy } from '../net/proxy.ts';
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, saves = arg('saves', 'tools/qa/tmp5'), only = arg('part', '').split(',').filter(Boolean), out = 'out/back5'; mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, ms = 15000) => { for (const e = Date.now() + ms; Date.now() < e; await sleep(60)) { const v = await f(); if (v) return v; } return null; }, dir = mkdtempSync(join(tmpdir(), 'back5-')), b = await launch();
const INIT = () => { try { localStorage.setItem('kin.lit', '1'); } catch { /* закрыто */ } const w = (globalThis.q5 = { heard: [], dawn: [], vira: [] }); const t = setInterval(() => { const n = globalThis.karpaty?.net; if (!n) return; clearInterval(t); n.on('event', (e) => { if (e.key) w.heard.push(e.key); }); setInterval(() => { for (const e of n.state.entities.values()) { const l = w[e.typeName]; if (l && l.at(-1) !== e.state) l.push(e.state); } }, 50); }, 5); };
class Rig {
  constructor(save) { this.save = join(dir, `${Math.random()}.json`); copyFileSync(join(saves, `${save}.json`), this.save); this.bad = []; }
  async start() {
    let log = ''; this.p = spawn('./karpaty', ['-dir', '.', '-addr', '127.0.0.1:0', '-save', this.save, '-quiet', '-seed', '7', '-personal', ''], { stdio: ['ignore', 'ignore', 'pipe'] }); this.p.stderr.on('data', (x) => { log += x; });
    const port = Number((await until(() => log.match(/http:\/\/127\.0\.0\.1:(\d+)/)))?.[1]); if (!port) throw new Error(`хост не встал: ${log.slice(-200)}`); this.px = new Proxy(port); await this.px.listen(); this.ports = [this.px.port, port];
    [this.a, this.b] = await Promise.all([this.page(0), this.page(1)]); await Promise.all([this.in(this.a), this.in(this.b)]); return this;
  }
  async page(i) { const c = await b.newContext(i ? { viewport: { width: 912, height: 420 }, hasTouch: true, isMobile: true } : { viewport: { width: 1194, height: 834 } }); await c.addInitScript(INIT); const p = await c.newPage(); p.on('pageerror', (e) => this.bad.push(`${'АБ'[i]}: ${e.message.slice(0, 160)}`)); p.setDefaultNavigationTimeout(60000); await p.goto(`http://127.0.0.1:${this.ports[i]}/index.html?auto=1&hero=${i}&name=${'ab'[i]}&q=low&dpr=1`); return p; }
  async in(p) { if (!(await until(() => p.evaluate(() => !!globalThis.karpaty?.game?.placed && globalThis.karpaty.net.state.link === 'open').catch(() => false), 180000))) throw new Error('страница не вошла за 3 минуты'); }
  async stop() { await Promise.all([this.a, this.b].map((p) => p?.context().close().catch(() => {}))); this.px?.close(); this.p.kill('SIGKILL'); }
}
const st = (p, n) => p.evaluate((n) => { for (const e of globalThis.karpaty.net.state.entities.values()) if (e.typeName === n) return e.state; return -1; }, n), ears = (p) => p.evaluate(() => globalThis.q5), times = (l, k) => l.filter((x) => x === k).length, twice = (l) => [...new Set(l.filter((k) => k.startsWith('scene.') || k === 'clack'))].filter((k) => times(l, k) > 1);
const lum = (p) => p.evaluate(() => { const e = globalThis.karpaty.engine, c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); e.frame(1 / 60); g.drawImage(e.renderer.domElement, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] + d[i + 1] + d[i + 2]; return n / 3072; });
/** Рассвет только прибывает. */
const down = (l) => { for (let i = 1; i < l.length; i++) if (l[i] < l[i - 1]) return `${l[i - 1]} → ${l[i]}`; return ''; };
/** Беда с первой страницей; отдаёт, что страница слышала до неё: после обновления список чистый. */
const woes = {
  'обновление': async (r) => { const was = await ears(r.a); await r.a.reload(); await r.in(r.a); return was; },
  'сеть': async (r) => { r.px.dead = true; await sleep(9000); const text = await r.a.evaluate(() => document.querySelector('.link')?.textContent.trim() ?? ''); console.log(`   у пропавшего на экране «${text}»`); r.px.revive(); await until(() => r.a.evaluate(() => globalThis.karpaty.net.state.link === 'open'), 15000); return { heard: [], dawn: [] }; },
  'видеокарта': async (r) => { await r.a.evaluate(() => { const e = globalThis.karpaty.engine.renderer.getContext().getExtension('WEBGL_lose_context'); e.loseContext(); setTimeout(() => e.restoreContext(), 1500); }); await sleep(3000); await until(() => r.a.evaluate(() => !!globalThis.karpaty?.game?.placed && !globalThis.karpaty.engine.renderer.getContext().isContextLost()).catch(() => false), 40000); return { heard: [], dawn: [] }; },
};
/** Сойти с поезда ногами и кнопкой: к торцевой двери, открыть, на площадку, вбок к ступеням, «Зійти». Отдаёт, на чём встал. */
async function leave(p) {
  const h = () => p.evaluate(() => { const g = globalThis.karpaty, h = g.game.hero, d = [...g.net.state.entities.values()].find((e) => e.typeName === 'door' && e.frame === 2 && e.z > 4); return { f: h.frame, x: h.x, z: h.z, open: (d?.state & 2) !== 0 }; });
  const go = async (x, z) => { await p.evaluate(([x, z]) => { clearInterval(globalThis.w5); globalThis.w5 = setInterval(() => { const h = globalThis.karpaty.game.hero; h.yaw = Math.atan2(x - h.x, z - h.z); h.pitch = 0; }, 16); }, [x, z]); await sleep(80); await p.keyboard.down('KeyW'); const ok = await until(async () => { const v = await h(); return v.f === 0 || Math.hypot(x - v.x, z - v.z) < 0.25; }, 10000); await p.keyboard.up('KeyW'); await p.evaluate(() => clearInterval(globalThis.w5)); return ok; };
  const look = (yaw, pitch) => p.evaluate(([y, q]) => { const h = globalThis.karpaty.game.hero; h.yaw = y; h.pitch = q; }, [yaw, pitch]);
  if (!(await go(0, 3.3))) return 'не дошёл до двери'; await look(0, -0.1); await sleep(300);
  if (!(await until(async () => { if ((await h()).open) return true; await p.keyboard.press('KeyE', { delay: 80 }); await sleep(700); return (await h()).open; }, 9000))) return 'дверь не открылась';
  if (!(await go(0, 4.75))) return 'не вышел на площадку'; if (!(await go(0.62, 4.75))) return 'не дошёл до ступеней'; await look(Math.PI / 2, -0.2); await sleep(300);
  return (await until(async () => { if ((await h()).f === 0) return true; await p.keyboard.press('KeyE', { delay: 80 }); await sleep(900); return (await h()).f === 0; }, 9000)) ? '' : 'не сошёл';
}
/** save, когда случается, чем кончается, что обязано прозвучать у второй ровно раз. */
const scenes = {
  check: { when: async () => sleep(1500), end: async () => { await sleep(3000); return true; }, check: async (r) => ((await st(r.a, 'controller')) & 256 ? 'дверь открылась одному' : '') },
  half: { when: async () => sleep(1200), end: (r) => until(async () => (await st(r.b, 'vira')) & 8 && (await ears(r.b)).heard.includes('scene.ch5.tea.1'), 40000), once: ['scene.ch5.tea.1'] },
  tea: { save: 'half', when: (r) => until(async () => (await ears(r.b)).heard.includes('scene.ch5.tea.1'), 40000), end: (r) => until(async () => r.b.evaluate(() => globalThis.karpaty.net.state.quests.some((q) => q.id === 'ch5.home')), 60000), once: ['scene.ch5.tea.1'] },
  // Приехали, оба ещё в вагоне: после беды цель та же, сходят сами, страница конца у обоих.
  arrive: { when: () => sleep(1500).then(() => true), end: async (r) => {
    const no = []; for (const [i, p] of [r.a, r.b].entries()) if (!(await until(() => p.evaluate(() => globalThis.karpaty.net.state.quests.some((q) => q.id === 'ch5.light' && !q.done && q.step === 1) && document.body.innerText.includes('Приїхали')), 8000))) no.push(`${'АБ'[i]}: цель не «приехали»`);
    for (const [i, p] of [r.b, r.a].entries()) { const t = await leave(p); if (t) no.push(`${'БА'[i]}: ${t}`); }
    for (const [i, p] of [r.a, r.b].entries()) if (!(await until(() => p.evaluate(() => !!document.querySelector('.fin:not([hidden])')).catch(() => false), 60000))) no.push(`${'АБ'[i]}: страницы конца нет`);
    if (no.length) console.log(`   ${no.join('; ')}`); return !no.length; } },
  dawn: { when: (r) => until(async () => (await st(r.b, 'dawn')) >= 20, 40000), end: (r) => until(async () => (await st(r.b, 'dawn')) >= 100, 80000), once: ['scene.ch5.dawn.1', 'scene.ch5.dawn.2', 'scene.ch5.dawn.3', 'scene.ch5.dawn.4'] },
};
let bad = 0; const jobs = []; for (const s of Object.keys(scenes)) for (const w of Object.keys(woes)) if (!only.length || only.includes(`${s}-${w}`) || only.includes(s)) jobs.push([s, w]);
if (process.argv.includes('--look')) { const r = await new Rig('check').start(); const v = JSON.parse(await r.a.evaluate(() => { const g = globalThis.karpaty, h = g.game.hero; return JSON.stringify({ глаза: g.game.eyes.pos.y, ноги: h.at.y, вещи: g.game.beings.list.filter((v) => /5$|wall|vira|contr|loner/.test(v.name)).map((v) => [v.name, +v.y.toFixed(2), +v.e.wy.toFixed(2), +v.e.y.toFixed(2)]) }); })); const off = v.вещи.filter((q) => Math.abs(q[1] - q[2]) > 0.1); console.log(JSON.stringify(v)); if (off.length) { bad++; console.log(`НЕТ высота вещи и высота её места расходятся: ${off.map((q) => q[0]).join()}`); } await r.stop(); }
// Письмо без личного файла: свой текст по умолчанию, с руки, клавишей; прочли — подсказка гаснет. И стена половинок на глаз: ни одной, три, сорок пять.
if (!only.length || only.includes('letter')) {
  const r = await new Rig('dawn').start(), no = []; await until(async () => (await st(r.a, 'dawn')) > 36, 60000); const tip = () => r.a.evaluate(() => document.querySelector('.tip')?.classList.contains('on') ? document.querySelector('.tip span').textContent : '');
  const hand = async () => r.a.evaluate(() => { const z = globalThis.karpaty, n = z.net.state, i = n.self.slots.findIndex((q) => (n.items[q.item] ?? '').startsWith('ticket')); return [i, n.items[n.entities.get(n.me).state >> 8]]; }); const [, held] = await hand(); if (!String(held).startsWith('ticket')) { await r.a.keyboard.press('KeyB'); await sleep(500); }
  await r.a.evaluate(() => { globalThis.karpaty.game.hero.pitch = 0.2; }); const t1 = await until(tip, 6000); if (!t1) no.push('с билетом в руке ничего не предложено'); await r.a.screenshot({ path: `${out}/letter-1.jpg`, quality: 85 }); await r.a.keyboard.press('KeyE', { delay: 80 });
  const words = await until(() => r.a.evaluate(() => { const e = document.querySelector('.back'); return e && !e.hidden ? e.textContent : ''; }), 5000); if (!words) no.push('письмо не открылось'); else console.log(`   письмо без файла: ${words.length} знаков`); if (words?.includes('letter.')) no.push('вместо письма ключ словаря'); await r.a.screenshot({ path: `${out}/letter-2.jpg`, quality: 85 });
  await sleep(500); await r.a.mouse.click(500, 400); await sleep(700); if (await r.a.evaluate(() => !document.querySelector('.back').hidden)) no.push('письмо не закрылось'); const t2 = await tip(); if (t2 === t1) no.push(`прочли, а подсказка «${t2}» осталась`); await r.a.evaluate(() => { globalThis.karpaty.game.hero.pitch = -0.6; }); await sleep(500); if ((await tip()) !== t1) no.push('опустил глаза на билет, а перевернуть нечем');
  if (r.bad.length) no.push(r.bad[0]); await r.stop(); if (no.length) bad++; console.log(`${no.length ? 'НЕТ' : 'да '} письмо без файла: ${no.join('; ') || 'читается, закрывается, подсказка гаснет'}`);
}
if (!only.length || only.includes('wall')) {
  const r = await new Rig('check').start(), walk = async (x, z) => { await r.a.evaluate(([x, z]) => { const h = globalThis.karpaty.game.hero; clearInterval(globalThis.w5); globalThis.w5 = setInterval(() => { h.yaw = Math.atan2(x - h.x, z - h.z); h.pitch = 0; }, 16); }, [x, z]); await sleep(80); await r.a.keyboard.down('KeyW'); const ok = await until(() => r.a.evaluate(([x, z]) => { const h = globalThis.karpaty.game.hero; return Math.hypot(x - h.x, z - h.z) < 0.3; }, [x, z]), 20000); await r.a.keyboard.up('KeyW'); await r.a.evaluate(() => clearInterval(globalThis.w5)); if (!ok) r.bad.push(`не дошёл до ${x}, ${z}`); };
  for (const [x, z] of [[9, 154.2], [9, 151.8], [8.3, 149]]) await walk(x, z);
  for (const n of [0, 3, 45, 45 + 256]) { await r.a.evaluate((n) => { const g = globalThis.karpaty, h = g.game.hero, e = [...g.net.state.entities.values()].find((q) => q.typeName === 'ticket_wall'); clearInterval(globalThis.w5); globalThis.w5 = setInterval(() => { e.state = n; h.yaw = Math.PI / 2; h.pitch = -0.05; }, 5); }, n); await sleep(1500); await r.a.screenshot({ path: `${out}/wall-${n}.jpg`, quality: 85 }); }
  if (r.bad.length) { bad++; console.log('НЕТ стена:', r.bad[0]); } else console.log('да  стена половинок: снимки 0, 3, 45 и целая'); await r.stop();
}
// Развилки последней проверки: спиной, половина убрана, один отошёл посреди схождения — дверь стоит; потом вместе — открывается, щелчок один.
if (!only.length || only.includes('forks')) {
  const r = await new Rig('check').start(), no = [], two = [r.a, r.b], fold = (p) => p.evaluate(() => [...globalThis.karpaty.net.state.entities.values()].find((e) => e.typeName === 'controller')?.value ?? -1), open = async () => ((await st(r.a, 'controller')) & 256) !== 0 || times((await ears(r.b)).heard, 'clack') > 0;
  const face = (p, yaw) => p.evaluate((yaw) => { clearInterval(globalThis.w5); globalThis.w5 = setInterval(() => { const h = globalThis.karpaty.game.hero; h.yaw = yaw; h.pitch = 0; }, 16); }, yaw), slot = (p, own) => p.evaluate((own) => { const n = globalThis.karpaty.net.state, held = (n.items[n.entities.get(n.me).state >> 8] ?? '').startsWith('ticket'); return held === own ? '' : 'KeyB'; }, own);
  const hand = async (p, own) => { const k = await slot(p, own); if (k) await p.keyboard.press(k, { delay: 60 }); await sleep(500); if (await slot(p, own)) no.push(own ? 'половину не достать' : 'половину не убрать'); };
  const go = async (p, x, z) => { await p.evaluate(([x, z]) => { clearInterval(globalThis.w5); globalThis.w5 = setInterval(() => { const h = globalThis.karpaty.game.hero; h.yaw = Math.atan2(x - h.x, z - h.z); h.pitch = 0; }, 16); }, [x, z]); await sleep(80); await p.keyboard.down('KeyW'); if (!(await until(() => p.evaluate(([x, z]) => Math.hypot(x - globalThis.karpaty.game.hero.x, z - globalThis.karpaty.game.hero.z) < 0.25, [x, z]), 15000))) no.push(`не дошёл до ${x}, ${z}`); await p.keyboard.up('KeyW'); };
  const say = (w, bad) => { console.log(`   ${bad ? 'НЕТ' : 'да '} ${w}`); if (bad) no.push(w); }, shot = (n) => Promise.all(two.map((p, i) => p.screenshot({ path: `${out}/fork-${n}-${'ab'[i]}.jpg`, quality: 85 })));
  await Promise.all([face(r.a, Math.PI), face(r.b, 0)]); await Promise.all([go(r.a, 9.4, 157.3), go(r.b, 9.4, 158.4)]); await Promise.all([face(r.a, Math.PI), face(r.b, 0)]); await Promise.all(two.map((p) => hand(p, true)));
  await sleep(5000); await shot('back'); say('спиной друг к другу: дверь стоит', await open()); await hand(r.b, false); await Promise.all([face(r.a, 0), face(r.b, Math.PI)]); await sleep(5000); await shot('hidden'); say('половина убрана у одного: дверь стоит', await open());
  await hand(r.b, true); const up = await until(async () => { const v = await fold(r.a); return v >= 25 && v < 80 ? v : 0; }, 6000); if (!up) say('половины сходятся', true); else { await go(r.a, 9.4, 153.5); await sleep(1500); say(`отошёл на ${up}%: дверь стоит, половины врозь (${await fold(r.a)}%)`, (await open()) || (await fold(r.a)) > 5); await shot('left'); }
  await go(r.a, 9.4, 157.3); await Promise.all([face(r.a, 0), face(r.b, Math.PI)]); const done = await until(open, 8000); await sleep(600); await shot('met'); say('вернулся и сошлись: щелчок', !done); await sleep(3000); for (const p of two) if (times((await ears(p)).heard, 'clack') !== 1) no.push(`щелчков ${times((await ears(p)).heard, 'clack')}`);
  if (r.bad.length) no.push(r.bad[0]); await r.stop(); if (no.length) bad++; console.log(`${no.length ? 'НЕТ' : 'да '} развилки проверки: ${no.join('; ') || 'каждая как надо'}`);
}
// Из четвёртой главы в последнюю, на настоящих часах: сохранение down.json (конец главы 4, поезд идёт), пометку draft снимает тот, кто запускает, и в data, и в dist. Мир новый, снега нет, ноги идут, рывки кадра сосчитаны.
if (only.includes('next')) {
  const r = await new Rig('down').start(), no = [], ch = (p) => p.evaluate(() => (globalThis.karpaty.game.placed && globalThis.karpaty.world ? globalThis.karpaty.net.state.chapter : 0));
  await r.b.evaluate(() => { const g = globalThis.karpaty, t = [...g.net.state.entities.values()].find((e) => e.typeName === 'throttle'); setInterval(() => { if (g.net.state.chapter === 4 && !g.net.state.train.throttle) g.net.act({ do: 14, id: t.id, n: 100 }); }, 2000); });
  // Каждый кадр главы 5 с первого: сколько вызовов и треугольников, и сколько подряд выше потолка (150 и 400 тыс.).
  for (const p of [r.a, r.b]) await p.evaluate(() => { const l = (globalThis.f5 = []); let t0 = 0; const f = () => { const g = globalThis.karpaty, s = g?.engine?.stats; if (g?.net.state.chapter === 5 && s) { const t = performance.now(); t0 ||= t; if (t - t0 < 25000) l.push([Math.round(t - t0), s.calls, Math.round(s.tris / 1000), +!!g.game.placed, +!!g.ui.busy]); } requestAnimationFrame(f); }; requestAnimationFrame(f); });
  if (!(await until(async () => (await ch(r.a)) === 5 && (await ch(r.b)) === 5, 200000))) no.push('глава 5 не началась'); else {
    await until(() => r.a.evaluate(() => !globalThis.karpaty.ui.busy), 60000); await sleep(3000);
    const at = (p) => p.evaluate(() => { const h = globalThis.karpaty.game.hero; return [h.frame, +h.x.toFixed(2), +h.z.toFixed(2), h.sit ?? 0]; }), was = [await at(r.a), await at(r.b)]; console.log(`   проснулись ${JSON.stringify(was)}, загрузка закрыта`); await r.a.screenshot({ path: `${out}/next-1.jpg`, quality: 88 });
    // Каждый идёт на все четыре стороны по секунде: хоть куда-то ноги идут.
    for (const [i, p] of [r.a, r.b].entries()) { let far = 0; for (const k of ['KeyW', 'KeyS', 'KeyA', 'KeyD']) { const a = await at(p); await p.keyboard.down(k); await sleep(1000); await p.keyboard.up(k); const b = await at(p); far = Math.max(far, a[0] === b[0] ? Math.hypot(a[1] - b[1], a[2] - b[2]) : 9); } console.log(`   ${'АБ'[i]}: за секунду прошёл до ${far.toFixed(2)} м, теперь ${JSON.stringify(await at(p))}`); if (far < 0.4) no.push(`${'АБ'[i]} не может сойти с места`); }
    // Рывки: длиннейшие кадры за десять секунд взгляда на очередь.
    const slow = await r.a.evaluate(() => new Promise((ok) => { const G = WebGL2RenderingContext.prototype, n3 = { texStorage2D: 0, texStorage3D: 0, linkProgram: 0 }; for (const k of Object.keys(n3)) { const was = G[k]; G[k] = function (...a) { n3[k]++; return was.apply(this, a); }; } const l = [], g = globalThis.karpaty, end = performance.now() + 10000; let t = performance.now(); const f = (n) => { l.push(n - t); t = n; g.game.hero.yaw += 0.02; if (n < end) requestAnimationFrame(f); else { l.sort((a, b) => b - a); ok({ mid: Math.round(l[l.length >> 1]), top: l.slice(0, 5).map(Math.round), n: l.length, n3 }); } }; requestAnimationFrame(f); })); console.log(`   кадров ${slow.n}, медиана ${slow.mid} мс, самые долгие кадры, мс: ${slow.top.join(', ')}; за это время ${JSON.stringify(slow.n3)}`); await r.a.screenshot({ path: `${out}/next-2.jpg`, quality: 88 });
  }
  for (const [i, p] of [r.a, r.b].entries()) { const l = await p.evaluate(() => globalThis.f5), top = (k) => l.reduce((m, f) => (f[k] > m[k] ? f : m), l[0] ?? [0, 0, 0, 0, 0]), over = l.filter((f) => f[1] > 150 || f[2] > 400), run = over.length ? over.at(-1)[0] - over[0][0] : 0;
    console.log(`   ${'АБ'[i]}: первые 25 с главы 5, кадров ${l.length}; больше всего вызовов ${JSON.stringify(top(1))}, треугольников ${JSON.stringify(top(2))} [мс, вызовы, тыс., стоит, занавес]; выше потолка ${over.length} кадров за ${run} мс: ${JSON.stringify(over.slice(0, 6))}`); }
  if (r.bad.length) no.push(r.bad[0]); await r.stop(); if (no.length) bad++; console.log(`${no.length ? 'НЕТ' : 'да '} из четвёртой в последнюю: ${no.join('; ') || 'началась, ноги идут'}`);
}
for (const [s, w] of jobs) {
  const t0 = Date.now(), c = scenes[s], no = []; let r;
  try {
    r = await new Rig(c.save ?? s).start(); if (!(await c.when(r))) if (c.when.length) no.push('сцена не началась'); const was = await woes[w](r); await sleep(900); await r.a.screenshot({ path: `${out}/${s}-${w}.jpg`, quality: 85 }); const l = await lum(r.a); if (!(l > 1)) no.push(`кадр чёрный (${l.toFixed(1)})`);
    if (!(await c.end(r))) no.push('сцена не дошла до конца'); if (s !== 'arrive' /* там в конце страница итогов */ && !(await until(() => r.a.evaluate(() => !globalThis.karpaty.ui.busy).catch(() => false), 20000))) no.push('у вернувшегося экран всё ещё закрыт'); await r.a.screenshot({ path: `${out}/${s}-${w}-после.jpg`, quality: 85 }); const a = await ears(r.a), o = await ears(r.b), more = await c.check?.(r); if (more) no.push(more);
    const d2 = twice(o.heard); if (d2.length) no.push(`вторая слышала дважды: ${d2.join()}`); /* сеть пропала посреди реплики: вернувшемуся её повторяют, один раз (ch5.go, cues) */ const d1 = [...new Set(a.heard)].filter((k) => /^scene|clack/.test(k) && times(a.heard, k) > (w === 'сеть' ? 2 : 1)); if (d1.length) no.push(`вернувшийся слышал дважды: ${d1.join()}`);
    for (const k of c.once ?? []) { if (!times(o.heard, k)) no.push(`вторая не слышала ${k}`); if (!times([...was.heard, ...a.heard], k)) no.push(`вернувшийся не слышал ${k}`); }
    for (const [n, x] of [['вернувшийся', a], ['вторая', o]]) { const z = down(x.dawn); if (z) no.push(`${n}: рассвет откатился ${z}`); } if (r.bad.length) no.push(`ошибки: ${[...new Set(r.bad)].slice(0, 3).join(' | ')}`);
    const again = was.heard.filter((k) => /^scene|clack/.test(k) && a.heard.includes(k)); if (again.length) console.log(`   повторено вернувшемуся: ${again.join()}`);
  } catch (e) { no.push(String(e.message).slice(0, 300)); }
  await r?.stop().catch(() => {}); if (no.length) bad++; console.log(`${no.length ? 'НЕТ' : 'да '} ${s}, ${w}: ${no.join('; ') || 'сцена дошла до конца'} (${Math.round((Date.now() - t0) / 1000)} с)`);
}
await b.close(); process.exit(bad ? 1 : 0);
