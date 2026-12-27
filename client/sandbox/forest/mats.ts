/** Материалы заготовок из сканов CC0 (assets/LICENSES.md). */
import { BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial, NoColorSpace, RepeatWrapping, SRGBColorSpace, TextureLoader, Vector2, type Texture } from 'three';

const L = new TextureLoader();
export async function tex(path: string, srgb: boolean): Promise<Texture> { const t = await L.loadAsync(`/assets/${path}.webp`); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace; return t; }
export interface Skin { scale: number; color?: string; normal?: number; rough?: number; metal?: number; /** проекция с трёх сторон, когда развёртки нет */ tri?: boolean; vertex?: boolean; env?: number }
/** Скан k1/<имя>_{diff,nor,arm}. */
export async function scan(name: string, o: Skin): Promise<MeshStandardMaterial> {
  const [map, nor, arm] = await Promise.all([tex(`textures/k1/${name}_diff`, true), tex(`textures/k1/${name}_nor`, false), tex(`textures/k1/${name}_arm`, false)]);
  for (const t of [map, nor, arm]) t.repeat.setScalar(o.tri ? 1 : o.scale);
  const m = new MeshStandardMaterial({ map, normalMap: nor, roughnessMap: arm, metalnessMap: arm, color: new Color(o.color ?? '#fff'), roughness: o.rough ?? 1, metalness: o.metal ?? 0, normalScale: new Vector2(1, 1).multiplyScalar(o.normal ?? 1), vertexColors: o.vertex ?? true, envMapIntensity: o.env ?? 1 });
  if (!o.tri) return m;
  const s0 = o.scale.toFixed(3), key = `forest-tri-${s0}`;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vOp, vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOp = position; vOn = normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vOp, vOn; uniform mat3 normalMatrix; vec3 zW; vec4 tri(sampler2D t){ vec3 p = vOp * ${s0}; return texture2D(t, p.zy) * zW.x + texture2D(t, p.xz) * zW.y + texture2D(t, p.xy) * zW.z; }`)
      .replace('#include <map_fragment>', 'zW = pow(abs(normalize(vOn)), vec3(5.)); zW /= zW.x + zW.y + zW.z; diffuseColor *= tri(map);')
      .replace('#include <roughnessmap_fragment>', 'vec4 zA = tri(roughnessMap); float roughnessFactor = roughness * zA.g;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * zA.b;')
      .replace('#include <normal_fragment_maps>', `{ vec3 p = vOp * ${s0}; vec2 a = texture2D(normalMap, p.zy).xy * 2. - 1., b = texture2D(normalMap, p.xz).xy * 2. - 1., c = texture2D(normalMap, p.xy).xy * 2. - 1.;
        normal = normalize(normal + normalMatrix * (vec3(0., a.y, a.x) * zW.x + vec3(b.x, 0., b.y) * zW.y + vec3(c.x, c.y, 0.) * zW.z) * normalScale.x); }`);
  };
  m.customProgramCacheKey = () => key; return m;
}
/** Скан целого предмета: сетка .bin с описанием .json и три текстуры. */
export async function thing(name: string, o: { env?: number; rough?: number }): Promise<Mesh> {
  const [d, b, map, nor, arm] = await Promise.all([fetch(`/assets/models/forest/${name}.json`).then((r) => r.json() as Promise<Record<'p' | 'n' | 'u' | 'i', number[]>[]>), fetch(`/assets/models/forest/${name}.bin`).then((r) => r.arrayBuffer()), tex(`models/forest/${name}_diff`, true), tex(`models/forest/${name}_nor_gl`, false), tex(`models/forest/${name}_arm`, false)]);
  for (const t of [map, nor, arm]) { t.flipY = false; t.needsUpdate = true; }
  const q = d[0]!, g = new BufferGeometry(), f = (k: 'p' | 'n' | 'u', n: number) => new BufferAttribute(new Float32Array(b, q[k][0]!, q[k][1]! * n), n);
  g.setAttribute('position', f('p', 3)); g.setAttribute('normal', f('n', 3)); g.setAttribute('uv', f('u', 2)); g.setIndex(new BufferAttribute(new Uint16Array(b, q.i[0]!, q.i[1]!), 1));
  return new Mesh(g, new MeshStandardMaterial({ map, normalMap: nor, roughnessMap: arm, metalnessMap: arm, roughness: o.rough ?? 1, metalness: 1, envMapIntensity: o.env ?? 1 }));
}
