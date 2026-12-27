// Рубеж M1: двое на настоящем хосте. Две страницы Chromium, у первой клавиши (1194×834), у второй пальцы (912×420).
//   node tools/qa/m1.mjs --server <программа karpaty> [--demo N] [--out out/m1] [--port 7790] [--gpu]
// Каждый шаг печатает числа. Код 1, если хоть один не прошёл или страница ругнулась в консоль.
// Взгляд скрипт ставит сам, а идёт, рубит, топит и бьёт настоящими нажатиями.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, has = (n) => process.argv.includes(`--${n}`);
const out = arg('out', 'out/m1'), port = arg('port', '7790'), demo = arg('demo', '');
mkdirSync(out, { recursive: true });
const srv = spawn(arg('server', './karpaty'), ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', join(mkdtempSync(join(tmpdir(), 'karpaty-')), 'save.json'), '-new', '-quiet', ...(demo ? ['-demo', demo] : [])], { stdio: ['ignore', 'inherit', 'inherit'] });
srv.on('error', (e) => { console.error('хост не запустился:', e.message); process.exit(1); });
const { chromium } = await import('playwright').catch(() => import('playwright-core'));
const browser = await chromium.launch(has('gpu') ? { channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] } : { channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] });
const bad = [], rows = []; let failed = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function open(name, hero, width, height, touch) {
  const c = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch }), p = await c.newPage();
  p.on('console', (m) => { if (m.type() === 'error' && !/Close received after close/.test(m.text())) bad.push(`${name}: ${m.text()}`); }); p.on('pageerror', (e) => bad.push(`${name}: ${e.message}`));
  await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=${hero}&name=${encodeURIComponent(name)}&q=low`);
  await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 120000 });
  // Помощники живут на странице: место, поезд, прицел.
  await p.evaluate(() => {
    const z = globalThis.karpaty, h = z.game.hero, s = z.net.state;
    globalThis.qa = {
      me: () => ({ id: s.me, frame: h.frame, x: h.x, y: h.y, z: h.z, wx: h.at.x, wy: h.at.y, wz: h.at.z, deed: z.game.reach.deed, hop: h.hop }),
      mate: () => { const m = z.game.beings.mate; return m ? { id: m.id, frame: m.e.frame, x: m.e.x, z: m.e.z, wx: m.x, wz: m.z, anim: m.e.anim } : null; },
      train: () => ({ ...s.train, phase: s.world.phase }), link: () => s.link,
      look: (x, y, zz) => { const o = z.game.eyes.pos, p = s.frames[h.frame], dx = x - o.x, dz = zz - o.z; h.yaw = Math.atan2(dx, dz) - (h.frame ? p.yaw : 0); h.pitch = Math.atan2(y - o.y, Math.hypot(dx, dz)); },
      face: (x, zz) => { h.yaw = Math.atan2(x - h.x, zz - h.z); h.pitch = 0; },
      // Точка вагона в мире.
      at: (f, x, y, zz) => { const p = s.frames[f], c = Math.cos(p.yaw), n = Math.sin(p.yaw); return [p.x + x * c + zz * n, p.y + y + zz * Math.sin(p.pitch), p.z - x * n + zz * c]; },
      tree: () => { let best = null, far = 1e9; const w = z.world; for (let r = 2; r < 40 && !best; r += 2) for (let a = 0; a < 6.28; a += 0.4) { const i = w.nearestObject(h.at.x + Math.sin(a) * r, h.at.z + Math.cos(a) * r, 2); if (i < 0) continue; const q = { x: 0, y: 0, z: 0 }; w.objectPos(i, q); const d = Math.hypot(q.x - h.at.x, q.z - h.at.z), t = w.objectType(i); if (/spruce|pine|birch|tree|snag/.test(t) && d < far) { far = d; best = { i, x: q.x, y: q.y, z: q.z, type: t }; } } return best; },
      object: (i) => s.objects.get(i)?.state ?? 0,
      foes: () => [...s.entities.values()].filter((e) => e.kind === 2 || /passenger|faceless/.test(e.typeName)).map((e) => ({ id: e.id, frame: e.frame, x: e.x, z: e.z, wx: e.wx, wy: e.wy, wz: e.wz, hp: e.hp, anim: e.anim })),
      item: (n) => { const e = [...s.entities.values()].find((q) => q.typeName === n); return e ? { wx: e.wx, wy: e.wy, wz: e.wz } : null; }, held: () => s.items[s.self.held] ?? '',
      stats: () => z.engine.stats,
    };
  });
  const q = (f, ...a) => p.evaluate(([n, v]) => globalThis.qa[n](...v), [f, a]);
  return { name, p, q, key: { down: (k) => p.keyboard.down(k), up: (k) => p.keyboard.up(k) } };
}
const until = async (f, ms = 8000, step = 60) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(step)) { const v = await f(); if (v) return v; } return null; };
async function step(name, f) {
  const t = Date.now(); let r; try { r = await f(); } catch (e) { r = [false, String(e.message ?? e).split('\n')[0]]; }
  const [ok, text] = r; if (ok === false) failed++; rows.push([ok === null ? '—' : ok ? 'да' : 'НЕТ', name, text]); console.log(`${rows.at(-1)[0].padEnd(4)}${name}: ${text} (${((Date.now() - t) / 1000).toFixed(1)} с)`);
}
/** Идёт к точке своей системы отсчёта, пока не дойдёт или не сменит систему. */
async function walk(u, x, z, near = 0.35, ms = 9000) {
  const from = await u.q('me'); await u.q('face', x, z); await u.key.down('KeyW');
  const r = await until(async () => { const m = await u.q('me'); if (m.frame !== from.frame) return m; if (Math.hypot(m.x - x, m.z - z) < near) return m; await u.q('face', x, z); return null; }, ms, 30);
  await u.key.up('KeyW'); return r;
}
const shots = (tag) => Promise.all([a, b].map((u) => u.p.screenshot({ path: `${out}/${tag}-${u === a ? 'a' : 'b'}.png`, timeout: 60000 })));

let a, b;
try {
  await until(() => fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false), 10000);
  [a, b] = await Promise.all([open('Перший', 0, 1194, 834, false), open('Друга', 1, 912, 420, true)]);

  await step('оба вошли и видят друг друга', async () => {
    const ok = await until(async () => (await a.q('mate')) && (await b.q('mate'))); if (!ok) return [false, 'напарника нет'];
    await sleep(500); const [m, seen] = [await a.q('me'), await b.q('mate')], d = Math.hypot(m.x - seen.x, m.z - seen.z); return [m.frame === seen.frame && d < 0.3, `вагон ${m.frame}, расхождение ${d.toFixed(2)} м`];
  });
  await shots('1-together');
  await step('первый идёт по вагону, второй это видит', async () => {
    const m = await a.q('me'), was = await b.q('mate'), z = m.z > 0 ? m.z - 2 : m.z + 2, end = await walk(a, 0, z); await sleep(400);
    const seen = await b.q('mate'); return [!!end && Math.hypot(seen.x - was.x, seen.z - was.z) > 1, `прошёл ${Math.hypot(end?.x - m.x, end?.z - m.z).toFixed(1)} м, у второго ${Math.hypot(seen.x - was.x, seen.z - was.z).toFixed(1)} м`];
  });
  let tree = null;
  // Настоящие правила: топор лежит в рубке. Без правил он уже в сумке.
  if (!demo) await step('взял топор в рубке', async () => {
    const m = await a.q('me'); if (m.frame !== 2) return [false, `вагон ${m.frame}`]; await walk(a, 0, 5.4, 0.2); await until(async () => (await a.q('me')).hop < 0, 2000); await walk(a, 0.2, -2.2, 0.25, 4000);
    const it = await a.q('item', 'axe'); if (!it) return [false, 'топора нет']; await a.q('look', it.wx, it.wy + 0.12, it.wz); await sleep(150); const d = (await a.q('me')).deed; await a.key.down('KeyE'); await sleep(120); await a.key.up('KeyE');
    const ok = await until(async () => (await a.q('held')) === 'axe', 3000); return [!!ok, `кнопка «${d}», в руке «${await a.q('held')}»`];
  });
  await step('сошёл с поезда', async () => {
    const m = await a.q('me'); if (m.frame > 1) { await walk(a, 0, 4.75, 0.25); await walk(a, 1.6, 4.75, 0.2); } else await walk(a, 1.6, -2, 0.2);
    const r = await until(async () => { const q = await a.q('me'); return q.frame === 0 && q.hop < 0 ? q : null; }, 3000); await a.key.up('KeyW'); return [!!r, r ? 'стоит на земле' : `остался: ${JSON.stringify(await a.q('me'))}`];
  });
  await step('рубит ель, у обоих она исчезла', async () => {
    tree = await a.q('tree'); if (!tree) return [false, 'рядом нет деревьев'];
    await walk(a, tree.x, tree.z, 1.3, 15000); await a.q('look', tree.x, tree.y + 1.2, tree.z); await sleep(200); const deed = (await a.q('me')).deed; await a.key.down('KeyE');
    const ok = await until(async () => { await a.q('look', tree.x, tree.y + 1.2, tree.z); return (await a.q('object', tree.i)) && (await b.q('object', tree.i)); }, 12000); if (ok) await shots('2-chop'); await a.key.up('KeyE');
    return [!!ok, `№${tree.i} ${tree.type}, кнопка «${deed}», состояние ${await a.q('object', tree.i)} и ${await b.q('object', tree.i)}`];
  });
  await step('пассажир получает удар и умирает', async () => {
    const foe = await until(async () => { const m = await a.q('me'), l = (await a.q('foes')).filter((f) => f.anim !== 8).sort((p, q) => Math.hypot(p.wx - m.wx, p.wz - m.wz) - Math.hypot(q.wx - m.wx, q.wz - m.wz)); return l[0] && Math.hypot(l[0].wx - m.wx, l[0].wz - m.wz) < 2.4 ? l[0] : null; }, 15000);
    if (!foe) return [demo === '' ? null : false, 'никто не подошёл'];
    const gone = await until(async () => { const f = (await a.q('foes')).find((q) => q.id === foe.id); if (!f) return true; await a.q('look', f.wx, f.wy + 1.2, f.wz); await a.p.mouse.down(); await sleep(60); await a.p.mouse.up(); await sleep(120); return false; }, 12000);
    await shots('3-fight'); const left = await until(async () => !(await b.q('foes')).some((q) => q.id === foe.id), 4000); return [!!gone && !!left, gone ? 'нет у обоих' : 'жив'];
  });
  await step('вернулся в кабину', async () => {
    const [x, , z] = await a.q('at', 1, 2.0, 0, -2), [x2, , z2] = await a.q('at', 1, 0, 0, -2); await walk(a, x, z, 0.3, 15000); await walk(a, x2, z2, 0.3, 4000);
    const r = await until(async () => { const m = await a.q('me'); return m.frame === 1 && m.hop < 0 ? m : null; }, 3000); return [!!r, r ? 'в кабине' : JSON.stringify(await a.q('me'))];
  });
  const press = async (f, at, want) => { await a.q('look', ...(await a.q('at', f, ...at))); await sleep(200); const d = (await a.q('me')).deed; await a.key.down('KeyE'); await sleep(120); await a.key.up('KeyE'); return [d === want, `кнопка «${d}»`]; };
  await step('топит', async () => {
    const was = (await a.q('train')).fire; await walk(a, 0, -1.9, 0.2, 3000); const [ok, text] = await press(1, [0, 1.65, -1], 'stoke'); if (demo) return [ok ? null : false, `${text}; без правил огонь не меняется`];
    const now = await until(async () => { const f = (await b.q('train')).fire; return f > was ? f : null; }, 4000); return [ok && !!now, `${text}, огонь ${was} → ${now ?? was}`];
  });
  await shots('4-cab');
  await step('поезд тронулся у обоих', async () => {
    const was = await b.q('train'), [, text] = await press(1, [0.35, 2.55, -1.1], 'throttle'), ok = await until(async () => (await a.q('train')).v > 3 && (await b.q('train')).v > 3, 15000), t = await b.q('train');
    const [m, seen] = [await a.q('me'), await b.q('mate')]; return [!!ok, `${text}, ${t.v.toFixed(1)} м/с, проехал ${(t.s - was.s).toFixed(0)} м, напарник ${ok ? `в вагоне ${seen.frame}, расхождение ${Math.hypot(m.x - seen.x, m.z - seen.z).toFixed(2)} м` : ''}`];
  });
  await shots('5-ride');
  await step('связь оборвалась и вернулась', async () => {
    await b.p.evaluate(() => globalThis.karpaty.net.ws.close()); const lost = await until(async () => (await b.q('link')) !== 'open', 2000, 10), t = Date.now(), ok = await until(async () => (await b.q('link')) === 'open' && (await b.q('mate')), 8000); await sleep(500);
    return [!!lost && !!ok, `вернулась через ${Date.now() - t} мс, напарник на месте`];
  });
  await step('кадр', async () => { const [x, y] = [await a.q('stats'), await b.q('stats')]; return [null, `${JSON.stringify(x)} | ${JSON.stringify(y)}`]; });
} catch (e) { failed++; console.error(String(e)); } finally { await browser.close(); srv.kill('SIGTERM'); }
for (const e of new Set(bad)) console.error('консоль:', e);
console.log(`${rows.filter((r) => r[0] === 'да').length} из ${rows.length} прошло, не прошло ${failed}, ошибок консоли ${new Set(bad).size}`);
process.exit(failed || bad.length ? 1 : 0);
