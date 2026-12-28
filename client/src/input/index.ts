/** Управление: касания, клавиатура с мышью и геймпад складываются в одни intents. Договор: types.ts.
 *  Кнопки рисует интерфейс и метит их data-act; surface должен содержать и холст, и интерфейс (обычно document.body). */
import './style.css';
import type { CreateInput, Input, Intents } from './types.ts';

const R = 58;            // радиус джойстика, точки
const RUN = R * 1.12;    // дотянул до края: бег
const DEAD = 7;
const TOUCH = 0.0052;    // радиан на точку экрана
const MOUSE = 0.0022;
const PAD = 3.0;         // радиан в секунду
type Act = 'use' | 'attack' | 'crouch' | 'light' | 'ability';
const ACTS: readonly string[] = ['use', 'attack', 'crouch', 'light', 'ability'];
interface Finger { role: 'move' | 'look' | 'act'; act?: Act; el?: Element; x: number; y: number; t: number; ox: number; oy: number }

export const createInput: CreateInput = (surface) => {
  const it: Intents = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, sprint: false, dodge: false, use: false, attack: false, crouch: false, light: false, ability: false };
  const fingers = new Map<number, Finger>(), keys = new Set<string>();
  const held = { use: 0, attack: 0 }, tapped = { use: false, attack: false, light: false, dodge: false, ability: false };
  let kind: Input['kind'] = matchMedia('(pointer:coarse)').matches ? 'touch' : 'keys', enabled = true, squat = false, lx = 0, ly = 0, mouseAtk = false, mouseUse = false;
  let sx = 0, sy = 0, stickOn = false, running = false, padPrev = 0, padSeen = false;
  const root = document.documentElement; root.dataset.input = kind;
  const setKind = (k: Input['kind']) => { if (k !== kind) { kind = k; root.dataset.input = k; } };

  const stick = document.createElement('div'), nub = document.createElement('i'); stick.className = 'stick'; stick.append(nub); surface.append(stick);
  const drawStick = (f: Finger | null) => {
    if (!f) { if (stickOn) { stickOn = running = false; stick.className = 'stick'; } sx = sy = 0; return; }
    let dx = f.x - f.ox, dy = f.y - f.oy; const d = Math.hypot(dx, dy);
    if (d > R * 1.6) { const k = 1 - (R * 1.6) / d; f.ox += dx * k; f.oy += dy * k; dx = f.x - f.ox; dy = f.y - f.oy; } // основа едет за пальцем
    const e = Math.hypot(dx, dy), m = e < DEAD ? 0 : Math.min(1, (e - DEAD) / (R - DEAD)), u = e || 1; sx = (dx / u) * m; sy = (-dy / u) * m;
    const run = e >= RUN && sy > 0.35; const c = Math.min(1, R / u);
    stick.style.transform = `translate(${f.ox}px,${f.oy}px)`; nub.style.transform = `translate(${(dx * c).toFixed(1)}px,${(dy * c).toFixed(1)}px)`;
    if (!stickOn || run !== running) { stickOn = true; running = run; stick.className = run ? 'stick on run' : 'stick on'; }
  };
  const release = (id: number) => {
    const f = fingers.get(id); if (!f) return; fingers.delete(id);
    if (f.role === 'move') drawStick(null);
    if (f.act === 'use' || f.act === 'attack') held[f.act] = Math.max(0, held[f.act] - 1);
    f.el?.classList.remove('held');
  };
  const reset = () => { for (const id of [...fingers.keys()]) release(id); keys.clear(); held.use = held.attack = 0; mouseAtk = mouseUse = false; tapped.use = tapped.attack = tapped.light = tapped.dodge = tapped.ability = false; lx = ly = 0; };

  const press = (a: Act) => { if (a === 'crouch') squat = !squat; else if (a === 'light' || a === 'ability') tapped[a] = true; else { held[a]++; tapped[a] = true; } };
  const accel = (d: number, dt: number) => 1 + Math.min(1.1, (d / Math.max(4, dt)) * 0.42); // быстрый мах разворачивает дальше
  const down = (e: PointerEvent) => {
    const el = e.target as Element, btn = el.closest?.('[data-act]') ?? null, act = btn?.getAttribute('data-act') ?? '';
    if (e.pointerType === 'mouse') {
      if (!enabled || btn || el.closest?.('[data-ui],button,input,a')) return; setKind('keys');
      if (document.pointerLockElement !== surface) { grab(); if (!locked) return; }
      if (e.button === 0) { mouseAtk = true; tapped.attack = true; } else if (e.button === 2) { mouseUse = true; tapped.use = true; } return;
    }
    setKind('touch'); if (!enabled) return;
    const f: Finger = { role: 'look', x: e.clientX, y: e.clientY, t: e.timeStamp, ox: e.clientX, oy: e.clientY };
    if (ACTS.includes(act)) { f.role = 'act'; f.act = act as Act; f.el = btn!; btn!.classList.add('held'); press(f.act); }
    else if (btn || el.closest?.('[data-ui],button,input,a')) return;
    else {
      const left = e.clientX < innerWidth / 2, wantMove = left !== api.leftHanded; let has = false; for (const g of fingers.values()) if (g.role === 'move') has = true;
      if (wantMove && !has) { f.role = 'move'; f.ox = Math.min(Math.max(f.ox, R + 8), innerWidth - R - 8); f.oy = Math.min(Math.max(f.oy, R + 8), innerHeight - R - 8); }
    }
    release(e.pointerId); fingers.set(e.pointerId, f); try { surface.setPointerCapture(e.pointerId); } catch { /* палец уже ушёл */ }
    if (f.role === 'move') drawStick(f);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') { if (enabled && document.pointerLockElement === surface) { lx += e.movementX * MOUSE * api.look; ly -= e.movementY * MOUSE * api.look; } return; }
    const f = fingers.get(e.pointerId); if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y, dt = e.timeStamp - f.t; f.x = e.clientX; f.y = e.clientY; f.t = e.timeStamp;
    if (f.role === 'move') { drawStick(f); return; }
    const k = TOUCH * api.look * accel(Math.hypot(dx, dy), dt) * (1 - 0.45 * api.aim); lx += dx * k; ly -= dy * k * 0.85; // и с кнопки можно вести камеру
  };
  const up = (e: PointerEvent) => { if (e.pointerType === 'mouse') { if (e.button === 0) mouseAtk = false; else if (e.button === 2) mouseUse = false; } else release(e.pointerId); };
  let locked = false, had = false; const grab = () => { try { void (surface.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* захватит следующий щелчок */ } };
  const lock = () => { locked = document.pointerLockElement === surface; if (!locked) mouseAtk = mouseUse = false; };

  const typing = (e: Event) => (e.target as Element | null)?.closest?.('input,textarea') != null;
  const kd = (e: KeyboardEvent) => {
    if (typing(e) || e.metaKey) return; if (e.repeat) { if (enabled && e.code === 'Space') e.preventDefault(); return; } setKind('keys'); if (!enabled) return; keys.add(e.code);
    if (e.code === 'KeyE') tapped.use = true; else if (e.code === 'KeyF') tapped.light = true; else if (e.code === 'KeyQ') tapped.ability = true; else if (e.code === 'KeyC') squat = !squat; else if (e.code === 'Space') { tapped.dodge = true; e.preventDefault(); } else if (e.code.startsWith('Arrow')) e.preventDefault();
  };
  const ku = (e: KeyboardEvent) => { keys.delete(e.code); if (e.key === 'Meta') keys.clear(); }; // на маке keyup под Cmd не приходит
  const stop = (e: Event) => { if (!(e.target as Element).closest?.('input,button,label,a,[data-ui]')) e.preventDefault(); };
  const never = (e: Event) => e.preventDefault(), hide = () => { if (document.hidden) reset(); };

  const on: [EventTarget, string, (e: never) => void, AddEventListenerOptions?][] = [
    [surface, 'pointerdown', down], [surface, 'pointermove', move], [surface, 'pointerup', up], [surface, 'pointercancel', up], [surface, 'lostpointercapture', up], [window, 'pointerup', up],
    [document, 'pointerlockchange', lock], [window, 'keydown', kd], [window, 'keyup', ku], [window, 'blur', reset], [document, 'visibilitychange', hide],
    [surface, 'touchstart', stop, { passive: false }], [surface, 'touchmove', stop, { passive: false }], [document, 'gesturestart', never, { passive: false }], [document, 'dblclick', never], [surface, 'contextmenu', never],
    // Тачпад MacBook в Safari: сильное нажатие открывает словарь, два пальца вбок листают историю назад.
    [document, 'webkitmouseforcewillbegin', never], [document, 'wheel', (e: WheelEvent) => { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) e.preventDefault(); }, { passive: false }],
  ];
  for (const [t, n, f, o] of on) t.addEventListener(n, f as EventListener, o);

  const axis = (v: number) => { const a = Math.abs(v); return a < 0.16 ? 0 : Math.sign(v) * ((a - 0.16) / 0.84); };
  const api: Input = {
    intents: it, look: 1, aim: 0, leftHanded: false,
    get kind() { return kind; },
    get enabled() { return enabled; },
    set enabled(v) {
      if (v === enabled) return; enabled = v; reset(); if (!v) { if ((had = document.pointerLockElement === surface)) document.exitPointerLock(); return; }
      if (had && !locked) grab(); had = false; // связь моргнула: мышь отпустили мы сами, сами и вернём
    },
    update(dt) {
      let mx = sx, my = sy, run = running, use = held.use > 0 || mouseUse || tapped.use, atk = held.attack > 0 || mouseAtk || tapped.attack, cr = squat, lt = tapped.light, dg = tapped.dodge, ab = tapped.ability, gx = lx, gy = ly;
      if (keys.size) {
        const kx = +(keys.has('KeyD') || keys.has('ArrowRight')) - +(keys.has('KeyA') || keys.has('ArrowLeft')), ky = +(keys.has('KeyW') || keys.has('ArrowUp')) - +(keys.has('KeyS') || keys.has('ArrowDown'));
        if (kx || ky) { const n = kx && ky ? Math.SQRT1_2 : 1; mx = kx * n; my = ky * n; run = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && ky > 0; }
        use ||= keys.has('KeyE'); cr ||= keys.has('ControlLeft');
      }
      if (padSeen) {
        const list = navigator.getGamepads(); for (let i = 0; i < list.length; i++) { const p = list[i]; if (!p || !p.connected || p.mapping !== 'standard') continue;
          const ax = axis(p.axes[0]!), ay = -axis(p.axes[1]!), rx = axis(p.axes[2]!), ry = -axis(p.axes[3]!); let bits = 0; for (let b = 0; b < 16; b++) if (p.buttons[b]?.pressed) bits |= 1 << b; const fresh = bits & ~padPrev; padPrev = bits;
          if (bits || ax || ay || rx || ry) setKind('pad'); if (!enabled) break;
          if (ax || ay) { const l = Math.max(1, Math.hypot(ax, ay)); mx = ax / l; my = ay / l; run = (bits & (1 << 10)) !== 0 || (bits & (1 << 4)) !== 0; }
          const k = PAD * api.look * dt * (1 - 0.45 * api.aim); gx += rx * Math.abs(rx) * k; gy += ry * Math.abs(ry) * k * 0.8;
          use ||= (bits & 1) !== 0; atk ||= (bits & (1 << 7)) !== 0; if (fresh & 2) squat = !squat; cr = squat || cr; lt ||= (fresh & 8) !== 0; dg ||= (fresh & 4) !== 0; ab ||= (fresh & 32) !== 0; break; }
      }
      if (!enabled) { mx = my = gx = gy = 0; run = use = atk = lt = dg = ab = false; }
      if (run && my > 0.3 && cr) { squat = false; cr = keys.has('ControlLeft'); }
      it.moveX = mx; it.moveY = my; it.lookX = gx; it.lookY = gy; it.sprint = run && !cr; it.use = use; it.attack = atk; it.crouch = cr; it.light = lt; it.dodge = dg; it.ability = ab;
      lx = ly = 0; tapped.use = tapped.attack = tapped.light = tapped.dodge = tapped.ability = false;
    },
    dispose() { for (const [t, n, f, o] of on) t.removeEventListener(n, f as EventListener, o); removeEventListener('gamepadconnected', gp); stick.remove(); },
  };
  const gp = () => { padSeen = true; }; addEventListener('gamepadconnected', gp);
  return api;
};
