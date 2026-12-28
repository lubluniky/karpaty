// Сделано protogen из proto/karpaty.txt. Руками не править.
import type { R, W } from './codec.ts';

export const VERSION = 5;

export const Kind = { none: 0, player: 1, monster: 2, build: 3, item: 4, prop: 5 } as const;
export type Kind = (typeof Kind)[keyof typeof Kind];
export const KindNames = ['none', 'player', 'monster', 'build', 'item', 'prop'] as const;

export const Phase = { stop: 0, depart: 1, ride: 2, arrive: 3 } as const;
export type Phase = (typeof Phase)[keyof typeof Phase];
export const PhaseNames = ['stop', 'depart', 'ride', 'arrive'] as const;

export const Weather = { clear: 0, fog: 1, rain: 2, snow: 3, storm: 4, wind: 5 } as const;
export type Weather = (typeof Weather)[keyof typeof Weather];
export const WeatherNames = ['clear', 'fog', 'rain', 'snow', 'storm', 'wind'] as const;

export const Anim = { idle: 0, walk: 1, run: 2, chop: 3, attack: 4, gather: 5, hit: 6, down: 7, revive: 8, warm: 9, dodge: 10, die: 11, special: 12, stunned: 13, sit: 14, cheer: 15, build: 16, crouch: 17, throw: 18, carry: 19, stare: 20, gallop: 21, climb: 22, hang: 23, bang: 24, crawl: 25, stoke: 26, pull: 27, aim: 28, shoot: 29, peek: 30, beckon: 31, point: 32, flee: 33, sleep: 34, wake: 35, talk: 36 } as const;
export type Anim = (typeof Anim)[keyof typeof Anim];
export const AnimNames = ['idle', 'walk', 'run', 'chop', 'attack', 'gather', 'hit', 'down', 'revive', 'warm', 'dodge', 'die', 'special', 'stunned', 'sit', 'cheer', 'build', 'crouch', 'throw', 'carry', 'stare', 'gallop', 'climb', 'hang', 'bang', 'crawl', 'stoke', 'pull', 'aim', 'shoot', 'peek', 'beckon', 'point', 'flee', 'sleep', 'wake', 'talk'] as const;

export const Do = { attack: 0, use: 1, pick: 2, work: 3, craft: 4, build: 5, demolish: 6, equip: 7, drop: 8, eat: 9, revive: 10, give: 11, talk: 12, light: 13, throttle: 14, brake: 15, stoke: 16, whistle: 17, door: 18, ready: 19, emote: 20, dodge: 21, move_item: 22, throw: 23, answer: 24, pause: 25, choose: 26, mode: 27, ability: 28 } as const;
export type Do = (typeof Do)[keyof typeof Do];
export const DoNames = ['attack', 'use', 'pick', 'work', 'craft', 'build', 'demolish', 'equip', 'drop', 'eat', 'revive', 'give', 'talk', 'light', 'throttle', 'brake', 'stoke', 'whistle', 'door', 'ready', 'emote', 'dodge', 'move_item', 'throw', 'answer', 'pause', 'choose', 'mode', 'ability'] as const;

export const What = { none: 0, hit: 1, miss: 2, die: 3, spawn: 4, vanish: 5, chop: 6, pry: 7, pick: 8, craft: 9, build: 10, broke: 11, door: 12, eat: 13, heal: 14, down: 15, revive: 16, scream: 17, whisper: 18, say: 19, radio: 20, toast: 21, sound: 22, quest: 23, chapter: 24, depart: 25, arrive: 26, whistle: 27, stoke: 28, steam: 29, bang: 30, climb: 31, board: 32, fall: 33, trap: 34, shake: 35, flicker: 36, click: 37, emote: 38, gift: 39, fail: 40, ability: 41, combo: 42 } as const;
export type What = (typeof What)[keyof typeof What];
export const WhatNames = ['none', 'hit', 'miss', 'die', 'spawn', 'vanish', 'chop', 'pry', 'pick', 'craft', 'build', 'broke', 'door', 'eat', 'heal', 'down', 'revive', 'scream', 'whisper', 'say', 'radio', 'toast', 'sound', 'quest', 'chapter', 'depart', 'arrive', 'whistle', 'stoke', 'steam', 'bang', 'climb', 'board', 'fall', 'trap', 'shake', 'flicker', 'click', 'emote', 'gift', 'fail', 'ability', 'combo'] as const;

