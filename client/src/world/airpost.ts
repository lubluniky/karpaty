/** Вывод с воздухом, пока нет плёнки forge-2-look: туман, лучи и дым поверх кадра, тон как у вывода по умолчанию. Плёнке воздух отдаём как world.air. */
import { ShaderMaterial, type Texture } from 'three';
import { drawFull, FULL_VERTEX } from '../engine/index.ts';
import type { Post } from '../engine/types.ts';
import type { Air } from './air/index.ts';

export function airPost(air: Air): Post {
  const m = new ShaderMaterial({
    name: 'air-out', uniforms: { tMap: { value: null as Texture | null }, uExposure: { value: 1 }, ...air.uniforms }, depthTest: false, depthWrite: false, toneMapped: false, vertexShader: FULL_VERTEX,
    fragmentShader: /* glsl */`
      uniform sampler2D tMap; uniform float uExposure; varying vec2 vUv;
      ${air.glsl}
      void main() {
        vec3 c = max(airOver(texture2D(tMap, vUv).rgb, vUv) * uExposure, 0.);
        c = clamp((c * (2.51 * c + .03)) / (c * (2.43 * c + .59) + .14), 0., 1.);
        c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
        float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        gl_FragColor = vec4(c + (n - .5) / 255., 1.);
      }`,
  });
  return {
    depth: true,
    // Луч рисует воздух: свечение тумана движка гасим, иначе он нарисуется дважды.
    render(f, e) { e.mood.beams = 0; air.render(f, e); m.uniforms['tMap']!.value = f.color; m.uniforms['uExposure']!.value = e.mood.exposure; drawFull(e.renderer, m, null); },
    dispose() { m.dispose(); },
  };
}
