/**
 * Одна поверхность на весь поезд, станции и постройки: массив сканов, слой записан в вершине.
 * Цвет вершины: rgb — оттенок и грязь, a — номер слоя / 255. uv — в метрах плитки, uv1 — карта света (R лампы, G улица, B огонь, A затенение).
 */
import { MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, NoColorSpace, Vector3, type CompressedArrayTexture, type Texture } from 'three';

export interface SurfaceSet { name: string; color: CompressedArrayTexture; nrm: CompressedArrayTexture; layers: string[] }
export interface SurfaceOptions {
  lightMap?: Texture | null;
  /** Яркость, при которой запечённый канал равен 1: лампы, улица, огонь. Пишет bl.export в json рядом с моделью. */
  scale?: readonly number[];
  /** 0–1: насколько всё мокрое. Темнее, глаже. */
  wet?: number;
}

export function prepareSurface(name: string, color: CompressedArrayTexture, nrm: CompressedArrayTexture, layers: string[], anisotropy: number): SurfaceSet {
  for (const t of [color, nrm]) { t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = anisotropy; t.needsUpdate = true; }
  color.colorSpace = SRGBColorSpace; nrm.colorSpace = NoColorSpace;
  return { name, color, nrm, layers };
}

/** Освещённость в карте движка: корень, 1 = 4. Здесь переводим свою шкалу в его: E(белая стена) × π / 4, под корнем. */
const toEngine = (s: number) => Math.sqrt((s * Math.PI) / 4);

export function surfaceMaterial(set: SurfaceSet, o: SurfaceOptions = {}): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 1, metalness: 1, vertexColors: true, fog: true });
  const s = o.scale ?? [1, 1, 1], u = {
    uSurfColor: { value: set.color }, uSurfNrm: { value: set.nrm }, uSurfWet: { value: o.wet ?? 0 },
    uBakeK: { value: new Vector3(toEngine(s[0] ?? 1), toEngine(s[1] ?? 1), toEngine(s[2] ?? 1)) },
  };
  if (o.lightMap) { m.lightMap = o.lightMap; o.lightMap.channel = 1; }
  m.userData.surface = u;
  m.onBeforeCompile = (p) => {
    Object.assign(p.uniforms, u);
    p.vertexShader = p.vertexShader
      .replace('#include <common>', '#include <common>\nflat out float vLayer;\nout vec2 vTile;\nattribute vec2 uv0Tile;'.replace('\nattribute vec2 uv0Tile;', ''))
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvLayer = floor( color.a * 255.0 + 0.5 );\nvTile = uv;');
    p.fragmentShader = p.fragmentShader
      .replace('#include <common>', /* glsl */`#include <common>
flat in float vLayer;
in vec2 vTile;
uniform mediump sampler2DArray uSurfColor;
uniform mediump sampler2DArray uSurfNrm;
uniform float uSurfWet;
uniform vec3 uBakeK;`)
      .replace('#include <color_fragment>', /* glsl */`
vec3 zTile = vec3( vTile, vLayer );
vec4 zNrm = texture( uSurfNrm, zTile );
diffuseColor = vec4( diffuseColor.rgb * texture( uSurfColor, zTile ).rgb * vColor.rgb * ( 1.0 - 0.35 * uSurfWet ), 1.0 );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * mix( zNrm.b, zNrm.b * 0.35, uSurfWet );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * zNrm.a;')
      // Касательные из производных, как у three без атрибута tangent; зелёный канал вверх, v в glTF вниз.
      .replace('#include <normal_fragment_maps>', /* glsl */`
{
  vec3 q0 = dFdx( - vViewPosition ), q1 = dFdy( - vViewPosition );
  vec2 s0 = dFdx( vTile ), s1 = dFdy( vTile );
  vec3 a = cross( q1, normal ), b = cross( normal, q0 );
  vec3 T = a * s0.x + b * s1.x, B = a * s0.y + b * s1.y;
  float k = inversesqrt( max( max( dot( T, T ), dot( B, B ) ), 1e-12 ) );
  vec2 n = zNrm.rg * 2.0 - 1.0;
  float z = sqrt( max( 0.0, 1.0 - dot( n, n ) ) );
  normal = normalize( T * ( k * n.x * faceDirection ) - B * ( k * n.y * faceDirection ) + normal * max( z, 0.2 ) );
}`)
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>');
    // Своя шкала карты света — до того, как движок разложит её на лампы, улицу и огонь.
    const at = 'vec4 lightMapTexel = texture2D( lightMap, vLightMapUv );';
    p.fragmentShader = p.fragmentShader.replace('#include <lights_fragment_maps>', () => lightChunk(at));
  };
  m.customProgramCacheKey = () => 'surface-1';
  return m;
}
import { ShaderChunk } from 'three';
function lightChunk(at: string): string {
  const c = ShaderChunk.lights_fragment_maps;
  if (!c.includes(at)) throw new Error('three изменился: нет lightMapTexel');
  return c.replace(at, `${at}\nlightMapTexel.rgb *= uBakeK;`);
}
