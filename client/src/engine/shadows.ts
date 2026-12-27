/**
 * Лунная тень из двух слоёв в одной карте. Неподвижное рисуется в кэш, когда центр ушёл на несколько метров или что-то изменилось;
 * живое — поверх копии кэша через кадр. Сетка карты привязана к текселям, поэтому края не дрожат при ходьбе.
 */
import { DepthTexture, DirectionalLight, LessEqualCompare, LinearFilter, Object3D, RedFormat, UnsignedIntType, Vector3, WebGLRenderTarget, type Camera, type Light, type WebGLRenderer } from 'three';
import { LAYER_SHADOW } from './shared.ts';

const DRIFT = 4, FAR = 160;
type Draw = (lights: Light[], scene: Object3D, camera: Camera) => void;
interface Mover { root: Object3D; was: boolean }

export class MoonShadow {
  readonly light = new DirectionalLight(0xffffff, 1);
  readonly movers: Mover[] = [];
  /** Полстороны квадрата, который накрывает карта, м. */
  radius = 30;
  /** Через сколько кадров обновлять живое. */
  every = 2;
  dirty = true;
  private stage = new Object3D();
  private still: WebGLRenderTarget | null = null;
  private live: WebGLRenderTarget | null = null;
  private dir = new Vector3(0, 1, 0);
  private right = new Vector3(); private up = new Vector3(); private look = new Vector3();
  private center = new Vector3(1e9, 0, 0);
  private age = 0; private tick = 0; private had = 0;

  constructor(private readonly renderer: WebGLRenderer) {
    const s = this.light.shadow;
    this.light.castShadow = true;
    s.autoUpdate = false; s.bias = -0.0004; s.radius = 1.6;
    s.camera.layers.enable(LAYER_SHADOW);
    s.camera.near = 1; s.camera.far = FAR;
    this.stage.matrixWorldAutoUpdate = false;
    this.size(1536);
    this.hook();
  }

  size(px: number): void {
    const s = this.light.shadow;
    if (this.live && s.mapSize.x === px) return;
    this.still?.depthTexture?.dispose(); this.still?.dispose(); this.live?.depthTexture?.dispose(); this.live?.dispose();
    s.mapSize.set(px, px);
    this.still = target(px); this.live = target(px);
    s.map = this.live; this.dirty = true;
  }

  /** Встаёт на место shadowMap.render. После возврата контекста three заводит его заново, тогда зовём ещё раз. */
  hook(): void {
    const { renderer, light } = this, map = renderer.shadowMap, draw = map.render.bind(map) as Draw;
    map.enabled = true; map.autoUpdate = false;
    let copy = false;
    const clear = renderer.clear.bind(renderer);
    const instead = () => { if (copy) this.copy(); else clear(); };
    const pass = (lights: Light[], what: Object3D, camera: Camera) => { map.needsUpdate = true; light.shadow.needsUpdate = true; draw(lights, what, camera); };
    (map as unknown as { render: Draw }).render = (lights, scene, camera) => {
      if (lights.length === 0 || !lights.includes(light)) return;
      const { movers } = this, dirty = this.dirty;
      // Пусто и было пусто: на карте уже всё верно.
      if (!dirty && ((this.tick++ % this.every) !== 0 || (movers.length === 0 && this.had === 0))) return;
      if (dirty) {
        for (let i = 0; i < movers.length; i++) { const m = movers[i]!; m.was = m.root.visible; m.root.visible = false; }
        light.shadow.map = this.still; pass(lights, scene, camera);
        for (let i = 0; i < movers.length; i++) { const m = movers[i]!; m.root.visible = m.was; }
        this.dirty = false; this.age = 0;
      }
      const kids = this.stage.children; kids.length = 0;
      for (let i = 0; i < movers.length; i++) kids.push(movers[i]!.root);
      this.had = kids.length;
      light.shadow.map = this.live; copy = true; renderer.clear = instead;
      try { pass(lights, this.stage, camera); } finally { copy = false; renderer.clear = clear; }
    };
    this.dirty = true;
  }

  private copy(): void {
    const { renderer } = this, gl = renderer.getContext() as WebGL2RenderingContext, n = this.light.shadow.mapSize.x;
    const from = (renderer.properties.get(this.still) as { __webglFramebuffer: WebGLFramebuffer }).__webglFramebuffer;
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    gl.blitFramebuffer(0, 0, n, n, 0, 0, n, n, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
  }

  add(root: Object3D): void { for (const m of this.movers) if (m.root === root) return; this.movers.push({ root, was: true }); this.dirty = true; }
  remove(root: Object3D): void { const i = this.movers.findIndex((m) => m.root === root); if (i >= 0) { this.movers.splice(i, 1); this.dirty = true; } }

  update(dt: number, focus: Vector3, moon: { x: number; y: number; z: number }): void {
    for (let i = this.movers.length - 1; i >= 0; i--) if (this.movers[i]!.root.parent === null) this.movers.splice(i, 1);
    // Раз в три секунды перерисовываем и без повода: LOD сменился, кто-то забыл сказать.
    if ((this.age += dt) > 3) this.dirty = true;
    const { dir, right, up, look, light, center } = this, cam = light.shadow.camera;
    look.set(moon.x, moon.y, moon.z).normalize();
    const turned = dir.dot(look) < 0.99995, moved = Math.hypot(center.x - focus.x, center.y - focus.y, center.z - focus.z) > DRIFT;
    if (!turned && !moved && cam.right === this.radius) return;
    this.dirty = true;
    if (turned) {
      dir.copy(look);
      right.set(0, 1, 0).cross(dir); if (right.lengthSq() < 1e-6) right.set(1, 0, 0); right.normalize();
      up.copy(dir).cross(right).normalize();
    }
    if (cam.right !== this.radius) { cam.left = cam.bottom = -this.radius; cam.right = cam.top = this.radius; cam.updateProjectionMatrix(); }
    const texel = (2 * this.radius) / light.shadow.mapSize.x, snap = (v: number, s: number) => Math.round(v / s) * s;
    light.shadow.normalBias = texel * 1.2;
    center.copy(focus);
    const a = snap(focus.dot(right), texel), b = snap(focus.dot(up), texel), c = snap(focus.dot(dir), 1);
    light.target.position.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(dir, c);
    light.position.copy(light.target.position).addScaledVector(dir, FAR / 2);
    light.updateMatrixWorld(); light.target.updateMatrixWorld();
  }

  dispose(): void { this.still?.depthTexture?.dispose(); this.still?.dispose(); this.live?.depthTexture?.dispose(); this.live?.dispose(); }
}

function target(px: number): WebGLRenderTarget {
  const t = new WebGLRenderTarget(px, px, { format: RedFormat }), d = new DepthTexture(px, px, UnsignedIntType);
  d.compareFunction = LessEqualCompare; d.minFilter = d.magFilter = LinearFilter; d.name = 'луна';
  t.depthTexture = d;
  return t;
}