/** Первый байт сообщения клиента. */
export const CTag = { Hello: 1, Move: 2, Act: 3, Ping: 4 } as const;

/** Первый байт сообщения сервера. */
export const STag = { Welcome: 1, Refuse: 2, Snap: 3, Events: 4, Objects: 5, State: 6, Me: 7, Quests: 8, Place: 9, Note: 10, Pong: 11, Roster: 12, Rail: 13 } as const;

export interface Vec { x: number; z: number }
export function newVec(): Vec { return { x: 0, z: 0 }; }
export function writeVec(w: W, m: Vec): void {
  w.far(m.x);
  w.far(m.z);
}
export function readVec(r: R, m: Vec): Vec {
  m.x = r.far();
  m.z = r.far();
  return m;
}

export interface Spot { frame: number; x: number; z: number; y: number }
export function newSpot(): Spot { return { frame: 0, x: 0, z: 0, y: 0 }; }
export function writeSpot(w: W, m: Spot): void {
  w.u8(m.frame);
  w.far(m.x);
  w.far(m.z);
  w.pos(m.y);
}
export function readSpot(r: R, m: Spot): Spot {
  m.frame = r.u8();
  m.x = r.far();
  m.z = r.far();
  m.y = r.pos();
  return m;
}

export interface Step { dx: number; dz: number }
export function newStep(): Step { return { dx: 0, dz: 0 }; }
export function writeStep(w: W, m: Step): void {
  w.i8(m.dx);
  w.i8(m.dz);
}
export function readStep(r: R, m: Step): Step {
  m.dx = r.i8();
  m.dz = r.i8();
  return m;
}

export interface Slot { item: number; n: number; wear: number }
export function newSlot(): Slot { return { item: 0, n: 0, wear: 0 }; }
export function writeSlot(w: W, m: Slot): void {
  w.u16(m.item);
  w.u16(m.n);
  w.u8(m.wear);
}
export function readSlot(r: R, m: Slot): Slot {
  m.item = r.u16();
  m.n = r.u16();
  m.wear = r.u8();
  return m;
}

export interface Born { kind: number; type: number; owner: number; r: number }
export function newBorn(): Born { return { kind: 0, type: 0, owner: 0, r: 0 }; }
export function writeBorn(w: W, m: Born): void {
  w.u8(m.kind);
  w.u16(m.type);
  w.u16(m.owner);
  w.u8(m.r);
}
export function readBorn(r: R, m: Born): Born {
  m.kind = r.u8();
  m.type = r.u16();
  m.owner = r.u16();
  m.r = r.u8();
  return m;
}

