/** Что приходит редко и на бумаге: листок, личное место, оборот билета, снимки, последняя страница главы. Слова владельца показываем как есть и нигде не храним. */
import type { Net, NetEntity } from '../net/types.ts';
import { el, Flag, Txt } from './dom.ts';
import { onLang, t } from './i18n.ts';
import { setNames } from './who.ts';

const LAST = 5, END_WAIT = 17, STATS = ['Together', 'Chopped', 'Stoked', 'Built', 'Revives', 'Faded', 'Wipes'] as const;
type End = { chapter: number; next: number; stats?: Partial<Record<(typeof STATS)[number], number>> };
interface Hooks { theme(which: 'open' | 'end' | null): void; /** Строка внизу, как субтитр. */ line(text: string, seconds: number, who?: string): void; /** Шум рации. */ radio(): void; finished(): void; /** Остались в поезде. */ stay(): void; /** К билету. */ exit(): void }
export interface Papers { /** Игра не слушает: открыто письмо или страница главы. */ readonly busy: boolean; /** Открыт листок: ходить можно. */ readonly note: boolean; /** Esc. Правда, если было что закрыть. */ close(): boolean; /** Нажали на вещь ещё раз: личный листок убираем у себя, напарник читает дальше. Правда, если нажатие ушло на это. */ fold(): boolean; update(dt: number): void; dispose(): void }
/** Снимок владельца: адрес живёт недолго, поэтому грузим сразу и держим в памяти, мимо кэша. Не вышло — null, без слов в журнал. */
const picture = async (url: string): Promise<HTMLImageElement | null> => { try { const r = await fetch(url, { cache: 'no-store' }); if (!r.ok) return null; const i = new Image(); i.src = URL.createObjectURL(await r.blob()); try { await i.decode(); } catch { URL.revokeObjectURL(i.src); return null; } return i; } catch { return null; } };
const drop = (i: HTMLImageElement | null) => { if (i) { i.remove(); URL.revokeObjectURL(i.src); } };
export function createPapers(parent: Element, net: Net, on: Hooks): Papers {
  const s = net.state;
  // листок в руках: мир идёт дальше, отошёл — убрал
  const leaf = el('section', 'leaf', parent), page = el('div', 'leaf-page', leaf), lT = new Txt(el('h2', '', page)), lP = new Txt(el('p', '', page)), fLeaf = new Flag(leaf, 'on'); page.dataset.ui = '';
  let id = '', title = '', key = '', own = '', hold = 0, hp = 0, img: HTMLImageElement | null = null, turnOf = 0, born = 0; const at = { x: 0, z: 0, f: 0 };
  const read = () => { const h = title && t(title); lT.set(h || ''); lP.set(own || (key && t(key))); };
  const put = () => { id = ''; hold = 0; fLeaf.set(false); };
  /** Открыть листок там, где стоим. Длинный текст мельчает, пока не влезет. */
  const lay = (sec: number) => { const me = s.entities.get(s.me); if (me) { at.x = me.x; at.z = me.z; at.f = me.frame; } if (!fLeaf.on) hp = s.self.hp; read(); page.classList.toggle('shot', img !== null); page.classList.toggle('mute', img !== null && !own && !key); hold = sec; let k = 1; page.style.fontSize = ''; while (k > 0.66 && page.scrollHeight > page.clientHeight + 1) page.style.fontSize = `${(k -= 0.06).toFixed(2)}em`; fLeaf.set(true); };
  /** Личное место: слова владельца или свои, снимок рядом. Открывается обоим, и тому, кто стоит далеко, поэтому первые секунды от шага не уходит. */
  const place = async (q: { key: string; personal?: string; text?: string; photo?: string; by?: number }) => {
    if (fLeaf.on && id === `place.${q.personal ?? ''}`) return; // уже читаем: второй нажал для себя
    born = performance.now(); const n = ++turnOf, words = q.text?.trim() ?? '', show = (i: HTMLImageElement | null, w: string, k: string) => { drop(img); img = i; if (i) page.prepend(i); id = `place.${q.personal ?? ''}`; title = ''; own = w; key = k; lay(q.by === s.me ? 0 : Math.min(20, 6 + (w || (k && t(k))).length / 14)); };
    if (words || !q.photo) show(null, words, words ? '' : q.key); if (!q.photo) return;
    const i = await picture(q.photo); if (n !== turnOf || gone) { drop(i); return; } if (words) { if (i && fLeaf.on) show(i, words, ''); else drop(i); } else show(i, '', i ? '' : q.key);
  }; let gone = false;
  page.addEventListener('pointerup', put);
  // письмо и снимки: на весь экран
  const full = el('section', 'back', parent), card = el('div', 'back-page', full); full.hidden = true; full.dataset.ui = ''; let pics: { img: HTMLImageElement; caption: string }[] = [], pic = -1, opened = 0;
  const show = () => { full.hidden = false; opened = performance.now(); };
  const letter = (q: { text?: string[]; sign?: string }) => { pic = -1; card.className = 'back-page'; card.replaceChildren(); el('small', '', card, t('letter.back')); for (const x of q.text?.length ? q.text : [t('letter.default')]) el('p', '', card, x); if (q.sign) el('b', '', card, q.sign); show(); };
  const photo = () => { const q = pics[pic]!; card.className = 'back-page pic'; card.replaceChildren(); card.append(q.img); if (q.caption) el('p', '', card, q.caption); show(); };
  const turn = () => { if (performance.now() - opened < 350) return; if (pics.length && ++pic < pics.length) photo(); else { full.hidden = true; card.replaceChildren(); for (const q of pics) drop(q.img); pics = []; pic = -1; } };
  full.addEventListener('pointerup', turn);
  // последняя страница главы
  const end = el('section', 'fin', parent), eC = new Txt(el('span', 'load-time', end)), eH = new Txt(el('h2', '', end)), list = el('dl', '', end), eN = new Txt(el('p', '', end)), go = el('button', 'go', end), gT = new Txt(el('span', '', go)), off = el('button', 'off', end), oT = new Txt(off), fEnd = new Flag(end, 'on'); go.type = off.type = 'button'; end.hidden = true; end.dataset.ui = '';
  let fin: End | null = null, wait = 0, theme = '', heard = 0;
  const count = (k: (typeof STATS)[number], v: number) => (k === 'Together' ? t('ui.fin.min', { n: Math.round(v / 60) }) : String(Math.round(v)));
  const last = () => { if (!fin) return; const c = fin.chapter; eC.set(c === LAST ? t('ui.fin.time') : `${t(`ui.fin.end.${c}`)} · ${t('ui.fin.time')}`); eH.set(t(`chapter.${c}`)); list.replaceChildren(); for (const k of STATS) { const v = fin.stats?.[k] ?? 0; if (Math.round(k === 'Together' ? v / 60 : v) < 1) continue; const r = el('div', '', list); el('dt', '', r, t(`ui.fin.${k}`)); el('dd', '', r, count(k, v)); }
    const n = fin.next, name = n ? t(`chapter.${n}`) : ''; eN.set(c === LAST ? '' : n && !name.startsWith('chapter.') ? t('ui.fin.next', { name }) : t('ui.fin.later')); gT.set(t(c === LAST ? 'ui.fin.bye' : 'ui.fin.stay')); go.hidden = n !== 0; oT.set(t('ui.pause.exit')); off.hidden = n !== 0 || c === LAST; };
  const leave = () => { if (!fin) return; if (fin.chapter !== LAST) on.theme(null); fin = null; end.hidden = true; fEnd.set(false); };
  go.addEventListener('click', () => { const c = fin?.chapter; leave(); if (c && c !== LAST) on.stay(); }); off.addEventListener('click', on.exit);
  // конец игры: музыка доигрывает на солнце, страница позже или по касанию
  const early = () => { if (fin && fin.chapter === LAST && end.hidden && full.hidden && theme === '') wait = 0; }; addEventListener('pointerdown', early); addEventListener('keydown', early);
  const offs = [
    net.on('note', (topic, value) => {
      if (topic === 'note') { const q = value as { id: string; key: string; title?: string }; if (fLeaf.on && q.id === id) { put(); return; } turnOf++; drop(img); img = null; own = ''; id = q.id; key = q.key; title = q.title ?? ''; lay(0); }
      else if (topic === 'place') void place(value as Parameters<typeof place>[0]);
      else if (topic === 'names') setNames(value as { mustard?: string; blue?: string });
      else if (topic === 'radio') { const q = value as { text: string; n: number }; if (q.text) { on.line(q.text, Math.max(2, q.n / 10), 'ui.radio.vira'); on.radio(); } }
      else if (topic === 'letter') letter(value as { text?: string[]; sign?: string });
      else if (topic === 'photos') void Promise.all((value as { url: string; caption: string }[]).map(async (q) => ({ img: await picture(q.url), caption: q.caption }))).then((l) => { const got = l.filter((q): q is { img: HTMLImageElement; caption: string } => q.img !== null); if (gone || !got.length) { for (const q of got) drop(q.img); return; } pics = got; if (full.hidden) { pic = 0; photo(); } });
      else if (topic === 'chapter_end') { const q = value as End; if (fin?.chapter === q.chapter) { fin = q; last(); return; } if (heard === q.chapter && q.chapter !== LAST) return; /* уже прочли и остались в поезде */ fin = q; const again = heard === q.chapter; heard = q.chapter; theme = again ? '' : q.chapter === LAST ? 'end' : 'open'; wait = again ? 0 : q.chapter === LAST ? END_WAIT : 0; last(); if (q.chapter === LAST) on.finished(); }
    }),
    net.on('chapter', () => { if (fin && s.chapter !== fin.chapter) leave(); }),
    onLang(() => { if (fLeaf.on) read(); last(); }),
  ];
  let quiet = 0;
  return {
    get busy() { return !full.hidden || !end.hidden; }, get note() { return fLeaf.on; },
    close() { if (!full.hidden) { turn(); return true; } if (fLeaf.on) { put(); return true; } return false; },
    fold() { if (!fLeaf.on || !id.startsWith('place.')) return false; if (performance.now() - born > 500) put(); return true; }, // только что открыл напарник: нажимали, чтобы открыть, а не закрыть
    update(dt) {
      if (fLeaf.on) { if (hold > 0) hold -= dt; const hit = s.self.hp < hp - 3; hp = s.self.hp; if (hit) { put(); return; } /* ударили: бумага из глаз сразу */ const me: NetEntity | undefined = s.entities.get(s.me); if (!me || (me.state & 2) !== 0 || (hold <= 0 && (me.frame !== at.f || Math.hypot(me.x - at.x, me.z - at.z) > (id.startsWith('place.') ? 1.6 : 0.9)))) put(); }
      if (!fin || !full.hidden) return; // письмо открыто: и тема, и страница ждут
      if (theme === 'end') { theme = ''; on.theme('end'); }
      if (end.hidden) { if ((wait -= dt) > 0) return; end.hidden = false; quiet = 0; void end.offsetWidth; fEnd.set(true); fLeaf.set(false); }
      if (theme === 'open' && (quiet += dt) > 2) { theme = ''; on.theme('open'); }
    },
    dispose() { gone = true; setNames(null); drop(img); for (const f of offs) f(); removeEventListener('pointerdown', early); removeEventListener('keydown', early); leaf.remove(); full.remove(); end.remove(); },
  };
}
