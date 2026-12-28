/** Экран выбора: шестеро сидят в тёмном вагоне, фонарь находит одного, и тот поднимает голову. Картинки печёт client/src/ui/bake.
 *  В это время страница занята загрузкой главы, поэтому всё, что движется, — CSS на transform и opacity: его ведёт браузер сам. */
import { Do, type Mate } from '../net/proto.gen.ts';
import type { Net } from '../net/types.ts';
import { el, Flag, Txt } from './dom.ts';
import { cover, deed, HEROES, pairOf, seatedOrder, shapeOf, whoAt, type Frame, type Shape } from './heroes.ts';
import { onLang, t } from './i18n.ts';
import { cone, glowAt, spot, windowAt } from './spot.ts';
import type { UiHooks } from './types.ts';
import { nameOf } from './who.ts';

export interface Choose { /** Экран на глазах: игра под ним не слушает. */ readonly open: boolean; /** Билет сдан: ждём, что скажет сервер. */ start(): void; dispose(): void }
/** Что значит item у Do.choose. */
const LIGHT = 0, TAKE = 1, DROP = 2, GO = 3;
const DIR = '/assets/ui/choose/', HOLD = 2600, OUT = 1500, ASK = 2000; // мс: сколько видна связка пары, как гаснет лампа, сколько ждём ответа сервера

/** Раскладка, пока настоящая не пришла: шестеро в ряд. */
const plain = (size: [number, number]): Frame => ({ size, people: Object.fromEntries([2, 5, 1, 3, 4, 6].map((id, i) => { const x = 0.09 + i * 0.137; return [id, { rect: [x - 0.03, 0.08, 0.197, 0.7], face: [x + 0.035, 0.18, 0.067, 0.24], zone: [x, 0.1, 0.137, 0.55] }]; })) as Frame['people'] });
const PLAIN: Record<Shape, Frame> = { wide: plain([1824, 840]), tall: plain([2388, 1668]) };