export const EntHas = { step: 1, yaw: 2, anim: 4, hp: 8, at: 16, state: 32, value: 64, target: 128, y: 256, hpMax: 512, born: 1024, pitch: 2048, fx: 4096 } as const;
export interface Ent { has: number; id: number; step: Step; yaw: number; anim: number; hp: number; at: Spot; state: number; value: number; target: number; y: number; hpMax: number; born: Born; pitch: number; fx: number }
export function newEnt(): Ent { return { has: 0, id: 0, step: newStep(), yaw: 0, anim: 0, hp: 0, at: newSpot(), state: 0, value: 0, target: 0, y: 0, hpMax: 0, born: newBorn(), pitch: 0, fx: 0 }; }
export function writeEnt(w: W, m: Ent): void {
  w.var(m.has);
  w.u16(m.id);
  if (m.has & 1) {
    writeStep(w, m.step);
  }
  if (m.has & 2) {
    w.ang(m.yaw);
  }
  if (m.has & 4) {
    w.u8(m.anim);
  }
  if (m.has & 8) {
    w.u16(m.hp);
  }
  if (m.has & 16) {
    writeSpot(w, m.at);
  }
  if (m.has & 32) {
    w.u16(m.state);
  }
  if (m.has & 64) {
    w.u16(m.value);
  }
  if (m.has & 128) {
    w.u16(m.target);
  }
  if (m.has & 256) {
    w.pos(m.y);
  }
  if (m.has & 512) {
    w.u16(m.hpMax);
  }
  if (m.has & 1024) {
    writeBorn(w, m.born);
  }
  if (m.has & 2048) {
    w.ang(m.pitch);
  }
  if (m.has & 4096) {
    w.u8(m.fx);
  }
}
export function readEnt(r: R, m: Ent): Ent {
  m.has = r.var();
  m.id = r.u16();
  if (m.has & 1) {
    readStep(r, m.step);
  }
  if (m.has & 2) {
    m.yaw = r.ang();
  }
  if (m.has & 4) {
    m.anim = r.u8();
  }
  if (m.has & 8) {
    m.hp = r.u16();
  }
  if (m.has & 16) {
    readSpot(r, m.at);
  }
  if (m.has & 32) {
    m.state = r.u16();
  }
  if (m.has & 64) {
    m.value = r.u16();
  }
  if (m.has & 128) {
    m.target = r.u16();
  }
  if (m.has & 256) {
    m.y = r.pos();
  }
  if (m.has & 512) {
    m.hpMax = r.u16();
  }
  if (m.has & 1024) {
    readBorn(r, m.born);
  }
  if (m.has & 2048) {
    m.pitch = r.ang();
  }
  if (m.has & 4096) {
    m.fx = r.u8();
  }
  return m;
}

export interface Obj { i: number; state: number; hp: number }
export function newObj(): Obj { return { i: 0, state: 0, hp: 0 }; }
export function writeObj(w: W, m: Obj): void {
  w.u16(m.i);
  w.u8(m.state);
  w.u8(m.hp);
}
export function readObj(r: R, m: Obj): Obj {
  m.i = r.u16();
  m.state = r.u8();
  m.hp = r.u8();
  return m;
}

export const EventHas = { src: 1, dst: 2, type: 4, at: 8, n: 16, key: 32, frame: 64, y: 128 } as const;
export interface Event { has: number; what: number; src: number; dst: number; type: number; at: Vec; n: number; key: string; frame: number; y: number }
export function newEvent(): Event { return { has: 0, what: 0, src: 0, dst: 0, type: 0, at: newVec(), n: 0, key: '', frame: 0, y: 0 }; }
export function writeEvent(w: W, m: Event): void {
  w.var(m.has);
  w.u8(m.what);
  if (m.has & 1) {
    w.u16(m.src);
  }
  if (m.has & 2) {
    w.u16(m.dst);
  }
  if (m.has & 4) {
    w.u16(m.type);
  }
  if (m.has & 8) {
    writeVec(w, m.at);
  }
  if (m.has & 16) {
    w.i16(m.n);
  }
  if (m.has & 32) {
    w.str(m.key);
  }
  if (m.has & 64) {
    w.u8(m.frame);
  }
  if (m.has & 128) {
    w.pos(m.y);
  }
}
export function readEvent(r: R, m: Event): Event {
  m.has = r.var();
  m.what = r.u8();
  if (m.has & 1) {
    m.src = r.u16();
  }
  if (m.has & 2) {
    m.dst = r.u16();
  }
  if (m.has & 4) {
    m.type = r.u16();
  }
  if (m.has & 8) {
    readVec(r, m.at);
  }
  if (m.has & 16) {
    m.n = r.i16();
  }
  if (m.has & 32) {
    m.key = r.str();
  }
  if (m.has & 64) {
    m.frame = r.u8();
  }
  if (m.has & 128) {
    m.y = r.pos();
  }
  return m;
}

