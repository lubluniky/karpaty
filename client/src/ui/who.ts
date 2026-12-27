/** Как зовут напарника. Имена от владельца приходят с сервера по цвету куртки и живут только в памяти: не пишем их ни в журнал, ни в localStorage. */
import { t } from './i18n.ts';

const given = ['', ''];
export function setNames(v: { mustard?: string; blue?: string } | null): void { given[0] = v?.mustard?.trim() ?? ''; given[1] = v?.blue?.trim() ?? ''; }
/** Имя от владельца, иначе введённое на билете; бота и того, кто пришёл без имени, зовём другом. */
export const nameOf = (m: { name: string; hero: number } | null | undefined): string => (m && given[m.hero & 1]) || m?.name.trim() || t('ui.friend');
