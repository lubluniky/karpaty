/** Сеть глазами игры. Пока протокол v2 (frame, поезд) не в main, здесь его форма; потом останется только переименование. */
import { Do } from '../net/proto.gen.ts';
import type { Net, NetEntity, ReplicatedState } from '../net/types.ts';
import type { Pose } from './train.ts';

export interface TrainState { s: number; v: number; fire: number; water: number; steam: number; fuel: number; brake: number; drive: number; lamp: boolean; broken: number }
export interface Being extends Omit<NetEntity, 'lift'> { frame: number; y: number; pitch: number; wx: number; wy: number; wz: number; wyaw: number; animSeq: number }
export interface State2 extends Omit<ReplicatedState, 'entities'> { entities: Map<number, Being>; train: TrainState; frames: Pose[] }
export interface Net2 extends Omit<Net, 'state' | 'sendMove' | 'on'> {
  readonly state: State2;
  sendMove(frame: number, x: number, y: number, z: number, yaw: number, pitch: number, anim: number): void;
  on(what: string, f: (...a: never[]) => void): () => void;
}
/** Номера дел по имени: список в протоколе ещё растёт. Чего нет, то отправляем как use. */
const all = Do as unknown as Record<string, number | undefined>;
export const doing = (name: string): number => all[name] ?? Do.use;
