/**
 * Лаборатория связи: настоящий хост, плохой Wi-Fi, два настоящих клиента. Все случаи идут одновременно.
 *   node tools/net/lab.ts [случай ...]     хост собирается сам, нужен go; около 30 секунд
 */
import { spawn, execFileSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NetClient } from '../../client/src/net/client.ts';
import { Anim, Do } from '../../client/src/net/proto.gen.ts';
import { toLocal, toWorld } from '../../client/src/net/rail.ts';
import { Proxy } from './proxy.ts';

const root = new URL('../..', import.meta.url).pathname;
const f = JSON.parse(readFileSync(join(root, 'proto/rail.json'), 'utf8'));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const until = async (what: string, g: () => boolean, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(10)) if (g()) return; throw new Error(`не дождались: ${what}`); };
const port = () => new Promise<number>((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = (s.address() as net.AddressInfo).port; s.close(() => r(p)); }); });
const pct = (a: number[], p: number) => a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))]! : 0;

const WALK = 1.5;
export class Rig {
  host!: ChildProcess; at = 0;
  pa!: Proxy; pb!: Proxy; a!: NetClient; b!: NetClient;
  frame = 2; x = 0; y = 1; z = 0; dir = 1; walk = true; /** шагает вдоль вагона туда и обратно */
  fixes = 0; back = 0;
  // Глазами второго: шаг напарника и ход поезда, м/с.
  mate: number[] = []; train: number[] = []; delay: number[] = []; watch = false; still = 0; stopT = 0;
  private lx = NaN; private lz = 0; private ls = 0; private timer!: NodeJS.Timeout; frozen = { a: false, b: false };
  readonly name: string; private bin: string; private dir_: string;
  constructor(name: string, bin: string, dir: string) { this.name = name; this.bin = bin; this.dir_ = dir; }
  private monsters = 0;
  run(): void { this.host = spawn(this.bin, ['-quiet', '-demo', String(this.monsters), '-addr', `127.0.0.1:${this.at}`, '-save', join(this.dir_, `${this.name}.json`)], { stdio: 'ignore' }); }
  async start(monsters = 5): Promise<void> {
    this.at = await port(); this.monsters = monsters; this.run();
    for (let i = 0; ; i++) { const s = await fetch(`http://127.0.0.1:${this.at}/stats`).then((r) => r.json() as Promise<{ pid?: number }>, () => null); if (s) { if (s.pid !== this.host.pid) throw new Error(`порт ${this.at} занят чужим сервером, pid ${s.pid}`); break; } if (i > 200) throw new Error('хост не встал'); await sleep(25); }
    this.pa = new Proxy(this.at); this.pb = new Proxy(this.at);
    this.a = new NetClient(`ws://127.0.0.1:${await this.pa.listen()}/ws`); this.b = new NetClient(`ws://127.0.0.1:${await this.pb.listen()}/ws`);
    for (const c of [this.a, this.b]) c.setWorld(f.Rail, f.Cars, () => 0);
    this.a.on('place', (fr, x, y, z) => { this.frame = fr; this.x = x; this.y = y; this.z = z; this.fixes++; });
    this.a.connect({ name: 'Один', hero: 0 });
    await until('первый вошёл', () => this.a.state.entities.has(this.a.state.me));
    this.b.connect({ name: 'Дві', hero: 1 });
    let prev = performance.now();
    this.timer = setInterval(() => { const now = performance.now(); this.tick(now, (now - prev) / 1000); prev = now; }, 16);
    await until('второй видит первого', () => this.b.state.entities.has(this.a.state.me));
    for (const c of [this.a, this.b]) c.act({ do: Do.ready }); // как игра после загрузки: без этого хост минуту считает их грузящимися и тишины не замечает
    this.fixes = 0;
  }
  private tick(now: number, dt: number): void {
    const { a, b } = this;
    if (!this.frozen.a) {
      a.update(now);
      if (this.walk && a.state.link === 'open') { if (Math.abs(this.z + this.dir * WALK * dt) > 3) this.dir = -this.dir; this.z += this.dir * WALK * dt; }
      a.sendMove(this.frame, this.x, this.y, this.z, 0, 0, Anim.walk);
    }
    if (!this.frozen.b) { b.update(now); b.sendMove(2, 0.5, 1, -1, 0, 0, Anim.idle); }
    const me = b.state.entities.get(a.state.me), s = b.state.train.s;
    if (!me || !this.watch) { this.lx = NaN; return; }
    if (!Number.isNaN(this.lx)) {
      const v = Math.hypot(me.x - this.lx, me.z - this.lz) / dt;
      this.mate.push(v); this.train.push((s - this.ls) / dt);
      this.delay.push((b as unknown as { clock: { delay: number } }).clock.delay);
      if (v < 0.1) this.stopT += dt * 1000; else { this.still = Math.max(this.still, this.stopT); this.stopT = 0; }
    }
    this.lx = me.x; this.lz = me.z; this.ls = s;
  }
  async go(): Promise<void> { this.a.act({ do: Do.throttle, n: 14 }); await until('поезд пошёл', () => this.b.state.train.v > 13.5); await sleep(500); }
  begin(): void { this.mate = []; this.train = []; this.delay = []; this.still = this.stopT = 0; this.lx = NaN; this.watch = true; }
  end(): string {
    this.watch = false;
    const off = this.train.map((v) => Math.abs(v - 14));
    return `напарник при 1,5: 99% до ${pct(this.mate, 0.99).toFixed(1)}, пик ${pct(this.mate, 1).toFixed(1)} м/с, замер до ${Math.round(Math.max(this.still, this.stopT))} мс | поезд при 14: отход 99% ${pct(off, 0.99).toFixed(1)}, пик ${pct(off, 1).toFixed(1)}, назад ${this.train.filter((v) => v < -0.01).length} кадров | отставание ${Math.round(pct(this.delay, 0.5))}, до ${Math.round(pct(this.delay, 1))} мс | поправок ${this.fixes}`;
  }
  stop(): void { clearInterval(this.timer); this.a?.close(); this.b?.close(); this.pa?.close(); this.pb?.close(); this.host?.kill('SIGKILL'); }
}
const air = (r: Rig, min: number, max: number, rate = 0) => { r.pa.weather = { min, max, rate: 0 }; r.pb.weather = { min, max, rate }; };
type Say = (s: string) => void;

