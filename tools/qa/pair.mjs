// Бот-пара проходит главу на настоящем сервере: две страницы Хромиума, у каждой свой мозг (brain.js).
// Сервер и страницы идут в ногу: такт сервера, потом три кадра страниц. Поэтому игра быстрее жизни, а медленная машина ничего не ломает.
//   tools/qa/gpu.sh pair --run 'node tools/qa/pair.mjs'                    глава с начала; на каждом новом задании кладёт out/pair/save-<задание>.json
//   tools/qa/gpu.sh pair --run 'node tools/qa/pair.mjs --parts out/pair'   все отрезки сразу, каждый со своего сохранения до следующего задания
// --chapter 3 с какой главы начать; у главы свой мозг brain3.js, brain4.js, без него играет brain.js.
// --cap 1500 предел в секундах игры, --stall 240 сколько можно стоять без движения, --seed 7,8,9 несколько ночей сразу, --jobs 4, --only wood,ride.
// --hands: глазами чужого человека. Вход с билета настоящими нажатиями, вся глава только через видимые кнопки: первый клавишами 1194×834, вторая пальцем 912×420.
//   Снимок через 2,5 с после каждой новой цели, все слова с экрана по секундам в out/pair/<имя>-слова.txt. Код 1, если кнопка не появилась там, где ждали.
//   --same: оба оставляют куртку по умолчанию, вторую отказывают и она выбирается сама.
// --road 5: одна игра до конца этой главы, без остановок между главами; в начале каждой главы пишет память страниц и карты.
// --reload 120:0,400:1: на 120-й секунде игры обновить страницу первого, на 400-й второго, как это сделает человек. Код 1, если не вернулся сам, стал другим персонажем, потерял вещи или снова увидел экран выбора.
// --start файл: не с начала, а с этого сохранения. Конец каждой главы кладёт в out/pair/save-конец-N.json.
// --idle 60 вместе с --parts: никто ничего не делает, пишем, что игра подсказывает сама.
// --meek: второй герой не дерётся, его приходится поднимать. Код 1, если никто не упал или никого не подняли. Одному драться трудно: иная ночь так не проходится, это не поломка.
// --density 1.6 плотность экрана, --q mid качество: для замера видеопамяти айпада; числа кадра печатаются на каждом снимке. С --short и --heavy ещё и самые тяжёлые текстуры.
// --short 8 --seed 1,2,…: только старт, столько секунд игры и хватит. --pause 9: на третьей секунде страницы и такты молчат столько секунд жизни, как на перегруженной машине.
// --pick 1,4 --mode 2 вместе с --hands: не готовая пара, а настоящий экран выбора: кто кого берёт и «спокойно» (1) или «страшно» (2). --polite: на Mini держать общий замок карты и пропускать ходы слепого игрока; только одна ночь за раз.
// --poke "12:код;20:код": на такой секунде игры выполнить это на обеих страницах, например karpaty.game.sound.hear('hear.roof', () => {}).
// --film 4-8,11-15: в эти секунды игры писать на каждый такт ход поезда и угол взгляда относительно вагона в out/pair/<имя>-взгляд.tsv; с --frames 3 ещё и кадр каждые три такта.
//   Трогание и остановка поезда: --parts … --only depart --idle 20 --poke "4:karpaty.net.act({do:14,id:…,n:100})".
// --ear: записать звук обеих страниц, как его слышит игрок, в out/pair/<имя>-звук-0.wav и журнал .tsv: время, что прозвучало, громкость, метры. Разбор: python3 assets/audio/src/ear.py.
// Есть watch<глава>.js — раз в секунду игры он сверяет картинку с сервером, а в конце полного прохода говорит, чего так и не проверил.
// --hands --parts dir --only go_on: только конец главы и страница итогов: первый жмёт «Лишитися», второй «Вийти до квитка»; --swap наоборот, --leave выходят оба. Потом вышедшие садятся обратно.
// --pace 8: ночь идёт не быстрее, чем во столько раз. Каждый подъём записан из событий сервера: кто поднял и какие удары пришлись на обоих за 10 с; удар за первые 4 с после руки друга — беда.
// --oldping: страница напоминает о себе по настоящему таймеру, как у людей. В быстрой ночи тот, кого тащат, из-за этого молчит дольше двух секунд игры, и сервер считает его пропавшим. Только чтобы доказать это.
// --both: на каждом такте сверить, видят ли обе страницы одних и тех же чужих и там же (both.js).
// Код 1: глава не пройдена, застряли, ошибка в консоли, хост или сеть вышли за потолки GAME.md.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { grab, heavy, launch, openFrozen, stats, throttle } from './page.mjs';
import { ours } from './host.mjs';
import { watcher } from './alive.mjs';
import { Stand } from './stand.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const cap = Number(flag('cap', '1500')), stall = Number(flag('stall', '240')), seeds = flag('seed', '7').split(','), out = flag('out', 'out/pair'), parts = flag('parts'), only = flag('only')?.split(','), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });
const both = args.includes('--both'), hands = args.includes('--hands'), idle = Number(flag('idle', '0')), short = Number(flag('short', '0')), density = flag('density', '1'), quality = flag('q') ?? (hands || (idle && !args.includes('--ear')) ? 'high' : 'low'), film = (flag('film') ?? '').split(',').filter(Boolean).map((q) => q.split('-').map(Number)), frames = Number(flag('frames', '0'));
const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });

