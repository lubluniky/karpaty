import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// Человек делает только то, на что есть кнопка. Боты правил шлют просьбы серверу мимо неё и такой тупик не видят.
interface Step { do: string; what?: string; item?: string; build?: string }
const root = new URL('../../../', import.meta.url), json = <T>(f: string): T => JSON.parse(readFileSync(new URL(f, root), 'utf8')) as T, src = readFileSync(new URL('./action.ts', import.meta.url), 'utf8');
const pick = (line: string): Record<string, string> => Object.fromEntries([...new RegExp(`const ${line}: [^=]*= \\{(.*)\\};`).exec(src)![1]!.matchAll(/(\w+): '?([\w.]+)'?/g)].map((m) => [m[1]!, m[2]!]));
const DEED = pick('DEED'), SIZE = pick('SIZE'), items = json<Record<string, unknown>>('data/items.json'), objects = json<Record<string, { gives?: string; act?: string }>>('data/objects.json'), builds = json<Record<string, { on?: string }>>('data/builds.json');
const recipes = json<Record<string, { item?: string; near?: string }>>('data/recipes.json');
const words = ['uk', 'ru'].map((l) => Object.assign({}, ...readdirSync(new URL(`data/i18n/${l}/`, root)).map((f) => json(`data/i18n/${l}/${f}`))) as Record<string, string>);
/** Подписи, которые key() собирает не из имени действия. */
const KEYS: Record<string, string[]> = { door: ['act.door.open', 'act.door.close'], brake: ['act.brake', 'act.brake.off'], throttle: ['act.throttle', 'act.throttle.off'], plank: ['act.plank', 'act.mend', 'act.nailgun'], crank: ['act.crank', 'act.fit'] };
/** Что умеет кнопка верстака: client/src/game/bench.ts. */
const BENCH = new Set(['plank', 'crank', 'nailgun']);

/** Событие главы говорит только «случилось». Чем человек его делает: «вещь» — кнопкой, «+имя» — поднять, «*имя» — разобрать то, что стоит в мире, «~» — глазами или ногами, кнопка не нужна. */
const EVENTS: Record<string, string[]> = {
  'ch3.mirror': ['~'], 'ch3.taken': ['+spare_lamp'], 'ch3.lamp': ['lamp'], 'ch3.pass': ['bench', '+ticket_left', '+ticket_right'],
  'ch2.stub': ['+crank_broken'], 'ch2.iron': ['*scrap'], 'ch2.crank': ['workbench'], 'ch2.fitted': ['winch'], 'ch2.gate': ['winch'],
  'ch4.warned': ['~'], 'ch4.stopped': ['brake'], 'ch4.switched': ['lever'], 'ch4.stocked': ['firebox', 'woodbox', 'watertower'], 'ch4.left': ['throttle'], 'ch4.away': ['firebox'],
  'ch5.glass': ['~'], 'ch5.road': ['~'], 'ch5.offer': ['~'], 'ch5.check': ['+ticket_left', '+ticket_right'], 'ch5.pairs': ['~'], 'ch5.arrive': ['~'], 'ch5.out': ['~'],
};

const button = (name: string): string[] => {
  const d = name === 'window' ? 'build' : DEED[name], no: string[] = []; if (!d) return [`${name}: в DEED нет действия, кнопка не появится`];
  if (!SIZE[name]) no.push(`${name}: нет в SIZE`); for (const k of (name === 'place1' ? ['act.tag'] : KEYS[d]) ?? [`act.${d}`]) for (const w of words) if (!w[k]) no.push(`${name}: нет слова ${k}`); return no;
};
const lift = (name: string): string[] => name in items ? words.some((w) => !w[`item.${name}`]) ? [`${name}: нет слова item.${name}`] : [] : [`${name}: такой вещи нет в items.json`];
const world = (name: string): string[] => { const o = objects[name]; if (!o) return [`${name}: такого нет в objects.json`]; const k = `act.${o.act === 'pick' ? 'gather' : o.act}`; return words.some((w) => !w[k]) ? [`${name}: нет слова ${k}`] : []; };
const holes = (ch: string, s: Step): string[] => {
  switch (s.do) {
    case 'use': return button(s.what!);
    case 'take': return s.what === 'ticket' ? [...lift('ticket_left'), ...lift('ticket_right')] : lift((s.item ?? s.what)!);
    case 'stoke': return button('firebox');
    case 'clear': return button('fallen_tree');
    case 'gather': return Object.values(objects).some((o) => o.gives === s.item) ? [] : [`${s.item}: в мире его не с чего взять`];
    case 'build': return builds[s.build!]?.on === 'window' ? button('window') : [`${s.build}: строить умеем только на окнах`];
    case 'craft': { const r = Object.entries(recipes).find(([k, v]) => k === s.item || v.item === s.item); return !r ? [`${s.item}: нет рецепта`] : BENCH.has(r[0]) ? button(r[1].near!) : [`${s.item}: кнопка верстака этого не делает`]; }
    case 'event': return EVENTS[`${ch}.${s.what}`]?.flatMap((n) => n === '~' ? [] : n[0] === '+' ? lift(n.slice(1)) : n[0] === '*' ? world(n.slice(1)) : button(n)) ?? [`событие ${s.what}: впиши в EVENTS, чем человек его делает`];
    default: return []; // reach, aboard, pressure, hold_up: ногами, временем и билетом
  }
};

/** Вещи, которым сервер отвечает на руку: записки, личные места, то, на что смотрят. Задание их не просит, но без кнопки их никто не прочтёт. */
const notes = json<{ notes: { id: string; point: string; chapter: number }[]; looks: { at: string }[]; places: { chapter: number; point: string }[] }>('data/dialogs/notes.json');
const speaks = (n: number, id: string): boolean => notes.notes.some((x) => x.chapter === n && (x.id === id || x.point === id)) || notes.places.some((x) => x.chapter === n && x.point === id) || notes.looks.some((x) => x.at === id);

for (const f of readdirSync(new URL('data/chapters/', root)).filter((x) => /^ch\d+\.json$/.test(x)).sort()) {
  const ch = f.slice(0, -5), c = json<{ draft?: boolean; quests?: { id: string; steps: Step[] }[]; props?: { id: string; type: string }[] }>(`data/chapters/${f}`);
  const no = [...new Set((c.quests ?? []).flatMap((q) => q.steps.flatMap((s, i) => holes(ch, s).map((x) => `${ch}.${q.id}.${i}: ${x}`))).concat((c.props ?? []).filter((p) => speaks(Number(ch.slice(2)), p.id)).flatMap((p) => button(p.type).map((x) => `${ch}, вещь ${p.id}: ${x}`))))];
  // Черновик закрыт от игроков: дыры видно в выводе, но чужие слияния они не держат. Снял draft — тест строгий.
  test(`${ch}: на всё, что просит задание или отвечает, есть кнопка`, { todo: c.draft && no.length ? 'глава ещё черновик' : false }, () => assert.deepEqual(no, []));
}
