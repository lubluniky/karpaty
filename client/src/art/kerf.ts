/**
 * Пропил на ели поперёк путей. Ход присылает сервер (entity.value, 0–100), поэтому щель у обоих одна и та же.
 * Щель считает шейдер коры: луч заходит в прорезь и находит стенку, дно или просвет насквозь; спил берёт из слоя log той же карты. Ни новых текстур, ни правки модели.
 * Опилки: струйка из обоих концов щели, пока ход растёт, и две кучки под ней.
 */
import { Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Vector3, type BufferGeometry, type Group, type Object3D } from 'three';
import { swap } from './surface.ts';

/** Где пилят: точка предмета посреди колеи. Ось ствола и радиус там из assets/models/src/cars/tree.py (l = −0,594). */
const D = new Vector3(0.976, 0, 0.218).normalize(), S = new Vector3(-0.218, 0, 0.976).normalize(), C = new Vector3(-0.008, 0.396, 0.067), R = 0.252;
/** Балласт под стволом в осях предмета и высота кучки. */
const FLOOR = 0.012, HIGH = 0.085;
/** Низ щели при ходе k: от коры сверху до коры снизу. Начало чуть медленнее: дно видно, пока оно не ушло под бок. */
const low = (k: number): number => R * (1.05 - 2.1 * k ** 1.2);

