/** Общие клипы людей под рост каждого. Отдельно от who.ts, чтобы проверять без загрузчика моделей. */
import { AnimationClip } from 'three';

/** Ход таза чужого роста — под свой: k — во сколько раз таз выше. Клипы общие, поэтому правим копию. */
export function fit(clips: readonly AnimationClip[], k: number): AnimationClip[] {
  return clips.map((c) => new AnimationClip(c.name, c.duration, c.tracks.map((t) => { if (t.name !== 'hips.position') return t; const own = t.clone(); own.values = t.values.map((v) => v * k); return own; }), c.blendMode));
}
/** Файлы людей: кого нет в игре, того снимают с видеокарты. */
export const PERSON = /^(who|partner|mavka)-(?!sit$)/;
