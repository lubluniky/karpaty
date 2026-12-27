/** Свет сцены: полусфера, луна, прожектор с единственной картой теней, два без тени, три лампы. Плюс помещения, группы яркости и отражения. */
import { Color, DataTexture, DirectionalLight, HemisphereLight, LinearFilter, MathUtils, Matrix4, PMREMGenerator, PointLight as Lamp, Scene, SpotLight, Vector3, type Vector4, type Camera, type Material, type MeshStandardMaterial, type Object3D, type Texture, type WebGLRenderer } from 'three';
import { fogU, litU, nowhere, ROOMS } from './chunks.ts';
import { near, Picker, rank, type Lit, type Slot } from './lights.ts';
import { BEAMS, LAYER_SHADOW, shared } from './shared.ts';
import type { Glow, Light, Mood, Room } from './types.ts';

const POINT_DECAY = 1.8, SPOT_DECAY = 1.5, ENV = 128;
/** Цвет запечённых ламп и топки: в карте лежит только сила. */
const LAMP = new Color('#ffb46a'), FIRE = new Color('#e78c3f'), /** отсвет огня от зелёных стен и досок */ BOUNCE = new Color('#c08a58');

class Group implements Glow {
  level = 1; private seen = NaN;
  private readonly mats = new Map<MeshStandardMaterial, { map: number; bulb: number }>();
  add(root: Object3D): void {
    root.traverse((o) => { for (const m of materials(o) as MeshStandardMaterial[]) if (!this.mats.has(m) && (m.lightMap || (m.emissive && m.emissive.getHex() !== 0))) this.mats.set(m, { map: m.lightMapIntensity, bulb: m.emissiveIntensity }); });
    this.seen = NaN;
  }
  apply(): void {
    if (this.seen === this.level) return;
    this.seen = this.level;
    for (const [m, b] of this.mats) { m.lightMapIntensity = b.map * this.level; m.emissiveIntensity = b.bulb * this.level; }
  }
}
export function materials(o: Object3D): Material[] { const m = (o as { material?: Material | Material[] }).material; return m ? (Array.isArray(m) ? m : [m]) : []; }

export class Lighting {
  readonly key = new SpotLight();
  private readonly hemi = new HemisphereLight();
  private readonly moon = new DirectionalLight();
  private readonly spots: SpotLight[];
  private readonly lamps: Lamp[] = [];
  private readonly list: Lit[] = [];
  private readonly keyPick = new Picker(1, 'spot', rank);
  private readonly spotPick = new Picker(BEAMS - 1, 'spot', near);
  /** Лампы того помещения, где глаза, всегда первые: иначе лампы соседнего вагона или станции отбирали место у топки, и она загоралась рывком. */
  private readonly lampPick = new Picker(3, 'point', (a, at) => { near(a, at); if (this.home !== null && a.l.parent === this.home) a.s *= 60; }); private home: Object3D | null = null;
  private readonly rooms: Room[] = [];
  private readonly nearRooms: (Room | null)[] = Array.from({ length: ROOMS }, () => null);
  private readonly roomRank = new Float64Array(ROOMS);
  private readonly groups = new Map<string, Group>(); private readonly groupList: Group[] = [];
  private readonly shiny = new Map<MeshStandardMaterial, number>();
  private outside: Texture | null = null; private env: Texture | null = null; private envDip = 1;
  /** 1 — глаза в кабине паровоза: дымка темнее и синее, на ней светится только луч. */
  clear = 0; private readonly shade = new Color();
  private readonly cookie = flashlight(); private readonly plain = white();
  private readonly renderer: WebGLRenderer; private readonly scene: Scene;
  private readonly m = new Matrix4(); private readonly v = new Vector3(); private readonly s = new Vector3();
  /** Одно и то же число ламп в сцене навсегда: иначе three пересобирает шейдеры. */

