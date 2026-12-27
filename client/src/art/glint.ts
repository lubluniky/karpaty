/** Обломок рукояти ночью у ворот: чёрное железо на чёрном щебне. Пока лежит на земле, металл чуть светлее сам по себе, а на верхнем конце раз в три секунды проходит отблеск. */
import { AdditiveBlending, CanvasTexture, Sprite, SpriteMaterial, type Mesh, type MeshStandardMaterial, type Object3D } from 'three';

const EVERY = 3, FLASH = 0.7, TONE = [0.016, 0.019, 0.022] as const;
let star: CanvasTexture | null = null;
/** Мягкая точка и два тонких луча. */
function draw(): CanvasTexture {
  if (star) return star; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!;
  for (const [w, h, a] of [[1, 1, 0.9], [1.5, 0.1, 0.45], [0.1, 1.2, 0.3]] as const) {
    g.save(); g.translate(32, 32); g.scale(w, h); const r = g.createRadialGradient(0, 0, 0, 0, 0, w * h === 1 ? 9 : 15); r.addColorStop(0, `rgba(255,255,255,${a})`); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(-32, -32, 64, 64); g.restore();
  }
  return star = new CanvasTexture(c);
}
/** 0–1: насколько ярок отблеск на секунде t. */
export const flash = (t: number): number => { const k = (t % EVERY) / FLASH; return k < 1 ? Math.sin(k * Math.PI) ** 2 : 0; };

export class Glint {
  private readonly mine: MeshStandardMaterial[] = []; private readonly s: Sprite; private t = 0;
  /** o — сама модель, at — её верхний конец. */
  constructor(o: Object3D, at: readonly [number, number, number]) {
    o.traverse((n) => { const m = n as Mesh; if (!m.isMesh) return; const src = m.material as MeshStandardMaterial, c = src.clone(); c.onBeforeCompile = src.onBeforeCompile; c.customProgramCacheKey = src.customProgramCacheKey; c.emissive.setRGB(...TONE); c.color.multiplyScalar(1.6); m.material = c; this.mine.push(c); });
    this.s = new Sprite(new SpriteMaterial({ map: draw(), color: 0xe4eeff, blending: AdditiveBlending, depthWrite: false, transparent: true, fog: false })); this.s.name = 'glint'; this.s.scale.setScalar(0.075); this.s.position.set(...at); o.add(this.s);
  }
  update(dt: number, lies: boolean): void { this.t += dt; const k = lies ? flash(this.t) : 0; this.s.visible = k > 0.01; this.s.material.opacity = k * 0.5; for (const m of this.mine) m.emissiveIntensity = lies ? 1 : 0; }
  dispose(): void { this.s.material.dispose(); for (const m of this.mine) m.dispose(); }
}
