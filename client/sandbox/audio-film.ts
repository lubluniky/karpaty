/** Прогон звука без ушей: сценарий поездки в OfflineAudioContext, итог WAV и числа. ?t=ride|out|fear|foley|voice, шестеро: six-wood|six-car|six-cave|pairs|choose|over. */
import { audio } from '../src/audio/index.ts';
import { NAMES } from '../src/audio/names.ts';

const q = new URLSearchParams(location.search), what = q.get('t') ?? 'ride', R = 48000;
const plans: Record<string, { sec: number; step(t: number, dt: number, at: (s: number) => boolean): void }> = {};
const me = { z: 0, v: 0, way: 0 };
const move = (dt: number, v: number): void => { me.v = v; const w = me.way; me.way += v * dt; me.z += v * dt; if (v > 0.6 && (Math.floor(me.way / 9) !== Math.floor(w / 9) || Math.floor((me.way + 6.6) / 9) !== Math.floor((w + 6.6) / 9))) audio.play('rail_joint', undefined, 0.25 + v / 14 * 0.5); audio.scene('ride', v / 14); };
const speed = (t: number): number => (t < 3 ? 0 : t < 23 ? Math.min(14, (t - 3) * 0.7) : t < 32 ? 14 : Math.max(0, 14 - (t - 32) * 1.6));
plans.ride = { sec: 60, step(t, dt) { audio.scene('inside', 1); move(dt, speed(t)); } };
plans.out = { sec: 60, step(t, dt) { audio.scene('inside', 0); move(dt, speed(t)); } };
plans.fear = { sec: 24, step(t, dt) { audio.scene('danger', Math.min(1, t / 18)); move(dt, 0); } };
const clamp01 = (x: number): number => Math.min(1, Math.max(0, x)), names = Object.keys(NAMES);
plans.foley = { sec: names.length * 1.5 + 2, step(t, dt, at) { move(dt, 0); names.forEach((n, i) => { if (at(1 + i * 1.5)) audio.play(n, n.startsWith('step') ? undefined : { x: Math.sin(i) * 3, y: 1.5, z: 2 }); }); } };
plans.voice = { sec: 26, step(t, dt, at) { audio.scene('inside', 1); move(dt, 6); if (at(1)) { audio.play('scene.ch1.call.1'); audio.play('scene.ch1.call.2'); audio.play('scene.ch1.speaker.1'); } if (at(16)) audio.play('passenger.1', { x: -1, y: 1.6, z: me.z }); if (at(19)) audio.play('scene.ch1.alone.1'); } };

/** Глава 3: шаги, щелчок, недоведённый щелчок, слово, удар, вздох. Потом Порожняк: два спокойных вдоха и два быстрых. */
let ph = 0;
plans.ctl = { sec: 46, step(t, dt, at) {
  audio.scene('inside', 0); audio.scene('tunnel', t < 21 ? 1 : 0); move(dt, 0); const p = { x: 1.5, y: 1.8, z: me.z + 7 - Math.min(5, t * 0.5) };
  for (let i = 0; i < 11; i++) if (at(1 + i * 0.75)) audio.play('ctl.step', { ...p, y: 0 }); for (const s of [2, 5]) if (at(s)) audio.play('ctl.click', p); if (at(8)) audio.play('scene.ch3.controller.1', p);
  if (at(10.5)) audio.play('ctl.half', p); if (at(11.6)) audio.play('ctl.punch', p); if (at(13.5)) audio.play('ctl.half', p); if (at(15)) audio.play('scene.ch3.controller.2', p); if (at(17)) audio.play('ctl.breath', p);
  if (t > 22) { ph += dt / (t < 34 ? 5.2 : 3.5); audio.breath({ x: 0, y: 2, z: me.z - 14 }, ph % 1); }
} };

