/** Материалы поляны: фактура считается из общего 3D-шума прямо в шейдере, картинок нет. */
import { MeshStandardMaterial, type MeshStandardMaterialParameters } from 'three';
import { noise3 } from '../../src/art/fx/index.ts';

export const T = { value: 0 };
const common = /* glsl */ `
uniform sampler3D uNoise; uniform float uTime; varying vec3 vOP, vWP; varying vec3 vON;
vec3 bumpN(vec3 P, vec3 N, float h, float k) { vec3 sx = dFdx(P), sy = dFdy(P), r1 = cross(sy, N), r2 = cross(N, sx); float d = dot(sx, r1); vec3 g = sign(d) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(d) * N - k * g); }
`;

/**
 * color: код, меняющий diffuseColor.rgb и заполняющий float h (высота для рельефа, метры) и rough.
 * vert: код после begin_vertex, меняет transformed. emit: добавка к totalEmissiveRadiance.
 */
export function solid(p: MeshStandardMaterialParameters, c: { color?: string; vert?: string; vhead?: string; emit?: string; head?: string; bump?: number }): MeshStandardMaterial {
  const m = new MeshStandardMaterial(p);
  m.onBeforeCompile = (s) => {
    s.uniforms.uNoise = { value: noise3() }; s.uniforms.uTime = T;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nuniform float uTime; varying vec3 vOP, vWP; varying vec3 vON;\n${c.vhead ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvOP = position; vON = normal; ${c.vert ?? ''}
        #ifdef USE_INSTANCING\n vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;\n #else\n vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;\n #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${common}${c.head ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\nfloat h = 0.0, rough = roughness;\n${c.color ?? ''}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <normal_fragment_maps>', c.bump ? `normal = bumpN(-vViewPosition, normal, h, ${c.bump.toFixed(3)});` : '')
      .replace('#include <emissivemap_fragment>', c.emit ?? '');
  };
  m.customProgramCacheKey = () => JSON.stringify(c);
  return m;
}
