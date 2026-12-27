// Дорога на крышу настоящим хостом и видимыми кнопками: оба героя, iPad и iPhone, на ходу и на стоянке.
//   tools/qa/gpu.sh roof --run "node tools/qa/roof.mjs --ride out-saves/save-ride.json --stand out-saves/save-depart.json", только кабина: --cab out-saves/save-depart.json
// Сохранения кладёт tools/qa/pair.mjs. Взгляд и место ставим сами, а слова читаем с экрана и жмём ту кнопку, что на нём горит. Код 1 — обещали не то или не пришли.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, openFrozen } from './page.mjs';

const args = process.argv.slice(2), flag = (n) => { const i = args.indexOf(`--${n}`); return i < 0 ? undefined : args[i + 1]; }, out = 'out/roof', bad = [], t0 = Date.now(), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true }); const tmp = mkdtempSync(join(tmpdir(), 'roof-')), exe = join(tmp, 'host');
const built = spawnSync('go', ['build', '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status !== 0) { console.error(built.stderr); process.exit(1); }
const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
const LADDER = [-0.72, 2.2, -4.2], LID = [-0.72, 3.3, -3.95];

async function scene(name, save) {
  const dir = mkdtempSync(join(tmp, 'g-')), file = join(dir, 'save.json'), port = await free(); { const d = JSON.parse(readFileSync(save, 'utf8')); for (const q of d.players) Object.assign(q, name === 'кабина' ? { Frame: 1, X: q.Hero ? 0.35 : -0.35, Y: 1.05, Z: q.Hero ? -2.2 : -1.8, Yaw: 0 } : { Frame: 2, X: q.Hero ? 0.1 : -0.1, Y: 1.05, Z: q.Hero ? -2.4 : -1.4, Yaw: Math.PI }); writeFileSync(file, JSON.stringify(d)); } // оба в салоне: хост не верит прыжку героя из кабины
  const host = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', file, '-quiet', '-seed', '7'], { stdio: 'ignore' }), base = `http://127.0.0.1:${port}/`, b = await launch();
  try {
    for (let i = 0; i < 100 && !(await fetch(base).then((r) => r.ok, () => false)); i++) await sleep(100);
    const sizes = ['1194x834', '912x420'], two = await Promise.all(sizes.map((size, i) => openFrozen(b, base, { page: `index.html?auto=1&hero=${i}&name=${i ? 'Друга' : 'Перший'}&q=high&dpr=1` }, { size, touch: true, frozen: false })));
    await Promise.all(two.map((p) => p.waitForFunction(() => globalThis.karpaty?.game.placed && globalThis.karpaty.net.state.entities.size > 5, null, { timeout: 60000 })));
    // Телепорту хост не верит и возвращает: идём шагами, через сцепку переступаем в торце.
    await Promise.all(two.map((p) => p.evaluate(() => { globalThis.karpatyWalk = async (frame, x, z) => {
      const a = globalThis.karpaty, h = a.game.hero, to = async (x, z) => { for (let k = 0; k < 400; k++) { const dx = x - h.x, dz = z - h.z, l = Math.hypot(dx, dz); if (l < 0.02) return; const q = Math.min(1, 0.16 / l); h.x += dx * q; h.z += dz * q; await new Promise((r) => setTimeout(r, 40)); } };
      if (h.frame !== frame) { const back = frame > h.frame ? -1 : 1; await to(0, h.z); await to(0, 5.05 * back); h.place(frame, 0, 1.05, -5.05 * back, h.yaw, a.net.state.frames, a.game.world); } else await to(0, h.z); await to(0, z); await to(x, z); }; })));
    const say = (i, t) => console.log(`[${name}, ${sizes[i]}] ${t}`);
    /** Встать и посмотреть; что написано у кнопки и горит ли она. */
    const look = (p, frame, x, z, to) => p.evaluate(async ([frame, x, z, to]) => {
      const g = globalThis.karpaty.game, h = g.hero, s = globalThis.karpaty.net.state; if (x !== null) await globalThis.karpatyWalk(frame, x, z); if (to) { const ex = to[0] - h.x, ez = to[2] - h.z; h.yaw = Math.atan2(ex, ez); h.pitch = Math.atan2(to[1] - h.y - 1.62, Math.hypot(ex, ez)); }
      await new Promise((r) => setTimeout(r, to ? 450 : 0)); return { to, deed: g.reach.deed, foe: g.reach.foe(g.eyes, 2.2, 0.7) !== null, words: [...document.querySelectorAll('#ui *')].filter((e) => !e.childElementCount && e.textContent.trim() && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => e.textContent.trim()), v: +s.train.v.toFixed(1) };
    }, [frame, x, z, to]);
    const where = (p, id) => p.evaluate((id) => { const s = globalThis.karpaty.net.state, h = globalThis.karpaty.game.hero, e = s.entities.get(id ?? s.me); return { roof: h.roof, hop: h.hop, x: +h.x.toFixed(2), z: +h.z.toFixed(2), me: s.me, sy: e ? +e.y.toFixed(2) : null }; }, id);
    const snap = (p, i, tag) => p.screenshot({ path: `${out}/${name}-${tag}-${i}.jpg`, quality: 86 });
    const want = async (i, tag, r, word, not, or) => { for (let k = 0; word && !r.words.includes(word) && k < 8; k++) { await sleep(200); r = await look(two[i], null, null, null, r.to); } /* напарник толкнул — целимся заново */ const ok = word ? r.words.includes(word) : !r.words.includes(not), pass = ok || (or && r.deed === or) || (r.foe && word); say(i, `${tag}: ${r.deed}${r.foe ? ' (чужой рядом)' : ''}, ${word ?? `без «${not}»`} ${ok ? 'да' : 'НЕТ'}, скорость ${r.v}`); if (!pass) { bad.push(`${name} ${sizes[i]} ${tag}: на экране ${r.words.join(' | ')}`); } };
    await Promise.all(two.map(async (p, i) => {
      const press = async () => { await p.locator('.pad-use').first().tap(); }, ride = async (up, tag) => {
        await press(); await p.waitForFunction(() => globalThis.karpaty.game.hero.hop > 0.45, null, { timeout: 5000 }).catch(() => bad.push(`${name} ${sizes[i]} ${tag}: нажали, а герой не полез`)); await snap(p, i, `${tag}-в-пути`);
        await p.waitForFunction(() => globalThis.karpaty.game.hero.hop < 0, null, { timeout: 8000 }).catch(() => {}); await sleep(700); const w = await where(p), seen = await where(two[1 - i], w.me); say(i, `${tag}: крыша ${w.roof}, место ${w.x}, ${w.z}; напарник видит высоту ${seen.sy}`);
        if (w.roof !== up || Math.abs((seen.sy ?? 0) - (up ? 3.55 : 1.05)) > 0.3) bad.push(`${name} ${sizes[i]} ${tag}: не там, крыша ${w.roof}, у напарника высота ${seen.sy}`); };
      if (name === 'кабина') { // Глядя в проём, рычага не предлагают ниоткуда; у проёма — «Зійти», и он сходит.
        const side = i ? 1 : -1, out = [side * 3, 2.4, -2]; for (const [x, z] of [[0, -1.75], [0.2 * side, -2.2], [0.35 * side, -1.8]]) { const q = await look(p, 1, x, z, out); for (const w of ['Дати хід', 'Прибрати хід', 'Гальмо паровоза', 'Відпустити гальмо паровоза', 'Гудок']) if (q.words.includes(w)) bad.push(`${name} ${sizes[i]} ${x}, ${z}: в проёме предлагают «${w}»`); say(i, `в проём из ${x}, ${z}: ${q.deed}`); }
        await snap(p, i, 'проём'); if (!i) { await two[1].waitForFunction(() => !globalThis.karpaty.game.hero.frame, null, { timeout: 15000 }).catch(() => {}); /* напарник вплотную толкает, ждём, пока сойдёт */ await want(i, 'регулятор', await look(p, 1, 0, -1.9, [0.27, 2.5, -1.34]), 'Дати хід', undefined, 'throttle'); /* пока Вера говорит, слово у рычага спрятано нарочно */ await snap(p, i, 'регулятор'); }
        await want(i, 'у-проёма', await look(p, 1, 0.6 * side, -2, out), 'Зійти'); await snap(p, i, 'сход'); await press(); await p.waitForFunction(() => !globalThis.karpaty.game.hero.frame, null, { timeout: 5000 }).then(() => say(i, 'сошёл'), () => bad.push(`${name} ${sizes[i]}: не сошёл`)); return; }
      const x = i ? 0.1 : -0.4, home = 2;
      const w = await look(p, home, x, -3.3, [0.8, 2.2, -4.3]); await want(i, 'стена-у-двери', w, null, 'Зачинити'); await want(i, 'стена-у-двери', w, null, 'Відчинити');
      await want(i, 'лестница', await look(p, home, x, -3.4, LADDER), 'На дах'); await snap(p, i, 'лестница'); await want(i, 'люк', await look(p, home, x, -3.2, LID), 'На дах'); await snap(p, i, 'люк');
      await ride(true, 'вверх'); await want(i, 'спуск', await look(p, home, null, null, [-0.72, 3.6, -3.9]), 'Вниз'); await snap(p, i, 'спуск'); await look(p, home, null, null, [0, 4.6, 5]); await snap(p, i, 'крыша');
      // Отошли от люка: куда идти обратно, говорит метка.
      const down = await p.evaluate(async () => { const h = globalThis.karpaty.game.hero; h.x = 0; h.z = 2.5; h.yaw = Math.PI; h.pitch = -0.2; await new Promise((r) => setTimeout(r, 500)); return globalThis.karpaty.game.places(globalThis.karpaty.net.state.entities.get(globalThis.karpaty.net.state.me)).roof?.word ?? null; }); say(i, `метка на крыше: ${down}`); await snap(p, i, 'крыша-назад'); await p.evaluate(() => { const h = globalThis.karpaty.game.hero; h.x = -0.3; h.z = -3.2; });
      await want(i, 'спуск-снова', await look(p, home, null, null, [-0.72, 3.6, -3.9]), 'Вниз'); await ride(false, 'вниз'); await snap(p, i, 'внизу');
      // Зов: реплика та же, что приходит с хоста на 420-м метре. Из салона и из мастерской метка ведёт к своей лестнице.
      const mark = async (frame, z, tag) => { await p.evaluate(async ([f, z]) => { const a = globalThis.karpaty; await globalThis.karpatyWalk(f, 0, z); a.game.hero.yaw = f === 2 ? Math.PI : 0; a.game.hero.pitch = 0; a.game.hear({ what: 0, key: 'scene.ch1.roof.2' }); }, [frame, z]); await sleep(1500); const m = await p.evaluate(() => { const a = globalThis.karpaty, s = a.net.state; return { q: s.quests.filter((q) => !q.done).map((q) => `${q.id}.${q.step}`).join(), word: a.game.places(s.entities.get(s.me)).roof?.word, seen: [...document.querySelectorAll('#ui *')].some((e) => !e.childElementCount && /на дах/.test(e.textContent.trim()) && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) }; }); say(i, `${tag}: задание ${m.q}, точка ${m.word}, метка на экране ${m.seen}`); await snap(p, i, tag); if (m.word !== (frame === 2 ? 'ui.goal.hatch' : 'ui.goal.roof')) bad.push(`${name} ${sizes[i]} ${tag}: точки нет`); if (/ride/.test(m.q) && !m.seen) bad.push(`${name} ${sizes[i]} ${tag}: метки не видно`); };
      await mark(2, 2.5, 'зов-салон'); await mark(3, 0, 'зов-мастерская');
      // Вторая лестница, за торцом мастерской.
      await want(i, 'лестница-торец', await look(p, 3, i ? 0.3 : -0.2, 4.75, [-0.85, 2.4, 5.25]), 'На дах'); await snap(p, i, 'торец'); await ride(true, 'торец-вверх'); await want(i, 'торец-спуск', await look(p, 3, null, null, [-0.85, 3.4, 5.2]), 'Вниз'); await ride(false, 'торец-вниз');
      // Дверь, у каждого своя, чтобы напарник не загораживал: целимся в саму створку, где она сейчас стоит. Открытая висит на петле и смотрит на площадку.
      const k = i ? -1 : 1, open = await p.evaluate((k) => { const s = globalThis.karpaty.net.state; return [...s.entities.values()].some((e) => e.typeName === 'door' && e.frame === 3 && Math.abs(e.z - 4.3 * k) < 0.5 && (e.state & 2) !== 0); }, k);
      await want(i, `створка-${open ? 'открыта' : 'закрыта'}`, await look(p, 3, 0, 3.4 * k, open ? [-0.37 * k, 1.9, 4.7 * k] : [0.05, 1.9, 4.3 * k]), open ? 'Зачинити' : 'Відчинити', undefined, open ? 'brake' : ''); await snap(p, i, 'створка');
      // Посадка: сошли, лицом к лесу подсказки нет, лицом к поезду есть.
      if (name === 'стоянка') { const side = i ? 1 : -1; await want(i, 'сход', await look(p, 3, side * 0.75, -4.75, [side * 4, 1.6, -4.75]), 'Зійти'); await press(); await p.waitForFunction(() => { const h = globalThis.karpaty.game.hero; return !h.frame && h.hop < 0; }, null, { timeout: 5000 }).catch(() => bad.push(`${name} ${sizes[i]} сход: не сошёл`));
        const face = (out) => p.evaluate(([side, out]) => { const a = globalThis.karpaty, h = a.game.hero; h.yaw = a.net.state.frames[3].yaw + side * (out ? 1 : -1) * Math.PI / 2; h.pitch = 0; }, [side, out]);
        await face(true); await sleep(1000); await want(i, 'лицом-к-лесу', await look(p, null, null, null, null), null, 'Сісти в потяг'); await snap(p, i, 'лес'); await face(false); await sleep(500); await want(i, 'лицом-к-поезду', await look(p, null, null, null, null), 'Сісти в потяг'); await snap(p, i, 'посадка'); }
      for (const e of new Set(p.errors)) if (!/AudioContext/.test(e)) bad.push(`${name} ${sizes[i]} консоль: ${e.slice(0, 200)}`);
    }));
  } catch (e) { bad.push(`${name}: ${String(e).split('\n')[0].slice(0, 240)}`); } finally { await b.close(); host.kill(); }
}
await Promise.all([['ход', flag('ride')], ['стоянка', flag('stand')], ['кабина', flag('cab') ?? flag('stand')]].filter(([, f]) => f).map(([n, f]) => scene(n, f)));
console.log(`снято за ${((Date.now() - t0) / 1000).toFixed(0)} с`); if (bad.length) { console.error(`Беды: ${bad.length}\n${bad.join('\n')}`); process.exit(1); }
