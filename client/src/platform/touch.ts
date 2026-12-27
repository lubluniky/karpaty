/** Касания в Safari: страница не ездит, не увеличивается и не выделяется, а палец, который система забрала, отпускается. */

/** Где разрешено прокручивать и писать. Прокрутку в окне включай атрибутом data-scroll. */
const free = (t: EventTarget | null) => t instanceof Element && t.closest('input, textarea, select, [data-scroll]') !== null;

/** Один раз на страницу. user-scalable=no Safari не слушает, поэтому щипок и двойное касание гасим сами. */
export function lockPage(): () => void {
  const stop = (e: Event) => { if (e.cancelable) e.preventDefault(); };
  const move = (e: TouchEvent) => { if (e.cancelable && (e.touches.length > 1 || !free(e.target))) e.preventDefault(); };
  const soft = (e: Event) => { if (!free(e.target)) stop(e); };
  const on = { passive: false } as const;
  const d = document, list: [string, (e: never) => void][] = [['gesturestart', stop], ['gesturechange', stop], ['touchmove', move], ['dblclick', soft], ['contextmenu', soft], ['selectstart', soft], ['dragstart', stop]];
  for (const [n, f] of list) d.addEventListener(n, f as EventListener, on);
  const s = d.createElement('style');
  s.textContent = 'html,body{touch-action:none;overscroll-behavior:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;-webkit-text-size-adjust:100%}input,textarea{-webkit-user-select:text;user-select:text;font-size:max(16px,1em)}[data-scroll]{touch-action:pan-y;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}';
  d.head.prepend(s);
  return () => { for (const [n, f] of list) d.removeEventListener(n, f as EventListener); s.remove(); };
}

/**
 * Палец пропал не по воле игрока: шторка, звонок, переключатель программ, жест от края, четыре пальца на iPad.
 * Событие touchend при этом не приходит, и герой бежал бы вечно. В ответ отпусти всё: джойстик, обзор, кнопки.
 */
export function onTouchesLost(el: HTMLElement, lost: () => void): () => void {
  const hid = () => { if (document.hidden) lost(); };
  // Пальцев на экране меньше, чем мы помним: одно из отпусканий потерялось.
  let down = new Set<number>();
  const start = (e: TouchEvent) => { const now = new Set(Array.from(e.touches, (t) => t.identifier)); for (const id of down) if (!now.has(id)) { lost(); break; } down = now; };
  const end = (e: TouchEvent) => { down = new Set(Array.from(e.touches, (t) => t.identifier)); };
  const cancel = () => { down.clear(); lost(); };
  const o = { passive: true } as const;
  el.addEventListener('touchstart', start, o); addEventListener('touchend', end, o); addEventListener('touchcancel', cancel, o);
  document.addEventListener('visibilitychange', hid); addEventListener('blur', lost); addEventListener('pagehide', lost);
  return () => { el.removeEventListener('touchstart', start); removeEventListener('touchend', end); removeEventListener('touchcancel', cancel); document.removeEventListener('visibilitychange', hid); removeEventListener('blur', lost); removeEventListener('pagehide', lost); };
}
