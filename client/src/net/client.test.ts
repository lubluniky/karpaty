/** Клиент без хоста: сообщения подаём сами. С настоящим хостом и плохой сетью — tools/net/lab.ts. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NetClient, TOP } from './client.ts';
import { R, W } from './codec.ts';
import * as P from './proto.gen.ts';

class Sock {
  static all: Sock[] = [];
  readyState = 1; binaryType = ''; sent: Uint8Array[] = [];
  onopen?: () => void; onmessage?: (m: { data: ArrayBuffer }) => void; onclose?: (e: { reason: string }) => void; onerror?: () => void;
  constructor() { Sock.all.push(this); }
  send(b: Uint8Array): void { this.sent.push(b.slice()); }
  close(): void { this.readyState = 3; }
  /** Что клиент послал с этой меткой. */
  got(tag: number): R[] { return this.sent.filter((b) => b[0] === tag).map((b) => { const r = new R(b); r.u8(); return r; }); }
}
(globalThis as { WebSocket: unknown }).WebSocket = Sock;

function say(s: Sock, f: (w: W) => void): void { const w = new W(); f(w); s.onmessage!({ data: w.bytes().slice().buffer }); }
function welcome(s: Sock, token: string): void {
  say(s, (w) => {
    P.writeWelcome(w, { ...P.newWelcome(), version: P.VERSION, id: 1, token, rate: 20, chapter: 1, types: ['', 'faceless'] });
    P.writeState(w, { world: { ...P.newWorld(), chapter: 1 } });
  });
}
function snap(s: Sock, tick: number, x: number, born: boolean): void {
  const e = P.newEnt(); e.id = 7; e.has = P.EntHas.at; e.at = { frame: 0, x, y: 0, z: 0 };
  if (born) { e.has |= P.EntHas.born; e.born = { kind: P.Kind.monster, type: 1, owner: 0, r: 5 }; }
  say(s, (w) => P.writeSnap(w, { ...P.newSnap(), tick, ents: [e], entsN: 1 }));
}
function enter(): { c: NetClient; s: Sock } {
  const c = new NetClient('ws://x/'); c.connect({ name: 'Один', hero: 0 });
  const s = Sock.all.at(-1)!; s.onopen!(); welcome(s, 'ключ');
  return { c, s };
}
/** Обрыв и новый сокет. */
function again(c: NetClient): Sock {
  Sock.all.at(-1)!.onclose!({ reason: '' });
  (c as unknown as { open(): void }).open();
  const s = Sock.all.at(-1)!; s.onopen!();
  return s;
}

