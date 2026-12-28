/** Чем игра видит поезд, людей, вещи и эффекты. Ту же форму ждёт client/src/game/art.ts. */
import type { Camera, Object3D, Scene, Vector3, WebGLRenderer } from 'three';
import type { Quality } from '../engine/types.ts';

export type Lod = 0 | 1 | 2;
export type Jacket = 'mustard' | 'navy';
export type Body = 'm' | 'f';
/** Кого видно: 1–6 — попутчик из data/heroes.json, m и f — прежние фигуры, пока персонажа нет. */
export type Look = Body | number;
export interface ActorView { root: Object3D; setState(anim: number, speed: number): void; update(dt: number, lod: Lod): void; /** Разовый клип сразу на последний кадр. */ settle?(): void; /** Забыть позу прошлого раза: взяли из запаса. */ fresh?(): void; dispose(): void }
export interface MonsterView extends ActorView {
  /** 0 — целый, 1 — рассыпался. */
  setDissolve(k: number): void;
  /** Повернуть голову к точке в осях root; null — отпустить. */
  look(at: Vector3 | null): void;
  /** Облик по номеру существа (e.id): у обоих игроков один и тот же. */
  setLook?(id: number): void;
  /** Чемодан в руке: бит monCase (1024) в State. Погас — чемодан падает на землю сам. */
  setCase?(on: boolean): void; /** 0–1: ладонь к глазам, щурится от света. */ shade?(k: number): void; /** Ладонь к стеклу: точка в осях сцены, null — опустить. */ press?(at: Vector3 | null): void;
  /** State и Value с сервера: у кого поз больше, чем слов в Anim (Контролер), сам выбирает по ним клип. */
  mark?(state: number, value: number): void;
  /** Огонь в руке: точечный свет вешает игра. null — нет или модель ещё едет. */
  readonly lamp?: { bone: Object3D; offset: readonly [number, number, number]; color: string } | null;
}
export interface PartnerView extends ActorView { setItem(item: string | null): void; setLight(on: boolean): void; socket(name: string): Object3D | null; look(pitch: number): void;
  /** Вещь персонажа 1–6 на поясе, 0 — ничего. socket('gift') — сама вещь. */ hero?(who: number): void; /** Открыто окно ответа: вещь на поясе подрагивает. */ wrap?(on: boolean): void; answer?(on: boolean): void }
/** Мавка: всё, что умеет напарник, и рассыпание. Проём на спине открывается сам, когда смотрят сзади (с 100° от лица). */
export interface MavkaView extends PartnerView { setDissolve(k: number): void }
/** root в осях камеры: глаза в нуле, −Z вперёд, угол 50° (engine.hold). */
export interface HandsView { root: Object3D; setItem(item: string | null): void; setState(anim: number, speed: number): void; update(dt: number): void; dispose(): void;
  /** Рукав и кисть персонажа 1–6, 0 — прежние. */ hero?(who: number): void;
  /** Клип способности и вещь: kind 0 обычный, 1 второй вариант (Марта тянется к другу, Орися на земле). */ ability?(who: number, kind: number): void;
  /** Открыто окно ответа: вещь чуть подрагивает. */ answer?(on: boolean): void;
}
export interface TrainView {
  /** 0 — паровоз, 1 и 2 — вагоны. Место и поворот ставит игра. */
  units: Object3D[];
  setLamp(unit: number, i: number, k: number): void; setFire(k: number): void; setHeadlight(k: number): void; setDoor(unit: number, id: string, open: number): void;
  gauge(name: string, k: number): void; setSpeed(v: number): void; update(dt: number): void; dispose(): void;
  /** Топливо в ящиках кабины, 0 — пусто, 1 — с верхом. */
  setFill(kind: 'wood' | 'coal', k: number): void;
  /** Рычаг: throttle, brake, whistle, handbrake; 0–1. */
  lever(name: string, k: number): void;
}
export interface PropView { root: Object3D; setLevel(v: number): void; /** Есть только у вещей, которые сервер ведёт через State: рычаг, указатель, повторитель, зеркало, стена. */ setState?(state: number): void; setDamage(v: number): void; hit(): void; update(dt: number): void; dispose(): void }
export interface Fx { burst(kind: string, pos: Vector3, dir?: Vector3): void }
export interface ArtOptions { renderer: WebGLRenderer; scene: Scene; base: string; quality: Quality }
export interface Art {
  initArt(o: ArtOptions): void | Promise<void>;
  preloadArt(kinds: string[], step?: (done: number, all: number) => void): Promise<unknown>;
  createTrain(): TrainView; createHands(jacket?: Jacket): HandsView; createPartner(jacket: Jacket, look?: Look): PartnerView; createMavka?(jacket: Jacket, look?: Look): MavkaView; createMonster(kind: string): MonsterView; createProp(kind: string, variant?: number): PropView;
  fx: Fx;
  updateArt(dt: number, camera: Camera): void;
}
