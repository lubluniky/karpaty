/** Шестеро попутчиков на слух: что звучит у каждой способности, связки и на экране выбора. Как это сыграть, знает index.ts, а здесь только «что, когда и откуда».
 *  Кто есть кто: 1 грелка, 2 манок, 3 бинт, 4 динамо, 5 ключ, 6 секундомер. */
export interface P3 { x: number; y: number; z: number }
/** a — у того из пары, чей номер меньше, b — у второго, at — где сработало (у манка — где свистнули), wood — из леса, число — метры по поезду от нас вперёд. */
export type From = 'a' | 'b' | 'at' | 'wood' | number;
/** [звук банка, громкость, через сколько секунд, откуда]. */
export type Beat = [id: string, gain: number, wait?: number, from?: From];

/** Способность: own — в своих руках, ближе и суше, со звуком самих рук; mate — у напарника, с его места. car и ground добавляются, смотря где стоит тот, кто нажал. */
export interface Ability { own: Beat[]; mate: Beat[]; car?: Beat[]; ground?: Beat[] }
export const ABILITY: Record<number, Ability> = {
  1: { own: [['cloth.move', 0.5], ['warmer', 1, 0.03]], mate: [['warmer', 1.1]] },
  // Лес отвечает с опозданием и из другой стороны. В вагоне отвечать некому, там манок просто короткий и близкий.
  2: { own: [['breath.push', 0.5], ['call', 0.9, 0.06]], mate: [['call', 1.1]], ground: [['call.far', 0.8, 0.75, 'wood'], ['call.far', 0.45, 1.5, 'wood']] },
  3: { own: [['gauze', 1], ['cloth.move', 0.6, 0.5]], mate: [['gauze', 1.15]] },
  4: { own: [['dynamo', 1]], mate: [['dynamo', 1.1]] },
  // Засовы идут вдоль вагона один за другим, от нас к дальнему концу и обратно.
  5: { own: [['key.turn', 1]], mate: [['key.turn', 1.1]], car: [['key.bolt', 1, 0.42, 1], ['key.bolt', 0.95, 0.66, -2], ['key.bolt', 0.9, 0.88, 3.5], ['key.bolt', 0.9, 1.08, -4.5]], ground: [['key.ring', 1, 0.05]] },
  6: { own: [['watch', 1]], mate: [['watch', 1.15]] },
};
/** Короткий голос вещи. Пока открыто окно ответа, он еле слышно повторяется, он же звучит под лучом на экране выбора. */
export const HUM: Record<number, string> = { 1: 'hum.warmer', 2: 'hum.call', 3: 'hum.gauze', 4: 'hum.dynamo', 5: 'hum.key', 6: 'hum.watch' };
export const WINDOW = 5;