  constructor(renderer: WebGLRenderer, scene: Scene) {
    this.renderer = renderer; this.scene = scene;
    this.spots = [this.key, new SpotLight(), new SpotLight()];
    const sh = this.key.shadow;
    this.key.castShadow = true; this.key.map = this.cookie;
    sh.mapSize.set(1024, 1024); sh.camera.near = 0.12; sh.bias = -0.0015; sh.normalBias = 0.02; sh.radius = 1.8;
    sh.camera.layers.enable(LAYER_SHADOW);
    renderer.shadowMap.enabled = true;
    for (const l of this.spots) { l.intensity = 0; l.decay = SPOT_DECAY; l.position.set(0, -999, 0); scene.add(l, l.target); }
    for (let i = 0; i < 3; i++) { const l = new Lamp(0xffffff, 0, 1, POINT_DECAY); l.position.set(0, -999, 0); this.lamps.push(l); scene.add(l); }
    scene.add(this.hemi, this.moon, this.moon.target);
  }

  add(l: Light): void { if (!this.list.some((a) => a.l === l)) this.list.push({ l, pos: new Vector3(), dir: new Vector3(0, 0, 1), s: 0.5 }); }
  remove(l: Light): void {
    const i = this.list.findIndex((a) => a.l === l);
    if (i < 0) return;
    const a = this.list.splice(i, 1)[0]!;
    this.keyPick.drop(a); this.spotPick.drop(a); this.lampPick.drop(a);
  }
  addRoom(r: Room): void { if (!this.rooms.includes(r)) this.rooms.push(r); }
  removeRoom(r: Room): void { const i = this.rooms.indexOf(r); if (i >= 0) this.rooms.splice(i, 1); }
  glow(name: string): Glow { let g = this.groups.get(name); if (!g) { this.groups.set(name, (g = new Group())); this.groupList.push(g); } return g; }

  /** Начало координат сдвинулось: гаснущие лампы помнят старые места. */
  shift(dx: number, dz: number): void {
    for (const p of [this.keyPick, this.spotPick, this.lampPick]) for (const s of p.slots) { s.pos.x -= dx; s.pos.z -= dz; }
  }

