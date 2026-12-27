/** Стартовый экран: окно ночного вагона и половина билета. Выбор куртки меняет половину: левая горчичная, правая синяя. */
import { el, Num, svg } from './dom.ts';
import { getLang, onLang, setLang, t, type Lang } from './i18n.ts';
import { cleanName, half, jacket, NAME_MAX, person, punch } from './ticket.ts';
import { icon } from './icons.ts';

export interface Start { root: HTMLElement; show(v: boolean): void; /** Загрузка идёт, пока заполняют билет: тонкая черта под кнопкой. */ progress(p: number): void; /** Куртку заняли: в следующий раз предложить другую. */ swap(): void; dispose(): void }
const ring = () => svg('<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M52 5C24 4 6 22 5 49c-1 28 19 46 46 46 26 0 44-19 44-45C95 24 78 7 47 8"/></svg>', 'ring');
export function createStart(parent: Element, go: (name: string, hero: number, fig: number) => void, settings: () => void, setLangUser: (l: Lang) => void): Start {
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
  const fDep = fact('03:33'), fg = el('fieldset', 'tk-figs', facts.parentElement!), figs = ([1, 0] as const).map((k) => { const l = el('label', '', fg), r = el('input', '', l); r.type = 'radio'; r.name = 'fig'; r.value = String(k); l.append(person(k), ring()); r.onchange = () => { own = true; setFig(k); }; return { r, k }; });

  const nm = el('label', 'tk-name', b), nmL = el('small', '', nm), nmBox = el('div', 'tk-punch', nm), cv = el('canvas', '', nmBox), hint = el('em', '', nmBox);
  const inp = el('input', '', nmBox); inp.maxLength = NAME_MAX + 4; inp.autocomplete = 'off'; inp.spellcheck = false; inp.enterKeyHint = 'done'; inp.setAttribute('autocapitalize', 'characters'); inp.setAttribute('autocorrect', 'off');

  const jk = el('fieldset', 'tk-jackets', b); const picks = ([0, 1] as const).map((k) => {
    const l = el('label', '', jk), r = el('input', '', l); r.type = 'radio'; r.name = 'jacket'; r.value = String(k); l.append(jacket(k));
    l.append(ring());
    return { r, s: el('span', '', l) };
  });

  const btn = el('button', 'go', col); btn.type = 'submit'; const btnT = el('span', '', btn), bar = new Num(btn, '--p', 0.01);
  const set = el('button', 'corner', root); set.type = 'button'; set.append(icon('gear')); set.onclick = settings;
  const lg = el('div', 'langs', root); const lb = (['uk', 'ru'] as const).map((l) => { const x = el('button', '', lg, l === 'uk' ? 'УКР' : 'РУС'); x.type = 'button'; x.onclick = () => { setLang(l); setLangUser(l); }; return [l, x] as const; });

  let hero = 0, fig = 1, own = false, asked = false; const mem = (() => { try { return JSON.parse(localStorage.getItem('kin.me') ?? '{}') as { name?: string; hero?: number; fig?: number }; } catch { return {}; } })();
  inp.value = cleanName(mem.name ?? '').toUpperCase(); hero = mem.hero === 1 ? 1 : 0; if (mem.fig === 0 || mem.fig === 1) { fig = mem.fig; own = true; }
  const draw = () => { punch(cv, inp.value, document.activeElement === inp); hint.hidden = inp.value.length > 0; const no = !inp.value.trim(); btn.classList.toggle('waits', no); if (!no && asked) { asked = false; nm.classList.remove('ask'); hint.textContent = t('ui.ticket.name'); } };
  const place = () => { carT.textContent = `${t('ui.ticket.car')} 2, ${t('ui.ticket.seat').toLowerCase()} ${hero ? 14 : 13}`; };
  const setFig = (k: number) => { fig = k; for (const f of figs) f.r.checked = f.k === k; };
  // Пока фигуру не выбрали сами, она идёт за курткой так же, как в createPartner.
  const setHero = (k: number) => { hero = k; tk.root.classList.toggle('right', k === 1); picks[k]!.r.checked = true; place(); if (!own) setFig(1 - k); else setFig(fig); dest.dataset.half = k ? 'r' : 'l'; };
  inp.oninput = () => { const v = cleanName(inp.value).toUpperCase(); if (v !== inp.value) inp.value = v; draw(); };
  inp.onfocus = inp.onblur = draw;
  picks.forEach((p, k) => (p.r.onchange = () => setHero(k)));
  col.onsubmit = (e) => { e.preventDefault(); const name = inp.value.trim(); if (!name) { asked = true; hint.textContent = t('ui.ticket.ask'); nm.classList.remove('ask'); void nm.offsetWidth; nm.classList.add('ask'); inp.focus(); return; } inp.blur(); keep(); go(name, hero, fig); };

  const keep = () => { try { localStorage.setItem('kin.me', JSON.stringify({ ...mem, name: inp.value.trim(), hero, fig })); } catch { /* частный режим */ } };
  const words = () => {
    h1.textContent = t('ui.title'); pic.setAttribute('aria-label', t('ui.title')); kind.textContent = t('ui.ticket.kind'); no.textContent = `${t('ui.ticket.no')} № 033313`; lineT.textContent = t('ui.ticket.line'); place(); fg.setAttribute('aria-label', t('ui.ticket.fig')); for (const f of figs) f.r.setAttribute('aria-label', t(`ui.fig.${f.k}`));
    toL.textContent = t('ui.ticket.to'); destT.textContent = t('ui.ticket.dest'); fDep.textContent = t('ui.ticket.dep');
    nmL.textContent = t('ui.ticket.pass'); hint.textContent = t(asked ? 'ui.ticket.ask' : 'ui.ticket.name'); inp.setAttribute('aria-label', t('ui.ticket.pass')); jk.setAttribute('aria-label', t('ui.ticket.jacket'));
    picks.forEach((p, k) => (p.s.textContent = t(`ui.jacket.${k}`))); btnT.textContent = t('ui.start.go'); set.setAttribute('aria-label', t('ui.start.settings'));
    for (const [l, x] of lb) x.setAttribute('aria-pressed', String(l === getLang()));
  };
  words(); setHero(hero); const off = onLang(words);
  const ro = new ResizeObserver(draw); ro.observe(nmBox); void document.fonts?.ready.then(draw);
  // Билет показываем целиком и сразу весь: шрифт готов и нарисован. Не дождались — показываем как есть.
  const whole = () => { if (!root.classList.contains('whole')) root.classList.add('whole'); }; void document.fonts?.ready.then(() => requestAnimationFrame(() => requestAnimationFrame(whole))); setTimeout(whole, 1500);
  return { root, show(v) { root.hidden = !v; if (v) draw(); }, progress(p) { bar.set(p); btn.classList.toggle('loads', p < 1); }, swap() { hero = 1 - hero; keep(); }, dispose() { off(); ro.disconnect(); root.remove(); } };
}
