/** Люди: напарник m и f, шестеро попутчиков и двойник каждого. Файлы: who-<key>, mavka-<key>; своего нет — прежний partner-<m|f>.
 *  У попутчика в файле только сетка и карты. Клипы общие, из people-m и people-f (clips_from в json): рост у всех разный, поэтому ход таза пересчитан под свой. */
import heroes from '@data/heroes.json';
import type { BufferGeometry, Material, Mesh } from 'three';
import { idOf, model, type Model } from './assets.ts';
import { fit } from './fit.ts';
import type { Body, Jacket, Look } from './types.ts';

const HERO = new Map(heroes.heroes.map((h) => [h.id, { key: h.key, body: (h.fig ? 'f' : 'm') as Body }]));
/** Прежняя фигура: без персонажа она идёт за курткой. */
const bodyOf = (jacket: Jacket, look?: Look): Body => (typeof look === 'string' ? look : HERO.get(look ?? 0)?.body ?? (jacket === 'navy' ? 'm' : 'f'));

const once = <T>(m: Map<string, Promise<T>>, k: string, f: () => Promise<T>): Promise<T> => { let p = m.get(k); if (!p) m.set(k, p = f()); return p; };
const people = new Map<string, Promise<Model | null>>(), doubles = new Map<string, Promise<Model | null>>();
/** Модель человека вместе с общими клипами. */
const person = (id: string): Promise<Model | null> => once(people, id, async () => {
  const own = await model(id), from = own?.info.clips_from; if (!own || typeof from !== 'string') return own;
  const all = await model(from); if (!all) { console.error(`${id}: нет клипов ${from}`); return own; }
  const y = (m: Model): number => (m.info.hips as number[] | undefined)?.[1] ?? Number(m.info.height ?? 1), has = new Set(own.clips.map((c) => c.name));
  return { ...own, clips: [...own.clips, ...fit(all.clips.filter((c) => !has.has(c.name)), y(own) / y(all))], info: { ...own.info, pace: own.info.pace ?? all.info.pace, clips: { ...(all.info.clips as object), ...(own.info.clips as object) } } };
});
interface Found { file: string; m: Model }
const human = async (jacket: Jacket, look?: Look): Promise<Found | null> => {
  const h = typeof look === 'number' ? HERO.get(look) : undefined; for (const file of [...(h ? [`who-${h.key}`] : []), `partner-${bodyOf(jacket, look)}`]) { const m = await person(file).catch((e: unknown) => { console.error(`люди: ${file}`, e); return null; }); if (m) return { file, m }; } return null;
};
/** Двойник: сетка своя, материалы и клипы того, кем притворяется. Её файла нет — остаётся он сам, без проёма. */
const other = async (jacket: Jacket, look?: Look): Promise<Found | null> => {
  const mate = await human(jacket, look); if (!mate) return null; const file = mate.file.replace(/^\w+-/, 'mavka-');
  const m = await once(doubles, file, async () => {
    const own = await model(file); if (!own) return null; if (own.info.of !== mate.m.info.bytes) console.error(`${file}: перепечён напарник, запусти assets/models/src/mavka/rebuild`); const mats = new Map<string, Material>();
    mate.m.root.traverse((o) => { const m = (o as Mesh).material as Material | undefined; if (m) mats.set(m.name, m); });
    own.root.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; const g = m.geometry as BufferGeometry; if (g.hasAttribute('color')) { g.setAttribute('aHole', g.getAttribute('color')); g.deleteAttribute('color'); } const like = mats.get((m.material as Material).name); if (like) m.material = like; });
    const mine = new Set(own.clips.map((c) => c.name)); return { root: own.root, clips: [...own.clips, ...mate.m.clips.filter((c) => !mine.has(c.name))], batch: null, info: { ...mate.m.info, ...own.info, clips: { ...(mate.m.info.clips as object), ...(own.info.clips as object) } } };
  }).catch((e: unknown) => { console.error(`люди: ${file}`, e); return null; });
  return m ? { file, m } : mate;
};
export const humanModel = (jacket: Jacket, look?: Look): Promise<Model | null> => human(jacket, look).then((f) => f?.m ?? null);
export const doubleModel = (jacket: Jacket, look?: Look): Promise<Model | null> => other(jacket, look).then((f) => f?.m ?? null);

/** Файлы тех, кто сейчас в игре: остальных людей снимают с видеокарты. */
let cast: ReadonlySet<string> = new Set();
export const inCast = (id: string): boolean => cast.has(id);
/** Скачать этих людей, а в главе с двойником и двойника каждого. */
export async function loadPeople(list: readonly { jacket: Jacket; look: Look }[], double: boolean): Promise<void> {
  const got = await Promise.all(list.flatMap((p) => [human(p.jacket, p.look), ...(double ? [other(p.jacket, p.look)] : [])])); cast = new Set(got.flatMap((f) => (f ? [f.file, idOf(f.file)] : [])));
}