  update(dt: number, camera: Camera, origin: Vector3, time: number, mood: Mood): void {
    const { hemi, moon, list, spots, lamps } = this, eye = this.s.setFromMatrixPosition(camera.matrixWorld);
    for (let i = 0; i < this.groupList.length; i++) this.groupList[i]!.apply();
    const flash = 1 + shared.uFlash.value * 6, m = shared.uMoon.value;
    hemi.color.copy(mood.sky); hemi.groundColor.copy(mood.ground); hemi.intensity = mood.ambient * flash;
    moon.color.copy(mood.moon); moon.intensity = mood.moonPower * m.w * flash;
    moon.position.set(m.x, m.y, m.z).multiplyScalar(100); moon.updateMatrixWorld();

    for (let i = 0; i < list.length; i++) {
      const a = list[i]!, { l } = a;
      if (l.parent) { a.pos.copy(l.pos).applyMatrix4(l.parent.matrixWorld); if (l.dir) a.dir.copy(l.dir).transformDirection(l.parent.matrixWorld); }
      else { a.pos.copy(l.pos).sub(origin); if (l.dir) a.dir.copy(l.dir).normalize(); }
    }
    const kp = this.keyPick;
    kp.update(dt, list, eye, time, null);
    // Пока тень догорает у прежнего, новый светит без неё; потом они плавно меняются местами.
    this.spotPick.update(dt, list, eye, time, kp.best && kp.slots[0]!.src === kp.best ? kp.best : null);
    this.lampPick.update(dt, list, eye, time, null);
    for (let i = 0; i < BEAMS; i++) {
      const s = i === 0 ? kp.slots[0]! : this.spotPick.slots[i - 1]!, l = spots[i]!;
      this.aim(l, s);
      shared.uBeamPos.value[i]!.set(s.pos.x, s.pos.y, s.pos.z, s.power > 0.01 ? s.range : 0);
      shared.uBeamDir.value[i]!.set(s.dir.x, s.dir.y, s.dir.z, Math.cos(s.angle));
      shared.uBeamColor.value[i]!.set(l.color.r * s.power, l.color.g * s.power, l.color.b * s.power, Math.cos(s.angle * (1 - s.soft)));
    }
    const lit = kp.slots[0]!.power > 0.01, sh = this.key.shadow;
    // Фонарь выключен — тень не рисуем вовсе.
    sh.autoUpdate = lit; if (sh.map === null) sh.needsUpdate = true;
    // Солнце светит издалека: ближняя граница тени у самой цели, иначе не хватит точности.
    const sun = kp.slots[0]!.sun; shared.uSunny.value = sun && lit ? 1 : 0;
    if (sun !== (sh.camera.near > 1)) { sh.camera.near = sun ? 68 : 0.12; sh.bias = sun ? -0.0003 : -0.0015; sh.camera.updateProjectionMatrix(); }
    this.key.map = kp.slots[0]!.cookie ?? (sun ? this.plain : this.cookie);
    for (let i = 0; i < 3; i++) {
      const s = this.lampPick.slots[i]!, l = lamps[i]!;
      l.intensity = s.power; l.position.copy(s.pos); l.distance = Math.max(0.1, s.range); l.color.setHex(s.color); l.decay = s.baked ? -POINT_DECAY : POINT_DECAY; l.updateMatrixWorld();
    }
    this.placeRooms(dt, eye);
    this.shade.setRGB(1 - 0.66 * this.clear, 1 - 0.4 * this.clear, 1 - 0.18 * this.clear); fogU.uFogA.value.copy(shared.uFogLow.value).multiply(this.shade); fogU.uFogB.value.copy(shared.uFogHigh.value).multiply(this.shade);
    fogU.uBeamGlow.value.x = mood.beams;
    const b = shared.uBake.value, B = litU.uBakeLight.value;
    B[0]!.copy(LAMP).multiplyScalar(b.x); B[1]!.copy(mood.moon).multiplyScalar(b.y * m.w * flash); B[2]!.copy(FIRE).multiplyScalar(b.z);
  }

  private aim(l: SpotLight, s: Slot): void {
    l.color.setHex(s.color); l.intensity = s.power; l.distance = Math.max(0.2, s.range); l.angle = MathUtils.clamp(s.angle, 0.05, 1.4); l.penumbra = s.soft; l.decay = s.hand ? -SPOT_DECAY : SPOT_DECAY;
    l.position.copy(s.pos); l.target.position.copy(s.pos).add(s.dir); l.updateMatrixWorld(); l.target.updateMatrixWorld();
  }

