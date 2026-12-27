/** Окно диспетчерской в главах 4 и 5: на него едут и идут, а лампа внутри наружу почти не светит. Тёплый проём и отсвет на снегу — одна сетка вместо стекла: ни лампы, ни лишнего вызова.
 * Вплотную гаснет: через это окно смотрят в комнату. Изнутри его нет вовсе, и с рассветом тоже. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, MeshBasicMaterial, type Material, type Object3D } from 'three';
import type { World } from '../world/types.ts';
import { smooth } from './math.ts';

/** Проём в осях дома (tools/places/office.py: GLASS, Z1) и лампа за ним; свет на снегу тянется на FAR м. */
const X0 = 9.5, X1 = 14.5, Y0 = -0.05, Y1 = 1.25, Z = 8.5, LAMP = [12, 0.95] as const, FAR = 6;
/** Сетка: проём и полоса снега под ним; ground — высота земли в осях дома. */
export function warm(ground: (x: number, z: number) => number): BufferGeometry {
  const at: number[] = [], tint: number[] = [], index: number[] = [];
  const sheet = (n: number, m: number, put: (u: number, v: number) => [number, number, number, number]): void => {
    const k = at.length / 3; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const [x, y, z, p] = put(i / n, j / m); at.push(x, y, z); tint.push(p, p * 0.5, p * 0.17); }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = k + j * (n + 1) + i; index.push(a, a + 1, a + n + 2, a, a + n + 2, a + n + 1); }
  };
  sheet(20, 6, (u, v) => { const x = X0 + (X1 - X0) * u, y = Y0 + (Y1 - Y0) * v, d = Math.hypot((x - LAMP[0]) * 0.55, y - LAMP[1]); return [x, y, Z, 0.16 + 0.75 * Math.exp(-d * d * 2.2)]; });
  // Лицом вверх, поэтому по z идём от дома к зрителю в обратном порядке строк.
  sheet(16, 12, (u, v) => { const far = (1 - v) * FAR, wide = 1 + far * 0.16, x = LAMP[0] + (u - 0.5) * (X1 - X0) * wide, z = Z + 0.35 + far; return [x, ground(x, z) + 0.04, z, 0.13 * smooth(0, 0.9, far) * (1 - smooth(0.8, FAR, far)) * smooth(0, 0.3, u) * smooth(0, 0.3, 1 - u)]; });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(tint), 3)); g.setIndex(index); return g;
}

/** Сколько света видно оттуда, где глаза; x, z — в осях дома. */
export const seen = (x: number, z: number): number => (z <= Z + 0.2 ? 0 : smooth(6, 11, Math.hypot(x - LAMP[0], z - Z)));

export class Pane {
  private mesh: Mesh | null = null; private glass: Object3D | null = null; private at: { x: number; z: number; yaw: number } | null = null;
  /** Дом грузится вместе с главой: ждём его модель, потом один раз ставим сетку на место стекла. */
  update(on: boolean, w: World, scene: Object3D, eye: { x: number; z: number }): void {
    if (!on) { if (this.mesh) this.dispose(); return; } if (!this.mesh?.parent) this.put(w, scene); const m = this.mesh, p = this.at; if (!m || !p) return;
    const dx = eye.x - p.x, dz = eye.z - p.z, s = Math.sin(p.yaw), c = Math.cos(p.yaw), k = seen(dx * c - dz * s, dz * c + dx * s);
    (m.material as MeshBasicMaterial).opacity = k; m.visible = k > 0.01; this.glass!.visible = !m.visible;
  }
  private put(w: World, scene: Object3D): void {
    this.dispose(); const p = w.data.places.find((q) => q.id === 'office'), root = p && scene.getObjectByName('place:office'); if (!p || !root) return;
    let glass: Object3D | null = null; root.traverse((n) => { if (((n as Mesh).material as Material | undefined)?.name === 'glass') glass = n; }); if (!glass) return;
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw), m = new Mesh(warm((x, z) => w.height(p.x + x * c + z * s, p.z + z * c - x * s) - p.y), new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.name = 'окно'; root.add(m); m.updateMatrixWorld(true); this.mesh = m; this.glass = glass; this.at = p;
  }
  dispose(): void { const m = this.mesh; if (m) { m.removeFromParent(); m.geometry.dispose(); (m.material as Material).dispose(); } if (this.glass) this.glass.visible = true; this.mesh = this.glass = this.at = null; }
}