// Сервер тот же, подменён только источник тактов: ticker.go.txt (имя с .txt, чтобы Go не принял его за пакет).
const tmp = mkdtempSync(join(tmpdir(), 'pair-')), exe = join(tmp, 'host'), pkg = join(process.cwd(), 'server/internal/game'), loop = readFileSync(join(pkg, 'loop.go'), 'utf8'), swapped = loop.replace('time.NewTicker(time.Second / Rate)', 'newFilmTicker(time.Second / Rate)');
if (swapped === loop) { console.error('loop.go изменился: не нашёл тактов'); process.exit(1); }
copyFileSync(new URL('./ticker.go.txt', import.meta.url), join(tmp, 'ticker.go')); writeFileSync(join(tmp, 'loop.go'), swapped); 
// Страница с остановленными часами молчит, а хост отпускает молчащего через 7 с. На занятой карте загрузка дольше, и пара «уходила» до первого такта.
const door = join(process.cwd(), 'server/internal/host/host.go'), patient = readFileSync(door, 'utf8').replace(/var idle = \d+ \* time\.Second/, 'var idle = 600 * time.Second'); writeFileSync(join(tmp, 'host.go'), patient);
writeFileSync(join(tmp, 'o.json'), JSON.stringify({ Replace: { [door]: join(tmp, 'host.go'), [join(pkg, 'loop.go')]: join(tmp, 'loop.go'), [join(pkg, 'film_ticker.go')]: join(tmp, 'ticker.go') } }));
const built = spawnSync('go', ['build', '-overlay', join(tmp, 'o.json'), '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status !== 0) { console.error('хост не собрался', built.error ?? built.stderr); process.exit(1); }
const ear = args.includes('--ear') ? await import('../../assets/audio/src/ear.mjs') : null;
// Личный файл владельца не читаем никогда: свой, вымышленный, во временной папке, метку ищем там, где её быть не должно. --plain: файла нет, письмо по умолчанию.
const MARK = 'ВИГАДКА-7f3a', personal = join(tmp, 'personal.json'); writeFileSync(personal, JSON.stringify({ names: {}, letter: { text: [`Перший рядок вигаданого листа, ${MARK}.`, 'Другий рядок трохи довший, щоб було видно, як лягає текст на папір і де він переноситься.', 'Третій короткий.'], sign: 'Вигаданий підпис' }, photos: [{ file: 'a.webp', caption: `Підпис під вигаданим знімком, ${MARK}` }, { file: 'b.webp', caption: '' }], places: {}, radio: [] }), { mode: 0o600 }); mkdirSync(join(tmp, 'photos'), { recursive: true }); for (const [n, from] of [['a', 'dev-forest'], ['b', 'window-wide']]) copyFileSync(`assets/ui/${from}.webp`, join(tmp, 'photos', `${n}.webp`)); // снимки тоже вымышленные
const chapter = Number(flag('chapter', '1')), brain = readdirSync(new URL('.', import.meta.url)).filter((f) => /^brain\d*\.js$/.test(f)).map((f) => readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n'), guard = new URL(`./watch${chapter}.js`, import.meta.url), watch = existsSync(guard) ? readFileSync(guard, 'utf8') : '';
const pick = flag('pick')?.split(',').map(Number), lock = args.includes('--polite') ? new Stand() : null; const PACE = Number(flag('pace', '0')), START = chapter, road = Number(flag('road', '0')), start = flag('start');

/** В странице: сообщения сети ждут начала шага, рисование выключено, пока не нужен снимок. */
function pace() {
  const clock = performance.now.bind(performance); let mark = 0, ticks = 0; // настоящие часы: дальше страница живёт по игровым
  const Real = globalThis.WebSocket, P = (globalThis.pace = { heard: 0, bytes: 0, held: false }); let box = [], sock = null;
  globalThis.WebSocket = class extends Real { constructor(...a) { super(...a); sock = this; P.sent = performance.now(); P.quiet = 0; let f = null; Object.defineProperty(this, 'onmessage', { get: () => f, set: (g) => { f = g; } }); super.addEventListener('message', (e) => { P.heard++; P.bytes += e.data.byteLength ?? e.data.length; if (P.held) box.push(e.data); else f?.({ data: e.data }); }); } };
  // Вслепую холст пуст нарочно: сторож движка (sight.ts) на это время молчит, иначе он отберёт у страницы карту.
  P.blind = (on) => { const e = globalThis.karpaty.engine, r = e.renderer, g = e.sight; if (on && !P.draw) { P.draw = r.render; r.render = () => {}; if (g) g.look = () => false; } else if (!on && P.draw) { r.render = P.draw; P.draw = null; if (g) { delete g.look; g.empty = 0; } } };
  /** Всё, что сейчас можно прочесть на экране. */
  P.words = () => { const out = []; for (const e of document.querySelectorAll('#ui *')) { if (e.childElementCount || !e.textContent.trim() || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue; let o = 1; for (let q = e; q && q.id !== 'ui'; q = q.parentElement) o *= Number(getComputedStyle(q).opacity); const r = e.getBoundingClientRect(); if (o > 0.35 && r.width && r.right > 0 && r.bottom > 0 && r.x < innerWidth && r.y < innerHeight) out.push(e.textContent.trim()); } return out; };
  /** Что в сумке и что в руке, словами. */
  P.bag = () => { const s = globalThis.karpaty?.net.state, items = {}; if (!s) return null; for (const q of s.self.slots) if (q.n) items[s.items[q.item]] = (items[s.items[q.item]] ?? 0) + q.n; return { held: s.items[s.self.held] || '', items }; };
  // Молчащего две секунды сервер считает пропавшим. Страница напоминает о себе по таймеру браузера, а ночь идёт быстрее часов: напоминаем по игровым. Самая долгая тишина — P.quiet, с.
  const post = Real.prototype.send; Real.prototype.send = function (...a) { if (this === sock) { const q = (performance.now() - P.sent) / 1000; P.quiet = Math.max(P.quiet, q); if (globalThis.karpaty?.net?.state.led) P.mute = Math.max(P.mute ?? 0, q); P.sent = performance.now(); } return post.apply(this, a); }; let beat = 0;
  let was = 0, own = null, heard = null; P.got = []; P.acts = [];
  /** Удары, промахи, падения и подъёмы героев, как их прислал сервер: [такт, что, кто, кого, сила]. */
  const listen = () => { const n = globalThis.karpaty?.net; if (!n || heard === n) return; heard = n; const w = { 1: 'удар', 2: 'мимо', 15: 'упал', 16: 'встал' }; n.on('event', (e) => { if (w[e.what]) P.acts.push([beat, w[e.what], e.has & 1 ? e.src : 0, e.what === 15 ? e.src : e.has & 2 ? e.dst : 0, e.n]); }); };
  /** Дождаться ответа сервера на такт и прожить три кадра. */
  P.step = async (full) => {
    listen(); P.held = true; for (let k = 0; k < 60 && P.heard === was; k++) await new Promise((r) => setTimeout(r, 1)); was = P.heard;
    const a = box; box = []; for (const d of a) sock?.onmessage?.({ data: d }); globalThis.karpatyStep(3); if (++beat % 10 === 0 && !globalThis.oldPing) globalThis.karpaty?.net?.watch?.(); if (globalThis.karpaty?.net?.state.led) P.led = (P.led ?? 0) + 0.05;
    ticks++; { const c = clock(); if (!mark || c - mark > 2000) { mark = c; ticks = 0; } else if (c - mark >= 500) { P.fast = Math.max(P.fast ?? 0, ticks * 50 / (c - mark)); mark = c; ticks = 0; } } if (globalThis.karpatyEar) await globalThis.karpatyEar.step(0.05);
    // Инструмент только что взят: что было в руке и что в ней в тот же такт.
    const now = P.bag(); if (own && now) for (const k of ['axe', 'saw', 'crowbar', 'nailgun']) if (now.items[k] && !own.items[k]) P.got.push([k, own.held, now.held]); own = now; if (!full) return null;
    const s = globalThis.karpaty.net.state, h = globalThis.karpaty.game.hero, t = s.train;
    return { q: s.quests.map((q) => [q.id.replace(/^ch\d+\./, ''), q.step, q.n, q.done]), chapter: s.chapter, link: s.link, got: P.got.splice(0), beat, acts: P.acts.splice(0), id: s.me, bot: { ...globalThis.bot }, dawn: [...s.entities.values()].find((e) => e.typeName === 'dawn')?.state ?? -1, at: [h.frame, +h.x.toFixed(1), +h.z.toFixed(1)], hp: s.self.hp, words: globalThis.pace.words(), deed: globalThis.karpaty.game.reach.deed, foes: [...s.entities.values()].filter((e) => e.kind === 2).length, bytes: P.bytes, quiet: P.quiet, mute: P.mute ?? 0, led: P.led ?? 0, fast: P.fast ?? 0, train: { s: Math.round(t.s), v: +t.v.toFixed(1), p: Math.round(t.pressure), fire: Math.round(t.fire) } };
  };
}

/** Вход: билет, куртка, имя, экран яркости — настоящей мышью и пальцем. Часы стоят, поэтому после каждого нажатия шагаем сами. */
async function enter(two, name, say, bad) {
  const step = (p, n) => p.evaluate(async (n) => { for (let i = 0; i < n; i++) { globalThis.karpatyStep(1); if (i % 10 === 0) await new Promise((r) => setTimeout(r, 0)); } }, n), snap = (p, i, tag) => p.screenshot({ path: `${out}/${name}-0${tag}-${i}.jpg`, quality: 88 });
  await Promise.all(two.map(async (p, i) => {
    const press = async (l) => { if (i) await l.tap(); else await l.click(); await step(p, 20); }; await step(p, 30); await snap(p, i, '1-билет');
    if (i && !args.includes('--same')) await press(p.locator('.tk-jackets label').nth(1)); if (i && args.includes('--same')) while (!(await two[0].evaluate(() => globalThis.karpaty.game.placed))) await sleep(200); await press(p.locator('.tk-name')); await p.keyboard.type(i ? 'Друга' : 'Перший'); await step(p, 10); await snap(p, i, '2-имя'); await press(p.locator('form button.go')); await snap(p, i, '3-яркость');
    const bright = p.locator('.brightbar button.go'); if (await bright.count()) await press(bright); else bad.push(`${i ? 'палец' : 'клавиши'}: экрана яркости не было`);
    if (i && args.includes('--same')) { // Оба оставили куртку по умолчанию: что увидит второй и как выберется.
      for (let k = 0; k < 40; k++) { await step(p, 6); await sleep(50); } await snap(p, i, '3а-куртка-занята'); say(`палец видит: ${(await p.evaluate(() => globalThis.pace.words())).join(' | ')}`);
      const b = p.locator('.link button.go'); if (!(await b.count()) || !(await b.isVisible())) throw new Error('палец: куртка занята, а выхода нет'); await b.tap().catch(() => {}); await p.waitForTimeout(500); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000, polling: 50 }); await step(p, 20); await snap(p, i, '3б-снова-билет'); await press(p.locator('form button.go'));
    }
    if (pick) { // экран выбора по-настоящему: мышью и пальцем
      const z = p.locator('.cz-zone').nth(pick[i] - 1); let up = 0; for (let k = 0; k < 400 && up < 14; k++) { up = await p.evaluate(() => { const c = document.querySelector('.choose'); return !!c && !c.hidden && c.classList.contains('lit'); }) ? up + 1 : 0; await step(p, 6); await sleep(up ? 150 : 40); } /* экран проявляется из темноты по живым часам */ const m = p.locator('.cz-mode label').nth(Number(flag('mode', '1')) - 1); if (!i) await press(m); const go = p.locator('.cz-deeds .go'); await press(z); for (let k = 0; k < 20 && !(await go.isVisible()); k++) { await step(p, 6); await sleep(100); } await snap(p, i, '3в-выбор'); await press(go); await step(p, 40); await snap(p, i, '3г-взял');
    }
    for (let k = 0; k < 400 && !(await p.evaluate(() => globalThis.karpaty.game.placed)); k++) { await step(p, 3); await sleep(20); } if (!(await p.evaluate(() => globalThis.karpaty.game.placed))) throw new Error(`${i ? 'палец' : 'клавиши'}: после билета в вагон не попали`);
    await step(p, 40); await snap(p, i, '4-вагон');
    if (pick) return; // экран выбора уйдёт только с тактами сервера, а они начнутся позже: место пробуждения и взгляд смотрит проход без --pick
    { // взгляд ещё не трогали; герой просыпается и сам опускает глаза, даём ему три секунды. Видна ли первая вещь прямо с места пробуждения
      await step(p, 180); await snap(p, i, '5-проснулся'); const t = i ? 'ticket_right' : 'ticket_left', v = await visible(p, t).catch((e) => ({ px: 0, noise: 0, lit: 0, all: 1, why: String(e).slice(0, 120) })); say(`с места пробуждения ${t}: ${v ? `${v.px} точек` : 'вещи нет в игре'}`); if (chapter === 1 && (!v || v.px - v.noise < v.all * SEEN)) bad.push(`${i ? 'палец' : 'клавиши'}: проснулся, а ${t} в кадре нет`); }
    // Взгляд настоящей мышью и пальцем: куда-то повернулись?
    const yaw = () => p.evaluate(() => globalThis.karpaty.game.hero.yaw), was = await yaw();
    if (i) { const c = await p.context().newCDPSession(p), t = (type, x) => c.send('Input.dispatchTouchEvent', { type, touchPoints: x === null ? [] : [{ id: 1, x, y: 200 }] }); await t('touchStart', 600); for (let x = 600; x < 700; x += 20) { await t('touchMove', x); await step(p, 1); } await t('touchEnd', null); }
    else { await p.mouse.click(600, 300); await step(p, 5); for (let x = 600; x < 700; x += 20) { await p.mouse.move(x, 300); await step(p, 1); } }
    await step(p, 5); const d = (await yaw()) - was; say(`${i ? 'палец' : 'мышь'}: взгляд повернулся на ${(d * 57.3).toFixed(0)}°`); if (Math.abs(d) < 0.02) bad.push(`${i ? 'палец' : 'мышь'}: взгляд не повернулся`);
  }));
}

/** Побочные задания: глава кончается и без них. */
const SIDE = new Set(readdirSync('data/chapters').filter((f) => /^ch\d+\.json$/.test(f)).flatMap((f) => (JSON.parse(readFileSync(`data/chapters/${f}`, 'utf8')).quests ?? []).filter((q) => q.side && f !== 'ch5.json').map((q) => `${/\d+/.exec(f)[0]}.${q.id}`)));
/** Следующая глава готова: черновик сервер сам не включает. */
const ready = (n) => { const f = `data/chapters/ch${n}.json`; return existsSync(f) && !JSON.parse(readFileSync(f, 'utf8')).draft; };

/** Перед снимком двадцать живых кадров: дальний огонь (art/beacon.ts) ждёт ответа карты и разгорается не сразу, за два кадра его не видно. */
const wake = (p) => p.evaluate(async () => { globalThis.pace.blind(false); globalThis.karpatyStep(2); for (let k = 0; k < 20; k++) { globalThis.karpaty.engine.frame(0); await new Promise((f) => setTimeout(f, 8)); } });
/** Обновить страницу i посреди игры. Сервер и второй экран живут дальше, мозг садится на место, счёт его дел сохраняется. */
async function refresh(two, i, beat, scripts, meek) {
  const p = two[i], look = () => p.evaluate(() => { const z = globalThis.karpaty, s = z.net.state, h = z.game.hero, m = s.mates.find((q) => q.id === s.me); return { who: m?.who, hero: m?.hero, bag: globalThis.pace.bag(), at: [h.frame, +h.x.toFixed(1), +h.z.toFixed(1)], hp: s.self.hp, ch: s.chapter }; });
  const was = await look(), bot = await p.evaluate(() => ({ ...globalThis.bot })), bad = []; let live = 0, asked = false, n = 0;
  await p.evaluate(() => sessionStorage.setItem('film.ago', String(Date.now() - Date.UTC(2026, 11, 27, 3, 33)))); await p.reload(); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000, polling: 50 });
  for (; n < 900 && live < 20; n++) { await fetch(`http://127.0.0.1:${beat}/tick`).catch(() => {}); await two[1 - i].evaluate(() => globalThis.pace.step(false)).catch(() => {}); await p.evaluate(() => globalThis.karpatyStep(3)); await sleep(20); const q = await p.evaluate(() => { const c = document.querySelector('.choose'); return { in: !!globalThis.karpaty?.game?.placed && globalThis.karpaty.net.state.link === 'open' && !globalThis.karpaty.game.beings.people.busy, choose: !!c && !c.hidden && c.classList.contains('lit') }; }); asked ||= q.choose; live = q.in ? live + 1 : 0; }
  if (live < 20) { bad.push(`после обновления за ${n / 20} с игры не вернулся: ${(await p.evaluate(() => globalThis.pace.words())).join(' | ').slice(0, 200)}`); return { bad, was, now: null, n, asked }; }
  const now = await look(), flat = (q) => JSON.stringify(Object.entries(q?.items ?? {}).sort()); if (asked) bad.push('после обновления снова спросили, кем играть'); if (now.who !== was.who || now.hero !== was.hero) bad.push(`после обновления стал другим: было ${was.who}, стало ${now.who}`); if (now.ch === was.ch && flat(now.bag) !== flat(was.bag)) bad.push(`после обновления сумка другая: было ${flat(was.bag)}, стало ${flat(now.bag)}`);
  for (const content of scripts) await p.addScriptTag({ content }); await p.evaluate(async ([first, meek, hands, old]) => { globalThis.pace.blind(true); await globalThis.startBrain(first, meek, hands); const { job, alive, error, peek, act, ...sum } = old; Object.assign(globalThis.bot, sum); }, [i === 0, meek, hands ? (i ? 'touch' : 'keys') : '', bot]);
  return { bad, was, now, n, asked };
}
async function play(name, from, stopAfter, seed) {
  const seenBy = { ticks: 0, foes: 0, bad: new Map(), kinds: new Map(), far: 0, near: 0, max: 0 };
  const say = (t) => console.log(`[${name}] ${t}`), bad = [], dir = mkdtempSync(join(tmp, 'g-')), save = join(dir, 'save.json'), [port, beat] = await Promise.all([free(), free()]); if (from) copyFileSync(from, save);
  const host = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', seed, '-personal', args.includes('--plain') ? '' : personal, ...(from ? [] : ['-new', '-chapter', String(START)])], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, FILM_TICK: String(beat), GOTRACEBACK: 'all' } }), held = throttle(), born = Date.now(); let log = ''; host.stdout.on('data', (b) => (log += b)); host.stderr.on('data', (b) => (log += b));
  const cpu = () => { try { const f = readFileSync(`/proc/${host.pid}/stat`, 'utf8').split(') ')[1].split(' '); return (Number(f[11]) + Number(f[12])) / 100; } catch { return 0; } };
  const base = `http://127.0.0.1:${port}/`, b = (await lock?.take(), await launch()), seen = []; let done = false, sec = 0, two = [];
  const eye = watcher(out, bad, say); // мир на экране у обоих при каждом снимке и раз в полминуты
  const back = []; let why = '', ending = 0, mark0 = 0, weigh = 0, tail = 0, peeks = 0, pause = Number(flag('pause', '0')); const eyed = new Set(), ended = [false, false]; const gone = [false, false], bags = [], shot = async (tag, i) => { const p = two[i]; if (gone[i]) { await p.screenshot({ path: `${out}/${name}-${tag}-${i}.jpg`, quality: 88 }).catch(() => {}); return; } { await wake(p); await p.screenshot({ path: `${out}/${name}-${tag}-${i}.jpg`, quality: 88 }).catch(() => {}); await eye(p, i ? 'палец' : 'клавиши', `${name}-${tag}`); { const m = await stats(p).catch(() => null); if (m) say(`числа ${tag}, ${i ? 'палец' : 'клавиши'}: вызовы ${m.calls}, треугольники ${Math.round(m.tris / 1000)} тыс., видеопамять ${m.mb} МБ`); } await p.evaluate(() => globalThis.pace.blind(true)); } }, shots = async (tag) => { for (const i of two.keys()) await shot(tag, i); };
  try {
    await ours(host, port);
    const sizes = ['1194x834', '912x420'], ctx = await Promise.all(sizes.map((s) => { const [width, height] = s.split('x').map(Number); return b.newContext({ viewport: { width, height } }); })); b.karpaty = {}; for (const [i, c] of ctx.entries()) { await c.addInitScript(pace); if (!args.includes('--nograb')) await c.addInitScript(grab); if (args.includes('--oldping')) await c.addInitScript(() => { globalThis.oldPing = true; }); if (ear) await ear.hook(c); b.karpaty[`${sizes[i]}@1false`] = c; }
    if (hands || idle) { await ctx[1].close(); ctx[1] = await b.newContext({ viewport: { width: 912, height: 420 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await ctx[1].addInitScript(pace); if (args.includes('--oldping')) await ctx[1].addInitScript(() => { globalThis.oldPing = true; }); if (ear) await ear.hook(ctx[1]); b.karpaty[`${sizes[1]}@1true`] = ctx[1]; }
    const front = hands && !from; two = await Promise.all(sizes.map((size, i) => openFrozen(b, base, { page: front ? `index.html?q=${quality}&dpr=${density}${pick ? '' : '&who=3'}` : `index.html?auto=1&hero=${i}&name=${i ? 'Друга' : 'Перший'}&q=${quality}&dpr=${density}` }, { size, touch: !!(hands || idle) && i === 1, lit: !front })));
    // Страница посреди прохода обновилась сама — пишем, что она об этом сказала: иначе видно только «контекст пропал».
    for (const [i, p] of two.entries()) { const who = i ? 'палец' : 'клавиши'; p.on('console', (m) => { if (/^(картинка сломалась|сеть:)|context lost/i.test(m.text())) say(`${sec} с, ${who}: ${m.text().slice(0, 300)}`); }); p.on('framenavigated', (q) => { if (q === p.mainFrame()) say(`${sec} с, ${who}: страница открыта заново`); }); p.on('crash', () => say(`${sec} с, ${who}: вкладка упала`)); }
    for (const p of two) { p.said = []; p.on('console', (m) => { if (m.text().includes(MARK)) p.said.push(m.text()); }); }
    if (front) await enter(two, name, say, bad);
    if (both) for (const p of two) await p.addScriptTag({ content: readFileSync(new URL('./both.js', import.meta.url), 'utf8') });
    await Promise.all(two.map(async (p, i) => { await p.evaluate((n) => { globalThis.night = n; }, Number(seed)); await p.addScriptTag({ content: brain }); if (watch) await p.addScriptTag({ content: watch }); await p.evaluate(async ([first, meek, hands, idle]) => { globalThis.pace.blind(true); if (idle) return; await globalThis.startBrain(first, meek, hands); }, [i === 0, i === 1 && args.includes('--meek'), hands ? (i ? 'touch' : 'keys') : '', idle]); }));
    const gaze = []; const t0 = Date.now(); let home = 0, home0 = 0, step1 = '', c0 = 0, b0 = 0, last = '', moved = 0, quest = '', keep = null, x = null, y = null, looks = []; const pokes = (flag('poke') ?? '').split(';').filter(Boolean).map((q) => { const i = q.indexOf(':'); return [Number(q.slice(0, i)), q.slice(i + 1)]; }); const told = [new Set(), new Set()], diary = [], proved = [new Set(), new Set()], must = watch ? await two[0].evaluate(() => globalThis.watchMust) : []; let act5 = '', dawn5 = 0;
    const reloads = (flag('reload') ?? '').split(',').filter(Boolean).map((q) => q.split(':').map(Number)); const acts = new Map(), ids = [0, 0]; let due = 0, rode = false, sat = 0;
    for (let n = 1; sec < cap; n++) {
      if (lock) { await lock.yield(); if (n % 200 === 0) { lock.lend(); await sleep(60); await lock.take(); } /* очередь соседям раз в 10 с игры */ } const full = n % 20 === 0; if (PACE) { while (performance.now() < due) await sleep(Math.max(0, due - performance.now())); due = performance.now() + 50 / PACE; }
      for (let k = 0; !(gone[0] && gone[1]); k++) { const beatOk = await fetch(`http://127.0.0.1:${beat}/tick`).then((r) => r.ok, (e) => { why = `${e.cause?.code ?? e.cause ?? e}`; return false; }); if (beatOk) break; if (host.exitCode !== null || host.signalCode || k > 20) {
          const links = await Promise.all(two.map((p) => p.evaluate(() => { const n = globalThis.karpaty.net; return `${n.state.link} ${n.state.reason}, сокет ${n.ws?.readyState ?? 'нет'}, скрыта ${document.hidden}, слышно ${Math.round(performance.now() - n.heard)} мс назад`; }).catch((e) => String(e).slice(0, 80)))), life = ((Date.now() - born) / 1000).toFixed(1), hold = held(), alive = host.exitCode === null;
          host.kill('SIGQUIT'); await sleep(700); const f = `${out}/${name}-host.txt`; writeFileSync(f, `секунда игры ${sec}, жизни ${life}, придержек ${hold}\nклавиши: ${links[0]}\nпалец: ${links[1]}\n\n${log}`);
          throw new Error(`сервер не делает такт на ${n}-м такте (${life} с жизни, ${why ? `зов: ${why}, ` : ''}хост ${alive ? 'жив' : `умер ${host.exitCode} ${host.signalCode ?? ''}`}, придержек ${hold}); связь: ${links.join(' / ')}; стеки ${f}`);
        } }
      const r = await Promise.all(two.map((p, i) => (gone[i] ? [x, y][i] : p.evaluate((f) => globalThis.pace.step(f), full))));
      if (both) await pairSees(two, n / 20, say, seenBy, gone);
      if (film.some(([a, z]) => n / 20 >= a && n / 20 < z)) { const v = await Promise.all(two.map((p) => p.evaluate(look))); gaze.push([(n / 20).toFixed(2), v[0][0], v[0][1], v[1][1]].join('\t')); if (frames && n % frames === 0) await shots(`кадр-${(n / 20).toFixed(2)}`); }
      if (!full) continue;
      [x, y] = r; sec = n / 20; if (sec === 1) { c0 = cpu(); b0 = x.bytes + y.bytes; }
      for (const [i, r] of [x, y].entries()) if (!gone[i]) { ids[i] = r.id; for (const [b, what, src, dst, k] of r.acts.splice(0)) { const at = +(sec - (r.beat - b) / 20).toFixed(2), key = `${what} ${src} ${dst} ${Math.round(at * 5)}`; if (!acts.has(key) && !acts.has(`${what} ${src} ${dst} ${Math.round(at * 5) - 1}`)) acts.set(key, { at, what, src, dst, k }); } }
      if (watch && x.chapter === chapter) for (const [i, p] of two.entries()) { if (gone[i]) continue; const v = await p.evaluate(() => globalThis.watch()); for (const q of v.ok) proved[i].add(q); for (const q of v.bad) { const t = `${i ? 'палец' : 'клавиши'}: ${q}`; if (!bad.includes(t)) { bad.push(t); say(`${sec} с БЕДА ${t}`); } } }
      for (const [i, r] of [x, y].entries()) { const now = new Set(r.words), fresh = r.words.filter((w) => !told[i].has(w)); told[i] = now; if (tail && r.words.some((w) => /Лишитися в поїзді|Наступна зупинка|^Виходимо разом/.test(w))) ended[i] = true; if (fresh.length) diary.push(`${String(sec).padStart(4)} с  ${i ? 'палец  ' : 'клавиши'}  ${fresh.join(' | ')}`); }
      for (const [i, r] of [x, y].entries()) for (const [k, had, has] of r.got.splice(0)) { say(`${sec} с: ${i ? 'палец' : 'клавиши'} взял ${k}; в руке было «${had}», стало «${has}»`); if (has !== k && /^(|flashlight|lantern)$/.test(had)) bad.push(`${i ? 'палец' : 'клавиши'}: взял ${k}, а в руке «${has || 'пусто'}»`); }
      for (const [i, r] of [x, y].entries()) if (r.bot?.peek) { await shot(`жму-${String(++peeks).padStart(2, '0')}-${r.bot.peek}`, i); const v = await visible(two[i]).catch((e) => ({ name: String(e).slice(0, 120), px: 0, all: 1 })); if (v) { eyed.add(v.name); say(`видно ли ${v.name}: ${v.px} точек (${r.bot.peek}, ${i ? 'палец' : 'клавиши'}, шум ${v.noise}, кадр ${Math.round(100 * v.lit / v.all)} %)${v.px ? '' : ` ${v.why}`}`); if (!v.lit) bad.push('проверка видимости: кадр пустой, выводов нет'); else if (v.px - v.noise < v.all * SEEN && !r.bot.peek.endsWith('attack')) bad.push(`${i ? 'палец' : 'клавиши'}: кнопка есть, а ${v.name} не видно (${r.bot.peek}, ${v.px} точек)`); } { const m = await stats(two[i]); say(`числа ${r.bot.peek}, ${i ? 'палец' : 'клавиши'}: вызовы ${m.calls}, треугольники ${Math.round(m.tris / 1000)} тыс., видеопамять ${m.mb} МБ`); } await two[i].evaluate(() => { globalThis.bot.peek = ''; }); }
      if (reloads[0] && !tail && sec >= reloads[0][0]) { const [, i] = reloads.shift(), who = i ? 'палец' : 'клавиши', r = await refresh(two, i, beat, watch ? [`globalThis.night = ${Number(seed)};`, brain, watch] : [`globalThis.night = ${Number(seed)};`, brain], i === 1 && args.includes('--meek')); say(`${sec} с: ${who} обновил страницу, вернулся через ${(r.n / 20).toFixed(1)} с игры; был ${JSON.stringify(r.was)}, стал ${JSON.stringify(r.now)}`); for (const t of r.bad) { bad.push(`${who}: ${t}`); say(`${sec} с БЕДА ${who}: ${t}`); } if (!r.now) break; moved = sec; looks.unshift({ tag: `обновил-${i}-${sec}`, at: sec }); continue; }
      while (pokes[0] && sec >= pokes[0][0]) { const [, js] = pokes.shift(); await Promise.all(two.map((p) => p.evaluate(js))); }
      if (looks[0] && sec >= looks[0].at) await shots(looks.shift().tag);
      if (tail && hands && sec === tail - 41) for (const [i, p] of two.entries()) { bags[i] = await p.evaluate(() => globalThis.pace.bag()); say(`${i ? 'палец' : 'клавиши'}: сумка до итогов ${JSON.stringify(bags[i])}`); }
      if (tail && hands && (sec === tail - 40 || sec === tail - 20)) for (const [i, p] of two.entries()) { if (gone[i]) continue; // страница итогов: каждый жмёт свою кнопку по-настоящему, потом оставшуюся
        const all = p.locator('.fin button:visible'), names = (await all.allTextContents()).map((t) => t.trim()), k = names.length > 1 && (args.includes('--leave') || i === (args.includes('--swap') ? 0 : 1)) ? 1 : 0, was = await p.evaluate(() => location.href); if (!names.length) { say(`${i ? 'палец' : 'клавиши'}, ${sec} с: кнопок на странице итогов нет`); continue; }
        if (k === 1) await p.evaluate(() => { const u = new URL(location.href); u.searchParams.delete('auto'); history.replaceState(null, '', u); }); // в отрезках адрес с auto=1: страница села бы сама и кнопку «Сісти в потяг» никто бы не проверил
        try { await (i ? all.nth(k).tap({ timeout: 3000 }) : all.nth(k).click({ timeout: 3000 })); } catch (e) { bad.push(`${i ? 'палец' : 'клавиши'}: кнопка итогов «${names[k]}» не нажалась: ${String(e).slice(0, 120)}`); continue; }
        ended[i] = true; // кнопку страницы конца нажали: страница была, даже если слова записать не успели
        await sleep(2500); gone[i] = await p.evaluate(() => !globalThis.pace?.step || !globalThis.karpaty?.game).catch(() => true); const now = await p.evaluate((gone) => ({ url: location.href, end: !!document.querySelector('.fin:not([hidden])'), link: globalThis.karpaty?.net.state.link ?? 'игры нет', words: gone ? document.body.innerText.replace(/\s*\n\s*/g, ' | ').slice(0, 260) : globalThis.pace.words().join(' | ').slice(0, 260) }), gone[i]).catch((e) => ({ why: String(e).slice(0, 100) })); say(`${i ? 'палец' : 'клавиши'}, ${sec} с: кнопки «${names.join('», «')}», нажал «${names[k]}» → ${now.url !== was ? `ушли на ${now.url}; ` : ''}${JSON.stringify(now)}`); await shot(`итог-${sec === tail - 40 ? 1 : 2}`, i).catch(() => {});
      }
      if (tail && sec === tail - 10) for (const [i, p] of two.entries()) if (gone[i]) { // вышедший садится обратно; часы страниц тут стоят, поэтому такты и кадры даём сами
        const go = p.locator('button:visible', { hasText: 'Сісти в потяг' }); await go.first()[i ? 'tap' : 'click']({ timeout: 20000 }).catch((e) => bad.push(`${i ? 'палец' : 'клавиши'}: обратно в поезд не нажалось: ${String(e).slice(0, 100)}`)); let in1 = false;
        for (let k = 0; k < 600 && !in1; k++) { await fetch(`http://127.0.0.1:${beat}/tick`).catch(() => {}); for (const [j, q] of two.entries()) if (j === i || gone[j]) await q.evaluate(() => globalThis.karpatyStep?.(3)).catch(() => {}); else await q.evaluate(() => globalThis.pace.step(false)).catch(() => {}); await sleep(30); in1 = await p.evaluate(() => !!globalThis.karpaty?.game?.placed && globalThis.karpaty.net.state.link === 'open').catch(() => false); }
        const now = await p.evaluate(() => { const z = globalThis.karpaty; return { chapter: z?.net.state.chapter, link: z?.net.state.link, frame: z?.game?.hero.frame, slots: z?.net.state.self.slots.filter((q) => q.n).length, words: document.body.innerText.replace(/\s*\n\s*/g, ' | ').slice(0, 260) }; }).catch((e) => ({ why: String(e).slice(0, 100) })); say(`${i ? 'палец' : 'клавиши'}: обратно в поезд ${in1 ? 'сел' : 'НЕ СЕЛ'} ${JSON.stringify(now)}`); if (!in1) bad.push(`${i ? 'палец' : 'клавиши'}: вышел к билету и не смог вернуться`); else { const b = await p.evaluate(() => globalThis.pace.bag()), flat = (q) => JSON.stringify(Object.entries(q?.items ?? {}).sort()), same = flat(b) === flat(bags[i]); say(`${i ? 'палец' : 'клавиши'}: сумка после возвращения ${same ? 'та же' : 'ДРУГАЯ'} ${JSON.stringify(b)}`); if (!same) bad.push(`${i ? 'палец' : 'клавиши'}: сумка после возвращения другая: было ${JSON.stringify(bags[i])}, стало ${JSON.stringify(b)}`); } await p.evaluate(() => globalThis.karpatyStep?.(60)).catch(() => {}); await p.screenshot({ path: `${out}/${name}-вернулся-${i}.jpg`, quality: 88 }).catch(() => {});
      }
      if (hands && x.bot?.act && x.bot.act !== act5) { act5 = x.bot.act; say(`${sec} с: акт ${act5}, поезд ${x.train.s} м`); for (const [k, t] of [['а', 1], ['б', 4], ['в', 9], ['г', 16]]) if (t < 9 || ['offer', 'tea', 'pairs', 'home', 'open'].includes(act5)) looks.push({ tag: `${String(seen.length).padStart(2, '0')}-${act5}-${k}`, at: sec + t }); looks.sort((a, b) => a.at - b.at); }
      if (hands && x.dawn >= dawn5 + 15) { dawn5 = x.dawn; looks.push({ tag: `рассвет-${String(dawn5).padStart(3, '0')}`, at: sec }); }
      const open = x.q.filter((q) => !q[3] && !SIDE.has(`${x.chapter}.${q[0]}`)), now = open.map((q) => q[0]).join('+') || 'ничего', mark = JSON.stringify([x.q, Math.floor(x.train.s / 30), Math.floor(x.train.p / 10)]);
      const part = open.map((q) => `${q[0]}${q[1]}`).join('+'); if (hands && part !== step1) { if (step1 && now === quest) looks.push({ tag: `шаг-${part}`, at: sec + 1 }); step1 = part; }
      if (now !== quest && !tail) {
        if (quest) { seen.push([quest, sec]); say(`${sec} с: ${quest} → ${now} (${Math.round((Date.now() - t0) / 1000)} с жизни)`); if (hands) looks.push({ tag: now, at: sec + 2 }); else await shots(now); if ((!from || start) && seed === seeds[0] && open.length) keep = { now, was: existsSync(save) ? statSync(save).mtimeMs : 0 }; if (stopAfter && !film.length && quest !== 'ничего' && !(hands && now === 'ничего')) { done = true; break; } }
        quest = now; if (idle) looks.push({ tag: `${now}-сразу`, at: sec + 3 });
      }
      if (keep && existsSync(save) && statSync(save).mtimeMs > keep.was) { copyFileSync(save, `${out}/save-${keep.now}.json`); keep = null; }
      if (pick && !rode && sec < 90) { rode = (await Promise.all(two.map((p) => p.evaluate(() => { const c = document.querySelector('.choose'); return !c || c.hidden; })))).every(Boolean); if (rode) say(`${sec} с: экран выбора закрылся у обоих`); if (rode) sat = sec + 2; } /* он уходит по живым часам, а игра здесь быстрее жизни */ if (sec === (pick ? rode ? sat : 90 : 5)) for (const [i, p] of two.entries()) { // мир едет и без персонажей, поэтому выбор проверяем отдельно
        const m = await p.evaluate(() => globalThis.karpaty.net.state.mates.map(({ hero, who, eye }) => ({ hero, who, eye }))); say(`${i ? 'палец' : 'клавиши'}: кто кого играет ${JSON.stringify(m)}, ночь ${await p.evaluate(() => globalThis.karpaty.net.state.world.mode)}`); if (pick && m.some((q) => q.who !== pick[q.hero])) bad.push(`${i ? 'палец' : 'клавиши'}: выбрали ${pick}, а едут ${JSON.stringify(m)}`); if (m.length < 2 || m.some((q) => !q.who || q.eye) || m[0].who === m[1].who) bad.push(`${i ? 'палец' : 'клавиши'}: персонаж не выбран: ${JSON.stringify(m)}`); }
      if (sec === 3 && pause) { await sleep(pause * 1000); pause = 0; }
      if (short && sec >= short) { await shots('коротко'); if (args.includes('--heavy')) say(`видеопамять по видам, МБ: ${JSON.stringify(await two[0].evaluate(() => { const v = globalThis.karpatyVram, m = (x) => +(x / 1048576).toFixed(1); return { текстуры: m(v.tex), геометрия: m(v.buf), буферы: m(v.rb) }; }))}`); if (args.includes('--heavy')) for (const [mb, what, who] of await heavy(two[0], 300)) say(`  ${String(mb).padStart(6)} МБ  ${what}  ${who}`); say(`${sec} с игры, такты идут; придержек ${held()}; ${eye.told()}`); return { name, bad: bad.filter((e) => /МИРА НЕТ|мир не снялся|персонаж не выбран/.test(e)), seen, done: true }; }
      if (idle && sec >= idle) { done = true; break; }
      home ||= x.chapter;
      for (const [i, r] of [x, y].entries()) { const k = r.bot?.places ?? 0, was = (back[i] ??= 0); if (k !== was) { back[i] = k; say(`${sec} с: ${i ? 'палец' : 'клавиши'}: сервер вернул на место, раз ${k - was}, @${r.at}, ${r.bot.job}`); } }
      if (weigh && sec >= weigh) { weigh = 0; for (const [i, p] of two.entries()) if (!gone[i]) { await p.evaluate(() => { globalThis.pace.blind(false); globalThis.karpatyStep(3); }); const m = await stats(p), q = await p.evaluate(() => { globalThis.pace.blind(true); const r = globalThis.karpaty.engine.renderer.info; globalThis.gc?.(); return { heap: Math.round((performance.memory?.usedJSHeapSize ?? 0) / 1048576), geo: r.memory.geometries, tex: r.memory.textures, prog: r.programs?.length, dom: document.querySelectorAll('*').length }; }); say(`память, глава ${x.chapter}, ${i ? 'палец' : 'клавиши'}, ${sec} с: видеопамять ${m.mb} МБ, вызовы ${m.calls}, треугольники ${Math.round(m.tris / 1000)} тыс., ${JSON.stringify(q)}`); } }
      if (road && !tail && x.chapter > home) { if (y.chapter <= home) continue; tail = 1; ending = home; ended.fill(true); } // сохранение с последней страницы: глава сменилась сразу
      if (road && tail && x.chapter > ending && y.chapter > ending) { // едем дальше той же игрой
        for (const [i, r] of [x, y].entries()) { if (!ended[i]) bad.push(`${i ? 'палец' : 'клавиши'}: последней страницы главы ${ending} не было`); say(`глава ${x.chapter}, ${i ? 'палец' : 'клавиши'}, ${sec} с: ${JSON.stringify(await two[i].evaluate(() => globalThis.pace.bag()))}, место ${r.at}, hp ${r.hp}, на экране: ${r.words.join(' | ').slice(0, 300)}`); ended[i] = false; }
        tail = 0; home = x.chapter; mark0 = seen.length; quest = ''; step1 = ''; moved = sec; weigh = sec + 15; looks = [1, 4, 9, 15].map((t) => ({ tag: `вход-${x.chapter}-${t}`, at: sec + t })); continue;
      }
      if (!home0) { home0 = 1; weigh = 15; }
      if (tail ? sec >= tail : x.chapter > home || seen.slice(mark0).some(([q]) => q !== 'ничего') && !open.length) {
        if (tail || !hands) { done = true; if (!tail) say(`${sec} с: глава пройдена`); else { for (const [i, r] of [x, y].entries()) if (r.chapter === ending && !ended[i]) bad.push(`${i ? 'палец' : 'клавиши'}: глава пройдена, а страницы конца за минуту нет`); say(x.chapter > ending ? `началась глава ${x.chapter}` : `страница конца ${ended.every(Boolean) ? 'есть' : 'НЕ у всех'}, следующая глава не началась: в данных она черновик или её нет`); if (x.chapter <= home && y.chapter <= home && ready(home + 1)) bad.push(`глава ${home} пройдена, а через минуту глава ${home + 1} не началась`); } break; }
        tail = sec + 62; ending = x.chapter; ended.fill(false); say(`${sec} с: глава пройдена (упирались ${x.bot.stuck ?? 0} и ${y.bot.stuck ?? 0}), смотрим конец ещё минуту`); for (let t = 6; t <= 60; t += 6) looks.push({ tag: `конец-${String(t).padStart(2, '0')}`, at: sec + t }); // Віра договаривает, потом страница конца, потом глава 2
      }
      if (mark !== last) { last = mark; moved = sec; } else if (sec - moved > stall) { bad.push(`застряли на ${now}: ${JSON.stringify(x)} ${JSON.stringify(y)}`); break; }
      if (sec % 30 === 0) for (const [i, p] of two.entries()) if (!gone[i]) { await wake(p); await eye(p, i ? 'палец' : 'клавиши', `${name}-${sec}с`); await p.evaluate(() => globalThis.pace.blind(true)); }
      if (sec % 30 === 0) say(`${sec} с ${JSON.stringify(open)} врагов ${x.foes} ${x.bot.job} @${x.at} hp ${x.hp} | ${y.bot.job} @${y.at} hp ${y.hp} | ${JSON.stringify(x.train)}`);
    }
    const load = (cpu() - c0) / Math.max(1, sec - 1) * 100, kb = (x.bytes + y.bytes - b0) / Math.max(1, sec - 1) / 1024 / 2; let mb = 0; try { mb = Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${host.pid}/status`, 'utf8'))[1]) / 1024; } catch { /* не Linux */ }
    if (gaze.length) writeFileSync(`${out}/${name}-взгляд.tsv`, `секунда\tход м/с\tвзгляд первого, °\tвзгляд второй, °\n${gaze.join('\n')}\n`);
    if (ear) await ear.save(two, `${out}/${name}`); writeFileSync(`${out}/${name}-слова.txt`, diary.join('\n') + '\n'); await shots('end'); say(eye.told()); if (!eye.seen()) bad.push('мир на экране не смотрели ни разу'); if (idle) { say(`${sec} с простоя, слова в ${name}-слова.txt`); return { name, bad: [...new Set([...bad, ...two.flatMap((p) => p.errors)])], seen, done }; } const end = [x.bot, y.bot]; for (const p of two) for (const t of await p.evaluate(() => globalThis.stucks ?? []).catch(() => [])) say(`застревал: ${t}`);
    say(`${sec} с игры за ${Math.round((Date.now() - t0) / 1000)} с; хост ${load.toFixed(1)} % ядра на секунду игры, ${mb.toFixed(0)} МБ; сеть ${kb.toFixed(1)} КБ/с на игрока; падали ${end.map((e) => e.downs).join(' и ')}, вставали ${end.map((e) => e.ups ?? 0).join(' и ')}, сервер возвращал на место ${end.map((e) => e.places).join(' и ')}, упирались ${end.map((e) => e.stuck ?? 0).join(' и ')}, самая долгая тишина страницы ${[x, y].map((r) => (r.quiet ?? 0).toFixed(1)).join(' и ')} с; тащили ${[x, y].map((r) => (r.led ?? 0).toFixed(1)).join(' и ')} с, тишина за это время ${[x, y].map((r) => (r.mute ?? 0).toFixed(1)).join(' и ')} с; самый быстрый темп за полсекунды ×${Math.max(x.fast ?? 0, y.fast ?? 0).toFixed(1)}`); for (const [i, r] of [x, y].entries()) if (r.quiet > 2) bad.push(`${i ? 'палец' : 'клавиши'}: страница молчала ${r.quiet.toFixed(1)} с игры, сервер считал её пропавшей: падениям и подъёмам не верить`);
    raised([...acts.values()].sort((a, b) => a.at - b.at), ids, sec, say, bad);
    if (load > 3) bad.push(`хост ${load.toFixed(1)} % ядра, потолок 3 % (на Air проверить отдельно)`); if (mb > 60) bad.push(`хост ${mb.toFixed(0)} МБ, потолок 60`); if (kb > 30) bad.push(`сеть ${kb.toFixed(1)} КБ/с, потолок 30`);
    if (args.includes('--meek') && !parts) { const d = end[0].downs + end[1].downs, u = (end[0].ups ?? 0) + (end[1].ups ?? 0); if (!d) bad.push('никто не упал: подъём не проверен'); else if (!u) bad.push(`упали ${d} раз, никого не подняли`); }
    if (watch) { for (const [i, set] of proved.entries()) { say(`${i ? 'палец' : 'клавиши'}: сторож проверил ${[...set].join(', ')}`); if (!from && !parts && done) for (const m of must) if (!set.has(m)) bad.push(`${i ? 'палец' : 'клавиши'}: сторож не увидел «${m}»`); } }
    if (both) say(`сверка двоих: тактов ${seenBy.ticks}, пар «чужой на такте» ${seenBy.foes}, у самых глаз ${seenBy.near}, самое большое расхождение ${seenBy.max.toFixed(2)} м; ${[...seenBy.bad].map(([k, o]) => `${k} ×${o.n}`).join('; ') || 'расхождений нет'}; сферы: ${[...seenBy.kinds].map(([k, n]) => `${k} ×${n}`).sort().join(', ')}`);
    if (hands && !parts && done && chapter === 1) for (const m of MUST) if (!eyed.has(m)) bad.push(`не проверено, видно ли ${m}`);
    if (hands) for (const [i, e] of end.entries()) { say(`${i ? 'палец' : 'клавиши'}: нажато ${JSON.stringify(e.pressed)}; мимо кнопок ${JSON.stringify(e.cheats)}; ударов ушло на сервер ${e.struck}; кнопка не появилась ${e.missed.length}; напарник успел раньше ${JSON.stringify(e.late ?? [])}`); if ((e.pressed.attack ?? 0) > 2 && !e.struck) bad.push(`${i ? 'палец' : 'клавиши'}: удар нажат ${e.pressed.attack} раз, на сервер не ушло ни одного: бот безоружен, падения не считать`); const seenMiss = {}; for (const m of e.missed) { const k = m.replace(/с [\d.]+ м.*?\), /, '').replace(/; .*/, ''); (seenMiss[k] ??= [0, m])[0]++; } for (const k in seenMiss) bad.push(`${i ? 'палец' : 'клавиши'}: ${seenMiss[k][1]} (раз: ${seenMiss[k][0]})`); }
    for (const [i, p] of two.entries()) { const kept = await p.evaluate((m) => JSON.stringify({ ...localStorage, ...sessionStorage }).includes(m), MARK).catch(() => false); if (kept) bad.push(`${i ? 'палец' : 'клавиши'}: слова личного файла остались в памяти браузера`); if (p.said?.length) bad.push(`${i ? 'палец' : 'клавиши'}: слова личного файла в консоли`); if (hands && START === 5) say(`${i ? 'палец' : 'клавиши'}: акты ${JSON.stringify(end[i].acts5)}, письмо закрывал ${end[i].read ?? 0}, снимки листал ${end[i].pics ?? 0}`); }
    for (const e of end) { if (e.error) bad.push(`мозг: ${e.error}`); if (e.nudged) bad.push('клиент не прислал ready, за него это сделал мозг'); } if (reloads.length) bad.push(`страницу не обновили: до ${reloads.map((q) => q[0]).join(', ')} с не доиграли`); if (!done) bad.push(`не дошли за ${sec} с игры, стоим на ${quest}`);
    host.kill('SIGTERM'); await sleep(1500); if (existsSync(save) && x) copyFileSync(save, `${out}/save-конец-${x.chapter}.json`);
  } catch (e) { bad.push(String(e.stack ?? e).slice(0, 400)); say(`оборвалось: ${String(e).slice(0, 300)}`); } finally { for (const p of two) bad.push(...p.errors); await b.close(); host.kill('SIGTERM'); await sleep(200); }
  if (!log.includes(MARK)) writeFileSync(`${out}/${name}-хост.txt`, log); // кто упал и кто поднял: строки down, up
  if (log.includes(MARK)) bad.push('слова личного файла попали в журнал хоста');
  if (/panic|fatal/i.test(log)) bad.push(`хост: ${log.slice(-600)}`);
  return { name, bad: [...new Set(bad)], seen, done };
}

/** Каждый подъём: кто поднял и что было следующие 10 с с поднятым и со спасателем. */
function raised(acts, ids, end, say, bad) {
  const who = (id) => (id === ids[0] ? 'клавиши' : id === ids[1] ? 'палец' : id ? `№${id}` : 'никто'), ups = acts.filter((a) => a.what === 'встал' && ids.includes(a.dst)); let friend = 0;
  if (!ids[0] || !ids[1] || ids[0] === ids[1]) { bad.push(`подъёмы не записаны: номера героев ${ids}`); return; }
  for (const u of ups) {
    const by = ids.includes(u.src) && u.src !== u.dst ? u.src : 0, pair = by ? [u.dst, by] : [u.dst], next = acts.filter((a) => a !== u && a.at >= u.at && a.at <= u.at + 10 && pair.includes(a.dst)); if (by) friend++;
    const together = ups.some((q) => q !== u && Math.abs(q.at - u.at) < 0.2);
    say(`подъём на ${u.at} с: ${who(u.dst)}, ${by ? `поднял ${who(by)}` : together ? 'встали оба, остановка заново' : 'сам'}; за 10 с: ${next.map((a) => `+${(a.at - u.at).toFixed(1)} ${a.what} ${who(a.dst)} ${a.what === 'удар' ? a.k : ''}`.trim()).join(', ') || 'ни удара, ни промаха'}${u.at + 10 > end ? ' (ночь кончилась раньше)' : ''}`);
    if (by) for (const a of next) if (a.what === 'удар' && a.at - u.at < 4) bad.push(`${who(a.dst)}: удар через ${(a.at - u.at).toFixed(1)} с после подъёма (${a.dst === by ? 'спасатель' : 'поднятый'}, ${u.at} с)`);
  }
  say(`подъёмов ${ups.length}, из них рукой друга ${friend}; падений ${acts.filter((a) => a.what === 'упал' && ids.includes(a.dst)).length}, ударов по героям ${acts.filter((a) => a.what === 'удар' && ids.includes(a.dst)).length}`);
}

/** Ход поезда и на сколько градусов взгляд сейчас повёрнут внутри вагона против первого замера: герой стоит, значит это только толчок. */
const look = () => {
  const z = globalThis.karpaty, h = z.game.hero, c = z.engine.camera.quaternion.clone(); if (h.frame) c.premultiply(z.game.roll.groups[h.frame].quaternion.clone().invert()); const was = (globalThis.gaze0 ??= c.clone());
  return [+z.net.state.train.v.toFixed(2), +(was.angleTo(c) * 57.2958).toFixed(2)];
};
/** Порог: доля экрана, которую вещь под кнопкой занимает самое меньшее. 0,0002 — это 200 точек на айпаде, квадрат 14×14: мельче человек вещь не найдёт. */
/** --both: один такт, две страницы. Чужой есть у одного и нет у другого, не нарисован, отсечён или стоит у двоих в разных местах. */
async function pairSees(two, t, say, S, gone) {
  if (gone[0] || gone[1]) return; const [a, b] = await Promise.all(two.map((p) => p.evaluate(() => globalThis.both()))); if (a.link !== 'open' || b.link !== 'open') return; S.ticks++;
  const note = (k, q) => { const o = S.bad.get(k) ?? { n: 0, at: [] }; o.n++; if (o.at.length < 6) { o.at.push(t); say(`${t} с СВЕРКА ${k}: ${q}`); } S.bad.set(k, o); }, B = new Map(b.list.map((q) => [q.id, q]));
  for (const q of a.list) { const w = B.get(q.id); if (!w) { note('есть только у первого', JSON.stringify(q)); continue; } B.delete(q.id); S.foes++; for (const [i, r] of [q, w].entries()) { if (r.w) note(`${i ? 'второй' : 'первый'}: ${r.w.replace(/[\d.]+/g, 'N')}`, JSON.stringify(r)); if (r.d < 0.29 && r.in) S.near++; for (const k of r.k ?? []) S.kinds.set(k, (S.kinds.get(k) ?? 0) + 1); } if (q.x !== undefined && w.x !== undefined) { const d = Math.hypot(q.x - w.x, q.z - w.z, q.y - w.y); S.max = Math.max(S.max, d); if (d > 0.85) { S.far++; note('стоит в разных местах', `${d.toFixed(2)} м ${JSON.stringify([q, w])}`); } } }
  for (const q of B.values()) note('есть только у второго', JSON.stringify(q));
}
const SEEN = 0.0002;
/** Вещи главы 1, которые человек ищет глазами. Радио, рычаги, тормоз и окна — часть модели поезда, их отдельно не спрятать. */
const MUST = ['ticket_left', 'ticket_right', 'axe', 'nails', 'saw', 'fallen_tree'];
/** Видно ли вещь: рисуем кадр с ней и без неё, считаем изменившиеся точки. null — вещь часть поезда, прятать нечего. */
const visible = (p, kind = '') => p.evaluate((kind) => {
  globalThis.pace.blind(false); try {
  const z = globalThis.karpaty, v = kind ? z.game.beings.list.find((q) => q.name === kind) : z.game.beings.map.get(globalThis.bot.peekId); if (!v?.root) return null; const e = z.engine, r = e.renderer, g = r.getContext(), w = g.drawingBufferWidth, h = g.drawingBufferHeight, was = r.getRenderTarget(), old = v.root.visible;
  const grab = (on) => { v.root.visible = on; e.frame(0); const b = new Uint8Array(w * h * 4); g.bindFramebuffer(g.FRAMEBUFFER, null); g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, b); r.resetState(); return b; };
  grab(true); const a = grab(true), c = grab(true), b = grab(false); v.root.visible = old; r.setRenderTarget(was); let n = 0, noise = 0; for (let i = 0; i < a.length; i += 4) { const d = (x, y) => Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]); if (d(a, b) > 24) n++; if (d(a, c) > 24) noise++; }
  let lit = 0; for (let i = 0; i < a.length; i += 4) if (a[i] + a[i + 1] + a[i + 2] > 6) lit++; const mesh = [], hid = []; let up = true; for (let q = v.root; q; q = q.parent) if (!q.visible) up = false; v.root.traverse((o) => { if (!o.isMesh) return; for (let q = o; q !== v.root; q = q.parent) if (!q.visible) { hid.push(o.name); return; } o.geometry.boundingBox ?? o.geometry.computeBoundingBox(); const x = o.geometry.boundingBox, m = o.matrixWorld.elements, c = [0, 1, 2].map((k) => (x.min.getComponent(k) + x.max.getComponent(k)) / 2), at = [0, 1, 2].map((k) => +(m[k] * c[0] + m[k + 4] * c[1] + m[k + 8] * c[2] + m[k + 12] - e.camera.matrixWorld.elements[12 + k]).toFixed(2)); mesh.push(`${o.name || 'без имени'} от глаза ${at}, размер ${[0, 1, 2].map((k) => (x.max.getComponent(k) - x.min.getComponent(k)).toFixed(2))}`); });
  const m = v.root.matrixWorld.elements, why = `${up ? '' : 'СПРЯТАН; '}корень от глаза ${[0, 1, 2].map((k) => +(m[12 + k] - e.camera.matrixWorld.elements[12 + k]).toFixed(2))}, в вагоне ${v.root.position.toArray().map((q) => +q.toFixed(2))}; сеток ${mesh.length} (${mesh.slice(0, 2).join('; ')}), спрятано ${hid.length}`;
  return { why, name: v.name, px: n, noise, lit, all: w * h };
  } finally { globalThis.pace.blind(true); }
}, kind);

const list = parts ? readdirSync(parts).filter((f) => /^save-.*\.json$/.test(f)).map((f) => [f.slice(5, -5), join(parts, f)]).filter(([n]) => !only || only.includes(n)) : seeds.map((s) => [`ночь-${s}`, start ?? null, s]), queue = [...list], all = []; let code = 0;
await Promise.all(Array.from({ length: Math.min(Number(flag('jobs', '4')), queue.length) }, async () => { for (let q; (q = queue.shift()); ) all.push(await play(q[0], q[1], !!parts, q[2] ?? seeds[0])); }));
rmSync(tmp, { recursive: true, force: true });
for (const r of all) { console.log(`${r.done ? 'да ' : 'НЕТ'} ${r.name}: ${r.seen.map(([q, s]) => `${q} ${s} с`).join(', ')}`); for (const e of r.bad) { code = 1; console.log(`    беда: ${e}`); } }
process.exit(code || !all.length ? 1 : 0);