export interface World { chapter: number; phase: number; stop: number; t: number; next: number; weather: number; danger: number; power: number; flags: number; paused: boolean; mode: number }
export function newWorld(): World { return { chapter: 0, phase: 0, stop: 0, t: 0, next: 0, weather: 0, danger: 0, power: 0, flags: 0, paused: false, mode: 0 }; }
export function writeWorld(w: W, m: World): void {
  w.u8(m.chapter);
  w.u8(m.phase);
  w.u8(m.stop);
  w.f32(m.t);
  w.f32(m.next);
  w.u8(m.weather);
  w.u8(m.danger);
  w.u8(m.power);
  w.u32(m.flags);
  w.bool(m.paused);
  w.u8(m.mode);
}
export function readWorld(r: R, m: World): World {
  m.chapter = r.u8();
  m.phase = r.u8();
  m.stop = r.u8();
  m.t = r.f32();
  m.next = r.f32();
  m.weather = r.u8();
  m.danger = r.u8();
  m.power = r.u8();
  m.flags = r.u32();
  m.paused = r.bool();
  m.mode = r.u8();
  return m;
}

export interface Train { s: number; v: number; fire: number; water: number; pressure: number; throttle: number; brake: number; flags: number }
export function newTrain(): Train { return { s: 0, v: 0, fire: 0, water: 0, pressure: 0, throttle: 0, brake: 0, flags: 0 }; }
export function writeTrain(w: W, m: Train): void {
  w.f32(m.s);
  w.f32(m.v);
  w.u8(m.fire);
  w.u8(m.water);
  w.u8(m.pressure);
  w.u8(m.throttle);
  w.u8(m.brake);
  w.u8(m.flags);
}
export function readTrain(r: R, m: Train): Train {
  m.s = r.f32();
  m.v = r.f32();
  m.fire = r.u8();
  m.water = r.u8();
  m.pressure = r.u8();
  m.throttle = r.u8();
  m.brake = r.u8();
  m.flags = r.u8();
  return m;
}

export interface Self { hp: number; hpMax: number; stamina: number; food: number; warmth: number; held: number; effects: number; speed: number; slots: Slot[]; cool: number; coolMax: number }
export function newSelf(): Self { return { hp: 0, hpMax: 0, stamina: 0, food: 0, warmth: 0, held: 0, effects: 0, speed: 0, slots: [], cool: 0, coolMax: 0 }; }
export function writeSelf(w: W, m: Self): void {
  w.u16(m.hp);
  w.u16(m.hpMax);
  w.u16(m.stamina);
  w.u16(m.food);
  w.u16(m.warmth);
  w.u16(m.held);
  w.u32(m.effects);
  w.u8(m.speed);
  w.var(m.slots.length);
  for (let i = 0; i < m.slots.length; i++) writeSlot(w, m.slots[i]!);
  w.u16(m.cool);
  w.u16(m.coolMax);
}
export function readSelf(r: R, m: Self): Self {
  m.hp = r.u16();
  m.hpMax = r.u16();
  m.stamina = r.u16();
  m.food = r.u16();
  m.warmth = r.u16();
  m.held = r.u16();
  m.effects = r.u32();
  m.speed = r.u8();
  m.slots = [];
  for (let i = 0, n = r.count(); i < n; i++) m.slots.push(readSlot(r, newSlot()));
  m.cool = r.u16();
  m.coolMax = r.u16();
  return m;
}

export interface Quest { id: string; step: number; n: number; need: number; done: boolean }
export function newQuest(): Quest { return { id: '', step: 0, n: 0, need: 0, done: false }; }
export function writeQuest(w: W, m: Quest): void {
  w.str(m.id);
  w.u8(m.step);
  w.u16(m.n);
  w.u16(m.need);
  w.bool(m.done);
}
export function readQuest(r: R, m: Quest): Quest {
  m.id = r.str();
  m.step = r.u8();
  m.n = r.u16();
  m.need = r.u16();
  m.done = r.bool();
  return m;
}

