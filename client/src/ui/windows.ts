/** Окна поверх игры: пауза, настройки, подсказка по управлению, яркость при первом запуске. Бумага та же, что у билета. */
import { again } from '../net/again.ts';
import { forget } from './resume.ts';
import type { Net } from '../net/types.ts';
import { Do } from '../net/proto.gen.ts';
import type { Settings } from './types.ts';
import { chief } from './goal.ts';
import { nameOf } from './who.ts';
import { el, svg } from './dom.ts';
import { icon } from './icons.ts';
import { getLang, onLang, setLang, t, type Lang } from './i18n.ts';
import { sheet } from './ticket.ts';
import { bagPage, type Crate } from './bag.ts';

export type Page = 'bag' | 'crate' | 'pause' | 'settings' | 'help' | 'bright';
export interface Windows { readonly page: Page | null; open(p: Page, done?: () => void): void; /** Шаг назад: из настроек в паузу, из паузы в игру. */ back(): void; close(): void; dispose(): void }
interface Deps { net: Net; build(recipe: string): void; get(): Settings; /** live: ползунок ещё ведут, в память не пишем. */ set(s: Partial<Settings>, live: boolean): void; inGame(): boolean; changed(open: boolean): void }

/** Во сколько раз на экране светлеют тени при ползунке 0…1. Та же кривая, что setBrightness в engine/post: 0.5 — как задумано. */
export const gain = (b: number) => ((1 + (b < 0.5 ? b : 0.5 + (b - 0.5) * 5)) / 1.5) ** 0.42;
/** Картинка-образец нарисована светлее, чем нужно: при 0.5 постать должна едва читаться. */
const BASE = 0.6;
const ring = () => svg('<svg viewBox="0 0 100 44" preserveAspectRatio="none" aria-hidden="true"><path d="M55 3C24 1 4 9 3 22c-1 13 22 20 49 19 27 0 45-8 45-20C97 9 76 2 44 5"/></svg>', 'pickring');
let uid = 0;

