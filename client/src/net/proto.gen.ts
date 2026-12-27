// Сделано protogen из proto/karpaty.txt. Руками не править.
import type { R, W } from './codec.ts';

export const VERSION = 1;

export const Kind = { none: 0, player: 1, monster: 2, build: 3, item: 4, prop: 5 } as const;
export type Kind = (typeof Kind)[keyof typeof Kind];
export const KindNames = ['none', 'player', 'monster', 'build', 'item', 'prop'] as const;

export const Phase = { day: 0, evening: 1, night: 2, dawn: 3 } as const;
export type Phase = (typeof Phase)[keyof typeof Phase];
export const PhaseNames = ['day', 'evening', 'night', 'dawn'] as const;

export const Weather = { clear: 0, fog: 1, rain: 2, snow: 3, storm: 4, wind: 5 } as const;
export type Weather = (typeof Weather)[keyof typeof Weather];
export const WeatherNames = ['clear', 'fog', 'rain', 'snow', 'storm', 'wind'] as const;

export const Anim = { idle: 0, walk: 1, run: 2, chop: 3, attack: 4, gather: 5, hit: 6, down: 7, revive: 8, warm: 9, dodge: 10, die: 11, special: 12, stunned: 13, sit: 14, cheer: 15, build: 16, sneak: 17, throw: 18, carry: 19, swim: 20, row: 21, talk: 22, stare: 23, emerge: 24, howl: 25, flee: 26 } as const;
export type Anim = (typeof Anim)[keyof typeof Anim];
export const AnimNames = ['idle', 'walk', 'run', 'chop', 'attack', 'gather', 'hit', 'down', 'revive', 'warm', 'dodge', 'die', 'special', 'stunned', 'sit', 'cheer', 'build', 'sneak', 'throw', 'carry', 'swim', 'row', 'talk', 'stare', 'emerge', 'howl', 'flee'] as const;

export const Do = { attack: 0, use: 1, pick: 2, chop: 3, mine: 4, craft: 5, build: 6, demolish: 7, equip: 8, drop: 9, eat: 10, feed: 11, ignite: 12, revive: 13, talk: 14, trade: 15, travel: 16, ready: 17, emote: 18, dodge: 19, move_item: 20, throw: 21, answer: 22, pause: 23 } as const;
export type Do = (typeof Do)[keyof typeof Do];
export const DoNames = ['attack', 'use', 'pick', 'chop', 'mine', 'craft', 'build', 'demolish', 'equip', 'drop', 'eat', 'feed', 'ignite', 'revive', 'talk', 'trade', 'travel', 'ready', 'emote', 'dodge', 'move_item', 'throw', 'answer', 'pause'] as const;

export const What = { none: 0, hit: 1, miss: 2, die: 3, spawn: 4, vanish: 5, chop: 6, mine: 7, pick: 8, craft: 9, build: 10, broke: 11, ignite: 12, douse: 13, feed: 14, eat: 15, heal: 16, down: 17, revive: 18, roar: 19, howl: 20, whisper: 21, say: 22, toast: 23, sound: 24, quest: 25, chapter: 26, wave: 27, dawn: 28, night: 29, lightning: 30, splash: 31, trap: 32, shake: 33, emote: 34, gift: 35, fail: 36 } as const;
export type What = (typeof What)[keyof typeof What];
export const WhatNames = ['none', 'hit', 'miss', 'die', 'spawn', 'vanish', 'chop', 'mine', 'pick', 'craft', 'build', 'broke', 'ignite', 'douse', 'feed', 'eat', 'heal', 'down', 'revive', 'roar', 'howl', 'whisper', 'say', 'toast', 'sound', 'quest', 'chapter', 'wave', 'dawn', 'night', 'lightning', 'splash', 'trap', 'shake', 'emote', 'gift', 'fail'] as const;

/** Первый байт сообщения клиента. */
export const CTag = { Hello: 1, Move: 2, Act: 3, Ping: 4 } as const;

/** Первый байт сообщения сервера. */
export const STag = { Welcome: 1, Refuse: 2, Snap: 3, Events: 4, Objects: 5, State: 6, Me: 7, Quests: 8, Place: 9, Note: 10, Pong: 11, Roster: 12 } as const;

export interface Vec { x: number; z: number }
export function newVec(): Vec { return { x: 0, z: 0 }; }
export function writeVec(w: W, m: Vec): void {
  w.pos(m.x);
  w.pos(m.z);
}
export function readVec(r: R, m: Vec): Vec {
  m.x = r.pos();
  m.z = r.pos();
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

export const EntHas = { step: 1, yaw: 2, anim: 4, hp: 8, at: 16, state: 32, value: 64, target: 128, lift: 256, hpMax: 512, born: 1024 } as const;
export interface Ent { has: number; id: number; step: Step; yaw: number; anim: number; hp: number; at: Vec; state: number; value: number; target: number; lift: number; hpMax: number; born: Born }
export function newEnt(): Ent { return { has: 0, id: 0, step: newStep(), yaw: 0, anim: 0, hp: 0, at: newVec(), state: 0, value: 0, target: 0, lift: 0, hpMax: 0, born: newBorn() }; }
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
    writeVec(w, m.at);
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
    w.pos(m.lift);
  }
  if (m.has & 512) {
    w.u16(m.hpMax);
  }
  if (m.has & 1024) {
    writeBorn(w, m.born);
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
    readVec(r, m.at);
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
    m.lift = r.pos();
  }
  if (m.has & 512) {
    m.hpMax = r.u16();
  }
  if (m.has & 1024) {
    readBorn(r, m.born);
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

export const EventHas = { src: 1, dst: 2, type: 4, at: 8, n: 16, key: 32 } as const;
export interface Event { has: number; what: number; src: number; dst: number; type: number; at: Vec; n: number; key: string }
export function newEvent(): Event { return { has: 0, what: 0, src: 0, dst: 0, type: 0, at: newVec(), n: 0, key: '' }; }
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
  return m;
}

