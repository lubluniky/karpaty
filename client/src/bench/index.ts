/**
 * Замер на живом устройстве. Адрес: ?bench=1 — 72 секунды; ?bench=long — 15 минут, на нагрев.
 *   &secs=20 — своя длина в секундах; &q=low|mid|high — закрепить качество; &device=iPad%20M2 — подпись на итоге.
 * В конце большой экран: его фотографируют. Для скриптов: document.documentElement.dataset.bench = 'done', сам отчёт в globalThis.karpatyBench.
 */
import { device, type Device } from './device.ts';
import { Meter, type Part } from './meter.ts';
import { LEGS, type App } from './route.ts';
import { watchVram } from './vram.ts';

export interface Check { name: string; value: string; limit: string; /** null — справочно, вердикта нет */ ok: boolean | null; note?: string }
export interface Report { ok: boolean; valid: boolean; device: Device; whole: Part; parts: Part[]; checks: Check[]; minutes: number[]; quality: string; dpr: [number, number]; moves: number; seconds: number; warnings: string[] }
type Boot = (canvas: HTMLCanvasElement, root: HTMLElement, o: { auto: boolean; fake: { spot: 'wagon'; speed: number; passengers: number } }) => Promise<unknown>;

const LIMIT = { js: 3, js99: 5, calls: 150, tris: 400_000, mb: 250, loadMb: 42 };
/** GAME.md просит «ровные 60», числа для хвоста там нет. Порог наш: меньше 1 % пропущенных кадров. */
const OURS = { fps: 58.5, p99: 25 };
const WARM = 1.5, MB = 1048576;
const n1 = (v: number): string => v.toFixed(1).replace('.', ','), k1 = (v: number): string => `${Math.round(v / 1000)} тыс.`;

