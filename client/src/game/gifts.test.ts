import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';

const data = new URL('../../../data/', import.meta.url).href;
registerHooks({
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : next(u, c),
});
const { dynamo, ember } = await import('./gifts.ts');

test('грелка: темно, пока крышка закрыта, ярко, пока открыта, и тлеет до конца действия', () => {
  assert.equal(ember(0.1, true), 0); assert.ok(ember(0.6, true) > 0.95); assert.ok(ember(0.6, false) > 0.95, 'письмо с Fx ещё в пути'); const late = ember(1.8, true); assert.ok(late > 0.2 && late < 0.4); assert.equal(ember(3, false), 0);
});
test('грелка после обрыва: тлеет без вспышки, а снятый Fx гасит', () => { assert.ok(ember(Infinity, true) > 0.2 && ember(Infinity, true) < 0.4); assert.equal(ember(Infinity, false), 0); });
test('грелка гаснет без скачков', () => { let was = ember(0, true); for (let t = 0; t < 4; t += 1 / 60) { const k = ember(t, t < 2.5); assert.ok(Math.abs(k - was) < 0.32, `скачок на ${t.toFixed(2)}: ${was} → ${k}`); was = k; } });
test('динамо: луч расходится за секунду, держится и сужается мягко', () => {
  assert.equal(dynamo(0, 7), 0); assert.ok(dynamo(1.2, 5.8) > 0.99); assert.ok(dynamo(6.8, 0.2) < 0.7); assert.equal(dynamo(7, 0), 0); assert.equal(dynamo(Infinity, 3), 1, 'вошёл посреди: сразу широкий');
  let was = 0; for (let t = 0; t < 7.2; t += 1 / 60) { const k = dynamo(t, Math.max(0, 7 - t)); assert.ok(k >= 0 && k <= 1 && Math.abs(k - was) < 0.12, `скачок на ${t.toFixed(2)}`); was = k; }
});
