/** Тихая строка, пока напарник не на связи: что с ним и что с миром. */
import type { Net } from '../net/types.ts';
import { nameOf } from './who.ts';
import { el, Txt } from './dom.ts';
import { onLang, t } from './i18n.ts';

export function createAway(parent: Element, net: Net): { update(dt: number): void; dispose(): void } {
  const root = el('div', 'mate-away', parent), text = new Txt(root); root.hidden = true;
  let gone = false, back = 0, hold = 0, last = '', said = '', who = ''; const off = onLang(() => { said = ''; });
  return {
    update(dt) {
      const s = net.state; let key = '', name = '';
      if (s.link === 'open') for (let i = 0; i < s.mates.length; i++) {
        const m = s.mates[i]!; if (m.id === s.me) continue; name = nameOf(m);
        if (hold > 0) hold -= dt; if (!m.online) { if (!gone) hold = 4; gone = true; key = last = s.world.paused ? 'ui.away.still' : 'ui.away.runs'; } else if (gone && hold > 0) key = last; /* моргнул: прочитать всё равно дают */ else { if (gone) { gone = false; back = 2.5; } if (back > 0) { back -= dt; key = 'ui.away.back'; } }
      }
      if (key === said && name === who) return; said = key; who = name;
      root.hidden = !key; if (key) text.set(t(key, { name }));
    },
    dispose() { off(); root.remove(); },
  };
}
