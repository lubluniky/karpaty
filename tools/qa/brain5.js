// Глава 5 для бота страницы. Ставится после brain.js. Ночь (globalThis.night) выбирает, чем этот проход отличается от прошлого: какие развилки берём, видно в plans.
// Путь тот же, что у бота правил (server/internal/rules/ch5_bot_test.go), но всё только видимыми кнопками, а взгляд ложится туда, куда смотрел бы человек.
(globalThis.chapters ??= {})[5] = (k) => {
  const { z, s, first, bot, Do, act, find, all, count, held, step, look, press, mate, me, aim, showTicket, push, clock, h } = k, mine = first ? 'ticket_left' : 'ticket_right', night = globalThis.night ?? 7;
  const ent = (n) => find(n), bits = (n) => ent(n)?.state ?? 0, dawn = () => ent('dawn')?.state ?? 0, inside = (x, zz) => x > 6.5 && x < 15.5 && zz > 144.5 && zz < 161.5;
  /** Акт сервера, каким его видно со страницы. */
  const now5 = (q) => {
    if (q('come')) return 'road'; if (q('offer')) return 'offer'; if (q('check')) return 'check'; const c = bits('controller'), v = bits('vira'), l = bits('loner');
    if (q('home')) return 'home'; if (q('wait')) { if (!(c & 256) && !l && !v) return 'hat'; if (l === 1) return 'coat'; if (v & 8) return all().some((e) => e.typeName === 'passenger' && e.state === 0) ? 'pairs' : 'tea'; if (l & 2 || v & 4) return 'half'; return 'hat'; }
    return dawn() >= 100 ? 'open' : dawn() > 0 ? 'dawn' : 'minute';
  };
  // ——— Ходьба: в дом с торца, после щелчка и через дверь на перрон ———
  const way = (x, zz, near) => {
    if (h.frame) return step(0, 3.2, 167, 1.2) && false; const here = inside(h.x, h.z), there = inside(x, zz), open = (bits('controller') & 256) !== 0 || !ent('controller');
    if (here !== there) { const door = open && (here ? zz > 150 : h.z > 150); const p = door ? (here ? [[7.6, 158], [5.4, 158]] : [[5.4, 158], [7.8, 158]]) : here ? [[9, 146], [9, 143.2]] : [[3.2, 143.2], [9, 143.2], [9, 146]]; return hop(p) && false; }
    if (here && (h.z < 152.9) !== (zz < 152.9)) { if (Math.abs(h.z - 153) > 1.4 || Math.abs(h.x - 9) > 0.8) return step(0, 9, h.z < 152.9 ? 152 : 153.9, 0.35) && false; }
    if (!here && !inside(x, zz) && zz < 150 && h.z > 150 && Math.abs(h.x - 3.2) > 0.6 && h.x < 6.4) return step(0, 3.2, h.z - 1.5, 0.3) && false;
    return step(0, x, zz, near);
  };
  let lane = '', leg = 0; const hop = (p) => { const id = JSON.stringify(p); if (id !== lane) { lane = id; leg = 0; let d = 1e9; p.forEach((q, i) => { const l = Math.hypot(q[0] - h.x, q[1] - h.z); if (l < d && !(p.length === 3 && h.z > 150 && i)) { d = l; leg = i; } }); } if (step(0, p[leg][0], p[leg][1], 0.35)) { if (++leg >= p.length) { leg = p.length - 1; lane = ''; return true; } } return false; };
  // ——— Куда смотреть ———
  const at = (n, up) => { const e = ent(n); return e ? [e.wx, e.wy + up, e.wz] : null; }, friend = () => { const m = mate(); return m ? [m.wx, m.wy + 1.5, m.wz] : null; };
  const who = { vira: () => at('vira', bits('vira') & 1 ? 1.15 : 1.5), man: () => at('controller', 1.9), loner: () => at('loner', 1.5), friend, wall: () => { const e = ent('ticket_wall'); return e && [e.wx + 0.5, e.wy + 1.4, e.wz]; },
    queue: () => { const l = all().filter((e) => e.typeName === 'passenger' && e.wy > -20); if (!l.length) return null; l.sort((a, b) => Math.hypot(a.wx - h.at.x, a.wz - h.at.z) - Math.hypot(b.wx - h.at.x, b.wz - h.at.z)); const e = l[Math.min(4, l.length - 1)]; return [e.wx, e.wy + 1.5, e.wz]; },
    cup: () => at('cup5', 0.1), window: () => { const p = s.frames[2], c = Math.cos(p.yaw), n = Math.sin(p.yaw), x = -9, zz = h.z + 1.5; return [p.x + x * c + zz * n, p.y + 2.15, p.z - x * n + zz * c]; }, clock: () => at('clock', 0), scheme: () => at('scheme', 0) };
  // ——— Дела на акт: { x, z } снаружи, { f, x, z } в вагоне; use — вещь; gaze — на кого; wait — сколько стоим; keep — до конца акта; tick — билет в руке ———
  const A = first, stand = A ? [9.2, 157.1] : [9.2, 158.2], room = A ? [10.2, 155.6] : [9.4, 157.6];
  const seat = A ? [-0.35, 0.95] : [-0.35, -0.05], spot = (gaze, sec = 4) => ({ x: room[0], z: room[1], near: 0.5, gaze, wait: sec }), leave = (x, zz, sec) => ({ x, z: zz, near: 0.8, gaze: 'wall', wait: sec, off: true });
  const plans = {
    road: { 7: A ? [{ radio: true, wait: 9 }, { x: 12, z: 163.6, near: 0.9, gaze: 'vira', wait: 5 }, { x: 3.2, z: 163, near: 1, gaze: 'queue', wait: 9 }, { x: 9, z: 143, near: 0.8, wait: 0 }, { x: 9, z: 148.5, near: 0.5, use: 'ticket_wall', wait: 3 }, { x: 9, z: 151, near: 0.5, use: 'look5', wait: 3 }, { x: 8.2, z: 152, near: 0.5, use: 'search5', wait: 4 }, spot('vira', 1e6)]
      : [{ x: 3.4, z: 172, near: 1, gaze: 'friend', wait: 14 }, { x: 3.2, z: 150, near: 1, gaze: 'queue', wait: 14 }, { x: 5, z: 142.6, near: 1, gaze: 'queue', wait: 9 }, spot('man', 1e6)],
    9: A ? [{ x: 3.2, z: 158, near: 1, gaze: 'queue', wait: 3 }, spot('vira', 1e6)] : [{ x: 3.4, z: 160, near: 1, gaze: 'queue', wait: 3 }, { x: 9, z: 148.5, near: 0.5, gaze: 'wall', wait: 2 }, spot('vira', 1e6)],
    11: [spot('vira', 1e6)] },
    offer: { 7: [spot('vira', 1e6)], 9: A ? [spot('vira', 1e6)] : [spot('vira', 4), leave(9, 146, 6), spot('vira', 1e6)], 11: [spot('vira', 1e6)] },
    check: { 7: A ? [{ x: 10.6, z: 159.1, near: 0.4, use: 'edges5', wait: 3 }, { x: 9.5, z: 159.1, near: 0.4, use: 'cup5', wait: 3 }, { x: stand[0], z: stand[1], near: 0.25, gaze: 'friend', wait: 5 }, { x: stand[0], z: stand[1], near: 0.25, gaze: 'friend', wait: 1e6, tick: true }]
      : [{ x: 13.6, z: 154.7, near: 0.5, use: 'place5', wait: 7 }, { x: 7.2, z: 158, near: 0.35, gaze: 'man', wait: 3, bump: true }, { x: stand[0], z: stand[1], near: 0.25, gaze: 'friend', wait: 1e6, tick: true }],
    9: A ? [{ x: stand[0], z: stand[1], near: 0.25, gaze: 'friend', wait: 1e6, tick: true }] : [{ x: stand[0], z: stand[1], near: 0.25, gaze: 'friend', wait: 1.6, tick: true, close: true }, { x: 11.6, z: 155, near: 0.4, gaze: 'friend', wait: 3, tick: true }, { x: stand[0], z: stand[1], near: 0.25, gaze: 'friend', wait: 1e6, tick: true }],
    11: [{ x: stand[0], z: stand[1], near: 0.25, gaze: 'man', wait: 3, tick: true }, { x: stand[0], z: stand[1], near: 0.25, gaze: 'friend', wait: 1e6, tick: true }] },
    hat: { 7: [spot('man', 1e6)], 9: [spot('man', 1e6)], 11: A ? [spot('man', 1e6)] : [leave(9, 146, 5), spot('man', 1e6)] },
    coat: { 7: [spot('loner', 1e6)], 9: [spot('loner', 1e6)], 11: [spot('loner', 1e6)] },
    half: { 7: [spot(A ? 'vira' : 'loner', 1e6)], 9: [spot('vira', 1e6)], 11: A ? [leave(9, 146, 5), spot('vira', 1e6)] : [spot('vira', 1e6)] },
    tea: { 7: [spot('vira', 9), spot('cup', 1e6)], 9: A ? [spot('vira', 1e6)] : [spot('vira', 3), leave(9, 146, 5), spot('vira', 1e6)], 11: [spot('vira', 1e6)] },
    pairs: { 7: [{ x: 5.4, z: A ? 157.4 : 158.6, near: 0.4, gaze: 'queue', wait: 1e6 }], 9: [spot('vira', 4), { x: 5.4, z: A ? 157.4 : 158.6, near: 0.4, gaze: 'queue', wait: 1e6 }], 11: [{ x: 9, z: 149, near: 0.6, gaze: 'wall', wait: 3 }, { x: 5.4, z: A ? 157.4 : 158.6, near: 0.4, gaze: 'queue', wait: 1e6 }] },
  };
  const sit = (gaze, wait) => ({ f: 2, x: seat[0], z: seat[1], near: 0.35, gaze, wait }), table = [{ f: 2, x: -0.3, z: 2.0, near: 0.35, table: true, wait: 8 }], byHand = [{ f: 2, x: seat[0], z: seat[1], near: 0.4, turn: true, wait: 8 }];
  Object.assign(plans, {
    minute: { 7: [sit('clock', 5), sit('scheme', 1e6)], 9: [A ? sit('clock', 1e6) : { f: 3, x: 0, z: 2, near: 0.5, gaze: 'window', wait: 1e6 }], 11: [sit('friend', 1e6)] },
    dawn: { 7: [sit('window', 12), sit('friend', 6), ...(A ? table : byHand), sit('window', 1e6)], 9: A ? [sit('window', 1e6)] : [{ f: 2, x: 0, z: 0, near: 0.6, gaze: 'window', wait: 20 }, ...table, sit('friend', 1e6)], 11: [sit('window', 10), sit('friend', 5), sit('window', 1e6)] },
    open: { 7: [...(A ? byHand : table), { out: true, wait: 1e6 }], 9: A ? [sit('window', 14), { out: true, wait: 1e6 }] : [{ out: true, wait: 1e6 }], 11: [{ out: true, wait: 1e6 }] },
  });
  let name = '', list = [], since = 0, done = false, was = 0, wish = 0, up = false; bot.acts5 = [];
  const to = (g) => (g.f ? step(g.f, g.x, g.z, g.near) : way(g.x, g.z, g.near));
  const run = (g) => {
    const m = mate(), t = clock();
    if (g.radio) { const r = find('radio'); if (!r) { list.shift(); return; } if (!step(1, -0.3, -1.7, 0.4)) return; if (!since) { look(r); if (act({ do: Do.talk, id: r.id }, 3)) since = t; return; } if (t - since > g.wait) next(); return; }
    if (g.out) { if (s.train.v > 0.1 || s.train.s < 2400) { const q = sit('window', 1e6); if (to(q)) { press(false); aim(who.window()); } return; } const p = s.frames[2]; if (h.frame) { step(0, p.x + 4, p.z, 1); return; } const o = A ? 3.4 : 4.6; if (step(0, p.x + o, p.z + (A ? 0.6 : -0.6), 0.6)) { const f = friend(); if (f) aim(f); } return; }
    if (g.f === 2 && s.train.v > 0.1 && h.frame === 0) return; if (!to(g)) { since = 0; return; } press(false);
    if (g.tick) showTicket(mine);
    if (g.bump) { if (!since) since = t; if (t - since < 1.6) { h.yaw = -Math.PI / 2; press(true); return; } press(false); const e = who.man(); if (e) aim(e); if (t - since > g.wait) next(); return; }
    if (g.table && !was && held() === mine) { showTicket(mine, true); return; } // билет в руке — на столике пусто: сперва убираем
    if (g.use || g.table) { const e = g.table ? all().find((q) => q.frame === 2 && q.typeName === 'table5') : ent(g.use); if (!e) { bot.missed.push(`нет вещи ${g.use ?? 'стол'}`); next(); return; } if (!was) { look(e); if (act({ do: Do.use, id: e.id }, 2.5)) { was = 1; since = t; } return; } if (t - since > g.wait) next(); return; }
    if (g.turn) { showTicket(mine); if (held() !== mine) return; const w = who.window(); if (w) aim(w); if (bot.read) h.pitch = -0.5; const r = z.game.reach; if (!since) { if (!wish) wish = t; if (r.deed === 'use' && !r.seen) { push('use', true); bot.pressed.turn = (bot.pressed.turn ?? 0) + 1; since = t; wish = 0; } else if (t - wish > 3) { bot.missed.push('билет в руке, а перевернуть его нечем'); wish = 0; next(); } return; } if (t - since > 0.12 && !up) { up = true; push('use', false); } if (t - since > g.wait) next(); return; }
    const p = who[g.gaze]?.(); if (p) aim(p); if (g.close && Math.hypot(m.wx - h.at.x, m.wz - h.at.z) > 1.5) return; if (!since) since = t; if (t - since > g.wait) next();
  };
  const next = () => { list.shift(); since = 0; was = 0; wish = 0; up = false; };
  let opened = 0;
  return (q) => {
    // Письмо или снимок на весь экран: читаем пять секунд и закрываем, как человек.
    if (document.querySelector('.back:not([hidden])')) { press(false); bot.job = 'читаю'; opened ||= clock(); if (clock() - opened > 5) { opened = 0; if (document.querySelector('.back .pic, .back-page.pic')) bot.pics = (bot.pics ?? 0) + 1; else bot.read = (bot.read ?? 0) + 1; document.querySelector('.back').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 3 })); } return; } opened = 0;
    const a = now5(q); if (a !== name) { name = a; since = 0; was = 0; list = [...(plans[a]?.[night] ?? plans[a]?.[7] ?? [])]; bot.acts5.push([a, Math.round(clock())]); } bot.act = a; bot.job = `${a} осталось ${list.length}`;
    if (a === 'home') { // оба в поезд; первый трогает, потом идёт во второй вагон
      const t = s.train, r = find('throttle'), m = mate();
      if (night === 11 && !A && !done) { if (!since) since = clock(); if (clock() - since < 14) { if (way(4, 160, 0.6)) { const p = who.vira(); if (p) aim(p); } return; } done = true; }
      if (first && t.throttle === 0) { if (step(1, 0.3, -1.8, 0.35) && m.frame) act({ do: Do.throttle, id: r?.id, n: 100 }, 2); return; }
      if (night === 9 && !A) { if (step(3, 0, 2, 0.5)) aim(who.window()); return; }
      if (step(2, seat[0], seat[1], 0.35)) { const p = friend(); if (p) aim(p); press(false); } return;
    }
    if (list.length) run(list[0]); else press(false); void me; void count;
  };
};
