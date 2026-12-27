/** Материалы заготовки: сканы CC0 из assets/textures/cabin. Когда придут общие слои montage, останутся только имена. */
import { Color, DoubleSide, MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector2, type Texture } from 'three';
const loader = new TextureLoader(), wait: Promise<unknown>[] = [], cache = new Map<string, Texture>();
function tex(name: string, srgb: boolean, metres: number): Texture {
  const key = `${name}|${metres}`, old = cache.get(key); if (old) return old;
  let t!: Texture; wait.push(new Promise((ok, no) => { t = loader.load(`${import.meta.env.DEV ? '/' : '../'}assets/textures/cabin/${name}.webp`, ok, undefined, no); }));
  t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; t.repeat.set(1 / metres, 1 / metres); cache.set(key, t); return t;
}
export const loaded = () => Promise.all(wait);
/** Слой → метры на плитку, цвет, шероховатость, металл, сила рельефа. */
const L = {
  veneer: [1.2, '#ffffff', 0.62, 0, 0.6], floor: [2, '#ffffff', 0.9, 0, 1], leather: [0.8, '#ffffff', 0.86, 0, 1.3], brass: [0.6, '#e8c98c', 0.75, 0.95, 0.7],
  iron: [0.9, '#8d8a86', 0.9, 0.85, 1], enamel: [1.6, '#d8ccb0', 0.7, 0, 0.7], cloth: [0.5, '#ffffff', 1, 0, 1],
} as const;
export type Layer = keyof typeof L;
export function mat(n: Layer, o: { color?: string; metres?: number; rough?: number; normal?: number; two?: boolean; gain?: number } = {}): MeshStandardMaterial {
  const [m, c, r, me, no] = L[n], s = o.metres ?? m, k = o.normal ?? no;
  return new MeshStandardMaterial({ map: tex(`${n}_c`, true, s), normalMap: tex(`${n}_n`, false, s), roughnessMap: tex(`${n}_r`, false, s), color: new Color(o.color ?? c).multiplyScalar(o.gain ?? 1), roughness: o.rough ?? r, metalness: me, normalScale: new Vector2(k, k), vertexColors: true, ...(o.two ? { side: DoubleSide } : {}) });
}
