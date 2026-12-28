// Глава 3 для бота страницы. Ставится после brain.js, тот отдаёт сюда план, когда на сервере глава 3. Ход взят у бота правил (server/internal/rules/ch3_test.go).
(globalThis.chapters ??= {})[3] = (k) => {
  const { z, s, h, first, bot, Do, act, use, hold, find, all, count, held, step, look, press, showTicket, me, mate, world } = k, rail = { x: 0, y: 0, z: 0, yaw: 0 };
  /** Метры вдоль пути и вбок от него: так описана пещера в data/biomes/ch3.json. */
  const at = (ss, d) => { z.world.railAt(ss, rail); return [rail.x + Math.cos(rail.yaw) * d, rail.z - Math.sin(rail.yaw) * d]; };
  const off = (x, zz) => { const ss = z.world.nearestS(x, zz); z.world.railAt(ss, rail); return [ss, (x - rail.x) * Math.cos(rail.yaw) - (zz - rail.z) * Math.sin(rail.yaw)]; };
  // Из зала по галерее в караулку: точки с оси хода loop (она скруглена, углы из data лежат в стене) и дверь hut.
  const path = [[974, -5.5], [971, -8], [970, -16], [972.1, -20.4], [977.4, -23.4], [984.7, -25.1], [994.2, -25.6], [994.2, -29.5]];
  let leg = -1, way = 0, close = 1e9, stuck = 0;
  /** Идти по галерее: dir 1 к караулке, −1 к вагону. true — путь кончился. */
  const walk = (dir) => {
    if (h.frame) { leg = -1; step(0, ...at(...path[0]), 0.7); return false; }
    if (way !== dir || leg < 0) { way = dir; const [a, b] = off(h.at.x, h.at.z); leg = 0; let best = 1e9; const cave = b < -8.9; path.forEach((p, i) => { if (cave !== (p[1] < -8.9)) return; const l = Math.hypot(p[0] - a, p[1] - b); if (l < best) { best = l; leg = i; } }); }
    if (leg >= path.length) return true;
    // Драка отбросила за угол, и до точки уже стена: две с половиной секунды не ближе — отходим на точку назад, оттуда видно.
    { const [x, zz] = at(...path[leg]), l = Math.hypot(x - h.at.x, zz - h.at.z), key = leg * 1000 + l; if (Math.floor(close / 1000) !== leg || key < close - 0.15) { close = key; stuck = 0; } else if (++stuck > 150) { stuck = 0; close = 1e9; leg = Math.max(0, Math.min(path.length - 1, leg - dir)); return false; } }
    { const [a, b] = off(h.at.x, h.at.z); bot.job = `галерея ${leg} из ${dir}, s ${a.toFixed(1)} d ${b.toFixed(1)}, стоит ${stuck}${stuck > 40 ? ' рядом ' + all().filter((e) => e.id !== s.me && !e.frame && Math.hypot(e.wx - h.at.x, e.wz - h.at.z) < 2).map((e) => `${e.typeName}/${e.state}/${e.anim & 127}/${e.hp} ${Math.hypot(e.wx - h.at.x, e.wz - h.at.z).toFixed(1)}`).join(', ') : ''}`; if (stuck === 120) (globalThis.stucks ??= []).push(bot.job); }
    if (step(0, ...at(...path[leg]), 0.7)) { leg += dir; if (leg < 0) leg = path.length; }
    return leg >= path.length;
  };
  /** К вагону: из галереи сперва выйти в зал. */
  const home = (f, x, zz, near) => { if (!h.frame && off(h.at.x, h.at.z)[1] < -8.9 && !walk(-1)) return false; way = 0; return step(f, x, zz, near); };
  const seat = () => { const m = me(); return m && m.target && s.entities.get(m.target)?.typeName === 'bench' ? s.entities.get(m.target) : null; };
  /** С лавки встают шагом в проход и дальше по нему: остановишься рядом — клиент посадит обратно, а сосед у окна не выйдет. */
  const stand = () => { const b = seat(); if (b) step(2, 0, b.z + (first ? 1.5 : -1.5), 0.3); return !b; };
  const benches = () => all().filter((e) => e.typeName === 'bench' && e.frame === 2);
  const drive = () => {
    if (!first) { home(2, 0, 1, 0.5); return; }
    const t = s.train, cold = t.fire < 45 || t.pressure < 50, log = cold && !count('wood') ? find('wood', (x) => x.frame === 1) : null;
    if (h.frame !== 1) { home(1, 0, -1.7, 0.4); return; }
    if (log) { use(log, 0.5); return; }
    if (cold && count('wood')) { if (step(1, 0, -1.7, 0.4)) act({ do: Do.stoke }, 1.4); return; }
    if (!step(1, 0.3, -1.8, 0.35)) return;
    if (t.throttle === 0 && mate()?.frame) { const r = find('throttle'); act({ do: Do.throttle, id: r?.id, n: 100 }, 2); }
  };
  return (q) => {
    let w;
    if (q('tunnel') || q('leave')) { if (stand()) drive(); return; }
    if (q('mirror')) {
      const e = find('mirror'); if (!e) { press(false); return; } const [ss, d] = off(e.wx, e.wz);
      if (step(0, ...at(ss + (first ? 1.2 : -1.2), d + 4), 0.8)) { press(false); k.aim([e.wx, e.wy, e.wz]); } return;
    }
    if ((w = q('lamp'))) {
      if (w.step === 0) { if (!walk(1)) return; const e = find('spare_lamp'); if (e && first) use(e, 0.3); else press(false); return; }
      way = way === 1 ? 0 : way; if (!count('spare_lamp')) { home(2, 0, 0.5, 0.5); return; }
      const e = find('lamp', (x) => x.frame === 2 && x.z > 0); if (e && home(2, -0.1, 0.35, 0.3)) { const f = s.frames[2], c = Math.cos(f.yaw), n = Math.sin(f.yaw); k.aim([f.x - 1.025 * c, f.y + 2.55, f.z + 1.025 * n]); act({ do: Do.use, id: e.id }, 1.5); } return;
    }
    if (q('sit')) {
      if (h.frame !== 2) { home(2, 0, 1.2, 0.5); return; }
      const mine = first ? 'ticket_left' : 'ticket_right', b = seat();
      if (!count(mine)) { const e = find(mine); if (e && stand()) use(e, globalThis.farTicket ? 0.45 : 0.2); return; } // ближе 0,3 м к половинке по z: дальше от неё её закрывает спинка лавки (М29)
      if (!b) {
        const m = mate(), on = m?.target ? s.entities.get(m.target) : null; let to = on?.typeName === 'bench' ? on : null;
        if (!to && first) to = benches().sort((x, y) => Math.hypot(x.x + 0.72, x.z - 1.4) - Math.hypot(y.x + 0.72, y.z - 1.4))[0];
        if (!to) { step(2, 0, 0.6, 0.4); return; }
        if (held().startsWith('ticket')) { hold('flashlight'); return; } // с билетом в руке кнопки «сесть» нет
        if (step(2, to.x * 0.3, to.z, 0.45)) { look(to); act({ do: Do.use, id: to.id }, 1.2); } return;
      }
      const c = find('controller'); bot.job = `сижу, в руке ${held()}, він ${c ? c.state : 'нема'}`; press(false); showTicket(mine); h.pitch = -0.7; return;
    }
    press(false);
  };
};
