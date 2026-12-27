/** Временные модели нужного размера, пока montage не прислал свои: темнота, силуэты, форма. Стирается целиком, как только придёт client/src/art. */
import { BoxGeometry, CapsuleGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, MeshStandardMaterial, Object3D, SphereGeometry, Vector2, Vector3, type BufferGeometry, type Material } from 'three';
import { Anim } from '../../net/proto.gen.ts';
import type { ActorView, Art, HandsView, PartnerView, PropView, TrainView } from '../art.ts';
import { TRAIN } from '../train.ts';

const std = (color: number, roughness = 0.8, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
const M = { wood: std(0x4a2f1c, 0.55), floor: std(0x33261b, 0.9), iron: std(0x1b1d1f, 0.5, 0.7), brass: std(0x8a6a2c, 0.35, 0.9), skin: std(0xb98a6d, 0.6), mustard: std(0x8a6414, 0.9), navy: std(0x1c2b45, 0.9), dark: std(0x14161a, 0.9), coat: std(0x0b0c0e, 0.95), pale: std(0x3b3936, 0.7), grey: std(0x6e6c68, 0.95), face: std(0xa39d92, 0.75), leather: std(0x3a1d14, 0.45), bark: std(0x3b2b20, 0.95), glow: new MeshStandardMaterial({ color: 0x221508, emissive: 0xffb060, emissiveIntensity: 3 }), fire: new MeshStandardMaterial({ color: 0x100500, emissive: 0xff5a14, emissiveIntensity: 4 }), paper: std(0xb7a67c, 0.8) };
const put = (g: BufferGeometry, m: Material, p: Object3D, x = 0, y = 0, z = 0, cast = true) => { const o = new Mesh(g, m); o.position.set(x, y, z); o.castShadow = cast; o.receiveShadow = true; p.add(o); return o; };
const box = (w: number, h: number, d: number) => new BoxGeometry(w, h, d), tube = (r: number, l: number, s = 16) => new CylinderGeometry(r, r, l, s), pill = (r: number, l: number) => new CapsuleGeometry(r, l, 6, 14);

/** Человек из овалов: достаточно, чтобы узнать походку и куртку. */
class Figure implements PartnerView {
  readonly root = new Group(); private readonly hips = new Group(); private readonly head = new Group(); private readonly arm: Group[] = []; private readonly leg: Group[] = []; private readonly held = new Group(); private state = 0; private t = 0; private p = 0; private v = 0;
  constructor(jacket: Material, legs: Material, face: Material, private readonly thin = 1, private readonly eerie = false) {
    this.root.add(this.hips); this.hips.position.y = 0.92; const k = thin;
    put(new LatheGeometry([[0, -0.12], [0.17, -0.12], [0.185, 0.1], [0.2, 0.34], [0.215, 0.46], [0.15, 0.56], [0.06, 0.6], [0, 0.6]].map(([a, b]) => new Vector2(a! * k, b!)), 18), jacket, this.hips).scale.z = 0.72;
    this.head.position.y = 0.72; this.hips.add(this.head); put(new SphereGeometry(0.105, 18, 14), face, this.head).scale.set(0.86, 1.18, 1); if (!eerie) { const cap = put(new SphereGeometry(0.114, 18, 10, 0, 6.3, 0, 1.5), legs, this.head, 0, 0.022, -0.012); cap.scale.set(0.9, 1.15, 1.03); }
    for (const s of [1, -1]) { const a = new Group(); a.position.set(s * 0.225 * k, 0.48, 0); this.hips.add(a); put(pill(0.05 * k, 0.46), jacket, a, 0, -0.26, 0); put(new SphereGeometry(0.048, 10, 8), face, a, 0, -0.56, 0.01); this.arm.push(a); const l = new Group(); l.position.set(s * 0.095, 0, 0); this.hips.add(l); put(pill(0.072 * k, 0.66), legs, l, 0, -0.56, 0); put(pill(0.05, 0.13), M.dark, l, 0, -0.87, 0.05).rotation.x = 1.57; this.leg.push(l); }
    this.held.position.set(0, -0.58, 0.04); this.arm[1]!.add(this.held);
  }
  setState(s: number, v: number): void { if (s !== this.state) { this.state = s; this.t = 0; } this.v = v; }
  setItem(item: string | null): void { this.held.clear(); if (item) this.held.add(tool(item)); }
  look(p: number): void { this.head.rotation.x = -p * 0.7; }
  update(dt: number): void {
    this.t += dt; this.p += dt * (2 + this.v * 2.1); const s = this.state, a = this.arm, l = this.leg, w = Math.min(1, this.v / 3), k = Math.sin(this.p), h = this.hips; const bend = this.eerie ? 0.25 : 0;
    let y = 0.92 + Math.abs(Math.cos(this.p)) * 0.03 * w, lean = 0.05 + w * 0.12 + bend, ax = [-k * 0.6 * w, k * 0.6 * w], lx = [k * 0.75 * w, -k * 0.75 * w], roll = 0;
    if (s === Anim.chop || s === Anim.attack) { const q = Math.min(1, this.t / 0.5), u = q < 0.4 ? -2.6 * (q / 0.4) : -2.6 + 2.4 * Math.min(1, (q - 0.4) / 0.15); ax = [u, u]; lean += q > 0.4 ? 0.35 * (1 - q) : -0.1; }
    else if (s === Anim.gather || s === Anim.revive || s === Anim.build || s === Anim.stoke) { lean = 0.8; ax = [-0.9, -0.9]; y -= 0.15; lx = [-0.5, 0.35]; } else if (s === Anim.sit || s === Anim.crouch) { y = 0.55; lx = [-1.45, -1.45]; ax = [-0.5, -0.5]; } else if (s === Anim.down) { y = 0.2; lean = 1.5; } else if (s === Anim.die) { const q = Math.min(1, this.t / 1.2); y = 0.92 - q * 0.75; lean = q * 1.4; } else if (s === Anim.hit) { lean = -0.25; }
    else if (s === Anim.climb || s === Anim.bang || s === Anim.hang) { ax = [-2.4, -2]; lean = 0.7; }
    if (this.eerie && s === Anim.gallop) { lean = 1.15; y = 0.72; ax = [-1.2 - k * 0.7, -1.2 + k * 0.7]; }
    h.position.y = y; h.rotation.set(lean, 0, roll); a[0]!.rotation.x = ax[0]! - lean * 0.6; a[1]!.rotation.x = ax[1]! - lean * 0.6; l[0]!.rotation.x = lx[0]! - lean; l[1]!.rotation.x = lx[1]! - lean; if (this.eerie) this.head.rotation.set(-lean * 0.9, 0, Math.sin(this.t * 0.7) * 0.12 + 0.18);
  }
  setLight(): void {} dispose(): void {}
}
/** Настоящая вещь, если её модель уже есть. */
export const stubItems: { make: ((id: string) => Object3D | null) | null } = { make: null };
function tool(item: string): Group {
  const g = new Group(), ready = stubItems.make?.(item); if (ready) { g.add(ready); return g; }
  if (item === 'axe') { put(tube(0.016, 0.62, 10), M.bark, g, 0, 0.18, 0); const b = put(box(0.02, 0.1, 0.17), M.iron, g, 0, 0.44, 0.06); b.scale.y = 1; } else if (item === 'flashlight') { put(tube(0.024, 0.17), M.iron, g, 0, 0, 0.05).rotation.x = 1.57; put(tube(0.038, 0.045), M.brass, g, 0, 0, 0.15).rotation.x = 1.57; }
  else if (item === 'shutter') { for (let i = 0; i < 6; i++) put(box(0.145, 0.86 + (i % 3) * 0.03, 0.022), M.wood, g, -0.385 + i * 0.154, -0.08 + (i % 2) * 0.012, 0.012); for (const y of [0.27, -0.28]) put(box(0.96, 0.11, 0.026), M.wood, g, 0, y - 0.08, 0.036); }
  else if (item.startsWith('ticket')) put(box(0.075, 0.115, 0.002), M.paper, g, item === 'ticket_left' ? 0.02 : -0.02, 0.07, 0.02); else if (item === 'lantern') { put(tube(0.06, 0.14), M.glow, g, 0, -0.14, 0); } else if (item === 'wood') { for (let i = 0; i < 3; i++) put(tube(0.045, 0.4, 10), M.bark, g, (i - 1) * 0.07, i === 1 ? 0.07 : 0, 0.05).rotation.z = 1.57; } else if (item === 'nails') { put(box(0.17, 0.07, 0.12), M.wood, g, 0, 0.035, 0); put(box(0.14, 0.02, 0.09), M.iron, g, 0, 0.07, 0); } else if (item === 'note') put(box(0.13, 0.002, 0.18), M.paper, g, 0, 0, 0); else put(new SphereGeometry(0.05, 12, 10), M.grey, g, 0, 0.02, 0.03);
  return g;
}
class HandStub implements HandsView {
  readonly root = new Group(); private readonly r = new Group(); private readonly l = new Group(); private readonly held = new Group(); private s = 0; private t = 0; private readonly calm = new Vector3(); private up = 0;
  constructor() { for (const [g, x] of [[this.r, 0.19], [this.l, -0.2]] as const) { const arm = put(pill(0.043, 0.34), M.mustard, g, 0, -0.05, 0.2, false); arm.rotation.x = 1.42; put(new SphereGeometry(0.043, 14, 12), M.skin, g, 0, -0.012, -0.03, false).scale.set(0.95, 0.8, 1.25); g.position.set(x, -0.235, -0.56); this.root.add(g); } this.held.position.set(0, 0.015, -0.05); this.held.rotation.set(-0.55, 0, 0.3); this.r.add(this.held); }
  setItem(i: string | null): void { this.held.clear(); if (i) { const t = tool(i); this.calm.set(i === 'axe' ? -1.25 : i === 'flashlight' ? 0 : -0.55, 0, i === 'flashlight' ? 0 : i === 'axe' ? -0.5 : 0.3); if (i === 'flashlight') t.rotation.y = Math.PI; t.traverse((o) => { o.castShadow = false; }); this.held.add(t); } this.l.visible = i !== 'flashlight'; }
  setState(s: number): void { this.s = s; this.t = 0; }
  update(dt: number): void { this.t += dt; const q = Math.min(1, this.t / 0.5); let rx = 0, z = 0, lift = 0; const swing = (this.s === Anim.chop || this.s === Anim.attack) && this.t < 0.6; this.up += ((swing ? 1 : 0) - this.up) * Math.min(1, dt * (swing ? 20 : 6)); this.held.rotation.set(this.calm.x * (1 - this.up) - 0.3 * this.up, 0, this.calm.z * (1 - this.up) + 0.2 * this.up); if (this.s === Anim.chop || this.s === Anim.attack) { rx = q < 0.35 ? 0.9 * q / 0.35 : 0.9 - 2.1 * Math.min(1, (q - 0.35) / 0.12) + 1.2 * Math.max(0, (q - 0.5) / 0.5); z = q > 0.35 ? -0.14 * Math.sin(Math.min(1, (q - 0.35) / 0.65) * Math.PI) : 0.05; lift = rx * 0.12; } else if (this.s === Anim.gather || this.s === Anim.revive || this.s === Anim.stoke || this.s === Anim.pull) { z = -0.18 * Math.sin(q * Math.PI); } this.r.rotation.x = rx; this.r.position.set(0.19 - Math.abs(rx) * 0.06, -0.235 + lift, -0.56 + z); this.l.position.z = -0.56 + z * 0.7; }
  dispose(): void {}
}
class TrainStub implements TrainView {
  readonly units: Object3D[] = []; private readonly door = new Map<string, Object3D>(); private readonly wheels: Object3D[] = []; private v = 0;
  constructor() {
    TRAIN.frames.forEach((d, i) => {
      const root = new Group(), g = new Group(), e = new Group(), H = d.half, f = d.floor, L = d.len; g.name = 'inner'; e.name = 'outer'; root.add(g, e); this.units.push(root); const bed = put(box(H * 2, 0.16, L), M.floor, g, 0, f - 0.08, 0); void bed; put(box(1, 0.3, L * 0.94), M.iron, e, 0, f - 0.3, 0);
      for (const z of i ? [-3.7, -2.9, 2.9, 3.7] : [-1.7, -0.4, 0.9, 2.2]) for (const s of [1, -1]) { const w = put(tube(i ? 0.28 : 0.4, 0.09, 24), M.iron, e, s * 0.42, i ? 0.28 : 0.4, z); w.rotation.z = 1.57; this.wheels.push(w); }
      // Стены от пола до крыши, под окна оставлены проёмы.
      for (const [x1, z1, x2, z2] of d.walls) {
        const side = Math.abs(x1 - x2) < 0.01, len = Math.hypot(x2 - x1, z2 - z1), rail = !d.rooms.some((r) => r.roofed && z1 <= r.z[1] + 0.12 && z1 >= r.z[0] - 0.12 && z2 >= r.z[0] - 0.12 && z2 <= r.z[1] + 0.12) || (i > 0 && Math.abs(z1) > 5), h = rail ? 0.95 : d.roof - f; if (i === 0 && (z1 > -0.9 || z2 > -0.9 || Math.abs(x1) < 0.45 && z2 < -2.4)) continue;
        if (side && !rail) { const ws = (d.windows ?? []).filter((w) => Math.abs(w.x - x1) < 0.1 && w.z > Math.min(z1, z2) && w.z < Math.max(z1, z2)).sort((a, b) => a.z - b.z); let from = Math.min(z1, z2); const to = Math.max(z1, z2);
          for (const w of ws) { const a = w.z - w.w / 2, b = w.z + w.w / 2; if (a > from) put(box(0.07, h, a - from), M.wood, g, x1, f + h / 2, (a + from) / 2); const lo = w.y - w.h / 2 - f, hi = d.roof - w.y - w.h / 2; put(box(0.07, lo, w.w), M.wood, g, x1, f + lo / 2, w.z); put(box(0.07, hi, w.w), M.wood, g, x1, d.roof - hi / 2, w.z); from = b; } if (to > from) put(box(0.07, h, to - from), M.wood, g, x1, f + h / 2, (to + from) / 2);
        } else { const o = put(box(side ? 0.06 : len, rail ? 0.05 : h, side ? len : 0.06), rail ? M.iron : M.wood, g, (x1 + x2) / 2, rail ? f + h : f + h / 2, (z1 + z2) / 2); void o; }
      }
      const roof = d.rooms.filter((r) => r.roofed), z0 = Math.min(...roof.map((r) => r.z[0])), z1 = Math.max(...roof.map((r) => r.z[1])); put(box(H * 2 + 0.1, 0.09, z1 - z0 + 0.1), M.iron, g, 0, d.roof - 0.02, (z0 + z1) / 2);
      if (!i) { const b = put(tube(0.575, 4.6, 28), M.iron, e, 0, 1.95, 1.3); b.rotation.x = 1.57; put(tube(0.2, 0.75), M.iron, e, 0, 2.9, 2.9); put(new SphereGeometry(0.3, 18, 10, 0, 6.3, 0, 1.57), M.brass, e, 0, 2.45, 0.9); put(tube(0.2, 0.2, 20), M.glow, e, 0, 2.75, 3.65).rotation.x = 1.57; put(tube(0.2, 0.05, 20), M.fire, g, 0, 1.65, -1.02).rotation.x = 1.57; put(tube(0.42, 0.05, 24), M.iron, g, 0, 1.75, -1.0).rotation.x = 1.57; }
      for (const q of d.fittings) { const [x, y, z] = q.at; if (q.id === 'lamp') { put(new SphereGeometry(0.05, 12, 10), M.glow, g, x, y - 0.06, z, false); put(new CylinderGeometry(0.05, 0.14, 0.07, 18, 1, true), M.brass, g, x, y, z, false); } else if (q.id === 'bench') { const s = q.yaw > 1 ? 1 : -1; put(box(0.82, 0.1, 0.46), M.leather, g, x, f + 0.44, z); put(box(0.82, 0.62, 0.09), M.leather, g, x, f + 0.78, z + s * 0.26).rotation.x = s * 0.12; put(box(0.78, 0.4, 0.3), M.wood, g, x, f + 0.2, z); } else if (q.id === 'chest' || q.id === 'woodbox' || q.id === 'coalbox') put(box(0.55, 0.5, 0.55), M.wood, g, x, f + 0.25, z); else if (q.id === 'workbench') put(box(0.6, 0.08, 1.4), M.wood, g, x, f + 0.85, z); else if (q.id === 'throttle' || q.id === 'brake' || q.id === 'handbrake' || q.id === 'whistle') { const o = put(tube(0.014, 0.34, 10), M.brass, g, x, y, z); o.rotation.x = 0.9; put(new SphereGeometry(0.03, 12, 10), M.brass, g, x, y + 0.11, z - 0.13); } else if (q.id === 'gauge' || q.id === 'clock') put(tube(0.11, 0.05, 24), M.face, g, x, y, z).rotation.x = 1.57; else if (q.id === 'radio') put(box(0.3, 0.2, 0.14), M.iron, g, x, y, z); }
      for (const q of d.doors ?? []) { const p = new Group(); p.position.set(q.x - Math.cos(q.yaw) * q.w / 2, f, q.z + Math.sin(q.yaw) * q.w / 2); p.rotation.y = q.yaw; put(box(q.w, 1.95, 0.045), M.wood, p, q.w / 2, 0.975, 0); g.add(p); this.door.set(`${i}:${q.id}`, p); p.userData.yaw = q.yaw; }
    });
  }
  setLamp(): void {} setFire(k: number): void { M.fire.emissiveIntensity = k * 7; } setHeadlight(): void {} setDoor(u: number, id: string, k: number): void { const p = this.door.get(`${u}:${id}`); if (p) p.rotation.y = p.userData.yaw as number - k * 1.5; } gauge(): void {} setSpeed(v: number): void { this.v = v; }
  update(dt: number): void { for (const w of this.wheels) w.rotation.x += this.v * dt / 0.33; } dispose(): void {}
}
class PropStub implements PropView { readonly root = new Group(); constructor(kind: string) { if (kind === 'look' || kind === 'speaker' || kind === 'sign') return; /* место для взгляда или вещь уже в модели: шар тут только мешает */ this.root.add(tool(kind)); this.root.children[0]!.position.y = 0.08; } setLevel(): void {} setDamage(): void {} hit(): void {} update(): void {} dispose(): void {} }

export const stubArt: Art = {
  initArt() {}, preloadArt: () => Promise.resolve(), createTrain: () => new TrainStub(), createHands: () => new HandStub(), createPartner: (j) => new Figure(M[j], M.dark, M.skin), createMonster: (): ActorView => new Figure(M.coat, M.coat, M.pale, 0.86, true), createProp: (k) => new PropStub(k), fx: { burst() {} }, updateArt() {},
};
