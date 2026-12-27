// Звук после звонка, сворачивания и немого 'running'. Состояния подделаны: настоящий звонок есть только на живом устройстве.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { keepAudio } from './audio.ts';

function stand(state = 'running') {
  const page = Object.assign(new EventTarget(), { hidden: false }), win = new EventTarget(), g = globalThis as Record<string, unknown>;
  g.document = page; g.window = globalThis; g.addEventListener = win.addEventListener.bind(win); g.removeEventListener = win.removeEventListener.bind(win);
  const c = Object.assign(new EventTarget(), {
    state, stuck: false, base: 0, from: performance.now(), log: [] as string[],
    currentTime: 0,
    go(s: string) { if (s === this.state) return; const t = this.currentTime; this.state = s; this.base = t; this.from = performance.now(); this.dispatchEvent(new Event('statechange')); },
    async resume() { this.log.push('resume'); await null; this.go('running'); },
    async suspend() { this.log.push('suspend'); await null; this.stuck = false; this.go('suspended'); },
  });
  Object.defineProperty(c, 'currentTime', { get: () => (c.stuck || c.state !== 'running' ? c.base : c.base + performance.now() - c.from) }); // Object.assign превратил бы его в число
  const off = keepAudio(c as unknown as AudioContext); return { c, page, win, off, hide(v: boolean) { page.hidden = v; page.dispatchEvent(new Event('visibilitychange')); } };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('прерывание кончилось: звук идёт без касания', async () => { const s = stand(); s.c.go('interrupted'); await wait(5); assert.equal(s.c.state, 'running'); assert.deepEqual(s.c.log, ['resume']); s.off(); });
test('running, а время стоит: один перезапуск, и только один', async () => {
  const s = stand(); s.c.go('interrupted'); s.c.stuck = true; await wait(1400); assert.equal(s.c.state, 'running'); assert.equal(s.c.log.filter((x) => x === 'suspend').length, 1); assert.ok(s.c.currentTime > 0); s.off();
});
test('частые касания проверку не откладывают', async () => {
  const s = stand(); await wait(650); s.c.log.length = 0; s.c.base = 5; s.c.stuck = true; for (let i = 0; i < 8; i++) { s.win.dispatchEvent(new Event('touchend')); await wait(100); } assert.equal(s.c.log[0], 'suspend'); s.off();
});
test('время не пошло вовсе: пять попыток и тишина до касания', async () => {
  const s = stand(); s.c.suspend = async function () { this.log.push('suspend'); await null; this.go('suspended'); }; await wait(650); s.c.base = 5; s.c.stuck = true; s.win.dispatchEvent(new Event('touchend')); await wait(4600); assert.equal(s.c.log.filter((x) => x === 'suspend').length, 5); s.off();
});
test('свернули и сразу вернули: остановка пришла поздно, звук всё равно идёт', async () => { const s = stand(); s.hide(true); s.hide(false); await wait(5); assert.equal(s.c.state, 'running'); s.off(); });
test('звонок кончился, пока страница свёрнута: молчим до возврата', async () => {
  const s = stand(); s.c.go('interrupted'); await null; s.hide(true); s.c.go('running'); await wait(5); assert.equal(s.c.state, 'suspended'); s.hide(false); await wait(5); assert.equal(s.c.state, 'running'); s.off();
});
