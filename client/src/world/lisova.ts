/**
 * Огни «Лісової» в конце главы 1: последнее, что видят из кабины. Стоят за концом пути, с каждым метром крупнее, до затемнения не гаснут.
 * Самой станции здесь нет, её строит мир главы 2. Как в art/beacon: ядро в той же точке экрана, но с глубиной сразу за носом паровоза, поэтому туман его не съедает.
 * Ели огни не гасят нарочно: заслон проверяем только рядом с глазом (своя крыша, стена вагона), и гаснут они плавно. Пять вызовов, шейдеры собирает общий прогрев.
 */
import { CanvasTexture, Color, Group, Sprite, SpriteMaterial, Vector3 } from 'three';
import type { Engine, System } from '../engine/types.ts';
import { nearestS, railAt, type WorldData } from './data.ts';

/** С какого метра пути видны: чуть раньше слов Веры на 2600. */
const FROM = 2585;
/** Глубина ядра и проверки заслона, м от глаза. */
const FRONT = 7.5, NEAR = 16;
/** Вбок от оси пути, над рельсом, за концом пути, яркость. */
const LIGHTS = [[-15, 4.2, 6, 1], [-3, 8.5, 34, 0.75], [12, 5.2, 16, 0.9]] as const;
/** Поперечник в долях высоты кадра. */
const size = (d: number): number => 0.005 + 1.2 / Math.max(60, d);

function spot(soft: boolean): CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, a] of soft ? [[0, 0.6], [0.3, 0.25], [0.6, 0.07], [1, 0]] as const : [[0, 1], [0.9, 1], [1, 0]] as const) r.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new CanvasTexture(c);
}

export function createLisova(d: WorldData): System {
  const root = new Group(), eye = new Vector3(), a = new Vector3(), b = new Vector3(), core = spot(false), soft = spot(true), end = { x: 0, y: 0, z: 0, yaw: 0, grade: 0 };
  railAt(d.rail, (d.rail.length / 3 - 1) * 4, end); const sin = Math.sin(end.yaw), cos = Math.cos(end.yaw);
  let query: WebGLQuery | null = null, open = false, wait = false, late = 0, seen = 1, level = 0, on = 0;
  const sprite = (map: CanvasTexture | null, power: number, order: number): Sprite => {
    const m = new SpriteMaterial(map ? { map, color: new Color().setRGB(1, 0.42, 0.075).multiplyScalar(power), fog: false, transparent: true, ...(map === core ? { alphaTest: 0.5 } : { depthWrite: false }) } : { colorWrite: false, depthWrite: false, fog: false, transparent: true });
    const s = new Sprite(m); s.frustumCulled = false; s.renderOrder = order; root.add(s); return s;
  };
  /** Ставит квадрат в ту же точку экрана на глубину near, w — доля высоты кадра. */
  const put = (s: Sprite, near: number, w: (d: number) => number): void => {
    const at = s.position.clone(); s.onBeforeRender = (_r, _s, cam) => {
      a.copy(at).applyMatrix4(root.matrixWorld); b.setFromMatrixPosition(cam.matrixWorld); const l = a.distanceTo(b), n = Math.min(1, near / l), k = Math.max(1e-4, 2 * l * w(l) / cam.projectionMatrix.elements[5]!) * n;
      s.matrixWorld.makeScale(k, k, k).setPosition(a.sub(b).multiplyScalar(n).add(b));
    };
  };
  for (const [x, y, z, p] of LIGHTS) { const s = sprite(core, 2.6 * p, 5); s.name = 'lisova'; s.position.set(end.x + sin * z + cos * x, end.y + y, end.z + cos * z - sin * x); put(s, FRONT, (l) => size(l) * level); }
  const mid = new Vector3(end.x + sin * 18 - cos * 2, end.y + 5, end.z + cos * 18 + sin * 2);
  const halo = sprite(soft, 0.6, 4); halo.name = 'lisova.halo'; halo.position.copy(mid); put(halo, 35, (l) => (0.05 + 26 / Math.max(60, l)) * level);
  const probe = sprite(null, 0, 4); probe.name = 'lisova.probe'; probe.position.copy(mid); put(probe, NEAR, () => 0.02);
  const place = probe.onBeforeRender;
  probe.onBeforeRender = (r, ...rest) => {
    place(r, ...rest); const gl = r.getContext() as WebGL2RenderingContext;
    if (wait && query && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) { seen = gl.getQueryParameter(query, gl.QUERY_RESULT) ? 1 : 0; wait = false; late = 0; }
    else if (wait && ++late > 90) { seen = 1; wait = false; late = 0; gl.deleteQuery(query); query = null; } // карта молчит: лучше огни, чем пустой лес
    if (!wait && (query ??= gl.createQuery())) { gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, query); open = true; }
  };
  probe.onAfterRender = (r) => { if (open) { const gl = r.getContext() as WebGL2RenderingContext; gl.endQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE); open = false; wait = true; } };
  root.visible = false;
  return {
    init(e: Engine) { e.world.add(root); },
    update(dt: number, e: Engine) {
      eye.setFromMatrixPosition(e.camera.matrixWorld).add(e.origin); const near = nearestS(d.rail, eye.x, eye.z) >= FROM;
      on += ((near ? 1 : 0) - on) * Math.min(1, dt * 1.2); level = near || on > 0.02 ? level + (on * seen - level) * Math.min(1, dt * 2.5) : 0; root.visible = near || level > 0.01;
    },
    dispose() { root.removeFromParent(); for (const s of root.children as Sprite[]) s.material.dispose(); core.dispose(); soft.dispose(); },
  };
}