export function createWindows(parent: Element, d: Deps): Windows {
  const root = el('section', 'win', parent); root.dataset.ui = ''; root.hidden = true; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true');
  const stack: Page[] = []; let done: (() => void) | undefined, live: ((() => void) & { stale?(): boolean })[] = [];

  const slider = (to: Element, key: string, k: 'brightness' | 'sound' | 'music' | 'look' | 'fov' | 'bob', a: number, b: number, step: number, show: (v: number) => string, moved?: (v: number) => void) => {
    const l = el('label', 'sl', to); el('span', '', l, t(key)); const out = el('output', '', l), r = el('input', '', l); r.type = 'range'; r.min = String(a); r.max = String(b); r.step = String(step); r.value = String(d.get()[k]);
    const draw = () => { const v = Number(r.value); out.textContent = show(v); r.style.setProperty('--p', String((v - a) / (b - a))); moved?.(v); };
    r.oninput = () => { draw(); d.set({ [k]: Number(r.value) }, true); }; r.onchange = () => d.set({ [k]: Number(r.value) }, false); draw(); return l;
  };
  const choice = <T extends string>(to: Element, key: string, list: readonly (readonly [T, string])[], now: T, put: (v: T) => void) => {
    const f = el('fieldset', 'ch', to); el('legend', '', f, t(key)); const n = `ch${uid++}`; for (const [v, s] of list) { const l = el('label', '', f), r = el('input', '', l); r.type = 'radio'; r.name = n; r.checked = v === now; r.onchange = () => put(v); el('span', '', l, s); l.append(ring()); }
  };
  const check = (to: Element, key: string, k: 'leftHanded' | 'shake') => {
    const l = el('label', 'ck', to), r = el('input', '', l); r.type = 'checkbox'; r.checked = d.get()[k]; r.onchange = () => d.set({ [k]: r.checked }, false);
    l.append(svg('<svg viewBox="0 0 24 24" aria-hidden="true"><path class="box" d="M3.500 4 20.500 3.500 20 20.500 4 20Z"/><path class="x" d="M6.500 6.500 18 18.500M18.500 5.500 6 18"/></svg>')); el('span', '', l, t(key));
  };
  const paper = (title: string, back: boolean, cls: string) => {
    const s = el('div', `sheet ${cls}`, root); s.append(sheet()); const h = el('header', '', s); const b = el('button', 'x', h); b.type = 'button'; b.append(icon(back ? 'back' : 'close')); b.setAttribute('aria-label', t(back ? 'ui.back' : 'ui.pause.go')); b.onclick = () => api.back();
    el('h2', '', h, title); el('span', '', h, '03:33'); return el('div', 'body', s);
  };
  const pct = (v: number) => String(Math.round(v * 100)), dark = (to: Element, cls: string) => { const p = el('div', cls, to), i = el('i', '', p); return { p, set: (v: number) => { i.style.filter = `brightness(${(gain(v) * BASE).toFixed(3)})`; } }; };

  let crate: Crate | null = null;
  const bag = (title: string, box: boolean) => { const b = paper(t(title), false, 'bag'); live.push(bagPage(b, { net: d.net, close: () => api.close(), build: (r) => d.build(r) }, () => (box ? crate : null))); };
  const pages: Record<Page, () => void> = {
    bag() { bag('ui.bag', false); },
    crate() { bag('ui.bag', true); },
    pause() {
      const b = paper(t('ui.pause'), false, 'pause'), m = el('nav', '', b), side = el('div', 'side', b), s = d.net.state;
      const go = (key: string, f: () => void, cls = '') => { const x = el('button', cls, m, t(key)); x.type = 'button'; x.onclick = f; };
      go('ui.pause.go', () => api.back(), 'main'); go('ui.start.settings', () => api.open('settings')); go('ui.help', () => api.open('help')); go('ui.pause.exit', () => { forget(); again('exit'); });
      el('small', '', side, t('ui.pause.who')); const who = el('ul', '', side); const world = el('p', 'still', side), wait = el('p', 'both', side), now = el('div', 'now', side);
      live.push(() => {
        who.replaceChildren(...s.mates.map((x) => { const li = el('li', x.online ? '' : 'off'); el('b', '', li, nameOf(x)); el('span', '', li, x.online ? `${t('ui.ticket.seat')} ${x.hero ? 14 : 13}` : t('ui.pause.off')); return li; }));
        // Ответ сервера идёт долю секунды: до него молчим, чтобы строка не мигала. Один в игре (и с ботом) — мир встаёт сразу, поэтому про второго пишем, только пока мир идёт.
        const o = s.mates.find((x) => x.id !== s.me && x.online), early = !s.world.paused && performance.now() - asked < 400;
        world.textContent = early ? '\u00a0' : t(s.world.paused ? 'ui.pause.still' : 'ui.pause.runs'); wait.textContent = !early && !s.world.paused && o ? t('ui.pause.both', { name: nameOf(o) }) : '';
        const q = chief(s.quests); now.hidden = !q; if (q) { const k = `quest.${q.id}.${q.step}`, v = t(k); now.replaceChildren(); el('small', '', now, t('ui.quest.now')); el('p', '', now, (v === k ? t(`quest.${q.id}`) : v) + (q.need > 1 ? `, ${q.n}/${q.need}` : '')); }
      });
    },
    settings() {
      const b = paper(t('ui.start.settings'), stack.length > 1, 'set'), l = el('div', 'col', b), r = el('div', 'col', b), s = d.get();
      const pic = dark(l, 'dark'); slider(l, 'ui.set.brightness', 'brightness', 0, 1, 0.02, pct, pic.set); slider(l, 'ui.set.sound', 'sound', 0, 1, 0.02, pct); slider(l, 'ui.set.music', 'music', 0, 1, 0.02, pct);
      choice<Lang>(r, 'ui.set.lang', [['uk', 'Українська'], ['ru', 'Русский']], getLang(), (v) => { setLang(v); d.set({ lang: v }, false); });
      choice(r, 'ui.set.quality', (['auto', 'low', 'mid', 'high'] as const).map((q) => [q, t(`ui.set.quality.${q}`)] as const), s.quality, (v) => d.set({ quality: v }, false));
      slider(r, 'ui.set.look', 'look', 0.3, 2.5, 0.05, (v) => `×${v.toFixed(2).replace('.', ',')}`); slider(r, 'ui.set.fov', 'fov', 60, 85, 1, (v) => `${v}°`); slider(r, 'ui.set.bob', 'bob', 0, 1, 0.05, pct);
      const c = el('div', 'two', r); check(c, 'ui.set.left', 'leftHanded'); check(c, 'ui.set.shake', 'shake');
    },
    help() {
      const b = paper(t('ui.help'), stack.length > 1, 'help'), touch = document.documentElement.dataset.input === 'touch', ul = el('dl', '', b);
      const row = (mark: Element, key: string) => { const x = el('div', '', ul); el('dt', '', x).append(mark); el('dd', '', x, t(key)); }, k = (...s: string[]) => { const x = el('span', 'keys'); for (const q of s) el('kbd', '', x, q); return x; };
      if (touch) { row(icon('stick'), 'ui.help.t.move'); row(icon('swipe'), 'ui.help.t.look'); row(icon('pick'), 'ui.help.use'); row(icon('attack'), 'ui.help.attack'); row(icon('crouch'), 'ui.help.crouch'); row(icon('light'), 'ui.help.light'); row(icon('ticket'), 'ui.help.ticket'); row(icon('bag'), 'ui.help.bag'); }
      else { row(k('W', 'A', 'S', 'D'), 'ui.help.k.move'); row(k('Shift'), 'ui.help.k.run'); row(k('E'), 'ui.help.use'); row(k(t('ui.help.lmb')), 'ui.help.attack'); row(k('C'), 'ui.help.crouch'); row(k('F'), 'ui.help.light'); row(k(t('ui.help.space')), 'ui.help.k.dodge'); row(k('B'), 'ui.help.ticket'); row(k('Tab'), 'ui.help.bag'); row(k('Esc'), 'ui.help.k.pause'); }
      row(icon('revive'), 'ui.help.revive'); row(icon('radio'), 'ui.help.two');
    },
    bright() {
      const p = dark(root, 'dark full'), b = el('div', 'brightbar', root); el('p', '', b, t('ui.bright.text')); slider(b, 'ui.set.brightness', 'brightness', 0, 1, 0.02, pct, p.set);
      const x = el('button', 'go', b); x.type = 'button'; el('span', '', x, t('ui.bright.ok')); x.onclick = () => api.back();
    },
  };
  const draw = () => {
    const p = stack.at(-1); live = []; root.replaceChildren(); root.hidden = !p; root.dataset.page = p ?? ''; if (!p) return;
    pages[p](); for (const f of live) f(); root.setAttribute('aria-label', root.querySelector('h2')?.textContent ?? t('ui.set.brightness')); if (document.documentElement.dataset.input !== 'touch') root.querySelector<HTMLElement>('.main,.go,input[type=range]')?.focus({ preventScroll: true });
  };
  let asked = 0;
  const tell = (on: boolean, p?: Page) => { if (d.inGame() && p !== 'bag' && p !== 'crate') { d.net.act({ do: Do.pause, n: on ? 1 : 0 }); if (on) { asked = performance.now(); setTimeout(fresh, 420); } } d.changed(on); };
  const api: Windows = {
    get page() { return stack.at(-1) ?? null; },
    open(p, f) { const was = stack.length; if (stack.at(-1) === p) return; stack.push(p); done = f ?? done; draw(); if (!was) tell(true, p); },
    back() { const p = stack.pop(); if (!p) return; draw(); if (!stack.length) { tell(false, p); const f = done; done = undefined; f?.(); } },
    close() { stack.length = Math.min(stack.length, 1); api.back(); },
    dispose() { for (const f of offs) f(); root.remove(); },
  };
  const fresh = () => { for (const f of live) f(); }, pace = setInterval(() => { if (stack.at(-1) === 'bag') for (const f of live) if (f.stale?.()) f(); }, 250), offs = [() => clearInterval(pace), onLang(draw), d.net.on('link', () => { const p = stack[0]; if (d.net.state.link === 'open' && p && d.inGame()) tell(true, p); }), d.net.on('self', () => { if (stack.at(-1) === 'bag' || stack.at(-1) === 'crate') fresh(); }), d.net.on('note', (topic, v) => { if (topic !== 'crate') return; const x = v as { id: number; slots: (Record<string, number> | null)[] }; crate = { id: x.id, slots: (x.slots ?? []).map((q) => ({ item: q?.item ?? q?.Item ?? 0, n: q?.n ?? q?.N ?? 0, wear: q?.wear ?? q?.Wear ?? 0 })) }; if (stack.at(-1) === 'crate') fresh(); else if (!stack.length && d.inGame()) api.open('crate'); }), d.net.on('mates', fresh), d.net.on('quests', fresh), d.net.on('world', fresh)];
  return api;
}
