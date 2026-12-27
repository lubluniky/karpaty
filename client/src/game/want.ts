/** Что просит текущее задание: имена вещей и рычагов. Шаги берём из data/chapters, чтобы новая глава работала сама. */
import { Mesh, PlaneGeometry, ShaderMaterial, AdditiveBlending, Vector3 } from 'three';
import type { Engine } from '../engine/types.ts';
import { shared } from '../engine/shared.ts';
import type { Net } from '../net/types.ts';
import type { Beings, Seen } from './beings.ts';
import { chief } from '../ui/goal.ts';
import { ease } from './math.ts';
import { CARS, car, toWorld, type Pose } from './train.ts';

interface StepDef { do: string; item?: string; what?: string }
const L = { x: 0, y: 0, z: 0 };
const NONE: readonly string[] = [], BOOK = new Map<string, readonly (readonly string[])[]>();
/** Событие главы говорит только «случилось»: вещь, которой его делают, называем сами. Чего здесь нет, то не вещь: лом стоит в самой карте, на него ведёт метка. */
const EVENT: Record<string, readonly string[] | undefined> = { stub: ['crank_broken'], crank: ['workbench'], fitted: ['winch'], gate: ['winch'], stopped: ['brake'], switched: ['lever'], left: ['throttle'], away: ['firebox'] };
const names = (s: StepDef): readonly string[] => s.do === 'take' ? (s.what === 'ticket' ? ['ticket_left', 'ticket_right'] : [s.item ?? s.what ?? '']) : s.do === 'use' ? [s.what ?? ''] : s.do === 'craft' ? ['workbench'] : s.do === 'stoke' ? ['firebox'] : s.do === 'clear' ? ['saw', 'fallen_tree'] : s.do === 'gather' ? ['+gather'] : s.do === 'aboard' ? ['+aboard'] : s.do === 'event' ? EVENT[s.what ?? ''] ?? NONE : NONE;
for (const [path, list] of Object.entries(import.meta.glob('../../../data/chapters/ch*.json', { eager: true, import: 'quests' }) as Record<string, { id: string; steps: StepDef[] }[] | undefined>)) for (const q of list ?? []) BOOK.set(`${/ch\d+/.exec(path)![0]}.${q.id}`, q.steps.map(names));

export class Want {
  private list = NONE; private from: unknown = null; private hero = 0;
  constructor(private readonly net: Net) {}
  /** Список заданий приходит целиком и редко: разбираем, только когда он новый. */
  update(): void {
    const s = this.net.state; if (s.quests === this.from) return; this.from = s.quests; this.list = NONE; this.hero = s.entities.get(s.me)?.type ?? 0;
    const q = chief(s.quests); if (q) this.list = BOOK.get(q.id)?.[q.step] ?? NONE;
  }
  has(name: string): boolean {
    for (let i = 0; i < this.list.length; i++) if (this.list[i] === name) return name !== (this.hero ? 'ticket_left' : 'ticket_right'); // чужая половина билета не наша забота
    return false;
  }
  /** Снаружи: в какой вагон зовёт задание. 0 — ни в какой, −1 — в любой. */
  car(beings: Beings): number { if (this.list[0] === '+aboard') return -1; const l = beings.list; for (let i = 0; i < l.length; i++) { const v = l[i]!; if (v.e.frame && v.partner === null && this.has(v.name)) return v.e.frame; } return 0; }
  get gather(): boolean { return this.list[0] === '+gather'; }
}

/** Слабый отблеск на том, что просит задание: вспыхнул, погас, снова. Издали крупнее, чтобы остаться заметной точкой. */
export class Glint {
  private readonly mesh: Mesh; private readonly k = { value: 0 }; private t = 0; seen: Seen | null = null; readonly pos = new Vector3();
  constructor(private readonly engine: Engine) {
    this.mesh = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({ uniforms: { uK: this.k, uT: shared.uTime }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float uK; varying vec2 v; void main(){ float r = length(v), a = exp(-r * r * 26.) + .55 * exp(-abs(v.y) * 46.) * exp(-abs(v.x) * 5.) + .3 * exp(-abs(v.x) * 60.) * exp(-abs(v.y) * 8.); gl_FragColor = vec4(vec3(1., .86, .62) * a * uK * smoothstep(1., .55, r), 1.); }' }));
    this.mesh.renderOrder = 60; this.mesh.frustumCulled = false; this.mesh.name = 'glint'; engine.world.add(this.mesh);
  }
  update(dt: number, want: Want, beings: Beings, frame: number, eye: Vector3, poses: readonly Pose[]): void {
    const l = beings.list; let best: Seen | null = null, near = 15 * 15;
    for (let i = 0; i < l.length; i++) { const v = l[i]!; if (v.d2 < near && v.e.frame === frame && v.partner === null && want.has(v.name)) { near = v.d2; best = v; } }
    this.seen = best; const lure = best === null && frame === 0 && this.steps(want.car(beings), eye, poses); this.t = (this.t + dt) % 2.6; const up = this.t < 0.9 ? Math.sin(this.t / 0.9 * Math.PI) : 0;
    this.k.value += ((best || lure ? 0.16 + up * up * 0.85 : 0) - this.k.value) * ease(12, dt); this.mesh.visible = this.k.value > 0.01; if (!best && !lure) return;
    if (best) this.pos.set(best.x, best.y + (best.name === 'axe' ? 0.5 : 0.07), best.z); const d = this.pos.distanceTo(eye), s = Math.min(best ? 0.55 : 2, 0.12 + d * 0.035);
    this.mesh.position.copy(eye).sub(this.pos).multiplyScalar(Math.min(0.12, d * 0.3) / Math.max(d, 0.01)).add(this.pos); this.mesh.quaternion.copy(this.engine.camera.quaternion); this.mesh.scale.setScalar(s);
  }
  /** Вещь в поезде, а мы в лесу: светят ближайшие ступени того вагона. Вплотную гаснут, там уже своя кнопка. */
  private steps(f: number, eye: Vector3, poses: readonly Pose[]): boolean {
    if (!f) return false; let near = 90, ok = false;
    for (let i = f > 0 ? f : 1; i <= (f > 0 ? f : CARS); i++) { const c = car(i), p = poses[i]; if (!c || !p) continue; for (let j = 0; j < c.steps.length; j++) { const q = c.steps[j]!; toWorld(p, q.x, c.floor + 0.7, q.z, L); const d = Math.hypot(L.x - eye.x, L.z - eye.z); if (d < near) { near = d; ok = true; this.pos.set(L.x, L.y, L.z); } } }
    return ok && near > 3;
  }
  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as ShaderMaterial).dispose(); }
}
