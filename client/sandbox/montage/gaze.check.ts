/** Взгляд Контролера на настоящем Actor, без браузера: node --experimental-transform-types --test client/sandbox/montage/gaze.check.ts */
import test from 'node:test';
import assert from 'node:assert/strict';
import { AnimationClip, Bone, Euler, Group, Quaternion, QuaternionKeyframeTrack, Vector3 } from 'three';
import { Actor, type Pose } from '../../src/art/actor.ts';
import type { Model } from '../../src/art/assets.ts';

/** Скелет Контролера в росте: корпус наклонён, шея и голова завалены на плечо, как в half. */
const man = (): Model => {
  const root = new Group(); let up: Group | Bone = root; const D = Math.PI / 180, at = { chest: 1.45, neck: 0.62, head: 0.12 }, tilt = { chest: [11, 0, 0], neck: [18, -4, 24], head: [10, -8, 28] } as const;
  for (const n of ['chest', 'neck', 'head'] as const) { const b = new Bone(); b.name = n; b.position.y = at[n]; up.add(b); up = b; }
  const clip = (name: string, k: number): AnimationClip => new AnimationClip(name, 1, (['chest', 'neck', 'head'] as const).map((n) => { const q = new Quaternion().setFromEuler(new Euler(...tilt[n].map((a) => a * D * k) as [number, number, number])).toArray(); return new QuaternionKeyframeTrack(`${n}.quaternion`, [0, 1], [...q, ...q]); }));
  return { root, clips: [clip('idle', 0.3), clip('half', 1), clip('attack', 1.2)], info: { id: 'man', height: 2.5 }, batch: null };
};
const stand = async (sure: boolean) => {
  const stare: Pose = { clip: 'half', gaze: true, ...(sure ? { sure: true as const } : {}) }, strike: Pose = { clip: 'attack', gaze: true, ...(sure ? { sure: true as const } : {}) }, leave: Pose = { clip: 'idle', gaze: false };
  const a = new Actor(Promise.resolve(man()), undefined, undefined, (s) => (s & 8 ? strike : s & 4 ? stare : leave)); await new Promise((r) => setTimeout(r, 5));
  const head = a.root.getObjectByName('head')!, chest = a.root.getObjectByName('chest')!, face = new Quaternion();
  return { a, head, chest, run: (state: number, at: Vector3 | null, sec: number) => { let jump = 0; const was = new Quaternion(); head.getWorldQuaternion(was); for (let t = 0; t < sec; t += 1 / 60) { a.mark!(state, 0); a.look(at); a.update(1 / 60, 0); head.getWorldQuaternion(face); jump = Math.max(jump, was.angleTo(face)); was.copy(face); } return jump; },
    miss: (at: Vector3) => { const o = head.getWorldPosition(new Vector3()), f = new Vector3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(face)); return f.angleTo(at.clone().sub(o)) * 180 / Math.PI; } };
};
const SEATS: Record<string, Vector3> = { 'слева у прохода': new Vector3(0.72, 1.2, -0.25), 'слева впереди': new Vector3(0.72, 1.2, 0.5), 'справа у прохода': new Vector3(-0.72, 1.2, 0.35), 'стоит в проходе': new Vector3(0.1, 1.62, 0.9) };

test('предупреждение: лицо смотрит на виноватого, а не мимо', async (t) => {
  for (const [name, at] of Object.entries(SEATS)) {
    const old = await stand(false), now = await stand(true); old.run(4, at, 1.2); now.run(4, at, 1.2);
    t.diagnostic(`${name}: было ${old.miss(at).toFixed(1)}°, стало ${now.miss(at).toFixed(1)}°`); assert.ok(now.miss(at) < 3, `${name}: мимо на ${now.miss(at).toFixed(1)}°`);
    assert.ok(old.chest.quaternion.toArray().every((c, i) => Math.abs(c - now.chest.quaternion.toArray()[i]!) < 1e-9), 'корпус, а с ним и кисти, стоят как раньше');
  }
});
test('в удар и в уход голова идёт без рывка', async (t) => {
  const at = SEATS['слева у прохода']!, old = await stand(false), now = await stand(true); old.run(4, at, 1.2); now.run(4, at, 1.2);
  const a = [old.run(12, at, 0.5), now.run(12, at, 0.5)], b = [old.run(0, null, 1.5), now.run(0, null, 1.5)]; t.diagnostic(`за кадр, градусов: удар было ${(a[0]! * 57.3).toFixed(2)}, стало ${(a[1]! * 57.3).toFixed(2)}; уход было ${(b[0]! * 57.3).toFixed(2)}, стало ${(b[1]! * 57.3).toFixed(2)}`);
  assert.ok(now.miss(at) > 0); assert.ok(a[1]! < 0.12 && b[1]! < 0.2);
  old.run(0, null, 4); now.run(0, null, 4); assert.ok(old.head.quaternion.angleTo(now.head.quaternion) < 0.01, 'после ухода доворота не остаётся');
});
