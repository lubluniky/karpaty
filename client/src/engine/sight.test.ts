import test from 'node:test';
import assert from 'node:assert/strict';
import { Sight } from './sight.ts';

/** Карта на словах: fill — что лежит на холсте, ready — готова ли метка. */
const rig = () => {
  const c = { alpha: 255, ready: true, reads: 0, made: 0, data: new Uint8Array(64) };
  const gl = { drawingBufferWidth: 100, drawingBufferHeight: 50, PIXEL_PACK_BUFFER: 1, STREAM_READ: 2, RGBA: 3, UNSIGNED_BYTE: 4, SYNC_GPU_COMMANDS_COMPLETE: 5, SYNC_STATUS: 6, SIGNALED: 7, createBuffer: () => { c.made++; return {}; }, bindBuffer() {}, bufferData() {}, flush() {}, deleteSync() {}, fenceSync: () => ({}),
    readPixels: (x: number, y: number, _w: number, _h: number, _f: number, _t: number, at: number) => { assert.ok(x < 100 && y < 50); c.reads++; c.data.set([0, 0, 0, c.alpha], at); }, getSyncParameter: () => (c.ready ? 7 : 0), getBufferSubData: (_: number, __: number, to: Uint8Array) => { to.set(c.data); } };
  const s = new Sight(gl as unknown as WebGL2RenderingContext); let t = 5000;
  return { c, s, run: (sec: number, step = 16) => { let hit = 0; for (const end = t + sec * 1000; t < end; t += step) if (s.look(t)) hit++; return hit; } };
};
test('чёрный, но нарисованный кадр — не поломка, и читаем не чаще раза в секунду', () => { const r = rig(); assert.equal(r.run(10), 0); assert.ok(r.c.reads <= 16 * 10, String(r.c.reads)); });
test('прозрачный холст замечен за три секунды', () => { const r = rig(); r.run(4); r.c.alpha = 0; assert.ok(r.run(3) > 0); });
test('одна пустая проверка не считается', () => { const r = rig(); r.run(4); r.c.alpha = 0; let hit = r.run(1); r.c.alpha = 255; hit += r.run(5); assert.equal(hit, 0); });
test('карта молчит: не ждём вечно и не путаем с пустотой', () => { const r = rig(); r.c.ready = false; r.c.alpha = 0; assert.equal(r.run(20), 0); r.c.ready = true; assert.ok(r.run(4) > 0); });
test('идёт сборка, кадры рвутся — молчим; пошли ровно — видим пустоту', () => { const r = rig(); r.c.alpha = 0; assert.equal(r.run(9, 700), 0); assert.equal(r.c.reads, 0); assert.ok(r.run(6) > 0); });
test('после потери карты буфер новый, счёт с нуля', () => { const r = rig(); r.c.alpha = 0; r.run(3.5); assert.equal(r.s.empty, 1); r.s.drop(); assert.equal(r.s.empty, 0); r.c.alpha = 255; assert.equal(r.run(5), 0); assert.equal(r.c.made, 2); });