/** Глава 4: рычаг, защёлка, ложная и настоящая Віра, колонка, мост, за хвостом второй ритм с 60 до 8 метров, дыхание и стекло. */
plans.ch4 = { sec: 74, step(t, dt, at) {
  const go = t > 27, v = go ? Math.min(9, (t - 27) * 1.2) : 0, m = Math.max(8, 60 - (t - 38) * 1.9), hunt = t > 38 && t < 70, k = hunt ? clamp01((m - 8) / 14) : 1;
  audio.scene('inside', go ? 1 : 0); audio.scene('ride', v / 14); audio.train({ x: 0, y: 1, z: me.z + 18 }, 0, { v, fire: 0.6, throttle: go ? 0.7 : 0, brake: 0 }); me.way += v * dt; me.z += v * dt; const p = { x: 1.2, y: 1, z: me.z + 1.5 };
  for (let i = 0; i < 6; i++) if (at(1 + i * 1.1)) audio.play('lever', p); if (at(3)) audio.play('scene.ch4.alone.1'); if (at(8)) audio.play('latch', p); if (at(9.5)) audio.play('scene.ch4.not_me.1'); if (at(16)) audio.play('water', { ...p, x: 3 });
  for (let i = 0; i < 8; i++) if (at(17 + i * 0.55)) audio.play('step_forest', undefined, 0.6);
  if (at(21.5)) audio.play('ratchet', p); if (at(22.1)) audio.play('ratchet', p); if (at(22.7)) audio.play('ratchet', p); if (at(24)) audio.play('gate', { x: 6, y: 3, z: me.z + 12 });
  audio.scene('viaduct', t > 32 && t < 60 ? 1 : 0); audio.scene('bridge', t > 32 && t < 60 ? 1 : 0); const tail = { x: 0, y: 1.5, z: me.z - 14 - m }; audio.chase(hunt ? tail : null, m);
  if (hunt) ph += dt / (3.5 + 1.7 * k); audio.breath(hunt && m < 40 ? { ...tail, z: me.z - 6 - m * 0.4 } : null, ph % 1); for (const s of [48, 53, 57, 60, 62.5, 64.5, 66]) if (at(s)) audio.play('ice_glass', { x: 1.3, y: 1.7, z: me.z + 0.4 });
  if (at(40)) audio.play('scene.ch4.behind.1'); if (at(56)) audio.play('scene.ch4.empty.2'); if (at(60)) audio.play('scene.ch4.empty.3');
} };
/** Глава 1 ушами игрока, 84 с: вагон идёт, Віра по рации, поезд встаёт, тишина, кто-то идёт снаружи и стучит, шёпот у окна, гудок, поехали. */
plans.first = { sec: 84, step(t, dt, at) {
  const v = t < 24 ? 11 : t < 33 ? Math.max(0, 11 - (t - 24) * 1.35) : t < 72 ? 0 : Math.min(11, (t - 72) * 1.1); audio.scene('inside', 1); audio.scene('ride', v / 14); me.way += v * dt; me.z += v * dt;
  audio.train({ x: 0, y: 1, z: me.z + 22 }, 0, { v, fire: 0.55, throttle: t < 23 || t > 72 ? 0.6 : 0, brake: t > 24 && t < 33 ? 0.7 : 0 });
  if (at(5)) audio.play('scene.ch1.call.1'); if (at(16)) audio.play('scene.ch1.word.1'); for (const s of [12, 12.6, 13.2, 13.8]) if (at(s)) audio.play('step_wood', undefined, 0.7);
  const w = clamp01((t - 41) / 13), g = { x: 2.6 - 1.1 * w, y: 0.3, z: me.z - 9 + 9.3 * w }; for (let i = 0; i < 15; i++) if (at(41 + i * 0.86)) audio.play('step_gravel', g, 0.9); audio.threat(t > 46 && t < 69 ? g : null);
  audio.scene('danger', t > 41 && t < 70 ? Math.min(0.8, (t - 41) / 18) : 0); if (at(55.5) || at(61.5)) audio.play('window_knock', { x: 1.35, y: 1.8, z: me.z + 0.3 }); if (at(58)) audio.play('passenger.1', { x: 1.35, y: 1.7, z: me.z + 0.3 });
  if (at(64)) audio.play('vira.knock.1'); if (at(69.5)) audio.play('whistle', { x: 0, y: 3, z: me.z + 22 });
} };

/** Тишина по просьбе сюжета: паровоз рядом, с 5-й секунды hush, на 9-й одно слово, с 14-й всё возвращается. */
plans.hush = { sec: 20, step(t, _dt, at) { audio.scene('inside', 0); audio.train({ x: 3, y: 1, z: me.z + 4 }, 0, { v: 0, fire: 0.5, throttle: 0, brake: 0 }); audio.scene('hush', t > 5 && t < 14 ? 1 : 0); if (at(9)) audio.play('scene.ch3.controller.2', { x: 1, y: 1.6, z: me.z + 2 }); } };

