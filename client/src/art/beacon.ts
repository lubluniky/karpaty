/** Огонь, который видно издалека сквозь туман: красный фонарь Стрілочника за 240 м. Вблизи его нет, там светит сам фонарь и ореол в воздухе. Один вызов отрисовки, деревья его закрывают. */
import { CanvasTexture, Color, Sprite, SpriteMaterial, Vector3, type ColorRepresentation, type Object3D } from 'three';

const NEAR = 0.67;
let dot: CanvasTexture | null = null;
function glow(): CanvasTexture {
  if (dot) return dot;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, a] of [[0, 1], [0.07, 0.9], [0.16, 0.3], [0.4, 0.07], [1, 0]] as const) r.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = r; g.fillRect(0, 0, 64, 64); return dot = new CanvasTexture(c);
}

/** offset в осях кости, как info.light. size — доля высоты кадра, которую сияние не опускает ниже; power — яркость. */
export function createBeacon(parent: Object3D, offset: readonly [number, number, number], color: ColorRepresentation, power = 3, size = 0.05): Sprite {
  const m = new SpriteMaterial({ map: glow(), color: new Color(color).multiplyScalar(power), depthWrite: false, fog: false, transparent: true }), s = new Sprite(m), a = new Vector3(), b = new Vector3();
  s.position.set(...offset); s.name = 'beacon'; s.renderOrder = 5; parent.add(s);
  s.onBeforeRender = (_r, _s, cam) => {
    // Сияние шире человека, и насыпь срезала бы его снизу, как закат. Рисуем его ближе к глазу на треть пути, на экране это то же место и тот же размер; что стоит ближе, закрывает по-прежнему.
    const d = a.fromArray(offset).applyMatrix4(parent.matrixWorld).distanceTo(b.setFromMatrixPosition(cam.matrixWorld)), k = Math.min(1, Math.max(0, (d - 25) / 60));
    m.opacity = k * k * (3 - 2 * k); const r = Math.max(0.01, 2 * d * size / cam.projectionMatrix.elements[5]!) * NEAR; s.matrixWorld.makeScale(r, r, r).setPosition(a.sub(b).multiplyScalar(NEAR).add(b));
  };
  return s;
}
