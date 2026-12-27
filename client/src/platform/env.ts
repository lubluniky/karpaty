/** Где мы запущены. Safari 26+ пишет в строке браузера старую iOS, поэтому версию берём из Version/. */
const ua = navigator.userAgent;
export const iphone = /iPhone/.test(ua);
/** iPad называет себя маком, выдают его касания. */
export const ipad = !iphone && navigator.maxTouchPoints > 1 && /Mac|iPad/.test(ua);
export const ios = iphone || ipad;
/** Открыли со значка «На экран Домой»: нет панелей Safari. */
export const icon = (navigator as { standalone?: boolean }).standalone === true || matchMedia('(display-mode: standalone)').matches;
/** https или свой адрес. Без него нет Wake Lock, crypto.subtle, randomUUID, AudioWorklet, буфера обмена, а на iOS 27 ещё и JIT. */
export const secure = isSecureContext;

let slow: boolean | null = null;
/**
 * JavaScript идёт без JIT: iOS 27 так открывает страницы по http (WebKit 324968), ещё это делает «Режим блокировки».
 * Мерит один раз: быстрый движок отвечает за 3–10 мс, медленный примерно за 90. Зови до загрузки или под её экраном.
 * Меньше пикселей и эффектов такому устройству не помогут: занят процессор.
 */
export function slowJs(): boolean {
  if (slow !== null) return slow;
  slow = true;
  // Первые круги движок ещё разогревается, поэтому хватает одного быстрого.
  for (let k = 0; k < 5 && slow; k++) { const t = performance.now(); if (spin(1e6) < 0) return true; if (performance.now() - t < 9) slow = false; }
  return slow;
}
function spin(n: number): number { let x = 0.5, s = 0; for (let i = 0; i < n; i++) { x = 3.7 * x * (1 - x); s += Math.sqrt(x) * 0.5; } return s; }
