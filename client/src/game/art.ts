/** Какими игра видит существ, эффекты и звук. Делает montage (client/src/art, client/src/audio); форма общая с заглушкой stubArt.ts. */
import type { Camera, Object3D, Scene, Vector3, WebGLRenderer } from 'three';
import type { PointLight, Quality } from '../engine/types.ts';

export type Lod = 0 | 1 | 2;
export interface ActorView { root: Object3D; setState(anim: number, speed: number): void; update(dt: number, lod: Lod): void; dispose(): void }
export interface HeroView extends ActorView { setHeld(item: string | null): void; setLantern(on: boolean): void; socket(name: string): Object3D | null | undefined }
export interface PropView { root: Object3D; setLevel(v: number): void; setDamage(v: number): void; hit(): void; update(dt: number): void; dispose(): void }
export interface FireView { root: Object3D; light: PointLight; setLevel(v: number): void; update(dt: number): void; dispose(): void }
export interface Fx { burst(kind: string, pos: Vector3, dir?: Vector3): void; fire(level: number): FireView }
export interface Art {
  initArt(o: { renderer: WebGLRenderer; scene: Scene; base: string; quality: Quality }): void | Promise<void>;
  preloadArt(kinds: string[]): Promise<unknown>;
  createHero(kind: 'lad' | 'lass'): HeroView;
  createMonster(kind: string): ActorView;
  createProp(kind: string, variant?: number): PropView;
  fx: Fx;
  updateArt(dt: number, camera: Camera): void;
}
export interface Audio {
  unlock(): void;
  listener(x: number, y: number, z: number, yaw: number): void;
  play(name: string, pos?: Vector3, volume?: number): void;
  scene(name: string, amount?: number): void;
}
