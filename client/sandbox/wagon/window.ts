/** Временное стекло до forge/glass: снимок зеркала борта по вызову, капли, потёки, испарина. Всё сложением поверх улицы, без захвата кадра. */
import { CustomBlending, HalfFloatType, LinearFilter, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, Plane, ShaderMaterial, Vector3, Vector4, WebGLRenderTarget, type Object3D, type Texture } from 'three';
import { fogUniforms, type Engine } from '../../src/engine/index.ts';

export interface Pane { inside: number; steam: number; shoot(e: Engine, hide: Object3D[]): { calls: number; tris: number } }
export function pane(mesh: Mesh, normal: Vector3): Pane {
  const rt = new WebGLRenderTarget(1194, 834, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, samples: 4 }), cam = new PerspectiveCamera(), M = new Matrix4(), u = { ...fogUniforms(), tMirror: { value: rt.texture as Texture }, uM: { value: M }, uL: { value: new Matrix4() }, uT: { value: 0 }, uK: { value: new Vector4(1, 0.5, 1, 0) } };
  const m = new ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, vertexShader: /* glsl */`
    uniform mat4 uM, uL; varying vec4 vM; varying vec3 vW, vN, vL; void main(){ vL = (uL * modelMatrix * vec4(position, 1.)).xyz; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); vM = uM * w; gl_Position = projectionMatrix * viewMatrix * w; }`, fragmentShader: /* glsl */`
    uniform sampler2D tMirror; uniform float uT; uniform vec4 uK; varying vec4 vM; varying vec3 vW, vN, vL;
    vec3 h3(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
    float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h3(i).x, h3(i + vec2(1, 0)).x, f.x), mix(h3(i + vec2(0, 1)).x, h3(i + 1.).x, f.x), f.y); }
    vec3 drops(vec2 p, float s, float dens, float seed){ vec2 g = p * s, id = floor(g), f = fract(g) - .5; vec3 h = h3(id + seed); if (h.z > dens) return vec3(0.); float r = .1 + .3 * h.x * h.x; vec2 q = f - (h.xy - .5) * (.95 - 2. * r); q.y *= .86; q.x += sin(q.y * 9. + h.x * 20.) * .03; float d = length(q) / r; return vec3(q / r, smoothstep(1., .85, d)); }
    vec4 runs(vec2 p, float s, float dens, float seed){ vec2 g = p * vec2(s, s * .14); float c = floor(g.x), k = h3(vec2(c, seed)).x; g.y += uT * (.01 + .03 * k) + k * 7.; vec2 id = vec2(c, floor(g.y)), f = vec2(fract(g.x) - .5, fract(g.y)); vec3 h = h3(id + seed); if (h.z > dens) return vec4(0.);
      float x = f.x - (h.x - .5) * .5 - sin(p.y * 46. + h.x * 30.) * .1 - sin(p.y * 110. + h.y * 12.) * .035, y = (f.y - .14) * 7.1, r = .15, d = length(vec2(x, y)) / r, w = .07 * (1. - f.y) + .02; return vec4(vec2(x, y) / r, smoothstep(1., .8, d), smoothstep(w, w * .5, abs(x)) * step(.14, f.y) * smoothstep(1., .5, f.y)); }
    void main(){
      vec3 V = normalize(cameraPosition - vW); float cs = abs(dot(V, vN)), F = .2 + .8 * pow(1. - cs, 3.6), px = max(fwidth(vL.z), fwidth(vL.y)); vec2 p = vL.zy, uv = vM.xy / vM.w;
      vec2 wob = (vec2(vn(p * 7.), vn(p * 7. + 9.)) - .5) * .006; vec3 mir = texture2D(tMirror, uv + wob).rgb * .72 + texture2D(tMirror, uv + wob + vec2(.0042, .0015)).rgb * .28;
      float z = p.x, cell = abs(fract((z + 4.2) / 1.4) - .5) * 1.4, ed = min(.375 - cell, min(p.y - 1.955, 2.645 - p.y));
      float wet = smoothstep(.25, .75, vn(p * 5.) * .6 + vn(p * 13. + 4.) * .4); vec3 d = drops(p, 27., .2 * wet, 1.); if (d.z < .01) d = drops(p + .013, 58., .34 * wet, 7.) * vec3(1., 1., smoothstep(.35, .12, px * 58.)); if (d.z < .01) d = drops(p, 135., .1 + .4 * wet, 11.) * vec3(1., 1., .8 * smoothstep(.3, .1, px * 135.)); vec4 r = runs(p, 16., .55, 3.); if (r.z > .01) d = r.xyz;
      float clear = max(r.w, d.z), n = vn(p * 9.) * .6 + vn(p * 31.) * .4, steam = uK.y * (smoothstep(.16, -.01, ed) * .5 + smoothstep(2.3, 1.95, p.y) * .34 * (.4 + n) + .035) * (1. - clear * .9), dirt = vn(p * vec2(90., 24.)) * vn(p * 14.) * .02;
      vec3 night = vec3(.016, .021, .026), warm = vec3(1., .56, .22) * uK.x; float lens = smoothstep(-.9, .9, -d.y);
      vec3 col = mir * F * 1.35 * uK.x * (1. - d.z * .75) + (night * 1.6 + warm * .05) * steam + warm * dirt * .5;
      vec3 drop = night * (.15 + 1.5 * lens * lens) + warm * (.4 * smoothstep(.32, .0, length(d.xy - vec2(-.38, .46))) + .045 * smoothstep(.55, 1., length(d.xy)) * step(d.y, 0.));
      col += drop * d.z; float a = clamp(steam * .8 + d.z * .62 + F * .5 + .06, 0., 1.); gl_FragColor = vec4(col, a); }` });
  mesh.material = m; mesh.renderOrder = 60; const P = new Plane(), eye = new Vector3(), at = new Vector3(), up = new Vector3(), n = new Vector3(), q = new Vector4(), c4 = new Vector4(), rot = new Matrix4();
  const self: Pane = { inside: 1, steam: 0.5, shoot(e, hide) {
    const src = e.camera, r = e.renderer; n.copy(normal).transformDirection(mesh.parent!.matrixWorld); at.setFromMatrixPosition(mesh.matrixWorld); eye.setFromMatrixPosition(src.matrixWorld); const side = eye.clone().sub(at).reflect(n).negate().add(at); // отражённый глаз
    rot.extractRotation(src.matrixWorld); const look = new Vector3(0, 0, -1).applyMatrix4(rot).add(eye), target = at.clone().sub(look).reflect(n).negate().add(at); cam.position.copy(side); cam.up.copy(up.set(0, 1, 0).applyMatrix4(rot).reflect(n)); cam.lookAt(target); cam.near = src.near; cam.far = src.far; cam.updateMatrixWorld(); cam.projectionMatrix.copy(src.projectionMatrix);
    // чуть шире кадра, чтобы край не обрывался при покачивании
    M.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(cam.projectionMatrix).multiply(cam.matrixWorldInverse.copy(cam.matrixWorld).invert());
    P.setFromNormalAndCoplanarPoint(n, at).applyMatrix4(cam.matrixWorldInverse); c4.set(P.normal.x, P.normal.y, P.normal.z, P.constant - 0.004); const E = cam.projectionMatrix.elements; q.set((Math.sign(c4.x) + E[8]!) / E[0]!, (Math.sign(c4.y) + E[9]!) / E[5]!, -1, (1 + E[10]!) / E[14]!); c4.multiplyScalar(2 / c4.dot(q)); E[2] = c4.x; E[6] = c4.y; E[10] = c4.z + 1; E[14] = c4.w; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    const was = hide.map((o) => o.visible), t = r.getRenderTarget(), a = r.info.render.calls, b = r.info.render.triangles; hide.forEach((o) => (o.visible = false)); mesh.visible = false; r.setRenderTarget(rt); r.clear(); r.render(e.scene, cam); r.setRenderTarget(t); mesh.visible = true; hide.forEach((o, i) => (o.visible = was[i]!));
    return { calls: r.info.render.calls - a, tris: r.info.render.triangles - b };
  } };
  Object.defineProperty(self, 'time', { set: (v: number) => { (u.uL.value as Matrix4).copy(mesh.parent!.matrixWorld).invert(); u.uT.value = v; u.uK.value.set(self.inside, self.steam, 1, 0); } });
  return self;
}