/** Показ на минуту: вагон на ходу → будка и топка → стоим, шаги → безбілетник → Віра. */
plans.show = { sec: 66, step(t, dt, at) {
  const v = t < 14 ? 9 : t < 24 ? 7 : Math.max(0, 7 - (t - 24) * 1.7), cab = t > 14 && t < 27 ? 1 : 0; audio.scene('inside', t < 14 || t > 45 ? 1 : 0); audio.scene('cab', cab); audio.train({ x: 0, y: 0, z: me.z + (cab ? 1.5 : 13) }, 0, { v, fire: 0.8, throttle: v > 6 ? 0.6 : 0 }); move(dt, v);
  if (at(1)) audio.play('scene.ch1.word.1'); if (at(13.2)) audio.play('door', { x: 0, y: 1.5, z: me.z + 1 }); if (at(17)) audio.play('stoke', { x: 0, y: 1.5, z: me.z + 1 }); if (at(20.5)) audio.play('whistle', { x: 0, y: 3, z: me.z + 1.5 });
  for (let i = 0; i < 9; i++) if (at(31.5 + i * 0.62)) audio.play('step_gravel', undefined, 0.6); for (let i = 0; i < 7; i++) if (at(37.6 + i * 0.66)) audio.play('step_forest', undefined, 0.6); for (let i = 0; i < 4; i++) if (at(43.4 + i * 0.6)) audio.play('step_wood', undefined, 0.6);
  audio.scene('danger', t > 44 && t < 60 ? Math.min(0.75, (t - 44) / 10) : 0); audio.threat(t > 45 && t < 58 ? { x: 1.6, y: 0.4, z: me.z + 0.5 } : null);
  if (at(47)) audio.play('window_knock', { x: 1.3, y: 1.8, z: me.z + 0.6 }); if (at(49.5)) audio.play('passenger.1', { x: 1.3, y: 1.7, z: me.z + 0.6 }); if (at(52)) audio.play('roof_palm', { x: 0.4, y: 3.5, z: me.z }); if (at(52.9)) audio.play('roof_palm', { x: 0, y: 3.5, z: me.z - 1 }); if (at(54)) audio.play('roof_nails', { x: -0.3, y: 3.5, z: me.z - 1.6 });
  if (at(57)) audio.play('vira.knock.1');
} };

/** Шестеро: сначала каждая способность в своих руках, потом у напарника в шести метрах. six-wood — в лесу, six-car — в вагоне на ходу, six-cave — в тоннеле. */
for (const place of ['wood', 'car', 'cave']) plans[`six-${place}`] = { sec: 62, step(t, dt, at) {
  audio.scene('inside', place === 'car' ? 1 : 0); audio.scene('tunnel', place === 'cave' ? 1 : 0); move(dt, place === 'car' ? 9 : 0); const p = { x: 2, y: 1.4, z: me.z + 5.6 };
  for (let w = 1; w <= 6; w++) { if (at(1 + (w - 1) * 5)) audio.ability(w, true); if (at(31 + (w - 1) * 5)) audio.ability(w, false, p); }
} };
/** Пятнадцать связок по шесть секунд: первый нажал, через полсекунды ответил второй, мир откликнулся; у 1 и 6 ещё вторая половина. */
plans.pairs = { sec: 92, step(_t, dt, at) {
  audio.scene('inside', 0); move(dt, 0); const p = { x: 1.6, y: 1.4, z: me.z + 3 }, lure = { x: -5, y: 1.4, z: me.z + 6 }; let n = 0;
  for (let a = 1; a <= 6; a++) for (let b = a + 1; b <= 6; b++) { const s = 1 + n++ * 6; if (at(s)) audio.ability(a, true); if (at(s + 1.2)) { audio.ability(b, false, p); audio.combo(n, { b: p, at: lure }); } if (n === 1 && at(s + 3.2)) audio.burst(lure); if (n === 6 && at(s + 5.2)) audio.echo(lure); }
} };
/** Экран выбора: вагон спит, луч обходит шестерых, занято, взял, поехали. */
plans.choose = { sec: 32, step(t, dt, at) {
  move(dt, 0); if (at(0.5)) audio.choose('open'); for (let w = 1; w <= 6; w++) if (at(3 + (w - 1) * 2.6)) audio.choose('light', w); if (at(19)) audio.choose('light', 3, undefined, true); if (at(20.5)) audio.choose('busy', 3); if (at(22)) audio.choose('take', 6); if (t > 24.5 && at(24.6)) audio.choose('ride');
} };
/** Ночные вещи в вагоне, каждая четыре секунды, в двух метрах, порядок — DUSK. dusk — на стоянке: слышно только их; roll — тот же вагон на ходу и пустой: с чем сравнивать. */
const DUSK = [30, 31, 40, 43, 70, 50, 51, 52, 53, 54, 55, 56, 57, 1, 20, 23, 32, 33, 34, 35, 36, 37, 38, 39, 60, 61, 62, 29, 29, 29, 29];
plans.dusk = { sec: DUSK.length * 4 + 3, step(_t, dt, at) { audio.scene('inside', 1); move(dt, 0); const p = { x: 0.9, y: 1.4, z: me.z + 1.8 }; DUSK.forEach((fx, i) => { if (at(2 + i * 4)) { audio.night(0); audio.night(fx, p, fx === 43 ? 3 : 2); } }); } };
plans.roll = { sec: 40, step(_t, dt) { audio.scene('inside', 1); move(dt, 9); } };
/** Способность и связка поверх Віри: слова должны остаться разборчивыми. */
plans.over = { sec: 22, step(_t, dt, at) { audio.scene('inside', 1); move(dt, 6); const p = { x: 0.6, y: 1.4, z: me.z + 2 }; if (at(1)) { audio.play('scene.ch1.call.1'); audio.play('scene.ch1.call.2'); } if (at(4)) audio.ability(1, true); if (at(6)) { audio.ability(5, false, p); audio.combo(4, { b: p }); } if (at(10)) audio.ability(4, true); if (at(13)) audio.held(5); } };

