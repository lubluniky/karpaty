/** Картинки нет: видеокарта её отняла и новую не даёт, игра не запустилась вовсе. Экран без WebGL и без движка: слова, кнопка, и сами пробуем снова. */
import './style.css';
import { again } from '../net/again.ts';
import { el } from './dom.ts';
import { setLang, t, type Lang } from './i18n.ts';

/** Дадут ли сейчас картинку. Спрашиваем на чужом холсте, свой ещё пригодится игре. */
export const picture = (): boolean => { try { return document.createElement('canvas').getContext('webgl2') !== null; } catch { return false; } };

/** Страницу не перезагружаем, пока картинки нет: браузер после потери не даёт её минуту-другую, и круг ничего не меняет. */
export function noPicture(root: HTMLElement): void {
  try { setLang(((JSON.parse(localStorage.getItem('kin.set') ?? '{}') as { lang?: Lang }).lang) ?? 'uk'); } catch { /* останется украинский */ }
  root.replaceChildren(); root.classList.add('ui'); const s = el('section', 'load blank', root); s.dataset.ui = '';
  el('h2', '', s, t('ui.blank')); el('p', 'load-what', s, t('ui.blank.more')); const b = el('button', 'go', s); b.type = 'button'; el('span', '', b, t('ui.reload')); b.onclick = () => { again('hand'); };
  const timer = setInterval(() => { if (!document.hidden && picture()) { clearInterval(timer); again('start'); } }, 5000);
}