export interface Hello { version: number; token: string; name: string; hero: number; fig: number }
export function newHello(): Hello { return { version: 0, token: '', name: '', hero: 0, fig: 0 }; }
export function writeHello(w: W, m: Hello): void {
  w.u8(1);
  w.u16(m.version);
  w.str(m.token);
  w.str(m.name);
  w.u8(m.hero);
  w.u8(m.fig);
}
export function readHello(r: R, m: Hello): Hello {
  m.version = r.u16();
  m.token = r.str();
  m.name = r.str();
  m.hero = r.u8();
  m.fig = r.u8();
  return m;
}

export interface Move { seq: number; frame: number; x: number; z: number; y: number; yaw: number; pitch: number; anim: number; epoch: number }
export function newMove(): Move { return { seq: 0, frame: 0, x: 0, z: 0, y: 0, yaw: 0, pitch: 0, anim: 0, epoch: 0 }; }
export function writeMove(w: W, m: Move): void {
  w.u8(2);
  w.u8(m.seq);
  w.u8(m.frame);
  w.far(m.x);
  w.far(m.z);
  w.pos(m.y);
  w.ang(m.yaw);
  w.ang(m.pitch);
  w.u8(m.anim);
  w.u8(m.epoch);
}
export function readMove(r: R, m: Move): Move {
  m.seq = r.u8();
  m.frame = r.u8();
  m.x = r.far();
  m.z = r.far();
  m.y = r.pos();
  m.yaw = r.ang();
  m.pitch = r.ang();
  m.anim = r.u8();
  m.epoch = r.u8();
  return m;
}

export const ActHas = { id: 1, obj: 2, item: 4, n: 8, at: 16, yaw: 32, key: 64 } as const;
export interface Act { has: number; do: number; seq: number; id: number; obj: number; item: number; n: number; at: Vec; yaw: number; key: string }
export function newAct(): Act { return { has: 0, do: 0, seq: 0, id: 0, obj: 0, item: 0, n: 0, at: newVec(), yaw: 0, key: '' }; }
export function writeAct(w: W, m: Act): void {
  w.u8(3);
  w.var(m.has);
  w.u8(m.do);
  w.u8(m.seq);
  if (m.has & 1) {
    w.u16(m.id);
  }
  if (m.has & 2) {
    w.u16(m.obj);
  }
  if (m.has & 4) {
    w.u16(m.item);
  }
  if (m.has & 8) {
    w.u16(m.n);
  }
  if (m.has & 16) {
    writeVec(w, m.at);
  }
  if (m.has & 32) {
    w.ang(m.yaw);
  }
  if (m.has & 64) {
    w.str(m.key);
  }
}
export function readAct(r: R, m: Act): Act {
  m.has = r.var();
  m.do = r.u8();
  m.seq = r.u8();
  if (m.has & 1) {
    m.id = r.u16();
  }
  if (m.has & 2) {
    m.obj = r.u16();
  }
  if (m.has & 4) {
    m.item = r.u16();
  }
  if (m.has & 8) {
    m.n = r.u16();
  }
  if (m.has & 16) {
    readVec(r, m.at);
  }
  if (m.has & 32) {
    m.yaw = r.ang();
  }
  if (m.has & 64) {
    m.key = r.str();
  }
  return m;
}

export interface Ping { t: number }
export function newPing(): Ping { return { t: 0 }; }
export function writePing(w: W, m: Ping): void {
  w.u8(4);
  w.u32(m.t);
}
export function readPing(r: R, m: Ping): Ping {
  m.t = r.u32();
  return m;
}

