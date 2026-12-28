import { Anim, Kind } from '../net/proto.gen.ts';
import type { NetEntity } from '../net/types.ts';

/** Наверху сейчас чужой: ради него и лезут на крышу, поэтому метка и подсказка живут не дольше его. Бит 16 — «на крыше» (data/STATE.md): спрыгнул или повис на окне — бит погас.
 *  У контролёра этот бит о другом, а Мавка притворяется напарником, и выдавать её меткой нельзя. */
export const aloft = (all: ReadonlyMap<number, NetEntity>): boolean => {
  for (const e of all.values()) if (e.kind === Kind.monster && (e.state & 16) !== 0 && e.frame > 0 && e.typeName !== 'controller' && e.typeName !== 'mavka' && (e.anim & 127) !== Anim.die) return true;
  return false;
};
