/**
 * Экран не гаснет, пока играем. По https — Wake Lock: он слетает при каждом сворачивании, берём заново.
 * По http его нет, вместо него крошечное немое видео. Условия Safari (HTMLMediaElement::shouldDisableSleep): есть и картинка, и звуковая дорожка,
 * время идёт, без loop и без muted. Поэтому перематываем сами, а дорожка внутри — тишина.
 */
import { GESTURES } from './audio.ts';
import { CLIP } from './clip.ts';

type Lock = { release(): Promise<void>; addEventListener(e: 'release', f: () => void): void };
const nav = navigator as { wakeLock?: { request(t: 'screen'): Promise<Lock> } };
let want = false, lock: Lock | null = null, asking = false, video: HTMLVideoElement | null = null, bound = false;

/** true — держать, false — отпустить. Первый раз сработает по ближайшему касанию. */
export function keepAwake(on: boolean): void {
  want = on;
  if (!bound) { bound = true; document.addEventListener('visibilitychange', hold); for (const e of GESTURES) addEventListener(e, hold, { capture: true, passive: true }); }
  if (on) hold(); else { void lock?.release().catch(() => {}); lock = null; video?.pause(); }
}
/** Экран сейчас удерживается. */
export const awake = (): boolean => lock !== null || (video !== null && !video.paused);

function hold(): void {
  if (!want || document.hidden) return;
  if (nav.wakeLock) {
    if (lock || asking) return;
    asking = true;
    nav.wakeLock.request('screen').then((l) => {
      asking = false;
      if (!want) { void l.release().catch(() => {}); return; }
      lock = l; l.addEventListener('release', () => { if (lock === l) lock = null; });
    }, () => { asking = false; /* ждём касания */ });
    return;
  }
  if (!video) {
    const v = video = document.createElement('video');
    v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true'); v.disableRemotePlayback = true; v.tabIndex = -1;
    v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
    v.src = URL.createObjectURL(new Blob([Uint8Array.from(atob(CLIP), (c) => c.charCodeAt(0))], { type: 'video/mp4' }));
    // Отмотать до конца: доигравшее видео сон не держит.
    v.addEventListener('timeupdate', () => { if (v.currentTime > v.duration - 4) v.currentTime = 0; });
    document.body.append(v);
  }
  if (video.paused) void video.play().catch(() => { /* ждём касания */ });
}
