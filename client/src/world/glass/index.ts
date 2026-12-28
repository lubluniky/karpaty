/**
 * Стекло вагона и кабины: одна геометрия и один вызов на весь вагон, фон не перечитывается.
 *   const glass = createGlass({ panes: panesOf(train.frames[1].windows), min, max, quality });
 *   car.add(glass.root); engine.add(glass); glass.shoot(engine.renderer, engine.scene);
 * Лампы и прожекторы берёт из сцены сам.
 */
import {
  BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Color, CubeCamera, CustomBlending, DataTexture, DoubleSide, HalfFloatType, LinearFilter,
  Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, PerspectiveCamera, Plane, RGFormat, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, Vector4, WebGLCubeRenderTarget, WebGLRenderTarget, RGBFormat, UnsignedInt101111Type,
  type Camera, type Object3D, type Scene, type WebGLRenderer,
} from 'three';
import { fogUniforms } from '../../engine/index.ts';
import { shared } from '../../engine/shared.ts';
import { MARKS } from '../../engine/chunks.ts';
import type { Quality, System } from '../../engine/types.ts';
import { crack, tile } from './maps.ts';
import { FRAG, PANES, VERT } from './shader.ts';

/** Окно в осях вагона: середина, ширина и высота, куда смотрит наружу. shelter 0–1 — сколько дождя до него долетает. */
export interface Pane { id: string; x: number; y: number; z: number; w: number; h: number; out: [number, number, number]; shelter?: number;
  /** Верх не прямой: высота над серединой в семи точках поперёк окна, по возрастанию x или z. */ top?: number[] }
export interface GlassOptions {
  panes: Pane[];
  /** Внутренние стены: по ним отражение сдвигается вместе с головой. */
  min: Vector3; max: Vector3;
  quality?: Quality;
  /** Плоское зеркало: место под точный снимок одного борта, см. mirror(). */
  mirror?: boolean;
  /** Окно машиниста: капли гуще к краям, середина чище. */
  clear?: boolean;
}
export interface Glass extends System {
  readonly root: Mesh;
  /** Капли 0–1. */
  rain: number;
  /** Скорость поезда, м/с: потёки ложатся назад. */
  speed: number;
  /** Пар на стекле 0–1: растёт от краёв. */
  steam: number;
  /** Свет внутри: яркость отражения относительно той, что была при съёмке. 0 — лампа погасла. */
  inside: number;
  /** Сила отражения, 1 — как у настоящего стекла. */
  mirrored: number;
  /** Насколько темнеет улица, когда внутри горит лампа, 0–1: глаз привык к свету. Лампа гаснет — улица видна целиком. Только для того, кто внутри. */
  veil: number;
  /** Грязь и царапины 0–1. */
  dirt: number;
  /** Трещина на окне 0–1. */
  crack(id: string, power: number): void;
  /** Щит снаружи 0–1: улицы и дождя не видно. */
  shut(id: string, power: number): void;
  /** Иней 0–1: растёт от рамы, середина чистая и при 1. Сам нарастает за 40 с и тает за 12 с, now — сразу. id null — все окна. */
  frost(id: string | null, power: number, now?: boolean): void;
  /** Провели пальцем: точка в мире (координаты сцены). Соседние касания соединяются. false — до стекла далеко. */
  touch(at: Vector3, radius?: number): boolean;
  /** Отпечаток ладони, turn — поворот в радианах. */
  palm(at: Vector3, turn?: number, power?: number): boolean;
  /** Стекло вздрогнуло и держит: отражения дрожат, трещин нет. z — где по вагону, wide — на сколько метров расходится. Гаснет само за полсекунды. */
  shiver(z: number, power: number, wide: number): void;
  /** Кто-то дышит на стекло. */
  breathe(at: Vector3, radius?: number, power?: number): boolean;
  /** Стереть с окна следы и дыхание; keep — какая доля остаётся. */
  wipe(id: string, keep?: number): void;
  /** Снять салон для отражения. Дорого, на загрузке и когда внутри что-то переставили. Звать после engine.start(): непрогретый шейдер в первый раз может не нарисоваться, и вещь пропадёт из отражения. inside считается от этого света. */
  shoot(renderer: WebGLRenderer, scene: Scene, at?: Vector3): void;
  /** Точный снимок отражения того окна, на которое смотрим. Ещё один рендер сцены, поэтому по вызову. Нужен mirror: true. null — выключить и отдать память. */
  mirror(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera | null, id?: string, width?: number): void;
  setQuality(q: Quality): void;
}

