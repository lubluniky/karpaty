/** Настоящий экран игры на крошечном DOM: что человек читает под целью и на листке щита, когда рядом меняется дело, а шаг задания тот же. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { Anim, Kind } from '../net/proto.gen.ts';
import type { Net } from '../net/types.ts';

const data = new URL('../../../data/', import.meta.url).href, read = (p: string) => readFileSync(new URL(p, data), 'utf8'), glob = (m: Record<string, string>) => `({${Object.entries(m).map(([k, v]) => `${JSON.stringify(k)}: ${v}`).join(',')}})`;
const words = Object.fromEntries(['uk', 'ru'].flatMap((l) => readdirSync(new URL(`i18n/${l}/`, data)).filter((f) => f.endsWith('.json')).map((f) => [`/i18n/${l}/${f}`, read(`i18n/${l}/${f}`)])));
registerHooks({ // @data и import.meta.glob знает только сборщик
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => {
    if (u.startsWith(data)) return { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true }; if (!/\/client\/src\/.*\.ts$/.test(u) || u.endsWith('.test.ts')) return next(u, c);
    const src = readFileSync(new URL(u), 'utf8').replace(/import\.meta\.glob(<.*?>>)?\([^)]*\)/, () => (u.endsWith('/i18n.ts') ? glob(words) : '({})')); return { format: 'module', source: stripTypeScriptTypes(src, { mode: 'transform' }), shortCircuit: true };
  },
});
class Node {
  kids: Node[] = []; className = ''; hidden = false; own = ''; dataset: Record<string, string> = {}; offsetWidth = 0; offsetHeight = 0; parentElement: Node | null = null; type = ''; onclick: unknown = null; innerHTML = '';
  style = { setProperty() { /* вида нет */ } }; content = { get firstElementChild() { return new Node(); } };
  classList = { add: (c: string) => this.classList.toggle(c, true), remove: (c: string) => this.classList.toggle(c, false), contains: (c: string) => this.className.split(' ').includes(c), toggle: (c: string, on?: boolean) => { const has = this.classList.contains(c), v = on ?? !has; if (v !== has) this.className = v ? `${this.className} ${c}`.trim() : this.className.split(' ').filter((x) => x !== c).join(' '); return v; } };
  get textContent(): string { return this.own + this.kids.map((k) => k.textContent).join(''); } set textContent(v: string) { this.own = v; this.kids = []; }
  append(...k: (Node | string)[]) { for (const x of k) if (typeof x === 'string') this.own += x; else { x.parentElement = this; this.kids.push(x); } }
  replaceChildren(...k: Node[]) { this.kids = []; this.append(...k); } setAttribute() { /* не нужно */ } addEventListener() { /* не нужно */ } remove() { /* не нужно */ } querySelector() { return new Node(); } getBoundingClientRect() { return { left: 0, top: 0, right: 1194, bottom: 834, width: 1194, height: 834 }; }
  find(c: string): Node { const go = (n: Node): Node | undefined => n.className.split(' ').includes(c) ? n : n.kids.map(go).find(Boolean); return go(this) ?? assert.fail(`нет .${c}`); }
}
const sized: (() => void)[] = [];
Object.assign(globalThis, { document: { createElement: () => new Node(), documentElement: new Node() }, innerWidth: 1194, innerHeight: 834, ResizeObserver: class { constructor(f: () => void) { sized.push(f); } observe() { /* зовут сами */ } } });
const { createHud } = await import('./hud.ts'), { bagPage } = await import('./bag.ts');