export async function startBench(boot: Boot): Promise<void> {
  performance.setResourceTimingBufferSize(2000); // по умолчанию браузер помнит 250 файлов, а глава берёт больше трёхсот: загрузка выходила меньше настоящей
  const q = new URLSearchParams(location.search), long = q.get('bench') === 'long', total = Math.max(8, Number(q.get('secs')) || (long ? 900 : 72));
  // Коснулись экрана при загрузке — игра предложила бы настроить яркость и закрыла замер. На это время считаем её настроенной.
  const LIT = 'kin.lit'; let lit: string | null = '1'; try { lit = localStorage.getItem(LIT); localStorage.setItem(LIT, '1'); } catch { /* частный режим */ }
  const vram = watchVram(), canvas = document.getElementById('view') as HTMLCanvasElement;
  const app = await boot(canvas, document.getElementById('ui')!, { auto: true, fake: { spot: 'wagon', speed: 12, passengers: 6 } }) as App, e = app.engine;
  (globalThis as unknown as Record<string, unknown>).karpaty = app;
  for (let i = 0; !app.game.placed; i++) { if (i > 600) throw new Error('замер: герой так и не появился'); await new Promise((r) => setTimeout(r, 50)); }
  await lock(); if (lit === null) try { localStorage.removeItem(LIT); } catch { /* частный режим */ }

  const css = document.createElement('style'); css.textContent = CSS; document.head.append(css);
  // Закрывает экран от касаний: путь одинаков, кто бы ни держал устройство.
  const veil = document.createElement('div'); veil.className = 'bench-veil'; const say = document.createElement('div'); say.className = 'bench-say'; veil.append(say); document.body.append(veil);

  // Длинный замер ходит кругами по 72 секунды.
  const lap = Math.min(total, 72), laps = Math.max(1, Math.round(total / lap)), meter = new Meter(e, laps * lap + 30), programs0 = e.stats.programs;
  let leg = -1, t = 0, frames = 0, round = 0, dprMin = 9, dprMax = 0, dprWas = 0, qualityWas = '', moves = 0, mb = 0, hidden = 0, second = -1, end: () => void = () => {};
  const done = new Promise<void>((r) => { end = r; }), onHide = () => { if (document.hidden) hidden++; }; document.addEventListener('visibilitychange', onHide);
  meter.before = (dt) => {
    if (leg < 0 || t >= LEGS[leg]!.share * lap + WARM) { leg++; t = 0; frames = 0; meter.now = -1; if (leg >= LEGS.length) { leg = 0; if (++round >= laps) { meter.now = -1; meter.before = null; end(); return; } } LEGS[leg]!.enter(app); }
    const l = LEGS[leg]!, span = l.share * lap + WARM; if (++frames === 3) l.place(app);
    if (frames >= 3) { t += dt; l.go(app, t, Math.min(1, t / span), dt); }
    if (t > WARM) meter.now = leg;
    const s = e.stats; dprMin = Math.min(dprMin, s.dpr); dprMax = Math.max(dprMax, s.dpr); if (dprWas && s.dpr !== dprWas) moves++; if (qualityWas && e.quality !== qualityWas) moves++; dprWas = s.dpr; qualityWas = e.quality;
    mb = Math.max(mb, vram.tex + vram.buf + vram.rb);
    const now = Math.round((round * (lap + WARM * LEGS.length)) + t); if (now !== second) { second = now; say.textContent = `замер ${long ? `, круг ${round + 1} из ${laps}` : ''}: ${l.name}. Не трогай экран`.replace(' ,', ','); }
  };
  await done; document.removeEventListener('visibilitychange', onHide); meter.stop(); e.stop();

  const gl = e.renderer.getContext(), d = device(gl), w = meter.whole(), minutes = meter.minutes(), screenMb = gl.drawingBufferWidth * gl.drawingBufferHeight * 4 * 2 / MB, gpu = mb / MB + screenMb;
  let net = 0, blind = 0; for (const r of performance.getEntriesByType('resource') as PerformanceResourceTiming[]) { net += r.encodedBodySize; if (!r.encodedBodySize) blind++; }
  const grew = e.stats.programs - programs0, mac = /Mac$/.test(d.name), aside = mac ? undefined : 'потолок задан для Мака';
  const checks: Check[] = [
    { name: 'Кадры в секунду', value: n1(w.fps), limit: '60', ok: w.fps >= OURS.fps },
    { name: 'Кадр p99', value: `${n1(w.p99)} мс`, limit: `${OURS.p99} мс *`, ok: w.p99 <= OURS.p99 },
    { name: 'JS в среднем', value: `${n1(w.js)} мс`, limit: `${LIMIT.js} мс`, ok: w.js <= LIMIT.js, note: aside },
    { name: 'JS p99', value: `${n1(w.js99)} мс`, limit: `${LIMIT.js99} мс`, ok: w.js99 <= LIMIT.js99, note: aside },
    { name: 'Вызовы, максимум', value: String(w.calls), limit: String(LIMIT.calls), ok: w.calls <= LIMIT.calls },
    { name: 'Треугольники', value: k1(w.tris), limit: k1(LIMIT.tris), ok: w.tris <= LIMIT.tris },
    { name: 'Видеопамять', value: `${Math.round(gpu)} МБ`, limit: `${LIMIT.mb} МБ`, ok: gpu <= LIMIT.mb },
    { name: 'Загрузка', value: `${n1(net / MB)} МБ`, limit: `${LIMIT.loadMb} МБ`, ok: net / MB <= LIMIT.loadMb, note: undefined },
    { name: 'Новые шейдеры в игре', value: String(grew), limit: '0', ok: grew <= 0 },
  ];
  const warnings: string[] = [];
  if (d.soft) warnings.push('Рисует процессор: скорость не считается');
  if (!d.secure) warnings.push('Открыто по http: Safari работает без ускорения JS, замер не считается');
  if (!d.apple) warnings.push('Это не iPad, не iPhone и не Мак: скорость не считается');
  if (blind) warnings.push(`Вес ${blind} файлов браузер не сказал`);
  if (hidden) warnings.push('Страницу сворачивали: повтори замер');
  if (meter.dropped) warnings.push(`Не записано кадров: ${meter.dropped}`);
  const r: Report = { ok: checks.every((c) => c.ok !== false), valid: d.apple && !d.soft && d.secure && !hidden && !meter.dropped, device: d, whole: w, parts: LEGS.map((l, i) => meter.part(i, l.name)), checks, minutes, quality: e.quality, dpr: [dprMin, dprMax], moves, seconds: Math.round(sumSeconds(w)), warnings };
  (globalThis as unknown as Record<string, unknown>).karpatyBench = r;
  say.remove(); veil.append(sheet(r, e.auto, gl)); document.documentElement.dataset.bench = 'done';
}
const sumSeconds = (p: Part): number => p.avg * p.frames / 1000;

async function lock(): Promise<void> { try { await (navigator as Navigator & { wakeLock?: { request(k: 'screen'): Promise<unknown> } }).wakeLock?.request('screen'); } catch { /* экран может погаснуть: об этом сказано в docs/qa/bench.md */ } }

