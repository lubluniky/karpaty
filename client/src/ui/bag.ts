/** Сумка, крафт и сундук. Касание по рецепту делает вещь, касание по вещи показывает, что с ней можно. Всё решает сервер. */
import type { Net } from '../net/types.ts';
import { Do, type Slot } from '../net/proto.gen.ts';
import { BUILDS, ITEMS, RECIPES } from '../game/data.ts';
import { nameOf } from './who.ts';
import { el } from './dom.ts';
import { icon } from './icons.ts';
import { at as beside, gives } from './near.ts';
import { offered } from './offer.ts';
import { t } from './i18n.ts';

export interface Crate { id: number; slots: Slot[] }
interface Deps { net: Net; close(): void; build(recipe: string): void }
export const itemIcon = (name: string) => icon(`i.${name.startsWith('ticket') ? 'ticket' : name}`);
/** stale — друг подошёл или отошёл с тех пор, как нарисовали: «Дати» пора показать или убрать. События об этом нет. */
export interface BagPage { (): void; stale(): boolean }
/** Рисует сумку в body и отдаёт функцию, которая перерисовывает её после каждой перемены. */
export function bagPage(body: Element, d: Deps, crate: () => Crate | null): BagPage {
  const s = d.net.state, left = el('div', 'bag-l', body), grid = el('div', 'cells', left), info = el('div', 'bag-info', left), right = el('div', 'bag-r', body); let pick = -1, pal = 0;
  const name = (i: number) => s.items[i] ?? '', count = (item: string) => { let n = 0; for (const q of s.self.slots) if (q.n > 0 && name(q.item) === item) n += q.n; return n; };
  const near = (type: string) => beside(s.entities.get(s.me), s.entities.values(), type);
  const mate = () => { const me = s.entities.get(s.me); for (const m of s.mates) { if (m.id === s.me || !m.online) continue; if (gives(me, s.entities.get(m.id))) return m; } return null; };
  /** Куда положить: к таким же, иначе в пустую. */
  const room = (to: readonly Slot[], item: number) => { const max = ITEMS[name(item)]?.stack ?? 1; const i = to.findIndex((q) => q.n > 0 && q.item === item && q.n < max); return i >= 0 ? i : to.findIndex((q) => q.n === 0); };
  const cells = (to: Element, slots: readonly Slot[], sel: number, tap: (i: number) => void) => slots.forEach((q, i) => {
    const b = el('button', q.n ? 'cell' : 'cell no', to); b.type = 'button'; if (!q.n) { b.disabled = true; return; } const n = name(q.item); b.append(itemIcon(n)); if (q.n > 1) el('i', '', b, String(q.n)); if (q.item === s.self.held) b.classList.add('held'); if (i === sel) b.classList.add('sel'); b.setAttribute('aria-label', t(`item.${n}`)); b.onclick = () => tap(i);
  });
  /** Сделаю сам из того, что в сумке: просить друга незачем. */
  const mine = (item: string) => Object.entries(RECIPES).some(([id, r]) => r.item === item && offered(r) && s.recipes.includes(id) && Object.entries(r.needs).every(([k, c]) => count(k) >= c));
  const recipes = () => {
    const list = el('div', 'recipes', right); let n = 0, ask = s.mates.some((m) => m.id !== s.me && m.online); // про друга говорим один раз, под первым таким рецептом: что у него в сумке, клиент не знает
    for (const [id, r] of Object.entries(RECIPES) as [string, (typeof RECIPES)[string] & { chapter?: number }][]) {
      if ((r.chapter ?? 1) > Math.max(1, s.chapter)) continue; if (!offered(r)) continue; const at = s.recipes.indexOf(id); if (at < 0) continue; n++;
      const poor = Object.entries(r.needs).some(([k, c]) => count(k) < c), far = !!r.near && !near(r.near), b = el('button', poor || far ? 'rec cant' : 'rec', list); b.type = 'button'; b.append(r.item ? itemIcon(r.item) : icon('build'));
      el('b', '', b, t(r.item ? `item.${r.item}` : `build.${r.build}`) + (r.item && (r.n ?? 1) > 1 ? ` ×${r.n}` : '')); const w = el('span', '', b);
      for (const [k, c] of Object.entries(r.needs)) { const have = count(k), x = el('em', have < c ? 'less' : '', w, `${t(`item.${k}`)} ${Math.min(have, 99)}/${c}`); void x; } if (r.near) el('em', far ? 'less' : '', w, t(`ui.bag.near.${r.near}`));
      if (ask && Object.entries(r.needs).some(([k, c]) => count(k) < c && !mine(k))) { ask = false; el('small', '', b, t('ui.card.pal')); }
      b.onclick = () => { if (poor || far) { b.classList.remove('no'); void b.offsetWidth; b.classList.add('no'); return; } if (r.build) { d.close(); d.build(id); } else { b.classList.add('done'); d.net.act({ do: Do.craft, n: at }); } };
    }
    if (!n) el('p', 'bag-empty', list, t('ui.bag.none'));
  };
  const draw = () => {
    const box = crate(), own = s.self.slots, scroll = right.querySelector('.recipes')?.scrollTop ?? 0; if (pick >= 0 && !own[pick]?.n) pick = -1; grid.replaceChildren(); info.replaceChildren(); right.replaceChildren();
    cells(grid, own, box ? -1 : pick, (i) => { if (!box) { pick = pick === i ? -1 : i; draw(); return; } const to = room(box.slots, own[i]!.item); if (to >= 0) d.net.act({ do: Do.move_item, id: box.id, n: i + 256 * (to + 128) }); });
    if (box) {
      el('small', '', info, t('ui.bag.move')); el('small', 'bag-title', right, t('ui.bag.crate')); const g = el('div', 'cells', right); cells(g, box.slots, -1, (i) => { const to = room(own, box.slots[i]!.item); if (to >= 0) d.net.act({ do: Do.move_item, id: box.id, n: i + 128 + 256 * to }); });
    } else {
      const q = pick >= 0 ? own[pick]! : null, n = q ? name(q.item) : '', def = ITEMS[n], m = mate(); pal = m?.id ?? 0;
      if (q) {
        el('b', '', info, t(`item.${n}`)); el('p', '', info, t(`item.${n}.hint`)); const acts = el('div', 'acts', info), act = (key: string, f: () => void, v?: Record<string, string>) => { const b = el('button', '', acts, t(key, v)); b.type = 'button'; b.onclick = f; };
        if (def?.slot === 'hand') act(q.item === s.self.held ? 'ui.bag.pocket' : 'ui.bag.hand', () => { d.net.act({ do: Do.equip, n: pick }); d.close(); });
        if (def?.kind === 'food') act(def.food ? 'ui.bag.eat' : n === 'tea' ? 'ui.bag.drink' : 'ui.bag.heal', () => d.net.act({ do: Do.eat, n: pick }));
        if (m && def?.kind !== 'quest') act('ui.bag.give', () => d.net.act({ do: Do.give, id: m.id, item: q.item, n: q.n }), { name: nameOf(m) });
        if (def?.kind !== 'quest') act('ui.bag.drop', () => d.net.act({ do: Do.drop, n: pick, item: q.n }));
      } else el('p', 'bag-empty', info, t(own.some((x) => x.n) ? 'ui.bag.pick' : 'ui.bag.empty'));
      recipes(); const r = right.querySelector('.recipes'); if (r) r.scrollTop = scroll;
    }
  };
  return Object.assign(draw, { stale: () => !crate() && (mate()?.id ?? 0) !== pal });
}