type Ent = { id: number; kind: number; typeName: string; frame: number; state: number; anim: number; wx: number; wz: number; wy: number; x: number; y: number; z: number; yaw: number };
const ent = (id: number, kind: number, typeName: string, o: Partial<Ent> = {}): Ent => ({ id, kind, typeName, frame: 2, state: 0, anim: 0, wx: 0, wy: 1, wz: 0, x: 0, y: 1, z: 0, yaw: 0, ...o });
function stage(quest: string, step: number) {
  const entities = new Map([ent(1, Kind.player, 'hero'), ent(2, Kind.player, 'hero', { wx: 1 }), ent(3, Kind.build, 'workbench', { wx: 1 }), ent(4, Kind.build, 'brake', { frame: 1 })].map((e) => [e.id, e])), items = ['', 'wood', 'plank', 'nails'];
  const state = { me: 1, chapter: 1, entities, frames: [0, 11, 0, -11].map((z) => ({ x: 0, y: 0, z, yaw: 0, pitch: 0 })), items, recipes: ['plank'], types: [], world: { next: 0 }, train: { s: 1400, v: 9, brake: 0, throttle: 0 }, self: { hp: 100, hpMax: 100, stamina: 100, held: 0, slots: [] as { item: number; n: number }[] }, quests: [{ id: quest, step, n: 0, need: 1, done: false }], mates: [{ id: 1, name: 'Я', hero: 0, fig: 0, who: 1, online: true }, { id: 2, name: 'Леся', hero: 1, fig: 1, who: 5, online: true }] };
  const root = new Node(), hud = createHud(root as unknown as Element, { state, act() { /* сервера нет */ }, on: () => () => undefined } as unknown as Net), run = (sec: number) => { for (let i = 0; i < sec * 20; i++) hud.update(0.05); };
  return { state, hud, run, root, title: () => root.find('quest').kids[0]!.textContent, hint: () => root.find('quest').kids[2]!.textContent, card: () => root.find('card'), mark: (c: string) => root.find(c).className.split(' ').includes('on'), quest: () => root.find('quest'), note: () => root.find('note') };
}
const ROOF = 'Стукають згори: другий на дах', GUEST = 16;