export interface Welcome { version: number; id: number; token: string; tick: number; rate: number; chapter: number; types: string[]; items: string[]; recipes: string[] }
export function newWelcome(): Welcome { return { version: 0, id: 0, token: '', tick: 0, rate: 0, chapter: 0, types: [], items: [], recipes: [] }; }
export function writeWelcome(w: W, m: Welcome): void {
  w.u8(1);
  w.u16(m.version);
  w.u16(m.id);
  w.str(m.token);
  w.u32(m.tick);
  w.u8(m.rate);
  w.u8(m.chapter);
  w.var(m.types.length);
  for (let i = 0; i < m.types.length; i++) w.str(m.types[i]!);
  w.var(m.items.length);
  for (let i = 0; i < m.items.length; i++) w.str(m.items[i]!);
  w.var(m.recipes.length);
  for (let i = 0; i < m.recipes.length; i++) w.str(m.recipes[i]!);
}
export function readWelcome(r: R, m: Welcome): Welcome {
  m.version = r.u16();
  m.id = r.u16();
  m.token = r.str();
  m.tick = r.u32();
  m.rate = r.u8();
  m.chapter = r.u8();
  m.types = [];
  for (let i = 0, n = r.count(); i < n; i++) m.types.push(r.str());
  m.items = [];
  for (let i = 0, n = r.count(); i < n; i++) m.items.push(r.str());
  m.recipes = [];
  for (let i = 0, n = r.count(); i < n; i++) m.recipes.push(r.str());
  return m;
}

export interface Refuse { reason: string }
export function newRefuse(): Refuse { return { reason: '' }; }
export function writeRefuse(w: W, m: Refuse): void {
  w.u8(2);
  w.str(m.reason);
}
export function readRefuse(r: R, m: Refuse): Refuse {
  m.reason = r.str();
  return m;
}

export interface Snap { tick: number; gone: number[]; goneN: number; ents: Ent[]; entsN: number }
export function newSnap(): Snap { return { tick: 0, gone: [], goneN: 0, ents: [], entsN: 0 }; }
export function writeSnap(w: W, m: Snap): void {
  w.u8(3);
  w.u32(m.tick);
  w.var(m.goneN);
  for (let i = 0; i < m.goneN; i++) w.u16(m.gone[i]!);
  w.var(m.entsN);
  for (let i = 0; i < m.entsN; i++) writeEnt(w, m.ents[i]!);
}
export function readSnap(r: R, m: Snap): Snap {
  m.tick = r.u32();
  m.goneN = r.count();
  for (let i = 0; i < m.goneN; i++) m.gone[i] = r.u16();
  m.entsN = r.count();
  for (let i = 0; i < m.entsN; i++) readEnt(r, m.ents[i] ??= newEnt());
  return m;
}

export interface Events { list: Event[]; listN: number }
export function newEvents(): Events { return { list: [], listN: 0 }; }
export function writeEvents(w: W, m: Events): void {
  w.u8(4);
  w.var(m.listN);
  for (let i = 0; i < m.listN; i++) writeEvent(w, m.list[i]!);
}
export function readEvents(r: R, m: Events): Events {
  m.listN = r.count();
  for (let i = 0; i < m.listN; i++) readEvent(r, m.list[i] ??= newEvent());
  return m;
}

export interface Objects { reset: boolean; list: Obj[]; listN: number }
export function newObjects(): Objects { return { reset: false, list: [], listN: 0 }; }
export function writeObjects(w: W, m: Objects): void {
  w.u8(5);
  w.bool(m.reset);
  w.var(m.listN);
  for (let i = 0; i < m.listN; i++) writeObj(w, m.list[i]!);
}
export function readObjects(r: R, m: Objects): Objects {
  m.reset = r.bool();
  m.listN = r.count();
  for (let i = 0; i < m.listN; i++) readObj(r, m.list[i] ??= newObj());
  return m;
}

export interface State { world: World }
export function newState(): State { return { world: newWorld() }; }
export function writeState(w: W, m: State): void {
  w.u8(6);
  writeWorld(w, m.world);
}
export function readState(r: R, m: State): State {
  readWorld(r, m.world);
  return m;
}

