// Водитель: играет за одного героя теми же намерениями, что и человек. Живёт в странице вместе с page.js, при повторе не нужен.
// Взгляд — пружина с пределом скорости, шаг набирается плавно, поэтому дёргаться нечему. Сценарий — генератор: каждый yield это кадр.
(({ hero: ME, fps, story: PLAY = ME }) => {
  const film = globalThis.karpatyFilm, DT = 1 / fps, mix = (a, b, k) => a + (b - a) * k, wrap = (a) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;
  const it = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, sprint: false, dodge: false, use: false, attack: false, crouch: false, light: false };
  const input = { intents: it, update() {}, enabled: true, look: 1, aim: 0, leftHanded: false, kind: 'keys', dispose() {} };
  const g = { look: null, go: null, run: false, use: 0, light: false, crouch: false, slow: 1, vy: 0, vp: 0, sp: 0, t: 0 };
  const z = () => globalThis.karpaty, h = () => z().game.hero, s = () => z().net.state, note = (...a) => (film.tape.notes ??= []).push([film.step, ...a]);
  film.pilot = (keys) => {
    if (!keys) for (const [f, v] of z().game.roll.saloons) if (v.third && !v.third.film) { const was = v.third.bind(v); v.third = (...x) => { note('не для ролика', f, x[0], x[1], x[2]); return was(...x); }; v.third.film = true; }
    const q = z().game.q; if (q.input !== input) { q.input = input; const play = q.audio.play.bind(q.audio); q.audio.play = (n, p, v) => { (keys ? (film.heardPlays ??= []) : (film.tape.plays ??= [])).push([film.step, n, p ? [p.x, p.y, p.z].map((x) => Math.round(x * 10) / 10) : 0]); return play(n, p, v); }; }
    if (keys) { [it.moveX, it.moveY, it.lookX, it.lookY] = keys; const b = keys[4] | 0; it.sprint = !!(b & 1); it.use = !!(b & 2); it.attack = !!(b & 4); it.crouch = !!(b & 8); it.light = !!(b & 16); return; }
    drive(); (film.tape.keys ??= []).push([it.moveX, it.moveY, it.lookX, it.lookY].map((x) => Math.round(x * 1e5) / 1e5).concat((it.sprint ? 1 : 0) | (it.use ? 2 : 0) | (it.attack ? 4 : 0) | (it.crouch ? 8 : 0) | (it.light ? 16 : 0)));
  };

  // ——— тело ———
  /** Точка вагона в мире. */
  const at = (f, x, y, zz) => { if (!f) return [x, y, zz]; const p = s().frames[f], c = Math.cos(p.yaw), n = Math.sin(p.yaw); return [p.x + x * c + zz * n, p.y + y, p.z - x * n + zz * c]; };
  /** Куда смотреть: [курс в системе героя, наклон]. */
  const toward = (p) => { const o = z().game.eyes.pos, dx = p[0] - o.x, dz = p[2] - o.z, d = Math.hypot(dx, dz), f = h().frame; return [Math.atan2(dx, dz) - (f ? s().frames[f].yaw : 0), Math.atan2(p[1] - o.y, Math.max(0.3, d))]; };
  let story = null, wait = 0;
  function drive() {
    const me = h(); g.t += DT; it.use = false; it.light = false; it.attack = false;
    if (!story) story = STORY[PLAY](); if (wait > 0) wait--; else { const r = story.next(); if (r.done && !film.done) { film.done = true; note('конец'); } }
    if (!film.gone && document.querySelector('section.end:not([hidden])')) { film.gone = true; note('кінцева'); }
    // Ходьба: направление в осях взгляда, разгон за треть секунды.
    let mx = 0, my = 0; if (g.go) { const dx = g.go[0] - me.x, dz = g.go[1] - me.z, d = Math.hypot(dx, dz), k = d < 0.02 ? 0 : g.slow * Math.min(1, 0.35 + d * 1.4) / d, fx = Math.sin(me.yaw), fz = Math.cos(me.yaw); my = (dx * fx + dz * fz) * k; mx = (dz * fx - dx * fz) * k; }
    const a = 1 - Math.exp(-DT * 7); it.moveX = mix(it.moveX, mx, a); it.moveY = mix(it.moveY, my, a); if (Math.abs(it.moveX) + Math.abs(it.moveY) < 0.02) it.moveX = it.moveY = 0; it.sprint = g.run && it.moveY > 0.5;
    // Взгляд: куда просят, иначе по ходу. Живая голова чуть плавает.
    let want = g.look ? toward(typeof g.look === 'function' ? g.look() : g.look) : g.go && Math.hypot(g.go[0] - me.x, g.go[1] - me.z) > 0.5 ? [Math.atan2(g.go[0] - me.x, g.go[1] - me.z), -0.1] : [me.yaw, me.pitch]; if (g.aim) want = g.aim;
    const live = g.steady ? 0.15 : 1, wy = want[0] + live * (Math.sin(g.t * 0.9 + ME * 2) * 0.012 + Math.sin(g.t * 2.3) * 0.004), wp = want[1] + live * (Math.sin(g.t * 1.3 + 1) * 0.007 + Math.sin(g.t * 0.5) * 0.006), cap = g.cap ?? 2;
    // Скорость тянется к нужной, а не прыгает: ускорение не больше cap·6 рад/с², на подлёте голова тормозит сама.
    const pull = (off, v) => v + (Math.max(-cap, Math.min(cap, off * 2.7)) - v) * (1 - Math.exp(-DT * 6));
    g.vy = pull(wrap(wy - me.yaw), g.vy); g.vp = pull(wp - me.pitch, g.vp); it.lookX = -g.vy * DT; it.lookY = g.vp * DT;
    if (g.use > 0) { g.use--; it.use = true; } if (g.light) { it.light = true; g.light = false; } if (g.hit > 0) { g.hit--; it.attack = true; } it.crouch = g.crouch;
  }

  // ——— слова сценария ———
  const sec = (x) => Math.round(x * fps);
  function* hold(t) { for (let i = sec(t); i > 0; i--) yield; }
  function* until(f, t = 20) { for (let i = sec(t); i > 0; i--) { const v = f(); if (v) return v; yield; } note('не дождался', String(f).slice(0, 80)); return null; }
  function* walk(x, zz, { near = 0.3, look = null, run = false, slow = 1, t = 14 } = {}) { const f = h().frame; g.go = [x, zz]; g.run = run; g.slow = slow; if (look !== null) g.look = look; else g.look = null; let i = sec(t), stuck = 0, px = h().x, pz = h().z; for (; i > 0; i--) { const m = h(); if (m.frame !== f || Math.hypot(m.x - x, m.z - zz) < near) break; if (i % 30 === 0) { stuck = Math.hypot(m.x - px, m.z - pz) < 0.15 ? stuck + 1 : 0; px = m.x; pz = m.z; if (stuck > 2) { const a = Math.atan2(x - m.x, zz - m.z) + (stuck % 2 ? 1.1 : -1.1); g.go = [m.x + Math.sin(a) * 2, m.z + Math.cos(a) * 2]; } else g.go = [x, zz]; } yield; } g.go = null; g.run = false; if (i <= 0) note('не дошёл', x, zz, [h().frame, h().x, h().z]); return i > 0; }
  /** Повернуться и дождаться, пока взгляд ляжет. */
  function* see(p, t = 0.5) { g.look = p; yield* hold(0.12); for (let i = sec(2.5); i > 0; i--) { const w = toward(typeof p === 'function' ? p() : p); if (Math.abs(wrap(w[0] - h().yaw)) + Math.abs(w[1] - h().pitch) < 0.09) break; yield; } yield* hold(t); }
  const ents = (n) => [...s().entities.values()].filter((e) => e.typeName === n), body = (e, up = 0) => () => [e.wx, e.wy + up, e.wz];
  const mate = () => z().game.beings.mate, face = () => { const m = mate(); return m ? [m.x, m.y + 1.5, m.z] : [0, 0, 0]; }, item = () => s().items[s().self.held] ?? '', count = (n) => s().self.slots.reduce((k, q) => k + (s().items[q.item] === n ? q.n : 0), 0);
  function* press(p, deed, t = 3, e = null) { g.steady = true; g.look = p; const ok = yield* until(() => z().game.reach.deed === deed && (!e || z().game.reach.seen?.id === e.id), t); if (ok) { yield* hold(0.12); g.use = 3; note('жму', deed); yield* hold(0.35); } else note('не вижу', deed, z().game.reach.deed, h().frame, h().x, h().z); g.steady = false; return !!ok; }
  function* equip(n) { const i = s().self.slots.findIndex((q) => q.n > 0 && s().items[q.item] === n); if (i >= 0 && item() !== n) { z().net.act({ do: 7, n: i }); yield* hold(0.3); } }
  function* bare() { const i = s().self.slots.findIndex((q) => !q.n); if (i >= 0 && item()) { z().net.act({ do: 7, n: i }); yield* hold(0.3); } }
  const lit = () => { const m = s().entities.get(s().me); return m && (m.state & 1) !== 0; };
  function* torch(on = true) { if (lit() !== on) { g.light = true; yield* hold(0.25); } }
  /** Между вагонами по площадкам. */
  function* cross(to) { while (h().frame && h().frame !== to) { const f = h().frame, up = to < f; yield* walk(0, h().z, { near: 0.12, slow: 0.6, t: 2 }); yield* walk(0, up ? (f === 1 ? 0 : 5.6) : f === 1 ? -4.2 : -5.6, { near: 0.1 }); yield* until(() => h().hop < 0, 2); } }
  // Сходят кнопкой «Зійти» из самого проёма, глядя наружу; на стоянке из кабины может вынести и шагом.
  function* down(side) { const f = h().frame, st = f === 1 ? -2 : 4.75, out = () => at(f, side * 7, 0.4, st); for (let k = 0; k < 4 && h().frame === f; k++) { yield* walk(0, st, { near: 0.15, t: 5 }); yield* walk(side * 0.8, st, { near: 0.12, t: 3, look: out }); g.go = null; yield* until(() => h().frame !== f || z().game.reach.deed === 'alight', 2.5); if (h().frame !== f) yield* until(() => h().hop < 0, 3); else if (z().game.reach.deed === 'alight') { g.use = 3; note('сходит', f); yield* until(() => h().frame === 0 && h().hop < 0, 3); } else note('не сойти', z().game.reach.deed, h().x, h().z); } g.go = null; }
  /** Та же точка, но не ближе 3,6 м к оси поезда: у подножки шаг сам поднимает в вагон. */
  const clear = (x, zz) => { const o = s().frames[2], c = Math.cos(o.yaw), n = Math.sin(o.yaw), dx = x - o.x, dz = zz - o.z, lx = Math.max(3.6, (dx * c - dz * n) * A) * A, lz = dx * n + dz * c; return [o.x + lx * c + lz * n, o.z - lx * n + lz * c]; };
  /** К подножке по земле и наверх. */
  function* up(f, side, zz) { const a = at(f, side * 3, 0, zz), b = at(f, side * 1.7, 0, zz), c = at(f, 0, 0, zz); yield* walk(a[0], a[2], { near: 0.6, run: g.hurry }); const step = () => at(f, side * 1.1, 1.1, zz); yield* walk(b[0], b[2], { near: 0.35, look: step }); g.look = step; g.go = [c[0], c[2]]; const ok = yield* until(() => h().frame === f, 4); g.go = null; if (!ok && z().game.reach.deed === 'board') g.use = 3; yield* until(() => h().hop < 0, 2); return !!ok; }
  /** Ближайшие живые ели со стороны side от поезда. */
  const trees = (side) => { const w = z().world, r = [], seen = new Set(), p = { x: 0, y: 0, z: 0 }, o = s().frames[2]; for (let a = 0; a < 6.28; a += 0.21) for (let d = 4; d < 34; d += 2) { const i = w.nearestObject(o.x + Math.sin(a) * d, o.z + Math.cos(a) * d, 2); if (i < 0 || seen.has(i)) continue; seen.add(i); if (!/spruce|pine|birch|tree|snag|log/.test(w.objectType(i)) || s().objects.get(i)?.state) continue; w.objectPos(i, p); const dx = p.x - o.x, dz = p.z - o.z, lx = dx * Math.cos(o.yaw) - dz * Math.sin(o.yaw); if (lx * side < 3) continue; r.push({ i, x: p.x, y: p.y, z: p.z, type: w.objectType(i) }); } return r; };
  const nearest = (l) => l.sort((a, b) => Math.hypot(a.x - h().x, a.z - h().z) - Math.hypot(b.x - h().x, b.z - h().z))[0];
  const M = { trees, nearest }, s0 = s, NEED = 2, KNOCK = new Set(['glass_hit', 'bang', 'wood_hit']);
  const A = 1; // сторона поезда, где лес: +X вагона

  /** Кто из них рядом: ближний первым. */
  const foes = (d) => [...s().entities.values()].filter((q) => q.kind === 2 && q.hp > 0).map((q) => [q, Math.hypot(q.wx - h().at.x, q.wz - h().at.z)]).filter((q) => q[1] < d).sort((p, q) => p[1] - q[1]).map((q) => q[0]);
  /** Отмахнуться топором, если подошёл вплотную. */
  function* guard(d = 1.9) { const e = foes(d)[0]; if (!e) return false; yield* equip('axe'); g.go = null; g.look = () => [e.wx, e.wy + 1.35, e.wz]; yield* hold(0.22); g.hit = 2; yield* hold(0.4); return true; }

  /** Ждать, но не столбом: кто подошёл вплотную, получает топором. */
  function* alert(f, t = 20, look = null) { const end = g.t + t; while (g.t < end) { const v = f(); if (v) return v; if (yield* guard()) continue; if (look) g.look = look; yield; } note('не дождался', String(f).slice(0, 80)); return null; }
  /** К регулятору и открыть, сколько бы ни мешали. Вытащили наружу — вернуться. */
  function* start(t = 40) { const lever = () => at(1, 0.35, 2.55, -1.1), end = g.t + t; while (g.t < end && s().train.throttle === 0) { if (yield* guard()) continue; if (h().frame === 0) { note('вытащили'); yield* up(1, A, -2); continue; } if (Math.hypot(h().x - 0.25, h().z + 2) > 0.35) yield* walk(0.25, -2.0, { near: 0.12, slow: 0.7, look: lever, t: 2 }); yield* press(lever, 'throttle', 1); yield* until(() => s().train.throttle > 0, 0.8); } }

  const STORY = {
    // Горчичная куртка: топор, дрова, топка, регулятор.
    prep: function* () {
      note('проснулся', h().frame, h().x, h().z, h().yaw); yield* hold(1.2); yield* see(face, 2.2);
      const t = ents('ticket_left')[0]; if (t) { yield* see(body(t, 0.12), 0.3); if (Math.hypot(t.x - h().x, t.z - h().z) > 1.3) yield* walk(t.x * 0.3, t.z, { look: body(t, 0.12), slow: 0.6 }); yield* press(body(t, 0.12), 'pick'); }
      yield* equip('ticket_left'); yield* see(face, 0.4); const m = mate(); if (m && Math.hypot(m.e.x - h().x, m.e.z - h().z) > 1.7) yield* walk(m.e.x * 0.3, m.e.z + Math.sign(h().z - m.e.z) * 1.3, { look: face, slow: 0.6 }); yield* see(face, 1.6); note('билеты', item());
      yield* cross(1); yield* walk(-0.2, -1.75, { near: 0.15, slow: 0.7 }); const r = ents('radio')[0]; if (r) yield* press(body(r), 'radio'); yield* hold(1.5);
      const x = ents('axe')[0]; if (x) { note('топор', x.frame, x.x, x.y, x.z); if (x.frame === 1) yield* walk(0.1, -2.2, { near: 0.15, look: body(x, 0.12) }); yield* press(body(x, 0.12), 'pick'); } yield* until(() => count('axe') > 0, 2);
      yield* down(A); note('на земле'); yield* torch(true); yield* hold(0.4); yield* see(face, 0.6);
      for (let k = 0; k < 14 && count('wood') < 24; k++) { const e = nearest(trees(A)); if (!e) { note('елей нет'); break; } note('ель', e.type, e.i, Math.round(Math.hypot(e.x - h().x, e.z - h().z))); film.tree = e; yield* walk(e.x, e.z, { near: 1.35 }); g.look = [e.x, e.y + 1.1, e.z]; yield* until(() => z().game.reach.deed === 'chop', 2); for (let i = sec(16); i > 0 && !s().objects.get(e.i)?.state; i--) { it.use = false; g.use = 2; yield; } note('срубил', s().objects.get(e.i)?.state ?? 0, count('wood')); yield* hold(0.6); }
      yield* see(() => at(2, 0, 2.2, 0), 1.2); note('назад к поезду'); yield* torch(false);
      // Щиты: гвозди в мастерской, доски на верстаке, два окна вагона.
      yield* up(3, A, 4.75); const nails = ents('nails')[0]; if (nails && nails.frame === 3) { note('гвозди лежат', nails.x, nails.y, nails.z); yield* walk(0, nails.z, { near: 0.2 }); yield* walk(nails.x * 0.35, nails.z, { near: 0.12, look: body(nails, 0.12), t: 2 }); yield* press(body(nails, 0.12), 'pick', 4, nails); yield* until(() => count('nails') > 0, 2); } else note('гвозди', nails?.frame);
      yield* walk(0, 1.6, { near: 0.2 }); const plank = s0().recipes.indexOf('plank'); for (let k = 0; k < 3 && count('plank') < 2 * NEED; k++) { z().net.act({ do: 4, n: plank }); yield* hold(1.8); } note('доски', count('plank'), 'гвозди', count('nails'), 'дрова', count('wood'));
      yield* cross(2); for (let k = 0; k < 2; k++) { const w = ents('window').filter((e) => e.frame === 2 && (e.state & 8) === 0 && e.x < 0).sort((p, q) => Math.abs(p.z - h().z) - Math.abs(q.z - h().z))[0]; if (!w) break; yield* walk(0, w.z, { near: 0.2 }); yield* walk(w.x * 0.35, w.z, { near: 0.15, look: body(w), t: 2 }); yield* press(body(w), 'build'); yield* hold(1.8); note('щит', w.state, count('plank')); }
      yield* cross(1); yield* walk(0, -1.95, { near: 0.15, slow: 0.7 });
      const fire = () => at(1, 0, 1.65, -1); for (let k = 0; k < 7 && s().train.fire < 90; k++) { yield* press(fire, 'stoke'); yield* hold(0.8); } note('топка', s().train.fire, s().train.pressure);
      yield* see(() => at(1, 0, 2.85, -1.05), 1.5); film.steam = true; yield* until(() => { if (s().train.fire < 45 && count('wood') && z().game.reach.rest <= 0) return true; return s().train.pressure >= 47; }, 120); while (s().train.pressure < 47) { yield* press(fire, 'stoke'); yield* until(() => s().train.pressure >= 47, 12); } note('пар', s().train.pressure);
    },
    0: function* () {
      yield* STORY.prep();
      yield* see(() => at(1, 0.3, 2.35, 8), 1); const back = () => at(1, 0.3, 2.35, 8); yield* alert(() => mate()?.e.frame === 3, 60, back); yield* alert(() => mate()?.e.frame === 2, 60, back); note('в вагоне оба'); const n0 = film.tape.plays.length;
      const side = () => at(1, 0.55 + Math.sin(g.t * 0.35) * 0.5, 2.3, 8); yield* alert(() => mate()?.e.frame === 0, 60, side); yield* alert(() => { const m = mate(), o = s().frames[1]; return m && m.e.frame === 0 && Math.hypot(m.x - o.x, m.z - o.z) < 5; }, 14, () => (mate() ? face() : side())); note('видит её снаружи');
      yield* start(); note('регулятор'); yield* until(() => s().train.v > 0.3, 8); note('тронулись', s().train.v);
      yield* alert(() => mate()?.e.frame === 1, 14, face); g.look = face; yield* hold(1); yield* walk(0.3, -1.75, { near: 0.12 }); yield* see(() => at(1, -0.5, 2.25, 7), 6); yield* see(() => at(1, 0.55, 2.3, 8), 30);
    },
    // Второй заезд: машинист ведёт поезд сам, напарником бот сервера. Нужен вид из кабины: рельсы, прожектор, ель поперёк пути.
    track: function* () {
      yield* STORY.prep(); yield* cross(2); yield* cross(3); const b = ents('handbrake')[0]; yield* walk(0, -4.75, { near: 0.2 }); yield* press(b ? body(b) : () => at(3, 0.8, 1.95, -4.9), 'brake'); note('тормоз снят'); yield* cross(2); yield* cross(1);
      const stand = { near: 0.15, slow: 0.7, t: 3 }, lever = () => at(1, 0.35, 2.55, -1.1), log = () => ents('fallen_tree')[0], ahead = () => { const t = log(), far = 1500 - s().train.s; return t && far < 95 ? [t.wx, t.wy + 1, t.wz] : at(1, 0.6 + Math.sin(g.t * 0.4) * 0.12, 1.85, 14); }, brake = () => at(1, 0.72, 2.15, -1.31), fire = () => at(1, 0, 1.65, -1);
      yield* start(60); note('тронулись', s().train.s, mate()?.e.frame);
      let told = false, held = false, slow = 0; for (let k = sec(420); k > 0 && s().train.s < 1499.5 && slow < 120; k--) {
        const left = 1500 - s().train.s; if (left < 170 && !told) { told = true; note('впереди ель', left, s().train.v, s().train.fire); yield* bare(); } slow = left < 60 && s().train.v < 0.2 ? slow + 1 : 0;
        if (yield* guard(left < 170 ? 1.3 : 1.9)) continue; if (h().frame !== 1) { note('не в кабине', h().frame); yield* cross(1); }
        if (left > 260 && s().train.fire < 45 && count('wood')) { yield* walk(0, -1.95, stand); yield* press(fire, 'stoke'); yield* hold(0.7); continue; }
        if (left > 200 && s().train.throttle === 0 && s().train.pressure > 20) { yield* press(lever, 'throttle'); yield* hold(0.6); continue; }
        if (left < 80 && !held) { held = true; note('тормозит', left, s().train.v); yield* press(brake, 'brake', 1.2); }
        if (Math.hypot(h().x - 0.55, h().z + 2.2) > 0.2) yield* walk(0.55, -2.2, { near: 0.12, slow: 0.6, look: ahead, t: 1.5 }); g.look = ahead; yield;
      }
      note('встали', s().train.s, s().train.v, JSON.stringify(log() && [log().wx, log().wy, log().wz])); g.look = ahead; yield* hold(1.5); yield* down(A); note('у ели'); yield* equip('flashlight'); yield* torch(true); const t = log(), trunk = () => [t.wx, t.wy + 0.5, t.wz], p = at(1, A * 2.4, 0, 4.6); g.look = trunk; yield* walk(p[0], p[2], { near: 0.5, look: trunk, slow: 0.9, t: 6 }); const q = [t.wx + (p[0] - t.wx) * 0.35, t.wz + (p[2] - t.wz) * 0.35]; yield* walk(q[0], q[1], { near: 0.5, look: trunk, slow: 0.8, t: 6 }); g.go = null; note('рядом с елью', h().at.x, h().at.z); yield* hold(4);
    },
    // Синяя куртка: светит, снимает ручной тормоз, ждёт в вагоне.
    1: function* () {
      note('проснулась', h().frame, h().x, h().z, h().yaw); yield* hold(1.8); yield* see(face, 1.6);
      const t = ents('ticket_right')[0]; if (t) { if (Math.hypot(t.x - h().x, t.z - h().z) > 1.3) yield* walk(t.x * 0.3, t.z, { look: body(t, 0.12), slow: 0.6 }); yield* press(body(t, 0.12), 'pick'); }
      yield* equip('ticket_right'); yield* see(face, 1.5); yield* until(() => mate()?.e.frame === 1, 25);
      yield* cross(1); yield* walk(0.35, -2.7, { near: 0.2, slow: 0.7, look: face }); const r = ents('radio')[0]; yield* until(() => count('axe') > 0 || !ents('axe').length, 14); yield* until(() => mate()?.e.frame === 0, 12); if (r) { yield* walk(-0.2, -1.75, { near: 0.2, look: body(r) }); yield* press(body(r), 'radio'); yield* hold(1.2); }
      yield* down(A); note('на земле'); yield* equip('flashlight'); yield* torch(true); g.look = face; let spot = null, away = -1, hut = false; const lamp = g.t;
      // Держится сбоку от того, кто рубит, и светит на него и на ствол.
      for (; !(mate()?.e.frame === 1);) { const m = mate(); if (h().frame) { note('снова на поезде', h().frame); yield* down(A); continue; }
        // Между делом отходит к тропе: за стволами светится хижина обходчика.
        if (!hut && g.t - lamp > 30) { hut = true; const eye = () => [31, 2.3, 92]; yield* walk(6, 93, { near: 0.8, t: 9 }); yield* torch(false); yield* walk(13, 92.4, { near: 0.8, t: 7, look: eye }); yield* walk(20.5, 92.3, { near: 0.5, t: 8, look: eye }); g.go = null; note('видит огонёк', h().at.x, h().at.z); yield* see(eye, 4); yield* torch(true); g.look = face; }
        if (m) { const o = s().frames[2], dx = o.x - m.x, dz = o.z - m.z, d = Math.hypot(dx, dz) || 1, x = m.x + dx / d * 2.6 + dz / d * 1.5, zz = m.z + dz / d * 2.6 - dx / d * 1.5, [gx, gz] = clear(x, zz); if (Math.hypot(gx - h().x, gz - h().z) > 0.9) { g.go = [gx, gz]; g.slow = 0.95; } else g.go = null; const c = (g.t - lamp) % 8.5; if (c > 6) { const w = nearest(trees(A).filter((q) => q.i !== away && Math.hypot(q.x - m.x, q.z - m.z) > 4)); if (c < 6.05 && w) spot = [w.x, w.y + 1.6, w.z]; } g.look = c > 6 && spot ? spot : () => { const q = face(); q[1] -= 0.25; return q; }; } yield; } g.go = null;
      note('идёт к поезду'); yield* up(2, A, 4.75); yield* torch(false); yield* walk(0, 2.6, { near: 0.3 }); yield* see(face, 1); g.look = () => { const m = mate(); return m && m.e.frame === 2 ? face() : at(2, 4, 2.2, 1.2 + Math.sin(g.t * 0.3) * 1.5); };
      yield* until(() => { const m = mate(); if (m?.e.frame === 2 && Math.abs(m.e.z - h().z) < 0.9) g.go = [0.55, h().z]; return s().train.pressure >= 45; }, 260); g.go = null; g.look = null;
      note('идёт к тормозу'); yield* cross(3); const b = ents('handbrake')[0]; yield* walk(0, -4.75, { near: 0.2 }); yield* see(() => at(3, 0, 1.6, -14), 1.2); yield* torch(true); yield* press(b ? body(b) : () => at(3, 0.8, 1.95, -4.9), 'brake'); note('тормоз снят');
      yield* see(() => at(3, 0.8, 1.7, -14), 1.2); yield* torch(false); yield* cross(2); note('в вагоне'); yield* walk(0, 1.9, { near: 0.25 }); note('ждёт');
      // Слушает окна: поворачивается к тому, кто ближе, иначе медленно ведёт взгляд вдоль стекла.
      const n0 = film.tape.plays.length;
      let from = null; const by = () => { const e = [...s().entities.values()].filter((q) => q.kind === 2 && q.hp > 0 && Math.hypot(q.wx - from[0], q.wz - from[2]) < 2.6).sort((p, q) => Math.hypot(p.wx - from[0], p.wz - from[2]) - Math.hypot(q.wx - from[0], q.wz - from[2]))[0]; const y = e ? e.wy + 1.6 : 0; return e && y < from[1] + 0.8 ? [e.wx, Math.max(y, from[1] - 0.2), e.wz] : [from[0], from[1], from[2]]; }; g.look = () => at(2, 4, 2.25, h().z + Math.sin(g.t * 0.5) * 2);
      const mine = (x) => KNOCK.has(x[1]) && x[2] && x[2][1] < 3.2 && Math.hypot(x[2][0] - h().at.x, x[2][2] - h().at.z) < 6; const k = yield* until(() => film.tape.plays.slice(n0).find(mine), 45); note('первый стук', k?.[1], h().frame, h().z); from = k?.[2] || at(2, 4, 2.25, 0); note('кто там', from, by(), h().at.x, h().at.z); yield* hold(0.3); g.look = by; yield* hold(0.55); yield* torch(true); const w = s().frames[2], dx = from[0] - w.x, dz = from[2] - w.z, lx = dx * Math.cos(w.yaw) - dz * Math.sin(w.yaw), lz = dx * Math.sin(w.yaw) + dz * Math.cos(w.yaw); yield* walk(Math.sign(lx) * 0.2, lz, { near: 0.15, slow: 0.7, look: by, t: 2.5 }); g.go = null; yield* hold(2.6);
      // Наружу, к паровозу: он трогается при ней, она бежит рядом и ловит подножку.
      note('спрыгивает'); yield* down(A); note('снаружи'); const p0 = at(1, A * 4.3, 0, -0.6); yield* walk(p0[0], p0[2], { near: 0.4, look: () => at(1, 0.9, 1.5, 1.2) }); g.look = () => at(1, 1, 1.2, 0.6); yield* until(() => s().train.v > 0.25, 25); note('паровоз пошёл'); yield* hold(2.6);
      note('бежит'); for (let i = sec(14); i > 0 && h().frame === 0; i--) { const v = s().train.v, q = at(1, A * 1.62, 0, -2 + Math.min(1.2, v * 0.3)); g.go = [q[0], q[2]]; g.run = true; g.slow = 1; g.look = () => at(1, 0.7, 2.1, -1.6); if (z().game.reach.deed === 'board' && i % 6 === 0) g.use = 2; yield; } g.go = null; g.run = false; g.look = null; yield* until(() => h().hop < 0, 2); note('в кабине', h().frame);
      // Кто-то вплотную: шаг назад и луч мимо, чтобы половина лица осталась в тени, а не выгорела.
      const beside = () => { const e = foes(3.2)[0]; if (!e) return face(); const o = z().game.eyes.pos, dx = e.wx - o.x, dz = e.wz - o.z, d = Math.hypot(dx, dz) || 1; return [e.wx + dz / d * 0.62, e.wy + 1.3, e.wz - dx / d * 0.62]; };
      g.look = beside; for (let i = sec(2.4); i > 0; i--) { const e = foes(1.9)[0], m = h(); if (e && e.frame === m.frame && m.frame) { const dx = m.x - e.x, dz = m.z - e.z, d = Math.hypot(dx, dz) || 1; g.go = [Math.max(-0.2, Math.min(0.2, m.x + dx / d)), m.z + dz / d]; g.slow = 0.6; } else g.go = null; yield; } g.go = null; yield* torch(false); yield* walk(-0.1, -2.7, { near: 0.12, look: face, t: 3 }); yield* see(() => at(1, 0.5, 2.3, 8), 6); yield* see(face, 1.5); yield* see(() => at(1, 0, 2.1, -9), 20);
    },
  };
  film.look = () => ({ step: film.step, frame: h()?.frame, x: h()?.x, z: h()?.z, train: { ...s().train }, wood: count('wood'), held: item(), foes: ents('passenger').length + ents('faceless').length, types: [...new Set([...s().entities.values()].map((e) => e.typeName))], M: Object.keys(M).length });
})