export interface Pair { a: number; b: number; key: string; beats: Beat[] }
const P = (a: number, b: number, key: string, ...beats: Beat[]): Pair => ({ a, b, key, beats });
/** Связка: ответ мира. Вещь того, кто нажал первым, движок напоминает сам, вторая и так звучит в этот миг. */
export const PAIRS: Record<number, Pair> = {
  1: P(1, 2, 'trail', ['pair.trail', 1, 0.35, 'at']),
  2: P(1, 3, 'compress', ['pair.compress', 1, 0.3, 'a'], ['pair.compress', 0.9, 0.75, 'b']),
  3: P(1, 4, 'flash', ['pair.flash', 1, 0.15, 'a'], ['pair.flash', 0.9, 0.2, 'b']),
  4: P(1, 5, 'steam', ['pair.steam', 1, 0.2, 9], ['pair.steam', 1, 0.45, 0], ['pair.steam', 0.9, 0.7, -9]),
  5: P(1, 6, 'breath', ['pair.breath', 1, 0.4], ['pair.breath', 0.9, 3.2]),
  6: P(2, 3, 'echo', ['pair.echo', 1, 0.2, 'at']),
  7: P(2, 4, 'clearing', ['pair.clearing', 1, 0.3, 'at']),
  8: P(2, 5, 'line', ['key.ring', 0.7, 0.1, 'b'], ['pair.line', 1, 0.5, 'at']),
  9: P(2, 6, 'rhythm', ['pair.rhythm', 1, 0.4], ['pair.rhythm', 0.9, 2.4], ['pair.rhythm', 0.7, 4.4]),
  10: P(3, 4, 'lamp', ['pair.lamp', 1, 0.2, 'a'], ['pair.lamp', 0.9, 0.35, 'b']),
  11: P(3, 5, 'ward', ['pair.ward', 1, 0.25]),
  12: P(3, 6, 'pulse', ['pair.pulse', 1, 0.45]),
  13: P(4, 5, 'saloon', ['pair.saloon', 1, 0.25, 4], ['pair.saloon', 1, 0.45, 1.5], ['pair.saloon', 1, 0.63, -1.5], ['pair.saloon', 0.9, 0.8, -4]),
  14: P(4, 6, 'linger', ['pair.linger', 1, 0.5]),
  15: P(5, 6, 'bell', ['pair.bell', 1, 0.3]),
};
/** Вторая половина связок 1 и 6: сервер сам говорит, когда. Крышка вспыхнула там, где свистели; манок свистнул оттуда ещё раз, без нас. */
export const BURST: Beat[] = [['warmer', 1.2], ['fire.flare', 1, 0.05]];
export const ECHO: Beat[] = [['call.far', 1.6]];
/** Вещь не отозвалась: пальцы нашли её и отпустили. */
export const DENY: Beat[] = [['cloth.move', 0.7], ['buckle', 0.5, 0.06]];
/** Защита сработала: бинт (3), удержанное окно (5), уход от удара (6), второй пульс (12, он же 112). */
export const HELD: Record<number, Beat[]> = { 3: [['held.gauze', 1]], 5: [['held.window', 1]], 6: [['held.dodge', 1]], 12: [['held.pulse', 1]], 112: [['held.pulse', 1]] };
/** Перезарядка кончилась: пряжка, тихо и один раз. */
export const COOL: Beat = ['buckle', 1];

/** Экран выбора. light — луч нашёл человека, take — взял его, busy — уже занят вторым, back — передумал, ride — поехали: лампа гаснет, вагон дёргается, пошли колёса. */
export type ChooseStep = 'open' | 'light' | 'take' | 'busy' | 'back' | 'ride' | 'close';
export const CHOOSE: Record<'light' | 'take' | 'busy' | 'back' | 'ride', Beat[]> = {
  light: [['light.click', 1]], take: [['buckle', 2], ['cloth.move', 1.2, 0.08]], busy: [['cloth.move', 0.9], ['ui.no', 0.8, 0.05]], back: [['cloth.move', 0.8], ['light.click', 0.5, 0.2]],
  ride: [['lamp.flicker', 1.3], ['choose.dark', 1, 0.72], ['train.couple', 0.8, 1.1], ['wood.hit', 0.5, 1.16], ['train.joint.in', 0.5, 2.4], ['train.joint.in', 0.5, 2.62], ['train.joint.in', 0.6, 3.6], ['train.joint.in', 0.6, 3.8], ['train.joint.in', 0.7, 4.6], ['train.joint.in', 0.7, 4.77]],
};
/** Где шестеро сидят на экране, −1 слева … 1 справа, если экран не сказал точнее. */
export const SEAT: Record<number, number> = { 1: -0.85, 2: -0.5, 3: -0.17, 4: 0.17, 5: 0.5, 6: 0.85 };
export const RIDE = 5.5;

/** Чем дышит каждый: скорость ленты. */
export const BREATH: Record<number, number> = { 0: 1, 1: 0.84, 2: 0.9, 3: 1.08, 4: 0.96, 5: 1.02, 6: 1.12 };
/** Слабость слышна дыханием: Остап выдыхается на бегу, Назар долго отдыхает в вагоне, Орися на земле. up — как быстро устаёт, down — как быстро отдыхает. */
export function weak(who: number, inside: boolean): { up: number; down: number } { return { up: who === 1 ? 1.4 : 1, down: who === 2 && inside || who === 5 && !inside ? 0.55 : 1 }; }

