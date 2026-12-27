import test from 'node:test';
import assert from 'node:assert/strict';
import { DAMP, uRainWet, wetness } from './knob.ts';

const run = (sec: number, rain: number) => { for (let i = 0; i < sec * 60; i++) wetness.follow(1 / 60, rain); };
/** Погода меняется плавно, как в игре: 20 секунд. */
const turn = (a: number, b: number) => { for (let i = 0; i <= 1200; i++) wetness.follow(1 / 60, a + (b - a) * i / 1200); };

test('без дождя и в тумане ниже «сыро» не падает и не прибавляет', () => { run(1, 0); run(400, 0.03); assert.equal(uRainWet.value, 0); assert.equal(wetness.level, DAMP); });
test('мокнет за минуту, сохнет за три', () => {
  turn(0, 0.8); run(25, 0.8); assert.ok(uRainWet.value < 0.9, `рано: ${uRainWet.value}`); run(25, 0.8); assert.equal(uRainWet.value, 1); assert.equal(wetness.level, 1);
  turn(0.8, 0); run(100, 0); assert.ok(uRainWet.value > 0.2 && uRainWet.value < 0.5, `через две минуты ${uRainWet.value}`); run(80, 0); assert.equal(uRainWet.value, 0);
});
test('вошли в дождь: мокро сразу, из дождя в ясно — сразу сыро', () => { wetness.follow(1 / 60, 0.8); assert.equal(uRainWet.value, 1); wetness.follow(1 / 60, 0); assert.equal(uRainWet.value, 0); });