const p = plans[what]!, c = new OfflineAudioContext(2, Math.ceil(p.sec * R), R), F = 1 / 60;
(globalThis as { karpatyAudioContext?: unknown }).karpatyAudioContext = c; audio.unlock(); await audio.ready(1); if (what === 'ctl' || what === 'hush') { await audio.ready(3); await audio.load(['empty']); } if (what === 'ch4') { await audio.ready(4); await audio.load(['ch2']); }
if (/^(six|pairs|over|choose|dusk)/.test(what)) { audio.hero(1, 2); await audio.load(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'choose']); }
let last = 0; const step = (t: number): void => { const a = last; last = t; p.step(t, F, (s) => s >= a && s < t); audio.listener(0, 2.6, me.z, 0); };
for (let k = 1; k * F < p.sec - 0.01; k++) void c.suspend(k * F).then(() => { step(k * F); void c.resume(); });
const t0 = performance.now(), b = await c.startRendering(), took = performance.now() - t0, d = [b.getChannelData(0), b.getChannelData(1)];
const o = new DataView(new ArrayBuffer(44 + b.length * 4)), s = (i: number, x: string): void => { for (let k = 0; k < x.length; k++) o.setUint8(i + k, x.charCodeAt(k)); };
s(0, 'RIFF'); o.setUint32(4, 36 + b.length * 4, true); s(8, 'WAVEfmt '); o.setUint32(16, 16, true); o.setUint16(20, 1, true); o.setUint16(22, 2, true); o.setUint32(24, R, true); o.setUint32(28, R * 4, true); o.setUint16(32, 4, true); o.setUint16(34, 16, true); s(36, 'data'); o.setUint32(40, b.length * 4, true);
let peak = 0; const sec: number[] = []; for (let i = 0, e = 0; i < b.length; i++) { for (let k = 0; k < 2; k++) { const x = d[k]![i]!; peak = Math.max(peak, Math.abs(x)); e += x * x; o.setInt16(44 + i * 4 + k * 2, Math.max(-1, Math.min(1, x)) * 32767, true); } if (i % R === R - 1) { sec.push(Math.round(10 * Math.log10(e / R / 2 + 1e-12))); e = 0; } }
const st = audio.stats(), sum = { what, sec: p.sec, took: Math.round(took), peak: +peak.toFixed(3), rms: sec, pcm: +st.pcm.toFixed(1), files: st.files };
document.documentElement.dataset.result = JSON.stringify(sum); document.documentElement.dataset.ready = '1'; document.title = 'готово';
if (q.has('save')) { await fetch('/' + what + '.wav', { method: 'POST', body: o.buffer }); await fetch('/' + what + '.json', { method: 'POST', body: JSON.stringify(sum) }); document.title = 'записано'; }