/** Что нужно держать в памяти: общее и вещи тех, кто едет. На экране выбора — его собственное. */
export function groups(mine: number, mate: number, choosing: boolean): string[] { const g = ['hero', 'pair', 'night']; for (const w of [mine, mate]) if (ABILITY[w] && !g.includes(`h${w}`)) g.push(`h${w}`); if (choosing) g.push('choose'); return g; }

/** Ночные вещи (Fx): что звучит, пока сервер держит Fx. every — через сколько повторить, 0 — один раз; even — без разброса; hold — петля, пока держат; rail — на стыках вместе с колёсами, на стоянке сама. */
export interface Night { beats: Beat[]; every: number; even?: boolean; hold?: string; rail?: boolean }
const once = (...beats: Beat[]): Night => ({ beats, every: 0 }), each = (every: number, ...beats: Beat[]): Night => ({ beats, every });
export const NIGHT: Record<number, Night> = {
  1: once(['night.good', 1]), // получилось, на всё один
  20: each(2.6, ['night.rattle', 1]), 21: each(3.4, ['night.chest', 1]), 22: each(3.1, ['night.chest', 0.5], ['night.rattle', 1.3, 0.02]),
  23: each(2.9, ['night.nail', 1]), 24: each(1.7, ['night.thin', 1]), 25: once(['night.chest', 1.2], ['wood.hit', 0.5, 0.02]),
  26: each(1.9, ['night.spark', 1]), 27: once(['pair.saloon', 0.8]), 28: once(['cloth.move', 1.4]),
  30: { ...each(2.4, ['night.lamp', 1.35]), even: true }, // две лампы отвечают друг другу: сдвиг даёт тот, кто зовёт, поэтому ровно
  31: each(3, ['night.fog', 1.6]),
  32: each(3.2, ['night.spark', 1.4], ['step.gravel', 0.5, 0.12], ['step.gravel', 0.4, 0.32], ['step.gravel', 0.25, 0.5]), 33: each(2.8, ['night.tray', 1]), 34: each(3.6, ['night.draft', 1]),
  35: each(3, ['night.spring', 0.8], ['night.spring', 0.6, 0.42]), 36: each(3.3, ['key.ring', 0.4]), 37: each(3.4, ['wood.hit', 0.5], ['wood.hit', 0.5, 0.2], ['wood.hit', 0.35, 0.8]),
  38: each(3.4, ['night.bench', 1.35]), 39: each(3, ['night.spark', 0.6], ['night.lamp', 1.2, 0.12]),
  50: once(['fire.flare', 1.2]), 51: once(['wood.hit', 0.8], ['wood.hit', 0.75, 0.24]), 52: once(['wood.break', 0.2], ['night.spark', 1.6, 0.03]), 53: once(['night.spring', 1.2]),
  54: once(['night.ratchet', 1]), 55: once(['night.toot', 1]), 56: once(['key.ring', 1]), 57: once(['pair.steam', 0.7]),
  60: each(2.6, ['night.buzz', 1.5]), 61: each(2.9, ['night.frost', 1]), 62: { ...each(3, ['wood.hit', 0.6], ['wood.hit', 0.5, 0.2]), rail: true },
  78: each(4.8, ['night.spark', 0.7], ['step.gravel', 0.25, 0.12], ['step.gravel', 0.18, 0.32]), // схему осветили: те же искры и уголь, но тише и реже
};
/** Сундуки, по восемь мест: 40–47 крышка приоткрыта, 70–77 её держат светом. В мастерской (frame 3) они железные. */
const LID = each(3.4, ['night.lid', 1]), IRON = each(3.4, ['night.iron', 1]), KEPT: Night = { beats: [['night.catch', 1]], every: 0, hold: 'night.hold' };
export function night(fx: number, frame = 0): Night | undefined { return fx >= 40 && fx <= 47 ? (frame === 3 ? IRON : LID) : fx >= 70 && fx <= 77 ? KEPT : NIGHT[fx]; }
