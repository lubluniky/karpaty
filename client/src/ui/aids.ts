/** Подсказки, которые живут, пока нужны: половина билета в руке, чьего действия ждём, рецепт щита на окно. */
import type { Net, NetEntity } from '../net/types.ts';
import { Do } from '../net/proto.gen.ts';
import { RECIPES } from '../game/data.ts';
import { el, Flag, Txt } from './dom.ts';
import { onLang, t } from './i18n.ts';
import { DOWN } from './gate.ts';
import { half } from './ticket.ts';
import { chief } from './goal.ts';
import { nameOf } from './who.ts';

const SITS = 16, TICKET = 32, LINES = 4; // биты героя: data/STATE.md
const HALF = ['ticket_left', 'ticket_right'];
export interface Aids { /** Достать половину или убрать и вернуть в руку то, что было. */ ticket(): void; /** На экране листок с билетом. */ readonly paper: boolean; /** Смотрит на окно, которое можно забить. */ window(v: boolean): void; /** Сделать то, что просит рецепт на виду. */ craft(): boolean; /** Сервер сказал, чья очередь. */ turn(key: string): boolean; readonly hasTicket: boolean; /** Ждём напарника: своё уже сделано. */ readonly waits: boolean; update(dt: number): void; dispose(): void }
export function createAids(parent: Element, net: Net): Aids {
  // билет крупно, на той же бумаге, что на старте. Своя половина уходит сама, вторая приезжает, когда напарник показал свою
  const slip = el('div', 'slip', parent), L = el('div', 'slip-l', slip), R = el('div', 'slip-r', slip), side = [L, R].map((p, k) => { const h = half(p); h.root.classList.toggle('right', k === 1); return Array.from({ length: LINES }, () => new Txt(el('span', '', h.body))); }), fSlip = new Flag(slip, 'on'), fL = new Flag(L, 'on'), fR = new Flag(R, 'on'), fBoth = new Flag(slip, 'both');
  const wait = el('div', 'wait', parent), wT = new Txt(el('span', '', wait)), fWait = new Flag(wait, 'on'), fMe = new Flag(wait, 'me'); el('i', '', wait);
  const card = el('div', 'card', parent), cT = new Txt(el('b', '', card)), rows = el('div', '', card), need = Object.entries(RECIPES.shutter?.needs ?? {}).map(([item, n]) => { const r = el('p', '', rows); return { item, n, name: new Txt(el('span', '', r)), have: new Txt(el('em', '', r)), ok: new Flag(r, 'ok') }; });
  const how = new Txt(el('small', '', card)), make = el('button', '', card), key = el('kbd', '', make, 'R'), mT = new Txt(el('span', '', make)), fCard = new Flag(card, 'on'), fMake = new Flag(card, 'can'); make.type = 'button'; void key;
  let atWindow = false, atQ = '', atS = 0, before = -1, told = '', tTold = 0, tick = 0, near = false, has = false, stay = 0, seenT = 0, had = false, fused = false, ax = 0, az = 0, af = 0;
  const s = net.state, count = (item: string) => { let n = 0; for (let i = 0; i < s.self.slots.length; i++) { const q = s.self.slots[i]!; if (q.n > 0 && s.items[q.item] === item) n += q.n; } return n; };
  const slot = (ok: (name: string) => boolean) => { for (let i = 0; i < s.self.slots.length; i++) { const q = s.self.slots[i]!; if (q.n > 0 && ok(s.items[q.item] ?? '')) return i; } return -1; };
  const isTicket = (n: string) => HALF.includes(n) || n === 'ticket', mateOf = () => { for (let i = 0; i < s.mates.length; i++) { const m = s.mates[i]!; if (m.id !== s.me && m.online) return m; } return null; };
  const words = () => { // вторая строка — одно слово, разорванное пополам: СВІТА|НОК
    for (const [k, name] of ['left', 'right'].entries()) side[k]!.forEach((x, i) => x.set(t(`ticket.${name}.${i + 1}`) )); cT.set(t('ui.card.shutter')); for (const n of need) n.name.set(t(`item.${n.item}`)); how.set(t('ui.card.how')); mT.set(t('ui.card.saw')); };
  /** Чей ход виден и без сервера: билеты показывают вместе, на поезд садятся вместе. 1 — мой, 2 — напарника. */
  const whose = (me: NetEntity, o: NetEntity): number => {
    for (let i = 0; i < s.quests.length; i++) { const q = s.quests[i]!; if (q.done) continue; const k = `${q.id}.${q.step}`;
      if (k === 'ch1.wake.1') { const a = me.state & TICKET, b = o.state & TICKET; return a && !b ? 2 : b && !a ? 1 : 0; }
      if (k === 'ch1.depart.1' || k === 'ch1.go_on.0' || k === 'ch5.home.0') { const a = me.frame > 0 || me.state & SITS, b = o.frame > 0 || o.state & SITS; return a && !b ? 2 : b && !a ? 1 : 0; }
      if (k === 'ch5.light.1') { const a = me.frame === 0, b = o.frame === 0; return a && !b ? 2 : b && !a ? 1 : 0; } }
    return 0;
  };
  const api: Aids = {
    get hasTicket() { return has; }, get paper() { return fSlip.on; }, get waits() { return fWait.on && !fMe.on; }, window(v) { atWindow = v; },
    ticket() {
      const i = slot(isTicket); if (i < 0) return; const held = s.items[s.self.held] ?? '';
      if (!isTicket(held)) { before = s.self.held; net.act({ do: Do.equip, n: i }); return; }
      const b = before ? s.self.slots.findIndex((q) => q.n > 0 && q.item === before) : -1; net.act({ do: Do.equip, n: b >= 0 ? b : i }); // тот же предмет ещё раз — убрать в карман
    },
    craft() { if (!fCard.on || !fMake.on) return false; const n = s.recipes.indexOf('plank'); if (n < 0) return false; net.act({ do: Do.craft, n }); return true; },
    turn(k) { if (k !== 'hint.your_turn' && k !== 'hint.mate_turn') return false; told = k; tTold = 14; return true; },
    update(dt) {
      const me = s.entities.get(s.me), m = mateOf(), o = m ? s.entities.get(m.id) : undefined; if (!me) { fSlip.set(false); fWait.set(false); fCard.set(false); return; }
      const mine = (me.state & TICKET) !== 0, held = s.items[s.self.held] ?? '', my = held === 'ticket_right' ? 1 : held === 'ticket_left' ? 0 : ((s.mates.find((x) => x.id === s.me)?.hero ?? 0) & 1);
      const both = mine && !!o && (o.state & TICKET) !== 0 && Math.hypot(o.wx - me.wx, o.wz - me.wz) < 2.6; // На виду семь секунд, а с первых шагов меньше: читать дают хотя бы две. Сошлись две половины — показываем снова.
      if (mine && (!had || (both && !fused))) { stay = 7; seenT = 0; ax = me.x; az = me.z; af = me.frame; } had = mine; fused = mine && both;
      if (stay > 0) { stay -= dt; seenT += dt; if (seenT > (both ? 3.5 : 2) && (me.frame !== af || Math.hypot(me.x - ax, me.z - az) > 0.7)) stay = 0; }
      fSlip.set(mine && stay > 0); if (mine) { fBoth.set(both); fL.set(my === 0 || both); fR.set(my === 1 || both); }
      const now = chief(s.quests); if ((now?.id ?? '') !== atQ || (now?.step ?? 0) !== atS) { atQ = now?.id ?? ''; atS = now?.step ?? 0; tTold = 0; } // дело сделано: «чекаємо» больше не о чем
      if (tTold > 0) tTold -= dt; let w = o ? whose(me, o) : 0; if (!w && tTold > 0) w = told === 'hint.your_turn' ? 1 : 2; if (me.state & DOWN) w = 0;
      if (w && m) { wT.set(t(w === 1 ? 'hint.your_turn' : 'hint.mate_turn', { name: nameOf(m) })); fMe.set(w === 1); } fWait.set(w > 0 && !!m);
      if ((tick -= dt) > 0) return; tick = 0.2; has = slot(isTicket) >= 0;
      // Листок про щит нужен тому, кто стоит у верстака или у окна, а не всем в поезде.
      const q = s.quests.find((x) => !x.done && x.id.endsWith('.windows')); near = false; let hole = false; if (q && me.frame > 0) for (const e of s.entities.values()) { const b = e.typeName === 'workbench'; if (!b && (e.typeName !== 'window' || (e.state & 12) !== 4)) continue; if (Math.hypot(e.wx - me.wx, e.wz - me.wz) < (b ? 2.4 : 2)) { if (b) near = true; else hole = true; } }
      fCard.set(!!q && me.frame > 0 && (near || hole || atWindow)); if (!fCard.on) return;
      let short = false; for (const n of need) { const h = count(n.item); n.have.set(`${Math.min(h, n.n)}/${n.n}`); n.ok.set(h >= n.n); if (n.item === 'plank' && h < n.n) short = true; }
      fMake.set(short && near && count('wood') > 0);
    },
    dispose() { off(); slip.remove(); wait.remove(); card.remove(); },
  };
  make.onclick = () => api.craft(); words(); const off = onLang(words); return api;
}