const cases: Record<string, (r: Rig, say: Say) => Promise<void>> = {
  async ровно(r, say) { await r.start(); await r.go(); air(r, 2, 6); await sleep(1500); r.begin(); await sleep(8000); say(r.end()); },
  async рывки(r, say) { await r.start(); air(r, 5, 75); await r.go(); await sleep(3000); r.begin(); await sleep(10000); say(r.end()); },
  async тяжело(r, say) { await r.start(60); air(r, 5, 150); await r.go(); await sleep(3000); r.begin(); await sleep(10000); say(r.end()); },
  async паузы(r, say) {
    await r.start(); air(r, 5, 20); await r.go(); await sleep(1000);
    for (const ms of [300, 1000, 3000]) { r.fixes = 0; r.begin(); r.pb.stall(ms); await sleep(ms + 1500); say(`глохнет зритель на ${ms}: ${r.end()}`); }
    const from = performance.now(); const c = (r.b as unknown as { clock: { delay: number } }).clock;
    while (c.delay > 110 && performance.now() - from < 20000) await sleep(50);
    say(`отставание спало до ${Math.round(c.delay)} мс через ${((performance.now() - from) / 1000 + 1.5).toFixed(1)} с после пробки`);
  },
  async ходок(r, say) {
    // Ходит по земле, а его связь замирает: сервер не должен его возвращать.
    await r.start(); air(r, 5, 20); r.walk = false;
    const o = { x: 0, y: 0, z: 0 }; for (; r.x < 1.8; r.x += 0.05) await sleep(16);
    toWorld(r.a.state.frames[2]!, 2.2, 0.5, 0, o); r.frame = 0; r.x = o.x; r.y = 0; r.z = o.z; await sleep(400);
    for (const ms of [500, 1500, 3000]) {
      r.fixes = 0; r.pa.stall(ms);
      const n = Math.round((ms + 800) / 16), dir = ms === 1500 ? -1 : 1; let last = performance.now();
      for (let i = 0; i < n; i++) { await sleep(16); const now = performance.now(); r.z += (dir * 5.4 * (now - last)) / 1000; last = now; }
      await sleep(400);
      say(`бежал при пробке ${ms} мс: поправок ${r.fixes}`);
    }
  },
  async прыжки(r, say) {
    await r.start(); await r.go(); r.walk = false; const o = { x: 0, y: 0, z: 0 };
    for (const [min, max, stall] of [[2, 5, 0], [40, 60, 0], [5, 150, 0], [140, 150, 0], [5, 20, 1000]] as const) {
      air(r, min, max); r.fixes = 0; let on = 0; const n = stall ? 3 : 8;
      for (let i = 0; i < n; i++) {
        r.frame = 2; r.x = 1; r.z = 0; r.y = 1; await sleep(450);
        if (stall) { r.pa.stall(stall); await sleep(stall * 0.6); }
        toWorld(r.a.state.frames[2]!, 1.9, 0.6, 0, o); r.frame = 0; r.x = o.x; r.y = 0.2; r.z = o.z; await sleep(120);
        // На ходу обратно: место в мире то же, вагон под ним уже другой.
        toLocal(r.a.state.frames[2]!, r.x, r.a.state.frames[2]!.y + 0.6, r.z, o);
        if (Math.abs(o.z) < 5) { r.frame = 2; r.x = 1.5; r.y = 0.8; r.z = o.z; on++; }
        await sleep(stall ? stall : 300);
      }
      say(`задержка ${min}–${max}${stall ? `, пробка ${stall}` : ''}: ${n} раз вниз, ${on} обратно, поправок ${r.fixes}`);
    }
  },
  async душно(r, say) {
    // Второму еле хватает. Меньше, чем шлёт сервер, давать нельзя: очередь копится в чужих буферах, и он живёт всё дальше в прошлом.
    await r.start(60); air(r, 5, 20); await sleep(1500); const was = r.b.traffic.in; await sleep(1500); const need = (r.b.traffic.in - was) / 1.5 / 1024;
    air(r, 5, 20, need * 1024 * 1.5); await sleep(8000); let pings = 0; for (let i = 0; i < 20; i++) { pings = Math.max(pings, r.b.state.ping); await sleep(100); }
    say(`надо ${need.toFixed(1)} КБ/с, дали в полтора раза больше: ping второго до ${pings} мс, первого ${r.a.state.ping}, связь ${r.b.state.link}, поправок ${r.fixes}`);
    if (pings > 500) throw new Error('второй живёт в прошлом');
  },
  async обрыв(r, say) {
    await r.start(); air(r, 5, 20); await r.go(); let n = 0; r.b.on('link', () => { if (r.b.state.link === 'open') n++; });
    let from = performance.now(); r.pb.vanish(); await until('заметил', () => r.b.state.link !== 'open', 9000); const saw = performance.now() - from;
    await until('вернулся', () => r.b.state.link === 'open' && r.b.state.entities.has(r.a.state.me)); say(`сокет умер молча: замечено через ${Math.round(saw)} мс, снова в игре через ${Math.round(performance.now() - from)}`);
    from = performance.now(); r.pb.dead = true; await sleep(3500); r.pb.revive(); await until('вернулся', () => n === 2, 15000); say(`сети не было 3,5 с: в игре через ${Math.round(performance.now() - from - 3500)} мс после её возвращения`);
  },
  async падение(r, say) {
    // kill -9 на ходу, потом тот же файл сохранения. Страницы не трогаем: оба должны вернуться сами.
    await r.start(20); air(r, 5, 20); await r.go(); await sleep(6000);
    const s = r.a.state.train.s, me = r.a.state.me; let opened = 0;
    for (const c of [r.a, r.b]) c.on('link', () => { if (c.state.link === 'open') opened++; });
    r.host.kill('SIGKILL'); await sleep(700); const from = performance.now(); r.run();
    await until('оба вернулись', () => opened === 2 && r.b.state.entities.size === 22 && r.a.state.entities.size === 22);
    const took = performance.now() - from; r.fixes = 0; await sleep(300); const back = s - r.a.state.train.s; r.begin(); await sleep(2500);
    if (r.a.state.me !== me || back > 14 * 6 || r.a.state.reason) throw new Error(`не тот мир: поезд отстал на ${back}`);
    say(`хост убит и поднят: оба в игре через ${Math.round(took)} мс, поезд откатился на ${back.toFixed(0)} м (сохранение раз в 5 с); дальше ${r.end()}`);
  },
  async сон(r, say) {
    // Safari свёрнут: ни таймеров, ни кадров, сокет мёртв. Потом pageshow. Другой всё это время играет.
    await r.start(); air(r, 5, 20); await r.go(); const b = r.b as unknown as { watch(): void; wake(): void; ws: WebSocket | null };
    const watch = b.watch; b.watch = () => {}; r.frozen.b = true; r.pb.vanish(); const snaps = r.a.traffic.snaps; const t0 = performance.now();
    await until('ушёл для второго', () => r.a.state.mates.some((m) => !m.online), 9000); const left = performance.now() - t0; await sleep(500);
    const rate = (r.a.traffic.snaps - snaps) / ((performance.now() - t0) / 1000);
    b.watch = watch; r.frozen.b = false; const from = performance.now(); b.wake(); b.wake();
    await until('вернулся', () => r.b.state.link === 'open' && Math.abs(r.b.state.train.s - r.a.state.train.s) < 6 && r.b.state.train.s > 65);
    say(`уснул, а посредник держит сокет открытым: хост отпустил через ${(left / 1000).toFixed(1)} с; проснулся: в игре через ${Math.round(performance.now() - from)} мс, второй играл при ${rate.toFixed(1)} снимка в секунду, поправок ему ${r.fixes}, поезда расходятся на ${Math.abs(r.b.state.train.s - r.a.state.train.s).toFixed(1)} м`);
  },
};

