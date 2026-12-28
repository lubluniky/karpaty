/** Клавиши и мышь, пока client/src/input не в main. */
import type { Input, Intents } from '../../input/types.ts';
export function stubInput(el: HTMLElement): Input {
  const k = new Set<string>(), it: Intents = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, sprint: false, dodge: false, use: false, attack: false, crouch: false, light: false, ability: false }; let dx = 0, dy = 0, mouse = false, light = false, gift = false;
  const down = (e: KeyboardEvent) => { if (!e.repeat && e.code === 'KeyF') light = true; if (!e.repeat && e.code === 'KeyQ') gift = true; k.add(e.code); }, up = (e: KeyboardEvent) => k.delete(e.code), move = (e: MouseEvent) => { if (document.pointerLockElement) { dx += e.movementX; dy += e.movementY; } }, press = (e: MouseEvent) => { mouse = e.type === 'mousedown'; if (mouse && !document.pointerLockElement) void (el.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); };
  addEventListener('keydown', down); addEventListener('keyup', up); addEventListener('mousemove', move); el.addEventListener('mousedown', press); addEventListener('mouseup', press);
  const axis = (a: string, b: string) => (k.has(a) ? 1 : 0) - (k.has(b) ? 1 : 0);
  return {
    intents: it, enabled: true, look: 1, aim: 0, leftHanded: false, kind: 'keys',
    update() { const on = this.enabled; it.moveX = on ? axis('KeyD', 'KeyA') : 0; it.moveY = on ? axis('KeyW', 'KeyS') : 0; it.lookX = on ? dx * 0.0022 * this.look : 0; it.lookY = on ? -dy * 0.0022 * this.look : 0; dx = dy = 0; it.sprint = on && k.has('ShiftLeft'); it.dodge = on && k.has('Space'); it.crouch = on && (k.has('KeyC') || k.has('ControlLeft')); it.use = on && k.has('KeyE'); it.attack = on && mouse; it.light = on && light; it.ability = on && gift; light = gift = false; },
    dispose() { removeEventListener('keydown', down); removeEventListener('keyup', up); removeEventListener('mousemove', move); el.removeEventListener('mousedown', press); removeEventListener('mouseup', press); },
  };
}
