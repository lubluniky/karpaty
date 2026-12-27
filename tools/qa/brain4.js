// Глава 4 для бота страницы. Ставится после brain.js, тот отдаёт сюда план, когда на сервере глава 4. Ход взят у бота правил (server/internal/rules/ch4_bot.go).
(globalThis.chapters ??= {})[4] = (k) => {
  const { z, s, h, first, bot, Do, act, use, find, count, step, look, press, mate, world, aim, objects, clock } = k, o = { x: 0, y: 0, z: 0 }, barred = new Map();
  let heap = -1, since = 0, drops = 0; bot.column = 0; bot.lever = 0;
  const kind = (i) => objects[z.world.objectType(i)] ?? objects.objects?.[z.world.objectType(i)], fuel = () => count('wood') + count('coal') * 2;
  /** Топливо вокруг поезда: кучу угля и поленницу берут руками, дерево рубят. */
  const gather = () => {
    if (heap < 0 || s.objects.get(heap)?.state || clock() - since > 25) {
      if (heap >= 0 && !s.objects.get(heap)?.state) barred.set(heap, clock() + 90);
      heap = -1; since = clock(); let far = 1e9; const [cx, cz] = world(2, 0, 0);
      for (let r = 3; r < 48; r += 3) for (let a = 0; a < 6.28; a += 3 / r) {
        const i = z.world.nearestObject(cx + Math.sin(a) * r, cz + Math.cos(a) * r, 2.5); if (i < 0 || (barred.get(i) ?? 0) > clock() || s.objects.get(i)?.state) continue;
        const q = kind(i); if (!q || (q.gives !== 'wood' && q.gives !== 'coal') || (q.tool === 'axe' && !count('axe'))) continue;
        z.world.objectPos(i, o); const l = Math.hypot(o.x - h.at.x, o.z - h.at.z) + 8 * q.hp / (q.n * (q.gives === 'coal' ? 2 : 1)) + ((i & 1) === (first ? 0 : 1) ? 0 : 5); if (l < far) { far = l; heap = i; }
      }
      if (heap < 0) { bot.job += ' топлива не видно'; press(false); return; }
    }
    z.world.objectPos(heap, o); if (step(0, o.x, o.z, 1.45)) { look({ wx: o.x, wz: o.z }); act({ do: Do.work, obj: heap }, 0.75); }
  };
  const box = () => { const b = find('coalbox') ?? find('woodbox'); if (b && step(1, 0, -2.4, 0.4)) act({ do: Do.use, id: b.id }, 1.2); };
  /** Топка: true — занят ею. */
  const feed = (want) => {
    const held = (find('woodbox')?.value ?? 0) + (find('coalbox')?.value ?? 0) + fuel(); if (s.train.fire > want || !held) return false;
    if (step(1, 0, -1.7, 0.4)) act({ do: Do.stoke }, 1.4); return true;
  };
  const drive = (steam) => {
    const t = s.train; if (feed(62)) return; if (!step(1, 0.3, -1.8, 0.35)) return;
    if (t.throttle === 0 && t.pressure >= steam && mate()?.frame) act({ do: Do.throttle, id: find('throttle')?.id, n: 100 }, 2);
  };
  const ride = () => { if (fuel() && s.train.v < 0.1) box(); else step(2, 0, 2, 0.8); };
  const pour = () => { const e = find('watertower'); if (!e || !step(0, e.wx, e.wz, 1.6)) return; look(e); if (act({ do: Do.use, id: e.id }, 1.6)) { bot.column++; drops++; } };
  /** Посмотреть на вещь глазами, как человек: снимок и проверка, что её видно. true — ещё смотрит. */
  const eyed = new Set(); let gaze = '', stood = 0;
  const see = (tag, e, up) => { if (!e || (eyed.has(tag) && gaze !== tag)) return false; press(false); aim([e.wx, e.wy + up, e.wz]); if (gaze === tag) { if (bot.peek) return true; gaze = ''; return false; } if (bot.peek) return true; eyed.add(tag); gaze = tag; bot.peek = tag; bot.peekId = e.id; return true; };
  /** Дом в конце пути: слева от рельсов. */
  const home = () => { const w = globalThis.karpaty.world, a = w.railAt(3653, { x: 0, y: 0, z: 0, yaw: 0 }), b = w.railAt(3654, { x: 0, y: 0, z: 0, yaw: 0 }); return { wx: a.x + (b.z - a.z) * 9, wy: a.y, wz: a.z - (b.x - a.x) * 9 }; };
  /** Погоня: второй уходит в хвост и смотрит в заднее окно. */
  const watch = () => { if (!step(3, 0, -3.6, 0.5)) return; const e = find('deadtrain'); h.yaw = Math.PI; h.pitch = -0.03; if (e && e.value < 45) see('погоня-далеко', e, 1.6) || (e.value < 30 && see('погоня-близко', e, 1.6)); };
  const dry = () => s.train.water < 90 && drops < 6;
  return (q) => {
    const t = s.train;
    if (s.world.phase === 3) { stood ||= clock(); if (clock() - stood > 4) see('титр-дім', home(), 1.5); else press(false); return; } // поезд у дома: кадр снаружи перед страницей конца
    if (q('brake')) {
      if (!first) { step(2, 0, 2, 0.8); return; }
      const post = step(1, 0.62, -1.8, 0.2); if (post && see('красный-из-кабины', find('switchman'), 1.3)) return; // у бокового окна: по оси пути фонарь закрывает средняя стойка
      if (post && t.v > 0 && t.brake < 50) act({ do: Do.brake, id: find('brake')?.id, n: 100 }, 1.5); return;
    }
    if (q('lever')) {
      if (first) { if (!feed(40) && step(1, 0.3, -1.8, 0.35)) see('повторитель-тупик', find('repeater'), 0); return; }
      const e = find('lever'); if (!e) { press(false); return; } const near = h.frame === 0 && Math.hypot(e.wx - h.at.x, e.wz - h.at.z); if (h.frame === 0 && near < 16 && (see('стрілочник', find('switchman'), 1.3) || see('указатель', find('pointer'), 1.5))) return; if (!step(0, e.wx, e.wz, 1.5)) return;
      const pull = e.state >> 8; if (pull > (bot.pull ?? -1)) { bot.pull = pull; bot.moved = clock(); } look(e); // пока тянут, вторая просьба не нужна
      if (clock() - (bot.moved ?? 0) > 2 && act({ do: Do.use, id: e.id }, 3)) bot.lever++; return;
    }
    // Защёлка легла: указатель у пути и повторитель в кабине теперь должны показывать прямо.
    if (q('board') && !first && h.frame === 0 && see('указатель-прямо', find('pointer'), 1.5)) return;
    if (q('board') && first && !eyed.has('повторитель-прямо') && !step(1, 0.3, -1.8, 0.35)) return; if (q('board') && first && see('повторитель-прямо', find('repeater'), 0)) return;
    if (q('stock')) {
      if (!first && dry()) return pour();
      if (first && t.fire < 40 && feed(40)) return;
      return gather();
    }
    if (q('go')) { if (first) return drive(63); return dry() ? pour() : ride(); }
    if (q('chase') && !first && !(fuel() && t.v < 0.1)) return watch();
    if (q('run') && first && t.s > 430 && t.fire > 45) { if (step(1, 0.62, -1.8, 0.2)) { h.yaw = 0; h.pitch = -0.02; } return; }
    if (q('down') && first && t.s > 3570 && t.s < 3650 && !eyed.has('дім-попереду')) { if (step(1, 0, -1.8, 0.35) && t.s > 3600) see('дім-попереду', home(), 1.5); return; } if (q('down') && first && gaze === 'дім-попереду') { see(gaze, home(), 1.5); return; }
    if (q('run') || q('board') || q('chase') || q('down')) return first ? drive(51) : ride();
    press(false);
  };
};
