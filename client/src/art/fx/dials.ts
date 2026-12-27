/** Циферблаты, шкала рации и таблички кабины: один лист loco-cab-dials.ktx2 на все. */
import { MeshStandardMaterial, SRGBColorSpace, type Mesh, type Object3D, type Texture } from 'three';
import { texture } from '../assets.ts';

/** Своего запечённого света у листа нет: слабое свечение по рисунку стоит вместо света лампы и гаснет вместе с ней (engine.glow). Фонарь и топка светят на него по-настоящему. */
const LOOK: Record<string, [glow: number, power: number]> = { 'glow.dials': [0xffc48a, 0.22], 'glow.scale': [0xffa648, 1.1] };

/** Зовёт createFurnace: материалы должны встать до engine.glow.add. */
export function dressDials(cab: Object3D): MeshStandardMaterial[] {
  const made: MeshStandardMaterial[] = [], is = (o: Object3D, n: string): boolean => o.name.startsWith(n) || !!o.parent?.name.startsWith(n);
  for (const [name, [emissive, emissiveIntensity]] of Object.entries(LOOK)) {
    const m = new MeshStandardMaterial({ name, roughness: 0.55, metalness: 0, emissive, emissiveIntensity }); let used = false;
    cab.traverse((o) => { const q = o as Mesh; if (q.isMesh && (is(o, name) || (name === 'glow.dials' && is(o, 'mv.water')))) { q.material = m; q.castShadow = false; used = true; } });
    if (used) made.push(m); else m.dispose();
  }
  if (made.length) void texture('models/loco-cab-dials.ktx2').then((t: Texture) => { t.colorSpace = SRGBColorSpace; for (const m of made) { m.map = m.emissiveMap = t; m.needsUpdate = true; } });
  return made;
}
