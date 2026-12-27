/** Кто что держит из общего кэша: ключ жив, пока его держит хоть один. */
const held = new Map<string, number>();

export class Keep {
  private readonly mine = new Set<string>(); private gone = false;
  static has(key: string): boolean { return held.has(key); }
  /** Отдали всё — больше не держит: опоздавшая загрузка прошлой главы ничего за собой не оставит. */
  add(key: string): void { if (this.gone || this.mine.has(key)) return; this.mine.add(key); held.set(key, (held.get(key) ?? 0) + 1); }
  free(): void { this.gone = true; for (const k of this.mine) { const n = held.get(k)! - 1; if (n) held.set(k, n); else held.delete(k); } this.mine.clear(); }
}
