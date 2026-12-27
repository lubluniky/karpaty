import { test } from 'node:test'; import assert from 'node:assert/strict';
import { flash } from './glint.ts';
test('отблеск редкий: из трёх секунд горит меньше одной, без скачка в начале и в конце', () => {
  let on = 0, was = flash(0); assert.ok(was < 0.01);
  for (let i = 1; i <= 360; i++) { const k = flash(i / 60); assert.ok(k >= 0 && k <= 1 && Math.abs(k - was) < 0.12, `${i}: ${was} → ${k}`); if (k > 0.05) on++; was = k; }
  assert.ok(on > 40 && on < 110, `${on} кадров из 360`);
});
