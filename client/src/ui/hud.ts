/** Экран в игре: точка, подсказка у предмета и больше ничего. Остальное приходит, когда плохо, и уходит само. */
import type { Net, NetEntity } from '../net/types.ts';
import type { ActionHint } from './types.ts';
import { el, Flag, Num, svg, Txt } from './dom.ts';
import { icon } from './icons.ts';
import { onLang, t } from './i18n.ts';
import { DOWN } from './gate.ts';

const FAR = 28;
export interface Hud {
  root: HTMLElement;
  update(dt: number): void;
  action(h: ActionHint | null): void;
  marker(id: string, x: number, y: number, visible: boolean): void;
  say(who: string, key: string, seconds?: number): void;
  toast(key: string, n?: number): void;
  hurt(power: number): void;
  show(v: boolean): void;
  dispose(): void;
}
export function createHud(parent: Element, net: Net): Hud {
  const root = el('section', 'hud', parent); root.hidden = true;
  const dim = el('div', 'dim', root), hit = el('div', 'hit', root);
  const vDim = new Num(dim, '--k', 0.04), fBad = new Flag(dim, 'bad'), vHit = new Num(hit, 'opacity', 0.04);

  const ret = el('div', 'ret', root); const fOn = new Flag(ret, 'on'), fDanger = new Flag(ret, 'danger');
  const arc = svg('<svg viewBox="0 0 48 48" aria-hidden="true"><path class="run" pathLength="100" d="M9.500 33.500A17.500 17.500 0 0 0 38.500 33.500"/><circle class="prog" pathLength="100" cx="24" cy="24" r="13" transform="rotate(-90 24 24)"/></svg>'); ret.append(arc); el('i', '', ret);
  const vRun = new Num(arc.querySelector<SVGElement>('.run')!, 'stroke-dashoffset', 2), fRun = new Flag(ret, 'runs'), vProg = new Num(arc.querySelector<SVGElement>('.prog')!, 'stroke-dashoffset', 1);
  const tip = el('div', 'tip', root), key = el('kbd', '', tip, 'E'), tipT = new Txt(el('span', '', tip)), fTip = new Flag(tip, 'on'), keyT = new Txt(key);

  const mate = el('div', 'mate', root), mIcon = el('i', '', mate); mIcon.append(icon('revive')); const mT = new Txt(el('span', '', mate)), fMate = new Flag(mate, 'on'), fDown = new Flag(mate, 'down');
  const goal = el('div', 'goal', root), fGoal = new Flag(goal, 'on');

  const quest = el('div', 'quest', root), qT = new Txt(el('span', '', quest)), qN = new Txt(el('b', '', quest)), fQ = new Flag(quest, 'on');
  const radio = el('div', 'radio', root); const rWho = new Txt(el('b', '', radio)), rT = new Txt(el('p', '', radio)), fR = new Flag(radio, 'on');
  const note = el('div', 'note', root), nT = new Txt(note), fN = new Flag(note, 'on');

  // кнопки под большим пальцем: рисует экран, нажатия читает client/src/input по data-act
  const pads = el('div', 'pads', root);
  const pad = (act: string, ic: string) => { const b = el('div', `pad pad-${act}`, pads); b.dataset.act = act; b.append(icon(ic)); return b; };
  const use = pad('use', 'pick'); pad('attack', 'attack'); pad('crouch', 'crouch'); pad('light', 'light'); pad('bag', 'bag'); pad('pause', 'pause'); const fUse = new Flag(use, 'on'), fUseD = new Flag(use, 'danger');

  let hintKey = '', useIcon = 'pick', hurtK = 0, tRadio = 0, tNote = 0, tQuest = 0, qSeen = '', runK = 0, mx = NaN, my = NaN, gx = NaN, gy = NaN, mateVis = false, sayKey = '';
  const at = { mate, goal } as Record<string, HTMLElement>;
  const off = onLang(() => { if (hintKey) tipT.set(t(hintKey)); if (sayKey) rT.set(t(sayKey)); qSeen = ''; });

  const h: Hud = {
    root,
    show(v) { root.hidden = !v; },
    action(a) {
      fOn.set(!!a); fTip.set(!!a); fUse.set(!!a); fDanger.set(!!a?.danger); fUseD.set(!!a?.danger);
      if (!a) { vProg.set(100); return; }
      if (a.key !== hintKey) { hintKey = a.key; tipT.set(t(a.key)); }
      keyT.set(a.danger ? '●' : 'E');
      if (a.icon !== useIcon) { useIcon = a.icon; use.replaceChildren(icon(a.icon)); }
      vProg.set(100 - 100 * a.progress);
    },
    marker(id, x, y, visible) {
      if (id === 'mate') { mateVis = visible; if (Math.abs(x - mx) + Math.abs(y - my) < 0.75) return; mx = x; my = y; }
      else if (id === 'goal') { fGoal.set(visible); if (Math.abs(x - gx) + Math.abs(y - gy) < 0.75) return; gx = x; gy = y; }
      const e = at[id]; if (e) e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    },
    say(who, k, seconds) { sayKey = k; const s = t(k); rWho.set(t(`ui.radio.${who}`)); rT.set(s); tRadio = seconds ?? Math.max(3, 1.6 + s.length * 0.062); fR.set(false); void radio.offsetWidth; fR.set(true); },
    toast(k, n) { nT.set(t(k, { n: n ?? 0 })); tNote = 2.6; fN.set(true); },
    hurt(p) { hurtK = Math.min(1, Math.max(hurtK, 0.35 + p * 0.65)); },
    update(dt) {
      const s = net.state, me = s.self, hp = me.hpMax ? me.hp / me.hpMax : 1;
      const low = Math.max(0, (0.62 - hp) / 0.62); vDim.set(low); fBad.set(hp < 0.3);
      if (hurtK > 0) hurtK = Math.max(0, hurtK - dt * 1.7); vHit.set(hurtK * hurtK);
      const st = Math.min(1, me.stamina / 100); if (st < 0.98) runK = 0.9; else runK = Math.max(0, runK - dt); fRun.set(runK > 0); vRun.set(100 - st * 100);
      if (tRadio > 0 && (tRadio -= dt) <= 0) { fR.set(false); sayKey = ''; }
      if (tNote > 0 && (tNote -= dt) <= 0) fN.set(false);
      // напарник: знак только если лежит или далеко
      let need = false; const mine = s.entities.get(s.me);
      for (let i = 0; i < s.mates.length; i++) { const m = s.mates[i]!; if (m.id === s.me) continue; const e: NetEntity | undefined = s.entities.get(m.id); if (!e || !mine) continue;
        const d = Math.hypot(e.wx - mine.wx, e.wz - mine.wz), down = (e.state & DOWN) !== 0; need = down || d > FAR; if (need) { fDown.set(down); mT.set(down ? t('ui.mate.down', { name: m.name }) : t('ui.mate.far', { name: m.name, n: Math.round(d / 5) * 5 })); } break; }
      fMate.set(need && mateVis);
      // цель: показали, когда сменилась, и убрали
      for (let i = 0; i < s.quests.length; i++) { const q = s.quests[i]!; if (q.done) continue; const id = `${q.id}.${q.step}.${q.n}`; if (id !== qSeen) { qSeen = id; const k = `quest.${q.id}.${q.step}`; const v = t(k); qT.set(v === k ? t(`quest.${q.id}`) : v); qN.set(q.need > 1 ? `${q.n}/${q.need}` : ''); tQuest = 6; fQ.set(true); } break; }
      if (tQuest > 0 && (tQuest -= dt) <= 0) fQ.set(false);
    },
    dispose() { off(); root.remove(); },
  };
  h.action(null); return h;
}
