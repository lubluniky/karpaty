/** Стартовый экран: окно ночного вагона и половина билета. Место меняет половину: 13 — левая, 14 — правая. Кто ты в дороге, решают на следующем экране (choose.ts). */
import { el, Num, svg } from './dom.ts';
import { getLang, onLang, setLang, t, type Lang } from './i18n.ts';
import { cleanName, half, NAME_MAX, punch } from './ticket.ts';
import { icon } from './icons.ts';

export interface Start { root: HTMLElement; show(v: boolean): void; /** Загрузка идёт, пока заполняют билет: тонкая черта под кнопкой. */ progress(p: number): void; /** Место заняли: в следующий раз предложить другое. */ swap(): void; dispose(): void }
const ring = () => svg('<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M52 5C24 4 6 22 5 49c-1 28 19 46 46 46 26 0 44-19 44-45C95 24 78 7 47 8"/></svg>', 'ring');
export function createStart(parent: Element, go: (name: string, hero: number) => void, settings: () => void, setLangUser: (l: Lang) => void): Start {
  const root = el('section', 'start', parent); root.dataset.ui = '';
  const pic = el('div', 'start-bg', root); pic.setAttribute('role', 'img');
  const h1 = el('h1', 'sr', root);
  const col = el('form', 'start-col', root);
  const tk = half(col), b = tk.body;

  const head = el('div', 'tk-head', b), kind = el('b', '', head), no = el('span', '', head);
  const line = el('div', 'tk-line', b), lineT = el('span', '', line), carT = el('span', '', line);
  const to = el('div', 'tk-to', b), toL = el('small', '', to), dest = el('div', 'tk-dest', to), destT = el('span', '', dest);
  const facts = el('dl', 'tk-facts', b);
  const fact = (v: string) => { const d = el('div', '', facts); const k = el('dt', '', d); el('dd', '', d, v); return k; };
  const fDep = fact('03:33');

  const nm = el('label', 'tk-name', b), nmL = el('small', '', nm), nmBox = el('div', 'tk-punch', nm), cv = el('canvas', '', nmBox), hint = el('em', '', nmBox);
  const inp = el('input', '', nmBox); inp.maxLength = NAME_MAX + 4; inp.autocomplete = 'off'; inp.spellcheck = false; inp.enterKeyHint = 'done'; inp.setAttribute('autocapitalize', 'characters'); inp.setAttribute('autocorrect', 'off');

  // Имена классов и поля прежние, со времён курток: по ним билет заполняют проверки из tools/qa.
  const jk = el('fieldset', 'tk-jackets', b); const picks = ([0, 1] as const).map((k) => {
    const l = el('label', '', jk), r = el('input', '', l); r.type = 'radio'; r.name = 'jacket'; r.value = String(k); el('b', '', l, String(13 + k));
    l.append(ring());
    return { l, r, s: el('span', '', l) };
  });

  const btn = el('button', 'go', col); btn.type = 'submit'; const btnT = el('span', '', btn), bar = new Num(btn, '--p', 0.01);
  const set = el('button', 'corner', root); set.type = 'button'; set.append(icon('gear')); set.onclick = settings;
  const lg = el('div', 'langs', root); const lb = (['uk', 'ru'] as const).map((l) => { const x = el('button', '', lg, l === 'uk' ? 'УКР' : 'РУС'); x.type = 'button'; x.onclick = () => { setLang(l); setLangUser(l); }; return [l, x] as const; });

  let hero = 0, asked = false, seats: string[] = [], holds: number[] = [], chosen = false, both = 0; const mem = (() => { try { return JSON.parse(localStorage.getItem('kin.me') ?? '{}') as { name?: string; hero?: number }; } catch { return {}; } })();
  inp.value = cleanName(mem.name ?? '').toUpperCase(); hero = mem.hero === 1 ? 1 : 0;
  const draw = () => { punch(cv, inp.value, document.activeElement === inp); hint.hidden = inp.value.length > 0; const no = !inp.value.trim(); btn.classList.toggle('waits', no); if (!no && asked) { asked = false; nm.classList.remove('ask'); hint.textContent = t('ui.ticket.name'); } };
  const place = () => { carT.textContent = `${t('ui.ticket.car')} 2, ${t('ui.ticket.seat').toLowerCase()} ${hero ? 14 : 13}`; };
  // Кто уже сидит, говорит хост: свободная половина ложится в руку сама, занятую не взять. Своё место после обновления страницы ещё числится за нами.
  const taken = (k: number) => !!seats[k] && cleanName(seats[k]!).toUpperCase().trim() !== inp.value.trim();
  const sit = () => picks.forEach((p, k) => { const no = taken(k); p.r.disabled = no; p.l.classList.toggle('no', no); p.s.textContent = no ? seats[k]! : t(holds[k] && (k !== hero || chosen || both > 1) ? 'ui.ticket.mate' : k === hero ? 'ui.ticket.yours' : 'ui.ticket.free'); });
  const move = () => { if (taken(hero) && !taken(1 - hero)) setHero(1 - hero); else sit(); };
  const setHero = (k: number) => { hero = k; tk.root.classList.toggle('right', k === 1); picks[k]!.r.checked = true; place(); sit(); dest.dataset.half = k ? 'r' : 'l'; };
  inp.oninput = () => { const v = cleanName(inp.value).toUpperCase(); if (v !== inp.value) inp.value = v; draw(); };
  inp.onfocus = inp.onblur = draw;
  picks.forEach((p, k) => (p.r.onchange = () => { chosen = true; setHero(k); ask(); }));
  /** Пока оба с билетами в руках, сервер помнит, какая страница держит какое место и кто взял его раньше (first). Уступает второй, и только пока сам место не нажимал. */
  const page = Math.floor(Math.random() * 2 ** 31) + 1;
  const ask = () => {
    if (root.hidden || document.hidden) return; const k = hero;
    void fetch(`./stats?hold=${page}&seat=${k}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((j: { seats?: string[]; holds?: number[]; first?: boolean } | null) => {
      if (!Array.isArray(j?.seats) || k !== hero) return; const h = Array.isArray(j.holds) ? j.holds.map(Number) : [], news = j.seats.join() !== seats.join() || h.join() !== holds.join(); seats = j.seats.map(String); holds = h; both = h[k] ? both + 1 : 0;
      if (j.first === false && !chosen && holds[1 - k] === 0 && !seats[1 - k]) { setHero(1 - k); ask(); } else { if (news || both === 2) move(); if (both === 1 && !chosen) setTimeout(ask, 700); } // открыли разом: второй уже пересаживается, под своим местом «друг» не мелькает
    }, () => {});
  };
  ask(); const asks = setInterval(ask, 2500);
  col.onsubmit = (e) => { e.preventDefault(); const name = inp.value.trim(); if (!name) { asked = true; hint.textContent = t('ui.ticket.ask'); nm.classList.remove('ask'); void nm.offsetWidth; nm.classList.add('ask'); inp.focus(); return; } inp.blur(); keep(); clearInterval(asks); go(name, hero); };

  const keep = () => { try { localStorage.setItem('kin.me', JSON.stringify({ ...mem, name: inp.value.trim(), hero })); } catch { /* частный режим */ } };
  const words = () => {
    h1.textContent = t('ui.title'); pic.setAttribute('aria-label', t('ui.title')); kind.textContent = t('ui.ticket.kind'); no.textContent = `${t('ui.ticket.no')} № 033313`; lineT.textContent = t('ui.ticket.line'); place();
    toL.textContent = t('ui.ticket.to'); destT.textContent = t('ui.ticket.dest'); fDep.textContent = t('ui.ticket.dep');
    nmL.textContent = t('ui.ticket.pass'); hint.textContent = t(asked ? 'ui.ticket.ask' : 'ui.ticket.name'); inp.setAttribute('aria-label', t('ui.ticket.pass')); jk.setAttribute('aria-label', t('ui.ticket.seat'));
    sit(); btnT.textContent = t('ui.start.go'); set.setAttribute('aria-label', t('ui.start.settings'));
    for (const [l, x] of lb) x.setAttribute('aria-pressed', String(l === getLang()));
  };
  words(); setHero(hero); const off = onLang(words);
  const ro = new ResizeObserver(draw); ro.observe(nmBox); void document.fonts?.ready.then(draw);
  // Билет показываем целиком и сразу весь: шрифт готов и нарисован. Не дождались — показываем как есть.
  const whole = () => { if (!root.classList.contains('whole')) root.classList.add('whole'); }; void document.fonts?.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(whole))); setTimeout(whole, 1500);
  return { root, show(v) { root.hidden = !v; if (v) draw(); }, progress(p) { bar.set(p); btn.classList.toggle('loads', p < 1); }, swap() { hero = 1 - hero; keep(); }, dispose() { off(); clearInterval(asks); ro.disconnect(); root.remove(); } };
}
