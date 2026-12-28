// Способности от первого лица в настоящей игре: нажали — раскадровка на двух экранах в лесу, вагоне и кабине, и числа.
//   builder run … -- 'npm ci --silent; npm i --no-save --silent playwright@1.66.1; npx vite build --logLevel warn && node tools/qa/gift.mjs --who 1'
//   --who 1,2  --kind 0  --size 912x420  --where wood,cab  --item axe  --t 0.1,0.3  --answer 1 только окно ответа  --break bend|late|hover  нарочно сломать: проверка обязана покраснеть
// Код 1: сгиб запястья больше 25°, вещь не показалась за 0,25 с, закрыла середину экрана или кнопку, прежняя вещь не вернулась, жест прервал пилу, в окне ответа вещь без руки, ошибка в консоли.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { POINTS, goto, launch, openFrozen, serve } from './page.mjs';
const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, nums = (s) => s.split(',').map(Number), out = flag('out', 'out');
const WHO = nums(flag('who', '1')), KIND = Number(flag('kind', '0')), SIZES = flag('size', '1194x834,912x420').split(','), WHERE = flag('where', 'wood,wagon,cab').split(','), T = nums(flag('t', '0.05,0.12,0.2,0.26,0.34,0.5,0.75,0.88,1,1.12,1.35,1.7')), broke = flag('break', ''), bad = [], told = [], ONLY = flag('answer', '');
const ITEM = { wood: 'axe', wagon: 'flashlight', cab: '' }, GIFT = ['', 'warmer', 'call', 'gauze', 'dynamo', 'railkey', 'watch'];
const PLACE = { wood: { page: 'index.html?auto=1&fake=1&calm=1&spot=forest', at: { ...POINTS.torch.at, held: undefined } }, wagon: { page: 'index.html?auto=1&fake=1&calm=1&spot=wagon&speed=12', at: { ...POINTS.wagon.at, held: undefined } }, cab: { page: 'index.html?auto=1&fake=1&calm=1&spot=wagon&speed=12', at: { ...POINTS.cab.at } } };
mkdirSync(`${out}/gift`, { recursive: true }); const srv = await serve();
const arm = (p, item, who) => p.evaluate(async ([item, who]) => {
  const a = globalThis.karpaty, st = a.net.state, me = st.entities.get(st.me), id = item ? st.items.indexOf(item) : 0; for (const e of [...st.entities.values()]) if (e.kind === 2) e.x = e.z = 9999; a.net.update = () => {}; me.state = (me.state & 254) | 1 | id << 8; a.game.hands.hero(who); a.game.hero.play(0, 0); globalThis.karpatyStep(60);
}, [item, who]);
/** Один шаг раскадровки: dt секунд игры и замер. */
const step = (p, n, what) => p.evaluate(async ([n, what, gift]) => {
  const a = globalThis.karpaty, g = a.game, h = g.hands; let said = null; if (what?.press) said = h.ability(what.press, what.kind); if (what?.saw) { for (let i = 0; i < 24; i++) { g.hero.keep(27, 0.2); globalThis.karpatyStep(1); } said = h.ability(what.saw, 0); for (let i = 0; i < 12; i++) { g.hero.keep(27, 0.2); globalThis.karpatyStep(1); } }
  for (let i = 0; i < n; i++) { globalThis.karpatyStep(1); for (let j = 0; j < 8; j++) await null; }
  const root = h.view.root, cam = a.engine.camera, V = root.position.constructor, tan = Math.tan(25 * Math.PI / 180), v = new V(), bone = (x) => root.getObjectByName(x)?.getWorldPosition(new V()); root.updateWorldMatrix(true, true); let bend = 0;
  for (const d of ['l', 'r']) { const e = bone(`upper_${d}`), w = bone(`hand_${d}`), m = bone(`middle_01_${d}`); if (e && w && m) bend = Math.max(bend, Math.round(m.sub(w).angleTo(w.clone().sub(e)) * 57.29578)); }
  const held = h.view.held, name = held?.name ?? '', W = innerWidth, H = innerHeight, pads = [...document.querySelectorAll('#ui button, #ui .pad')].map((e) => ({ n: e.className, r: e.getBoundingClientRect() })).filter((e) => e.r.width > 20 && e.r.width < 120 && e.r.top > H * 0.3), under = new Set(); let seen = 0, mid = 0, all = 0; const b = [9, 9, -9, -9];
  if (held) held.traverse((m) => { if (!m.isMesh) return; const c = m.geometry.attributes.position.count; for (let i = 0; i < c; i += 3) { all++; m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld).applyMatrix4(cam.matrixWorldInverse); if (v.z > -0.02) continue; const x = 0.5 + v.x / -v.z / tan / cam.aspect / 2, y = 0.5 - v.y / -v.z / tan / 2; if (x < 0 || x > 1 || y < 0 || y > 1) continue; seen++; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); if (Math.hypot((x - 0.5) * cam.aspect, y - 0.5) < 0.07) mid++; for (const q of pads) if (Math.hypot(x * W - q.r.x - q.r.width / 2, y * H - q.r.y - q.r.height / 2) < q.r.width / 2) under.add(q.n.replace(/.*pad-(\w+).*/, '$1')); } });
  return { said, name, mine: name === gift, seen: all ? +(seen / all).toFixed(2) : 0, box: b[0] < 9 ? b.map((x) => +x.toFixed(2)) : null, mid, bend, under: [...under], clip: h.view.clip, down: +h.down.toFixed(2) };
}, [n, what, GIFT[what?.who ?? what?.press ?? 1]]);
/** Окно ответа: 90 кадров; кисть у вещи, локоть за краем кадра, вещь дрожит, во второй руке прежнее. */
const wait = (p) => p.evaluate(() => {
  const h = globalThis.karpaty.game.hands.view, cam = globalThis.karpaty.engine.camera, V = h.root.position.constructor, b = h.belt, at = (n) => h.root.getObjectByName(n)?.getWorldPosition(new V()), scr = (v) => { v.applyMatrix4(cam.matrixWorldInverse); const t = Math.tan(25 * Math.PI / 180); return v.z > -0.02 ? [9, 9] : [0.5 + v.x / -v.z / t / cam.aspect / 2, 0.5 - v.y / -v.z / t / 2]; }; let gap = 0, off = true, mid = 0, elbow = null; const xs = [];
  for (let i = 0; i < 90; i++) { globalThis.karpatyStep(1); h.root.updateWorldMatrix(true, true); const c = b.getWorldPosition(new V()), m = at(`middle_01_${h.side}`); gap = Math.max(gap, m ? m.distanceTo(c) : 9); const e = scr(at(`upper_${h.side}`)); elbow = e.map((x) => +x.toFixed(2)); if (e[0] > 0 && e[0] < 1 && e[1] > 0 && e[1] < 1) off = false; xs.push(b.position.toArray()); }
  const v = new V(); b.traverse((m) => { if (!m.isMesh) return; const n = m.geometry.attributes.position.count; for (let i = 0; i < n; i += 3) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld); const [x, y] = scr(v); if (Math.hypot((x - 0.5) * cam.aspect, y - 0.5) < 0.07) mid++; } });
  const shake = Math.max(...[0, 1, 2].map((k) => Math.max(...xs.map((x) => x[k])) - Math.min(...xs.map((x) => x[k])))) * 1000;
  return { shown: b.visible && b.children.length > 0, side: h.side, gap: +gap.toFixed(3), elbow, off, shake: +shake.toFixed(1), mid, item: h.item ?? '', has: !!h.held?.visible && !!h.held.children.length };
});
const line = async (list, f) => { if (process.platform !== 'darwin') return Promise.all(list.map(f)); for (const x of list) await f(x); }; // на маке по одному: видеокарта и память общие
await line(SIZES.flatMap((size) => WHERE.map((where) => [size, where])), async ([size, where]) => {
  const b = await launch(), dpr = size === '912x420' ? 1.75 : 1;
  try {
    const p = await openFrozen(b, srv.url, PLACE[where], { size, dpr, touch: true }); await goto(p, PLACE[where]); await p.waitForLoadState('networkidle');
    for (const who of WHO) {
      const item = flag('item', ITEM[where]), tag = `${size}-${where}-${who}`; await arm(p, item, who); await p.waitForLoadState('networkidle'); await new Promise((r) => setTimeout(r, 1500)); await step(p, 40, null);
      if (broke === 'bend') await p.evaluate(() => { const h = globalThis.karpaty.game.hands, up = h.update.bind(h); h.update = (...x) => { up(...x); h.view.root.getObjectByName('forearm_r').rotation.x += 0.9; }; });
      const cells = []; let at = 0, first = null;
      for (const [i, t] of (ONLY ? [] : T).entries()) {
        const n = Math.max(1, Math.round((t - at) * 60)); at = t; const r = await step(p, i || broke !== 'late' ? n : n + 0, i ? { who } : { press: broke === 'late' ? 0 : who, kind: KIND, who });
        if (i === 0 && r.said === false) bad.push(`${tag}: нажатие не сыграло`); if (r.mine && r.seen > 0.5 && first === null) first = t; if (r.bend > 25) bad.push(`${tag} ${t}: сгиб ${r.bend}°`); if (r.mine && r.mid > 4) bad.push(`${tag} ${t}: вещь в середине экрана`); if (r.mine && r.under.length && r.seen > 0.3) bad.push(`${tag} ${t}: под кнопкой ${r.under}`);
        await p.screenshot({ path: `${out}/gift/${tag}-${t}.png`, animations: 'disabled' }); cells.push([`${tag}-${t}.png`, `${t} с · ${r.name || 'пусто'} ${r.box ?? ''} · сгиб ${r.bend}°`]); console.log(`${tag} ${String(t).padEnd(5)} ${JSON.stringify(r)}`);
      }
      if (!ONLY) { if (first === null || first > 0.25) bad.push(`${tag}: вещь видна только на ${first} с`); const last = await step(p, 30, { who }); if (last.name !== (item || '')) bad.push(`${tag}: в руке осталось «${last.name}», было «${item}»`); if (item && last.down > 0.05) bad.push(`${tag}: рука не поднялась, ${last.down}`); }
      await p.evaluate((hover) => { const v = globalThis.karpaty.game.hands.view; if (hover) { const up = v.update.bind(v); v.update = (dt) => { up(dt); v.give(); }; } globalThis.karpaty.game.hands.answer(true); }, broke === 'hover'); await step(p, 47, { who }); const w = await wait(p); console.log(`${tag} ответ ${JSON.stringify(w)}`);
      if (!w.shown) bad.push(`${tag} ответ: вещи не видно`); if (w.gap > 0.13) bad.push(`${tag} ответ: вещь висит в ${w.gap} м от кисти`); if (!w.off) bad.push(`${tag} ответ: рука не доходит до края кадра`); if (w.shake < 0.4) bad.push(`${tag} ответ: вещь не дрожит, ${w.shake} мм`); if (w.item !== item || (item && !w.has)) bad.push(`${tag} ответ: во второй руке «${w.item}», было «${item}»`); if (w.mid > 4) bad.push(`${tag} ответ: вещь в середине экрана`);
      await p.screenshot({ path: `${out}/gift/${tag}-answer.png`, animations: 'disabled' }); cells.push([`${tag}-answer.png`, 'окно ответа']); await p.evaluate(() => globalThis.karpaty.game.hands.answer(false)); await step(p, 40, { who });
      if (where === 'wood' && !ONLY) { await arm(p, 'saw', who); await p.waitForLoadState('networkidle'); await step(p, 60, null); const s = await step(p, 0, { saw: who }); if (s.said !== false || s.name !== 'saw') bad.push(`${tag}: нажатие во время пилы: ${JSON.stringify(s)}`); }
      told.push([`${size}-${where}-${who}`, size, cells]);
    }
    for (const e of new Set(p.errors.filter((x) => !x.endsWith('/stats')))) bad.push(`${size} ${where}: консоль: ${e.slice(0, 200)}`);
  } catch (e) { bad.push(`${size} ${where}: ${String(e).split('\n')[0].slice(0, 240)}`); }
  await b.close();
});
const b = await launch(); for (const [name, size, cells] of told) { const p = await b.newPage({ viewport: { width: 2000, height: 900 } }), f = resolve(out, 'gift', `${name}.html`); writeFileSync(f, `<style>body{margin:0;background:#111;color:#ddd;font:15px system-ui;display:grid;grid-template-columns:repeat(${size === '912x420' ? 3 : 4},1fr);gap:6px;padding:6px}img{width:100%;display:block}</style>${cells.map(([i, s]) => `<div><img src="${i}">${s}</div>`).join('')}`); await p.goto(`file://${f}`); await p.screenshot({ path: `${out}/gift-${name}.jpg`, fullPage: true, quality: 86, type: 'jpeg' }); await p.close(); }
await b.close(); srv.close(); if (bad.length) { console.error(`Беды: ${bad.length}\n${[...new Set(bad)].sort().join('\n')}`); process.exit(1); } console.log('чисто');