/** Пять минут кутерьмы, записанной сервером (soak_test.go): клиент обязан прийти к тому же миру до последнего существа. */
async function mirror(dir: string): Promise<string[]> {
  const file = join(dir, 'mirror');
  await new Promise<void>((ok, no) => { const p = spawn('go', ['test', './internal/game', '-run', '^TestMirror$', '-count=1', '-args', '-dump', file], { cwd: join(root, 'server') }); let o = ''; p.stdout.on('data', (b) => (o += b)); p.on('close', (c) => (c ? no(new Error(o)) : ok())); });
  const b = readFileSync(file), want = JSON.parse(readFileSync(`${file}.json`, 'utf8')), c = new NetClient('ws://127.0.0.1:1/'), bad: string[] = [];
  c.setWorld(f.Rail, f.Cars, () => 0);
  let spawned = 0, now = 1000, n = 0;
  c.on('spawn', () => spawned++); c.on('vanish', () => spawned--);
  const heap = () => { (globalThis as { gc?: () => void }).gc?.(); return process.memoryUsage().heapUsed / 1e6; };
  for (let i = 0; i < b.length; n++) { const l = b.readUInt32LE(i); i += 4; if (l) (c as unknown as { take(b: ArrayBuffer, now: number): void }).take(b.buffer.slice(b.byteOffset + i, b.byteOffset + i + l) as ArrayBuffer, now); i += l; now += 50; c.update(now); }
  for (let i = 0; i < 100; i++) c.update((now += 16));
  const st = c.state;
  if (st.entities.size !== want.ents.length || spawned !== want.ents.length) bad.push(`существ ${st.entities.size}, рождений без смертей ${spawned}, надо ${want.ents.length}`);
  if (st.objects.size !== want.objects) bad.push(`деревьев ${st.objects.size}, надо ${want.objects}`);
  const last = (c as unknown as { train: { s: number } }).train.s; // на экране он уже уехал вперёд по догадке
  if (Math.abs(last - want.s) > 0.01) bad.push(`поезд ${last}, надо ${want.s}`);
  for (const w of want.ents) {
    const e = st.entities.get(w.ID);
    if (!e) { bad.push(`нет ${w.ID}`); continue; }
    const got: Record<string, number> = { Kind: e.kind, Type: e.type, Owner: e.owner, HP: e.hp, HPMax: e.hpMax, State: e.state, Value: e.value, Target: e.target, R: Math.round(e.r * 16) };
    if (!w.Mine) Object.assign(got, { Frame: e.frame, Anim: e.anim, X: e.x, Y: e.y, Z: e.z, Yaw: e.yaw });
    for (const k in got) if (Math.abs(k === 'Yaw' ? Math.sin((got[k]! - w[k]) / 2) : got[k]! - w[k]) > 0.002) bad.push(`${w.ID} ${k}: ${got[k]}, надо ${w[k]}`);
  }
  if (bad.length) throw new Error(`мир разошёлся:\n    ${bad.slice(0, 12).join('\n    ')}`);
  return [`${n} сообщений, ${want.ents.length} существ и ${want.objects} деревьев совпали с сервером до последнего, куча ${heap().toFixed(0)} МБ`];
}

