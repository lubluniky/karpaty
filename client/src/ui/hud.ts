/** Экран в игре: точка, подсказка у предмета и больше ничего. Остальное приходит, когда плохо, и уходит само. */
import type { Net, NetEntity } from '../net/types.ts';
import type { AbilityPad, ActionHint } from './types.ts';
import type { Box } from './chestlay.ts';
import { el, Flag, Num, svg, Txt } from './dom.ts';
import { icon } from './icons.ts';
import { hintAfter } from './hurry.ts';
import { onLang, t } from './i18n.ts';
import { road } from './road.ts';
import { DOWN } from './gate.ts';
import { createAids, type Aids } from './aids.ts';
import { createFall } from './fall.ts';
import { nowOf, type Now } from './now.ts';
import { nameOf } from './who.ts';
import { HEROES } from './heroes.ts';
import { chief, createGoal, hides, lasts, type Points, type Spot } from './goal.ts';

const FAR = 28, NAMED = 20, /** столько от края занимают кнопки вместе с подписью «Відбитись» */ PADS = 236, GIFT = 100;
/** Эти задания на виду всё время: человек ещё учится. */
/** В кабине всё ближе полутора метров: метка рычага гаснет, только когда в прицеле он сам, а не гудок рядом. */
const LEVER: Record<string, string | undefined> = { 'build.brake': 'act.brake', 'build.throttle': 'act.throttle', 'ui.goal.out': 'act.alight' };
const EARLY = /^(ch1\.(wake|radio|axe|wood|windows|steam|depart|tree)|ch3\.(mirror|lamp|sit)|ch4\.(brake|lever|board|stock|go))\b/;
/** Пока говорит рация или её ждут, рычаги рядом молчат. */
const BUSY: ReadonlySet<string> = new Set(['act.throttle', 'act.throttle.off', 'act.brake', 'act.brake.off', 'act.stoke', 'msg.need_wood']);
/** Вещи шестерых силуэтом, по номеру who: грелка, манок, бинт, динамо, ключ, секундомер. Тело каждой замкнуто: по нему и видно, сколько набралось. */
const GIFTS = ['',
  '<path d="M4.500 12.800h13v1.200a6.500 6.500 0 0 1-13 0ZM8.500 20.800h5"/><path d="M4.500 11 16 4.900A6.500 6.500 0 0 0 4.500 11Z"/><path d="M6.700 7.600h.01M9 5.700h.01M11.700 4.900h.01M9.400 8.200h.01"/><path fill="none" d="M17.500 14.500 20.500 16v5"/>',
  '<g transform="rotate(-38 12 12) translate(1.300 1.300) scale(.89)"><path d="M1.500 10.500c3-.4 5-1.300 8-1.300h2.500v5.600H9.500c-3 0-5-.9-8-1.300Z"/><path d="M12 9.200h2.500v5.600H12Z"/><path d="M14.500 9.200c3 0 5-1.700 7.500-3.200v12c-2.500-1.500-4.500-3.200-7.500-3.200Z"/></g>',
  '<path d="M4.500 7.500v9c0 3.300 10 3.300 10 0v-9c0 3.300-10 3.300-10 0Z"/><path d="M4.500 7.500c0-3.300 10-3.300 10 0s-10 3.300-10 0Z"/><path d="M14.500 18.500h5.500v-7h-5.500M8.500 7.500h2"/>',
  '<path d="M2.500 10.500h11.500v10.500H2.500Z"/><path fill="none" d="m9.300 12.700-2.600 3.500h3l-1.400 2.900M14 15.800h3.300V6.800"/><path d="M13.300 3h8.200v3.800h-8.200Z"/>',
  '<path d="M3.500 6.200h12.500v2.800H3.500Z"/><path d="M8.300 9h2.900v5H8.300Z"/><path d="M6 14h7.500v7H6Z"/><path d="m9.750 15.700 2 3.500h-4Z"/><path d="M18.800 7.600m-2.800 0a2.800 2.800 0 1 0 5.600 0 2.800 2.800 0 1 0-5.600 0M18.800 10.400v3.600"/>',
  '<path d="M12 7.500a6.800 6.800 0 1 0 0 13.600 6.800 6.800 0 0 0 0-13.600Z"/><path d="M10.200 3h3.600v2.600h-3.600ZM17.300 6.800l1.400 1.400"/><path d="M12 11v3.300l2.200 1.300"/>'];
