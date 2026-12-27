/**
 * Страница открывает себя заново. Каждый раз говорим хосту причину одним словом, чтобы утром было видно в его журнале:
 * gl — видеокарта отняла картинку, load — не загрузилась глава, start — не запустилась игра, guard — страховка картинки (game/guard.ts), build — на хосте новая сборка,
 * hand и exit — нажал человек, other — страницу закрыл и открыл кто-то другой, например Safari, когда кончилась память.
 */
export type Why = 'gl' | 'load' | 'start' | 'guard' | 'build' | 'hand' | 'exit' | 'other';
const KEY = 'kin.why', SPAN = 5 * 60e3, MANY = 4;
interface Note { w: Why; at: number }
const read = (): Note[] => { try { const l = JSON.parse(sessionStorage.getItem(KEY) ?? '[]') as Note[]; return l.filter((n) => Date.now() - n.at < SPAN); } catch { return []; } };
const own = (l: Note[], w?: Why): number => l.filter((n) => (w ? n.w === w : n.w !== 'hand' && n.w !== 'exit')).length;
const tell = (q: string): void => { try { navigator.sendBeacon(`./why?${q}`); } catch { /* не дошло: скажем, когда вернёмся */ } };

/**
 * Уйти на новую страницу. Сама себя страница открывает не больше четырёх раз за пять минут, дальше круг бесполезен:
 * false — не ушли, пусть решит человек.
 */
export function again(w: Why): boolean {
  const l = read(); if (w !== 'hand' && w !== 'exit' && own(l) >= MANY) { tell(`w=${w}&stop=1`); return false; }
  l.push({ w, at: Date.now() }); try { sessionStorage.setItem(KEY, JSON.stringify(l)); } catch { /* частный режим */ }
  tell(`w=${w}&n=${own(l)}`); location.reload(); return true;
}
/** Картинку отняли уже второй раз за пять минут: памяти мало, начинаем с низкого качества. */
export const weak = (): boolean => own(read(), 'gl') >= 2;
/** Герой снова на месте. known — страница помнит, что была в игре. */
export function returned(known: boolean): void {
  const n = read().at(-1), at = performance.timeOrigin; // причина этой загрузки — та, что записана прямо перед ней
  if (n && Math.abs(at - n.at) < 15e3) { if (n.w !== 'exit') tell(`w=${n.w}&back=${Math.round((Date.now() - n.at) / 1000)}`); } else if (known) tell(`w=other&back=${Math.round((Date.now() - at) / 1000)}`);
}