const el = (tag: string, cls: string, text = ''): HTMLElement => { const x = document.createElement(tag); if (cls) x.className = cls; if (text) x.textContent = text; return x; };
function sheet(r: Report, auto: boolean, gl: WebGLRenderingContext | WebGL2RenderingContext): HTMLElement {
  const box = el('div', 'bench-sheet'), left = el('div', 'bench-left'), right = el('div', 'bench-right');
  const bad = r.checks.filter((c) => c.ok === false).length;
  left.append(el('div', 'bench-fps', n1(r.whole.fps)), el('div', 'bench-unit', 'кадров в секунду'), el('div', `bench-verdict ${!r.valid ? 'zb-warn' : r.ok ? 'zb-good' : 'zb-bad'}`, !r.valid ? 'Не считается' : r.ok ? 'Прошло' : `Не прошло: ${bad}`));
  for (const w of r.warnings) left.append(el('div', 'bench-alert', w));
  const info = el('div', 'bench-info'); for (const s of [r.device.name, r.device.system, r.device.card, `экран ${r.device.screen}`, `кадр ${gl.drawingBufferWidth}×${gl.drawingBufferHeight}, плотность ${r.dpr[0].toFixed(2)}–${r.dpr[1].toFixed(2)}`, `качество ${r.quality}${auto ? ', само' : ', закреплено'}, смен ${r.moves}`, `${r.seconds} с, ${new Date().toLocaleString('ru')}`]) info.append(el('div', '', s)); left.append(info);
  const t = el('div', 'bench-checks'); for (const c of r.checks) t.append(el('b', c.ok === null ? '' : c.ok ? 'zb-good' : 'zb-bad', c.ok === null ? '·' : c.ok ? '✓' : '✗'), el('span', '', c.name + (c.note ? ' †' : '')), el('b', 'zb-num', c.value), el('span', 'zb-num zb-dim', c.limit)); right.append(t);
  const p = el('div', 'bench-parts'); for (const h of ['', 'к/с', 'кадр', 'p99', 'худший', 'JS', 'вызовы', 'треуг.', '> 25 мс']) p.append(el('span', h ? 'zb-num zb-dim' : 'zb-dim', h));
  for (const x of r.parts) { p.append(el('span', '', x.name)); for (const v of [n1(x.fps), n1(x.avg), n1(x.p99), n1(x.worst), n1(x.js), String(x.calls), k1(x.tris), String(x.slow)]) p.append(el('span', 'zb-num', v)); } right.append(p);
  if (r.minutes.length > 2) { const m = r.minutes, a = m[0]!, z = m[m.length - 1]!; right.append(el('div', 'bench-heat', `По минутам: ${m.map((v) => Math.round(v)).join(' ')}. С начала ${z >= a - 1 ? 'не просело' : `просело на ${n1(a - z)}`}`)); }
  right.append(el('div', 'bench-foot', `* порог наш, остальные из GAME.md${r.checks.some((c) => c.note) ? '. † потолок задан для Мака, часы Safari грубые: примерно' : ''}`));
  box.append(left, right); return box;
}

const CSS = `
.bench-veil{position:fixed;inset:0;z-index:9999;touch-action:none;font:400 clamp(11px,1.57vmin + 5.9px,21px)/1.35 -apple-system,system-ui,sans-serif;color:#f2f0ea;font-variant-numeric:tabular-nums}
.bench-say{position:absolute;left:max(12px,env(safe-area-inset-left));bottom:max(8px,env(safe-area-inset-bottom));font-size:13px;color:#cfd6da;text-shadow:0 1px 2px #000}
.bench-sheet{position:absolute;inset:0;background:#0b0d0f;display:grid;grid-template-columns:minmax(0,34fr) minmax(0,66fr);gap:0 3vmin;padding:max(2.4vmin,env(safe-area-inset-top)) max(3vmin,env(safe-area-inset-right)) max(2vmin,env(safe-area-inset-bottom)) max(3vmin,env(safe-area-inset-left));align-items:center;overflow:auto}
.bench-fps{font-size:min(12.5vw,30vmin);line-height:.95;font-weight:700;letter-spacing:-.04em}.bench-unit{color:#aab3b8}
.bench-verdict{font-size:1.9em;font-weight:700;margin:.35em 0 .3em}.zb-good{color:#5fd38a}.zb-bad{color:#ff7a6b}.zb-warn{color:#ffc14d}
.bench-alert{color:#ffc14d;margin-bottom:.3em}.bench-info{color:#c3cbd0;font-size:.9em;overflow-wrap:anywhere}.bench-info div:first-child{color:#f2f0ea;font-weight:600;font-size:1.15em}
.bench-checks{display:grid;grid-template-columns:1.4em 1fr auto auto;gap:.16em .9em;font-size:1.12em;align-items:baseline}.zb-num{text-align:right;white-space:nowrap}.zb-dim{color:#97a1a7}
.bench-parts{display:grid;grid-template-columns:1fr repeat(8,auto);gap:.1em 1em;margin-top:.9em;padding-top:.7em;border-top:1px solid #30363a;font-size:.92em}
.bench-heat{margin-top:.6em}.bench-foot{margin-top:.5em;color:#97a1a7;font-size:.82em}
`;
