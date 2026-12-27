/**
 * Звук в Safari: включить первым касанием и вернуть после звонка, шторки, блокировки и сворачивания.
 * Одного resume() мало: после звонка контекст бывает 'interrupted', а иногда говорит 'running' и молчит.
 */
interface Session { type: string }

/** Зови один раз, как только создан контекст. Возвращает «отпустить». onRun(true) — звук пошёл, false — стоит. */
export function keepAudio(ctx: AudioContext, onRun?: (on: boolean) => void): () => void {
  const session = (navigator as { audioSession?: Session }).audioSession;
  // Иначе бесшумный режим айфона выключает и игру. Обратная сторона: с 'playback' Safari играет и свёрнутый, поэтому при уходе останавливаем сами.
  if (session) try { session.type = 'playback'; } catch { /* старый Safari */ }
  let on = false, check = 0, off = false, tries = 0;
  const running = () => (ctx.state as string) === 'running';
  const tell = () => { const now = running(); if (now !== on) { on = now; onRun?.(on); } };
  const rest = () => { clearTimeout(check); check = 0; };
  const wake = () => {
    if (off || document.hidden || ctx.state === 'closed') return;
    if (!running()) { rest(); void ctx.resume().then(tell, () => { /* ждём касания */ }); return; }
    // Говорит, что играет, а время стоит: перезапускаем, до пяти раз подряд, дальше по касанию. Проверка уже ждёт — не сдвигаем её: касания идут чаще, чем она успевает.
    if (check) return; const at = ctx.currentTime;
    check = window.setTimeout(() => { check = 0; if (off || document.hidden || !running()) return; if (ctx.currentTime !== at) tries = 0; else if (tries++ < 5) void ctx.suspend().then(() => ctx.resume()).catch(() => {}); }, 600);
  };
  const seen = () => { if (off) return; if (document.hidden) { rest(); if (running()) void ctx.suspend().catch(() => {}); } else wake(); };
  // touchstart жестом не считается; pointerup, click и клавиша — считаются.
  const touch = () => { tries = 0; wake(); };
  // Смотрим любую перемену. После звонка Safari сам пишет 'running', иногда без звука, а иногда и свёрнутой странице. Быстро свернули и вернули — остановка доходит уже после возврата, её отменяем.
  const state = () => { tell(); seen(); };
  ctx.addEventListener('statechange', state); document.addEventListener('visibilitychange', seen); addEventListener('pageshow', wake); addEventListener('focus', wake);
  for (const e of GESTURES) addEventListener(e, touch, { capture: true, passive: true });
  wake();
  return () => {
    off = true; rest(); ctx.removeEventListener('statechange', state); document.removeEventListener('visibilitychange', seen); removeEventListener('pageshow', wake); removeEventListener('focus', wake);
    for (const e of GESTURES) removeEventListener(e, touch, { capture: true });
  };
}
/** События, которые Safari засчитывает как касание человека. */
export const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'] as const;
