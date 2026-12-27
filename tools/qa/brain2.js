// Глава 2 для бота страницы. Ставится после brain.js, тот отдаёт сюда план, когда на сервере глава 2. Ход взят у бота правил (server/internal/rules/ch2_test.go).
// Во дворе путь прямой: x — вбок от рельсов, z — метры пути. Дорожка x = 3,6 свободна от вагонов до ворот.
(globalThis.chapters ??= {})[2] = (k) => {
  const { z, s, h, first, bot, Do, act, use, find, count, step, look, press, me, mate, stoke } = k, LANE = 3.6;
  const shed = (x, zz) => x > 10.4 && x < 19.6 && zz > 182.5 && zz < 189.5;
  /** По двору: дорожкой вдоль поезда, в сарай только через западную дверь (z 185–187). */
  const nav = (x, zz, near) => {
    if (h.frame) { step(0, LANE, Math.min(zz, 146), 0.7); return false; }
    if (shed(h.x, h.z)) return shed(x, zz) ? step(0, x, zz, near) : (step(0, Math.abs(h.z - 186) > 0.5 ? 12 : 8.8, 186, 0.3), false);
    if (shed(x, zz)) { if (h.x > 8.2 && Math.abs(h.z - 186) < 0.6) { step(0, 12, 186, 0.3); return false; } if (Math.abs(h.z - 186) > 1.5) step(0, LANE, 186, 0.6); else step(0, 8.8, 186, 0.4); return false; }
    if (Math.abs(h.z - zz) > 3) { step(0, LANE, Math.abs(h.x - LANE) > 1 ? h.z : zz, 0.6); return false; }
    return step(0, x, zz, near);
  };
  /** В вагон: со двора сперва назад к хвосту. */
  const home = (f, x, zz, near) => { if (!h.frame && h.z > 150) { nav(LANE, 146, 0.8); return false; } return step(f, x, zz, near); };
  const obj = (x, zz) => { const i = z.world.nearestObject(x, zz, 0.8); return i >= 0 && !s.objects.get(i)?.state ? i : -1; };
  const work = (x, zz, sx, sz) => { const i = obj(x, zz); if (i < 0) return false; if (nav(sx, sz, 0.4)) { look({ wx: x, wz: zz }); act({ do: Do.work, obj: i }, 0.8); } return true; };
  const HEAPS = [[8, 176, 6.6, 176], [6.6, 146, 5.2, 146]];
  const guard = (x, zz) => { if (nav(x, zz, 0.8)) press(false); };
  /** Топливо: дрова у дороги, потом ели, как в главе 1. */
  const heat = (want) => {
    if (count('wood') < 6 && s.train.v < 0.1) for (const q of HEAPS) if (work(...q)) return;
    if (!h.frame && h.z > 150) { home(1, 0, -1.7, 0.4); return; } stoke(want);
  };
  return (q) => {
    let w; const m = mate();
    if (q('gate')) { const e = find('crank_broken'); if (!first) return guard(LANE, 194); if (e && nav(e.wx + 0.7, e.wz - 0.8, 0.5)) use(e, 0.6); return; }
    if (q('iron')) { if (!first) return guard(8, 186); for (const p of [[12.5, 183.8, 12.5, 185.2], [12.4, 188.2, 12.4, 186.8], [15, 183.7, 15, 185.2]]) if (work(...p)) return; bot.job = 'лома нет'; return press(false); }
    if (q('crank')) {
      if (!count('crank_broken')) { const e = find('crank_broken'); if (first && e && (e.frame ? home(e.frame, e.x * 0.35, e.z, 0.5) : nav(e.wx - 0.9, e.wz, 0.6))) use(e, 0.6); else if (!first) home(2, 0, 2, 0.8); return; }
      if (home(3, 0.2, 1.6, 0.4)) act({ do: Do.craft, n: s.recipes.indexOf('crank') }, 1.8); return;
    }
    if ((w = q('winch'))) {
      const e = find('winch'); if (!e) { bot.job = 'лебёдки нет'; return; } const on = me()?.target === e.id;
      if (w.step === 0 && !count('crank')) { const c = first && find('crank'); if (c) { if (c.frame ? home(c.frame, c.x * 0.35, c.z, 0.5) : nav(c.wx, c.wz, 0.7)) use(c, 0.6); } else guard(LANE, 194); return; }
      bot.job = `лебёдка ${e.state >> 8} %${on ? ', кручу' : ''}`; if (on) return press(false);
      if (nav(first ? 5.1 : 3.6, first ? 198.1 : 198.3, 0.35)) { press(false); k.aim([e.wx, e.wy + 0.84, e.wz]); act({ do: Do.use, id: e.id }, 1.2); } return;
    }
    if (q('steam')) { if (first || count('wood') < 3 || !m?.frame) return heat(65); return void home(2, 0, 2, 0.8); }
    if ((w = q('depart')) && w.step === 0) { if (first) return heat(65); const b = find('handbrake'); if (b && home(3, 0, -4.8, 0.45)) { look(b); act({ do: Do.use, id: b.id }, 1.5); } return; }
    if (first) { const t = s.train, r = find('throttle'); if (t.throttle === 0 && t.pressure > 48 && m?.frame) { if (home(1, 0.3, -1.8, 0.35)) act({ do: Do.throttle, id: r?.id, n: 100 }, 2); return; } return heat(60); }
    home(2, 0, h.frame === 2 ? 2 : 1, 0.6);
  };
};
