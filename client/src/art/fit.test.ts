/** Клипы у шестерых общие: ход таза свой у каждого, и чужой от этого не портится. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { AnimationClip, QuaternionKeyframeTrack, VectorKeyframeTrack } from 'three';
import { fit, PERSON } from './fit.ts';

test('таз по росту, остальное то же самое', () => {
  const hips = new VectorKeyframeTrack('hips.position', [0, 1], [0, 1, 0, 0.5, 0.5, 0]), arm = new QuaternionKeyframeTrack('hand_r.quaternion', [0], [0, 0, 0, 1]), src = new AnimationClip('walk', 1, [hips, arm]);
  const [a] = fit([src], 1.5), [b] = fit([src], 0.5); assert.deepEqual([...a!.tracks[0]!.values], [0, 1.5, 0, 0.75, 0.75, 0]); assert.deepEqual([...b!.tracks[0]!.values], [0, 0.5, 0, 0.25, 0.25, 0]);
  assert.deepEqual([...hips.values], [0, 1, 0, 0.5, 0.5, 0]); assert.equal(a!.tracks[1], arm); assert.equal(a!.name, 'walk'); assert.equal(a!.duration, 1);
});
test('кого снимаем с видеокарты', () => {
  for (const k of ['who-stoker', 'partner-m', 'mavka-f', 'mavka-ranger']) assert.ok(PERSON.test(k), k); for (const k of ['partner-sit', 'people-m', 'hands', 'faceless-1']) assert.ok(!PERSON.test(k), k);
});
