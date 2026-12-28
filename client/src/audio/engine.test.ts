/** Движок на поддельном AudioContext: время двигаем сами, звука нет, видно только, что, когда и откуда зазвучало. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../../', import.meta.url), log: { id: string; t: number; far: number }[] = [];
class Param { value = 0; setTargetAtTime(v: number): this { this.value = v; return this; } cancelScheduledValues(): this { return this; } }
let cut = 0, live = 0;
class Node0 { gain = new Param(); frequency = new Param(); Q = new Param(); positionX = new Param(); positionY = new Param(); positionZ = new Param(); threshold = new Param(); knee = new Param(); ratio = new Param(); attack = new Param(); release = new Param(); playbackRate = new Param(); from = 0; till = 0; loop = false; onended: (() => void) | null = null;
  connect(n: unknown): unknown { return n; } disconnect(): void { /* пусто */ }
  start(t = 0, _o = 0, d = 1e9): void { this.from = Math.max(t, ctx.currentTime); this.till = this.from + d / (this.playbackRate.value || 1); /* быстрее лента — раньше конец */ if (d < 1e9) live++; }
  /** Остановили посреди звука — обрыв. */ stop(): void { if (this.till < 1e8 && this.from <= ctx.currentTime && this.till > ctx.currentTime + 0.01) cut++; } }
const buffer = (n: number, r: number): unknown => { const d = new Float32Array(n); const k = Math.round(0.1 * r); if (k < n) d[k] = 0.7; return { length: n, sampleRate: r, duration: n / r, getChannelData: () => d }; };
const make = (): Node0 => new Node0();
const ctx = { currentTime: 0, sampleRate: 48000, state: 'running', destination: {}, createBuffer: (_c: number, n: number, r: number) => buffer(n, r), createGain: make, createBiquadFilter: make, createConvolver: make, createDynamicsCompressor: make, createPanner: make, createBufferSource: make };
const g = globalThis as Record<string, unknown>;
g.karpatyAudioContext = ctx; g.karpatySpy = (id: string, t: number, _l: number, far: number) => { log.push({ id, t, far }); };
g.OfflineAudioContext = class { rate: number; constructor(_c: number, _n: number, r: number) { this.rate = r; } decodeAudioData(): unknown { return Promise.resolve(buffer(this.rate, this.rate)); } };
g.fetch = (u: string) => Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(readFileSync(new URL(u, root), 'utf8'))), arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) });
const { audio } = await import('./index.ts');
audio.unlock(); audio.hero(1, 2); await audio.ready(1); await audio.load(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'choose']);
/** Прожить sec секунд по кадрам. */
function live_(sec: number): void { const end = ctx.currentTime + sec; while (ctx.currentTime < end) { ctx.currentTime += 1 / 60; audio.listener(0, 1.6, 0, 0); } }
const since = (t: number, id: RegExp): { id: string; t: number; far: number }[] => log.filter((q) => q.t >= t - 0.001 && id.test(q.id)), mate = { x: 3, y: 1.4, z: 4 };
live_(1);