/** Окна из data/train.json: стоят в бортах и смотрят от оси вагона. */
/** Клеток сетки на сторону окна. */
const G = 6;
export const panesOf = (list: { id: string; x: number; y: number; z: number; w: number; h: number }[]): Pane[] => list.map((p) => ({ ...p, out: [Math.sign(p.x), 0, 0] }));

/** Снимкам прозрачность не нужна: 4 байта на точку вместо 8, на глаз то же самое (SSIM 0,9996). Не умеет устройство — берём прежний формат. */
const colour = (r: WebGLRenderer) => r.extensions.has('EXT_color_buffer_float') ? { format: RGBFormat, type: UnsignedInt101111Type } as const : { type: HalfFloatType } as const;
/** Снимок сделан — оставляем один цвет: глубина и сглаживание нужны только пока рисуем, а висели бы в памяти всю игру. */
function keep(renderer: WebGLRenderer, draft: WebGLRenderTarget, to: WebGLRenderTarget): void { renderer.initRenderTarget(to); renderer.copyTextureToTexture(draft.texture, to.texture); draft.dispose(); }
/** Куб гранями по очереди через один сглаженный буфер: на экране грань растянута вчетверо, и без сглаживания лампа и рамы выходят ступеньками. */
function sides(renderer: WebGLRenderer, scene: Scene, cam: CubeCamera, to: WebGLCubeRenderTarget): void {
  renderer.initRenderTarget(to);
  const gl = renderer.getContext() as WebGL2RenderingContext, own = (t: object) => (renderer.properties.get(t) as { __webglTexture: WebGLTexture }).__webglTexture, draft = new WebGLRenderTarget(to.width, to.height, { ...colour(renderer), samples: 4 }), read = gl.createFramebuffer();
  if (cam.coordinateSystem !== renderer.coordinateSystem) { cam.coordinateSystem = renderer.coordinateSystem; cam.updateCoordinateSystem(); }
  cam.updateMatrixWorld(true);
  for (let i = 0; i < 6; i++) {
    renderer.setRenderTarget(draft); renderer.clear(); renderer.render(scene, cam.children[i] as PerspectiveCamera); renderer.setRenderTarget(null); // копировать в грань куба three не умеет
    renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, read); gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, own(draft.texture), 0);
    renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_CUBE_MAP, own(to.texture)); gl.copyTexSubImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X + i, 0, 0, 0, 0, 0, to.width, to.height);
  }
  renderer.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null); gl.deleteFramebuffer(read); draft.dispose();
}

