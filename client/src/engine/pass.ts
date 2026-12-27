/** Полноэкранный проход и вывод по умолчанию, пока нет engine/post. */
import { BufferAttribute, BufferGeometry, Camera, Mesh, Scene, ShaderMaterial, type Material, type Texture, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import type { Engine, Frame, Post } from './types.ts';

const scene = new Scene(), camera = new Camera(), geo = new BufferGeometry();
geo.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const mesh = new Mesh(geo);
mesh.frustumCulled = false; scene.add(mesh); scene.matrixWorldAutoUpdate = false;

/** Нарисовать материал на весь target (null — экран). Вершинный шейдер — FULL_VERTEX, в нём vUv. */
export function drawFull(r: WebGLRenderer, m: Material, target: WebGLRenderTarget | null): void {
  mesh.material = m;
  const clear = r.autoClear;
  r.autoClear = false; r.setRenderTarget(target); r.render(scene, camera); r.autoClear = clear;
}
export const FULL_VERTEX = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';

export function plainPost(): Post {
  const m = new ShaderMaterial({
    uniforms: { tMap: { value: null as Texture | null }, uExposure: { value: 1 } }, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: FULL_VERTEX,
    fragmentShader: /* glsl */`
      uniform sampler2D tMap; uniform float uExposure; varying vec2 vUv;
      void main() {
        vec3 c = max( texture2D( tMap, vUv ).rgb * uExposure, 0.0 );
        c = clamp( ( c * ( 2.51 * c + 0.03 ) ) / ( c * ( 2.43 * c + 0.59 ) + 0.14 ), 0.0, 1.0 );
        c = mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );
        float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
        gl_FragColor = vec4( c + ( n - 0.5 ) / 255.0, 1.0 );
      }`,
  });
  return {
    render(f: Frame, e: Engine) { m.uniforms.tMap!.value = f.color; m.uniforms.uExposure!.value = e.mood.exposure; drawFull(e.renderer, m, null); },
    dispose() { m.dispose(); },
  };
}
