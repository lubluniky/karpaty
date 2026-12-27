/** Последняя глава: после неё часы уже пошли. */
export const LAST = 5;
/** Строка над названием на странице итогов: у глав 1–4 время стоит, 03:33, у последней — 03:34 (docs/story/README.md). */
export const finTop = (c: number, t: (k: string) => string): string => c === LAST ? t('ui.fin.last') : `${t(`ui.fin.end.${c}`)} · ${t('ui.fin.time')}`;