/** Цвет места того, кто ждёт ответа: горчичная куртка или синяя. */
const SEAT = ['#eab043', '#86b1ee'];
/** Отсвет вещи по её хозяину: угли, пар, бинт, лампа, латунь, часы. */
const THING = ['', '#ff9a4d', '#cfdde2', '#f2e8d2', '#ffcf73', '#d8a85c', '#e6d3a0'];
/** Кнопка вещи. На касаниях она в кусте под пальцем, на клавишах и геймпаде — маленькая в том же углу. Стиль: input/style.css. */
function createGift(root: Element) {
  const b = el('div', 'pad pad-ability', root); b.dataset.act = 'ability'; b.style.display = 'none'; const glyph = el('span', '', b), sec = new Txt(el('i', '', b)), kbd = new Txt(el('kbd', '', b)), name = new Txt(el('b', '', b)), named = new Flag(b, 'named'), asks = new Flag(b, 'asks'), left5 = new Num(b, '--w', 1), ring = svg('<svg class="gift-ring" viewBox="0 0 62 62" aria-hidden="true"><circle pathLength="100" cx="31" cy="31" r="29.500" transform="rotate(-90 31 31)"/></svg>'), empty = new Flag(b, 'empty'), near = new Flag(b, 'almost'), duo = new Flag(b, 'duo'), last = new Flag(b, 'last'), far = new Flag(b, 'closer'), edge = el('div', 'gift-edge', root), edgeOn = new Flag(edge, 'on'), edgeR = new Flag(edge, 'right');
  let who = 0, ready = 0, denied = 0, left = NAMED; b.append(ring); let call = false, cool = false, pair = 0, other = 0, seat = -1, closer = false; const once = (c: string) => { b.classList.remove('ready', 'no', 'part'); void b.offsetWidth; b.classList.add(c); };
  const word = () => { const k = call ? 'ui.pad.answer' : pair ? `pair.${pair}.name` : closer ? 'ui.pad.closer' : `hero.${HEROES[who]}.skill`, w = who ? t(k) : ''; name.set(w === k ? '' : w); };
  return {
    get on() { return who > 0; }, word,
    set(p: AbilityPad) {
      if (p.who !== who) { who = p.who; left = NAMED; b.style.display = who ? '' : 'none'; if (!who) edgeOn.set(false); const s = `<svg viewBox="0 0 24 24" aria-hidden="true">${GIFTS[who] ?? ''}</svg>`; glyph.replaceChildren(svg(s, 'ic'), svg(s, 'ic full')); other = 0; word(); ready = p.ready; denied = p.denied; }
      if (p.almost) b.style.setProperty('--thing', THING[p.almost] ?? THING[1]!); near.set(p.almost > 0); if (p.closer !== closer) { closer = p.closer; far.set(closer); word(); }
      if (p.side) { edge.style.setProperty('--thing', THING[Math.abs(p.side)] ?? THING[1]!); edgeR.set(p.side > 0); } edgeOn.set(p.side !== 0 && p.who > 0);
      // Связка действует: обе вещи вместе, её имя и убывающее кольцо. Кончилась — вещи расходятся, дальше обычный откат.
      if (p.duo && p.mate !== other) { other = p.mate; glyph.querySelector('.ic2')?.remove(); glyph.append(svg(`<svg viewBox="0 0 24 24" aria-hidden="true">${GIFTS[other] ?? ''}</svg>`, 'ic ic2')); }
      if (p.duo !== pair) { if (pair && !p.duo) once('part'); else b.classList.remove('part'); pair = p.duo; duo.set(pair > 0); word(); } last.set(pair > 0 && p.left < 0.2);
      sec.set(!pair && p.part < 1 && p.wait > 0 ? String(p.wait) : ''); empty.set(p.part < 1); left5.set(100 - 100 * (p.answer || (pair ? p.left : 0))); if (p.answer > 0 !== call) { call = p.answer > 0; asks.set(call); word(); } if (p.seat !== seat) { seat = p.seat; b.style.setProperty('--seat', SEAT[seat] ?? SEAT[0]!); } cool = p.part < 1;
      if (p.ready !== ready) { ready = p.ready; once('ready'); } if (p.denied !== denied) { denied = p.denied; once('no'); }
    },
    update(dt: number) { if (!who) return; if (left > 0) left -= dt; named.set(call || pair > 0 || closer || cool || left > 0); kbd.set(document.documentElement.dataset.input === 'pad' ? 'RB' : 'Q'); },
  };
}
export interface Hud {
  root: HTMLElement;
  readonly aids: Aids;
  update(dt: number): void;
  action(h: ActionHint | null): void;
  ability(p: AbilityPad): void;
  marker(id: string, x: number, y: number, visible: boolean): void;
  /** Где сейчас метки цели и напарника вместе со словами, точки экрана. */ marks: () => Box[];
  goal(out: Spot, points?: Points): boolean;
  say(who: string, key: string, seconds?: number): void;
  /** Готовая строка внизу, без имени. */ line(text: string, seconds: number, who?: string): void;
  toast(key: string, n?: number): void;
  /** Убрать эту подсказку раньше времени, если на экране ещё она. keep — ту, что ещё ждёт конца реплики, не трогать. */ hush(key: string, keep?: boolean): void;
  hurt(power: number): void;
  show(v: boolean): void;
  /** Оба упали и очнулись: сначала голос, потом «всё на месте», потом задание. */ woke(): void;
  /** Глава пройдена, остались в поезде: вместо задания строка об этом. */ rest(): void;
  dispose(): void;
}
export function createHud(parent: Element, net: Net): Hud {
  const root = el('section', 'hud', parent); root.hidden = true;
  const dim = el('div', 'dim', root), hit = el('div', 'hit', root);
  const vDim = new Num(dim, '--k', 0.04), fBad = new Flag(dim, 'bad'), vHit = new Num(hit, 'opacity', 0.04);

  const ret = el('div', 'ret', root); const fOn = new Flag(ret, 'on'), fDanger = new Flag(ret, 'danger');
  const arc = svg('<svg viewBox="0 0 48 48" aria-hidden="true"><path class="bed" d="M9.500 33.500A17.500 17.500 0 0 0 38.500 33.500"/><path class="run" pathLength="100" d="M9.500 33.500A17.500 17.500 0 0 0 38.500 33.500"/><circle class="prog" pathLength="100" cx="24" cy="24" r="13" transform="rotate(-90 24 24)"/></svg>'); ret.append(arc); el('i', '', ret);
  const vRun = new Num(arc.querySelector<SVGElement>('.run')!, 'stroke-dashoffset', 2), fRun = new Flag(ret, 'runs'), vProg = new Num(arc.querySelector<SVGElement>('.prog')!, 'stroke-dashoffset', 1);
  const tip = el('div', 'tip', root), key = el('kbd', '', tip, 'E'), tipT = new Txt(el('span', '', tip)), fTip = new Flag(tip, 'on'), keyT = new Txt(key);

  const mate = el('div', 'mate', root), mIcon = el('i', '', mate); mIcon.append(icon('revive')); const mS = el('span', '', mate), mT = new Txt(mS), vShift = new Num(mS, '--dx', 1, 'px'), mEdge = new Flag(mate, 'edge'), mSouth = new Flag(mate, 'south'), mTurn = new Num(mate, '--a', 4, 'deg'), fMate = new Flag(mate, 'on'), fDown = new Flag(mate, 'down');
  const goal = el('div', 'goal', root), fGoal = new Flag(goal, 'on'), fEdge = new Flag(goal, 'edge'), fCalm = new Flag(goal, 'calm'), vTurn = new Num(goal, '--a', 6, 'deg'); for (const e of [goal, mate]) e.append(svg('<svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4l9 8-9 8"/></svg>'));

  const quest = el('div', 'quest', root), qT = new Txt(el('span', '', quest)), qN = new Txt(el('b', '', quest)), fQ = new Flag(quest, 'on'), qH = new Txt(el('small', '', quest)), fQH = new Flag(quest, 'more'), fQC = new Flag(quest, 'calm'), vCard = new Num(root, '--qh', 1, 'px');
  const radio = el('div', 'radio', root); const rWho = new Txt(el('b', '', radio)), rT = new Txt(el('p', '', radio)), fR = new Flag(radio, 'on');
  const note = el('div', 'note', root), nT = new Txt(note), fN = new Flag(note, 'on'), fLong = new Flag(note, 'long');

  // кнопки под большим пальцем: рисует экран, нажатия читает client/src/input по data-act
  const pads = el('div', 'pads', root);
  // Подпись живёт, пока кнопку не нажали, но не дольше NAMED секунд на экране: значок удара сам себя не объясняет.
  const names: { act: string; t: Txt; on: Flag; left: number }[] = [], pad = (act: string, ic: string) => { const b = el('div', `pad pad-${act}`, pads); b.dataset.act = act; b.append(icon(ic)); if (act !== 'use' && act !== 'pause') names.push({ act, t: new Txt(el('b', '', b)), on: new Flag(b, 'named'), left: act === 'attack' ? Infinity : NAMED }); return b; };
  const use = pad('use', 'pick'); pad('attack', 'attack'); pad('crouch', 'crouch'); pad('light', 'light'); pad('bag', 'bag'); pad('pause', 'pause'); const fTk = new Flag(pad('ticket', 'ticket'), 'has'), fPeace = new Flag(root, 'peace'); // в последней главе бить некого: кнопки «Удар» нет
  const gift = createGift(root);
  const aids = createAids(root, net), fall = createFall(root, net); const fUse = new Flag(use, 'on'), fUseD = new Flag(use, 'danger'), fUseOff = new Flag(use, 'off'); let hintPart: number | undefined;

  let peeked = false, hintKey = '', hintWhat: string | undefined, useIcon = 'pick', hurtK = 0, tRadio = 0, tNote = 0, tQuest = 0, qSeen = '', runK = 0, mx = NaN, my = NaN, gx = NaN, gy = NaN, mateVis = false, sayKey = '';
  const aim = createGoal(net); let age = 0, back = false, floor = 46, hintOf = '', hinted = false, tail = '', tip2 = '', hintUp = false, now: Now = '';
  /** Вещь или человек не в кадре: стрелка по овалу вокруг середины (у краёв её закрывают кнопки и слова) и поворачивает плавно, даже если он прошёл за спиной. */
  const turns = { mate: NaN, goal: NaN }, spot = { x: 0, y: 0 };
  const round = (id: 'mate' | 'goal', x: number, y: number): boolean => {
    const kx = x / W * 2 - 1, ky = y / H * 2 - 1; spot.x = x; spot.y = y; if (Math.abs(kx) < 0.92 && Math.abs(ky) < 0.84) { turns[id] = NaN; return false; }
    const a = Math.atan2(ky, kx), was = turns[id], d = Math.atan2(Math.sin(a - was), Math.cos(a - was)), k = Number.isNaN(was) ? a : was + d * 0.22; turns[id] = k;
    spot.x = W * (0.5 + 0.24 * Math.cos(k)); spot.y = H * (0.5 + 0.3 * Math.sin(k)); (id === 'goal' ? vTurn : mTurn).set(Math.atan2(Math.sin(k) * 0.3 * H, Math.cos(k) * 0.24 * W) * 57.2958); return true;
  };
  /** Подсказки, которые пришли во время реплики: голос важнее, они ждут его конца и выходят по одной. Отказы не ждут. */
  const late: [string, number][] = [], WAITS = /^(ui|quest|hint)\./, HINT = /^quest\..+\.hint$/, /** Ночная встреча: задание и итог. Висят не меньше четырёх секунд, обычные подсказки ждут. */ NIGHT = /^hint\.night_/;
  const queue = (k: string, n?: number): void => { if (!late.some((q) => q[0] === k)) late.push([k, n ?? 0]); if (late.length > 3) late.shift(); };
  /** Подсказка задания имеет смысл, только пока это задание главное; у шага может быть своя, тогда говорим её. */
  const stale = (k: string): string => { const q = chief(net.state.quests); if (!q || !k.startsWith(`quest.${q.id}.`)) return ''; return hintOf; };
  let noteKey = '', lined = false, noteN = 0, tHold = 0, /** Встреча, которую перебил отказ. */ again: [string, number] | null = null, band = 0, tall = 24, awayE: HTMLElement | null = null; const inside = () => (net.state.entities.get(net.state.me)?.frame ?? 0) > 0;
  /** Просьба, которая уже выполнена: в поезде не зовём в поезд, с пилой не посылаем за пилой. */
  const vain = (k: string): boolean => k === 'hint.to_train' ? inside() : k.startsWith('fail.fuel') && hinted && (hintKey === 'msg.need_wood' || hintKey === k) ? true /* эти слова встанут на самой кнопке */ : k.startsWith('fail.saw') && (hinted && (hintKey === 'act.saw.on' || hintKey === k) || net.state.self.slots.some((q) => q.n > 0 && net.state.items[q.item] === 'saw'));
  const ahead = (): string => { const r = road(net.state.world.next); return r ? t(r.key, r.n === undefined ? undefined : { n: r.n }) : ''; };
  let after = 0, said = false, restCh = -1, high = 0, qWas = ''; // после пробуждения задание ждёт
  /** Первые минуты и каждые полминуты без успеха задание и метка яркие, в остальное время бледные. */
  const open = () => aim.blamed || EARLY.test(qSeen) || tQuest > 0 || age % 30 > 24, calling = () => aim.step.startsWith('ch1.radio') || tRadio > 0;
  // Метка и её подпись целиком в кадре, с отступом под вырез. Меряем только при смене размера экрана и слов.
  const safe = el('div', 'safe', root), box = { l: 0, r: 0, t: 0, b: 0 }; let labelW = 0, goalW = 0, mateX = 0, mateY = 0, goalX = 0, goalY = 0, W = innerWidth, H = innerHeight; // размер окна читаем только здесь: каждое чтение заставляет браузер считать разметку
  const measure = () => { const r = safe.getBoundingClientRect(); box.l = r.left; box.r = r.right; box.t = r.top; box.b = r.bottom; W = innerWidth; H = innerHeight; mx = gx = NaN; }, ro = new ResizeObserver(measure); ro.observe(safe);
  const label = (s: string) => { if (mT.set(s)) { labelW = mS.offsetWidth / 2; mx = NaN; } }, fit = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const at = { mate, goal } as Record<string, HTMLElement>, gS = el('span', '', goal), gT = new Txt(gS), gShift = new Num(gS, '--dx', 1, 'px');
  /** Слово у цели и сколько до неё идти: сама стрелка назад не говорит, что там. Вблизи хватает кнопки. */
  const goalWord = () => { const w = aim.word, v = aim.far < hides(w) || !w ? '' : t(w); if (gT.set(!v || v === w ? '' : `${v[0]!.toLowerCase()}${v.slice(1)}, ${t('ui.goal.m', { n: aim.far < 20 ? Math.round(aim.far) : Math.round(aim.far / 5) * 5 })}`)) { goalW = gS.offsetWidth / 2; gx = NaN; } };
  const named = () => { for (const n of names) n.t.set(t(`ui.pad.${n.act}`)); }; named();
  pads.addEventListener('pointerdown', (e) => { const a = (e.target as Element).closest?.('[data-act]')?.getAttribute('data-act'); for (const n of names) if (n.act === a && n.act !== 'attack') n.left = 0; }); // «Удар» подписан всегда: в бою искать его некогда
  const off = onLang(() => { named(); gift.word(); hintKey = ''; if (sayKey) rT.set(t(sayKey)); qSeen = ''; fall.words(); });

  const h: Hud = {
    root, aids,
    show(v) { root.hidden = !v; },
    action(a) {
      if (a && calling() && BUSY.has(a.key)) a = null; hinted = !!a; aids.window(a?.icon === 'build');
      fOn.set(!!a); fTip.set(!!a); fUse.set(!!a); fDanger.set(!!a?.danger); fUseD.set(!!a?.danger); fUseOff.set(!!a?.off || (!!a && aids.waits && a.key.startsWith('act.radio'))); // своё нажал, ждём второго
      if (!a) { vProg.set(100); return; }
      if (!peeked && aids.hasTicket && a.key.startsWith('act.door') && tNote <= 0 && !again && !late.length && tRadio <= 0 && after <= 0) { const k = document.documentElement.dataset.input === 'keys' ? 'ui.ticket.peek.k' : 'ui.ticket.peek'; h.toast(k); peeked = noteKey === k && tNote > 0; } // чужую подсказку не затираем: дождётся следующего взгляда на дверь
      if (a.key !== hintKey || a.what !== hintWhat || a.percent !== hintPart) { hintKey = a.key; hintWhat = a.what; hintPart = a.percent; const n = a.what ? t(a.what) : ''; tipT.set(n && n !== a.what ? `${t(a.key)}: ${n[0]!.toLowerCase()}${n.slice(1)}` : a.percent === undefined ? t(a.key) : `${t(a.key)} ${a.percent} %`); }
      keyT.set(a.danger ? '●' : 'E');
      if (a.icon !== useIcon) { useIcon = a.icon; use.replaceChildren(icon(a.icon)); }
      vProg.set(100 - 100 * a.progress);
    },
    ability(p) { gift.set(p); },
    marks: () => { const o: Box[] = [], g = Math.max(goalW, 13), m = Math.max(labelW, 19); if (fGoal.on) o.push({ x: goalX - g, y: goalY - 14, w: 2 * g, h: goalW > 13 ? 50 : 28 }); if (fMate.on) o.push({ x: mateX - m, y: mateY - (mSouth.on ? 48 : fDown.on ? 19 : 5), w: 2 * m, h: mSouth.on ? 67 : fDown.on ? 65 : 34 }); return o; },
    marker(id, x, y, visible) {
      if (id === 'mate') { mateVis = visible; if (!visible) return; const far = fDown.on && round('mate', x, y); mEdge.set(far); mSouth.set(far && spot.y - H / 2 > 0.4 * Math.abs(spot.x - W / 2)); if (far) { x = spot.x; y = spot.y; } if (Math.abs(x - mx) + Math.abs(y - my) < 0.75) return; mx = x; my = y; }
      else if (id === 'goal') { fGoal.set(visible); if (!visible) return; goalWord(); fEdge.set(round('goal', x, y)); x = spot.x; y = spot.y; if (Math.abs(x - gx) + Math.abs(y - gy) < 0.75) return; gx = x; gy = y; }
      const w = id === 'mate' ? labelW : goalW, X = fit(x, box.l + 19, box.r - 19), S = fit(X, box.l + w, box.r - w), touch = document.documentElement.dataset.input !== 'keys', lefty = root.parentElement?.classList.contains('lefty');
      // Снизу голос и билет, в углу кнопки, сверху слова: подпись нигде под них не заходит.
      const busy = (half: number) => Math.abs(S - W / 2) < w + half; if (band >= 1000 && busy(120) && y > H / 2 - 12 && y < H / 2 + 74) y = H / 2 + 74; const top = band % 1000 > 62 && busy(W * 0.29) ? band % 1000 : 62;
      const under = touch && (lefty ? S - w < box.l + PADS : S + w > box.r - PADS), tall2 = under && gift.on && (lefty ? S - w < box.l + GIFT : S + w > box.r - GIFT); const low = box.b - Math.max(floor, tall2 ? 286 : under ? 224 : 0); let Y = fit(y, box.t + top, low);
      // «Чекаємо» и «Твоя черга» стоят под прицелом: метка с подписью уходит ниже строки, а не помещается — выше неё и слов кнопки.
      if (lined && busy(120)) { const up = id === 'goal' ? 14 : mSouth.on ? 48 : fDown.on ? 19 : 5, down = id === 'goal' ? goalW > 13 ? 36 : 14 : mSouth.on ? 19 : fDown.on ? 46 : 29, a = H / 2 + 60, b = H / 2 + 92; if (Y + down > a && Y - up < b) Y = b + up <= low ? b + up : H / 2 + 26 - down; }
      if (id === 'mate') { mateX = S; mateY = Y; } else if (fMate.on && Math.abs(S - mateX) < w + labelW + 8 && Math.abs(Y - mateY) < 40) Y = mateY - 44;
      if (id === 'goal') { goalX = S; goalY = Y; } (id === 'mate' ? vShift : gShift).set(S - X);
      const e = at[id]; if (e) e.style.transform = `translate(${X.toFixed(1)}px,${Y.toFixed(1)}px)`;
    },
    say(who, k, seconds) { sayKey = k; const s = t(k); const f = who === 'lad' ? 0 : who === 'lass' ? 1 : -1; rWho.set(f < 0 ? t(`ui.radio.${who}`) : nameOf(net.state.mates.find((m) => m.fig === f))); rT.set(s); tRadio = seconds ?? Math.max(3, 1.6 + s.length * 0.062); fR.set(false); void radio.offsetWidth; fR.set(true); },
    line(w, seconds, who) { sayKey = ''; rWho.set(who ? t(who) : ''); rT.set(w); tRadio = seconds; fR.set(false); void radio.offsetWidth; fR.set(true); },
    goal(out, points) { return after <= 0 && !fall.on && aim.find(out, points) && !(hinted && aim.far < 1.6 && hintKey.startsWith(LEVER[aim.word] ?? '')) && !(hinted && aim.word.startsWith('object.') && hintKey.startsWith('act.chop')) && !(aim.step === 'ch1.radio.1' && aids.waits); },
    toast(k, n) { if (vain(k)) return; if (aids.turn(k) || k === 'msg.down' || (fall.on && !k.startsWith('item.'))) return; if (calling() && k === 'msg.need_wood') return; if (HINT.test(k)) { /* подсказка от прошлого шага опоздала */ const now = stale(k); if (!now) return; k = now; } if (hintUp && k === hintOf) return; if (tHold > 0 && tNote > 0 && !NIGHT.test(k)) { if (!k.startsWith('fail.')) return void queue(k, n); again = [noteKey, noteN]; /* отказ нужен сразу, встреча вернётся следом */ } if (WAITS.test(k) && (tRadio > 0 || (late.length && tNote > 0 && !NIGHT.test(k)))) return void queue(k, n); aim.blame(k); if (NIGHT.test(k)) again = null; const w = t(k, { n: n ?? 0 }); noteKey = k; noteN = n ?? 0; nT.set(w); fLong.set(w.length > 24); tHold = NIGHT.test(k) ? 4.3 : 0; tNote = Math.max(2.6, tHold, 1.4 + w.length * 0.06); fN.set(true); },
    hush(k, keep) { for (let i = late.length - 1; i >= 0 && !keep; i--) if (late[i]![0] === k) late.splice(i, 1); /* ждала конца реплики */ if (again?.[0] === k) again = null; if (noteKey === k && tNote > 0) { tNote = 0; fN.set(false); } },
    rest() { restCh = net.state.chapter; },
    woke() { after = 3; said = false; fN.set(false); tNote = 0; late.length = 0; again = null; },
    hurt(p) { hurtK = Math.min(1, Math.max(hurtK, 0.35 + p * 0.65)); },
    update(dt) {
      fall.update(dt); aids.update(dt); gift.update(dt); if (after > 0 && tRadio <= 0 && (after -= dt) <= 2.4 && !said) { said = true; h.toast('ui.woke'); } fTk.set(aids.hasTicket); fPeace.set(net.state.chapter === 5); for (let i = 0; i < names.length; i++) { const n = names[i]!; if (n.left > 0 && (n.act !== 'ticket' || aids.hasTicket)) n.left -= dt; n.on.set(n.left > 0); }
      const s = net.state, me = s.self, hp = me.hpMax ? me.hp / me.hpMax : 1;
      const low = Math.max(0, (0.62 - hp) / 0.62); vDim.set(low); fBad.set(hp < 0.3);
      if (hurtK > 0) hurtK = Math.max(0, hurtK - dt * 1.7); vHit.set(hurtK * hurtK);
      const st = Math.min(1, me.stamina / 100); if (st < 0.98) runK = 0.9; else runK = Math.max(0, runK - dt); fRun.set(runK > 0); vRun.set(100 - st * 100);
      if (tRadio > 0 && (tRadio -= dt) <= 0) { fR.set(false); sayKey = ''; }
      if (tHold > 0) tHold -= dt; if (tNote > 0 && (tNote -= dt) <= 0) fN.set(false); if ((again || late.length) && tRadio <= 0 && tNote <= 0) { const q = again ?? late.shift()!; again = null; h.toast(q[0], q[1]); /* устаревшие отсеет toast */ }
      // Внизу по центру бывает голос: метки держим выше них.
      const base = tRadio > 0 ? 140 : 46; if (base !== floor) { floor = base; mx = gx = NaN; }
      if (tNote > 0 && vain(noteKey)) tNote = 1e-3; // вошёл — звать больше некуда
      const slip = aids.paper ? (H < 500 ? 112 : 150) : 0, cut = !!(awayE ??= root.querySelector<HTMLElement>('.mate-away')) && !awayE.hidden, up = slip + (cut ? (tNote > 0 ? 200 : 128) : tNote > 0 ? 122 : slip ? 50 : 0) + (cut || tNote > 0 ? Math.max(0, tall - 38) : 0), next = up + (hinted ? 1000 : 0); if (next !== band || lined !== aids.line) { band = next; lined = aids.line; mx = gx = NaN; }
      // напарник: знак только если лежит или далеко
      let need = false; const mine = s.entities.get(s.me);
      for (let i = 0; i < s.mates.length; i++) { const m = s.mates[i]!; if (m.id === s.me) continue; const e: NetEntity | undefined = s.entities.get(m.id); if (!e || !mine) continue;
        const d = Math.hypot(e.wx - mine.wx, e.wz - mine.wz), down = (e.state & DOWN) !== 0; need = down ? !(hinted && hintKey === 'act.revive') : d > FAR; /* кнопка подъёма уже горит: метка у ног легла бы на её слова */ if (need) { fDown.set(down); label(down ? t('ui.mate.down', { name: nameOf(m), n: Math.round(d) }) : t('ui.mate.far', { name: nameOf(m), n: Math.round(d / 5) * 5 })); } break; }
      fMate.set(need && mateVis);
      // цель: показали, когда сменилась, и убрали
      const q = chief(s.quests), any = q !== null; now = q ? nowOf(`${q.id}.${q.step}`, s) : ''; if (q) {
        let side = null; for (let i = 0; i < s.quests.length; i++) { const x = s.quests[i]!; if (!x.done && x !== q) { side = x; break; } } // побочное: мелкой строкой под главным
        const out = q.id === 'ch1.windows' && (mine?.frame ?? 1) === 0, id = `${q.id}.${q.step}.${q.n}${out ? '.out' : ''}${now && `.${now}`}${side ? `+${side.id}.${side.step}` : ''}`; if (id !== qSeen) { const st = `${q.id}.${q.step}`; if (!qSeen.startsWith(`${st}.`)) age = 0; qSeen = id; const k = `quest.${q.id}.${q.step}`; const v = t(now === 'held' ? `${k}.held` : now === 'early' ? `quest.${q.id}` : k); const w0 = v === k ? t(`quest.${q.id}`) : v; back = out; qT.set(out ? t('ui.aboard') : w0); qN.set(!out && q.need > 1 ? `${q.n}/${q.need}` : ''); tQuest = 6; hintOf = `${k}.hint`; if (t(hintOf) === hintOf) hintOf = `quest.${q.id}.hint`; const w = out ? w0 : t(hintOf); /* у шага своя подсказка, пустая — никакой */ if (w === hintOf || now === 'held' || now === 'early' || now === 'idle') hintOf = ''; const sk = side ? `quest.${side.id}.${side.step}` : '', sw = sk ? t(sk) : ''; tail = out ? w0 : sw === sk ? '' : sw; tip2 = hintOf ? w : ''; } }
      const rest = !any && restCh === s.chapter; if (rest && qSeen !== 'rest') { qSeen = 'rest'; age = 99; tQuest = 6; qT.set(t('ui.fin.rest')); qN.set(''); tail = t('ui.fin.stayed'); tip2 = hintOf = ''; }
      age += dt; if (tQuest > 0) tQuest -= dt; const hintNow = !back && tip2 !== '' && (now === 'up' || age > hintAfter(qSeen) && age < 44 || q?.id === 'ch5.check' && age > 120 && (age - 120) % 45 < 12 || age > 14 && lasts(aim.step, mine?.state)); /* у проверки стоят дольше двух минут — та же подсказка тихо возвращается раз в 45 с; в пути домой она стоит, пока не сели */ const way = q && q.id === 'ch1.go_on' && q.step === 1 ? ahead() : ''; const fresh = qH.set(way || (hintNow ? tip2 : tail)); fQH.set(way !== '' || hintNow || tail !== ''); if (fresh || high !== W || qWas !== qSeen) { high = W; qWas = qSeen; vCard.set(tall = quest.offsetHeight); } // листок рецепта всегда ниже строк задания
      hintUp = hintNow;
      // Цель на экране всегда, так решено: в покое, лёжа и сразу после пробуждения она только бледнеет. Кроме чёрного экрана «03:33» (.hud.dawn): там её прячет style.css.
      const calm = after > 0 || fall.on || !open(); fQ.set(any || rest); fQC.set(calm); fCalm.set(calm);
    },
    dispose() { off(); ro.disconnect(); aids.dispose(); root.remove(); },
  };
  h.action(null); return h;
}