export interface World { chapter: number; day: number; phase: number; t: number; len: number; weather: number; power: number; wave: number; waves: number; flags: number; paused: boolean }
export function newWorld(): World { return { chapter: 0, day: 0, phase: 0, t: 0, len: 0, weather: 0, power: 0, wave: 0, waves: 0, flags: 0, paused: false }; }
export function writeWorld(w: W, m: World): void {
  w.u8(m.chapter);
  w.u8(m.day);
  w.u8(m.phase);
  w.f32(m.t);
  w.f32(m.len);
  w.u8(m.weather);
  w.u8(m.power);
  w.u8(m.wave);
  w.u8(m.waves);
  w.u32(m.flags);
  w.bool(m.paused);
}
export function readWorld(r: R, m: World): World {
  m.chapter = r.u8();
  m.day = r.u8();
  m.phase = r.u8();
  m.t = r.f32();
  m.len = r.f32();
  m.weather = r.u8();
  m.power = r.u8();
  m.wave = r.u8();
  m.waves = r.u8();
  m.flags = r.u32();
  m.paused = r.bool();
  return m;
}

export interface Self { hp: number; hpMax: number; stamina: number; food: number; warmth: number; light: number; held: number; effects: number; speed: number; slots: Slot[] }
export function newSelf(): Self { return { hp: 0, hpMax: 0, stamina: 0, food: 0, warmth: 0, light: 0, held: 0, effects: 0, speed: 0, slots: [] }; }
export function writeSelf(w: W, m: Self): void {
  w.u16(m.hp);
  w.u16(m.hpMax);
  w.u16(m.stamina);
  w.u16(m.food);
  w.u16(m.warmth);
  w.u16(m.light);
  w.u16(m.held);
  w.u32(m.effects);
  w.u8(m.speed);
  w.var(m.slots.length);
  for (let i = 0; i < m.slots.length; i++) writeSlot(w, m.slots[i]!);
}
export function readSelf(r: R, m: Self): Self {
  m.hp = r.u16();
  m.hpMax = r.u16();
  m.stamina = r.u16();
  m.food = r.u16();
  m.warmth = r.u16();
  m.light = r.u16();
  m.held = r.u16();
  m.effects = r.u32();
  m.speed = r.u8();
  m.slots = [];
  for (let i = 0, n = r.count(); i < n; i++) m.slots.push(readSlot(r, newSlot()));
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

export interface Hello { version: number; token: string; name: string; hero: number }
export function newHello(): Hello { return { version: 0, token: '', name: '', hero: 0 }; }
export function writeHello(w: W, m: Hello): void {
  w.u8(1);
  w.u16(m.version);
  w.str(m.token);
  w.str(m.name);
  w.u8(m.hero);
}
export function readHello(r: R, m: Hello): Hello {
  m.version = r.u16();
  m.token = r.str();
  m.name = r.str();
  m.hero = r.u8();
  return m;
}

export interface Move { seq: number; x: number; z: number; lift: number; yaw: number; anim: number; epoch: number }
export function newMove(): Move { return { seq: 0, x: 0, z: 0, lift: 0, yaw: 0, anim: 0, epoch: 0 }; }
export function writeMove(w: W, m: Move): void {
  w.u8(2);
  w.u8(m.seq);
  w.pos(m.x);
  w.pos(m.z);
  w.pos(m.lift);
  w.ang(m.yaw);
  w.u8(m.anim);
  w.u8(m.epoch);
}
export function readMove(r: R, m: Move): Move {
  m.seq = r.u8();
  m.x = r.pos();
  m.z = r.pos();
  m.lift = r.pos();
  m.yaw = r.ang();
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

export interface Place { x: number; z: number; lift: number; yaw: number; epoch: number; chapter: number }
export function newPlace(): Place { return { x: 0, z: 0, lift: 0, yaw: 0, epoch: 0, chapter: 0 }; }
export function writePlace(w: W, m: Place): void {
  w.u8(9);
  w.pos(m.x);
  w.pos(m.z);
  w.pos(m.lift);
  w.ang(m.yaw);
  w.u8(m.epoch);
  w.u8(m.chapter);
}
export function readPlace(r: R, m: Place): Place {
  m.x = r.pos();
  m.z = r.pos();
  m.lift = r.pos();
  m.yaw = r.ang();
  m.epoch = r.u8();
  m.chapter = r.u8();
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

export interface Mate { id: number; name: string; hero: number; online: boolean }
export function newMate(): Mate { return { id: 0, name: '', hero: 0, online: false }; }
export function writeMate(w: W, m: Mate): void {
  w.u16(m.id);
  w.str(m.name);
  w.u8(m.hero);
  w.bool(m.online);
}
export function readMate(r: R, m: Mate): Mate {
  m.id = r.u16();
  m.name = r.str();
  m.hero = r.u8();
  m.online = r.bool();
  return m;
}

