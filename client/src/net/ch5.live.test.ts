/**
 * Обрыв связи в главе 5: два настоящих клиента, настоящий хост. Сам поднимает хост на каждый случай.
 *   mkdir -p /tmp/ch5 && cd server && CH5_SAVES=/tmp/ch5 go test ./internal/rules -run Ch5ForTwo && go build -o /tmp/ch5/karpaty ./cmd/karpaty
 *   CH5=/tmp/ch5 node --test client/src/net/ch5.live.test.ts
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NetClient } from './client.ts';
import { Anim, Do } from './proto.gen.ts';

const dir = process.env.CH5, root = new URL('../../../', import.meta.url).pathname;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function until(what: string, f: () => boolean, ms = 8000): Promise<void> {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(10)) if (f()) return;
  assert.fail(`не дождались: ${what}`);
}

/** Игрок со страницей: помнит, что слышал, стоит, где его поставили, и смотрит на друга. */
class Page {
  net: NetClient;
  keys: string[] = [];
  asleep = false;
  at = { frame: 2, x: 0, y: 1, z: 0 };
  private port: number;
  private hero: number;
  constructor(port: number, hero: number) { this.port = port; this.hero = hero; this.net = this.open(); }
  private open(): NetClient {
    const world = JSON.parse(readFileSync(join(root, 'assets/world/ch5.json'), 'utf8')), at = world.sections.rail;
    const bin = readFileSync(join(root, 'assets/world/ch5.bin'));
    const net = new NetClient(`ws://127.0.0.1:${this.port}/ws`);
    net.setWorld(new Float32Array(new Uint8Array(bin.subarray(at.off, at.off + at.len)).buffer), JSON.parse(readFileSync(join(root, 'data/train.json'), 'utf8')).frames, () => 0);
    net.on('event', (e: { key: string }) => { if (e.key) this.keys.push(e.key); });
    net.on('place', (frame: number, x: number, y: number, z: number) => { this.at = { frame, x, y, z }; });
    return net;
  }
  async enter(): Promise<void> {
    this.net.connect({ name: 'ab'[this.hero]!, hero: this.hero });
    await until('вход', () => this.net.state.link === 'open' && this.net.state.entities.has(this.net.state.me));
    this.net.act({ do: Do.ready });
  }
  /** Вкладку закрыли: старая страница больше не вернётся, новая начинает с чистого листа. */
  leave(): void { this.net.close(); }
  async back(): Promise<void> { this.keys = []; this.net = this.open(); await this.enter(); }
  frame(friend: Page): void {
    if (this.asleep || this.net.state.link !== 'open') return;
    this.net.update(performance.now());
    const o = this.net.state.entities.get(friend.net.state.me), yaw = o && this.at.frame === 0 ? Math.atan2(o.wx - this.at.x, o.wz - this.at.z) : 0;
    this.net.sendMove(this.at.frame, this.at.x, this.at.y, this.at.z, yaw, 0, Anim.idle);
  }
  /** Планшет уснул: страница молчит, соединение ещё числится открытым. */
  sleep(on: boolean): void { this.asleep = on; const n = this.net as unknown as { flush: () => void }; if (on) n.flush = () => {}; else delete (n as Partial<typeof n>).flush; }
  heard(k: string): number { return this.keys.filter((x) => x === k).length; }
  state(type: string): number {
    for (const e of this.net.state.entities.values()) if (this.net.state.types[e.type] === type) return e.state;
    return -1;
  }
}

async function play(save: string, port: number, f: (a: Page, b: Page) => Promise<void>): Promise<void> {
  const tmp = mkdtempSync(join(tmpdir(), 'ch5-'));
  copyFileSync(join(dir!, `${save}.json`), join(tmp, 'save.json'));
  const host = spawn(join(dir!, 'karpaty'), ['-dir', root, '-save', join(tmp, 'save.json'), '-addr', `127.0.0.1:${port}`, '-quiet'], { stdio: ['ignore', 'ignore', 'pipe'] });
  let log = ''; host.stderr.on('data', (b) => (log += b));
  for (let i = 0; ; i++) { // порт занят — хост молча встаёт на следующий, а мы проверяли бы чужой
    const s = await fetch(`http://127.0.0.1:${port}/stats`).then((r) => r.json() as Promise<{ pid?: number }>, () => null);
    if (s?.pid === host.pid) break;
    if (s || i > 100) { host.kill(); throw new Error(s ? `порт ${port} занят чужим сервером, pid ${s.pid}` : `хост не встал: ${log.slice(-300)}`); }
    await sleep(50);
  }
  const a = new Page(port, 0), b = new Page(port, 1), timer = setInterval(() => { a.frame(b); b.frame(a); }, 16);
  try { await f(a, b); } catch (e) { console.log(log); throw e; } finally { clearInterval(timer); a.leave(); b.leave(); host.kill(); await sleep(300); rmSync(tmp, { recursive: true, force: true }); }
}