test('на крышу зовём, только пока наверху чужой', () => {
  const s = stage('ch1.ride', 0), e = ent(9, Kind.monster, 'passenger', { state: GUEST });
  s.run(20); assert.equal(s.hint(), '', 'никого нет: подсказки нет и через 20 секунд дороги');
  s.state.entities.set(9, e); s.run(0.1); assert.ok(s.hint().includes(ROOF), 'пришёл — слова сразу'); s.run(60); assert.ok(s.hint().includes(ROOF), 'он ещё там');
  e.state = 8; s.run(0.1); assert.equal(s.hint(), '', 'слез и висит на окне'); e.state = GUEST; e.anim = Anim.die; s.run(0.1); assert.equal(s.hint(), '', 'выцветает');
  e.anim = 0; e.typeName = 'mavka'; s.run(0.1); assert.equal(s.hint(), '', 'двойника подсказка не выдаёт'); e.typeName = 'passenger'; s.state.entities.get(2)!.state = 2; s.run(0.1); assert.equal(s.hint(), '', 'друг лежит: сперва поднять'); assert.equal(s.title(), 'Не зупиняйтеся');
});
test('рычаг тормоза повёрнут: ждём остановки, метки и подсказки нет; отпустили — всё вернулось', () => {
  const s = stage('ch1.ride', 1), out = { x: 0, y: 0, z: 0 }; s.run(1); assert.equal(s.title(), 'Гальмуйте! Колію перекрито'); assert.equal(s.hint(), 'Гальмо паровоза в кабіні'); assert.ok(s.hud.goal(out, {}));
  s.state.train.brake = 100; s.run(0.1); assert.equal(s.title(), 'Гальмуємо. Дочекайтеся зупинки'); assert.equal(s.hint(), ''); assert.ok(!s.hud.goal(out, {}), 'метка погасла');
  s.state.train.brake = 0; s.run(0.1); assert.equal(s.title(), 'Гальмуйте! Колію перекрито'); assert.equal(s.hint(), 'Гальмо паровоза в кабіні'); assert.ok(s.hud.goal(out, {}));
});
test('щит: не хватает вещи — листок говорит, что её может дать друг', () => {
  const s = stage('ch1.windows', 2), asks = () => s.card().classList.contains('ask') && s.card().textContent.includes('може дати друг'); s.state.self.slots = [{ item: 2, n: 2 }]; s.run(0.5); assert.ok(s.card().classList.contains('on')); assert.ok(asks(), 'доски есть, гвоздей нет');
  s.state.self.slots = [{ item: 1, n: 3 }, { item: 3, n: 4 }]; s.run(0.5); assert.ok(!asks() && s.card().classList.contains('can'), 'гвозди есть, доски напилит сам');
  s.state.self.slots = [{ item: 2, n: 2 }, { item: 3, n: 4 }]; s.run(0.5); assert.ok(!asks(), 'всё есть'); s.state.self.slots = [{ item: 3, n: 4 }]; s.run(0.5); assert.ok(asks(), 'нет ни досок, ни дров'); s.state.mates[1]!.online = false; s.run(0.5); assert.ok(!asks(), 'друга нет в игре');
});
test('красный фонарь: рычаг повёрнут — ждём остановки, как у завала', () => {
  const s = stage('ch4.brake', 0), out = { x: 0, y: 0, z: 0 }; s.run(1); assert.ok(s.title().startsWith('Червоний ліхтар! Загальмуй')); assert.ok(s.hud.goal(out, {}));
  s.state.train.brake = 100; s.run(0.1); assert.equal(s.title(), 'Гальмуємо. Дочекайтеся зупинки'); s.run(20); assert.equal(s.hint(), ''); assert.ok(!s.hud.goal(out, {}), 'метка погасла');
  s.state.train.brake = 0; s.run(0.1); assert.ok(s.title().startsWith('Червоний ліхтар!')); assert.ok(s.hud.goal(out, {}));
});
test('встали, не доехав до завала: ждать остановки не просим, у завала слова не мелькают', () => {
  const s = stage('ch1.ride', 1), at = (JSON.parse(read('chapters/ch1.json')) as { track: { stops: { id: string; s: number }[] } }).track.stops.find((x) => x.id === 'fallen')!.s - 25;
  Object.assign(s.state.train, { brake: 100, v: 2, s: at - 100 }); s.run(0.1); assert.equal(s.title(), 'Гальмуємо. Дочекайтеся зупинки');
  s.state.train.v = 0; s.run(0.1); assert.equal(s.title(), 'Не зупиняйтеся'); assert.equal(s.hint(), ''); s.state.train.s = at - 1; s.run(0.1); assert.equal(s.title(), 'Не зупиняйтеся'); s.state.train.s = at + 1; s.run(0.1); assert.equal(s.title(), 'Гальмуємо. Дочекайтеся зупинки');
});
test('сумка: чего не сделать самому, может дать друг — один раз, под первым таким рецептом', () => {
  const s = stage('ch1.windows', 2), body = new Node(), draw = bagPage(body as unknown as Element, { net: { state: s.state } as unknown as Net, close() { /* нечего */ }, build() { /* нечего */ } }, () => null);
  Object.assign(s.state, { recipes: ['shutter', 'plank', 'bandage'], items: ['', 'wood', 'plank', 'nails', 'cloth'] });
  const says = (...slots: { item: number; n: number }[]) => { s.state.self.slots = slots; draw(); return body.find('recipes').kids.map((r) => r.textContent.includes('може дати друг')); };
  assert.deepEqual(says({ item: 2, n: 2 }), [true, false, false], 'доски есть, гвоздей нет'); assert.deepEqual(says({ item: 1, n: 1 }, { item: 3, n: 4 }), [false, false, true], 'доски напилит сам, ткани нет');
  assert.deepEqual(says({ item: 1, n: 1 }, { item: 2, n: 2 }, { item: 3, n: 4 }, { item: 4, n: 2 }), [false, false, false], 'всего хватает'); s.state.mates[1]!.online = false; assert.deepEqual(says(), [false, false, false], 'друга нет в игре');
});
test('чёрный экран «03:33»: видно только голос, а цель выходит после пробуждения и лёжа остаётся', () => {
  const css = readFileSync(new URL('./style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  /** Прячет ли style.css часть экрана (.quest, .radio), пока на .hud стоит state. */
  const hides = (state: string, part: string): boolean => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].some(([, who, what]) => /opacity:0!important/.test(what!) && [...who!.matchAll(/\.hud\.(\w+)>:not\(([^)]*)\)/g)].some(([, on, but]) => on === state && !but!.split(',').includes(`.${part}`)));
  assert.ok(hides('dawn', 'quest'), 'экран чёрный: цели нет'); assert.ok(!hides('dawn', 'radio'), 'голос слышно и видно'); assert.ok(!hides('down', 'quest'), 'лежачий цель видит, как раньше');
  const s = stage('ch1.ride', 0); s.run(8); s.hud.woke(); s.run(0.1); assert.ok(s.quest().classList.contains('on') && s.quest().classList.contains('calm'), 'очнулись: цель на месте, но бледная'); assert.equal(s.title(), 'Не зупиняйтеся');
});
test('подсказка про билет у двери ждёт чужую подсказку и считается показанной, только когда её показали', () => {
  const s = stage('ch1.ride', 0), TICKET = 'Квиток завжди під рукою', door = () => { s.hud.action({ key: 'act.door.open', icon: 'use', progress: 0 } as Parameters<typeof s.hud.action>[0]); s.run(0.05); };
  s.state.items.push('ticket_left'); s.state.self.slots = [{ item: s.state.items.indexOf('ticket_left'), n: 1 }]; s.run(0.5); assert.ok(s.hud.aids.hasTicket);
  s.hud.toast('fail.signal'); const night = s.note().textContent; assert.ok(night && !night.includes(TICKET)); door(); assert.equal(s.note().textContent, night, 'встреча на экране: билет её не затирает'); assert.ok(s.note().classList.contains('on'));
  s.run(12); assert.ok(!s.note().classList.contains('on')); s.hud.say('lad', 'ui.woke', 4); door(); assert.ok(!s.note().classList.contains('on'), 'говорят — ждём'); s.run(5);
  door(); assert.ok(s.note().classList.contains('on') && s.note().textContent.includes(TICKET), 'экран свободен: подсказка вышла'); s.run(12); door(); assert.ok(!s.note().classList.contains('on'), 'второй раз не говорим');
});
test('строка ночной встречи висит не меньше четырёх секунд: обычная подсказка ждёт, отказ сразу, и встреча возвращается', () => {
  const s = stage('ch1.ride', 0), on = () => s.note().classList.contains('on') ? s.note().textContent : ''; s.run(1); s.hud.toast('hint.night_cache'); const won = on(); assert.ok(won);
  s.hud.toast('hint.closer'); s.hud.toast('msg.water'); s.run(4); assert.equal(on(), won, 'через 4 секунды итог ещё на экране'); const seen: string[] = []; for (let i = 0; i < 300; i++) { s.run(0.05); const w = on(); if (w && w !== seen.at(-1)) seen.push(w); } assert.equal(seen.length, 3, seen.join(' | ')); assert.equal(seen[0], won); assert.equal(seen[2], 'Води додалося', 'потом подсказки по одной'); assert.equal(on(), '');
  s.hud.toast('hint.night_home'); const task = on(); s.run(0.5); s.hud.toast('hint.night_glass'); assert.notEqual(on(), task, 'итог сменяет задание сразу'); const glass = on(); s.run(1);
  s.hud.toast('fail.signal'); assert.notEqual(on(), glass, 'отказ нужен сразу'); assert.ok(on()); s.run(8); assert.equal(on(), glass, 'и встреча вернулась'); s.run(8); assert.equal(on(), '');
});
test('сумка открыта, а друг отошёл: «Дати» гаснет, подошёл — загорается', () => {
  const s = stage('ch1.windows', 2), body = new Node(), draw = bagPage(body as unknown as Element, { net: { state: s.state } as unknown as Net, close() { /* нечего */ }, build() { /* нечего */ } }, () => null);
  Object.assign(s.state, { recipes: [], items: ['', 'wood'] }); s.state.self.slots = [{ item: 1, n: 3 }]; draw(); (body.find('cells').kids[0]!.onclick as () => void)();
  const me = s.state.entities.get(s.state.me)!, pal = s.state.entities.get(s.state.mates[1]!.id)!, at = (d: number) => { pal.wx = me.wx + d; pal.wz = me.wz; const was = draw.stale(); if (was) draw(); return [was, body.find('acts').kids.some((b) => b.textContent.startsWith('Дати'))]; };
  at(9); assert.deepEqual(at(2), [true, true]); assert.deepEqual(at(2.7), [false, true], 'зря не перерисовываем'); assert.deepEqual(at(2.85), [true, false], 'сервер берёт с 3 м, запас на его шаг'); assert.deepEqual(at(5), [false, false]);
});
test('друг лежит: метка у ног уступает словам «Тримай, щоб підняти» и возвращается, когда кнопка о другом', () => {
  const s = stage('ch1.ride', 0), on = (k: string | null, progress = 0): boolean => { s.hud.action(k ? { icon: 'revive', key: k, progress } as unknown as Parameters<typeof s.hud.action>[0] : null); s.hud.marker('mate', 400, 300, true); s.run(0.1); return s.mark('mate'); };
  s.state.entities.get(2)!.state = 2; assert.ok(on(null)); assert.ok(on('act.attack'), 'поднять нельзя, а где он — видно'); for (const p of [0, 0.5, 0.95]) assert.ok(!on('act.revive', p), `держат, ${p}`); assert.ok(on('act.sit')); assert.ok(on(null), 'отошёл'); s.state.entities.get(2)!.state = 0; assert.ok(!on(null), 'встал');
});
test('телефон: метка лежащего и метка цели не ложатся ни на «Чекаємо», ни на «Відбитись»', () => {
  const W = 912, H = 420, wide = { innerWidth, innerHeight }; Object.assign(globalThis, { innerWidth: W, innerHeight: H });
  try {
    const s = stage('ch1.ride', 0), safe = s.root.find('safe'), box = { left: 16, top: 12, right: W - 16, bottom: H - 12, width: W - 32, height: H - 24 }; safe.getBoundingClientRect = () => box; sized.at(-1)!(); s.root.find('mate').kids.forEach((k) => { k.offsetWidth = 124; });
    // строка .wait: на 64 ниже середины, 17 px; подпись «Відбитись» левее кнопки: 18 + 100 + 68 + 8 от края и 47 своих, 13 px
    const wait = { x: W / 2 - 66, y: H / 2 + 64, w: 132, h: 22 }, hit = { x: W - 241, y: H - 85, w: 47, h: 15 }, over = (a: typeof wait, b: typeof wait) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    s.state.entities.get(2)!.state = 2; const bad: string[] = [];
    for (const waits of [false, true]) { s.run(0.1); const turn = (): void => { if (waits) s.hud.toast('hint.mate_turn'); }; for (const word of [null, 'act.attack', 'act.door.open']) { s.hud.action(word ? { icon: 'use', key: word, progress: 0 } as unknown as Parameters<typeof s.hud.action>[0] : null); turn(); s.run(0.1); assert.equal(s.mark('wait'), waits);
      for (const id of ['mate', 'goal'] as const) for (let x = -100; x <= W + 100; x += 24) { turn(); for (let y = -60; y <= H + 60; y += 12) { s.hud.marker('mate', id === 'mate' ? x : 80, id === 'mate' ? y : 90, true); s.hud.marker('goal', id === 'goal' ? x : 80, id === 'goal' ? y : 200, id === 'goal'); s.run(0.05);
        for (const m of s.hud.marks()) { if (waits && over(m, wait)) bad.push(`${id} на «Чекаємо»: ${x} ${y} ${word}`); if (over(m, hit)) bad.push(`${id} на «Відбитись»: ${x} ${y}`); if (m.y < 0 || m.y + m.h > H) bad.push(`${id} за краем: ${x} ${y}`); } } } } }
    assert.deepEqual([bad.length, ...bad.slice(0, 6)], [0]);
  } finally { Object.assign(globalThis, wide); }
});
