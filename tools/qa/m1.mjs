// Рубеж M1: двое на настоящем хосте. Две страницы Chromium, у первой клавиши (1194×834), у второй пальцы (912×420).
//   node tools/qa/m1.mjs --server <программа karpaty> [--demo N] [--full: глава 1 по порядку, от билетов до отхода] [--film: видео и журнал рук, см. handfilm.mjs] [--out out/m1] [--port 7790] [--gpu] [--meek: на ходу первый не отбивается, пока не упадёт; вторая бежит поднимать] [--late: что собралось и залилось после загрузки, late.mjs] [--ear: немые и опоздавшие звуки, ear.mjs] [--net 50: канал в мегабитах] [--q high]
// Каждый шаг печатает числа. Код 1, если хоть один не прошёл или страница ругнулась в консоль.
// Взгляд скрипт ставит сам, а идёт, рубит, топит и бьёт настоящими нажатиями.
import { NO_POLL } from './chrome.mjs';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { late, tell, watchLate } from './late.mjs';
import { ear, heard, slow, tellEar } from './ear.mjs';
import { ours } from './host.mjs';
import { watcher } from './alive.mjs';
import { voidSpy } from './void.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, has = (n) => process.argv.includes(`--${n}`);
const out = arg('out', 'out/m1'), port = arg('port', '7790'), demo = arg('demo', ''), full = has('full');
mkdirSync(out, { recursive: true });
// --from <сохранение>: сразу вторая половина главы, --s <м>: поставить поезд ближе к ели. --tail: вторая половина следом за первой.
const from = arg('from', ''), tail = has('tail') || !!from, saved = join(mkdtempSync(join(tmpdir(), 'karpaty-')), 'save.json');
if (from) { const j = JSON.parse(readFileSync(from, 'utf8')), at = Number(arg('s', '0')); if (at) { const put = (o) => { for (const k in o) if (k === 'Engine' && o[k] && typeof o[k] === 'object') { o[k].S = at; o[k].V = 0; } else if (o[k] && typeof o[k] === 'object') put(o[k]); }; put(j.rules); j.train.S = at; if ('s' in j.train) j.train.s = at; } writeFileSync(saved, JSON.stringify(j)); }
const srv = spawn(arg('server', './karpaty'), ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', saved, ...(from ? [] : ['-new']), '-quiet', ...(demo ? ['-demo', demo] : [])], { stdio: ['ignore', 'inherit', 'inherit'] });
srv.on('error', (e) => { console.error('хост не запустился:', e.message); process.exit(1); });
const { chromium } = await import('playwright').catch(() => import('playwright-core'));
const browser = await chromium.launch(has('gpu') ? { channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] } : { channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', NO_POLL, '--ignore-gpu-blocklist'] });
const blank = [], eye = watcher(out, blank); /** Есть ли мир на экране у обоих: после каждого шага и у каждого снимка. */ const look = (tag) => Promise.all([a, b].map((u) => u && eye(u.p, u === a ? 'a' : 'b', tag)));
const bad = [], absent = new Set(), rows = []; let failed = 0;
const cab = JSON.parse(readFileSync('data/train.json', 'utf8')).frames[0].fittings, lies = (id) => { const [x, y, z] = JSON.parse(readFileSync('data/chapters/ch1.json', 'utf8')).loot.find((q) => q.item === id).at; return [x, y + 0.08, z]; }, spot = (id) => cab.find((q) => q.id === id).at;   // приборы кабины переставляют, берём место из данных
const film = has('film') ? await import('./handfilm.mjs') : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(name, hero, width, height, touch) {
  const c = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch }), p = await c.newPage();
  p.on('console', (m) => { if (m.type() === 'error' && !/Close received after close|Failed to load resource/.test(m.text())) bad.push(`${name}: ${m.text()}`); }); p.on('response', (r) => { if (r.status() < 400) return; const f = new URL(r.url()).pathname; if (r.status() === 404 && f.startsWith('/assets/models/')) absent.add(f.slice(15).replace('.json', '')); else bad.push(`${name}: ${r.status()} ${f}`); }); p.on('pageerror', (e) => bad.push(`${name}: ${e.message}`));
  if (has('late')) await p.addInitScript(watchLate);
  await p.addInitScript(voidSpy);
  if (has('ear')) await p.addInitScript(ear); if (arg('net', '')) await slow(p, Number(arg('net', '')));
  await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=${hero}&name=${encodeURIComponent(name)}&q=${arg('q', 'low')}`, { timeout: 120000 });
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 120000 });
  // Помощники живут на странице: место, поезд, прицел.
  await p.evaluate(() => {
    const z = globalThis.karpaty, h = z.game.hero, s = z.net.state;
    const notes = []; z.net.on('note', (t, v) => notes.push([t, v]));
    const fails = []; z.net.on('event', (e) => { if (/^fail/.test(e.key ?? '')) fails.push(e.key); });
    globalThis.qa = {
      fails: () => fails.splice(0).join(' '),
      me: () => ({ id: s.me, frame: h.frame, x: h.x, y: h.y, z: h.z, wx: h.at.x, wy: h.at.y, wz: h.at.z, deed: z.game.reach.deed, hop: h.hop, yaw: +h.yaw.toFixed(2), leap: h.canLeap ? h.leap.kind + (h.leap.sure ? "!" : "") : "", down: ((s.entities.get(s.me)?.state ?? 0) & 2) !== 0 }),
      // Коротко о себе: где, сколько здоровья, упал ли, тащат ли.
      trace: () => { const e = s.entities.get(s.me); return `${h.frame}:${h.x.toFixed(0)},${h.z.toFixed(0)} hp${e?.hp ?? '?'}${e && e.state & 2 ? ' упал' : ''}${s.led ? ' тащат' : ''} чужих ${globalThis.qa.foes().filter((f) => f.anim !== 8).length}`; },
      mate: () => { const m = z.game.beings.mate; return m ? { id: m.id, frame: m.e.frame, x: m.e.x, z: m.e.z, wx: m.x, wz: m.z, anim: m.e.anim, down: (m.e.state & 2) !== 0 } : null; },
      train: () => ({ ...s.train, phase: s.world.phase }), link: () => s.link,
      look: (x, y, zz) => { const o = z.game.eyes.pos, p = s.frames[h.frame], dx = x - o.x, dz = zz - o.z; h.yaw = Math.atan2(dx, dz) - (h.frame ? p.yaw : 0); h.pitch = Math.atan2(y - o.y, Math.hypot(dx, dz)); },
      face: (x, zz) => { h.yaw = Math.atan2(x - h.x, zz - h.z); h.pitch = 0; },
      // Точка вагона в мире.
      at: (f, x, y, zz) => { const p = s.frames[f], c = Math.cos(p.yaw), n = Math.sin(p.yaw); return [p.x + x * c + zz * n, p.y + y + zz * Math.sin(p.pitch), p.z - x * n + zz * c]; },
      quests: () => s.quests.filter((q) => !q.done).map((q) => `${q.id}.${q.step} ${q.n}/${q.need}`).join(', '),
      // Ищем со своей стороны поезда: через сцепку к поленнице не ходим.
      tree: (want = 'spruce|pine|birch|tree|snag|deadwood') => { let best = null, far = 1e9; const w = z.world, P = s.frames[2], side = (x, zz) => Math.sign((x - P.x) * Math.cos(P.yaw) - (zz - P.z) * Math.sin(P.yaw)), mine = side(h.at.x, h.at.z); for (let r = 2; r < 70 && !best; r += 2) for (let a = 0; a < 6.28; a += 0.4) { const i = w.nearestObject(h.at.x + Math.sin(a) * r, h.at.z + Math.cos(a) * r, 2); if (i < 0) continue; const q = { x: 0, y: 0, z: 0 }; w.objectPos(i, q); const d = Math.hypot(q.x - h.at.x, q.z - h.at.z), t = w.objectType(i); if (side(q.x, q.z) === mine && new RegExp(want).test(t) && !s.objects.get(i)?.state && d < far) { far = d; best = { i, x: q.x, y: q.y, z: q.z, type: t }; } } return best; },
      object: (i) => s.objects.get(i)?.state ?? 0,
      foes: () => [...s.entities.values()].filter((e) => e.kind === 2 || /passenger|faceless/.test(e.typeName)).map((e) => ({ id: e.id, frame: e.frame, x: e.x, z: e.z, wx: e.wx, wy: e.wy, wz: e.wz, hp: e.hp, anim: e.anim })),
      item: (n) => { const e = [...s.entities.values()].find((q) => q.typeName === n); return e ? { wx: e.wx, wy: e.wy, wz: e.wz } : null; }, boarded: (f, x, z0) => [...s.entities.values()].some((e) => e.typeName === 'window' && e.frame === f && e.x * x > 0 && Math.abs(e.z - z0) < 0.3 && (e.state & 8) !== 0), sawing: () => z.game.reach.hold > 0, aimed: () => (z.game.reach.deed === 'pick' ? z.game.reach.seen?.name ?? '' : ''), held: () => s.items[s.self.held] ?? '', count: (n) => s.self.slots.reduce((k, q) => k + (s.items[q.item] === n ? q.n : 0), 0),
      stats: () => z.engine.stats,
      why: () => { const e = z.game.eyes, v = z.game.beings.list.find((q) => q.name === 'fallen_tree'), m = z.game.beings.mate, f = (n) => +n.toFixed(2); return JSON.stringify({ hop: h.hop, down: h.down, hp: v?.e.hp, d2: v && f(v.d2), eye: [e.pos.x, e.pos.y, e.pos.z].map(f), dir: [e.dir.x, e.dir.y, e.dir.z].map(f), tree: v && [v.x, v.y, v.z].map(f), mate: m && [m.x, m.y, m.z].map(f), foes: z.game.beings.list.filter((q) => q.kind === 2 && q.d2 < 9).length }); },
      fuel: () => ['wood', 'coal'].reduce((n, k) => n + globalThis.qa.count(k), 0) + z.game.beings.list.reduce((n, v) => n + (v.name === 'woodbox' || v.name === 'coalbox' ? v.e.value : 0), 0), // человек топит и из ящика рубки
      trunk: () => { const e = z.game.beings.has('fallen_tree') && z.game.world.point('tree'); return e ? { wx: e.x, wy: z.game.world.height(e.x, e.z) + 0.42, wz: e.z } : null; }, prop: (n) => { const e = [...s.entities.values()].find((q) => q.typeName === n), v = e && z.game.beings.map.get(e.id); return e ? { id: e.id, wx: v?.x ?? e.wx, wy: v?.y ?? e.wy, wz: v?.z ?? e.wz, value: e.value, hp: e.hp, frame: e.frame } : null; }, chapter: () => s.chapter, notes: () => notes,
    };
  });
  await film?.attach(p, hero ? 'b' : 'a', out);
  const q = (f, ...a) => p.evaluate(([n, v]) => globalThis.qa[n](...v), [f, a]);
  if (!touch) return { name, p, q, hit: async () => { await p.mouse.down(); await sleep(60); await p.mouse.up(); }, go: (on) => (on ? p.keyboard.down('KeyW') : p.keyboard.up('KeyW')), use: (on) => (on ? p.keyboard.down('KeyE') : p.keyboard.up('KeyE')) };
  // Пальцы: джойстик слева тянем вверх, умную кнопку жмём там, где её нарисовал интерфейс.
  const cdp = await c.newCDPSession(p), pts = new Map(), send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...pts].map(([id, v]) => ({ id, ...v })) });
  const press = async (id, x, y) => { if (pts.has(id)) return; pts.set(id, { x, y }); await send('touchStart'); }, lift = async (id) => { if (pts.delete(id)) await send('touchEnd'); };
  return { name, p, q,
    go: async (on) => { if (!on) return lift(1); await press(1, 150, height - 110); pts.set(1, { x: 150, y: height - 164 }); await send('touchMove'); },
    hit: async () => { const r = await p.locator('[data-act=attack]').boundingBox(); if (r) { await press(3, r.x + r.width / 2, r.y + r.height / 2); await sleep(60); await lift(3); } },
    use: async (on) => { if (!on) return lift(2); const r = await p.locator('[data-act=use]').boundingBox(); if (r) await press(2, r.x + r.width / 2, r.y + r.height / 2); } };
}
const until = async (f, ms = 8000, step = 60) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(step)) { const v = await f(); if (v) return v; } return null; };
const last = arg('until', ''); let over = false;
async function step(name, f) {
  if (has('late')) for (const u of [a, b]) await u?.p.evaluate((n) => { globalThis.karpatyLate.step = n; }, name).catch(() => {});
  if (over) return;
  const t = Date.now(); let r; try { r = await f(); } catch (e) { r = [false, String(e.message ?? e).split('\n')[0]]; }
  if (!(await look(name)).every((q) => q !== false)) r = [false, `${r[1]} | НЕТ КАРТИНКИ`];
  let [ok, text] = r; if (ok === false) failed++; if (a && b) { const f = [await a.q('fails').catch(() => ''), await b.q('fails').catch(() => '')]; if (f[0] || f[1]) text += ` | отказы: ${f[0] || '—'} / ${f[1] || '—'}`; } rows.push([ok === null ? '—' : ok ? 'да' : 'НЕТ', name, text]); console.log(`${rows.at(-1)[0].padEnd(4)}${name}: ${text} (${((Date.now() - t) / 1000).toFixed(1)} с)`); if (last && name.includes(last)) over = true; // --until топор: дальше этого шага не идём
}
/** Идёт к точке своей системы отсчёта, пока не дойдёт или не сменит систему. */
async function walk(u, x, z, near = 0.35, ms = 9000) {
  const from = await u.q('me'); await u.q('face', x, z); await u.go(true);
  const r = await until(async () => { const m = await u.q('me'); if (m.frame !== from.frame) return m; if (Math.hypot(m.x - x, m.z - z) < near) return m; await u.q('face', x, z); return null; }, ms, 30);
  await u.go(false); return r;
}
const shots = async (tag) => { await Promise.all([a, b].map((u) => u.p.screenshot({ path: `${out}/${tag}-${u === a ? 'a' : 'b'}.png`, timeout: 60000 }))); await look(tag); };

let a, b;
try {
  await ours(srv, port);
  [a, b] = await Promise.all([open('Перший', 0, 1194, 834, false), open('Друга', 1, 912, 420, true)]);

  const press = async (u, f, at, want, ms = 200) => { await u.q('look', ...(await u.q('at', f, ...at))); await sleep(300); const d = (await u.q('me')).deed; await u.use(true); await sleep(ms); await u.use(false); return [d === want, `кнопка «${d}»`]; };
  // Сходят с поезда только кнопкой: дошли до ступеней, увидели «Зійти», нажали.
  const off = async (u, side, z) => { const seen = []; await walk(u, side * 0.8, z, 0.12, 1500); return until(async () => { const m = await u.q('me'); if (!m.frame) return true; if (m.deed === 'alight') { await u.use(true); await sleep(90); await u.use(false); await sleep(500); } else if (seen.at(-1) !== `${m.deed} ${m.leap} ${m.x.toFixed(1)},${m.z.toFixed(1)} yaw ${m.yaw}`) seen.push(`${m.deed} ${m.leap} ${m.x.toFixed(1)},${m.z.toFixed(1)} yaw ${m.yaw}`); return null; }, 5000, 100) || (console.log(`${u.name} не сошёл: ${seen.slice(0, 12).join(' | ')}`), null); };
  const land = (u) => until(async () => (await u.q('me')).hop < 0, 2500), both = (f) => Promise.all([f(a), f(b)]);
  const quest = (next, ms = 6000) => until(async () => (await a.q('quests')).includes(next), ms);
  const toCab = async (u, x = 0, z = -2) => { const m = await u.q('me'); if (m.frame === 2) { await walk(u, 0, 5.4, 0.2, 12000); await land(u); } return walk(u, x, z, 0.25, 5000); };
  // На занятой карте место замечают поздно, и герой проскакивает рубку в открытый проём: возвращаем той же дорогой.
  const inCab = async (u) => { for (let i = 0; i < 3 && !(await u.q('me')).frame; i++) { await land(u); const m = await u.q('me'), [[x, , z], [x2, , z2]] = await Promise.all([u.q('at', 1, 2, 0, -2), u.q('at', 1, -2, 0, -2)]), near = Math.hypot(m.x - x, m.z - z) < Math.hypot(m.x - x2, m.z - z2), [cx, , cz] = await u.q('at', 1, 0, 0, -2); await walk(u, near ? x : x2, near ? z : z2, 0.3, 6000); await walk(u, cx, cz, 0.3, 4000); await land(u); } };
  const toShop = async (u) => { if ((await u.q('me')).frame === 1) { await walk(u, 0, -2, 0.4, 4000); await inCab(u); await walk(u, 0, -3.6, 0.2, 4000); await land(u); } if ((await u.q('me')).frame === 2) { await walk(u, 0, -5.4, 0.2, 14000); await land(u); } return (await u.q('me')).frame === 3; };
  let hitShot = false; // один снимок: чужой перед глазами, на главной кнопке «Удар»
  const guard = async (u) => { const m = await u.q('me'), f = (await u.q('foes')).filter((q) => q.anim !== 8 && Math.hypot(q.wx - m.wx, q.wz - m.wz) < 2.4).sort((p, q) => Math.hypot(p.wx - m.wx, p.wz - m.wz) - Math.hypot(q.wx - m.wx, q.wz - m.wz))[0]; if (!f) return 0; await u.q('look', f.wx, f.wy + 1.2, f.wz); if (!hitShot) { await sleep(60); if ((await u.q('me')).deed === 'attack') { hitShot = true; await shots('5-hit'); } } await u.hit(); return 1; };
  /** Снимок на занятой карте длится до восьми секунд, и чужой за это время валит того, кто просто стоит: пока снимаем, отбиваемся. */
  const snap = async (tag) => { let done = false; const shot = shots(tag).finally(() => { done = true; }); while (!done) { await guard(a); await guard(b); await sleep(120); } await shot; };
  const fuel = () => a.q('count', 'wood');
  if (!from) {
  await step('оба вошли и видят друг друга', async () => {
    const ok = await until(async () => (await a.q('mate')) && (await b.q('mate'))); if (!ok) return [false, 'напарника нет'];
    await sleep(500); const [m, seen] = [await a.q('me'), await b.q('mate')], d = Math.hypot(m.x - seen.x, m.z - seen.z); return [m.frame === seen.frame && d < 0.3, `вагон ${m.frame}, расхождение ${d.toFixed(2)} м`];
  });
  await sleep(2500); await shots('0-wake'); await shots('1-together');
  await step('первый идёт по вагону, второй это видит', async () => {
    const m = await a.q('me'), was = await b.q('mate'), z = m.z > 0 ? m.z - 2 : m.z + 2, end = await walk(a, 0, z); await sleep(400);
    const seen = await b.q('mate'); return [!!end && Math.hypot(seen.x - was.x, seen.z - was.z) > 1, `прошёл ${Math.hypot(end?.x - m.x, end?.z - m.z).toFixed(1)} м, у второго ${Math.hypot(seen.x - was.x, seen.z - was.z).toFixed(1)} м`];
  });
  // Дальше по главе: появился следующий квест.
  // Из жилого вагона в рубку и обратно: дверь в торце, перешагивает сам.
  // В мастерскую из любого вагона.
  // Пока ждём, не стоим столбом: кто подошёл на удар, того бьём. Возвращает, сколько раз ударили.
  if (full) {
    await step('каждый взял свою половину билета и показал другому', async () => {
      await walk(a, -0.15, 0.8, 0.2); await walk(b, 0.15, 2.0, 0.2); const [[x, kx], [y, ky]] = await Promise.all([press(a, 2, lies('ticket_left'), 'pick'), press(b, 2, lies('ticket_right'), 'pick')]); await sleep(500);
      const h = [await a.q('held'), await b.q('held')]; await both(async (u) => { const m = await u.q('mate'); await u.q('look', m.wx, (await u.q('me')).wy + 1.5, m.wz); }); await shots('1a-tickets');
      const ok = await quest('radio', 8000); return [x && y && !!ok, `${kx} и ${ky}, в руках «${h.join('» и «')}», дальше: ${await a.q('quests')}`];
    });
    await step('оба ответили Вире по рации', async () => {
      const [ka] = [await toCab(a, -0.3, -2)]; const p = await press(a, 1, spot('radio'), 'radio'); await walk(a, 0.5, -2.6, 0.25, 3000); await toCab(b, -0.3, -2); const r = await press(b, 1, spot('radio'), 'radio'); await shots('1b-radio');
      const ok = await quest('axe', 12000); return [!!ka && !!ok, `${p[1]} и ${r[1]}, дальше: ${await a.q('quests')}`];
    });
  }
  // Настоящие правила: топор лежит в рубке. Без правил он уже в сумке.
  if (!demo) await step('взял топор в рубке', async () => {
    await toCab(a, 0.2, -2.2);
    const it = await a.q('item', 'axe'); if (!it) return [false, 'топора нет']; await a.q('look', it.wx, it.wy + 0.12, it.wz); await sleep(300); const d = (await a.q('me')).deed; await a.use(true); await sleep(200); await a.use(false);
    const ok = await until(async () => (await a.q('held')) === 'axe', 3000); return [!!ok, `кнопка «${d}», в руке «${await a.q('held')}»${ok ? '' : ` ${JSON.stringify([await a.q('me'), it])}`}`];
  });
  await step('сошёл с поезда', async () => {
    const m = await a.q('me'); if (m.frame > 1) { await walk(a, 0, 4.75, 0.25); await off(a, 1, 4.75); } else await off(a, 1, -2);
    const r = await until(async () => { const q = await a.q('me'); return q.frame === 0 && q.hop < 0 ? q : null; }, 3000); await a.go(false); return [!!r, r ? 'стоит на земле' : `остался: ${JSON.stringify(await a.q('me'))}`];
  });
  const chop = async (want) => {
    if ((await a.q('me')).frame) { await walk(a, 0, -2, 0.25, 3000); await off(a, 1, -2); await land(a); }
    const tree = await a.q('tree', ...(want ? [want] : [])), up = want ? 0.3 : 1.2; if (!tree) return null; await walk(a, tree.x, tree.z, 1.2, 12000); await a.q('look', tree.x, tree.y + up, tree.z); await sleep(200); tree.deed = (await a.q('me')).deed; await a.use(true);
    tree.ok = !!(await until(async () => { await a.q('look', tree.x, tree.y + up, tree.z); return (await a.q('object', tree.i)) && (await b.q('object', tree.i)); }, 14000)); return tree;
  };
  await step('рубит ель, у обоих она исчезла', async () => {
    const t = await chop(); if (t?.ok) await shots('2-chop'); await a.use(false); return t ? [t.ok, `№${t.i} ${t.type}, кнопка «${t.deed}», состояние ${await a.q('object', t.i)} и ${await b.q('object', t.i)}`] : [false, 'рядом нет деревьев'];
  });
  if (full) await step('натаскал дров: 24', async () => {
    const t0 = Date.now(), log = []; let n = 0;
    // Не дольше полутора минут: дальше разбираемся по строкам.
    while (Date.now() - t0 < 90000 && !/windows/.test(await a.q('quests'))) {
      const t1 = Date.now(), was = await fuel(), near = (await a.q('tree', 'logpile')) ? 'logpile' : undefined, t = await chop(near); await a.use(false); if (t?.ok) n++; await sleep(150);
      const m = await a.q('me'); log.push(`${t ? `${t.type}№${t.i} «${t.deed}»${t.ok ? '' : ' НЕ ДАЛОСЬ'} до него ${Math.hypot(t.x - m.x, t.z - m.z).toFixed(1)} м` : 'пусто вокруг'} +${(await fuel()) - was} ${((Date.now() - t1) / 1000).toFixed(1)} с`); if (!t) break;
    }
    return [/windows/.test(await a.q('quests')), `подходов ${n}, в сумке ${await fuel()}, дальше: ${await a.q('quests')} | ${log.join('; ')}`];
  });
  else if (!demo) await step('дров хватает на растопку', async () => { for (let i = 0; i < 6 && (await fuel()) < 5; i++) { const t = await chop(); await a.use(false); if (!t?.ok) break; } const n = await fuel(); return [n >= 4, `в сумке ${n}`]; });
  if (demo) await step('пассажир получает удар и умирает', async () => {
    const foe = await until(async () => { const m = await a.q('me'), l = (await a.q('foes')).filter((f) => f.anim !== 8).sort((p, q) => Math.hypot(p.wx - m.wx, p.wz - m.wz) - Math.hypot(q.wx - m.wx, q.wz - m.wz)); return l[0] && Math.hypot(l[0].wx - m.wx, l[0].wz - m.wz) < 2.4 ? l[0] : null; }, 15000);
    if (!foe) return [false, 'никто не подошёл'];
    const gone = await until(async () => { const f = (await a.q('foes')).find((q) => q.id === foe.id); if (!f) return true; await a.q('look', f.wx, f.wy + 1.2, f.wz); await a.p.mouse.down(); await sleep(60); await a.p.mouse.up(); await sleep(120); return false; }, 12000);
    await shots('3-fight'); const left = await until(async () => !(await b.q('foes')).some((q) => q.id === foe.id), 4000); return [!!gone && !!left, gone ? 'нет у обоих' : 'жив'];
  });
  await step('вернулся в рубку', async () => {
    const [x, , z] = await a.q('at', 1, 2.0, 0, -2), [x2, , z2] = await a.q('at', 1, 0, 0, -2); await walk(a, x, z, 0.3, 25000); await walk(a, x2, z2, 0.3, 4000);
    const r = await until(async () => { const m = await a.q('me'); return m.frame === 1 && m.hop < 0 ? m : null; }, 3000); return [!!r, r ? 'в рубке' : JSON.stringify(await a.q('me'))];
  });
  if (full) await step('гвозди, доски и щит на окно', async () => {
    // Из рубки через жилой вагон в мастерскую и назад.
    await toShop(a); await walk(a, 0, 2.3, 0.25, 6000);
// Пила лежит вплотную к гвоздям и перехватывает прицел: сперва она, потом гвозди. Жмём, только когда на кнопке нужная вещь.
    const grab = async (what) => { let seen = ''; for (const z of [2.3, 1.6, 0.8]) { if (await a.q('count', what)) break; await walk(a, 0, z, 0.2, 3000); for (let k = 0; k < 3 && !(await a.q('count', what)); k++) { const v = await a.q('item', what); if (!v) return 'не лежит'; for (let j = 0; j < 4; j++) { await a.q('look', v.wx, v.wy + 0.12, v.wz); await sleep(80); } seen = await a.q('aimed'); if (seen !== what) continue; await a.use(true); await sleep(200); await a.use(false); await sleep(500); } } return (await a.q('count', what)) ? 'есть' : `нет, под прицелом «${seen}»`; };
    const saw = await grab('saw'), nails = await grab('nails'), got = await a.q('count', 'nails');
    await walk(a, 0, 1.6, 0.2, 3000); const p = []; p.push((await press(a, 3, [0.75, 1.45, 1.6], 'plank'))[1]); await sleep(1100); // досок в руки дают на один щит
    const have = `пила ${saw}, гвозди ${nails}: ${got} из 8, досок ${await a.q('count', 'plank')}`; await walk(a, 0, 5.4, 0.2, 9000); await land(a); await walk(a, 0, -3.375, 0.2, 6000);
    for (const x of [-1.2]) { p.push((await press(a, 2, [x, 2.3, -3.375], 'build'))[1]); await sleep(1900); } await shots('3a-shutter');
    const ok = await quest('steam', 4000), shut = await until(() => a.q('boarded', 2, -1.2, -3.5), 3000); await toCab(a, 0, -1.9); return [!!ok && got >= 8 && !!shut, `${have}, ${p.join(' ')}, щит ${shut ? 'стоит' : 'НЕ СТОИТ'}, дальше: ${await a.q('quests')}`];
  });
  await step('топит', async () => {
    const was = (await a.q('train')).fire; await walk(a, 0, -1.9, 0.2, 3000); let [ok, text] = await press(a, 1, spot('firebox'), 'stoke'); if (demo) return [ok ? null : false, `${text}; без правил огонь не меняется`];
    for (let i = 0; i < 4; i++) { await sleep(900); await press(a, 1, spot('firebox'), 'stoke'); }
    const now = await until(async () => { const f = (await b.q('train')).fire; return f > was ? f : null; }, 4000); return [ok && !!now, `${text}, огонь ${was} → ${now ?? was}`];
  });
  await shots('4-cab');
  if (!demo) {
    await step('вторая пальцами снимает ручной тормоз', async () => {
      await toShop(b); await walk(b, 0, 0, 0.3, 6000); await walk(b, 0.1, -4.75, 0.25, 6000);
      const [ok, text] = await press(b, 3, [0.8, 1.95, -4.9], 'brake'); return [ok, `${text}, вагон ${(await b.q('me')).frame}`];
    });
    await step('давление поднялось, от чужих отбились', async () => {
      let hits = 0; const log = [], t0 = Date.now(); let n = 0;
      const p = await until(async () => { hits += (await guard(a)) + (await guard(b)); const s1 = Math.floor((Date.now() - t0) / 5000); if (s1 >= n) { n = s1 + 1; log.push(`${s1 * 5} с: ${await a.q('trace')} / ${await b.q('trace')}`); } const t = await b.q('train'); return t.flags & 16 ? t.pressure : null; }, 75000, 200);
      return [!!p && (await a.q('me')).frame === 1, `${(await b.q('train')).pressure} из 45, ударов ${hits} | ${log.join('; ')}`];
    });
  }
  await step('поезд тронулся у обоих', async () => {
    const was = await b.q('train'), [, text] = await press(a, 1, spot('throttle'), 'throttle'); let top = 0; const ok = await until(async () => { const v = Math.min((await a.q('train')).v, (await b.q('train')).v); top = Math.max(top, v); return v > 3; }, 15000), t = await b.q('train');
    const [m, seen] = [await a.q('me'), await b.q('mate')]; return [!!ok, `${text}, ${top.toFixed(1)} м/с, проехал ${(t.s - was.s).toFixed(0)} м${ok ? `, напарник в вагоне ${seen.frame}, расхождение ${Math.hypot(m.x - seen.x, m.z - seen.z).toFixed(2)} м` : ''}`];
  });
  await snap('5-ride');
  if (full) await step('чужие на ходу: первый отбивается', async () => {
    // Ждём, кто полезет, и бьём ближнего, пока не исчезнет у обоих. Поезд едет сам.
    const met = await until(async () => { const l = (await a.q('foes')).filter((f) => f.frame && f.anim !== 8); return l.length ? l : null; }, 100000, 250); // отставшие у места отхода не в счёт, ждём тех, кто залез if (!met) return [false, `за 100 с никто не пришёл, s=${(await a.q('train')).s.toFixed(0)}`];
    const photo = has('meek') ? null : shots('6-foes'); let hits = 0, fell = 0, gone = null, told = -9, t0 = Date.now(); const trail = []; // снимаем на ходу: пока снимок ждали, первого успевали сбить
    if (has('meek')) { await until(async () => (await a.q('me')).down, 120000, 200); t0 = Date.now(); } // минута на бой и подъём считается с падения
    while (Date.now() - t0 < 60000 && !gone) {
      const lie = await a.q('me'); if (lie.down) { // лёжа не бьют: вторая бросает своё, подходит и держит «Підняти»
        const at = ((Date.now() - t0) / 1000).toFixed(0), n = trail.push(`первого сбили на ${at} с`); fell++;
        const since = Date.now(); while (Date.now() - since < 75000 && (await a.q('me')).down) { const v = await b.q('me'), w = await b.q('mate'); if (v.down) { trail[n - 1] = `на ${at} с лежат оба`; await sleep(500); continue; }
          if (await guard(b)) { hits++; await sleep(140); continue; } // сперва отбиться: со спины добьют и того, кто поднимает
          if (w && v.frame !== w.frame) { if (v.frame === 1) await walk(b, 0, -4.3, 0.2, 500); else if (v.frame === 2) await walk(b, 0, w.frame === 1 ? 5.4 : -5.6, 0.2, 500); else if (v.frame === 3) await walk(b, 0, 5.4, 0.2, 500); else await sleep(300); await land(b); continue; }
          if (w && Math.hypot(w.x - v.x, w.z - v.z) > 1.2) { await walk(b, w.x, w.z, 1.1, 500); continue; } if (w) await b.q('look', w.wx, v.wy + 0.3, w.wz); await sleep(200); if ((await b.q('me')).deed !== 'revive') continue; await b.use(true); await until(async () => !(await a.q('me')).down || (await b.q('me')).down, 6000, 100); await b.use(false); }
        trail[n - 1] += (await a.q('me')).down ? `, так и не подняли: ${await a.q('trace')} / ${await b.q('trace')}, кнопка «${(await b.q('me')).deed}»` : `, встал через ${((Date.now() - since) / 1000).toFixed(0)} с в вагоне ${(await a.q('me')).frame}`; t0 += Date.now() - since; continue; } // лежал — время боя не идёт
      const m = await a.q('me'), l = (await a.q('foes')).filter((f) => f.anim !== 8).map((f) => ({ ...f, d: Math.hypot(f.wx - m.wx, f.wz - m.wz) })).sort((p, q) => p.d - q.d), f = l[0]; if (!f) { await sleep(200); continue; }
      if (Date.now() - t0 - told > 5000) { told = Date.now() - t0; trail.push(`${(told / 1000).toFixed(0)} с: ${l.slice(0, 3).map((q) => `${q.frame}:${q.x.toFixed(0)},${q.z.toFixed(0)} до ${q.d.toFixed(0)}`).join(' / ')}`); }
      if (f.d > 2.2) { if (f.frame === m.frame && f.frame) await walk(a, f.x, f.z, 1.6, 1500); else if (m.frame === 1 && f.frame > 1 && Date.now() - t0 > 6000) { await walk(a, 0, -2.6, 0.25, 2500); await walk(a, 0, -4.3, 0.2, 1500); } else if (m.frame === 2 && f.frame === 3) await walk(a, 0, -5.6, 0.2, 2500); else await sleep(150); continue; } // чужой стоит в хвосте и ждёт: идём к нему сами
      await a.q('look', f.wx, f.wy + 1.2, f.wz); await a.hit(); hits++; await sleep(140); if (hits === 3) await shots('7-fight');
      if (!(await a.q('foes')).some((q) => q.id === f.id && q.anim !== 8)) gone = f.id;
    }
    await photo; const both = gone && await until(async () => !(await b.q('foes')).some((q) => q.id === gone && q.anim !== 8), 4000); return [has('meek') ? fell > 0 && !(await a.q('me')).down : !!both, `пришло ${met.length}, ударов ${hits}, ${gone ? 'один исчез у обоих' : 'никого не достал'}${fell ? `, первый падал ${fell}` : ''}, s=${(await a.q('train')).s.toFixed(0)} м, задание ${await a.q('quests')}${gone && !fell ? '' : ' | ' + trail.join('; ')}`];
  });
  await step('связь оборвалась и вернулась', async () => {
    await b.p.evaluate(() => globalThis.karpaty.net.ws.close()); const lost = await until(async () => (await b.q('link')) !== 'open', 2000, 10), t = Date.now(), ok = await until(async () => (await b.q('link')) === 'open' && (await b.q('mate')), 8000); await sleep(500);
    return [!!lost && !!ok, `вернулась через ${Date.now() - t} мс, напарник на месте`];
  });
  }
  if (tail) {
    if (!from && existsSync(saved)) copyFileSync(saved, join(out, 'save-ride.json')); // отсюда можно начать снова: --from
    // Едем до ели: первый держит огонь, вторая берёт пилу и караулит.
    await step('доехали до упавшей ели', async () => {
      const t0 = await a.q('train'); if ((await a.q('me')).frame !== 1) await toCab(a, 0, -1.9); else await walk(a, 0, -1.9, 0.2, 3000);
      const took = []; let busy = true; const watch = (async () => { while (busy) { await guard(a); await sleep(150); } })(); if (!(await b.q('count', 'saw')) && !(await a.q('count', 'saw'))) { await toShop(b); await walk(b, 0, 0.6, 0.2, 9000); const it = await b.q('item', 'saw'); for (let k = 0; it && k < 6 && !(await b.q('count', 'saw')); k++) { await guard(b); await walk(b, 0, 0.6, 0.2, 3000); for (let j = 0; j < 4; j++) { const v = await b.q('item', 'saw'); if (v) await b.q('look', v.wx, v.wy + 0.12, v.wz); await sleep(80); } took.push((await b.q('me')).deed); await b.use(true); await sleep(200); await b.use(false); await sleep(700); } }
      busy = false; await watch;
      const saw = (await b.q('count', 'saw')) + (await a.q('count', 'saw')); let stoked = 0, hits = 0; const log = []; let n = 0; const t1 = Date.now();
      const ok = await until(async () => {
        hits += (await guard(a)) + (await guard(b)); const t = await a.q('train'), sec = Math.floor((Date.now() - t1) / 15000); if (sec >= n) { n = sec + 1; log.push(`${sec * 15} с: s=${t.s.toFixed(0)} v=${t.v.toFixed(1)} огонь ${t.fire} пар ${t.pressure}, ${await a.q('trace')} / ${await b.q('trace')}`); }
        if (Math.abs(t.v) < 0.1 && t.s > 1490) return true; const m = await a.q('me'); if (m.down) return null; if (m.frame !== 1) { await toCab(a, 0, -1.9); return null; }
        if (t.fire < 45 && (await a.q('fuel')) > 0) { if (Math.hypot((await a.q('me')).x, (await a.q('me')).z + 1.9) > 0.5) await walk(a, 0, -1.9, 0.25, 2500); await press(a, 1, spot('firebox'), 'stoke'); stoked++; await sleep(700); }
        else if (t.throttle === 0 && t.s < 1480 && t.flags & 16) await press(a, 1, spot('throttle'), 'throttle');
        return null; }, 210000, 200);
      await shots('8-fallen'); const t = await a.q('train'); return [!!ok && saw > 0, `s ${t0.s.toFixed(0)} → ${t.s.toFixed(0)}, пила ${saw} (${took.join(', ')}), подброшено ${stoked}, ударов ${hits}, задание ${await a.q('quests')} | ${log.join('; ')}`];
    });
    await step('распилили ель вдвоём', async () => {
      const go = async (u, side) => { const m = await u.q('me'); if (m.frame === 3) { await walk(u, 0, 4.75, 0.25, 9000); await off(u, side, 4.75); } else if (m.frame === 2) { await walk(u, 0, 4.75, 0.25, 9000); await off(u, side, 4.75); } else if (m.frame === 1) { await walk(u, 0, -2, 0.25, 3000); await off(u, side, -2); } await land(u); const e = await u.q('me'); return e.frame === 0 || `нет: ${JSON.stringify(e)}`; };
      const down = [await go(a, 1), await go(b, 1)], tree = await a.q('trunk'); if (!tree) return [false, 'ели нет'];
      const near = async (u, dx) => { const m = await u.q('me'), k = 0.9; return walk(u, tree.wx + dx, tree.wz - k, 0.35, 20000); }; await both(async (u) => { const m = await u.q('me'), d = Math.hypot(m.wx - tree.wx, m.wz - tree.wz) || 1; await walk(u, tree.wx + (m.wx - tree.wx) / d * 5, tree.wz + (m.wz - tree.wz) / d * 5, 0.6, 15000); await u.q('look', tree.wx, tree.wy, tree.wz); }); await sleep(300); await shots('8a-tree');
      // Дотягивается ли рука: подходим к стволу со стороны поезда в трёх местах, спрашиваем кнопку и расстояние, которое считает сервер.
      const sides = []; for (const dx of [-1.3, 0, 1.3]) { await guard(a); await walk(a, tree.wx + dx, tree.wz - 1, 0.3, 6000); await a.q('look', tree.wx + dx * 0.4, tree.wy, tree.wz); await sleep(250); const m = await a.q('me'); sides.push(`${m.deed} ${Math.hypot(m.wx - tree.wx, m.wz - tree.wz).toFixed(1)} м${m.deed === 'saw' ? '' : ' ' + await a.q('why')}`); }
      // Пилят как люди, каждый сам: заметил чужого не сразу, иногда мажет, иногда бросает пилу, поднимает напарника. --pair <задержка, с>,<доля промахов>,<раз в сколько секунд роняет пилу>.
      const [lag, miss, drop] = arg('pair', '0.6,0.2,0').split(',').map(Number), n = { hits: 0, missed: 0, dropped: 0, tries: 0, falls: 0, raised: 0, most: 0 }, line = [], t0 = Date.now(), gone = Date.now() + 240000; let done = false, best = 0, lost = 0;
      const brain = async (u, dx) => {
        let was = false, let0 = Date.now(), hold = false;
        while (!done && Date.now() < gone) {
          const m = await u.q('me'), v = await u.q('prop', 'fallen_tree'); if (!v || v.hp <= 0) { done = true; break; }
          if (v.value < best) lost = Math.max(lost, best - v.value); best = Math.max(best, v.value);
          if (m.down !== was) { was = m.down; if (was) { n.falls++; hold = false; } line.push(`${((Date.now() - t0) / 1000).toFixed(0)} с ${u.name} ${was ? 'упал' : 'встал'}, распил ${v.value} %`); }
          if (m.down) { await sleep(300); continue; }
          if (m.frame) { await out(u, dx < 0 ? 1 : -1); continue; } // оба упали, проснулись в вагоне: идём обратно
          const l = (await u.q('foes')).filter((q) => q.anim !== 8).map((q) => ({ ...q, d: Math.hypot(q.wx - m.wx, q.wz - m.wz) })).sort((p, q) => p.d - q.d); n.most = Math.max(n.most, l.filter((q) => q.d < 12).length);
          if (l[0]?.d < 2.3) { await sleep(lag * 1000); const f = (await u.q('foes')).find((q) => q.id === l[0].id); if (!f) continue; const bad = Math.random() < miss; if (bad) n.missed++; else n.hits++; await u.q('look', f.wx + (bad ? 2.5 : 0), f.wy + 1.2, f.wz + (bad ? 2.5 : 0)); await u.hit(); hold = false; await sleep(420); continue; }
          const w = await u.q('mate'); if (w?.down && w.frame === 0) { if (Math.hypot(w.wx - m.wx, w.wz - m.wz) > 1.2) { await walk(u, w.wx, w.wz, 1.1, 2500); continue; } await u.q('look', w.wx, m.wy + 0.3, w.wz); await sleep(200); if (!(await u.q('sawing'))) { n.raised++; await u.use(true); await sleep(90); await u.use(false); } await sleep(300); continue; }
          if (Math.hypot(m.wx - tree.wx - dx, m.wz - tree.wz + 0.95) > 0.7) { await walk(u, tree.wx + dx, tree.wz - 0.95, 0.4, 3000); continue; }
          if (await u.q('sawing')) { if (!hold) { hold = true; let0 = Date.now(); } if (drop && Date.now() - let0 > drop * 1000) { n.dropped++; hold = false; await u.go(true); await sleep(600); await u.go(false); await sleep(1500); } else await sleep(200); if (v.value > 40 && v.value < 60) await shots('9-saw'); continue; }
          await u.q('look', v.wx, v.wy, v.wz); await sleep(150); if ((await u.q('me')).deed === 'saw') { n.tries++; await u.use(true); await sleep(90); await u.use(false); await sleep(200); }
        }
      };
      const out = async (u, side) => { await go(u, side); };
      await Promise.all([brain(a, -0.45), brain(b, 0.5)]); const sec = (Date.now() - t0) / 1000;
      return [done, `${sec.toFixed(0)} с, распил ${done ? 100 : best} %, откатывался на ${lost} %, падений ${n.falls}, подъёмов ${n.raised}, ударов ${n.hits}, мимо ${n.missed}, бросали пилу ${n.dropped}, брались ${n.tries}, рядом до ${n.most} чужих; рука у ствола: ${sides.join(', ')}; сошли ${down.join(' и ')}, задание ${await a.q('quests')}${line.length ? ' | ' + line.join('; ') : ''}`];
    });
    await step('вернулись и поехали дальше', async () => {
      // Садятся как люди: отбился, поднял друга, не попал в ступени — подошёл ещё раз. Где застрял, пишем.
      const stuck = [], back = async (u, f, z) => {
        for (let k = 0; k < 6; k++) {
          const v = u === a ? b : a; await until(async () => !(await u.q('me')).down, 70000, 300); while (await guard(u)) await sleep(450);
          const w = await u.q('mate'); if (w?.down && w.frame === 0) { await walk(u, w.wx, w.wz, 1.0, 8000); await u.q('look', w.wx, (await u.q('me')).wy + 0.3, w.wz); await sleep(200); await u.use(true); await sleep(90); await u.use(false); await until(async () => !(await v.q('me')).down || (await u.q('me')).down || !(await u.q('sawing')), 9000, 200); }
          const m0 = await u.q('me'); if (m0.frame) return m0.frame; if (m0.down) continue;
          const [x, , w0] = await u.q('at', f, 2.0, 0, z), [x2, , w2] = await u.q('at', f, 0, 0, z), near = await walk(u, x, w0, 0.35, 12000); await walk(u, x2, w2, 0.3, 3000); await land(u); const m = await u.q('me'); if (m.frame) return m.frame;
          stuck.push(`${u.name} ${near ? 'у ступеней' : 'не дошёл'} ${m.wx.toFixed(1)},${m.wz.toFixed(1)} до ступеней ${Math.hypot(m.wx - x, m.wz - w0).toFixed(1)} м, кнопка ${m.deed}${m.down ? ', лежит' : ''}, чужих ${(await u.q('foes')).filter((q) => q.anim !== 8 && Math.hypot(q.wx - m.wx, q.wz - m.wz) < 4).length}`);
        }
        return 0;
      };
      const f = await both((u) => back(u, u === a ? 1 : 2, u === a ? -2 : 4.75)); await walk(a, 0, -1.9, 0.25, 3000); let n = 0;
      const ok = await until(async () => { await guard(a); await guard(b); const t = await a.q('train'); if (t.v > 3) return true; if (t.fire < 45 && (await a.q('fuel')) > 0) { await press(a, 1, spot('firebox'), 'stoke'); await sleep(700); } else if (t.throttle === 0 && t.flags & 16) { n++; await press(a, 1, spot('throttle'), 'throttle'); await sleep(500); } return null; }, 150000, 200), t = await a.q('train');
      return [!!ok, `вагоны ${f.join(' и ')}, регулятор ${n} раз, v ${t.v.toFixed(1)}, пар ${t.pressure}, огонь ${t.fire}, задание ${await a.q('quests')}${stuck.length ? ' | мимо ступеней: ' + stuck.join('; ') : ''}`];
    });
    await step('доехали до станции, глава кончилась', async () => {
      const log = []; let n = 0; const t1 = Date.now();
      const ok = await until(async () => { await guard(a); await guard(b); const t = await a.q('train'), sec = Math.floor((Date.now() - t1) / 15000); if (sec >= n) { n = sec + 1; log.push(`${sec * 15} с: s=${t.s.toFixed(0)} v=${t.v.toFixed(1)} огонь ${t.fire} пар ${t.pressure}, ${await a.q('trace')} / ${await b.q('trace')}`); }
        if ((await a.q('chapter')) === 2 || (await a.q('notes')).some((q) => q[0] === 'chapter_end')) return true;
        if (t.fire < 45 && (await a.q('fuel')) > 0) { if (Math.hypot((await a.q('me')).x, (await a.q('me')).z + 1.9) > 0.5) await walk(a, 0, -1.9, 0.25, 2500); await press(a, 1, spot('firebox'), 'stoke'); await sleep(700); } else if (t.throttle === 0 && t.flags & 16 && t.v < 1 && t.s < 2850) await press(a, 1, spot('throttle'), 'throttle'); return null; }, 210000, 200);
      await shots('10-end'); await sleep(4000); await shots('11-next'); return [!!ok, `глава ${await a.q('chapter')} и ${await b.q('chapter')}, письма ${JSON.stringify(await a.q('notes')).slice(0, 260)}, s=${(await a.q('train')).s.toFixed(0)} | ${log.join('; ')}`];
    });
  }
  await step('кадр', async () => { const [x, y] = [await a.q('stats'), await b.q('stats')]; return [null, `${JSON.stringify(x)} | ${JSON.stringify(y)}`]; });
} catch (e) { failed++; console.error(String(e)); } finally {
  if (has('ear')) for (const u of [a, b]) if (u) { const q = await heard(u.p).catch((e) => { blank.push(`${u.name}: звук не посчитан: ${e}`); return null; }); if (q) { const deaf = []; tellEar(u.name, q, deaf); for (const t of deaf) { console.log(`   ! ${t}`); bad.push(t); } } }
  if (has('late')) { const all = {}; for (const u of [a, b]) if (u) { const r = await late(u.p).catch(() => null); if (r) tell(u.name, (all[u.name] = r)); } writeFileSync(join(out, 'late.json'), JSON.stringify(all, null, 1)); }
  await film?.finish(browser); await browser.close(); srv.kill('SIGTERM'); await new Promise((r) => { srv.once('exit', r); setTimeout(r, 4000); }); if (existsSync(saved)) copyFileSync(saved, join(out, 'save.json')); }
for (const e of new Set(bad)) console.error('консоль:', e);
if (absent.size) console.log(`моделей ещё нет, стоят болванки (${absent.size}): ${[...absent].sort().join(' ')}`);
console.log(`${rows.filter((r) => r[0] === 'да').length} из ${rows.length} прошло, не прошло ${failed}, ошибок консоли ${new Set(bad).size}`);
console.log(eye.told()); for (const e of blank) console.error('нет картинки:', e); if (a && b && !eye.seen()) { console.error('мир не смотрели ни разу'); process.exit(1); }
process.exit(failed || bad.length || blank.length ? 1 : 0);