/** Окна из меша модели: каждый связный кусок — окно. to — корень вагона, в его осях получатся числа. */
export function panesFrom(mesh: Mesh, to: Object3D, name = 'w'): Pane[] {
  to.updateWorldMatrix(true, true);
  const p = mesh.geometry.attributes.position!, ix = mesh.geometry.index, m = new Matrix4().copy(to.matrixWorld).invert().multiply(mesh.matrixWorld), v = new Vector3(), up = Array.from({ length: p.count }, (_, i) => i), seen = new Map<string, number>();
  const find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  for (let i = 0; i < p.count; i++) { const k = [p.getX(i), p.getY(i), p.getZ(i)].map((a) => Math.round(a * 1e3)).join(); const j = seen.get(k); if (j === undefined) seen.set(k, i); else up[find(i)] = find(j); }
  const n = ix ? ix.count : p.count, at = (i: number) => (ix ? ix.getX(i) : i);
  for (let i = 0; i < n; i += 3) { up[find(at(i + 1))] = find(at(i)); up[find(at(i + 2))] = find(at(i)); }
  const box = new Map<number, { lo: Vector3; hi: Vector3; pts: Vector3[] }>();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(m); const r = find(i); let b = box.get(r); if (!b) box.set(r, (b = { lo: v.clone(), hi: v.clone(), pts: [] })); b.lo.min(v); b.hi.max(v); b.pts.push(v.clone()); }
  return [...box.values()].map(({ lo, hi, pts }, i) => {
    const c = lo.clone().add(hi).multiplyScalar(0.5), s = hi.clone().sub(lo), side = s.x < s.z, k = side ? 'z' as const : 'x' as const;
    // верхний край по точкам сетки: свод крыши, скошенный угол
    const edge = pts.filter((q) => q.y > c.y).sort((a, b) => a[k] - b[k]), top = Array.from({ length: G + 1 }, (_, j) => { const x = lo[k] + s[k] * j / G, r = edge.findIndex((q) => q[k] >= x - 1e-4), b = edge[r < 0 ? edge.length - 1 : r]!, a = edge[Math.max(0, r - 1)]!, d = b[k] - a[k]; return (d > 1e-4 ? a.y + (b.y - a.y) * Math.min(1, Math.max(0, (x - a[k]) / d)) : Math.max(a.y, b.y)) - c.y; });
    const bent = top.some((y) => y < s.y / 2 - 0.03);
    return { ...(bent ? { top } : {}), id: `${name}${i}`, x: c.x, y: c.y, z: c.z, w: side ? s.z : s.x, h: s.y, out: side ? [Math.sign(c.x) || 1, 0, 0] : [0, 0, Math.sign(c.z) || 1] };
  });
}

/**
 * Передние окна кабины: берёт деталь glass.front из модели паровоза, прячет её стекло и ставит на то же место мокрое. Модели или детали нет — null.
 * min и max — стены кабины в осях паровоза.
 */
export function frontGlass(unit: Object3D, min: Vector3, max: Vector3, quality?: Quality): { g: Glass; panes: Pane[] } | null {
  const found: Mesh[] = []; unit.traverse((o) => { if (!(o as Mesh).isMesh) return; let p: Object3D | null = o; while (p && p !== unit && !p.name.startsWith('glass')) p = p.parent; if (p?.name.startsWith('glass.front')) found.push(o as Mesh); });
  if (!found.length) return null;
  const mid = (min.z + max.z) / 2, panes = found.flatMap((m, i) => panesFrom(m, unit, `front${i}_`)).map((p): Pane => { const s = Math.sign(p.z - mid); return { ...p, z: p.z + s * 0.004, out: [0, 0, s] }; }); // внутрь толщины стены: проём скруглён, лишние углы прячет она
  const wall = panes[0]!.z, lo = min.clone(), hi = max.clone(); if (wall > mid) hi.z = wall; else lo.z = wall;
  const g = createGlass({ panes, min: lo, max: hi, quality, clear: true }); for (const m of found) m.visible = false;
  g.dirt = 0.07; g.steam = 0.02; g.mirrored = 0.2; unit.add(g.root); return { g, panes };
}

const T = 128, SIDE = 4, N = T * SIDE, TICK = 0.25;
let maps: { tile: DataTexture; crack: DataTexture } | null = null;

