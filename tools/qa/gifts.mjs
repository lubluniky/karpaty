// Вещи попутчиков кадр за кадром, часы стоят: node tools/qa/gifts.mjs <сцена> [--who 1] [--mate 2] [--spot wagon] [--size 1194x834] [--q high] [--out out/gifts]
// --gpu — на видеокарте Mini из готового dist, по одному, под общим замком с tools/shot.mjs. Без него рисует процессор: годится для проверок, не для картинки.
// gift — вещь кадр за кадром с двух мест: сам нажал и смотрю на второго; pair — второй нажал, я ответил. --n 3 ставит чужих.
// night --fx 23 — ночное событие на ближайшей вещи; held --fx 6 — защита сработала.
// button — кнопка: покой, нажата, половина, готова, «ответь», отказ, левша, клавиши. Заодно считает поломки, код 1, если кнопка ведёт себя не так.
import { late, watchLate } from './late.mjs';
import { launch, openFrozen, serve } from './page.mjs';
import { What } from '../../client/src/net/proto.gen.ts';
import { mkdirSync, readdirSync, readFileSync, rmdirSync } from 'node:fs';
const [scene = 'button', ...rest] = process.argv.slice(2), flag = (n, d) => { const i = rest.indexOf(`--${n}`); return i < 0 ? d : rest[i + 1]; };
const who = +flag('who', 1), mate = +flag('mate', 2), spot = flag('spot', 'wagon'), size = flag('size', '1194x834'), q = flag('q', 'high'), dir = flag('out', 'out/gifts'); mkdirSync(dir, { recursive: true });
const gpu = rest.includes('--gpu'), lock = '/tmp/karpaty-gpu.lock', first = () => { try { return readdirSync('/tmp/karpaty-gpu.first').length > 0; } catch { return false; } }; /* зритель впереди всех */ let mine = false; process.on('exit', () => { if (mine) rmdirSync(lock); }); for (const k of ['SIGINT', 'SIGTERM']) process.on(k, () => process.exit(130));
if (gpu) for (let i = 0; !mine; i++) { try { if (first()) throw 0; mkdirSync(lock); mine = true; } catch { if (i > 3000) { console.error('видеокарта занята, замок', lock); process.exit(3); } await new Promise((r) => setTimeout(r, 200)); } }
const srv = await serve(), b = gpu ? await (await import('playwright-core')).chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }) : await launch(); let bad = 0; const say = (ok, w) => { console.log(ok ? 'да ' : 'НЕТ', w); if (!ok) bad++; };
const page = `sandbox/ability.html?bare=1&who=${who}&mate=${mate}&spot=${spot}&n=${flag('n', 0)}&calm=1&q=${q}`, seen = { newContext: async (o) => { const c = await b.newContext(o); await c.addInitScript(watchLate); return c; } }, p = await openFrozen(seen, srv.url, { page }, { size, dpr: 1, touch: scene !== 'keys' });
/** Без видеокарты кадр стоит полсекунды: рисуем только последние шесть перед снимком, остальные идут вхолостую. */
const step = (s) => p.evaluate(([n, idle]) => {
  if (!idle || n <= 6) return globalThis.karpatyStep(n); const g = WebGL2RenderingContext.prototype, names = ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'drawRangeElements'], real = names.map((k) => g[k]);
  for (const k of names) g[k] = () => {}; try { globalThis.karpatyStep(n - 6); } finally { names.forEach((k, i) => { g[k] = real[i]; }); } globalThis.karpatyStep(6);
}, [Math.round(s * 60), !gpu]), snap = (n) => p.screenshot({ path: `${dir}/${scene}-${who}${mate}-${spot}-${size}-${n}.png`, timeout: 180000 });
const press = (side) => p.evaluate((s) => (s ? globalThis.karpaty.fake.press(1) : globalThis.karpaty.game.ability.tap()), side), pad = () => p.evaluate(() => { const e = document.querySelector('.pad-ability'), r = e.getBoundingClientRect(), c = `«${e.querySelector('i').textContent}» с, силуэт ${getComputedStyle(e.querySelector('.ic')).opacity}`; return { on: getComputedStyle(e).display !== 'none', cls: e.className, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), clip: c, note: document.querySelector('.note.on')?.textContent ?? '', name: e.querySelector('b').textContent }; });
/** Кнопки не налезают друг на друга и целиком на экране. */
const apart = () => p.evaluate(() => { const c = [...document.querySelectorAll('.pad')].filter((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width).map((e) => { const r = e.getBoundingClientRect(); return { n: e.dataset.act, x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 }; }), out = []; for (let i = 0; i < c.length; i++) { if (c[i].x - c[i].r < 0 || c[i].x + c[i].r > innerWidth || c[i].y - c[i].r < 0 || c[i].y + c[i].r > innerHeight) out.push(`${c[i].n} за краем`); for (let j = 0; j < i; j++) if (Math.hypot(c[i].x - c[j].x, c[i].y - c[j].y) < c[i].r + c[j].r) out.push(`${c[i].n} на ${c[j].n}`); } return out; });
await step(1.5);
// На занятой машине загрузка дольше: снимаем, когда её экран ушёл, а не через полторы секунды.
for (const end = Date.now() + +(process.env.LOAD_MS ?? 90000); await p.evaluate(() => document.querySelector('.load')?.checkVisibility({ opacityProperty: true, visibilityProperty: true })); ) { if (Date.now() > end) { say(false, 'экран загрузки не ушёл за 90 с'); process.exit(1); } await new Promise((r) => setTimeout(r, 200)); await step(0.1); }
if (scene === 'button' || scene === 'keys') {
  let s = await pad(); say(s.on, `кнопка есть: ${JSON.stringify(s)}`); if (scene === 'button') { const a = await apart(); say(!a.length, `кнопки врозь ${a.join(', ')}`); } await snap('1-ready');
  await press(0); await step(1 / 60); s = await pad(); say(/empty/.test(s.cls) && !/ no/.test(s.cls), `нажал, тот же кадр: ${s.clip}`); await step(0.4); await snap('2-pressed');
  await press(0); await step(0.1); s = await pad(); say(/\bno\b/.test(s.cls) && s.note !== '', `рано: ${s.cls}, «${s.note}»`); await snap('3-denied');
  const cool = await p.evaluate(() => globalThis.karpaty.net.state.self.coolMax / 10); await step(cool * 0.4); s = await pad(); say(/empty/.test(s.cls) && /«[1-9]\d*» с, силуэт 0\.2/.test(s.clip), `набирается, видно сколько: ${s.clip}`); await snap('4-half');
  await step(cool * 0.6 - 0.3); s = await pad(); say(!/empty/.test(s.cls) && /ready/.test(s.cls) && /«»/.test(s.clip), `готова: ${s.cls}, ${s.clip}`); await snap('5-again');
  await press(1); await step(0.3); s = await pad(); say(/asks/.test(s.cls), `второй нажал: ${s.cls}`); const hoop = await p.evaluate(() => { const b = document.querySelector('.pad-ability'), a = b.getBoundingClientRect(), r = b.lastElementChild.getBoundingClientRect(); return [r.x + r.width / 2 - a.x - a.width / 2, r.y + r.height / 2 - a.y - a.height / 2, r.width - a.width].map(Math.round); }); say(Math.abs(hoop[0]) < 3 && Math.abs(hoop[1]) < 3 && Math.abs(hoop[2]) < 6, `обводка по краю кнопки: сдвиг ${hoop[0]}, ${hoop[1]}, шире на ${hoop[2]}`); await p.waitForTimeout(400); await snap('6-answer'); await step(5); s = await pad(); say(!/asks/.test(s.cls), `окно закрылось: ${s.cls}`);
  await p.evaluate(() => { globalThis.karpaty.net.state.self.effects |= 128; }); await step(0.1); s = await pad(); say(!s.on, 'правила вещей не дают: кнопки нет'); await p.evaluate(() => { globalThis.karpaty.net.state.self.effects &= ~128; }); await step(0.1); s = await pad(); say(s.on, 'тихий час кончился: кнопка на месте');
  await p.evaluate(() => { for (const m of globalThis.karpaty.net.state.mates) m.who = 0; }); await step(0.1); // без письма mates: на него помощник входа выбрал бы снова
  s = await pad(); say(!s.on, 'не выбран: кнопки нет');
  if (scene === 'button') { await p.evaluate((w) => { globalThis.karpaty.fake.choose(w[0], w[1]); document.getElementById('ui').classList.add('lefty'); }, [who, mate]); await step(0.2); const a = await apart(); s = await pad(); say(s.x < 100 && !a.length, `левша: x ${s.x} ${a.join(', ')}`); await snap('7-lefty'); }
}
// near — друг достал вещь, а ответить нельзя или он за спиной: знак «почти», «подойди ближе», отсвет с его стороны, приглашение, подсказка поверх.
if (scene === 'near') {
  const car = spot !== 'forest', F = car ? 2 : 0, o = car ? { x: 0, z: -1.2 } : await p.evaluate(() => { const h = globalThis.karpaty.game.hero; return { x: h.at.x, z: h.at.z }; });
  const put = (who, x, z, yaw) => p.evaluate((a) => globalThis.karpaty.fake.stand(...a), [who, F, o.x + x, o.z + z, yaw]), calm = async () => { await p.evaluate((w) => { globalThis.karpaty.fake.free = true; globalThis.karpaty.fake.choose(...w); }, [who, mate]); await step(6); };
  const look = () => p.evaluate(() => { const b = document.querySelector('.pad-ability'), e = document.querySelector('.gift-edge'), c = getComputedStyle(b.querySelector('b')); return { asks: b.classList.contains('asks'), almost: b.classList.contains('almost'), word: +c.opacity > 0.5 ? b.querySelector('b').textContent : '', sec: b.querySelector('i').textContent, edge: e?.classList.contains('on') ? e.classList.contains('right') ? 'справа' : 'слева' : '', ...(() => { const h = globalThis.karpaty.game.hero, m = globalThis.karpaty.game.beings.mate; return { yaw: +h.wyaw.toFixed(2), dx: +(m.x - h.at.x).toFixed(2), dz: +(m.z - h.at.z).toFixed(2) }; })() }; });
  const gaze = (yaw) => p.evaluate((y) => { const h = globalThis.karpaty.game.hero; h.yaw += y - h.wyaw; h.pitch = 0; }, yaw); // stand на том же месте взгляда не меняет
  const told = (f, ok, w) => say(ok, `${w}: ${JSON.stringify(f)}`);
  await put(0, 0, 0, 0); await step(0.3); await gaze(0); // смотрю вдоль +z, левая рука на +x
  if (!car) for (const [x, z, w] of [[5, 0, 'слева'], [-5, 0, 'справа'], [-1, -5, 'справа'], [-3, -4, 'справа'], [3, -4, 'слева']]) { await put(1, x, z, 0); await calm(); await press(1); await step(0.6); const f = await look(); told(f, f.edge === w && f.asks, `друг в 5 м ${w}, моя вещь готова`); await snap(`side-${x}_${z}`); if (z) { await gaze(Math.atan2(x, z)); await step(0.6); const t = await look(); told(t, !t.edge, 'повернулся к нему: отсвет погас'); await gaze(0); } }
  await put(1, 0.4, car ? 4 : 5, Math.PI); await calm(); await p.evaluate(() => { globalThis.karpaty.fake.free = false; }); await press(0); await step(5.4); await press(1); await step(0.45); let f = await look(); told(f, f.almost && !f.asks && !f.edge && /^[1-9]\d*$/.test(f.sec), 'друг передо мной, моя стынет: кольцо «почти» без зова, на кнопке секунды'); await snap('cool');
  // Подсказка живёт не дольше своего окна: уходит со связкой и с закрытием окна, а из очереди после связки не выскакивает.
  const hint = (k) => p.evaluate(([n, key]) => globalThis.karpaty.net.emit(n, { key }), [What.toast, k]), note = () => p.evaluate(() => document.querySelector('.note.on')?.textContent ?? '');
  await put(1, 0.4, 4, Math.PI);
  for (const k of ['hint.ability_first', 'hint.ability_pair']) { await calm(); await press(1); await hint(k); await step(0.4); const a = await note(); await press(0); await step(0.3); say(a && !(await note()), `${k}: была «${a}», со связкой ушла: «${await note()}»`); if (k === 'hint.ability_first') await snap('combo-clean');
    await calm(); await press(1); await step(3.6); await hint(k); await step(0.4); const b = await note(); await step(1.4); say(b && !(await note()), `${k}: была «${b}», окно закрылось — ушла: «${await note()}»`); }
  // Очередь: пока звучит реплика, подсказка ждёт. Без связки она выходит после реплики, со связкой — уже никогда.
  const talk = () => p.evaluate((n) => globalThis.karpaty.net.emit(n, { key: 'scene.ch1.call.1', n: 15 }), What.radio), queue = async (pair) => { await calm(); await press(1); await talk(); await step(0.1); await hint('hint.ability_first'); await step(0.3); const held = !(await note()); if (pair) await press(0); let out = ''; for (let i = 0; i < 6; i++) { await step(0.5); out ||= await note(); } return { held, out }; };
  const alone = await queue(false), both = await queue(true); say(alone.held && alone.out, `очередь без связки: ждала реплику, потом вышла: ${JSON.stringify(alone)}`); say(both.held && !both.out, `очередь со связкой: ждала и не вышла: ${JSON.stringify(both)}`);
  if (!car) {
    await put(1, 0.6, 14, Math.PI); await calm(); await press(1); await step(0.45); f = await look(); told(f, f.almost && !f.asks && f.word.length > 3, 'друг в 14 м, моя готова: «подойди ближе»'); await snap('closer');
    const near = f.word; await p.evaluate((n) => globalThis.karpaty.net.emit(n, { key: 'hint.ability_pair' }), What.toast); await step(0.4); const lap = await p.evaluate(() => { const r = (q) => { const e = document.querySelector(q); if (!e) return null; const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); }, a = r('.note.on'), b = r('.pad-ability b'), c = r('.pad-ability'); return { note: a, word: b, pad: c, text: document.querySelector('.note.on')?.textContent, hit: !a || [b, c].some((q) => a[0] < q[2] && q[0] < a[2] && a[1] < q[3] && q[1] < a[3]) }; }); told(lap, !lap.hit, 'подсказка и слово на кнопке врозь'); await snap('closer-hint');
    await put(1, 0.4, 5, Math.PI); await step(0.5); f = await look(); told(f, f.asks && !f.almost && f.word.length > 3 && f.word !== near, 'подошёл, пока окно открыто: приглашение со словом'); await snap('asks');
    await put(1, 0.6, 40, Math.PI); await calm(); await press(1); await step(0.45); f = await look(); told(f, !f.almost && !f.edge && !f.asks, 'друг в 40 м: тихо');
  } else { await put(1, 0.3, -3.4, 0); await calm(); await press(1); await step(0.6); f = await look(); told(f, !!f.edge && f.asks, 'в вагоне за спиной: отсвет и приглашение'); await snap('behind'); }
}
// duo — все пятнадцать связок: пока связка длится, на кнопке обе вещи, её имя и убывающее кольцо; кончилась — обычный откат. --pairs 1,15 — только эти. Кадры: начало, середина, конец.
if (scene === 'duo') {
  const { pairs } = JSON.parse(readFileSync('data/heroes.json', 'utf8')), names = JSON.parse(readFileSync('data/i18n/uk/heroes.json', 'utf8')), some = flag('pairs', '').split(',').filter(Boolean).map(Number), car = spot !== 'forest', F = car ? 2 : 0;
  const o = car ? { x: 0, z: -1.2 } : await p.evaluate(() => { const h = globalThis.karpaty.game.hero; return { x: h.at.x, z: h.at.z }; });
  const look = () => p.evaluate(() => { const b = document.querySelector('.pad-ability'), w = b.querySelector('b'), two = b.querySelector('.ic2'); return { duo: b.classList.contains('duo'), word: +getComputedStyle(w).opacity > 0.5 ? w.textContent : '', ring: +getComputedStyle(b.querySelector('.gift-ring')).opacity > 0.2 ? Math.round(100 - parseFloat(b.style.getPropertyValue('--w'))) : 0, two: !!two && +getComputedStyle(two).opacity > 0.2, sec: b.querySelector('i').textContent }; });
  const told = (f, ok, w) => say(ok, `${w}: ${JSON.stringify(f)}`);
  for (const d of pairs) {
    if (some.length && !some.includes(d.id)) continue; const [a, m] = d.id % 2 ? [d.a, d.b] : [d.b, d.a], name = names[`pair.${d.id}.name`], cut = (n) => p.screenshot({ path: `${dir}/duo-${String(d.id).padStart(2, '0')}-${spot}-${size}-${n}.png`, timeout: 180000 });
    await p.evaluate((w) => { globalThis.karpaty.fake.free = false; globalThis.karpaty.fake.choose(...w); }, [a, m]); await p.evaluate((l) => { for (const q of l) globalThis.karpaty.fake.stand(...q); }, [[0, F, o.x, o.z, 0], [1, F, o.x + (car ? 0.12 : 0.8), o.z + 2.3, Math.PI + 0.25]]); await step(1.2);
    await press(1); await step(0.9); let f = await look(); told(f, !f.duo && !f.two, `связка ${d.id}: ещё не ответил`);
    await press(0); await step(0.8); f = await look(); told(f, f.duo && f.two && f.word === name && f.ring > 60 && !f.sec, `связка ${d.id}, начало`); await cut('1');
    await step(d.duration / 2 - 0.8); f = await look(); told(f, f.duo && f.two && f.word === name && Math.abs(f.ring - 50) < 6, `связка ${d.id}, середина`); await cut('2');
    await step(d.duration / 2 - 0.5); f = await look(); told(f, f.duo && f.word === name && f.ring < 25, `связка ${d.id}, вот-вот кончится`); await cut('3');
    await step(1.5); await p.waitForTimeout(700); /* уход вещи идёт по обычным часам */ f = await look(); told(f, !f.duo && !f.two && !f.ring && f.word !== name && +f.sec > 0, `связка ${d.id}, кончилась`); await cut('4');
    await p.evaluate(() => globalThis.karpaty.fake.clear()); await step(1.5);
  }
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
    const shot = async (n) => { const c = await cost(); top = [Math.max(top[0], c[0]), Math.max(top[1], c[1])]; await p.screenshot({ path: `${dir}/${j.s}-${j.a}${j.b}${j.fx ? `-fx${j.fx}` : ''}-${spot}-${size}-${n}.png`, timeout: 180000 }); }, film = async (name, go, times) => { let t = 0, away = false; // свистнул и отошёл: видно, что идут на место свиста, а не ко мне
      if (go) await go(); for (const k of times) { await step(k - t); t = k; if (!car && j.a === 2 && name !== 'mate' && k >= 0.6 && !away) { away = true; await at([[0, F, o.x + 1.6, o.z - 3.2, -0.35]]); await step(0.05); }
        if (j.s === 'pair' && j.a + j.b === 10 && j.a !== 5 && k >= 0.9 && !away) { away = true; /* луч увели, а свет остался */ await at([[0, F, o.x, o.z, 0.55]]); await step(0.1); } await shot(`${name}-${String(k).replace('.', '_')}`); } };
    await p.evaluate((w) => globalThis.karpaty.fake.choose(w[0], w[1]), [j.a, j.b]); await at([[0, F, o.x, o.z, 0], ...cast]); await p.evaluate((n) => { globalThis.karpatyLate.step = n; }, `${j.s} ${j.a}+${j.b}`); const kit = () => p.evaluate(() => globalThis.karpaty.engine.renderer.info.programs.length), had = await kit(); await step(1.2); const base = await cost(); top = base; await shot('before');
    if (j.s === 'gift') { if (only !== '1') { await film('mine', () => press(0), T); await p.evaluate((w) => globalThis.karpaty.fake.choose(w[0], w[1]), [j.a, j.b]); await at(cast); await step(3); } if (only !== '0') await film('mate', () => press(1), T); }
    else if (j.s === 'night') await film('mine', () => p.evaluate((n) => globalThis.karpaty.fake.night(n), j.fx), T);
    // Удар приходит после нажатия: сначала вещь, через 0,8 с — защита. Кнопка на всех кадрах должна перезаряжаться.
    else if (j.s === 'held') { await press(0); await step(0.8); const s = await pad(); say(!/^inset\(0(px|%)/.test(s.clip), `${j.s} ${j.a}: кнопка перезаряжается (${s.clip})`); await film('mine', () => p.evaluate((n) => globalThis.karpaty.fake.held(n), j.fx), T); }
    else { await press(1); await step(0.9); await film('answer', () => press(0), T); }
    console.log(`${j.s} ${j.a}+${j.b}${j.fx ? ` fx ${j.fx}` : ''}: вызовы ${base[0]} → ${top[0]}, треугольники ${base[1]} → ${top[1]}, на карте ${await p.evaluate(() => Math.round(globalThis.karpaty.engine.stats.mb))} МБ, шейдеров ${had} → ${await kit()}`); await p.evaluate(() => globalThis.karpaty.fake.clear()); await step(1.5);
  }
}
if (jobs.length) { const l = await late(p); for (const e of l.programs) say(false, `шейдер собрался после загрузки: ${e.name} на ${e.step || 'расстановке'}, ${e.t} с${e.near ? `, отличие ${e.near}` : `, такого ещё не было: ${e.key.slice(0, 160)}`}`); say(!l.textures.some((t) => t.kpx >= 16), `новых текстур после загрузки ${l.textures.filter((t) => t.kpx >= 16).length}`); }
for (const e of p.errors) if (e !== '404 /stats') /* хоста здесь нет */ say(false, `консоль: ${e}`); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
