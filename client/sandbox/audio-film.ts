/** Прогон звука без ушей: сценарий поездки в OfflineAudioContext, итог WAV и числа. ?t=ride|out|fear|foley|voice. */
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
const names = Object.keys(NAMES);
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

/** Показ на минуту: вагон на ходу → будка и топка → стоим, шаги → безбілетник → Віра. */
plans.show = { sec: 66, step(t, dt, at) {
  const v = t < 14 ? 9 : t < 24 ? 7 : Math.max(0, 7 - (t - 24) * 1.7), cab = t > 14 && t < 27 ? 1 : 0; audio.scene('inside', t < 14 || t > 45 ? 1 : 0); audio.scene('cab', cab); audio.train({ x: 0, y: 0, z: me.z + (cab ? 1.5 : 13) }, 0, { v, fire: 0.8, throttle: v > 6 ? 0.6 : 0 }); move(dt, v);
  if (at(1)) audio.play('scene.ch1.word.1'); if (at(13.2)) audio.play('door', { x: 0, y: 1.5, z: me.z + 1 }); if (at(17)) audio.play('stoke', { x: 0, y: 1.5, z: me.z + 1 }); if (at(20.5)) audio.play('whistle', { x: 0, y: 3, z: me.z + 1.5 });
  for (let i = 0; i < 9; i++) if (at(31.5 + i * 0.62)) audio.play('step_gravel', undefined, 0.6); for (let i = 0; i < 7; i++) if (at(37.6 + i * 0.66)) audio.play('step_forest', undefined, 0.6); for (let i = 0; i < 4; i++) if (at(43.4 + i * 0.6)) audio.play('step_wood', undefined, 0.6);
  audio.scene('danger', t > 44 && t < 60 ? Math.min(0.75, (t - 44) / 10) : 0); audio.threat(t > 45 && t < 58 ? { x: 1.6, y: 0.4, z: me.z + 0.5 } : null);
  if (at(47)) audio.play('window_knock', { x: 1.3, y: 1.8, z: me.z + 0.6 }); if (at(49.5)) audio.play('passenger.1', { x: 1.3, y: 1.7, z: me.z + 0.6 }); if (at(52)) audio.play('roof_palm', { x: 0.4, y: 3.5, z: me.z }); if (at(52.9)) audio.play('roof_palm', { x: 0, y: 3.5, z: me.z - 1 }); if (at(54)) audio.play('roof_nails', { x: -0.3, y: 3.5, z: me.z - 1.6 });
  if (at(57)) audio.play('vira.knock.1');
} };

const p = plans[what]!, c = new OfflineAudioContext(2, Math.ceil(p.sec * R), R), F = 1 / 60;
(globalThis as { karpatyAudioContext?: unknown }).karpatyAudioContext = c; audio.unlock(); await audio.ready(1); if (what === 'ctl') { await audio.ready(3); await audio.load(['empty']); }
let last = 0; const step = (t: number): void => { const a = last; last = t; p.step(t, F, (s) => s >= a && s < t); audio.listener(0, 2.6, me.z, 0); };
for (let k = 1; k * F < p.sec - 0.01; k++) void c.suspend(k * F).then(() => { step(k * F); void c.resume(); });
const t0 = performance.now(), b = await c.startRendering(), took = performance.now() - t0, d = [b.getChannelData(0), b.getChannelData(1)];
const o = new DataView(new ArrayBuffer(44 + b.length * 4)), s = (i: number, x: string): void => { for (let k = 0; k < x.length; k++) o.setUint8(i + k, x.charCodeAt(k)); };
s(0, 'RIFF'); o.setUint32(4, 36 + b.length * 4, true); s(8, 'WAVEfmt '); o.setUint32(16, 16, true); o.setUint16(20, 1, true); o.setUint16(22, 2, true); o.setUint32(24, R, true); o.setUint32(28, R * 4, true); o.setUint16(32, 4, true); o.setUint16(34, 16, true); s(36, 'data'); o.setUint32(40, b.length * 4, true);
let peak = 0; const sec: number[] = []; for (let i = 0, e = 0; i < b.length; i++) { for (let k = 0; k < 2; k++) { const x = d[k]![i]!; peak = Math.max(peak, Math.abs(x)); e += x * x; o.setInt16(44 + i * 4 + k * 2, Math.max(-1, Math.min(1, x)) * 32767, true); } if (i % R === R - 1) { sec.push(Math.round(10 * Math.log10(e / R / 2 + 1e-12))); e = 0; } }
const st = audio.stats(), sum = { what, sec: p.sec, took: Math.round(took), peak: +peak.toFixed(3), rms: sec, pcm: +st.pcm.toFixed(1), files: st.files };
document.documentElement.dataset.result = JSON.stringify(sum); document.documentElement.dataset.ready = '1'; document.title = 'готово';
if (q.has('save')) { await fetch('/' + what + '.wav', { method: 'POST', body: o.buffer }); await fetch('/' + what + '.json', { method: 'POST', body: JSON.stringify(sum) }); }
