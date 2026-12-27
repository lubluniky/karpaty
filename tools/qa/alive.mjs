// Есть ли на экране мир. Проход считал себя зелёным, пока у одного игрока пять снимков подряд был ровный фон #0b1514: правила идут, кнопки жмутся, а картинки нет.
//   const eye = watcher(out, bad, say); await eye(page, 'клавиши', '5-ride');
// Снимает страницу без надписей (#ui спрятан, поэтому затемнение после гибели и страница итогов не мешают), меряет разброс яркости и долю фона страницы. Пусто — снимок пусто-<шаг>-<кто>.png и беда с isContextLost, engine.lost и stats.calls.
// Поставлен voidSpy из void.mjs (addInitScript до страницы) — ловит и пропажи между снимками.
// Игры на странице ещё или уже нет (билет, загрузка) — молчит и не считает.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Ночь тёмная, но неровная: у пустого кадра разброс 0, у живых от нескольких единиц. */
const FLAT = 0.8, BACK = 0.9, desks = new WeakMap(), raw = new WeakMap(), /** сторожа всех браузеров процесса: итог один */ eyes = [];
const measure = async (b64) => {
  const im = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()), w = 240, h = Math.max(1, Math.round(240 * im.height / im.width)), g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data; let n = 0, s = 0, q = 0, back = 0; for (let i = 0; i < d.length; i += 4) { const y = d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; n++; s += y; q += y * y; if (Math.abs(d[i] - 11) < 3 && Math.abs(d[i + 1] - 21) < 3 && Math.abs(d[i + 2] - 20) < 3) back++; }
  return { mean: s / n, spread: Math.sqrt(Math.max(0, q / n - (s / n) ** 2)), back: back / n };
};

/** null — игры на странице нет; иначе { empty, mean, spread, back, lost, context, calls, png }. */
export async function world(p) {
  const facts = await p.evaluate(() => { const z = globalThis.karpaty; if (!z?.game?.placed || !z.engine) return null; const e = z.engine, c = document.getElementById('view'); return { lost: e.lost, context: e.renderer.getContext().isContextLost(), calls: e.stats.calls, canvas: `${c?.width}×${c?.height}`, link: z.net.state.link, frame: z.game.hero.frame, voids: globalThis.voids ? { lost: globalThis.voids.lost, first: globalThis.voids.first, log: globalThis.voids.log } : null }; }); if (!facts) return null;
  const png = await (raw.get(p) ?? p.screenshot.bind(p))({ style: '#ui{visibility:hidden!important}#ui *{visibility:hidden!important}', timeout: 60000 }), b = p.context().browser();
  if (!desks.has(b)) desks.set(b, b.newPage()); const m = await (await desks.get(b)).evaluate(measure, png.toString('base64'));
  return { ...facts, ...m, empty: m.spread < FLAT || m.back > BACK || facts.context || facts.lost, png };
}

/** Проверка для прохода. Пустой кадр — беда навсегда, даже если картинка потом вернулась. eye.told() — сколько смотрели и самый ровный из живых. */
export function watcher(out, bad, say = console.log) {
  const told = new WeakSet(); let seen = 0, empty = 0, low = [Infinity, '']; mkdirSync(out, { recursive: true });
  const eye = async (p, who, tag) => {
    let r; try { r = await world(p); } catch (e) { if (/closed|navigation|context was destroyed/i.test(String(e))) return true; bad.push(`${who}, ${tag}: мир не снялся: ${String(e).slice(0, 160)}`); return false; } if (!r) return true; seen++;
    // Датчик void.mjs смотрит и между снимками: пустота, которая успела пройти, тоже беда.
    if (r.voids && (r.voids.first || r.voids.lost) && !told.has(p)) { told.add(p); empty++; const f = join(out, `пусто-${tag}-${who}.json`.replace(/[\s/]+/g, '_')); writeFileSync(f, JSON.stringify(r.voids, null, 1)); const t = `${who}, до ${tag}: МИР ПРОПАДАЛ между снимками: потерь видеокарты ${r.voids.lost}, ${r.voids.first ? `пустой холст на ${r.voids.first.t} с` : 'пустого холста датчик не видел'}; ${f}`; bad.push(t); say(t); if (!r.empty) return false; }
    if (!r.empty) { if (r.spread < low[0]) low = [r.spread, `${who}, ${tag}`]; return true; }
    empty++; const f = join(out, `пусто-${tag}-${who}.png`.replace(/[\s/]+/g, '_')); writeFileSync(f, r.png);
    const t = `${who}, ${tag}: МИРА НЕТ НА ЭКРАНЕ: разброс ${r.spread.toFixed(2)}, фона ${Math.round(r.back * 100)} %, isContextLost ${r.context}, engine.lost ${r.lost}, вызовов ${r.calls}, холст ${r.canvas}, связь ${r.link}, вагон ${r.frame}; ${f}`; bad.push(t); say(t); return false;
  };
  eye.told = () => `мир на экране: смотрели ${seen} раз, пусто ${empty}${low[1] ? `, самый ровный живой кадр ${low[0].toFixed(1)} (${low[1]})` : ''}`; eye.seen = () => seen;
  return eye;
}

/** Одной строкой для любого сценария: const b = guard(await launch()). Каждый page.screenshot заодно проверяет, есть ли мир; пусто хоть раз — код выхода 1, что бы сценарий сам ни решил. Где видеокарту отнимают нарочно, не ставить. */
export function guard(b, out = 'out/пусто') {
  const bad = [], eye = watcher(out, bad), names = new WeakMap(); let n = 0;
  const page = (p) => { if (raw.has(p)) return p; const shot = p.screenshot.bind(p); raw.set(p, shot); names.set(p, `стр${n++}`); const shut = p.close.bind(p); p.close = async (...a) => { await eye(p, names.get(p), 'перед-закрытием'); return shut(...a); }; p.screenshot = async (o) => { const r = await shot(o); await eye(p, names.get(p), String(o?.path ?? 'снимок').split('/').at(-1).replace(/\.\w+$/, '')); return r; }; return p; };
  const context = (c) => { const f = c.newPage.bind(c); c.newPage = async () => page(await f()); return c; };
  const nc = b.newContext.bind(b), np = b.newPage.bind(b); b.newContext = async (o) => context(await nc(o)); b.newPage = async (o) => page(await np(o));
  // Сценарий без снимков: смотрим хотя бы перед закрытием страницы и браузера.
  const close = b.close.bind(b); b.close = async (...a) => { for (const c of b.contexts()) for (const p of c.pages()) if (names.has(p)) await eye(p, names.get(p), 'в-конце'); return close(...a); };
  if (eyes.push([eye, bad]) === 1) process.on('exit', () => { const lost = eyes.reduce((s, [, q]) => s + q.length, 0); console.log(eyes.length > 1 ? `мир на экране: браузеров ${eyes.length}, смотрели ${eyes.reduce((s, [q]) => s + q.seen(), 0)} раз, пусто ${lost}` : eye.told()); if (lost) { console.error(`нет картинки, проход не засчитан: ${lost}`); process.exitCode = 1; } });
  return b;
}