// Случаи идут одновременно, у каждого свой хост.
test('глава 5: обрыв связи', { skip: !dir, concurrency: 4 }, async (t) => { await Promise.all([
t.test('до щелчка: один ничего не решает, обрыв возвращает к двери', { timeout: 90000 }, () => play('check', 7951, async (a, b) => {
  await a.enter();
  await sleep(5000);
  assert.equal(a.heard('clack'), 0, 'щёлкнуло для одного');
  await b.enter();
  await sleep(1200);                                   // половины уже сходятся
  assert.ok(a.net.state.entities.size > 10);
  b.leave();
  await sleep(4000);
  assert.equal(a.heard('clack'), 0, 'щёлкнуло без второго');
  await b.back();
  assert.equal(b.at.frame, 0, 'вернулся не к двери');
  await until('щелчок', () => a.heard('clack') === 1 && b.heard('clack') === 1);
  await sleep(3000);
  assert.deepEqual([a.heard('clack'), b.heard('clack')], [1, 1]);
  console.log('до щелчка: ушёл через 1,2 с жеста, щелчка нет; вернулся, щелчок у обоих один');
})),

t.test('уснувший планшет до щелчка ничего не решает', { timeout: 90000 }, () => play('check', 7952, async (a, b) => {
  await a.enter();
  await b.enter();
  b.sleep(true);
  await sleep(5000);
  assert.equal(a.heard('clack'), 0, 'щёлкнуло со спящим');
  b.sleep(false);
  await until('щелчок', () => a.heard('clack') === 1 && b.heard('clack') === 1);
  console.log('планшет спал 5 с: щелчка нет, проснулся — есть');
})),

t.test('во время жеста сцена ждёт второго', { timeout: 90000 }, () => play('half', 7953, async (a, b) => {
  await a.enter(); await b.enter();
  await until('Віра держит половинку', () => (a.state('vira') & 4) !== 0);
  b.leave();
  await sleep(300);
  const was = a.state('vira');
  await sleep(9000);                                   // без обрыва за это время прозвучала бы реплика
  assert.equal(a.state('vira'), was);
  assert.equal(a.heard('scene.ch5.tea.1'), 0, 'сказано без второго');
  await b.back();
  await until('реплика', () => a.heard('scene.ch5.tea.1') === 1 && b.heard('scene.ch5.tea.1') === 1, 20000);
  await sleep(2000);
  assert.deepEqual(['clack', 'scene.ch5.tea.1'].map((k) => [a.heard(k), b.heard(k)]), [[0, 0], [1, 1]]);
  console.log('во время жеста: 9 с сцена стояла, потом реплика у обоих один раз, щелчок не повторился');
})),

t.test('на рассвете солнце ждёт, недослушанное повторяется', { timeout: 120000 }, () => play('dawn', 7954, async (a, b) => {
  await a.enter(); await b.enter();
  await until('первая реплика', () => a.heard('scene.ch5.dawn.1') === 1 && b.heard('scene.ch5.dawn.1') === 1, 12000);
  await sleep(400);
  b.leave();
  await sleep(300);
  const sun = a.state('dawn');
  await sleep(9000);
  assert.equal(a.state('dawn'), sun, 'солнце вставало без второго');
  assert.equal(a.heard('scene.ch5.dawn.2'), 0);
  await b.back();
  await until('повтор вернувшемуся', () => b.heard('scene.ch5.dawn.1') === 1);
  assert.ok(b.state('dawn') - sun <= 2, 'солнце ушло вперёд'); // с повтором сцена уже пошла дальше
  await until('солнце взошло', () => a.state('dawn') === 100 && b.state('dawn') === 100, 60000);
  for (const p of [a, b]) assert.deepEqual([1, 2, 3, 4].map((i) => p.heard(`scene.ch5.dawn.${i}`)), [1, 1, 1, 1]);
  console.log(`на рассвете: 9 с солнце стояло на ${sun} %, оборванная реплика повторилась только вернувшемуся, до конца все четыре по разу`);
})),
]); setTimeout(() => process.exit(process.exitCode ?? 0), 500).unref(); });
