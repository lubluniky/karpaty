/** Снимки елей для дали: на загрузке каждую рисуем с четырёх сторон и складываем в общий лист 1536×1536. Глубина нужна только на время съёмки. */
import { Color, DoubleSide, FramebufferTexture, GLSL3, LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, RawShaderMaterial, Scene, Vector2, WebGLRenderTarget, type BufferGeometry, type Texture, type WebGLRenderer } from 'three';
import { common, far, ROWS, VIEWS } from './material.ts';
import { SOLIDS } from './textures.ts';

const W = 192, H = 512;
export function shootFar(r: WebGLRenderer, trees: { geo: BufferGeometry; r: number; h: number }[], old: Texture | null): Texture {
  old?.dispose(); const rt = new WebGLRenderTarget(W, H, { depthBuffer: true }), sheet = new FramebufferTexture(W * 8, H * ROWS), corner = new Vector2();
  sheet.minFilter = LinearMipmapLinearFilter; sheet.magFilter = LinearFilter; sheet.generateMipmaps = true; sheet.anisotropy = 2; sheet.flipY = false;
  const mat = new RawShaderMaterial({ glslVersion: GLSL3, side: DoubleSide, uniforms: { uAlb: common.uAlb, uNeedle: common.uNeedle, uCap: common.uCap }, vertexShader: /* glsl */`
    in vec3 position; in vec2 uv; in vec4 aA; in vec4 aB; uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix; out vec3 vU; out vec2 vA;
    void main() { vU = vec3(uv, aB.x); vA = vec2(aA.x, aA.w); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`, fragmentShader: /* glsl */`
    precision highp float; precision highp sampler2DArray; uniform sampler2DArray uAlb; uniform vec4 uNeedle; uniform vec4 uCap; in vec3 vU; in vec2 vA; out vec4 o;
    void main() { bool leaf = vU.z > ${SOLIDS.toFixed(1)} - .5; vec4 t = texture(uAlb, vec3(vU.xy, floor(vU.z + .5))); if (leaf && t.a < .4) discard; vec3 c = t.rgb * (leaf ? uNeedle.rgb : vec3(1.)); c *= vA.x; o = vec4(sqrt(c), 1.); }` });
  const scene = new Scene(), cam = new OrthographicCamera(), back = r.getRenderTarget(), color = new Color(), alpha = r.getClearAlpha(), auto = r.autoClear; r.getClearColor(color);
  r.setClearColor(0x000000, 0); r.autoClear = true;
  trees.forEach((t, k) => {
    const m = new Mesh(t.geo, mat); m.frustumCulled = false; scene.add(m); far.uSize.value[k]!.set(t.r, t.h, 0, 0);
    cam.left = -t.r; cam.right = t.r; cam.bottom = 0; cam.top = t.h; cam.near = 0.1; cam.far = 80; cam.updateProjectionMatrix();
    for (let v = 0; v < VIEWS; v++) { const a = (v / VIEWS) * Math.PI * 2, id = k * VIEWS + v; cam.position.set(Math.sin(a) * 40, 0, Math.cos(a) * 40); cam.lookAt(0, 0, 0); r.setRenderTarget(rt); r.render(scene, cam); r.copyTextureToTexture(rt.texture, sheet, null, corner.set((id % 8) * W, ((id / 8) | 0) * H)); }
    scene.remove(m);
  });
  r.setRenderTarget(back); rt.dispose(); r.setClearColor(color, alpha); r.autoClear = auto; mat.dispose(); far.uFar.value = sheet; return sheet;
}
