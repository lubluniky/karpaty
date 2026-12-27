/** Почему ночь началась снова: слово для чёрного экрана, одно на все главы. Упали — говорит тот, кто сбил последним; другое (увезли, опоздали) сервер называет сам ключом ui.end.why.* */
export const WHY = 'ui.end.why.';
export class Fate {
  private by = ''; private cold = false;
  /** Нас или напарника ударили. name — вид чужого, cold — тепла уже не было. */
  struck(name: string, cold: boolean): void { this.by = name; this.cold = cold; }
  /** Встали на ноги: старое не в счёт. */
  up(): void { this.by = ''; this.cold = false; }
  get key(): string { return `${WHY}${this.by === 'controller' ? 'controller' : this.cold ? 'cold' : 'foe'}`; }
}
