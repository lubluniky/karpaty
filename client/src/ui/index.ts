/** Интерфейс «Кінцевої». Договор: types.ts. */
import './style.css';
import './choose.css';
import type { CreateUi, Settings } from './types.ts';
import { Flag } from './dom.ts';
import { getLang, setLang } from './i18n.ts';
import { createStart } from './start.ts';
import { createHud } from './hud.ts';
import { createWindows } from './windows.ts';
import { WHY } from './fate.ts';
import { createChoose } from './choose.ts';
import { createGate } from './gate.ts';
import { createPapers } from './papers.ts';
import { createAway } from './away.ts';
import { createOffers } from './chests.ts';
import { createStrike } from './strike.ts';
import { Warn } from './side.ts';
import * as resume from './resume.ts';
import { BUILDS } from '../game/data.ts';

const KEY = 'kin.set', LIT = 'kin.lit', DONE = 'kin.done';
export const defaults: Settings = { lang: 'uk', quality: 'auto', sound: 0.9, music: 0.7, look: 1, fov: 70, bob: 0.6, brightness: 0.5, leftHanded: false, shake: true };
const mem = { get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* частный режим */ } } };
export const createUi: CreateUi = (root, hooks) => {
  let settings: Settings = { ...defaults }, playing = false;
  try { settings = { ...defaults, ...(JSON.parse(mem.get(KEY) ?? '{}') as Partial<Settings>) }; } catch { /* испорченная запись */ }
  setLang(settings.lang); document.documentElement.lang = getLang(); root.classList.add('ui'); root.classList.toggle('lefty', settings.leftHanded);
  const set = (s: Partial<Settings>, live = false) => { settings = { ...settings, ...s }; root.classList.toggle('lefty', settings.leftHanded); if (!live) mem.set(KEY, JSON.stringify(settings)); hooks.onSettings(settings); };
  const net = hooks.net, hud = createHud(root, net), keys = () => document.documentElement.dataset.input === 'keys';
  let opened = 0;
  const win = createWindows(root, { net, build(r) { hooks.onBuild(net.state.recipes.indexOf(r)); if (BUILDS[r]?.on === 'window') hud.toast('ui.build.window'); }, get: () => settings, set, inGame: () => playing, changed(on) { opened = performance.now(); if (!on && playing && keys()) try { void (document.body.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => {}); } catch { /* захватит следующий щелчок */ } } });
  const begin = (name: string, hero: number) => { playing = true; resume.keep(); hooks.onTheme?.(null); start.show(false); hud.show(true); gate.start(); hooks.onStart(name, hero); choose.start(); };
  const start = createStart(root, (name, hero) => {
    // Яркость показываем один раз и только живому человеку: проверки заполняют билет сами.
    if (mem.get(LIT) || new URLSearchParams(location.search).has('auto') || navigator.userActivation?.hasBeenActive === false) begin(name, hero); else win.open('bright', () => { mem.set(LIT, '1'); set({}); begin(name, hero); });
  }, () => win.open('settings'), (lang) => set({ lang }));
  const gate = createGate(root, net, (p) => start.progress(p), () => { resume.forget(); start.swap(); }, () => win.page !== null || choose.open), away = createAway(hud.root, net), strike = createStrike(hud.root), offers = createOffers(hud.root, hud.marks), warn = new Warn();

  const choose = createChoose(root, net, (...a) => hooks.onChoose?.(...a));

  const papers = createPapers(root, net, { theme: (k) => hooks.onTheme?.(k), line: (w, n, who) => hud.line(w, n, who), radio: () => hooks.onRadio?.(), finished: () => mem.set(DONE, '1'), stay: () => hud.rest(), exit: () => { resume.forget(); location.reload(); } });
  // Тема в меню: один раз, с первого касания. Кто уже доехал, у того тихо.
  const hum = () => { root.removeEventListener('pointerdown', hum, true); removeEventListener('keydown', hum, true); if (!playing && !mem.get(DONE)) hooks.onTheme?.('open'); }; root.addEventListener('pointerdown', hum, true); addEventListener('keydown', hum, true);
  const under = new Flag(hud.root, 'under'), dawn = new Flag(hud.root, 'dawn'), reads = new Flag(hud.root, 'reads'), film = new Flag(hud.root, 'film');
  const free = () => playing && !win.page && !gate.closed && !papers.busy && !choose.open;
  const kd = (e: KeyboardEvent) => {
    if (free() && !e.repeat && !e.metaKey && !e.ctrlKey) { if (e.code === 'KeyB') hud.aids.ticket(); else if (e.code === 'KeyR') hud.aids.craft(); else if (e.code === 'Tab' || e.code === 'KeyI') { e.preventDefault(); win.open('bag'); return; } }
    else if ((e.code === 'Tab' || e.code === 'KeyI') && (win.page === 'bag' || win.page === 'crate')) { e.preventDefault(); win.close(); return; }
    if (e.repeat || e.metaKey || (e.code !== 'Escape' && e.code !== 'KeyP')) return; if (e.code === 'KeyP' && (e.target as Element).closest?.('input')) return;
    if (!win.page && papers.close()) return; if (win.page) { if (performance.now() - opened > 300) win.back(); } else if (free()) win.open('pause');
  };
  // Esc при захваченной мыши браузер забирает себе: видим только, что мышь отпустили.
  const lock = () => { if (!document.pointerLockElement && free() && net.state.link === 'open') win.open('pause'); };
  const tap = (e: Event) => { const a = (e.target as Element).closest?.('[data-act]')?.getAttribute('data-act'); if ((win.page === 'bag' || win.page === 'crate') && !(e.target as Element).closest?.('button,.cell')) { const r = hud.root.querySelector('.pad-bag')!.getBoundingClientRect(), { clientX: x, clientY: y } = e as PointerEvent; if (x > r.left - 6 && x < r.right + 6 && y > r.top - 6 && y < r.bottom + 6 && performance.now() - opened > 300) win.close(); return; } if (!a || !free()) return; if (a === 'pause') win.open('pause'); else if (a === 'bag') win.open('bag'); else if (a === 'ticket') hud.aids.ticket(); };
  addEventListener('keydown', kd); document.addEventListener('pointerlockchange', lock); root.addEventListener('pointerup', tap);
  // Страницу обновили, выгрузил Safari или села батарея: сразу на своё место, без билета.
  const last = resume.recall(); if (last) queueMicrotask(() => { if (!playing) begin(last.name, last.hero); });
  let cut = false; const offLink = net.on('link', () => { const l = net.state.link; if (l === 'open' && cut) hud.toast('ui.link.back'); if (l === 'lost') cut = true; else if (l === 'open') cut = false; });
  return {
    get settings() { return settings; },
    get busy() { return !playing || win.page !== null || gate.closed || papers.busy || choose.open; },
    update(dt) { hud.update(dt); strike.update(dt); const seen = warn.turned(); if (seen) hud.hush(seen); gate.update(dt); away.update(dt); if (playing && net.state.link === 'open') resume.keep(); papers.update(dt); reads.set(papers.note); const k = gate.dark; under.set(win.page !== null || gate.closed || papers.busy || choose.open || k === 1); if (k === 2 && !dawn.on) hud.woke(); dawn.set(k === 2); }, action: (h) => hud.action(h), hush: (k, keep) => hud.hush(k, keep), marker: (i, x, y, v) => hud.marker(i, x, y, v),
    ability: (p) => hud.ability(p), offer: (i, x, y, up, hot) => offers.set(i, x, y, up, hot), goal: (o, p) => free() && !papers.note && hud.goal(o, p), say: (w, k, s) => hud.say(w, k, s), fold: () => papers.fold(), toast: (k, n) => { if (k.startsWith(WHY)) gate.lost(k); else hud.toast(k, n); }, film: (on) => film.set(on), hurt: (p) => hud.hurt(p), strike: (id, from, p, s, tail) => { strike.from(id, from, p, s, tail); const k = tail ? warn.hit(performance.now() / 1000, from) : ''; if (k) hud.toast(k); /* ударили, а его не видно */ },
    loading: (p, k) => gate.loading(p, k), blind: (k) => gate.blind(k),
    dispose() { offLink(); removeEventListener('keydown', kd); document.removeEventListener('pointerlockchange', lock); root.removeEventListener('pointerup', tap); start.dispose(); away.dispose(); offers.dispose(); hud.dispose(); win.dispose(); gate.dispose(); choose.dispose(); papers.dispose(); },
  };
};