test('после обрыва: свой ключ и без хранилища, ready за уже загруженную главу', () => {
  const { c, s } = enter();
  assert.equal(s.got(P.CTag.Act).length, 0, 'сам ready первым не шлёт');
  c.act({ do: P.Do.ready });
  const n = again(c);
  assert.equal(P.readHello(n.got(P.CTag.Hello)[0]!, P.newHello()).token, 'ключ');
  welcome(n, 'ключ');
  assert.deepEqual(n.got(P.CTag.Act).map((r) => P.readAct(r, P.newAct()).do), [P.Do.ready]);
  c.close();
});
test('страница двадцать секунд разбирала модели: молчала она, а не хост, связь не рвём', () => {
  const { c, s } = enter(), real = performance.now.bind(performance), w = c as unknown as { watch(): void }; let add = 0;
  performance.now = () => real() + add;
  try {
    w.watch(); add += 20000; w.watch();
    assert.equal(c.state.link, 'open'); assert.equal(Sock.all.at(-1), s); assert.ok(s.got(P.CTag.Ping).length, 'сразу говорит хосту, что жива');
    for (let i = 0; i < 17; i++) { add += 250; w.watch(); } // а теперь молчит уже хост
    assert.equal(c.state.link, 'lost');
  } finally { performance.now = real; c.close(); }
});
test('каждый кадр дольше секунды: живую связь не рвём, мёртвую закрываем', () => {
  const { c, s } = enter(), real = performance.now.bind(performance), w = c as unknown as { watch(): void }; let add = 0;
  performance.now = () => real() + add;
  try {
    w.watch(); for (let i = 1; i < 40; i++) { add += 1300; w.watch(); snap(s, i, 0, i === 1); }
    assert.equal(c.state.link, 'open'); assert.equal(Sock.all.at(-1), s);
    let n = 0; while (c.state.link === 'open' && n < 100) { n++; add += 1300; w.watch(); }
    assert.ok(n >= 10 && n <= 14, `закрыли за ${n} кадров`);
  } finally { performance.now = real; c.close(); }
});
test('другая вкладка: хост отпустил скрытую страницу, она молчит до возвращения и входит сразу, одним сокетом', () => {
  const g = globalThis as unknown as Record<string, unknown>, was = { document: g.document, add: g.addEventListener }, page = Object.assign(new EventTarget(), { hidden: false, visibilityState: 'visible' }), win = new EventTarget();
  g.document = page; g.addEventListener = win.addEventListener.bind(win);
  const real = performance.now.bind(performance); let add = 0; performance.now = () => real() + add;
  const { c, s } = enter(), w = c as unknown as { watch(): void }, show = (on: boolean) => { page.hidden = !on; page.visibilityState = on ? 'visible' : 'hidden'; page.dispatchEvent(new Event('visibilitychange')); };
  try {
    show(false); for (let i = 0; i < 7; i++) { add += 1000; w.watch(); }
    s.onclose!({ reason: '' }); const n = Sock.all.length;
    for (let i = 0; i < 120; i++) { add += 1000; w.watch(); } // Chromium будит скрытую страницу раз в секунду
    win.dispatchEvent(new Event('online')); // Wi-Fi вернулся, а человек нет
    assert.equal(Sock.all.length, n, 'скрытая не подключается: у друга мигало бы «не на зв’язку»'); assert.equal(c.state.link, 'lost');
    show(true); win.dispatchEvent(new Event('pageshow')); w.watch();
    assert.equal(Sock.all.length, n + 1, 'вернулся — вошли сразу и один раз');
    const b = Sock.all.at(-1)!; b.onopen!(); welcome(b, 'ключ'); assert.equal(c.state.link, 'open');
    b.onclose!({ reason: '' }); add += 500; w.watch(); assert.equal(Sock.all.length, n + 2, 'на виду обрыв лечится сам');
  } finally { c.close(); performance.now = real; g.document = was.document; g.addEventListener = was.add; }
});
test('хост не отвечает: следующая попытка скоро, а не через четыре секунды', () => {
  const c = new NetClient('ws://x/'); c.connect({ name: 'Один', hero: 0 });
  const s = Sock.all.at(-1)!; s.readyState = 3; s.onerror!();
  const { retryAt } = c as unknown as { retryAt: number };
  assert.ok(retryAt > 0 && retryAt < performance.now() + 500, `${retryAt}`);
  c.close();
});
test('ошибка в чужом обработчике не рвёт связь и не теряет остаток сообщения', () => {
  const { c, s } = enter(), old = console.error; let said = 0;
  console.error = () => { said++; };
  c.on('spawn', () => { throw new Error('бум'); });
  snap(s, 10, 3, true);
  console.error = old;
  assert.equal(said, 1);
  assert.equal(c.state.link, 'open');
  assert.equal(c.state.entities.get(7)?.x, 3);
  c.close();
});
test('рывок после пробки сглажен и кончается на месте', () => {
  const { c, s } = enter(); let now = performance.now(), last = 0, top = 0;
  const run = (ms: number) => { for (const end = now + ms; now < end;) { c.update((now += 16)); const x = c.state.entities.get(7)?.x ?? 0; top = Math.max(top, Math.abs(x - last) / 0.016); last = x; } };
  snap(s, 100, 0, true); run(300); top = 0;
  snap(s, 160, 5, false); run(1200);
  assert.ok(top < 30, `летит на ${top} м/с`);
  assert.ok(Math.abs(last - 5) < 0.01, `застрял в ${last}`);
  c.close();
});
test('непонятная записка: в консоли нет ни слова из неё', () => {
  const { c, s } = enter(), old = console.warn, said: unknown[] = []; console.warn = (...a: unknown[]) => { said.push(...a); };
  try { say(s, (w) => P.writeNote(w, { ...P.newNote(), topic: 'x', json: 'тайна' })); } finally { console.warn = old; }
  assert.ok(said.length); assert.ok(!said.some((x) => typeof x !== 'string' || x.includes('тайна')), String(said));
  c.close();
});
test('место, которое никто не слушал, не пропадает: лежит в состоянии вместе с главой', () => {
  const { c, s } = enter(); // подписчиков ещё нет: модели грузятся, а билет уже отдан
  say(s, (w) => P.writePlace(w, { ...P.newPlace(), frame: 2, x: 0.5, y: 1, z: -2, yaw: 1, epoch: 3, chapter: 1 }));
  const p = c.state.place!; assert.deepEqual([p.frame, p.chapter, Math.round(p.x * 10), Math.round(p.z)], [2, 1, 5, -2]);
  c.renew(); assert.equal(c.state.place, null, 'после нового входа старому месту не верим');
  c.close();
});
test('не число серверу не уходит', () => {
  const { c, s } = enter(); c.sendMove(2, NaN, 1, 0, 0, 0, 0); c.sendMove(2, 0, 1, 0, NaN, 0, 0);
  assert.equal(s.got(P.CTag.Move).length, 0); c.close();
});

