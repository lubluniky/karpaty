/** Что приходит редко и на бумаге: листок, личное место, оборот билета, снимки, последняя страница главы. Слова владельца показываем как есть и нигде не храним. */
import type { Net, NetEntity } from '../net/types.ts';
import { el, Flag, Txt } from './dom.ts';
import { onLang, t } from './i18n.ts';

const LAST = 5, END_WAIT = 17, STATS = ['Together', 'Chopped', 'Stoked', 'Built', 'Revives', 'Faded', 'Wipes'] as const;
type End = { chapter: number; next: number; stats?: Partial<Record<(typeof STATS)[number], number>> };
interface Hooks { theme(which: 'open' | 'end' | null): void; /** Строка внизу, как субтитр. */ line(text: string, seconds: number): void; finished(): void }
export interface Papers { /** Игра не слушает: открыто письмо или страница главы. */ readonly busy: boolean; /** Открыт листок: ходить можно. */ readonly note: boolean; /** Esc. Правда, если было что закрыть. */ close(): boolean; update(dt: number): void; dispose(): void }
export function createPapers(parent: Element, net: Net, on: Hooks): Papers {
  const s = net.state;
  // листок в руках: мир идёт дальше, отошёл — убрал
  const leaf = el('section', 'leaf', parent), page = el('div', 'leaf-page', leaf), lT = new Txt(el('h2', '', page)), lP = new Txt(el('p', '', page)), fLeaf = new Flag(leaf, 'on'); page.dataset.ui = '';
  let id = '', title = '', key = ''; const at = { x: 0, z: 0, f: 0 };
  const read = () => { const h = title && t(title); lT.set(h || ''); lP.set(t(key)); };
  page.addEventListener('pointerup', () => { id = ''; fLeaf.set(false); });
  // письмо и снимки: на весь экран
  const full = el('section', 'back', parent), card = el('div', 'back-page', full); full.hidden = true; full.dataset.ui = ''; let pics: { url: string; caption: string }[] = [], pic = -1, opened = 0;
  const show = () => { full.hidden = false; opened = performance.now(); };
  const letter = (q: { text?: string[]; sign?: string }) => { pic = -1; card.className = 'back-page'; card.replaceChildren(); el('small', '', card, t('letter.back')); for (const x of q.text?.length ? q.text : [t('letter.default')]) el('p', '', card, x); if (q.sign) el('b', '', card, q.sign); show(); };
  const photo = () => { const q = pics[pic]!; card.className = 'back-page pic'; card.replaceChildren(); const i = el('img', '', card); i.alt = q.caption; i.src = q.url; if (q.caption) el('p', '', card, q.caption); show(); };
  const turn = () => { if (performance.now() - opened < 350) return; if (pics.length && ++pic < pics.length) photo(); else { full.hidden = true; card.replaceChildren(); pics = []; pic = -1; } };
  full.addEventListener('pointerup', turn);
  // последняя страница главы
  const end = el('section', 'fin', parent), eC = new Txt(el('span', 'load-time', end)), eH = new Txt(el('h2', '', end)), list = el('dl', '', end), eN = new Txt(el('p', '', end)), go = el('button', 'go', end), gT = new Txt(el('span', '', go)), fEnd = new Flag(end, 'on'); go.type = 'button'; end.hidden = true; end.dataset.ui = '';
  let fin: End | null = null, wait = 0, theme = '', heard = 0;
  const count = (k: (typeof STATS)[number], v: number) => (k === 'Together' ? t('ui.fin.min', { n: Math.round(v / 60) }) : String(Math.round(v)));
  const last = () => { if (!fin) return; const c = fin.chapter; eC.set(t('ui.fin.time')); eH.set(t(`chapter.${c}`)); list.replaceChildren(); for (const k of STATS) { const v = fin.stats?.[k] ?? 0; if (Math.round(k === 'Together' ? v / 60 : v) < 1) continue; const r = el('div', '', list); el('dt', '', r, t(`ui.fin.${k}`)); el('dd', '', r, count(k, v)); }
    const n = fin.next, name = n ? t(`chapter.${n}`) : ''; eN.set(c === LAST ? '' : n && !name.startsWith('chapter.') ? t('ui.fin.next', { name }) : t('ui.fin.later')); gT.set(t(c === LAST ? 'ui.fin.bye' : 'ui.fin.stay')); go.hidden = n !== 0; };
  const leave = () => { if (!fin) return; if (fin.chapter !== LAST) on.theme(null); fin = null; end.hidden = true; fEnd.set(false); };
  go.addEventListener('click', leave);
  // конец игры: музыка доигрывает на солнце, страница позже или по касанию
  const early = () => { if (fin && fin.chapter === LAST && end.hidden && full.hidden && theme === '') wait = 0; }; addEventListener('pointerdown', early); addEventListener('keydown', early);
  const offs = [
    net.on('note', (topic, value) => {
      if (topic === 'note') { const q = value as { id: string; key: string; title?: string }; if (fLeaf.on && q.id === id) { id = ''; fLeaf.set(false); return; } id = q.id; key = q.key; title = q.title ?? ''; const me = s.entities.get(s.me); if (me) { at.x = me.x; at.z = me.z; at.f = me.frame; } read(); fLeaf.set(true); }
      else if (topic === 'place') { const q = value as { key: string; text?: string; photo?: string }; if (q.photo) { pics = [{ url: q.photo, caption: q.text ?? '' }]; pic = 0; photo(); } else { const w = q.text || t(q.key); on.line(w, Math.max(4, 1.6 + w.length * 0.062)); } }
      else if (topic === 'radio') { const q = value as { text: string; n: number }; if (q.text) on.line(q.text, Math.max(3, q.n / 10)); }
      else if (topic === 'letter') letter(value as { text?: string[]; sign?: string });
      else if (topic === 'photos') { const q = value as { url: string; caption: string }[]; if (!q.length) return; if (full.hidden) { pics = q; pic = 0; photo(); } else pics = q; }
      else if (topic === 'chapter_end') { const q = value as End; if (fin?.chapter === q.chapter) { fin = q; last(); return; } fin = q; const again = heard === q.chapter; heard = q.chapter; theme = again ? '' : q.chapter === LAST ? 'end' : 'open'; wait = again ? 0 : q.chapter === LAST ? END_WAIT : 0; last(); if (q.chapter === LAST) on.finished(); }
    }),
    net.on('chapter', () => { if (fin && s.chapter !== fin.chapter) leave(); }),
    onLang(() => { if (fLeaf.on) read(); last(); }),
  ];
  let quiet = 0;
  return {
    get busy() { return !full.hidden || !end.hidden; }, get note() { return fLeaf.on; },
    close() { if (!full.hidden) { turn(); return true; } if (fLeaf.on) { id = ''; fLeaf.set(false); return true; } return false; },
    update(dt) {
      if (fLeaf.on) { const me: NetEntity | undefined = s.entities.get(s.me); if (!me || me.frame !== at.f || Math.hypot(me.x - at.x, me.z - at.z) > 0.9 || (me.state & 2) !== 0) { id = ''; fLeaf.set(false); } }
      if (!fin || !full.hidden) return; // письмо открыто: и тема, и страница ждут
      if (theme === 'end') { theme = ''; on.theme('end'); }
      if (end.hidden) { if ((wait -= dt) > 0) return; end.hidden = false; quiet = 0; void end.offsetWidth; fEnd.set(true); fLeaf.set(false); }
      if (theme === 'open' && (quiet += dt) > 2) { theme = ''; on.theme('open'); }
    },
    dispose() { for (const f of offs) f(); removeEventListener('pointerdown', early); removeEventListener('keydown', early); leaf.remove(); full.remove(); end.remove(); },
  };
}