export interface Me { self: Self }
export function newMe(): Me { return { self: newSelf() }; }
export function writeMe(w: W, m: Me): void {
  w.u8(7);
  writeSelf(w, m.self);
}
export function readMe(r: R, m: Me): Me {
  readSelf(r, m.self);
  return m;
}

export interface Quests { list: Quest[] }
export function newQuests(): Quests { return { list: [] }; }
export function writeQuests(w: W, m: Quests): void {
  w.u8(8);
  w.var(m.list.length);
  for (let i = 0; i < m.list.length; i++) writeQuest(w, m.list[i]!);
}
export function readQuests(r: R, m: Quests): Quests {
  m.list = [];
  for (let i = 0, n = r.count(); i < n; i++) m.list.push(readQuest(r, newQuest()));
  return m;
}

export interface Place { frame: number; x: number; z: number; y: number; yaw: number; epoch: number; chapter: number; led: boolean }
export function newPlace(): Place { return { frame: 0, x: 0, z: 0, y: 0, yaw: 0, epoch: 0, chapter: 0, led: false }; }
export function writePlace(w: W, m: Place): void {
  w.u8(9);
  w.u8(m.frame);
  w.far(m.x);
  w.far(m.z);
  w.pos(m.y);
  w.ang(m.yaw);
  w.u8(m.epoch);
  w.u8(m.chapter);
  w.bool(m.led);
}
export function readPlace(r: R, m: Place): Place {
  m.frame = r.u8();
  m.x = r.far();
  m.z = r.far();
  m.y = r.pos();
  m.yaw = r.ang();
  m.epoch = r.u8();
  m.chapter = r.u8();
  m.led = r.bool();
  return m;
}

export interface Note { topic: string; json: string }
export function newNote(): Note { return { topic: '', json: '' }; }
export function writeNote(w: W, m: Note): void {
  w.u8(10);
  w.str(m.topic);
  w.str(m.json);
}
export function readNote(r: R, m: Note): Note {
  m.topic = r.str();
  m.json = r.str();
  return m;
}

export interface Pong { t: number; tick: number }
export function newPong(): Pong { return { t: 0, tick: 0 }; }
export function writePong(w: W, m: Pong): void {
  w.u8(11);
  w.u32(m.t);
  w.u32(m.tick);
}
export function readPong(r: R, m: Pong): Pong {
  m.t = r.u32();
  m.tick = r.u32();
  return m;
}

export interface Roster { list: Mate[] }
export function newRoster(): Roster { return { list: [] }; }
export function writeRoster(w: W, m: Roster): void {
  w.u8(12);
  w.var(m.list.length);
  for (let i = 0; i < m.list.length; i++) writeMate(w, m.list[i]!);
}
export function readRoster(r: R, m: Roster): Roster {
  m.list = [];
  for (let i = 0, n = r.count(); i < n; i++) m.list.push(readMate(r, newMate()));
  return m;
}

export interface Mate { id: number; name: string; hero: number; fig: number; online: boolean; who: number; eye: number }
export function newMate(): Mate { return { id: 0, name: '', hero: 0, fig: 0, online: false, who: 0, eye: 0 }; }
export function writeMate(w: W, m: Mate): void {
  w.u16(m.id);
  w.str(m.name);
  w.u8(m.hero);
  w.u8(m.fig);
  w.bool(m.online);
  w.u8(m.who);
  w.u8(m.eye);
}
export function readMate(r: R, m: Mate): Mate {
  m.id = r.u16();
  m.name = r.str();
  m.hero = r.u8();
  m.fig = r.u8();
  m.online = r.bool();
  m.who = r.u8();
  m.eye = r.u8();
  return m;
}

export interface Rail { train: Train }
export function newRail(): Rail { return { train: newTrain() }; }
export function writeRail(w: W, m: Rail): void {
  w.u8(13);
  writeTrain(w, m.train);
}
export function readRail(r: R, m: Rail): Rail {
  readTrain(r, m.train);
  return m;
}

