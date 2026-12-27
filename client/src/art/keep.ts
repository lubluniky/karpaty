import type { Material, Mesh, Object3D, Texture } from 'three';

/** Кто что держит из общего кэша: ключ жив, пока его держит хоть один. */
const held = new Map<string, number>();

export class Keep {
  private readonly mine = new Set<string>(); private gone = false;
  static has(key: string): boolean { return held.has(key); }
  /** Отдали всё — больше не держит: опоздавшая загрузка прошлой главы ничего за собой не оставит. */
  add(key: string): void { if (this.gone || this.mine.has(key)) return; this.mine.add(key); held.set(key, (held.get(key) ?? 0) + 1); }
  free(): void { this.gone = true; for (const k of this.mine) { const n = held.get(k)! - 1; if (n) held.set(k, n); else held.delete(k); } this.mine.clear(); }
}

/** Что ещё едет по сети. Одна загрузка часто тянет за собой следующую, поэтому ждём, пока не станет пусто. */
export class Flight {
  private readonly all = new Set<Promise<unknown>>();
  add<T>(p: Promise<T>): Promise<T> { const out = (): void => { this.all.delete(p); }; this.all.add(p); p.then(out, out); return p; }
  /** Всё приехало или сорвалось — true. Дольше ms не держим: лучше рывок потом, чем вечная загрузка. */
  async landed(ms: number): Promise<boolean> {
    let late = false, timer: ReturnType<typeof setTimeout> | undefined; const end = new Promise<void>((ok) => { timer = setTimeout(() => { late = true; ok(); }, ms); });
    do { await Promise.race([Promise.allSettled(this.all), end]); await new Promise((ok) => setTimeout(ok)); } while (this.all.size && !late);
    clearTimeout(timer); return !this.all.size;
  }
}

/** Что модель держит на видеокарте: сетки и картинки. */
export type Asset = { dispose(): void };
export function assetsOf(root: Object3D, to: Set<Asset>): void {
  root.traverse((o) => { const m = o as Mesh; if (!m.isMesh) return; to.add(m.geometry); for (const x of [m.material].flat() as Material[]) for (const t of Object.values(x)) if ((t as Texture | null)?.isTexture) to.add(t as Texture); });
}
