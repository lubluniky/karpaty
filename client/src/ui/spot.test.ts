import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coneAt } from './spot.ts';

test('свет в воздухе: заметен у фонаря, у лица почти пропал, за край не выходит', () => {
  assert.ok(coneAt(0.2, 0) > 0.1 && coneAt(0.2, 0) <= 0.15); for (const v of [0, 0.3, -0.6]) assert.ok(coneAt(0.85, v) < 0.03, `у человека, ${v}`);
  for (let u = 0; u <= 1; u += 0.05) { assert.equal(coneAt(u, 1), 0); assert.equal(coneAt(u, 0.4), coneAt(u, -0.4)); assert.ok(u === 0 || coneAt(u, 0) <= coneAt(u - 0.05, 0), `слабеет к человеку, ${u}`); }
});