test('своя вещь звучит в ушах, чужая — со своего места', () => {
  let t = ctx.currentTime; audio.ability(1, true); live_(0.3); assert.equal(since(t, /^warmer$/)[0]?.far, 0); t = ctx.currentTime; audio.ability(1, false, mate); live_(0.3); assert.ok(since(t, /^warmer$/)[0]!.far > 4);
});
test('манку на земле отвечает лес, в вагоне отвечать некому; засовы только в вагоне, кольцо только на земле', () => {
  let t = ctx.currentTime; audio.ability(2, true, null, false); live_(2.5); const far = since(t, /^call\.far$/); assert.equal(far.length, 2); assert.ok(far.every((q) => q.far > 20 && q.t > t + 0.6));
  t = ctx.currentTime; audio.ability(2, true, null, true); live_(2.5); assert.equal(since(t, /^call\.far$/).length, 0);
  t = ctx.currentTime; audio.ability(5, true, null, true); live_(2); const b = since(t, /^key\.bolt$/); assert.equal(b.length, 4); assert.ok(b.every((q, i) => !i || q.t > b[i - 1]!.t)); assert.equal(since(t, /^key\.ring$/).length, 0);
  t = ctx.currentTime; audio.ability(5, true, null, false); live_(2); assert.equal(since(t, /^key\.bolt$/).length, 0); assert.equal(since(t, /^key\.ring$/).length, 1);
});
test('связка: мир отвечает, вторую половину играет только burst и echo', () => {
  const t = ctx.currentTime, lure = { x: -6, y: 1, z: 5 }; audio.combo(1, { b: mate, at: lure }); live_(4); assert.equal(since(t, /^pair\.trail$/).length, 1); assert.equal(since(t, /^warmer$/).length, 0); audio.burst(lure); live_(0.5); assert.equal(since(t, /^warmer$/).length, 1);
  for (let k = 1; k <= 15; k++) { const s = ctx.currentTime; audio.combo(k, { a: null, b: mate, at: lure }); live_(4.5); assert.ok(since(s, /^pair\./).length, `связка ${k} молчит`); }
});
test('отложенный звук не обрывает тот, что ещё слышен', () => { live_(3); cut = 0; for (let i = 0; i < 3; i++) { audio.ability(5, true, null, true); audio.combo(13, { b: mate }); audio.play('trunk', mate); live_(1.3); } live_(2); assert.equal(cut, 0); assert.ok(live > 0); });
test('окно ответа закрывается само, пряжка звенит один раз, ночная вещь молчит после снятия', () => {
  live_(3); const on = (): number => audio.stats().calls; audio.answer(3); live_(0.5); assert.equal(on(), 1); live_(5.2); assert.equal(on(), 0); audio.answer(2, mate); live_(0.5); audio.answer(0); live_(0.1); assert.equal(on(), 0);
  let t = ctx.currentTime; audio.cool(); live_(2); assert.equal(since(t, /^buckle$/).length, 1);
  t = ctx.currentTime; audio.night(20, mate); live_(9); assert.ok(since(t, /^night\.rattle$/).length >= 2); audio.night(0, mate); t = ctx.currentTime + 0.1; live_(6); assert.equal(since(t, /^night\./).length, 0); audio.night(25, mate); live_(6); assert.equal(since(t, /^night\.chest$/).length, 1);
});
test('две лампы отвечают друг другу ровно через половину периода', () => {
  const p2 = { x: -4, y: 2, z: 9 }; let t = ctx.currentTime; audio.night(30, mate, 1); live_(1.2); audio.night(30, p2, 3); live_(24); const b = since(t, /^night\.lamp$/).map((q) => q.t); assert.ok(b.length >= 20, `${b.length}`);
  for (let i = 1; i < b.length; i++) assert.ok(Math.abs(b[i]! - b[i - 1]! - 1.2) < 0.06, `${i}: ${(b[i]! - b[i - 1]!).toFixed(3)}`); audio.night(0); t = ctx.currentTime + 0.1; live_(5); assert.equal(since(t, /^night\./).length, 0);
});
test('сундук: дерево в салоне, железо в мастерской; под светом щелчок и тон, пока держат', () => {
  const hold = (): boolean => audio.stats().loops.some((q) => q.startsWith('night.hold')); let t = ctx.currentTime; audio.night(41, mate, 2); live_(1); assert.equal(since(t, /^night\.lid$/).length, 1); t = ctx.currentTime; audio.night(71, mate, 2); live_(6);
  assert.equal(since(t, /^night\.catch$/).length, 1); assert.equal(since(t, /^night\.lid$/).length, 0); assert.ok(hold()); audio.night(1, mate, 2); live_(4); assert.ok(!hold()); assert.equal(since(t, /^night\.good$/).length, 1); live_(4); assert.equal(since(t, /^night\.good$/).length, 1);
  t = ctx.currentTime; audio.night(41, mate, 3); live_(1); assert.equal(since(t, /^night\.iron$/).length, 1); audio.night(41, mate, 2); live_(0.2); audio.night(0, mate, 3); t = ctx.currentTime + 0.1; live_(6); assert.equal(since(t, /^night\.iron$/).length, 0); assert.ok(since(t, /^night\.lid$/).length, 'сняли чужой сундук'); audio.night(0);
});
test('сундук и скамья в метре друг от друга — две вещи; с номером вещь узнаём и там, куда её увела кривая', () => {
  const chest = { x: 0.7, y: 1.35, z: -3.8 }, bench = { x: 0.72, y: 1.5, z: -2.8 }; let t = ctx.currentTime; audio.night(41, chest, 2); audio.night(38, bench, 2); live_(6); assert.ok(since(t, /^night\.lid$/).length && since(t, /^night\.bench$/).length);
  audio.night(0, bench, 2); t = ctx.currentTime + 0.1; live_(6); assert.equal(since(t, /^night\.bench$/).length, 0); assert.ok(since(t, /^night\.lid$/).length); audio.night(0);
  audio.night(42, chest, 3, 7); audio.night(30, bench, 3, 8); live_(3); audio.night(0, { x: 3, y: 1.35, z: -3.8 }, 3, 7); t = ctx.currentTime + 0.1; live_(6); assert.equal(since(t, /^night\.iron$/).length, 0); assert.ok(since(t, /^night\.lamp$/).length); audio.night(0);
});
test('экран выбора: вещь под лучом зовёт, шестеро дышат, отъезд закрывает экран сам', async () => {
  audio.choose('open'); await audio.load(['choose']); live_(5); const t = ctx.currentTime; assert.ok(since(t - 5, /^sleep$/).length >= 4); audio.choose('light', 4); audio.choose('light', 4); live_(0.5); assert.equal(audio.stats().calls, 1); audio.choose('light', 0); live_(0.2); assert.equal(audio.stats().calls, 0);
  audio.choose('take', 4); live_(1); assert.equal(since(t, /^buckle$/).length, 1); audio.choose('ride'); const r = ctx.currentTime; live_(6.5); assert.ok(since(r, /^choose\.dark$/).length && since(r, /^train\.joint\.in$/).length >= 6); const z = ctx.currentTime; live_(6); assert.equal(since(z, /^sleep$/).length, 0);
});
test('Остап выдыхается быстрее, чем Левко', () => {
  const run = (who: number): number => { audio.hero(who, 3); live_(9); const t = ctx.currentTime; for (let i = 0; i < 14; i++) { audio.play('step_forest'); live_(0.33); } return since(t, /^breath\.(run|heavy)$/).length; };
  const a = run(4), b = run(1); assert.ok(b > a, `Остап ${b}, Левко ${a}`); assert.ok(b < 7, 'дышит чаще, чем уместно');
});
