/** Вспышки по событию игры: щепки, искры, пар, осколки, дыхание, пепел. Место — в настоящих координатах; случилось в вагоне — частицы поедут вместе с ним. */
import { Vector3 } from 'three';
import type { Fx } from './system.ts';
import type { Kind } from './particles.ts';

/** вид, сколько, скорость вдоль dir, разлёт, размер, жизнь, разброс места (x, y, z) */
type Part = readonly [kind: Kind, n: number, speed: number, spread: number, size: number, life: number, box?: readonly [number, number, number]];
const BURSTS = {
  /** топор в дерево */ chop: [['chip', 13, 2.5, 1.5, 1, 1], ['bark', 7, 1.8, 1.4, 1, 1], ['dust', 2, 0.5, 0.35, 0.6, 0.8]],
  /** опилки из-под пилы */ sawdust: [['chip', 18, 0.7, 0.8, 0.6, 0.8, [0.14, 0.03, 0.36]], ['dust', 2, 0.25, 0.3, 0.5, 0.8, [0.1, 0.05, 0.3]]],
  /** струйка из щели на поваленной ели: чаще и тоньше */ kerf: [['crumb', 14, 0.38, 0.13, 1, 0.6, [0.025, 0.07, 0.025]]], puff: [['dust', 1, 0.2, 0.08, 0.3, 0.6, [0.04, 0.04, 0.04]]],
  /** железо о железо, дрова в топку */ spark: [['grit', 20, 2.6, 2.0, 1, 1], ['spark', 14, 1.1, 0.8, 0.7, 0.6]],
  /** пар из-под клапана */ steam: [['jet', 14, 4.2, 0.7, 1, 1], ['steam', 9, 1.3, 0.5, 0.8, 1]],
  /** окно вместе с рамой */ splinter: [['shard', 26, 2.6, 1.7, 1, 1, [0.5, 0.45, 0.5]], ['glint', 18, 2.4, 1.6, 1, 1, [0.5, 0.45, 0.5]], ['chip', 10, 2.2, 1.5, 1.2, 1, [0.4, 0.4, 0.4]], ['dust', 3, 0.6, 0.4, 1, 1]],
  /** одно стекло */ glass: [['shard', 22, 2.1, 1.4, 0.9, 1, [0.35, 0.35, 0.35]], ['glint', 20, 2.0, 1.4, 1, 1, [0.35, 0.35, 0.35]]],
  /** жар из-под крышки грелки: клубок с кулак, тает над рукой */ warmth: [['breath', 6, 0.6, 0.12, 1.5, 0.9], ['grit', 3, 0.7, 0.25, 0.5, 0.5]],
  /** то же у самых глаз: струйка, сквозь неё всё видно */ waft: [['breath', 2, 0.6, 0.05, 0.3, 0.6], ['grit', 2, 0.6, 0.15, 0.3, 0.4]],
  /** пар из-под вагона: низкий клуб у подножки */ vent: [['jet', 5, 2.6, 0.5, 0.8, 0.8], ['steam', 4, 1.0, 0.5, 0.7, 0.8]],
  /** железо звякнуло о железо: пара искр */ tick: [['grit', 5, 1.1, 0.9, 0.7, 0.5], ['spark', 3, 0.7, 0.6, 0.5, 0.4]],
  /** свой выдох: он в полуметре от глаз, поэтому тонкой струйкой */ sigh: [['breath', 2, 0.7, 0.04, 0.26, 0.55]],
  /** засов встал в гнездо: искры с железа и пыль с рамы */ bolt: [['spark', 9, 0.9, 0.7, 0.75, 0.6, [0.03, 0.03, 0.12]], ['grit', 6, 1.2, 0.8, 0.8, 0.6], ['dust', 4, 0.3, 0.25, 0.7, 1, [0.05, 0.1, 0.7]]],
  /** нитки и пыль от ткани */ lint: [['dust', 2, 0.25, 0.2, 0.35, 0.8], ['flake', 5, 0.3, 0.3, 0.5, 0.5]],
  /** выдох на морозе */ breath: [['breath', 4, 0.55, 0.07, 1, 1]],
  dust: [['dust', 8, 0.6, 0.55, 1, 1, [0.15, 0.1, 0.15]]],
  /** ель рухнула: низкое широкое облако сора вдоль ствола */ thud: [['haze', 9, 1.1, 1.3, 1, 1, [1.6, 0.3, 1.6]], ['bark', 8, 3.0, 1.6, 1.1, 1.1, [1.6, 0.2, 1.6]]],
  snow: [['flake', 22, 1.0, 0.9, 1, 1, [0.25, 0.1, 0.25]]],
  /** ржавчина и окалина из-под ломика */ rust: [['bark', 12, 1.2, 1.0, 0.55, 0.9], ['dust', 3, 0.4, 0.3, 0.5, 0.8]],
  /** безбілетник рассыпался: место — грудь, пепел стоит по росту */ ash: [['ash', 190, 0.25, 0.40, 1.1, 1, [0.42, 1.55, 0.34]], ['dust', 12, 0.2, 0.25, 1.3, 1.3, [0.36, 1.3, 0.30]]],
} as const satisfies Record<string, readonly Part[]>;
export type BurstKind = keyof typeof BURSTS;
/** Имена, которыми то же самое зовёт игра. */
const ALIAS: Record<string, BurstKind> = { chips: 'chop', sparks: 'spark', stoke: 'spark', fade: 'ash', window: 'splinter' };

export function makeBurst(fx: Fx): (kind: string, pos: Vector3, dir?: Vector3) => void {
  const at = new Vector3(), way = new Vector3(), p = fx.particles, r = () => p.rnd() * 2 - 1;
  return (kind, pos, dir) => {
    const list: readonly Part[] | undefined = BURSTS[(ALIAS[kind] ?? kind) as BurstKind]; if (!list) return;
    at.copy(pos); if (dir && dir.lengthSq() > 1e-6) way.copy(dir).normalize(); else way.set(0, 0.7, 0);
    const f = p.frameOf(at, way), floor = f ? 1.06 : at.y - 1.3;
    if (list === BURSTS.spark && f === 1 && fx.hearth && Math.abs(at.x) < 0.8 && at.z > -1.9) { fx.hearth(); return; }
    for (const [k, count, speed, spread, size, life, box] of list) {
      const n = Math.max(1, Math.round(count * (count > 6 ? fx.rate : 1))), bx = box?.[0] ?? 0.05, by = box?.[1] ?? 0.05, bz = box?.[2] ?? 0.05;
      for (let i = 0; i < n; i++) {
        const v = speed * (0.45 + p.rnd() * 0.9);
        p.spawn(k, at.x + r() * bx * 0.5, at.y + r() * by * 0.5, at.z + r() * bz * 0.5, way.x * v + r() * spread, way.y * v + r() * spread * 0.8, way.z * v + r() * spread, size * (0.55 + p.rnd() * 0.9), life * (0.75 + p.rnd() * 0.5), floor, f);
      }
    }
  };
}
