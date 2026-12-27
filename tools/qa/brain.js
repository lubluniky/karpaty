// Мозг бота в странице игры. Читает задания, ходит клавишами (KeyW), смотрит туда, куда идёт, просит сервер теми же запросами, что и человек.
// Ставится через page.evaluate; состояние для скрипта — в globalThis.bot. План взят у бота правил (server/internal/rules/bot_test.go).
globalThis.startBrain = async (first, meek = false, hands = '') => {
  const z = globalThis.karpaty, h = z.game.hero, s = z.net.state, get = (f) => fetch(`./data/${f}.json`).then((r) => r.json());
  const [train, objects, recipes, items] = await Promise.all(['train', 'objects', 'recipes', 'items'].map(get));
  const Do = { attack: 0, use: 1, pick: 2, work: 3, craft: 4, equip: 7, eat: 9, revive: 10, talk: 12, light: 13, throttle: 14, brake: 15, stoke: 16, door: 18 };
  const bot = (globalThis.bot = { job: '', places: 0, downs: 0, hits: 0, acts: 0, alive: true });
  z.net.on('place', () => { if (!wasDown) bot.places++; }); // упавшего тащат в лес: это не возврат на место
  let next = 0, now = 0, tree = -1, barred = new Map(), key = false, lastX = 0, lastZ = 0, stuckAt = 0, dodge = 0, wasDown = false;
  // ——— Руки: hands='keys' или 'touch' — действует только видимой кнопкой, как человек. Без них просьба уходит серверу напрямую. ———
  const finger = (type, id, x, y, to) => to.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: id, clientX: x, clientY: y, bubbles: true, cancelable: true, isPrimary: id === 1 })), pad = (a) => { const el = document.querySelector(`[data-act=${a}]`), r = el?.getBoundingClientRect(); return el && r.width && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ? [el, r.x + r.width / 2, r.y + r.height / 2] : null; };
  const SEE = { throttle: 'throttle', brake: 'brake', whistle: 'whistle', radio: 'radio', door: 'door', chest: 'open', woodbox: 'fill', coalbox: 'fill', fallen_tree: 'saw', handbrake: 'brake', workbench: 'plank', window: 'build', bench: 'sit', lamp: 'use', winch: 'crank', gate: 'use', lever: 'use', watertower: 'use', ticket_wall: 'use', edges5: 'use', look5: 'use', table5: 'use', cup5: 'use', chair5: 'use', place5: 'use', search5: 'use', clock: 'use', scheme: 'use' }, LEAN = { ticket_wall: [1.3, -0.5], edges5: [0.8, 0.65], place5: [1.56, -0.45], chair5: [0.5, 0] };
  let want = null, holding = null; const peeked = new Set(); bot.peek = ''; bot.pressed = {}; bot.late = []; bot.missed = []; bot.cheats = {}; bot.struck = 0; if (hands) { const send = z.net.act.bind(z.net); z.net.act = (a) => { if (a.do === Do.attack) bot.struck++; return send(a); }; }
  /** Что человек увидел бы под прицелом для этой просьбы: точка и ожидаемая кнопка. */
  const target = (a) => {
    const fit = (id) => { const q = train.frames[h.frame - 1]?.fittings?.find((f) => f.id === id); if (!q) return null; const p = s.frames[h.frame], c = Math.cos(p.yaw), n = Math.sin(p.yaw), [x, y, zz] = q.at; return [p.x + x * c + zz * n, p.y + y, p.z - x * n + zz * c]; };
    if (a.do === Do.stoke) return { deed: 'stoke', at: () => fit('firebox') }; if (a.do === Do.throttle) return { deed: 'throttle', at: () => fit('throttle') };
    if (s.entities.get(a.id)?.typeName === 'lamp') return { id: a.id, deed: 'use', at: () => { const p = s.frames[2], c = Math.cos(p.yaw), n = Math.sin(p.yaw); return [p.x - 1.025 * c, p.y + 2.55, p.z + 1.025 * n]; } }; // запасную лампу ставят в бра у стола: SCONCE в game/train.ts
    if (a.do === Do.work) { const o = { x: 0, y: 0, z: 0 }; z.world.objectPos(a.obj, o); const how = objects[z.world.objectType(a.obj)]?.act; if (how === 'pry' || how === 'pick') return { obj: a.obj, deed: how === 'pick' ? 'gather' : how, at: () => [o.x, o.y + 0.3, o.z], long: true }; const low = (objects[z.world.objectType(a.obj)] ?? objects.objects?.[z.world.objectType(a.obj)])?.act === 'pick'; return { obj: a.obj, deed: low ? 'gather' : 'chop', at: () => [o.x, o.y + (low ? 0.3 : 1.1), o.z], long: true }; }
    if (a.do === Do.craft) { const made = s.recipes[a.n], b = find('workbench')?.id; return { id: b, deed: made === 'crank' ? 'mend' : made, at: () => { const q = s.entities.get(b); return q ? [q.wx, q.wy, q.wz] : null; } }; }
    const e = s.entities.get(a.id); if (!e) return null; const item = e.kind === me()?.kind ? 'revive' : SEE[e.typeName] ?? 'pick', up = item === 'pick' ? 0.12 : item === 'door' ? 1 : item === 'revive' ? 0.3 : item === 'crank' ? 0.84 : { lever: 0.8, watertower: 1.2 }[e.typeName] ?? LEAN[e.typeName]?.[0] ?? 0, far = LEAN[e.typeName]?.[1] ?? 0;
    return { id: a.id, deed: a.do === Do.attack ? 'attack' : item, at: () => { const q = s.entities.get(a.id); return q && !(item === 'crank' && q.state >> 8 >= 100) ? [q.wx + Math.sin(q.yaw) * far, q.wy + (a.do === Do.attack ? 1.2 : up), q.wz + Math.cos(q.yaw) * far] : null; }, long: item === 'revive' || item === 'saw' || item === 'crank' };
  };
  const push = (a, on) => { if (hands === 'touch') { if (on) { const b = pad(a); if (!b) return false; finger('pointerdown', 7, b[1], b[2], b[0]); } else finger('pointerup', 7, 0, 0, document.body); return true; } if (a === 'attack') document.body.dispatchEvent(new PointerEvent(on ? 'pointerdown' : 'pointerup', { pointerType: 'mouse', pointerId: 99, button: 0, bubbles: true })); else window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: 'KeyE', key: 'e', bubbles: true })); return true; };
  /** Почему кнопки нет: стоит ли напарник на линии взгляда (action.ts гасит то, что за ним) и что рядом. */
  const around = (p) => {
    const o = z.engine.camera.position, m = z.game.beings.mate, dx = p[0] - o.x, dz = p[2] - o.z, l = Math.hypot(dx, dz) || 1; let t = ''; if (m) { const x = m.x - o.x, q = m.z - o.z, a = (x * dx + q * dz) / l, side = Math.abs(x * dz - q * dx) / l; t = `; напарник ${a > 0.3 && a < l && side < 0.26 ? 'ЗАГОРАЖИВАЕТ' : 'не мешает'}: вперёд ${a.toFixed(1)}, вбок ${side.toFixed(2)}`; }
    const near = [...s.entities.values()].filter((e) => e.id !== s.me).map((e) => [e.typeName, Math.hypot(e.wx - o.x, e.wz - o.z)]).sort((a, b) => a[1] - b[1]).slice(0, 4); return `${t}; рядом ${near.map(([n, d]) => `${n} ${d.toFixed(1)}`).join(', ')}`;
  };
  /** Взгляд ложится на вещь, появляется кнопка, жмём. Не появилась за полторы секунды — записываем: человек тоже не увидел бы. */
  const work = () => {
    if (holding) { if (now > holding.till) { push(holding.act, false); holding = null; } else if (holding.at) aim(holding.at()); return holding !== null; }
    if (want && hands && document.querySelector('.hud.dawn')) { want.from = now; return true; } // оба упали и просыпаются: экран чёрный, кнопки спрятаны нарочно
    if (!want) return false; const p = want.at(); if (!p) { want = null; return false; } aim(p); const got = z.game.reach.deed, hit = want.deed === 'attack';
    if (hands && (hit || got === want.deed)) { // первое нажатие этого рода на этом шаге: ждём, пока снимут то, что видит человек
      const q = s.quests.find((x) => !x.done), k = `${(q?.id ?? 'нет').replace(/^ch\d+\./, '')}${q?.step ?? ''}-${want.deed}`; if (!peeked.has(k)) { peeked.add(k); bot.peek = k; bot.peekId = want.id ?? 0; } if (bot.peek) { want.from = now; return true; }
    }
    if ((hit || got === want.deed) && now - want.from > 0.12) { if (push(hit ? 'attack' : 'use', true)) { bot.pressed[want.deed] = (bot.pressed[want.deed] ?? 0) + 1; holding = { act: hit ? 'attack' : 'use', till: now + (want.long && (want.deed === 'chop' || want.deed === 'gather') ? 0.65 : 0.12), at: want.at }; } else bot.missed.push(`${now.toFixed(0)} с: кнопки «${want.deed}» нет на экране`); want = null; return true; }
    // Напарник успел раньше или дело уже сделано: ель лежит, дверь открыта, ствол распилен, две доски готовы. Кнопки и не должно быть; считаем отдельно, чтобы не спутать с пропавшей.
    if (now - want.from > 1.5) { const e = s.entities.get(want.id), why = want.obj !== undefined ? (s.objects.get(want.obj)?.state ?? 0) !== 0 && `${want.deed === 'chop' ? 'ель' : 'вещь'} №${want.obj} уже ${want.deed === 'chop' ? 'срублена' : 'взята'}` : want.deed === 'door' ? ((e?.state ?? 0) & 2) !== 0 && 'дверь уже открыта' : want.deed === 'saw' ? e && e.hp <= 0 && 'ствол уже распилен' : want.deed === 'revive' ? e && (e.state & 2) === 0 && e.hp > 0 && 'напарник уже на ногах' : want.deed === 'plank' && count('plank') >= 2 && 'две доски уже готовы'; if (why) { bot.late.push(why); want = null; return false; } }
    if (now - want.from > 1.5) { const d = Math.hypot(p[0] - h.at.x, p[2] - h.at.z).toFixed(1); bot.missed.push(`${s.quests.find((q) => !q.done)?.id}: смотрю на «${want.deed}» с ${d} м (вагон ${h.frame}, ${h.x.toFixed(1)} ${h.z.toFixed(1)}), выше глаз на ${(p[1] - z.game.eyes.pos.y).toFixed(1)}, наклон ${h.pitch.toFixed(2)}, кнопка «${got}», состояние вещи ${s.entities.get(want.id)?.state ?? '—'}, прочность ${s.entities.get(want.id)?.hp ?? '—'}${want.obj === undefined ? '' : `; предмет леса №${want.obj}, состояние ${s.objects.get(want.obj)?.state ?? 0}`}${around(p)}`); want = null; return false; }
    return true;
  };
  const aim = (p) => { if (!p) return; const o = z.game.eyes.pos, dx = p[0] - o.x, dz = p[2] - o.z; h.yaw = Math.atan2(dx, dz) - (h.frame ? s.frames[h.frame].yaw : 0); h.pitch = Math.atan2(p[1] - o.y, Math.max(0.05, Math.hypot(dx, dz))); };
  const press = (on) => { if (on === key) return; key = on; if (hands === 'touch') { const y = innerHeight - 110; if (on) { finger('pointerdown', 5, 150, y, document.body); finger('pointermove', 5, 150, y - 57, document.body); } else finger('pointerup', 5, 150, y - 57, document.body); return; } window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: 'KeyW', key: 'w', bubbles: true })); };
  const act = (a, pause = 0.6) => { if (now < next) return false; next = now + pause; bot.acts++; if (hands) { const w = target(a); if (w) { want = { ...w, from: now }; return true; } bot.cheats[a.do] = (bot.cheats[a.do] ?? 0) + 1; } z.net.act(a); return true; };
  const all = () => [...s.entities.values()], find = (n, f) => all().find((e) => e.typeName === n && (!f || f(e))), me = () => s.entities.get(s.me), mate = () => all().find((e) => e.kind === me()?.kind && e.id !== s.me);
  const count = (n) => s.self.slots.reduce((k, q) => k + (s.items[q.item] === n ? q.n : 0), 0), held = () => s.items[s.self.held] ?? '';
  const hold = (n) => { if (held() === n) return true; const i = s.self.slots.findIndex((q) => q.n > 0 && s.items[q.item] === n); if (i >= 0) act({ do: Do.equip, n: i }, 0.4); return false; };
  const world = (f, x, zz) => { const p = s.frames[f], c = Math.cos(p.yaw), n = Math.sin(p.yaw); return [p.x + x * c + zz * n, p.z - x * n + zz * c]; };
  const go = (x, zz) => { let yaw = Math.atan2(x - h.x, zz - h.z); if (dodge > now) yaw += 1.1; h.yaw = yaw; h.pitch = -0.05; press(true); };
  const look = (e) => { const yaw = Math.atan2(e.wx - h.at.x, e.wz - h.at.z); h.yaw = yaw - (h.frame ? s.frames[h.frame].yaw : 0); };
  const openAhead = (zz) => { const d = all().find((e) => e.typeName === 'door' && e.frame === h.frame && !(e.state & 6) && Math.abs(e.x) < 0.5 && (e.z - h.z) * (e.z - zz) < 0 && Math.abs(e.z - h.z) < 1.3); if (d) act({ do: Do.door, id: d.id }, 0.8); };
  /** Дойти до места в системе frame. true — на месте. */
  const step = (frame, x, zz, near) => {
    if (h.hop >= 0) { press(false); return false; }
    if (h.frame === frame) {
      if (Math.hypot(x - h.x, zz - h.z) <= near) { press(false); return true; }
      if (frame) { openAhead(zz); if (Math.abs(zz - h.z) > 0.5 && Math.abs(h.x) > 0.22) go(0, h.z + Math.sign(zz - h.z) * 0.25); else if (Math.abs(zz - h.z) > 0.3) go(0, zz); else go(x, zz); } else go(x, zz);
      return false;
    }
    if (h.frame && frame) { const dir = frame > h.frame ? -1 : 1, end = dir * train.frames[h.frame - 1].len / 2; openAhead(end); if (Math.abs(h.x) > 0.22) go(0, h.z + dir * 0.25); else go(0, end); return false; }
    // На поезд или с него: ближайшая подножка к цели.
    const [tx, tz] = frame ? world(frame, x, zz) : [x, zz]; let best = null, bd = 1e9;
    for (let f = 1; f <= train.frames.length; f++) { if (h.frame && f !== h.frame) continue; if (frame === 1 && f !== 1) continue; for (const q of train.frames[f - 1].steps) { const [wx, wz] = world(f, q.x, q.z), l = Math.hypot(wx - h.at.x, wz - h.at.z) + Math.hypot(wx - tx, wz - tz); if (l < bd) { bd = l; best = { f, q, wx, wz }; } } }
    if (!best) return false;
    if (!h.frame) { if (h.canLeap && h.leap.kind === 'board' && h.leap.frame === best.f) { press(false); h.jump(s.frames); } else go(best.wx, best.wz); return false; }
    if (Math.abs(s.train.v) > 1) { press(false); return false; }
    const [ix, iz] = best.q.to; if (h.canLeap && h.leap.kind === 'alight' && Math.hypot(h.x - ix, h.z - iz) < 0.6) { press(false); h.jump(s.frames); return false; }
    openAhead(iz); if (Math.abs(iz - h.z) > 0.4) { if (Math.abs(h.x) > 0.22) go(0, h.z + Math.sign(iz - h.z) * 0.25); else go(0, iz); } else go(ix, iz); return false;
  };
  const use = (e, near = 0.5, what = Do.use, x = e.x * 0.35) => { if (step(e.frame, e.frame ? x : e.x, e.z, e.frame ? near : near + 0.7)) { look(e); return act({ do: what, id: e.id }, 0.8); } return false; };

  const cut = () => {
    hold('axe'); const [cx, cz] = world(2, 0, 0), q = { x: 0, y: 0, z: 0 };
    if (tree < 0 || s.objects.get(tree)?.state) {
      tree = -1; let far = 1e9;
      for (let r = 4; r < 46 && far > 1e8; r += 7) for (let a = first ? 0 : Math.PI; a < (first ? 0 : Math.PI) + 6.28; a += 0.3) { const i = z.world.nearestObject(cx + Math.sin(a) * r, cz + Math.cos(a) * r, 3); if (i < 0 || (barred.get(i) ?? 0) > now || s.objects.get(i)?.state) continue; const o = objects[z.world.objectType(i)] ?? objects.objects?.[z.world.objectType(i)]; if (o?.act !== 'chop' || o.gives !== 'wood') continue; z.world.objectPos(i, q); const l = Math.hypot(q.x - h.at.x, q.z - h.at.z) + ((i & 1) === (first ? 0 : 1) ? 0 : 4); if (l < far) { far = l; tree = i; } }
      if (tree < 0) { press(false); return; }
    }
    z.world.objectPos(tree, q); if (step(0, q.x, q.z, 1.55)) { look({ wx: q.x, wz: q.z }); act({ do: Do.work, obj: tree }, 0.75); }
  };
  // Шесть ударов без толку: между нами стена, сервер сквозь неё не бьёт. Восемь секунд идём по делу.
  const walled = new Map(), last = { id: 0, hp: 0, n: 0 };
  const fight = () => {
    let foe = null, d = 6; for (const e of all()) { if (e.kind !== 2 || e.typeName === 'controller' || (e.anim & 127) === 11 || (e.anim & 127) === 20) continue; if ((walled.get(e.id) ?? 0) > now) continue; const l = Math.hypot(e.wx - h.at.x, e.wz - h.at.z) * (e.frame === h.frame ? 1 : 1.8); if (l < d) { d = l; foe = e; } }
    if (!foe || (foe.frame !== h.frame && d > 3.2) || (!h.frame && d > 4)) return false;
    if (count('axe')) hold('axe'); else hold('flashlight'); look(foe);
    if (d < 2.1) { press(false); if (act({ do: Do.attack, id: foe.id, yaw: h.yaw }, 0.75)) { bot.hits++; if (last.id !== foe.id || last.hp !== foe.hp) { last.id = foe.id; last.hp = foe.hp; last.n = 0; } else if (++last.n > 5) { walled.set(foe.id, now + 8); last.n = 0; } } } else if (foe.frame === h.frame) go(foe.x, foe.z); else press(false);
    bot.job = `бой ${d.toFixed(1)} ${foe.typeName}${foe.id} hp ${foe.hp} (${foe.frame}: ${foe.wx.toFixed(1)} ${foe.wz.toFixed(1)}), в руке ${held()}`; return true;
  };
  const stoke = (want) => {
    const box = find('woodbox'), fuel = count('wood') + (box?.value ?? 0);
    if (s.train.v < 0.1 && (bot.short || !fuel)) { bot.short = count('wood') < 10; if (bot.short) return cut(); }
    if (step(1, 0, -1.7, 0.4) && s.train.fire <= want) act({ do: Do.stoke }, 1.4);
  };
  const fill = () => { const b = find('woodbox'); if (b && step(1, 0, -2.4, 0.5)) act({ do: Do.use, id: b.id }, 1.2); };
  const bare = (id) => id.replace(/^ch\d+\./, ''), q = (id) => s.quests.find((x) => bare(x.id) === id && !x.done);
  const showTicket = (mine, away = false) => { if (mine && (held() === mine) === away && now > next) { if (!hands) { if (!away) hold(mine); else act({ do: Do.equip, n: s.self.slots.findIndex((q) => q.n > 0 && s.items[q.item] === mine) }, 0.4); return; } next = now + 2; if (hands === 'touch') { const b = pad('ticket'); if (b) { finger('pointerdown', 8, b[1], b[2], b[0]); finger('pointerup', 8, b[1], b[2], b[0]); bot.pressed.ticket = (bot.pressed.ticket ?? 0) + 1; } else bot.missed.push('кнопки билета нет на экране'); } else if (hands) { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyB', key: 'b', bubbles: true })); bot.pressed.ticket = (bot.pressed.ticket ?? 0) + 1; } } };
  let own = null; const kit = { z, s, h, first, bot, Do, act, use, hold, find, all, count, held, step, look, press, showTicket, me, mate, world, aim, stoke, objects, push, clock: () => now };
  const plan = () => {
    const m = mate(), list = s.quests.filter((x) => !x.done), at = list[0]; if (!m) { press(false); bot.job = 'жду напарника'; return; }
    if (m.state & 2) { bot.job = 'поднимаю'; if (step(m.frame, m.x, m.z, 1.1)) { look(m); act({ do: Do.revive, id: m.id }, 6); } return; }
    if (!meek && s.chapter !== 5 && fight()) return; // в последней главе бить некого
    if (s.self.hp < 55 && count('bandage')) act({ do: Do.eat, item: s.items.indexOf('bandage') }, 1);
    // Сервер не начнёт главу, пока оба не скажут «вижу игру». Если клиент промолчал три секунды, говорим за него и записываем это как беду.
    if (!at) { bot.job = 'заданий нет'; press(false); if (!bot.seen && !bot.nudged && now - born > 3) { bot.nudged = true; z.net.act({ do: 19 }); } return; } bot.seen = true; bot.job = `${bare(at.id)}.${at.step}`; let w;
    // Другие главы играет их файл: brainN.js кладёт план в globalThis.chapters[N].
    if (globalThis.chapters?.[s.chapter]) { if (own?.n !== s.chapter) own = { n: s.chapter, go: globalThis.chapters[s.chapter](kit) }; own.go(q); return; }
    if ((w = q('wake'))) { const t = first ? 'ticket_left' : 'ticket_right'; if (w.step === 0) { const e = find(t) ?? all().find((x) => x.typeName.startsWith('ticket') && x.kind === 3); if (e && !s.self.slots.some((x) => x.n && s.items[x.item].startsWith('ticket'))) use(e, 0.45); else press(false); } else { const mine = s.items.find((n, i) => n.startsWith('ticket') && s.self.slots.some((x) => x.n && x.item === i)); showTicket(mine); if (step(m.frame, m.x, m.z, 1.3)) look(m); } return; }
    if (q('radio')) { const r = find('radio'); if (r && step(1, first ? -0.3 : 0.3, -1.7, 0.45) ) { look(r); act({ do: Do.talk, id: r.id }, 3); } return; }
    if (q('axe')) { const e = find('axe'); if (e && first) use(e, 0.5); else press(false); return; }
    if (q('wood')) return cut();
    if ((w = q('windows'))) {
      if (!first) { if (count('wood')) return fill(); const o = mate(); return step(2, 0, o.frame === 2 && o.z > -0.5 ? -3 : 2, 0.8); } // отойти от окна, где работает первый: напарник на линии взгляда гасит кнопку
      if (w.step === 0) { const e = find('nails'); if (e) use(e, 0.5); else press(false); return; }
      if (count('plank') < 2) { if (step(3, 0.2, 1.6, 0.4)) act({ do: Do.craft, n: s.recipes.indexOf('plank') }, 4); return; } // пила идёт дольше полутора секунд; переспросил раньше — доски уже есть, и кнопки по праву нет
      const e = find('window', (x) => x.frame === 2 && !(x.state & 8)); if (e) use(e, 0.45, Do.use, e.x * 0.5); return;
    }
    if (q('steam')) return first ? stoke(65) : count('wood') ? fill() : step(2, 0, 2, 0.8);
    if ((w = q('depart')) && w.step === 0) { if (first) return stoke(65); const b = find('handbrake'); if (b && step(3, 0, -4.8, 0.45)) { look(b); act({ do: Do.use, id: b.id }, 1.5); } return; }
    if (q('tree')) {
      if (first && !count('saw')) { const e = find('saw'); if (e) use(e, 0.5, Do.use, 0.2); else bot.job = 'пилы нет'; return; }
      const t = find('fallen_tree'); if (!t) return; if (step(0, t.wx + (first ? 1.4 : -1.4), t.wz, 0.5)) { look(t); act({ do: Do.use, id: t.id }, 2.5); } return;
    }
    if (first) { const t = s.train, r = find('throttle'); if (t.throttle === 0 && t.pressure > 48 && m.frame) { if (step(1, 0.3, -1.8, 0.35)) act({ do: Do.throttle, id: r?.id, n: 100 }, 2); return; } return stoke(60); }
    step(2, 0, h.frame === 2 ? 2.4 * Math.sin(now / 9) : 2, 0.6);
  };
  let born = 0;
  const beat = () => {
    if (!bot.alive) { press(false); return; } requestAnimationFrame(beat); now = performance.now() / 1000; born ||= now; const m = me(); if (s.link !== 'open' || !z.game.placed || !(z.game.q.input.enabled || document.querySelector('.back:not([hidden])')) || !m) { /* под экраном загрузки игра нажатий не слышит; письмо тоже гасит ввод, но его закрывают касанием */ press(false); return; }
    const down = (m.state & 2) !== 0; if (down && !wasDown) bot.downs++; if (!down && wasDown) bot.ups = (bot.ups ?? 0) + 1; wasDown = down; if (down) { press(false); return; }
    // Упёрся: полсекунды в сторону; дерево, к которому не пройти, откладываем.
    if (key && Math.hypot(h.x - lastX, h.z - lastZ) < 0.25) { if (now - stuckAt > 1.2) { dodge = now + 0.6; stuckAt = now; bot.stuck = (bot.stuck ?? 0) + 1; if (bot.stuck % 5 === 0 && tree >= 0) { barred.set(tree, now + 60); tree = -1; } } } else { lastX = h.x; lastZ = h.z; stuckAt = now; }
    try { if (hands && work()) { if (h.hop < 0) press(false); return; } plan(); } catch (e) { bot.error = String(e.stack ?? e).slice(0, 300); }
  };
  void recipes; void items; requestAnimationFrame(beat);
};
