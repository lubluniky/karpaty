/** Что показывать в крафте. Из построек игра умеет ставить только щит: у остальных нет ни призрака, ни модели, и кнопка закрывала бы сумку впустую.
 *  Чай варят у печки, а печку не построить. Появится постройка — внести её сюда. */
const BUILT = new Set(['shutter']);
export const offered = (r: { build?: string; near?: string }): boolean => (!r.build || BUILT.has(r.build)) && r.near !== 'stove';
