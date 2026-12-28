/** Вход: слышим хост раньше, чем собралась игра, и берём персонажа там, где экрана выбора нет. */
import { Do, type Event } from '../net/proto.gen.ts';
import type { Net } from '../net/types.ts';

/** Вошли раньше, чем собралась игра: место, записки и события приходят один раз. Копим их и отдаём игре, как только она начала слушать; остальные услышали их вовремя. */
export function early(net: Net): <T>(make: () => T) => T {
  const got: [string, unknown[]][] = [], keep = (k: string, ...a: unknown[]): void => { if (got.length < 200) got.push([k, a]); };
  const off = [net.on('event', (e: Event) => keep('event', { ...e, at: { ...e.at } })), net.on('note', (t, v) => keep('note', t, v))];
  return (make) => {
    type On = (k: string, f: (...a: unknown[]) => void) => () => void; const raw = net as unknown as { on: On }, on = raw.on, mine: [string, (...a: unknown[]) => void][] = [];
    for (const f of off) f(); raw.on = (k, f) => { mine.push([k, f]); return on.call(net, k, f); };
    let made; try { made = make(); } finally { raw.on = on; }
    const p = net.state.place; if (p) got.unshift(['place', [p.frame, p.x, p.y, p.z, p.yaw]]);
    for (const [k, a] of got.splice(0)) for (const [q, f] of mine) if (q === k) f(...a);
    return made;
  };
}
/** Проверки и боты: берут персонажа сразу, без экрана, и едут. Место 0 — третьего, место 1 — второго, занят — первого свободного. То же в server/internal/wsc. */
export function pick(net: Net, want = 0): void {
  net.on('mates', () => {
    const s = net.state, me = s.mates.find((m) => m.id === s.me), taken = new Set(s.mates.filter((m) => m !== me).map((m) => m.who)); if (!me) return;
    if (me.who) { if (me.eye) net.act({ do: Do.choose, item: 3 }); return; } // рано — хост промолчит, а когда возьмёт и второй, состав придёт снова
    const n = [want || 3 - me.hero, 1, 2, 3, 4, 5, 6].find((k) => !taken.has(k)); if (n) net.act({ do: Do.choose, item: 1, n });
  });
}
