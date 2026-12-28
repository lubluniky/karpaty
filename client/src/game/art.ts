/** Какими игра видит поезд, людей, эффекты и звук. Лежит в client/src/art и client/src/audio; та же форма у заглушки stubs/art.ts. */
import type { Camera, Object3D, Scene, Vector3, WebGLRenderer } from 'three';
import type { Quality } from '../engine/types.ts';

export type Lod = 0 | 1 | 2;
export type Jacket = 'mustard' | 'navy';
export type Look = 'm' | 'f' | number;
export interface ActorView { root: Object3D; setState(anim: number, speed: number): void; update(dt: number, lod: Lod): void; /** Разовый клип сразу на последний кадр. */ settle?(): void; /** Забыть позу прошлого раза: взяли из запаса. */ fresh?(): void; dispose(): void }
export interface PartnerView extends ActorView { setItem(item: string | null): void; setLight?(on: boolean): void; socket?(name: string): Object3D | null | undefined; look?(pitch: number): void; /** Вещь персонажа на поясе; socket('gift') — она сама. */ hero?(who: number): void; ability?(who: number, kind: number): void; wrap?(on: boolean): void; answer?(on: boolean): void }
/** Безбилетник: тает и поворачивает голову к точке в осях root. */
export interface MonsterView extends ActorView { setDissolve?(k: number): void; setLook?(id: number): void; setCase?(on: boolean): void; /** 0–1: ладонь к глазам, щурится от света. */ shade?(k: number): void; /** Ладонь к стеклу: точка в осях сцены, null — опустить. */ press?(at: Vector3 | null): void; look?(at: Vector3 | null): void; /** State и Value: у кого поз больше, чем слов в Anim. Есть mark — смотрит не на камеру, а на того, кто в Target. */ mark?(state: number, value: number): void; struck?(): void; /** Огонь в руке, свет к нему вешает игра. */ readonly lamp?: { bone: Object3D; offset: readonly [number, number, number]; color: string } | null; /** Порожняк: путь главы и метры до нашего хвоста. */ rail?: ArrayLike<number> | null; gap?: number }
/** Руки: root в координатах глаза (−Z вперёд). Рисуются своим углом 50°. */
export interface HandsView { root: Object3D; setItem(item: string | null): void; setState(anim: number, speed: number): void; /** Рука скрыта: прошлую позу убрать сразу. */ cut?(): void; update(dt: number): void; dispose(): void }
export interface TrainView {
  /** units[0] — паровоз, дальше вагоны. Место и поворот ставит игра. */
  units: Object3D[];
  setLamp(unit: number, i: number, k: number): void; setFire(k: number): void; setHeadlight(k: number): void; setDoor(unit: number, id: string, open: number): void; setHatch?(unit: number, open: number): void;
  gauge(name: string, k: number): void; lever?(name: string, k: number): void; /** Сколько топлива в ящике кабины, 0–1. */ setFill?(what: 'wood' | 'coal', k: number): void; setSpeed(v: number): void; update(dt: number): void; dispose(): void;
}
export interface PropView { root: Object3D; setLevel(v: number): void; /** Есть у вещей, которые сервер ведёт через State; тогда setLevel не зовём: Value у них — номер имени. */ setState?(state: number): void; setDamage(v: number): void; hit(): void; update(dt: number): void; dispose(): void }
export interface Fx { burst(kind: string, pos: Vector3, dir?: Vector3): void }
export interface Art {
  initArt(o: { renderer: WebGLRenderer; scene: Scene; base: string; quality: Quality }): void | Promise<void>;
  preloadArt(kinds: string[], step?: (done: number, all: number) => void): Promise<unknown>;
  /** Дождаться начатых моделей, но не дольше ms. */
  arrived?(ms: number): Promise<boolean>;
  /** Снять с видеокарты тех, кто ушёл с прошлой главой. */
  rest?(gone: readonly string[], need: readonly string[]): void;
  createTrain(): TrainView;
  /** Рукав того же цвета, что своя куртка. */
  createHands(jacket?: 'mustard' | 'navy'): HandsView;
  /** jacket — цвет места, look — персонаж 1–6; m и f — прежняя фигура, пока персонажа нет. */
  createPartner(jacket: Jacket, look?: Look): PartnerView;
  /** Скачать этих людей (double — и двойника каждого). Остальных rest() снимет с видеокарты. */
  loadPeople?(list: readonly { jacket: Jacket; look: Look }[], double: boolean): Promise<void>;
  /** Мавка: напарник спереди, со спины сквозь неё виден мир. Нет её модели — обычный напарник. */
  createMavka?(jacket: Jacket, look?: Look): PartnerView & MonsterView;
  createMonster(kind: string): MonsterView;
  createProp(kind: string, variant?: number): PropView;
  /** Вещь такой, какой её держат перед глазами. Нужна заранее, для прогрева. */
  createHeld?(item: string): Object3D;
  /** Есть ли настоящая модель: «props/fallen_tree». */ real?(id: string): boolean;
  fx: Fx;
  /** Дыхание Порожняка, одно на игру: его слышно там же, где видно. */
  emptyBreath?: { readonly on: boolean; readonly phase: number; readonly at: Vector3 };
  updateArt(dt: number, camera: Camera): void;
}
/** Место звука в мире, null — у себя в голове. */
type P = { x: number; y: number; z: number } | null;
export interface Audio {
  /** Персонажи: кто я и кто второй; способность, связка и ответы на них. Зовёт game/ability.ts, экран выбора — choose. */
  hero?(mine: number, mate?: number): void; ability?(who: number, own: boolean, at?: P, inCar?: boolean): void; combo?(id: number, w?: { a?: P; b?: P; at?: P }): void; /** Связка кончилась. */ done?(id: number): void; burst?(at: P): void; echo?(at: P): void; held?(what: number, at?: P): void; answer?(who: number, at?: P): void; cool?(): void; deny?(): void;
  choose?(step: 'open' | 'light' | 'take' | 'busy' | 'back' | 'ride' | 'close', who?: number, x?: number, mate?: boolean): void;
  night?(fx: number, at?: P, frame?: number, id?: number): void;
  unlock(): void;
  /** После первого кадра: фоново догрузить редкие звуки и реплики главы. */
  warmup?(chapter?: number): void;
  listener(x: number, y: number, z: number, yaw: number): void;
  play(name: string, pos?: Vector3, volume?: number): void;
  scene(name: string, amount?: number): void;
  /** Реплики и звуки главы в память, чужие главы — вон. */
  preload?(chapter: number): Promise<void>;
  /** Второй ритм колёс за хвостом: место и метры до него. null — никого. */
  chase?(pos: { x: number; y: number; z: number } | null, metres?: number): void;
  /** Дыхание Порожняка: phase 0–1, сначала выдох. null — его нет. */
  breath?(pos: { x: number; y: number; z: number } | null, phase: number): void;
  /** Где паровоз и как идёт, доли 0–1: выхлоп и топка звучат со своего места. */
  train?(pos: { x: number; y: number; z: number }, yaw: number, s: { v: number; fire: number; pressure: number; throttle: number; brake: number }): void;
}
