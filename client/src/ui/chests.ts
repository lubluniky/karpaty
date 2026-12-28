/** Подписи у двух сундуков: что внутри и что это даст. Обе видны сразу: чтобы выбрать, надо сравнить. */
import { el, Flag, Num, Txt } from './dom.ts';
import { onLang, t } from './i18n.ts';
import { layOffers } from './chestlay.ts';

export interface Offers { set(i: 0 | 1, x: number, y: number, up: number, hot: boolean): void; dispose(): void }
export function createOffers(parent: Element): Offers {
  const root = el('div', 'offers', parent), at = ([0, 1] as const).map(() => { const b = el('div', 'offer', root), s = el('div', '', b); return { b, on: new Flag(b, 'on'), hot: new Flag(b, 'hot'), name: new Txt(el('b', '', s)), effect: new Txt(el('span', '', s)), X: new Num(b, '--x', 1, 'px'), Y: new Num(b, '--y', 1, 'px'), up: 0, x: 0, y: 0, w: 0, h: 0 }; });
  let L = 0, T = 0, W = 0, H = 0; // размеры читаем, только когда сменились слова или экран
  const size = () => { L = root.offsetLeft; T = root.offsetTop; W = root.offsetWidth; H = root.offsetHeight; for (const q of at) { q.w = q.up ? q.b.offsetWidth : 0; q.h = q.b.offsetHeight; } };
  const words = () => { for (const q of at) if (q.up) { q.name.set(t(`night.up${q.up}.name`)); q.effect.set(t(`night.up${q.up}.effect`)); } size(); put(); };
  const put = () => { for (const [i, p] of layOffers(W, H, at.map((q) => ({ x: q.x - L, y: q.y - T, w: q.w, h: q.h }))).entries()) { const q = at[i]!; if (q.up) { q.X.set(p.x); q.Y.set(p.y); } } };
  const ro = new ResizeObserver(() => { size(); put(); }); ro.observe(root); const note = parent.querySelector('.note'), high = new Num(root, '--nh', 1, 'px'), rn = new ResizeObserver(() => high.set((note as HTMLElement).offsetHeight)); if (note) rn.observe(note); /* подсказка сервера стоит в той же полосе: пока она видна, подписи начинаются под ней */ const off = onLang(words);
  return {
    set(i, x, y, up, hot) { const q = at[i]; q.x = x; q.y = y; q.on.set(up > 0); q.hot.set(up > 0 && hot); if (up !== q.up) { q.up = up; words(); } else if (up) put(); },
    dispose() { off(); ro.disconnect(); rn.disconnect(); root.remove(); },
  };
}