  private placeRooms(dt: number, eye: Vector3): void {
    const { rooms, nearRooms: best, roomRank: far, m, v } = this;
    best.fill(null); far.fill(1e18);
    for (let i = 0; i < rooms.length; i++) {
      const r = rooms[i]!, d = v.addVectors(r.min, r.max).multiplyScalar(0.5).applyMatrix4(r.object.matrixWorld).distanceToSquared(eye);
      for (let k = 0; k < ROOMS; k++) if (d < far[k]!) { for (let j = ROOMS - 1; j > k; j--) { far[j] = far[j - 1]!; best[j] = best[j - 1]!; } far[k] = d; best[k] = r; break; }
    }
    let home: Room | null = null, at = 0, count = 0; litU.uRoomUneven.value.x = 0; nowhere(fogU.uFogRoom.value);
    for (let k = 0; k < ROOMS; k++) {
      const r = best[k], M = litU.uRoom.value[k]!;
      if (!r) { nowhere(M); continue; }
      count++;
      // мир → оси предмета → коробка от −1 до 1
      M.copy(r.object.matrixWorld).invert();
      const hx = (r.max.x - r.min.x) / 2, hy = (r.max.y - r.min.y) / 2, hz = (r.max.z - r.min.z) / 2;
      m.set(1 / hx, 0, 0, -(r.min.x + hx) / hx, 0, 1 / hy, 0, -(r.min.y + hy) / hy, 0, 0, 1 / hz, -(r.min.z + hz) / hz, 0, 0, 0, 1);
      M.premultiply(m);
      const w = r.windows, row = litU.uRoomRow.value[k]!;
      if (w) { row.set((w.z - r.min.z - hz) / hz, w.step / hz, w.n - 1, w.w / 2 / hz); litU.uRoomPane.value[k]!.set((w.y - r.min.y - hy) / hy, w.h / 2 / hy, 0.12 / hy, 0.12 / hz); } else row.w = 0;
      const p = r.power * (r.glow ? r.glow.level : 1), two = r.lamps, half = litU.uRoomLamp.value[k]!, mean = two ? (two.level[0] + two.level[1]) / 2 : 0;
      // обе погасли — делить нечего, доли ровные; место k переходит от комнаты к комнате, поэтому пишем его всегда
      if (two && mean > 1e-3) half.set(two.level[0] / mean, two.level[1] / mean, (two.z[0] - r.min.z - hz) / hz, (two.z[1] - r.min.z - hz) / hz); else half.set(1, 1, 0, 1);
      if (Math.abs(half.x - half.y) > 1e-3) litU.uRoomUneven.value.x = 1;
      litU.uRoomSky.value[k]!.copy(r.sky).multiplyScalar(p); litU.uRoomGround.value[k]!.copy(r.ground).multiplyScalar(p);
      litU.uRoomFire.value[k]!.copy(BOUNCE).multiplyScalar((r.fire ?? 0) * shared.uBake.value.z);
      v.copy(eye).applyMatrix4(M);
      if (Math.max(Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)) < 1) { home = r; at = k; fogU.uFogRoom.value.copy(M); }
    }
    if (dt > 0) { // руки: свет помещения перетекает за 0,3–0,4 с
      const [a, b] = litU.uHandRoom.value as [Vector4, Vector4], s = litU.uRoomSky.value[at]!, g = litU.uRoomGround.value[at]!, h = litU.uRoomLamp.value[at]!, f = litU.uRoomFire.value[at]!, on = home ? 1 : 0, lamp = home ? h.x + (h.y - h.x) * MathUtils.smoothstep(v.copy(eye).applyMatrix4(litU.uRoom.value[at]!).z, h.z, h.w) : 0, e = 1 - Math.exp(-dt * 7);
      a.set(a.x + (s.r * lamp + f.r * on - a.x) * e, a.y + (s.g * lamp + f.g * on - a.y) * e, a.z + (s.b * lamp + f.b * on - a.z) * e, a.w + (on - a.w) * e);
      b.set(b.x + (g.r * lamp + f.r * 0.6 * on - b.x) * e, b.y + (g.g * lamp + f.g * 0.6 * on - b.y) * e, b.z + (g.b * lamp + f.b * 0.6 * on - b.z) * e, 0);
    }
    fogU.uBeamGlow.value.y = home ? 1 : 0; this.home = home ? home.object : null;
    const info = litU.uRoomInfo.value; info.x = count;
    // Своя для помещения — лампа с parent в его коробке и в 0,3 м от неё. Лампа без parent принадлежит миру, даже если поезд едет сквозь неё.
    for (let i = 0; i < 3; i++) {
      const own = this.lampPick.slots[i]!.src; let out = 1;
      if (!own) continue;
      for (let k = 0; own.l.parent && k < count; k++) {
        const r = best[k]!; v.copy(this.lamps[i]!.position).applyMatrix4(litU.uRoom.value[k]!);
        if (Math.abs(v.x) < 1 + 0.6 / (r.max.x - r.min.x) && Math.abs(v.y) < 1 + 0.6 / (r.max.y - r.min.y) && Math.abs(v.z) < 1 + 0.6 / (r.max.z - r.min.z)) { out = 0; break; }
      }
      info.setComponent(i + 1, out);
    }
    // Отражения меняются в миг, когда блики притушены.
    const want = home?.env ?? this.outside;
    if (want && want !== this.env) { this.envDip = Math.max(0, this.envDip - dt * 6); if (this.envDip === 0 || dt === 0 || !this.env) { this.env = want; for (const s of this.shiny.keys()) s.envMap = want; } }
    else if (this.envDip < 1) this.envDip = Math.min(1, this.envDip + dt * 6);
    else return;
    for (const [s, base] of this.shiny) s.envMapIntensity = base * this.envDip;
  }

  reflects(root: Object3D): void {
    this.outside ??= this.night();
    this.env ??= this.outside;
    root.traverse((o) => { for (const s of materials(o) as MeshStandardMaterial[]) if (s.isMeshStandardMaterial && !this.shiny.has(s)) { this.shiny.set(s, s.envMapIntensity); s.envMap = this.env; s.needsUpdate = true; } });
  }
  /** at — в координатах сцены. */
  capture(at: Vector3, camera: Camera, near = 0.1, far = 80): Texture {
    // Рук в отражении нет, а туман и комната считаются от этой точки.
    const seen = camera.visible; camera.visible = false; this.placeRooms(0, at);
    const g = new PMREMGenerator(this.renderer), t = g.fromScene(this.scene, 0, near, far, { size: ENV, position: at }).texture;
    g.dispose(); camera.visible = seen; this.placeRooms(0, this.s.setFromMatrixPosition(camera.matrixWorld));
    return t;
  }
  /** Ночь за окном: тёмный низ, чуть светлее верх. */
  private night(): Texture {
    const s = new Scene(), h = new HemisphereLight(); s.add(h); s.background = new Color(shared.uFogHigh.value).lerp(shared.uFogLow.value, 0.5);
    const g = new PMREMGenerator(this.renderer), t = g.fromScene(s, 0, 0.1, 10, { size: ENV }).texture;
    g.dispose();
    return t;
  }
  /** Контекст вернулся: снятые отражения пропали вместе с ним. */
  regain(): void { for (const s of this.shiny.keys()) s.envMap = null; this.env = null; if (this.outside) { this.outside = this.night(); this.env = this.outside; for (const s of this.shiny.keys()) { s.envMap = this.env; } } }
  dispose(): void { this.key.shadow.dispose(); this.outside?.dispose(); this.cookie.dispose(); this.plain.dispose(); }
}