export function createGlass(o: GlassOptions): Glass {
  const { panes } = o; if (panes.length > PANES) throw new Error(`окон больше ${PANES}: ${panes.length}`);
  maps ??= { tile: tile(), crack: crack() };
  // Сетка 6×6: свет ламп считают вершины.
  const n = panes.length, K = (G + 1) ** 2, pos = new Float32Array(n * K * 3), aT = new Float32Array(n * K * 3), aN = new Float32Array(n * K * 3), aP = new Float32Array(n * K * 4), aId = new Float32Array(n * K), index: number[] = [];
  const own = Array.from({ length: PANES }, (_, i) => new Vector4(0, 0, 1, i * 3.7 + 1)), frames = panes.map((p) => ({ c: new Vector3(p.x, p.y, p.z), out: new Vector3(...p.out).normalize(), t: Math.abs(p.out[0]) > 0.7 ? new Vector3(0, 0, 1) : new Vector3(1, 0, 0) }));
  panes.forEach((p, i) => {
    const f = frames[i]!; own[i]!.z = p.shelter === undefined ? 1 : 1 - p.shelter;
    for (let k = 0; k < K; k++) {
      const j = i * K + k, x = ((k % (G + 1)) / G - 0.5) * p.w, y = -p.h / 2 + Math.floor(k / (G + 1)) / G * ((p.top?.[k % (G + 1)] ?? p.h / 2) + p.h / 2);
      pos.set([p.x + f.t.x * x, p.y + y, p.z + f.t.z * x], j * 3); f.t.toArray(aT, j * 3); f.out.toArray(aN, j * 3); aP.set([x, y, p.w / 2, p.h / 2], j * 4); aId[j] = i;
      if (k % (G + 1) < G && k < K - G - 1) index.push(j, j + 1, j + G + 2, j, j + G + 2, j + G + 1);
    }
  });
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3)); geo.setAttribute('aT', new BufferAttribute(aT, 3)); geo.setAttribute('aN', new BufferAttribute(aN, 3)); geo.setAttribute('aPane', new BufferAttribute(aP, 4)); geo.setAttribute('aId', new BufferAttribute(aId, 1)); geo.setIndex(index);

  const ink = new Uint8Array(N * N * 2), mask = new DataTexture(ink, N, N, RGFormat); mask.minFilter = mask.magFilter = LinearFilter; mask.wrapS = mask.wrapT = ClampToEdgeWrapping; mask.needsUpdate = true;
  const live = new Uint8Array(PANES), cold = new Float32Array(PANES);
  const blank = new WebGLCubeRenderTarget(1), at = new Vector3().addVectors(o.min, o.max).multiplyScalar(0.5);
  let cube: WebGLCubeRenderTarget | null = null, snap: WebGLRenderTarget | null = null, eye: PerspectiveCamera | null = null;
  const u = {
    ...UniformsUtils.clone(UniformsLib.lights), ...fogUniforms(), uTime: shared.uTime, uFogLow: shared.uFogLow, uFogHigh: shared.uFogHigh, uMoon: shared.uMoon, uFlash: shared.uFlash, uMoonC: { value: new Color('#8ea6c4').multiplyScalar(0.6) },
    uPane: { value: own }, uFrost: { value: new Float32Array(PANES) }, uShake: { value: new Vector3() }, uRain: { value: 0 }, uSteam: { value: 0 }, uDirt: { value: 0 }, uFast: { value: 0 }, uInside: { value: 1 }, uMirror: { value: 1 }, uVeil: { value: 0 },
    uRun: { value: [0, 0] }, uFlow: { value: [new Vector4(0, -1, 0, -1), new Vector4(0, -1, 0, -1)] }, uTurn: { value: new Vector4(1, 1, 0, 0) },
    uBoxMin: { value: o.min.clone() }, uBoxMax: { value: o.max.clone() }, uAt: { value: at.clone() }, uEnv: { value: blank.texture },
    uTile: { value: maps.tile }, uCrack: { value: maps.crack }, uMask: { value: mask }, uSnap: { value: null as WebGLRenderTarget['texture'] | null }, uSnapM: { value: new Matrix4() }, uSnapOn: { value: 0 },
  };
  const mat = new ShaderMaterial({
    name: 'glass', uniforms: u, vertexShader: VERT, fragmentShader: FRAG, defines: { MARKS, ...(o.mirror ? { MIRROR: '' } : {}), ...(o.clear ? { CLEAR: '' } : {}) }, lights: true, side: DoubleSide, transparent: true, depthWrite: false,
    premultipliedAlpha: true, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, forceSinglePass: true,
  });
  const root = new Mesh(geo, mat); root.name = 'glass'; root.renderOrder = 60;

  const inv = new Matrix4(), v = new Vector3(), last = { pane: -1, x: 0, y: 0, t: -9 };
  /** Точка сцены → окно и место на нём в метрах от середины. */
  const hit = (p: Vector3): number => {
    v.copy(p).applyMatrix4(inv.copy(root.matrixWorld).invert());
    for (let i = 0; i < n; i++) { const f = frames[i]!, dx = v.x - f.c.x, dy = v.y - f.c.y, dz = v.z - f.c.z, a = dx * f.t.x + dz * f.t.z; if (Math.abs(dx * f.out.x + dz * f.out.z) < 0.15 && Math.abs(a) <= panes[i]!.w / 2 + 0.05 && Math.abs(dy) <= panes[i]!.h / 2 + 0.05) { v.set(a, dy, 0); return i; } }
    return -1;
  };
  /** f(x, y) — сила 0–1 в метрах от середины окна, рамка — где рисовать. */
  const paint = (i: number, ch: 0 | 1, x0: number, x1: number, y0: number, y1: number, f: (x: number, y: number) => number): void => {
    const { w, h } = panes[i]!, tx = (i % SIDE) * T, ty = Math.floor(i / SIDE) * T, c = (a: number, s: number) => Math.min(T - 1, Math.max(0, Math.floor((a / s + 0.5) * T)));
    for (let y = c(y0, h); y <= c(y1, h); y++) for (let x = c(x0, w); x <= c(x1, w); x++) {
      const k = Math.min(1, f(((x + 0.5) / T - 0.5) * w, ((y + 0.5) / T - 0.5) * h)) * 255, j = ((ty + y) * N + tx + x) * 2;
      if (k > ink[j + ch]!) ink[j + ch] = k;
      if (ch === 0 && k > 0) ink[j + 1] = Math.min(ink[j + 1]!, 255 - k);
    }
    live[i] = 1; mask.needsUpdate = true;
  };
  const rod = (x: number, y: number, ax: number, ay: number, bx: number, by: number, r: number): number => { const ex = bx - ax, ey = by - ay, t = Math.min(1, Math.max(0, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey + 1e-9))), d = Math.hypot(x - ax - ex * t, y - ay - ey * t); return Math.min(1, Math.max(0, (r - d) / 0.007 + 0.5)); };

  /** Направление течения: переключается порциями столбцов, иначе весь узор повернулся бы разом. */
  const lean = (i: 0 | 1, x: number, y: number, dt: number): void => {
    const f = u.uFlow.value[i]!, t = u.uTurn.value, l = Math.hypot(x, y), done = i ? t.y : t.x; x /= l; y /= l;
    if (done < 1) { const k = Math.min(1, done + dt / 2.2); if (i) t.y = k; else t.x = k; return; }
    if (x * f.x + y * f.y > 0.985) return;
    f.set(x, y, f.x, f.y); if (i) { t.y = 0; t.w = 1 - t.w; } else { t.x = 0; t.z = 1 - t.z; }
  };
  let clock = 0, ripe = 0, shake = 0, since = 9;

  const self: Glass = {
    root, rain: 0, speed: 0, steam: 0.25, inside: 1, mirrored: 1, veil: 0, dirt: 0.4,
    crack(id, k) { const i = panes.findIndex((p) => p.id === id); if (i >= 0) own[i]!.x = k; },
    shut(id, k) { const i = panes.findIndex((p) => p.id === id); if (i >= 0) own[i]!.y = k; },
    frost(id, k, now = false) { k = Math.min(1, Math.max(0, k)); for (let i = 0; i < n; i++) if (id === null || panes[i]!.id === id) { cold[i] = k; if (now) u.uFrost.value[i] = k; } },
    touch(p, r = 0.012) {
      const i = hit(p); if (i < 0) { last.pane = -1; return false; }
      const near = last.pane === i && clock - last.t < 0.2, ax = near ? last.x : v.x, ay = near ? last.y : v.y, bx = v.x, by = v.y;
      paint(i, 0, Math.min(ax, bx) - r * 2, Math.max(ax, bx) + r * 2, Math.min(ay, by) - r * 2, Math.max(ay, by) + r * 2, (x, y) => rod(x, y, ax, ay, bx, by, r));
      last.pane = i; last.x = bx; last.y = by; last.t = clock; return true;
    },
    palm(p, turn = 0, power = 0.9) {
      const i = hit(p); if (i < 0) return false;
      const { x: cx, y: cy } = v, c = Math.cos(turn), s = Math.sin(turn), F = [[-0.036, 0.03, -0.062, 0.088, 0.0085], [-0.013, 0.042, -0.02, 0.112, 0.0095], [0.011, 0.043, 0.016, 0.117, 0.0095], [0.033, 0.036, 0.05, 0.1, 0.0088], [0.04, -0.018, 0.083, 0.024, 0.0105]];
      paint(i, 0, cx - 0.14, cx + 0.14, cy - 0.14, cy + 0.14, (X, Y) => {
        const x = (X - cx) * c + (Y - cy) * s, y = (Y - cy) * c - (X - cx) * s; let k = Math.max(rod(x, y, -0.022, -0.03, -0.024, 0.018, 0.021), rod(x, y, 0.018, -0.03, 0.02, 0.018, 0.022), rod(x, y, -0.002, -0.034, -0.002, 0.012, 0.02)) * (0.75 + 0.25 * Math.min(1, Math.hypot(x, y + 0.004) / 0.02));
        for (const f of F) k = Math.max(k, rod(x, y, f[0]!, f[1]!, f[2]!, f[3]!, f[4]!)); return k * power;
      });
      return true;
    },
    shiver(z, k, wide) { if (k < shake * Math.exp(-since * 6)) return; shake = k; since = 0; const q = u.uShake.value; q.x = z; q.z = 1 / (wide * wide); },
    breathe(p, r = 0.09, power = 0.9) {
      const i = hit(p); if (i < 0) return false; const { x: cx, y: cy } = v;
      paint(i, 1, cx - r * 1.5, cx + r * 1.5, cy - r * 1.5, cy + r * 1.5, (x, y) => power * Math.max(0, 1 - ((x - cx) ** 2 + ((y - cy) * 1.25) ** 2) / (r * r * 1.6)) ** 1.2);
      return true;
    },
    wipe(id, keep = 0) {
      const i = panes.findIndex((p) => p.id === id); if (i < 0 || !live[i]) return; const x0 = (i % SIDE) * T, y0 = Math.floor(i / SIDE) * T;
      for (let y = y0; y < y0 + T; y++) for (let k = (y * N + x0) * 2, e = k + T * 2; k < e; k++) ink[k] = ink[k]! * keep; mask.needsUpdate = true;
    },
    shoot(renderer, scene, p) {
      // Мипы не нужны: на экране куб всегда растянут. 384² — 3,4 МБ, 256² — 1,5 МБ.
      const size = mat.defines.LOW === undefined && !o.clear ? 384 : 256; root.visible = false; u.uEnv.value = blank.texture;
      if (cube && cube.width !== size) { cube.dispose(); cube = null; }
      cube ??= new WebGLCubeRenderTarget(size, { ...colour(renderer), depthBuffer: false });
      const cam = new CubeCamera(0.05, 12, cube), was = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate;
      cam.position.copy(p ?? at); u.uAt.value.copy(cam.position); scene.updateMatrixWorld(); (root.parent ?? scene).add(cam); cam.updateMatrixWorld(true);
      sides(renderer, scene, cam, cube); cam.removeFromParent();
      renderer.setRenderTarget(was); renderer.shadowMap.autoUpdate = auto; root.visible = true; u.uEnv.value = cube.texture;
    },
    mirror(renderer, scene, camera, id, width = 640) {
      const i = id === undefined ? 0 : panes.findIndex((p) => p.id === id); if (!camera || i < 0) { u.uSnapOn.value = 0; u.uSnap.value = null; snap?.dispose(); snap = null; return; }
      if (mat.defines.MIRROR === undefined) throw new Error('createGlass({ mirror: true })');
      const h = Math.round(width / camera.aspect); if (snap && (snap.width !== width || snap.height !== h)) { snap.dispose(); snap = null; }
      snap ??= new WebGLRenderTarget(width, h, { ...colour(renderer), depthBuffer: false }); eye ??= new PerspectiveCamera();
      scene.updateMatrixWorld(); camera.updateMatrixWorld();
      // Глаз за стеклом: отражаем камеру и режем всё, что ближе плоскости окна.
      const f = frames[i]!, wn = f.out.clone().transformDirection(root.matrixWorld), wp = f.c.clone().applyMatrix4(root.matrixWorld), flip = (a: Vector3, on: Vector3 | null) => a.addScaledVector(wn, -2 * (on ? v.copy(a).sub(on).dot(wn) : a.dot(wn)));
      eye.position.copy(flip(new Vector3().setFromMatrixPosition(camera.matrixWorld), wp)); eye.up.copy(flip(new Vector3(0, 1, 0).transformDirection(camera.matrixWorld), null));
      eye.lookAt(flip(new Vector3(0, 0, -1).transformDirection(camera.matrixWorld), null).add(eye.position)); eye.updateMatrixWorld();
      eye.projectionMatrix.copy(camera.projectionMatrix); eye.near = camera.near; eye.far = camera.far;
      const cut = new Plane().setFromNormalAndCoplanarPoint(wn.clone().negate(), wp).applyMatrix4(eye.matrixWorldInverse), c = new Vector4(cut.normal.x, cut.normal.y, cut.normal.z, cut.constant), e = eye.projectionMatrix.elements;
      const q = new Vector4((Math.sign(c.x) + e[8]!) / e[0]!, (Math.sign(c.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!); c.multiplyScalar(2 / c.dot(q)); e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w; eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      const draft = new WebGLRenderTarget(width, h, { ...colour(renderer), samples: 2 }), was = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; root.visible = false;
      renderer.setRenderTarget(draft); renderer.clear(); renderer.render(scene, eye as Camera); keep(renderer, draft, snap); renderer.setRenderTarget(was); renderer.shadowMap.autoUpdate = auto; root.visible = true;
      u.uSnap.value = snap.texture; u.uSnapM.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse).multiply(root.matrixWorld); u.uSnapOn.value = 1;
    },
    setQuality(q) { const low = q === 'low'; if (low === (mat.defines.LOW !== undefined)) return; if (low) mat.defines.LOW = ''; else delete mat.defines.LOW; mat.needsUpdate = true; },
    update(dt) {
      clock += dt; since += dt; u.uShake.value.y = since < 1.2 ? 0.05 * shake * Math.exp(-since * 6) * Math.sin(since * 82) : 0; const s = Math.abs(self.speed), wet = self.rain, ice = u.uFrost.value;
      for (let i = 0; i < n; i++) if (ice[i] !== cold[i]) ice[i] = ice[i]! < cold[i]! ? Math.min(cold[i]!, ice[i]! + dt / 40) : Math.max(cold[i]!, ice[i]! - dt / 12);
      u.uRain.value = wet; u.uFast.value = Math.min(1, s / 13); u.uSteam.value = self.steam; u.uDirt.value = self.dirt; u.uInside.value = self.inside; u.uMirror.value = self.mirrored; u.uVeil.value = self.veil;
      // Дождя нет — остались капли и сухие следы, никуда не бегут.
      const go = Math.min(1, Math.max(0, (wet - 0.3) / 0.3)) * dt; u.uRun.value[0]! += go * (0.02 + 0.05 * wet + 0.03 * s); u.uRun.value[1]! += go * (0.02 + 0.05 * wet + 0.025 * s);
      lean(0, -0.22 * s, -1, dt); if (s < 4) lean(1, 0, -1, dt); else lean(1, 0.1, 1, dt);
      ripe += dt; if (ripe < TICK) return; ripe = 0; let any = false;
      for (let i = 0; i < n; i++) if (live[i]) {
        let left = 0; const x0 = (i % SIDE) * T, y0 = Math.floor(i / SIDE) * T;
        for (let y = y0; y < y0 + T; y++) for (let k = (y * N + x0) * 2, e = k + T * 2; k < e; k += 2) { const a = ink[k]!, b = ink[k + 1]!; if (a) ink[k] = a - 1; if (b) ink[k + 1] = b > 3 ? b - 3 : 0; left |= a | b; }
        live[i] = left ? 1 : 0; any = true;
      }
      if (any) mask.needsUpdate = true;
    },
    dispose() { root.removeFromParent(); geo.dispose(); mat.dispose(); mask.dispose(); blank.dispose(); cube?.dispose(); snap?.dispose(); },
  };
  self.setQuality(o.quality ?? 'high');
  return self;
}
