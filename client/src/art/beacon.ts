/**
 * Огонь, который видно издалека сквозь туман: красный фонарь Стрілочника за 240 м при горящем прожекторе. Вблизи его нет, там светит сам фонарь и ореол в воздухе. Три вызова.
 * Воздух (world/air) кладётся поверх кадра по глубине, и облако прожектора красило бы огонь в розовый. Поэтому ядро рисуем в ту же точку экрана, но с глубиной сразу за носом паровоза: туман перед ним почти не копится, цвет остаётся красным. Слабый ореол лежит на своём настоящем месте, туман его размывает.
 * Глубина ненастоящая, и деревья ядро не закрыли бы: виден ли фонарь на своём месте, отвечает карта (occlusion query на невидимом квадрате), ответ приходит через кадр-другой.
 */
import { CanvasTexture, Color, Sprite, SpriteMaterial, Vector3, type ColorRepresentation, type Object3D } from 'three';

/** Глубина ядра, м от глаза: дальше трубы и прожектора, ближе облака. */
const FRONT = 7.5;
/** Ближе 160 м огонь на экране мельче, иначе он закрывает саму фигуру: на 40 м должен читаться силуэт с красной точкой. */
const small = (d: number): number => 0.38 + 0.62 * Math.min(1, Math.max(0, (d - 40) / 120));
const maps: CanvasTexture[] = [];
/** 0 — круг, 1 — мягкое пятно. */
function map(i: 0 | 1): CanvasTexture {
  if (maps[i]) return maps[i];
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, a] of i ? [[0, 0.8], [0.25, 0.4], [0.55, 0.1], [1, 0]] as const : [[0, 1], [0.9, 1], [1, 0]] as const) r.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return maps[i] = new CanvasTexture(c);
}

/** offset в осях кости, как info.light. size — поперечник ядра в долях высоты кадра, меньше он вдали не бывает; power — яркость. */
export function createBeacon(parent: Object3D, offset: readonly [number, number, number], color: ColorRepresentation, power = 6, size = 0.0105): Sprite {
  const tint = new Color(color), top = Math.max(tint.r, tint.g, tint.b) || 1; tint.setRGB(tint.r / top, tint.g / top * 0.25, tint.b / top * 0.25).multiplyScalar(power);
  const s = new Sprite(new SpriteMaterial({ map: map(0), color: tint, alphaTest: 0.5, fog: false, transparent: true })), probe = new Sprite(new SpriteMaterial({ colorWrite: false, depthWrite: false, fog: false, transparent: true }));
  const halo = new Sprite(new SpriteMaterial({ map: map(1), color: tint.clone().multiplyScalar(0.5), depthWrite: false, fog: false, transparent: true }));
  const a = new Vector3(), b = new Vector3(); let query: WebGLQuery | null = null, open = false, wait = false, late = 0, seen = 0, level = 0;
  s.name = 'beacon'; probe.name = 'beacon.probe'; halo.name = 'beacon.halo'; halo.position.set(...offset); halo.renderOrder = 4; halo.frustumCulled = false; s.position.set(...offset); probe.position.set(...offset); s.renderOrder = 5; probe.renderOrder = 4; s.frustumCulled = probe.frustumCulled = false; parent.add(s, probe, halo);
  probe.onBeforeRender = (r, _s, cam) => {
    const gl = r.getContext() as WebGL2RenderingContext, d = a.fromArray(offset).applyMatrix4(parent.matrixWorld).distanceTo(b.setFromMatrixPosition(cam.matrixWorld)), w = Math.max(0.3, 2 * d * 0.006 / cam.projectionMatrix.elements[5]!);
    probe.matrixWorld.makeScale(w, w, w).setPosition(a.sub(b).multiplyScalar(0.99).add(b));
    if (wait && query && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) { seen = gl.getQueryParameter(query, gl.QUERY_RESULT) ? 1 : 0; wait = false; late = 0; }
    else if (wait && ++late > 90) { seen = 1; wait = false; late = 0; gl.deleteQuery(query); query = null; } // карта молчит (или контекст пересоздан): лучше огонь сквозь ёлку, чем погасший
    if (!wait && (query ??= gl.createQuery())) { gl.beginQuery(gl.ANY_SAMPLES_PASSED_CONSERVATIVE, query); open = true; }
  };
  probe.onAfterRender = (r) => { if (open) { (r.getContext() as WebGL2RenderingContext).endQuery(WebGL2RenderingContext.ANY_SAMPLES_PASSED_CONSERVATIVE); open = false; wait = true; } };
  s.onBeforeRender = (_r, _s, cam) => {
    level += (seen - level) * 0.25;
    const d = a.fromArray(offset).applyMatrix4(parent.matrixWorld).distanceTo(b.setFromMatrixPosition(cam.matrixWorld)), k = Math.min(1, Math.max(0, (d - 18) / 20)), n = Math.min(FRONT, d * 0.67) / d;
    const w = Math.max(1e-4, 2 * d * size * small(d) / cam.projectionMatrix.elements[5]! * k * k * (3 - 2 * k) * (level < 0.02 ? 0 : level)) * n; s.matrixWorld.makeScale(w, w, w).setPosition(a.sub(b).multiplyScalar(n).add(b));
  };
  halo.onBeforeRender = (_r, _s, cam) => {
    const d = a.fromArray(offset).applyMatrix4(parent.matrixWorld).distanceTo(b.setFromMatrixPosition(cam.matrixWorld)), k = Math.min(1, Math.max(0, (d - 18) / 20)), w = Math.max(1e-4, 2 * d * size * 4 * small(d) / cam.projectionMatrix.elements[5]! * k * level) * 0.67;
    halo.matrixWorld.makeScale(w, w, w).setPosition(a.sub(b).multiplyScalar(0.67).add(b)); // ближе к глазу на треть пути, иначе насыпь срежет низ
  };
  return s;
}