const uCut = { value: low(0) }, uOpen = { value: 0 }, /** ствол лежит на насыпи серединой, концы тянут вниз: к концу щель сверху расходится */ uSag = { value: 0 }, uEye = { value: new Vector3() }, uTo = { value: new Matrix4() };
/** Слой log в surf-train.json. */
const LOG = 14;
const v3 = (v: Vector3): string => `vec3( ${v.x.toFixed(5)}, ${v.y.toFixed(5)}, ${v.z.toFixed(5)} )`;
const VERT = `#include <begin_vertex>
{ vec3 q = ( uKerfTo * vec4( position, 1.0 ) ).xyz - ${v3(C)}; vKerf = vec3( dot( q, ${v3(D)} ), q.y, dot( q, ${v3(S)} ) ); }
vKerfD = normalize( ( modelViewMatrix * vec4( ${v3(D)}, 0.0 ) ).xyz ); vKerfU = normalize( ( modelViewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );`;
/** Крупинки опилок: клетка 4 мм, d — какая доля засыпана. Вдали клетка растёт вдвое и ещё вдвое, чтобы не стать мельче точки экрана и не рябить. */
const GRAIN = `float zHash( vec3 p ) { p = fract( p * vec3( 0.1031, 0.1130, 0.0973 ) ); p += dot( p, p.yzx + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
float zCell( vec3 p ) { return 250.0 / exp2( ceil( log2( max( 1.0, length( fwidth( p ) ) * 170.0 ) ) ) ); }
float zGrain( vec3 p, float c, float d ) { return step( zHash( floor( p * c ) + 700.0 ), d ); }`;
/** Свежий спил: рисунок волокон из слоя log, тон светлой сырой ели. */
const WOOD = `vec3 zWood( vec2 p, vec2 gx, vec2 gy ) { return vec3( 0.52, 0.375, 0.215 ) * ( 0.45 + 2.0 * dot( textureGrad( uSurfColor, vec3( p * 1.25, ${LOG}.0 ), gx, gy ).rgb, vec3( 0.3, 0.6, 0.1 ) ) ); }`;
/** vKerf: x вдоль ствола от середины щели, y вверх от оси, z поперёк. */
const FRAG = `float zKerf = 0.0, zFresh = 0.0; vec3 zKerfN = vec3( 0.0 );
{ vec3 o = vKerf; float rr = dot( o.yz, o.yz ); vec2 gx = dFdx( vTile ), gy = dFdy( vTile ); float ang = atan( o.z, o.y );
  float g = 0.5 * sin( ang * 61.0 + sign( o.x ) ) + 0.5 * sin( ang * 23.0 + sign( o.x ) * 1.7 ); // рваный край коры
  float w = ( 0.011 + ( 0.008 + 0.034 * uKerfSag ) * clamp( ( o.y - uKerfCut ) / ${(2 * R).toFixed(3)}, 0.0, 1.0 ) ) * uKerfOpen, e = abs( o.x ) - w, below = uKerfCut - o.y, K = uKerfOpen * step( abs( o.x ), 0.2 ) * step( rr, ${(R * R * 1.3).toFixed(4)} );
  vec3 wood = zWood( o.zy, gx, gy ); float cell = zCell( o );
  float spill = K * ( below > 0.0 ? 0.75 * exp( - abs( o.x + 0.02 * g ) * 38.0 ) * exp( - below * 3.0 ) : 0.62 * exp( - max( e, 0.0 ) * 26.0 ) * smoothstep( 0.05, 0.22, o.y ) ); // опилки на коре: сверху у щели и потёком под ней
  if ( K > 0.0 && e < 0.0 && below < 0.0 ) {
    vec3 d = normalize( o - uKerfEye ); float A = max( dot( d.yz, d.yz ), 1e-5 ), B = dot( o.yz, d.yz ), H = B * B - A * ( rr - ${(R * R).toFixed(5)} ), sx = d.x < 0.0 ? - 1.0 : 1.0;
    float tw = ( sx * w - o.x ) / ( sx * max( abs( d.x ), 1e-4 ) ), tb = d.y < -1e-4 ? below / d.y : 1e3, tc = H > 0.0 ? ( sqrt( H ) - B ) / A : 0.0, t = min( tw, tb );
    if ( t > tc && tc > 0.02 ) discard; // насквозь, на просвет
    vec3 h = o + d * t; float deep = clamp( ( ${R.toFixed(3)} - length( h.yz ) ) / 0.10, 0.0, 1.0 ), bed = step( tb, tw );
    wood = zWood( h.zy, gx, gy );
    zFresh = 1.0 - deep; diffuseColor.rgb = wood * mix( 1.15, mix( 0.05, 0.22, bed ), smoothstep( 0.0, 0.42, deep ) ) * ( 0.86 + 0.14 * sin( h.y * 420.0 + 3.0 * sin( h.z * 30.0 ) ) ); zKerf = 1.0;
    zKerfN = normalize( mix( - sx * vKerfD, vKerfU, max( bed, 0.55 ) ) );
  } else if ( K > 0.0 ) {
    float edge = max( 0.001, 0.008 + 0.004 * g + 0.007 * ( zHash( floor( vec3( o.x < 0.0 ? 3.0 : 7.0, ang * 34.0, 5.0 ) ) ) - 0.4 ) ), k = 1.0 - smoothstep( edge * 0.4, edge, max( e, below ) ); // кора сколота, видна заболонь
    diffuseColor.rgb = mix( diffuseColor.rgb, wood * vec3( 0.80, 0.72, 0.62 ), k ); zFresh = k;
    k = zGrain( o, cell, spill ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.29, 0.21, 0.125 ) * ( 0.7 + 0.6 * zHash( floor( o * cell ) + 90.0 ) ), k ); zFresh = max( zFresh, k );
  }
}
#include <alphatest_fragment>`;

