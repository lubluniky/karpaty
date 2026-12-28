import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { hintAfter } from './hurry.ts';

test('подсказка под целью: сразу у четырёх шагов, у всех остальных через 14 с', () => {
  const dir = new URL('../../../data/chapters/', import.meta.url), soon: string[] = []; let all = 0;
  for (const f of readdirSync(dir).filter((n) => /^ch\d+\.json$/.test(n)).sort()) for (const q of (JSON.parse(readFileSync(new URL(f, dir), 'utf8')) as { quests: { id: string; steps?: unknown[] }[] }).quests) for (let i = 0; i < Math.max(1, q.steps?.length ?? 1); i++) {
    const step = `${f.slice(0, -5)}.${q.id}.${i}`, s = hintAfter(`${step}.0`); all++; if (s === 0.5) soon.push(step); else assert.equal(s, 14, step);
    assert.equal(hintAfter(`${step}.1.out+ch1.windows.0`), s, `${step}: счёт и второе дело ничего не меняют`);
  }
  assert.ok(all > 30, `шагов ${all}`); assert.deepEqual(soon, ['ch1.axe.0', 'ch1.ride.1', 'ch4.brake.0', 'ch5.light.1']); assert.equal(hintAfter('ch1.axe.01.0'), 14);
});
