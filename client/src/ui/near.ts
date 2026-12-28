/** До чего дотянешься из окна сумки и с карточки: те же правила, что у сервера (act.go, nearBuild и give), с запасом на шаг. */
import type { NetEntity } from '../net/types.ts';

const apart = (a: NetEntity, b: NetEntity): number => Math.hypot(a.wx - b.wx, a.wz - b.wz);
/** Стою у вещи: сервер берёт с 3 м и только в своём вагоне, верстак за стеной не в счёт. */
export function at(me: NetEntity | undefined, all: Iterable<NetEntity>, type: string): boolean { if (me) for (const e of all) if (e.typeName === type && e.frame === me.frame && apart(e, me) < 2.6) return true; return false; }
/** Другу в руки: сервер берёт с 3 м, но пока я листаю сумку, он ходит. */
export const GIVE = 2.8;
export const gives = (me: NetEntity | undefined, e: NetEntity | undefined): boolean => !!me && !!e && apart(e, me) < GIVE;