/** Пилят без фонаря, в тумане: свежее дерево и опилки там самое светлое, поэтому рассеянный свет ловят сильнее коры. Под прямым лучом не меняется ничего. */
const glow = (k: string): string => `#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= 1.0 + 5.5 * ${k};`;
let bark: MeshStandardMaterial | null = null, dust: MeshStandardMaterial | null = null, heap: BufferGeometry | null = null;
const uHeap = { value: 0 };
/** Ель на путях в игре одна, поэтому материал один; репетиция под экраном загрузки собирает его шейдер. */
function skin(src: MeshStandardMaterial): MeshStandardMaterial {
  if (bark) return bark; const m = bark = src.clone(), old = src.onBeforeCompile; m.name = 'surf-kerf';
  m.onBeforeCompile = (p, r) => {
    old.call(src, p, r); Object.assign(p.uniforms, { uKerfCut: uCut, uKerfOpen: uOpen, uKerfSag: uSag, uKerfEye: uEye, uKerfTo: uTo });
    const pars = '#include <common>\nvarying vec3 vKerf;\nflat varying vec3 vKerfD, vKerfU;\n';
    p.vertexShader = swap(p.vertexShader, [['#include <common>', `${pars}uniform mat4 uKerfTo;`], ['#include <begin_vertex>', VERT]]);
    p.fragmentShader = swap(p.fragmentShader, [['#include <common>', `${pars}uniform float uKerfCut, uKerfOpen, uKerfSag;\nuniform vec3 uKerfEye;\n${GRAIN}`], ['#include <alphatest_fragment>', FRAG], ['void main() {', `${WOOD}\nvoid main() {`],
      ['float metalnessFactor = metalness * zNrm.a;', 'float metalnessFactor = metalness * zNrm.a * ( 1.0 - zKerf ); roughnessFactor = mix( roughnessFactor, 0.92, zKerf );'],
      ['#include <emissivemap_fragment>', 'if ( zKerf > 0.5 ) normal = zKerfN;\n#include <emissivemap_fragment>'], ['#include <aomap_fragment>', glow('zFresh')]]);
  };
  m.customProgramCacheKey = () => `${src.customProgramCacheKey()}-kerf`; return m;
}
/** Две кучки одной сеткой, по обе стороны ствола. Рост считает шейдер: холмики выше и шире, а край рассыпан крупинками. */
const W = 0.62, L = 0.84, MOUND = `
float zMound( vec2 p ) { p += 0.009 * sin( p.yx * 19.0 + 1.0 ) + 0.006 * sin( p.yx * 47.0 ); vec2 a = ( p - vec2( 0.012, 0.215 ) ) * vec2( 1.25, 1.0 ), b = ( p + vec2( 0.02, 0.200 ) ) * vec2( 1.15, 1.0 ); float r = 0.07 + 0.09 * uHeap; return uHeap * ( exp( - dot( a, a ) / ( r * r ) ) + 0.85 * exp( - dot( b, b ) / ( r * r ) ) ); }`;
function pile(): BufferGeometry { return heap ??= new PlaneGeometry(W, L, 22, 30).rotateX(-Math.PI / 2); }
function saw(): MeshStandardMaterial {
  if (dust) return dust; const m = dust = new MeshStandardMaterial({ name: 'sawdust', color: 0xffffff, roughness: 1 });
  m.onBeforeCompile = (p) => {
    p.uniforms.uHeap = uHeap; const pars = '#include <common>\nvarying vec3 vHeap;\nuniform float uHeap;\n';
    p.vertexShader = swap(p.vertexShader, [['#include <common>', pars + MOUND], ['#include <beginnormal_vertex>', `float z0 = zMound( position.xz ); vec3 objectNormal = normalize( vec3( ( z0 - zMound( position.xz + vec2( 0.01, 0.0 ) ) ) * ${(HIGH * 100).toFixed(2)}, 1.0, ( z0 - zMound( position.xz + vec2( 0.0, 0.01 ) ) ) * ${(HIGH * 100).toFixed(2)} ) );`], ['#include <begin_vertex>', `vec3 transformed = position; transformed.y += z0 * ${HIGH.toFixed(3)}; vHeap = position;`]]);
    p.fragmentShader = swap(p.fragmentShader, [['#include <common>', `${pars}${GRAIN}${MOUND}`], ['#include <map_fragment>', `float zM = zMound( vHeap.xz ), zD = clamp( zM * 1.7 - 0.02, 0.0, 1.0 ), zC = zCell( vHeap ); vec2 zE = abs( vHeap.xz ) / vec2( ${(W / 2).toFixed(2)}, ${(L / 2).toFixed(2)} ); zD *= smoothstep( 1.0, 0.8, max( zE.x, zE.y ) );
if ( zGrain( vHeap, zC, zD ) < 0.5 ) discard;
float zH = zHash( floor( vHeap * zC ) + 90.0 ), zL = zHash( floor( vHeap * 42.0 ) + 31.0 ); diffuseColor.rgb = mix( vec3( 0.18, 0.13, 0.078 ), vec3( 0.48, 0.355, 0.22 ), zH * 0.7 + zL * 0.3 ) * ( 0.62 + 0.38 * zD );`], ['#include <aomap_fragment>', glow('1.0')]]);
  };
  m.customProgramCacheKey = () => 'sawdust'; return m;
}

