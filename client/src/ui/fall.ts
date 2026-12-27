/** Экран упавшего: кто идёт, далеко ли, сколько ждать и что можно самому. Всё остальное на это время гаснет. */
import type { Net, NetEntity } from '../net/types.ts';
import { DOWN as RULE } from '../game/data.ts';
import { nameOf } from './who.ts';
import { el, Flag, Num, Txt } from './dom.ts';
import { t } from './i18n.ts';
import { DOWN } from './gate.ts';

const HELD = 64; // бит героя: data/STATE.md
export interface Fall { /** Лежу. */ readonly on: boolean; update(dt: number): void; words(): void }
export function createFall(hud: Element, net: Net): Fall {
  const root = el('div', 'fall', hud), big = new Txt(el('h2', '', root)), bar = el('i', '', root), where = new Txt(el('p', '', root)), can = new Txt(el('small', '', root));
  const fOn = new Flag(hud, 'down'), vLeft = new Num(bar, '--p', 0.01), s = net.state; let lie = 0, tick = 0, was = NaN, closer = 0;
  /** Секунды до пробуждения считает сервер (value своего героя): пока поднимают или час стоїть, они не идут. Нет их — считаем сами. */
  const rest = (me: NetEntity): number => me.value > 0 ? me.value : Math.max(0, RULE.wakeAt - lie);
  const write = (me: NetEntity) => {
    const m = s.mates.find((x) => x.id !== s.me && x.online), o = m ? s.entities.get(m.id) : undefined;
    if (!m || !o) { big.set(t('ui.fall.alone')); where.set(t('ui.fall.alone.more')); can.set(''); return; }
    const name = nameOf(m), n = Math.round(Math.hypot(o.wx - me.wx, o.wz - me.wz)), left = Math.ceil(rest(me)), lift = o.target === me.id && n < 4, up = (o.state & DOWN) === 0;
    // «Йде до тебе» — только когда и правда приближается; рядом и на нуле другие слова.
    const d = Math.hypot(o.wx - me.wx, o.wz - me.wz); if (d < was - 0.15) closer = 6; else if (closer > 0) closer--; was = d;
    big.set(t(!up ? 'ui.fall.both' : (me.state & HELD) !== 0 ? 'ui.fall.held' : lift ? 'ui.fall.lift' : n < 3 ? 'ui.fall.near' : closer > 0 ? 'ui.fall.comes' : 'ui.fall.hope', { name }));
    where.set(up ? lift ? '' : left <= 3 ? t('ui.fall.soon') : n < 3 ? '' : t('ui.fall.where', { name, n, left }) : t('ui.fall.both.more')); can.set(up ? t('ui.fall.can') : '');
  };
  return {
    get on() { return fOn.on; },
    update(dt) {
      const me = s.entities.get(s.me), down = !!me && (me.state & DOWN) !== 0; fOn.set(down); if (!down) { lie = tick = closer = 0; was = NaN; return; }
      lie += dt; vLeft.set(rest(me) / RULE.wakeAt); if ((tick -= dt) > 0) return; tick = 0.25; write(me);
    },
    words() { tick = 0; },
  };
}
