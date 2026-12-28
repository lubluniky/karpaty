/** Вдвоём у ели: полотно в моих руках не должно ложиться на напарника. Оси камеры: x вправо, y вверх, от глаз — минус z. */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Vector3 } from 'three';
import { Aside, cuts, droop, NEAR, type Part } from './blade.ts';

const v = (x: number, y: number, z: number): Vector3 => ({ x, y, z }) as Vector3, K = Math.tan(25 * Math.PI / 180) / Math.tan(30 * Math.PI / 180);
/** Снято со стенда tools/qa/twosaw.mjs: зубья и направление вдоль пропила; полотно мимо друга; он пилит справа и он же стоит там с топором. */
const T = v(0.2, -0.4, -1.4), ALONG = v(-0.537, 0, -0.843), P = v(0.04, -0.2, -1.4), PAST = v(0.03, 0.19, -0.98), part = (r: number, x: number, y: number, z: number): Part => ({ at: v(x, y, z), r });
const SAWS = [part(0.17, 0.42, 0.06, -0.94), part(0.29, 0.56, -0.24, -0.73), part(0.24, 0.61, -0.54, -0.78)], STANDS = [part(0.17, 0.57, 0.23, -0.65), part(0.29, 0.64, -0.16, -0.59), part(0.24, 0.61, -0.42, -0.74)];
const man = (x: number, far: number): Part[] => [{ at: v(x, 0, -far), r: 0.17 }, { at: v(x + 0.05, -0.3, -far + 0.1), r: 0.29 }, { at: v(x + 0.1, -0.6, -far + 0.1), r: 0.24 }];

const aside = (m: readonly Part[]): boolean => new Aside().update(T, ALONG, m, K, 1 / 60);

test('один у ели — полотно вдоль пропила, как было', () => { assert.ok(!aside([])); });
test('друг справа вплотную: вдоль пропила полотно шло сквозь него, а прямо от себя — мимо', () => { for (const m of [SAWS, STANDS]) { assert.ok(aside(m)); assert.ok(!cuts(P, PAST, m, K)); } });
test('друг через ствол стоит на другом конце пилы: полотно остаётся вдоль пропила, к нему', () => {
  const ACROSS = [part(0.17, 0.19, 0.32, -1.99), part(0.29, 0.06, 0.24, -2.35), part(0.24, 0, -0.02, -2.5)], CORNER = [part(0.17, -0.46, 0.29, -1.91), part(0.29, -0.78, 0.16, -2.09), part(0.24, -0.87, -0.12, -2.19)];
  for (const [name, m] of Object.entries({ ACROSS, CORNER })) assert.ok(!aside(m), name);
});
test('друг по мою сторону, но поодаль справа: полотно всё равно отворачивается', () => { const WIDE = [part(0.17, 0.64, 0.03, -1.07), part(0.29, 0.93, -0.19, -0.95), part(0.24, 1.01, -0.48, -1.02)]; assert.ok(aside(WIDE)); assert.ok(!cuts(P, PAST, WIDE, K)); });
test('друг за спиной или слева в стороне полотну не мешает', () => { for (const [x, far] of [[0.3, -0.8], [-1.6, 0.9]] as const) assert.ok(!aside(man(x, far)), `${x}, ${far}`); });
test('друг качается вместе с пилой у самой границы: полотно отвернулось один раз и не мечется', () => {
  const a = new Aside(); let flips = 0, was = false; for (let i = 0; i < 600; i++) { const now = a.update(T, ALONG, man(1.15 + 0.35 * Math.sin(i / 60 * 6), 0.8), K, 1 / 60); if (now !== was) flips++; was = now; } assert.equal(flips, 1); assert.ok(was);
  let back = 0; while (a.update(T, ALONG, [], K, 1 / 60)) back++; assert.ok(back > 60 && back < 120, `ушёл — вернулось через ${back} кадров`); assert.ok(!a.on);
});
test('полотно мимо друга: куда ни смотри, кисть внизу кадра, и рукав его не закрывает', () => { // высоты пропила со стенда: взгляд от прямого до почти под ноги
  for (let ty = -0.5; ty <= 0.45; ty += 0.05) { const hand = ty + Math.sin(droop(ty)) * NEAR; assert.ok(hand < -0.25, `пропил ${ty.toFixed(2)}, кисть ${hand.toFixed(2)}`); }
});