/** Поезд идёт v м/с по слову хоста, кадры и пробка — какие скажем. Отдаёт скорость, которую видит игра, на каждом кадре. */
function train(v: number, o: { frame?: (t: number) => number; jam?: [number, number]; leap?: number; secs?: number; stop?: number; /** Кадр раньше писем: после долгого кадра браузер волен и так. */ eager?: boolean }): { t: number; v: number; s: number; host: number }[] {
  const { c, s } = enter(), real = performance.now.bind(performance), t0 = Math.ceil(real()); let now = t0, k = 0, at = 100, was = -1; const out: { t: number; v: number; s: number; host: number }[] = [];
  performance.now = () => now;
  try {
    while (now - t0 < (o.secs ?? 9) * 1000) {
      now += o.frame?.(now - t0) ?? 16; if (o.eager) c.update(now);
      for (; ;) {
        const sent = k * 50 + 5, there = o.jam && sent >= o.jam[0] && sent < o.jam[1] ? o.jam[1] : sent; if (t0 + there > now) break;
        const go = o.stop !== undefined && sent >= o.stop ? 0 : v; if (k) at += go * 0.05; if (o.leap && was < o.leap && sent >= o.leap) at += 900; was = sent;
        say(s, (w) => { P.writeRail(w, { train: { ...P.newTrain(), s: at, v: go } }); P.writeSnap(w, { ...P.newSnap(), tick: 1000 + k }); }); k++;
      }
      if (!o.eager) c.update(now); out.push({ t: now - t0, v: c.state.train.v, s: c.state.train.s, host: at });
    }
  } finally { performance.now = real; c.close(); }
  return out;
}
const range = (q: { v: number }[]): string => `${Math.min(...q.map((x) => x.v)).toFixed(1)}…${Math.max(...q.map((x) => x.v)).toFixed(1)}`;
test('скорость поезда: рывок, пробка и скачок пути не дают чисел, которых у поезда не бывает', () => {
  assert.equal(TOP, (JSON.parse(readFileSync(new URL('../../../data/train.json', import.meta.url), 'utf8')) as { maxSpeed: number }).maxSpeed);
  let froze = false; const once = (t: number) => (t > 3000 && !froze ? ((froze = true), 2500) : 16), fresh = <T>(f: () => T): T => { froze = false; return f(); };
  const cases: [string, () => { t: number; v: number; s: number }[]][] = [
    ['ровный ход', () => train(8, {})], ['кадр 2,5 с', () => fresh(() => train(8, { frame: once }))], ['пробка 2,5 с', () => train(8, { jam: [3000, 5500] })], ['по 10 кадров и пробка', () => train(8, { frame: () => 100, jam: [3000, 5500] })],
    ['по 5 кадров и кадр 2,5 с', () => fresh(() => train(8, { frame: (t) => (once(t) > 16 ? 2500 : 200) }))], ['скачок на 900 м', () => train(8, { leap: 3000 })],
  ];
  for (const [name, f] of cases) {
    const q = f().filter((x) => x.t > 1000); assert.ok(q.every((x) => x.v > -0.01 && x.v < 8.5), `${name}: ${range(q)}`);
    const end = q.filter((x) => x.t > 7500); assert.ok(end.every((x) => Math.abs(x.v - 8) < 0.3), `${name}, потом: ${range(end)}`);
  }
  for (const o of [{ frame: once }, { jam: [3000, 5500] as [number, number] }, { leap: 3000 }]) { froze = false; const q = train(0, o).filter((x) => x.t > 1000); assert.ok(q.every((x) => Math.abs(x.v) < 0.01), `стоит: ${range(q)}`); }
});
test('скорость поезда: на экране встал — колёса тоже, хост остановил — тоже', () => {
  const jam = train(8, { jam: [3000, 7000] }), still = jam.filter((x) => x.t > 5800 && x.t < 6900); assert.ok(still.every((x) => x.v < 0.5), `в долгой пробке: ${range(still)}`);
  const stop = train(8, { stop: 3000 }).filter((x) => x.t > 4500); assert.ok(stop.every((x) => Math.abs(x.v) < 0.05), `остановка: ${range(stop)}`);
});
test('поезд на экране там же, где у хоста, и после долгого кадра, и на 5 кадрах: иначе сход хост отменит', () => {
  for (const ms of [400, 1000, 2500]) for (const step of [16, 100, 200]) for (const eager of [false, true]) {
    let froze = false; const q = train(8, { eager, frame: (t) => (t > 3000 && !froze ? ((froze = true), ms) : step) }).filter((x) => x.t > 1000), name = `кадр ${ms} мс, дальше по ${step}, ${eager ? 'письма после' : 'письма до'}`;
    const ahead = Math.max(...q.map((x) => x.s - x.host)); assert.ok(ahead < 1, `${name}: впереди на ${ahead.toFixed(1)} м`);
    assert.ok(q.every((x, i) => !i || x.s >= q[i - 1]!.s - 0.01), `${name}: пятится`);
    const end = q.at(-1)!; assert.ok(Math.abs(end.host - end.s) < 3, // до 0,26 с показа в прошлом и один шаг хоста
      `${name}: отстал на ${(end.host - end.s).toFixed(1)} м`);
  }
});