export function createChoose(parent: Element, net: Net, play: NonNullable<UiHooks['onChoose']>): Choose {
  const root = el('section', 'choose', parent); root.hidden = true; root.dataset.ui = '';
  const stage = el('div', 'cz-stage', root), dark = el('img', 'cz-dark', stage), breath = el('div', 'cz-all', stage), people = el('div', 'cz-all', stage), chilled = el('div', 'cz-all', stage), shades = el('div', 'cz-all', stage);
  for (const i of [dark]) { i.alt = ''; i.draggable = false; }
  const beam = (cls: string) => {
    const air = el('div', `cz-cone ${cls}`, stage); el('i', '', air); // свет в воздухе: от фонаря к пятну
    const b = el('div', `cz-beam ${cls}`, stage), jit = el('div', 'cz-jit', b), lit = el('img', '', el('div', 'cz-lit', el('div', 'cz-unjit', jit))); lit.alt = ''; lit.draggable = false;
    el('i', 'cz-dust', jit); el('i', 'cz-dust far', jit); el('i', 'cz-flare', b); return { b, air, airOn: new Flag(air, 'on'), airIdle: new Flag(air, 'idle'), lit, on: new Flag(b, 'on'), held: new Flag(b, 'held'), idle: new Flag(b, 'idle') };
  };
  const theirs = beam('pal'), mine = beam('me');
  const tags = el('div', 'cz-all', stage), zones = el('div', 'cz-all', stage); zones.setAttribute('role', 'group');
  const spots = HEROES.map((k, id) => {
    if (!id) return null; const air = el('i', 'cz-breath', breath), pic = el('img', 'cz-who', people), icy = el('img', 'cz-who', chilled), shade = el('img', 'cz-shade', shades), tag = el('b', 'cz-tag', tags), z = el('button', 'cz-zone', zones); pic.alt = icy.alt = shade.alt = ''; pic.draggable = icy.draggable = shade.draggable = false; z.type = 'button';
    z.onfocus = () => { if (z.matches(':focus-visible')) look(id); }; z.onclick = (e) => { if (e.detail === 0) { look(id); act(); } }; // палец и мышь идут через up
    return { k, air, pic, icy, shade, up: new Flag(shade, 'up'), dim: new Flag(shade, 'aside'), icyOn: new Flag(icy, 'on'), tag: new Txt(tag), tagOn: new Flag(tag, 'on'), tagMine: new Flag(tag, 'mine'), tagLook: new Flag(tag, 'look'), z, lit: new Flag(pic, 'on'), cold: new Flag(pic, 'cold') };
  });
  // слова
  const top = el('div', 'cz-top', root), state = new Txt(el('p', 'cz-state', top)), mode = el('fieldset', 'cz-mode', top), modeSay = new Txt(el('small', '', mode));
  const modes = ([1, 2] as const).map((n) => { const l = el('label', '', mode), r = el('input', '', l); r.type = 'radio'; r.name = 'mode'; r.onchange = () => { net.act({ do: Do.mode, n }); modeSay.set(t(`ui.choose.mode.${n}.more`)); }; return { n, r, s: new Txt(el('span', '', l)) }; });
  const ask = el('div', 'cz-ask', root), askT = new Txt(el('b', '', ask)), howT = new Txt(el('p', '', ask)), askOn = new Flag(ask, 'on');
  const card = el('div', 'cz-card', root), cardOn = new Flag(card, 'on'), worded = new Flag(root, 'worded'), h = el('h2', '', card), name = new Txt(el('span', '', h)), trade = new Txt(el('em', '', h)), why = new Txt(el('p', 'cz-why', card));
  const does = el('p', 'cz-does', card), skill = new Txt(el('b', '', does)), doesT = new Txt(el('span', '', does)), trait = new Txt(el('p', 'cz-trait', card));
  const pair = el('div', 'cz-pair', card), pairT = new Txt(el('b', '', pair)), pairP = new Txt(el('span', '', pair)), pairOn = new Flag(pair, 'on');
  const deeds = el('div', 'cz-deeds', card), busy = new Txt(el('p', '', deeds)), drop = el('button', 'cz-drop', deeds), dropT = new Txt(drop), go = el('button', 'go', deeds), goT = new Txt(el('span', '', go)); drop.type = go.type = 'button';
  const say = el('p', 'sr', root), said = new Txt(say); say.setAttribute('aria-live', 'polite');

  // Проверки и боты берут персонажа сами (game/entry.ts), экран им не нужен. &choose=1 — показать всё равно.
  const q = new URLSearchParams(location.search), auto = !q.has('choose') && ['auto', 'bot', 'who'].some((k) => q.has(k));
  let mateWas = [0, 0], waiting = false, shown = false, leaving = false, eye = 0, asked = -1, askedAt = 0, told = -1, tellT = 0, veil = 0, hold = 0, dwell = 0, shape: Shape | '' = '', frames = PLAIN, box = { x: 0, y: 0, w: 1, h: 1 };
  const me = (): Mate | undefined => net.state.mates.find((m) => m.id === net.state.me), mate = (): Mate | undefined => net.state.mates.find((m) => m.id !== net.state.me && (m.online || m.who));
  /** Кого держит второй. Ушёл, не доехав до «поехали» (eye ещё горит), — не держит никого: так же считает сервер. */
  const taken = (): number => { const m = mate(); return m && (m.online || !m.eye) ? m.who : 0; };
  /** Кого держу я: нажатое показываем сразу, правду потом скажет сервер. */
  const held = (): number => (asked >= 0 ? asked : me()?.who ?? 0);
  const frame = (): Frame => frames[shape || 'wide'];

  // ---- кадр
  const lay = () => {
    if (root.hidden) return; const w = root.clientWidth, hh = root.clientHeight; if (!w || !hh) return;
    const s = shapeOf(w, hh); if (s !== shape) { shape = s; paint(); } const f = frame(), P = (n: number) => `${(n * 100).toFixed(3)}%`; box = cover(w, hh, f.size); const D = f.people[1]!.zone[2] * box.w * 2.1, chin = Math.max(...Object.values(f.people).map((v) => v.face[1] + v.face[3]));
    stage.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.h}px;--w:${box.w}px;--h:${box.h}px;--d:${Math.round(D)}px;--wy:${Math.round(chin * box.h + D * 0.4)}px`; // ничей луч бродит под лицами, по рукам: осветит лицо — кажется, что человек проснулся, а слов рядом нет
    for (const [id, p] of spots.entries()) { if (!p) continue; const v = f.people[id]!, put = (e: HTMLElement, [x, y, a, b]: readonly number[]) => { Object.assign(e.style, { left: P(x!), top: P(y!), width: P(a!), height: P(b!) }); }; const chest = [v.zone[0], v.face[1] - 0.06, v.zone[2], 0.84 - v.face[1]] as const; /* дышит сам человек, а не весь кусок света вокруг него */ put(p.pic, v.rect); put(p.icy, v.rect); put(p.shade, v.rect); put(p.air, chest); put(p.z, v.zone); p.air.style.setProperty('--bx', `${-chest[0] * box.w}px`); p.air.style.setProperty('--by', `${-chest[1] * box.h}px`); Object.assign((p.tag.e as HTMLElement).style, { left: P(v.face[0] + v.face[2] / 2), top: P(v.face[1]) }); }
    // ничей луч ходит по пяти точкам, как в choose.css, и конус за ним
    [[0.13, 0.02], [0.34, 0], [0.52, 0.03], [0.72, 0.005], [0.87, 0.02]].forEach(([x, y], i) => stage.style.setProperty(`--c${i}`, ray(0, x! * box.w, Math.round(chin * box.h + D * 0.4) + y! * box.h)));
    aim();
  };
  const paint = () => {
    const at = (n: string) => `${DIR}${shape}-${n}.webp`, bg = `url("${new URL(at('dark'), document.baseURI).href}")`; dark.src = at('dark'); stage.style.setProperty('--dark', bg);
    for (const b of [mine, theirs]) { b.lit.onerror = () => { b.lit.onerror = null; b.lit.className = 'raw'; b.lit.src = at('dark'); }; b.lit.className = ''; b.lit.src = at('lit'); }
    for (const [id, p] of spots.entries()) if (p) { p.icy.removeAttribute('src'); p.pic.src = p.shade.src = at(String(id)); p.air.style.backgroundImage = bg; }
    chill();
  };
  /** Первый вечер: пока человек пишет имя на билете, картинки уже едут, и вагон открывается сразу. Кто здесь уже был, выбирать, скорее всего, не будет. */
  const warm = () => { let been = true; try { been = !!localStorage.getItem('kin.me'); } catch { /* частный режим */ } if (auto || been) return; const s = shapeOf(innerWidth, innerHeight); for (const n of ['dark', 'lit', 1, 2, 3, 4, 5, 6]) Object.assign(new Image(), { fetchPriority: n === 'dark' ? 'auto' : 'low', src: `${DIR}${s}-${n}.webp` }); };
  let glow: string[] = []; void Promise.all([spot(windowAt, [0, 0, 0], 3), spot(glowAt, [255, 218, 158], 2.4), spot(glowAt, [176, 206, 248], 2.4), cone([255, 204, 140]), cone([150, 195, 255]), cone([255, 255, 255], 6)]).then((u) => { glow = u; ['--spot', '--warm', '--cold', '--airy', '--icy', '--motes'].forEach((k, i) => { if (u[i]) root.style.setProperty(k, `url("${u[i]}")`); }); });
  /** Соседи освещены оба: в слое каждого второй ещё сидит с опущенной головой. Делим их мягкой границей посередине. */
  const part = (on: Set<number>) => {
    const f = frame(), o = seatedOrder(f); for (const [i, id] of o.entries()) {
      const p = spots[id], v = f.people[id]!; if (!p) continue; const at = (x: number, d: number) => `${(((x + d - v.rect[0]) / v.rect[2]) * 100).toFixed(1)}%`, l = on.has(id) && on.has(o[i - 1] ?? 0), r = on.has(id) && on.has(o[i + 1] ?? 0), x = v.zone[0], y = x + v.zone[2];
      for (const e of [p.pic, p.icy, p.shade]) e.style.setProperty('--part', l || r ? `linear-gradient(90deg,${l ? `transparent ${at(x, -0.014)},#000 ${at(x, 0.014)}` : '#000 0%'},${r ? `#000 ${at(y, -0.014)},transparent ${at(y, 0.014)}` : '#000 100%'})` : 'none');
    }
  };
  /** Кто только что погас, ещё виден четверть секунды: границу с соседом держим, пока он не исчезнет, иначе его слой ляжет соседу на лицо. */
  let lately = new Set<number>(), nowUp = '', splitT = 0;
  const split = (ids: number[]) => {
    const on = new Set(ids.filter(Boolean)), key = [...on].sort().join(); if (key !== nowUp) { nowUp = key; clearTimeout(splitT); splitT = window.setTimeout(() => { lately = on; part(on); }, 350); }
    for (const id of on) lately.add(id); part(lately);
  };
  /** Второй на связи — везём и холодные слои: свет его фонаря уже в картинке. */
  const chill = () => { if (!shape || !mate()?.online) return; for (const [id, p] of spots.entries()) if (p && frame().people[id]!.cold && !p.icy.src) p.icy.src = `${DIR}${shape}-${id}-cold.webp`; };
  const drain = () => { shape = ''; for (const i of root.querySelectorAll('img')) i.removeAttribute('src'); for (const p of spots) if (p) p.air.style.backgroundImage = ''; stage.style.removeProperty('--dark'); };
  const side = (id: number): number | undefined => { const z = frame().people[id]?.zone; return z && (z[0] + z[2] / 2) * 2 - 1; };
  /** Куда ложится пятно и откуда светит фонарь: у чистового кадра это сказано в раскладке, у чернового пятно на лице, фонарь за ближним верхним углом. */
  const from = (id: number): readonly [number, number] => { const v = frame().people[id || seatedOrder(frame())[0]!]!; return v.beam ? [v.beam[0] * box.w, v.beam[1] * box.h] : [(v.zone[0] + v.zone[2] / 2 < 0.5 ? -0.06 : 1.06) * box.w, -0.1 * box.h]; };
  /** Фонарь бывает и за целый кадр отсюда: там воздух светился бы без зрителей, а в кадр доходил бы один хвост. Конус начинаем у самого края, направление то же. */
  const edge = (o: number, v: number, s: number): number => (o < -0.1 * s ? (-0.1 * s - o) / (v - o) : o > 1.1 * s ? (1.1 * s - o) / (v - o) : 0);
  const ray = (id: number, x: number, y: number): string => { const [p, q] = from(id), k = Math.min(0.9, Math.max(edge(p, x, box.w), edge(q, y, box.h))), a = p + (x - p) * k, b = q + (y - q) * k, len = Math.hypot(x - a, y - b), r = frame().people[id]?.beam?.[4] ?? 0.13; return `translate3d(${a.toFixed(1)}px,${b.toFixed(1)}px,0) rotate(${Math.atan2(y - b, x - a).toFixed(4)}rad) scale(${((len * 2) / box.w).toFixed(4)},${(r * 8).toFixed(4)})`; }; // сам кусок — половина кадра на четверть, меньше памяти
  const face = (id: number): [number, number] => { const v = frame().people[id]!, [x, y, w, hh] = v.face; if (v.beam) return [v.beam[2] * box.w, v.beam[3] * box.h]; return [(x + w / 2) * box.w, (y + hh * 0.55) * box.h]; };
  let px = 0.5, py = 0.6, free = false;
  // куда показывает рука, доли кадра; free — луч идёт за рукой, а не стоит на лице
  const move = (b: HTMLElement, x: number, y: number) => { b.style.setProperty('--x', `${x.toFixed(1)}px`); b.style.setProperty('--y', `${y.toFixed(1)}px`); };
  const aim = () => {
    let [x, y] = eye ? face(eye) : [px * box.w, py * box.h]; if (free && eye) { x += (px * box.w - x) * 0.28; y += (py * box.h - y) * 0.16; }
    move(mine.b, x, y); mine.air.style.transform = ray(eye, x, y); mine.on.set(free || eye > 0); mine.airOn.set(free || eye > 0); mine.idle.set(!free && !eye); mine.airIdle.set(!free && !eye); mine.held.set(eye > 0);
    const m = mate(), at = m?.online ? m.eye || m.who || 0 : 0; theirs.on.set(at > 0 && at !== eye); theirs.airOn.set(at > 0 && at !== eye); theirs.held.set(at > 0); if (at) { const [a, b] = face(at); move(theirs.b, a, b); theirs.air.style.transform = ray(at, a, b); }
  };

  // ---- выбор
  /** Серверу говорим о смене человека, не чаще пяти раз в секунду, последнее слово доходит всегда. */
  const tell = () => { if (tellT) return; /* первое слово — «выбираю», мир стоит, пока оно в силе */ const send = () => { tellT = 0; if (told === eye || net.state.link !== 'open' || !shown) return; told = eye; net.act({ do: Do.choose, n: eye, item: LIGHT }); tellT = window.setTimeout(send, 200); }; send(); };
  const look = (id: number) => { clearTimeout(dwell); dwell = 0; if (id === eye || leaving) { aim(); return; } eye = id; play('light', id, side(id)); draw(); tell(); };
  const act = () => {
    if (leaving) return; const now = held(), what = deed(eye, now, taken()); if (what !== 'take' && what !== 'free') return;
    asked = what === 'take' ? eye : 0; askedAt = performance.now(); net.act(what === 'take' ? { do: Do.choose, n: eye, item: TAKE } : { do: Do.choose, n: now, item: DROP }); play(what === 'take' ? 'take' : 'back', what === 'take' ? eye : now, side(eye)); setTimeout(news, ASK + 50); draw();
  };
  const letGo = () => { const k = held(); if (k) { eye = k; act(); } };
  /** Последнее слово за сервером: выбор окончателен, когда он погасил eye обоим. */
  const ride = () => { hold = 0; if (!leaving && held()) net.act({ do: Do.choose, n: held(), item: GO }); };
  const leave = () => {
    if (leaving) return; leaving = true; eye = held(); free = false; draw(); clearTimeout(hold); hold = 0; root.classList.add('out'); play('ride');
    setTimeout(() => { shown = leaving = false; root.hidden = true; root.classList.remove('out', 'lit'); clearInterval(padT); padT = 0; drain(); }, OUT);
  };
  go.onclick = () => { if (eye && eye === held()) ride(); else act(); }; drop.onclick = letGo;

  // ---- слова на экране
  const draw = () => {
    if (!shown) return; const s = net.state, m = mate(), own = held(), other = taken(), what = deed(eye, own, other), k = HEROES[eye] ?? '', who = m ? nameOf(m) : '', both = own > 0 && other > 0, looks = m?.online ? m.eye : 0; chill();
    for (const [id, p] of spots.entries()) { if (!p) continue; const my = id === eye || id === own, his = id === other || id === looks; const icy = his && !my && !!p.icy.src, aside = id !== eye && id !== looks; p.lit.set(my || (his && !icy)); p.icyOn.set(icy); p.cold.set(his && !my && !icy); p.up.set(my || his); p.dim.set(aside); const tag = id === own ? t('ui.choose.you') : id === other || (id === looks && id !== eye) ? who : ''; if (tag) p.tag.set(tag); p.tagOn.set(!!tag); p.tagMine.set(id === own); p.tagLook.set(id !== own && id !== other); p.z.setAttribute('aria-pressed', String(id === own)); p.z.setAttribute('aria-label', `${t(`hero.${p.k}.name`)}, ${t(`hero.${p.k}.trade`)}. ${t(`hero.${p.k}.why`)}${id === other ? ` ${t('ui.choose.busy', { name: who })}` : ''}`); p.z.tabIndex = id === (eye || seatedOrder(frame())[0]) ? 0 : -1; }
    split([eye, own, other, looks]);
    askOn.set(!eye && !leaving); worded.set(eye > 0); deeds.inert = leaving; cardOn.set(eye > 0);
    if (eye) {
      name.set(t(`hero.${k}.name`)); trade.set(t(`hero.${k}.trade`)); why.set(t(`hero.${k}.why`)); skill.set(t(`hero.${k}.skill`)); doesT.set(t(`hero.${k}.does`)); trait.set(t(`hero.${k}.trait`));
      const n = pairOf(eye, eye === other ? own : other || looks); /* второй только светит — связку уже видно обоим */ if (n) { pairT.set(t(`pair.${n}.name`)); pairP.set(t(`pair.${n}.both`)); } pairOn.set(n > 0);
      const wait = what === 'free' && !!m?.online; // вдвоём едут вместе: ждём второго, потом трогаемся сами
      busy.set(what === 'busy' ? t('ui.choose.busy', { name: who }) : wait ? t(both ? 'ui.choose.both' : 'ui.choose.waits', { name: who }) : ''); (busy.e as HTMLElement).hidden = what !== 'busy' && !wait;
      drop.hidden = what !== 'free' || leaving; go.hidden = what === 'busy' || wait || leaving; goT.set(what === 'free' ? t('ui.choose.go') : t('ui.choose.take', { name: t(`hero.${k}.name`) }));
    }
    state.set(s.link !== 'open' ? t('ui.choose.lost') : !m?.online ? t('ui.choose.alone') : other ? t('ui.choose.took', { name: who, hero: t(`hero.${HEROES[other]}.name`) }) : t('ui.choose.looks', { name: who }));
    const md = s.world.mode === 2 ? 2 : 1; for (const v of modes) v.r.checked = v.n === md; modeSay.set(t(`ui.choose.mode.${md}.more`)); aim();
  };
  const words = () => {
    askT.set(t('ui.choose.ask')); howT.set(t('ui.choose.how')); for (const v of modes) v.s.set(t(`ui.choose.mode.${v.n}`)); mode.setAttribute('aria-label', t('ui.choose.mode')); zones.setAttribute('aria-label', t('ui.choose.ask')); dropT.set(t('ui.choose.drop')); draw();
  };

  // ---- сервер
  const show = () => {
    clearTimeout(veil); shown = true; leaving = false; waiting = false; root.hidden = false; asked = told = -1; root.classList.remove('veil', 'out'); eye = 0; free = false; words(); lay(); play('open');
    // Проявляем целиком: сначала картинка, потом слова. Не дождались — хватит и темноты.
    let once = false; const lit = () => { if (once) return; once = true; requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('lit'))); }; void dark.decode().then(lit, lit); setTimeout(lit, 1500); if (padSeen) pads(); eye = me()?.who ?? 0; draw(); tell();
  };
  const news = () => {
    if (auto) return;
    const w = me()?.who, open = net.state.link === 'open', choosing = !w || !!me()?.eye; // выбрал насовсем — сервер гасит eye
    if (w === undefined) { if (open && me() && waiting) { waiting = false; clearTimeout(veil); root.hidden = !shown; } return; }
    if (!shown) { if (!open) return; if (choosing) show(); else if (waiting) { waiting = false; clearTimeout(veil); root.hidden = true; } return; }
    const o = mate(), now = [o?.online ? o.eye : 0, taken()]; if (now[0] !== mateWas[0]) play('light', now[0], side(now[0]!), true); if (now[1] !== mateWas[1]) play(now[1] ? 'take' : 'back', now[1] || mateWas[1], side(now[1] || mateWas[1]!), true); mateWas = now;
    if (asked >= 0) {
      if (w === asked) asked = -1; else if (asked && mate()?.who === asked) { asked = -1; said.set(t('ui.choose.busy', { name: nameOf(mate()) })); play('busy', eye, side(eye)); card.classList.remove('late'); void card.offsetWidth; card.classList.add('late'); } // опередили на миг
      else if (performance.now() - askedAt > ASK) asked = -1; // ответа нет: показываем, как есть
    }
    if (open && !choosing && told >= 0) { leave(); return; }
    const both = w > 0 && asked < 0 && taken() > 0 && mate()!.online; draw();
    if (leaving) return; if (both && !hold) { if (eye !== w) look(w); const n = pairOf(w, mate()!.who); said.set(`${t(`pair.${n}.name`)}. ${t(`pair.${n}.both`)}`); hold = window.setTimeout(ride, HOLD); } else if (!both && hold) { clearTimeout(hold); hold = 0; }
  };
  const offs = [net.on('mates', news), net.on('world', () => draw()), net.on('link', () => { if (net.state.link === 'open') { told = -1; if (shown) tell(); } news(); draw(); }), onLang(words)];

  // ---- руки
  const at = (e: PointerEvent) => { const r = root.getBoundingClientRect(), x = e.clientX - r.left - box.x, y = e.clientY - r.top - box.y, dx = x - px * box.w, dy = y - py * box.h; sinks = dy > Math.abs(dx) * 0.2; if (sinks) { clearTimeout(dwell); dwell = 0; } px = x / box.w; py = y / box.h; }; // рука идёт вниз, к кнопке: кто сидит по дороге, пусть сидит
  const words_ = (e: Event) => (e.target as Element).closest?.('.cz-deeds,.cz-mode'); let sinks = false, was = 0, down = 0, sx = 0, sy = 0;
  const find = (now: boolean) => { const id = whoAt(frame(), px, py); if (!id || id === eye) { clearTimeout(dwell); dwell = 0; aim(); } else if (now) look(id); else { dwell ||= window.setTimeout(() => { dwell = 0; const k = whoAt(frame(), px, py); if (k) look(k); }, sinks ? 350 : 110); aim(); } }; // мышь по дороге к кнопке соседей не будит
  root.addEventListener('pointerdown', (e) => { if (!shown || leaving || words_(e)) return; at(e); was = eye; down = e.timeStamp; sx = e.clientX; sy = e.clientY; free = true; find(true); });
  root.addEventListener('pointermove', (e) => { if (!shown || leaving || words_(e) || (e.pointerType === 'touch' && !e.buttons)) return; at(e); if (py > 0.66 && eye) { free = false; clearTimeout(dwell); dwell = 0; aim(); return; } free = true; find(e.pointerType === 'touch'); });
  root.addEventListener('pointerup', (e) => { if (!shown || !down || words_(e)) return; const tap = e.timeStamp - down < 500 && Math.hypot(e.clientX - sx, e.clientY - sy) < 12; down = 0; if (e.pointerType === 'touch') { free = false; aim(); } if (tap && eye && eye === was && whoAt(frame(), px, py) === eye) act(); });
  const step = (d: number) => { const o = seatedOrder(frame()), i = o.indexOf(eye), id = o[i < 0 ? (d > 0 ? 0 : o.length - 1) : (i + d + o.length) % o.length]!; free = false; look(id); };
  const enter = () => { if (eye && eye === held() && !go.hidden) ride(); else if (deed(eye, held(), taken()) === 'take') act(); };
  const kd = (e: KeyboardEvent) => {
    if (!shown || leaving || e.metaKey || e.ctrlKey || e.altKey) return; const on = document.activeElement, inMode = on?.closest?.('.cz-mode');
    if (!inMode && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) { step(e.code === 'ArrowLeft' ? -1 : 1); spots[eye]?.z.focus({ preventScroll: true }); } else if (e.code === 'Enter' && !e.repeat && on !== go && on !== drop) enter(); else if (e.code === 'Escape' && !e.repeat) letGo(); else return;
    e.preventDefault(); e.stopPropagation();
  };
  addEventListener('keydown', kd, true);
  // Геймпад: до сборки игры его никто не слушает, смотрим сами, пока экран открыт.
  let padSeen = false, padT = 0, bits0 = 0; const pads = () => { padT ||= window.setInterval(() => { for (const p of navigator.getGamepads()) { if (!p?.connected || p.mapping !== 'standard') continue; const x = p.axes[0] ?? 0, b = (n: number) => +!!p.buttons[n]?.pressed, bits = b(0) | b(1) << 1 | (b(14) | +(x < -0.5)) << 2 | (b(15) | +(x > 0.5)) << 3, f = bits & ~bits0; bits0 = bits; if (leaving) return; if (f & 1) enter(); if (f & 2) letGo(); if (f & 4) step(-1); if (f & 8) step(1); return; } }, 50); };
  const gp = () => { padSeen = true; if (shown) pads(); }; addEventListener('gamepadconnected', gp);
  const ro = new ResizeObserver(lay); ro.observe(root);
  void fetch(`${DIR}choose.json`).then((r) => (r.ok ? r.json() : null)).then((j: Partial<Record<Shape, Frame>> | null) => { if (j) { frames = { ...PLAIN, ...j }; shape = ''; lay(); draw(); if (!shown) warm(); } }, () => {});
  return {
    get open() { return shown || (waiting && !root.hidden); },
    start() { if (auto) return; waiting = true; root.hidden = false; root.classList.add('veil'); veil = window.setTimeout(() => { if (!shown) root.hidden = true; }, 900); /* хост отвечает за миг: до него темно, а не мелькнувшая загрузка */ news(); },
    dispose() { for (const f of offs) f(); clearTimeout(hold); clearTimeout(veil); clearTimeout(dwell); clearTimeout(tellT); clearInterval(padT); ro.disconnect(); removeEventListener('keydown', kd, true); removeEventListener('gamepadconnected', gp); for (const u of glow) URL.revokeObjectURL(u); root.remove(); },
  };
}