function white(): DataTexture { const t = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; }
/** Пятно старого фонаря: яркая середина, тёмное кольцо, светлый ободок, пыль на стекле. */
function flashlight(n = 128): DataTexture {
  const d = new Uint8Array(n * n * 4), ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n * 2 - 1, y = (j + 0.5) / n * 2 - 1, r = Math.hypot(x, y), a = Math.atan2(y, x), k = (j * n + i) * 4;
    let c = 1 - 0.28 * ss(0.3, 0.5, r) + 0.22 * ss(0.52, 0.72, r) * (1 - ss(0.76, 0.9, r));
    c *= 0.93 + 0.05 * Math.sin(a * 3 + 1 + r * 4) + 0.04 * Math.sin(a * 7 - r * 9); c *= 1 - 0.18 * Math.exp(-((x - 0.22) ** 2 + (y + 0.14) ** 2) * 90) - 0.12 * Math.exp(-((x + 0.35) ** 2 + (y - 0.2) ** 2) * 60);
    c *= 1 - ss(0.9, 1, r);
    d[k] = 255 * Math.min(1, c); d[k + 1] = 250 * Math.min(1, c); d[k + 2] = 238 * Math.min(1, c); d[k + 3] = 255;
  }
  const t = new DataTexture(d, n, n); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true;
  return t;
}