const refuse = (s: Sock): void => say(s, (w) => P.writeRefuse(w, { reason: 'hero_taken' }));
/** Хост отвечает, кто на местах. */
async function seats(list: string[] | null, f: () => Promise<void>): Promise<void> {
  const real = globalThis.fetch; globalThis.fetch = (async () => { if (!list) throw new Error('сети нет'); return { json: async () => ({ seats: list }) }; }) as unknown as typeof fetch;
  try { await f(); } finally { globalThis.fetch = real; }
}
const settle = (): Promise<void> => new Promise((ok) => setTimeout(ok, 5));
test('половину билета заняли из-под руки: один раз пересаживаемся сами, потом решает человек', async () => {
  for (const [list, moved] of [[['Леся', ''], true], [['Леся', 'Тарас'], false], [null, false]] as const) await seats(list as string[] | null, async () => {
    const c = new NetClient('ws://x/'); c.connect({ name: 'Один', hero: 0 }); const s = Sock.all.at(-1)!; s.onopen!(); refuse(s); await settle();
    if (!moved) { assert.equal(c.state.link, 'refused'); assert.equal(c.state.reason, 'hero_taken'); assert.equal(Sock.all.at(-1), s); c.close(); return; }
    const n = Sock.all.at(-1)!; assert.notEqual(n, s); n.onopen!(); assert.equal(P.readHello(n.got(P.CTag.Hello)[0]!, P.newHello()).hero, 1);
    refuse(n); await settle(); assert.equal(c.state.link, 'refused', 'второй раз не прыгает'); assert.equal(Sock.all.at(-1), n); c.close();
  });
});
test('пересадили — билет помнит новое место, но только когда хост пустил', async () => {
  const mem = new Map([['kin.me', '{"name":"Один","hero":0,"lang":"uk"}']]), g = globalThis as { localStorage?: unknown }, real = Object.getOwnPropertyDescriptor(g, 'localStorage'), me = () => JSON.parse(mem.get('kin.me')!) as unknown;
  Object.defineProperty(g, 'localStorage', { configurable: true, value: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v); } } });
  const c = new NetClient('ws://x/');
  try {
    await seats(['Леся', ''], async () => {
      c.connect({ name: 'Один', hero: 0 }); const s = Sock.all.at(-1)!; s.onopen!(); refuse(s); await settle(); assert.deepEqual(me(), { name: 'Один', hero: 0, lang: 'uk' });
      const n = Sock.all.at(-1)!; n.onopen!(); welcome(n, 'ключ'); assert.deepEqual(me(), { name: 'Один', hero: 1, lang: 'uk' }); assert.equal(mem.get('karpaty.token1'), 'ключ'); assert.equal(mem.has('karpaty.token0'), false);
    });
    mem.delete('kin.me'); enter().c.close(); assert.equal(mem.has('kin.me'), false); // проверки без билета его не заводят
  } finally { c.close(); if (real) Object.defineProperty(g, 'localStorage', real); else delete g.localStorage; }
});
test('у кого есть ключ от места, тот на чужое не садится', async () => {
  await seats(['Леся', ''], async () => { const { c } = enter(), n = again(c); refuse(n); await settle(); assert.equal(c.state.link, 'refused'); assert.equal(Sock.all.at(-1), n); c.close(); });
});
test('что на ком действует: приходит разницей, новое существо под старым номером начинает с нуля', () => {
  const { c, s } = enter(); snap(s, 1, 0, true); const e = () => c.state.entities.get(7)!; assert.equal(e().fx, 0);
  const d = P.newEnt(); d.id = 7; d.has = P.EntHas.fx; d.fx = 103; say(s, (w) => P.writeSnap(w, { ...P.newSnap(), tick: 2, ents: [d], entsN: 1 })); assert.equal(e().fx, 103);
  snap(s, 3, 1, false); assert.equal(e().fx, 103); snap(s, 4, 0, true); assert.equal(e().fx, 0); c.close();
});
test('перезарядка убывает сама и стоит вместе с миром', () => {
  const { c, s } = enter(), me = (cool: number) => say(s, (w) => P.writeMe(w, { self: { ...P.newSelf(), cool, coolMax: 300 } })), at = performance.now(); me(300);
  c.update(at); for (let i = 1; i <= 20; i++) c.update(at + i * 50); assert.ok(Math.abs(c.state.self.cool - 290) < 0.01, `${c.state.self.cool}`); assert.equal(c.state.self.coolMax, 300);
  say(s, (w) => P.writeState(w, { world: { ...P.newWorld(), chapter: 1, paused: true } })); c.update(at + 1100); assert.ok(Math.abs(c.state.self.cool - 290) < 0.01);
  say(s, (w) => P.writeState(w, { world: { ...P.newWorld(), chapter: 1 } })); me(1); for (let i = 1; i <= 20; i++) c.update(at + 1100 + i * 50); assert.equal(c.state.self.cool, 0); c.close();
});
