/** Чей ход виден и без сервера: билеты показывают вместе, на поезд садятся вместе. Без DOM: проверяется отдельно. */
export const SITS = 16, TICKET = 32; // биты героя: data/STATE.md
/** Шаги «садитесь оба», по всем главам. Новый шаг aboard в data/chapters — допиши сюда, turn.test.ts напомнит. */
export const BOARD: ReadonlySet<string> = new Set(['ch1.depart.1', 'ch1.go_on.0', 'ch2.depart.1', 'ch3.leave.0', 'ch4.board.0', 'ch4.go.0', 'ch5.home.0']);
interface Who { state: number; frame: number }
/** 1 — мой ход, 2 — напарника, 0 — ничей. */
export function whose(quests: readonly { id: string; step: number; done: boolean }[], me: Who, o: Who): number {
  for (let i = 0; i < quests.length; i++) {
    const q = quests[i]!; if (q.done) continue; const k = `${q.id}.${q.step}`;
    if (k === 'ch1.wake.1') { const a = me.state & TICKET, b = o.state & TICKET; return a && !b ? 2 : b && !a ? 1 : 0; }
    if (BOARD.has(k)) { const a = me.frame > 0 || me.state & SITS, b = o.frame > 0 || o.state & SITS; return a && !b ? 2 : b && !a ? 1 : 0; }
    if (k === 'ch5.light.1') { const a = me.frame === 0, b = o.frame === 0; return a && !b ? 2 : b && !a ? 1 : 0; } // здесь наоборот: сходят оба
  }
  return 0;
}
