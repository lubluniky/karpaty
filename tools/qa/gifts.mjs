// Вещи попутчиков кадр за кадром, часы стоят: node tools/qa/gifts.mjs <сцена> [--who 1] [--mate 2] [--spot wagon] [--size 1194x834] [--q high] [--out out/gifts]
// --gpu — на видеокарте Mini из готового dist, по одному, под общим замком с tools/shot.mjs. Без него рисует процессор: годится для проверок, не для картинки.
// gift — вещь кадр за кадром с двух мест: сам нажал и смотрю на второго; pair — второй нажал, я ответил. --n 3 ставит чужих.
// night --fx 23 — ночное событие на ближайшей вещи; held --fx 6 — защита сработала.
// button — кнопка: покой, нажата, половина, готова, «ответь», отказ, левша, клавиши. Заодно считает поломки, код 1, если кнопка ведёт себя не так.
import { late, watchLate } from './late.mjs';
import { launch, openFrozen, serve } from './page.mjs';
import { mkdirSync, rmdirSync } from 'node:fs';
const [scene = 'button', ...rest] = process.argv.slice(2), flag = (n, d) => { const i = rest.indexOf(`--${n}`); return i < 0 ? d : rest[i + 1]; };
const who = +flag('who', 1), mate = +flag('mate', 2), spot = flag('spot', 'wagon'), size = flag('size', '1194x834'), q = flag('q', 'high'), dir = flag('out', 'out/gifts'); mkdirSync(dir, { recursive: true });
const gpu = rest.includes('--gpu'), lock = '/tmp/karpaty-gpu.lock'; let mine = false; process.on('exit', () => { if (mine) rmdirSync(lock); }); for (const k of ['SIGINT', 'SIGTERM']) process.on(k, () => process.exit(130));
if (gpu) for (let i = 0; !mine; i++) { try { mkdirSync(lock); mine = true; } catch { if (i > 3000) { console.error('видеокарта занята, замок', lock); process.exit(3); } await new Promise((r) => setTimeout(r, 200)); } }
const srv = await serve(), b = gpu ? await (await import('playwright-core')).chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }) : await launch(); let bad = 0; const say = (ok, w) => { console.log(ok ? 'да ' : 'НЕТ', w); if (!ok) bad++; };
const page = `sandbox/ability.html?bare=1&who=${who}&mate=${mate}&spot=${spot}&n=${flag('n', 0)}&calm=1&q=${q}`, seen = { newContext: async (o) => { const c = await b.newContext(o); await c.addInitScript(watchLate); return c; } }, p = await openFrozen(seen, srv.url, { page }, { size, dpr: 1, touch: scene !== 'keys' });
const step = (s) => p.evaluate((n) => globalThis.karpatyStep(n), Math.round(s * 60)), snap = (n) => p.screenshot({ path: `${dir}/${scene}-${who}${mate}-${spot}-${size}-${n}.png`, timeout: 60000 });
const press = (side) => p.evaluate((s) => (s ? globalThis.karpaty.fake.press(1) : globalThis.karpaty.game.ability.tap()), side), pad = () => p.evaluate(() => { const e = document.querySelector('.pad-ability'), r = e.getBoundingClientRect(), c = getComputedStyle(e.querySelector('.full')).clipPath; return { on: getComputedStyle(e).display !== 'none', cls: e.className, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), clip: c, note: document.querySelector('.note.on')?.textContent ?? '', name: e.querySelector('b').textContent }; });
/** Кнопки не налезают друг на друга и целиком на экране. */
const apart = () => p.evaluate(() => { const c = [...document.querySelectorAll('.pad')].filter((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width).map((e) => { const r = e.getBoundingClientRect(); return { n: e.dataset.act, x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 }; }), out = []; for (let i = 0; i < c.length; i++) { if (c[i].x - c[i].r < 0 || c[i].x + c[i].r > innerWidth || c[i].y - c[i].r < 0 || c[i].y + c[i].r > innerHeight) out.push(`${c[i].n} за краем`); for (let j = 0; j < i; j++) if (Math.hypot(c[i].x - c[j].x, c[i].y - c[j].y) < c[i].r + c[j].r) out.push(`${c[i].n} на ${c[j].n}`); } return out; });
await step(1.5);
// На занятой машине загрузка дольше: снимаем, когда её экран ушёл, а не через полторы секунды.
for (const end = Date.now() + 90000; await p.evaluate(() => document.querySelector('.load')?.checkVisibility({ opacityProperty: true, visibilityProperty: true })); ) { if (Date.now() > end) { say(false, 'экран загрузки не ушёл за 90 с'); process.exit(1); } await new Promise((r) => setTimeout(r, 200)); await step(0.1); }
if (scene === 'button' || scene === 'keys') {
  let s = await pad(); say(s.on, `кнопка есть: ${JSON.stringify(s)}`); if (scene === 'button') { const a = await apart(); say(!a.length, `кнопки врозь ${a.join(', ')}`); } await snap('1-ready');
  await press(0); await step(1 / 60); s = await pad(); say(/empty/.test(s.cls) && !/ no/.test(s.cls), `нажал, тот же кадр: ${s.clip}`); await step(0.4); await snap('2-pressed');
  await press(0); await step(0.1); s = await pad(); say(/\bno\b/.test(s.cls) && s.note !== '', `рано: ${s.cls}, «${s.note}»`); await snap('3-denied');
  const cool = await p.evaluate(() => globalThis.karpaty.net.state.self.coolMax / 10); await step(cool * 0.4); s = await pad(); say(/empty/.test(s.cls), `набирается: ${s.clip}`); await snap('4-half');
  await step(cool * 0.6 - 0.3); s = await pad(); say(!/empty/.test(s.cls) && /ready/.test(s.cls), `готова: ${s.cls}`); await snap('5-again');
  await press(1); await step(0.3); s = await pad(); say(/asks/.test(s.cls), `второй нажал: ${s.cls}`); const hoop = await p.evaluate(() => { const b = document.querySelector('.pad-ability'), a = b.getBoundingClientRect(), r = b.lastElementChild.getBoundingClientRect(); return [r.x + r.width / 2 - a.x - a.width / 2, r.y + r.height / 2 - a.y - a.height / 2, r.width - a.width].map(Math.round); }); say(Math.abs(hoop[0]) < 3 && Math.abs(hoop[1]) < 3 && Math.abs(hoop[2]) < 6, `обводка по краю кнопки: сдвиг ${hoop[0]}, ${hoop[1]}, шире на ${hoop[2]}`); await p.waitForTimeout(400); await snap('6-answer'); await step(5); s = await pad(); say(!/asks/.test(s.cls), `окно закрылось: ${s.cls}`);
  await p.evaluate(() => { globalThis.karpaty.net.state.self.effects |= 128; }); await step(0.1); s = await pad(); say(!s.on, 'правила вещей не дают: кнопки нет'); await p.evaluate(() => { globalThis.karpaty.net.state.self.effects &= ~128; }); await step(0.1); s = await pad(); say(s.on, 'тихий час кончился: кнопка на месте');
  await p.evaluate(() => { for (const m of globalThis.karpaty.net.state.mates) m.who = 0; }); await step(0.1); // без письма mates: на него помощник входа выбрал бы снова
  s = await pad(); say(!s.on, 'не выбран: кнопки нет');
  if (scene === 'button') { await p.evaluate((w) => { globalThis.karpaty.fake.choose(w[0], w[1]); document.getElementById('ui').classList.add('lefty'); }, [who, mate]); await step(0.2); const a = await apart(); s = await pad(); say(s.x < 100 && !a.length, `левша: x ${s.x} ${a.join(', ')}`); await snap('7-lefty'); }
}
// jobs "gift:1:1,pair:1:2,night:1:2:23,held:6:1:6" — много раскадровок за одну загрузку страницы: сцена, кто я, кто второй, fx.
const jobs = scene === 'jobs' ? flag('jobs', '').split(',').map((j) => { const [s, a, b, fx] = j.split(':'); return { s, a: +a, b: +b, fx: +(fx ?? 0) }; }) : ['gift', 'pair', 'night', 'held'].includes(scene) ? [{ s: scene, a: who, b: mate, fx: +flag('fx', 28) }] : [];
if (jobs.length) {
  const car = spot !== 'forest', at = (l) => p.evaluate((l) => { for (const a of l) globalThis.karpaty.fake.stand(...a); }, l), foes = +flag('n', 0); if (foes) await step(9);
  // В вагоне оси вагона; в лесу — от места, где я стою.
  const o = car ? { x: 0, z: -1.2 } : await p.evaluate(() => { const h = globalThis.karpaty.game.hero; return { x: h.at.x, z: h.at.z }; }), F = car ? 2 : 0;
  const cast = [[1, F, o.x + (car ? 0.12 : 0.8), o.z + 2.3, Math.PI + 0.25], ...(car ? [[0.1, 5.2], [-0.35, 4.2], [0.35, 6]] : [[-0.9, 5], [-2.2, 4.2], [2.4, 5.5]]).slice(0, foes).map(([x, z], i) => [2 + i, F, o.x + x, o.z + z, Math.PI])];
  const T = flag('at', '0.3,0.6,1.2,2.4').split(',').map(Number), only = flag('side', '');
  const cost = () => p.evaluate(() => { const s = globalThis.karpaty.engine.stats; return [s.calls, s.tris]; }); let top = [0, 0];
  for (const j of jobs) {
    const shot = async (n) => { const c = await cost(); top = [Math.max(top[0], c[0]), Math.max(top[1], c[1])]; await p.screenshot({ path: `${dir}/${j.s}-${j.a}${j.b}${j.fx ? `-fx${j.fx}` : ''}-${spot}-${size}-${n}.png`, timeout: 60000 }); }, film = async (name, go, times) => { let t = 0, away = false; // свистнул и отошёл: видно, что идут на место свиста, а не ко мне
      if (go) await go(); for (const k of times) { await step(k - t); t = k; if (!car && j.a === 2 && name !== 'mate' && k >= 0.6 && !away) { away = true; await at([[0, F, o.x + 1.6, o.z - 3.2, -0.35]]); await step(0.05); }
        if (j.s === 'pair' && j.a + j.b === 10 && j.a !== 5 && k >= 0.9 && !away) { away = true; /* луч увели, а свет остался */ await at([[0, F, o.x, o.z, 0.55]]); await step(0.1); } await shot(`${name}-${String(k).replace('.', '_')}`); } };
    await p.evaluate((w) => globalThis.karpaty.fake.choose(w[0], w[1]), [j.a, j.b]); await at([[0, F, o.x, o.z, 0], ...cast]); await p.evaluate((n) => { globalThis.karpatyLate.step = n; }, `${j.s} ${j.a}+${j.b}`); await step(1.2); const base = await cost(); top = base; await shot('before');
    if (j.s === 'gift') { if (only !== '1') { await film('mine', () => press(0), T); await p.evaluate((w) => globalThis.karpaty.fake.choose(w[0], w[1]), [j.a, j.b]); await at(cast); await step(3); } if (only !== '0') await film('mate', () => press(1), T); }
    else if (j.s === 'night') await film('mine', () => p.evaluate((n) => globalThis.karpaty.fake.night(n), j.fx), T);
    // Удар приходит после нажатия: сначала вещь, через 0,8 с — защита. Кнопка на всех кадрах должна перезаряжаться.
    else if (j.s === 'held') { await press(0); await step(0.8); const s = await pad(); say(!/^inset\(0(px|%)/.test(s.clip), `${j.s} ${j.a}: кнопка перезаряжается (${s.clip})`); await film('mine', () => p.evaluate((n) => globalThis.karpaty.fake.held(n), j.fx), T); }
    else { await press(1); await step(0.9); await film('answer', () => press(0), T); }
    console.log(`${j.s} ${j.a}+${j.b}${j.fx ? ` fx ${j.fx}` : ''}: вызовы ${base[0]} → ${top[0]}, треугольники ${base[1]} → ${top[1]}`); await p.evaluate(() => globalThis.karpaty.fake.clear()); await step(1.5);
  }
}
if (jobs.length) { const l = await late(p); for (const e of l.programs) say(false, `шейдер собрался после загрузки: ${e.name} на ${e.step || 'расстановке'}`); say(!l.textures.some((t) => t.kpx >= 16), `новых текстур после загрузки ${l.textures.filter((t) => t.kpx >= 16).length}`); }
for (const e of p.errors) say(false, `консоль: ${e}`); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