/** Держит щель и кучки одной ели. level — ход 0–1 от сервера, broken — уже распилена. */
export class Kerf {
  private goal = 0; private now = -1; private flow = 0; private next = 0; private side = 1; private puff = 0; private readonly heap: Mesh; private readonly p = new Vector3(); private readonly d = new Vector3(); private readonly inv = new Matrix4();
  private readonly root: Group; private readonly burst: (kind: string, pos: Vector3, dir?: Vector3) => void;
  constructor(root: Group, burst: (kind: string, pos: Vector3, dir?: Vector3) => void) {
    this.root = root; this.burst = burst;
    const h = this.heap = new Mesh(pile(), saw()); h.name = 'sawdust'; h.position.set(C.x, FLOOR, C.z); h.rotation.y = -Math.atan2(D.z, D.x); h.receiveShadow = true; root.add(h); this.show();
  }
  /** Модель приехала: коре целого ствола — материал со щелью. */
  dress(o: Object3D): void {
    o.updateMatrixWorld(true); this.inv.copy(o.matrixWorld).invert();
    o.traverse((q) => { const m = q as Mesh; if (!m.isMesh || !(m.material as MeshStandardMaterial).name.startsWith('surf-')) return; let up: Object3D | null = m; while (up && !up.name.startsWith('whole')) up = up.parent; if (!up) return;
      uTo.value.multiplyMatrices(this.inv, m.matrixWorld); m.material = skin(m.material as MeshStandardMaterial); const back = new Matrix4();
      m.onBeforeRender = (_r, _s, cam) => { const e = uEye.value.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(back.copy(o.matrixWorld).invert()).sub(C); e.set(e.dot(D), e.y, e.dot(S)); };
    });
  }
  set(level: number, broken: boolean): void {
    const k = broken ? 1 : Math.min(1, Math.max(0, level)); if (k === this.goal && this.now >= 0) return;
    if (this.now < 0 || k < this.goal || k - this.goal > 0.1) this.now = k; else this.flow = 0.45; // вошёл в игру посреди дела: щель сразу на месте
    this.goal = k; this.show();
  }
  update(dt: number): void {
    this.heap.visible = this.now > 0.004; // до первого кадра игры видна: её шейдер собирает репетиция
    if (this.now < this.goal) { this.now = Math.min(this.goal, this.now + dt * Math.max(0.05, (this.goal - this.now) * 4)); this.show(); }
    if (this.flow <= 0) return; this.flow -= dt; if ((this.next -= dt) > 0) return; this.next = 0.03; this.side = -this.side;
    const y = low(this.now), z = this.side * Math.sqrt(Math.max(0.004, R * R - y * y)); this.p.copy(C).addScaledVector(S, z); this.p.y += y; this.d.copy(S).multiplyScalar(this.side); this.d.y = -0.5; // root лежит прямо в engine.world: его matrix — настоящие координаты, а matrixWorld сдвинута
    this.p.applyMatrix4(this.root.matrix); this.d.transformDirection(this.root.matrix); this.burst('kerf', this.p, this.d); if (++this.puff % 7 === 0) this.burst('puff', this.p, this.d);
  }
  private show(): void {
    const k = Math.max(0, this.now); uCut.value = low(k); uOpen.value = Math.min(1, k * 40); uSag.value = Math.max(0, (k - 0.35) / 0.65) ** 2; uHeap.value = Math.sqrt(k);
  }
}