const dir = mkdtempSync(join(tmpdir(), 'karpaty-lab-')), bin = join(dir, 'karpaty');
execFileSync('go', ['build', '-o', bin, './cmd/karpaty'], { cwd: join(root, 'server'), stdio: 'inherit' });
const want = process.argv.slice(2), rigs: Rig[] = [];
const wipe = () => { for (const r of rigs) r.stop(); rmSync(dir, { recursive: true, force: true }); };
setTimeout(() => { console.log('ПЛОХО: дольше 55 секунд'); wipe(); process.exit(1); }, 55000).unref();
let bad = 0;
const mirrored = !want.length || want.includes('сверка') ? mirror(dir).then((o) => console.log(`сверка\n  ${o.join('\n  ')}`), (e) => { bad = 1; console.log(`сверка\n  ПЛОХО: ${e.message}`); }) : null;
await Promise.all(Object.entries(cases).filter(([n]) => !want.length || want.includes(n)).map(async ([n, run]) => {
  const r = new Rig(n, bin, dir); rigs.push(r); const out: string[] = [];
  try { await run(r, (s) => out.push(s)); } catch (e) { bad = 1; out.push(`ПЛОХО: ${(e as Error).message}`); }
  if (bad) out.push(`связь: ${r.a?.state.link} ${r.a?.state.reason}, ${r.b?.state.link} ${r.b?.state.reason}`); r.stop(); console.log(`${n}\n  ${out.join('\n  ')}`);
}));
await mirrored; wipe(); process.exit(bad);
