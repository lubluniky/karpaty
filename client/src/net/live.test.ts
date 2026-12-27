/** Два настоящих клиента на настоящем хосте: KARPATY=127.0.0.1:7777 node --test client/src/net/live.test.ts (хост: -demo 5 -new). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NetClient } from './client.ts';
import { Anim, Do } from './proto.gen.ts';
import { toLocal, toWorld } from './rail.ts';

const host = process.env.KARPATY;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: string, f: () => boolean, ms = 5000): Promise<void> {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(10)) if (f()) return;
  assert.fail(`не дождались: ${what}`);
}

test('двое едут, ходят, прыгают, теряют связь', { skip: !host }, async () => {
  // Путь и вагоны те же, что у хоста: по чужой кривой прыжок с поезда уводит за десятки метров, и сервер его отвергает.
  const root = new URL('../../../', import.meta.url), world = JSON.parse(readFileSync(new URL('assets/world/ch1.json', root), 'utf8'));
  const at = world.sections.rail, bin = readFileSync(new URL('assets/world/ch1.bin', root));
  const rail = new Float32Array(new Uint8Array(bin.subarray(at.off, at.off + at.len)).buffer);
  const [a, b] = [0, 1].map(() => new NetClient(`ws://${host}/ws`)) as [NetClient, NetClient];
  let frame = 2, x = 0, y = 1, z = 1, yaw = 0, walk = true, worst = 0, worstWorld = 0, lx = NaN, lz = 0, wx = 0, wz = 0, fixes = 0, T = 0, watch = false, seen = 0;
  a.on('place', (...p) => { [frame, x, y, z, yaw] = p; fixes++; T = 0; });
  const cars = JSON.parse(readFileSync(new URL('data/train.json', root), 'utf8')).frames; // вагоны те же, что у сервера
  for (const c of [a, b]) c.setWorld(rail, cars, () => 0);
  a.connect({ name: 'Один', hero: 0 });
  await until('первый вошёл', () => a.state.link === 'open' && a.state.entities.has(a.state.me));
  b.connect({ name: 'Дві', hero: 1, fig: 0 });
  let prev = performance.now();
  const timer = setInterval(() => {
    const now = performance.now(), dt = (now - prev) / 1000;
    prev = now;
    a.update(now); b.update(now);
    if (walk && a.state.link === 'open') { T += dt; x = 0.5 * Math.sin(T); z = 1 + 2 * Math.sin(T * 0.7); yaw = T; }
    a.sendMove(frame, x, y, z, yaw, 0.3 * Math.sin(T), Anim.walk);
    const me = b.state.entities.get(a.state.me);
    if (!me || !watch) { lx = NaN; return; }
    if (!Number.isNaN(lx)) {
      worst = Math.max(worst, Math.hypot(me.x - lx, me.z - lz) / dt);
      const v = b.state.train.v;
      worstWorld = Math.max(worstWorld, Math.abs(Math.hypot(me.wx - wx, me.wz - wz) / dt - v));
      seen++;
    }
    lx = me.x; lz = me.z; wx = me.wx; wz = me.wz;
  }, 8);
  try {
    await until('второй видит первого', () => b.state.entities.has(a.state.me) && b.state.mates.length === 2);
    assert.deepEqual(a.state.mates.map((m) => [m.hero, m.fig]).sort(), [[0, 0], [1, 0]]);
    fixes = 0;
    a.act({ do: Do.throttle });
    await until('поезд разогнался', () => b.state.train.v > 13.5, 40000);
    watch = true;
    await sleep(4000);
    watch = false;
    console.log(`в вагоне на ${b.state.train.v.toFixed(1)} м/с: шаг напарника до ${worst.toFixed(2)} м/с при настоящих 1,5, мир расходится с поездом до ${worstWorld.toFixed(2)} м/с, кадров ${seen}, поправок ${fixes}, ping ${a.state.ping} мс`);
    assert.ok(seen > 200 && worst < 3, `рывок ${worst} м/с`);
    assert.equal(fixes, 0, 'сервер возвращал на место');

    // На подножку и вниз.
    walk = false;
    for (; z < 4.6; z += 0.05) { x = 1; await sleep(16); }
    const o = { x: 0, y: 0, z: 0 };
    toWorld(a.state.frames[2]!, 1.9, 0.5, 4.7, o);
    frame = 0; x = o.x; y = 0; z = o.z;
    await until('напарник спрыгнул', () => b.state.entities.get(a.state.me)?.frame === 0);
    const me = b.state.entities.get(a.state.me)!;
    await sleep(300);
    const off = Math.hypot(me.wx - o.x, me.wz - o.z);
    console.log(`спрыгнул: у второго он в ${off.toFixed(2)} м от правды, поправок ${fixes}`);
    assert.ok(off < 0.1 && fixes === 0);
    await sleep(700);
    toLocal(b.state.frames[2]!, me.wx, me.wy, me.wz, o);
    assert.ok(o.z < -3, 'поезд ушёл вперёд без него');

    // Safari свернули: связь умерла молча.
    const socket = (a as unknown as { ws: WebSocket }).ws, was = a.state.entities.size;
    socket.close();
    await until('обрыв замечен', () => a.state.link !== 'open');
    const from = performance.now();
    await until('вернулся', () => a.state.link === 'open' && a.state.entities.size === was);
    console.log(`вернулся через ${Math.round(performance.now() - from)} мс, frame ${frame}, существ ${a.state.entities.size}`);
    assert.equal(frame, 0);
    assert.ok(Math.hypot(x - me.wx, z - me.wz) < 0.2);
  } finally { clearInterval(timer); a.close(); b.close(); }
  setTimeout(() => process.exit(process.exitCode ?? 0), 200).unref();
});
