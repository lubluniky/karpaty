/**
 * Вход в игру. Параметры адреса для проверки:
 *   ?fake=1 — сервер понарошку; &spot=wagon|cab|driver|forest|seat (сидит на лавке), &speed=м/с, &calm=1, &n=безбилетников, &rain=1 — дождь, &ch=5 — глава, &dawn=0…100, &weather=3 — погода числом из Weather (снег)
 *   ?bench=1 — замер на живом устройстве (docs/qa/bench.md)
 *   ?who=1–6 — персонаж, с auto=1 берётся сам; ?who=1,4 вместе с fake=1 — свой и напарника, уже выбраны
 *   ?auto=1 — без стартового экрана; ?hero=0|1; ?name=; ?bot=1 — играет сам; ?plain=1 — мир-заглушка; ?q=low|mid|high
 */
import { boot, comeBack } from './game/boot.ts';
import { returned } from './net/again.ts';
import { noPicture, picture } from './ui/blank.ts';
import { recall } from './ui/resume.ts';

const known = recall() !== null; // до входа: потом метку пишет уже эта страница
const q = new URLSearchParams(location.search), num = (k: string) => (q.has(k) ? Number(q.get(k)) : undefined);
const hero = q.get('hero') === 'navy' ? 1 : q.get('hero') === 'mustard' ? 0 : num('hero');
const who = q.get('who')?.split(',').map(Number) ?? [];
const bench = import.meta.glob<{ startBench(b: typeof boot): void }>('./bench/index.ts')['./bench/index.ts'];
if (bench && q.has('bench')) void bench().then((b) => b.startBench(boot));
else boot(document.getElementById('view') as HTMLCanvasElement, document.getElementById('ui')!, {
  auto: q.has('auto'), hero, who: who[0] || undefined, name: q.get('name') ?? undefined, bot: q.has('bot'), plain: q.has('plain'),
  fake: q.has('fake') ? { spot: (q.get('spot') as 'wagon' | null) ?? 'wagon', speed: num('speed'), s: num('s'), calm: q.has('calm'), passengers: num('n'), chapter: num('ch'), dawn: num('dawn'), weather: num('weather'), who: who.length > 1 ? [who[0] || 0, who[1] || 0] : undefined, rain: q.has('rain') && q.get('rain') !== '0' } : undefined,
}).then((app) => {
  (globalThis as unknown as { karpaty: unknown }).karpaty = app;
  const back = setInterval(() => { if (app.game.placed) { clearInterval(back); returned(known); } }, 500);
  // Готов, когда герой на месте и прошло несколько кадров.
  const wait = (n: number): void => { requestAnimationFrame(() => { if (n <= 0) document.documentElement.dataset.ready = '1'; else wait(!q.has('auto') || (app.game.placed && !app.game.beings.people.busy) ? n - 1 : n); }); }; wait(4);
}).catch((e: unknown) => { console.error('игра не запустилась', e); if (q.has('fake') || q.has('bench')) return; if (picture()) comeBack('start'); else noPicture(document.getElementById('ui')!); });
