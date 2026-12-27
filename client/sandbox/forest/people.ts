/** Заготовки до моделей montage-people: стоящие фигуры и руки с топором и фонарём. */
import { Color, Group, Matrix4, Mesh, Vector3, type BufferGeometry, type MeshStandardMaterial } from 'three';
import { noise3 } from '../k1/geo.ts';
import { scan, thing } from './mats.ts';
import { cap, ell, sdfMesh, type Field, type P3, type Prim } from '../k1/sdf.ts';
import { glove, sleeve, WRIST } from './glove.ts';
import { POSE, sane, type Grip } from './pose.ts';

const C = (s: string) => new Color(s);
/** Кто стоит: 0 — мужчина в пальто, 1 — женщина в платке и длинной юбке, 2 — высокий и худой, голова набок. Лиц нет: гладко, как на затёртом фото. */
function stander(kind: 0 | 1 | 2): BufferGeometry {
  const coat = C(['#8b8f92', '#858487', '#8f918f'][kind]!), dark = C('#4d5052'), face = C('#c9c8c2'), hair = C('#33343a'), P: Prim[] = [], add = (d: Field, c: Color, k = 0.03) => P.push({ d, c, k });
  const H = [1.76, 1.62, 1.97][kind]!, k = H / 1.76, sh = [0.185, 0.15, 0.17][kind]!, hem = [0.42, 0.12, 0.5][kind]!, wide = [0.215, 0.265, 0.175][kind]!, lean = kind === 2 ? 0.055 : kind === 1 ? -0.02 : 0;
  const y = (v: number) => v * k, body = cap([0, y(1.36), 0], [0, hem + 0.12, 0.01], [0.135, 0.12, 0.112][kind]!, wide);
  // подол с тяжёлыми складками
  add((X, Y, Z) => Math.max(body(X, Y, Z * 1.22) + Math.sin(Math.atan2(Z, X) * (kind === 1 ? 9 : 6) + Y * 1.5) * 0.013 * Math.max(0, 1.15 - Y), hem - Y), coat, 0.05);
  add(cap([-sh, y(1.44), 0], [sh, y(1.44), 0], 0.075, 0.075), coat, 0.09); add(cap([0, y(1.44), 0], [lean * 0.4, y(1.56), 0.01], 0.06, 0.05), kind === 1 ? hair : face, 0.03);
  for (const s of [-1, 1]) {
    const a: P3 = [s * (sh + 0.045), y(1.42), 0], e: P3 = [s * (sh + 0.075), y(1.1), -0.015], w: P3 = [s * (sh + 0.07), y(0.8), 0.03];
    add(cap(a, e, 0.062, 0.052), coat, 0.05); add(cap(e, w, 0.052, 0.045), coat, 0.03);
    // кисти чуть длиннее, чем надо
    add(cap(w, [s * (sh + 0.068), y(0.7), 0.04], 0.03, 0.026), face, 0.008); add(cap([s * (sh + 0.068), y(0.7), 0.04], [s * (sh + 0.06), y(kind === 2 ? 0.55 : 0.6), 0.045], 0.024, 0.012), face, 0.012);
    if (kind !== 1) add(cap([s * 0.085, hem + 0.05, 0], [s * 0.09, 0.08, -0.01], 0.068, 0.05), dark, 0.03); add(ell([s * 0.09, 0.045, 0.045], [0.048, 0.045, 0.125]), dark, 0.02);
  }
  const hx = lean, hy = y(1.655);
  add(ell([hx, hy, 0.015], [0.074, 0.108, 0.088]), face, 0.012);
  if (kind === 0) { add((X, Y, Z) => Math.max(ell([0, hy + 0.05, -0.005], [0.162, 0.03, 0.17])(X, Y, Z), hy + 0.035 - Y), dark, 0.008); add(cap([0, hy + 0.09, -0.01], [0, hy + 0.13, -0.01], 0.092, 0.076), dark, 0.02); }
  else if (kind === 1) { add((X, Y, Z) => Math.max(ell([0, hy + 0.012, -0.02], [0.098, 0.128, 0.108])(X, Y, Z), Z - 0.062 + Math.abs(X) * 0.3), dark, 0.01); add(cap([0, y(1.5), 0.02], [0, y(1.4), 0.035], 0.09, 0.05), dark, 0.05); add(cap([0, y(1.52), -0.05], [0, y(1.3), -0.09], 0.07, 0.03), dark, 0.04); }
  else add((X, Y, Z) => Math.max(ell([hx, hy + 0.03, -0.012], [0.08, 0.098, 0.094])(X, Y, Z), Z - 0.03 + (hy + 0.03 - Y) * 0.6), hair, 0.008);
  return sdfMesh(P, [-0.4, -0.03, -0.36], [0.4, H + 0.12, 0.36], 0.035, (X, Y, Z) => (Y < y(1.5) ? (noise3(X * 8, Y * 4, Z * 8) - 0.5) * 0.02 + (noise3(X * 24, Y * 9, Z * 24) - 0.5) * 0.006 : 0));
}
export async function standers(): Promise<{ geo: BufferGeometry[]; mat: MeshStandardMaterial }> {
  return { geo: ([0, 1, 2] as const).map(stander), mat: await scan('rough_linen', { scale: 2.2, tri: true, color: '#837f78', normal: 1.2, rough: 1.1, env: 0.1 }) };
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
/** Где в предмете середина хвата (его собственные оси): у топора топорище под обухом, у фонаря ручка сверху. */
const HELD = { axe: v(0, 0.17, 0.003), lantern: v(0, 0.095, -0.02) };
/** Матрицы кисти, рукава и предмета. Считается без текстур, чтобы позу можно было проверить отдельно. */
export function place(g: Grip, what: 'axe' | 'lantern') {
  const z = g.wrist, x = g.thumb.clone().negate(), y = new Vector3().crossVectors(z, x); if (g.mirror) y.negate(); // отражение: decompose сам вернёт минус в масштаб
  const hand = new Matrix4().makeBasis(x, y, z).setPosition(g.at), e = g.elbow, fore: P3 = [e.dot(x), e.dot(y), e.dot(z)], ex = new Vector3().crossVectors(y, e).normalize(), ey = new Vector3().crossVectors(e, ex);
  const cuff = new Matrix4().makeBasis(ex, ey, e).setPosition(v(...WRIST).applyMatrix4(hand));
  // топор: рукоять +y к большому пальцу, лезвие +z; фонарь: стекло +z от большого пальца, верх +y
  const a = what === 'axe' ? g.thumb : g.up, c = what === 'axe' ? g.up : x, item = new Matrix4().makeBasis(new Vector3().crossVectors(a, c), a, c);
  item.setPosition(HELD[what].clone().applyMatrix4(item).negate().add(g.at).addScaledVector(y, what === 'axe' ? 0.008 : 0.012).addScaledVector(z, what === 'axe' ? -0.004 : -0.008)); return { hand, cuff, item, fore };
}
/** Руки в осях камеры: справа топор, слева фонарь за ручку. lens — где у фонаря стекло. */
export async function hands(): Promise<{ root: Group; right: Group; left: Group; lens: Vector3 }> {
  sane();
  const [axe, lamp, skin, cloth] = await Promise.all([thing('axe', { env: 1.2 }), thing('lantern', { env: 1 }), scan('fabric_leather_02', { scale: 9, tri: true, color: '#93a6ad', normal: 0.8, rough: 2.4, env: 0.05 }), scan('rough_linen', { scale: 5.5, tri: true, color: '#4a525c', normal: 1.8, rough: 1.15, env: 0.12 })]);
  const S = sleeve(), root = new Group(), put = (o: Mesh, m: Matrix4) => { m.decompose(o.position, o.quaternion, o.scale); return o; };
  const arm = (g: Grip, what: 'axe' | 'lantern', o: Mesh) => { const m = place(g, what); return new Group().add(put(new Mesh(glove(m.fore, what === 'lantern'), skin), m.hand), put(new Mesh(S, cloth), m.cuff), put(o, m.item)); };
  const right = arm(POSE.right, 'axe', axe), left = arm(POSE.left, 'lantern', lamp);
  (lamp.material as MeshStandardMaterial).color.set('#8f8a86'); root.add(right, left);
  return { root, right, left, lens: v(0, 0.105, 0.16).applyMatrix4(place(POSE.left, 'lantern').item) };
}
