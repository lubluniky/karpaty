/** Интерфейс «Кінцевої». Договор: types.ts. */
import './style.css';
import type { CreateUi, Settings } from './types.ts';
import { getLang, setLang } from './i18n.ts';
import { createStart } from './start.ts';
import { createHud } from './hud.ts';

const KEY = 'kin.set';
export const defaults: Settings = { lang: 'uk', quality: 'auto', sound: 0.9, music: 0.7, look: 1, fov: 70, bob: 0.6, brightness: 0.5, leftHanded: false, shake: true };
export const createUi: CreateUi = (root, hooks) => {
  let settings: Settings = { ...defaults };
  try { settings = { ...defaults, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) }; } catch { /* частный режим */ }
  setLang(settings.lang); document.documentElement.lang = getLang();
  root.classList.add('ui');
  const save = () => { root.classList.toggle('lefty', settings.leftHanded); try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* частный режим */ } hooks.onSettings(settings); };
  root.classList.toggle('lefty', settings.leftHanded);
  const hud = createHud(root, hooks.net);
  let busy = true;
  const start = createStart(root, (name, hero) => { busy = false; start.show(false); hud.show(true); hooks.onStart(name, hero); }, () => { /* настройки: следующий заход */ }, (l) => { settings.lang = l; save(); });
  return {
    get settings() { return settings; },
    get busy() { return busy; },
    update: (dt) => hud.update(dt), action: (h) => hud.action(h), marker: (i, x, y, v) => hud.marker(i, x, y, v),
    say: (w, k, s) => hud.say(w, k, s), toast: (k, n) => hud.toast(k, n), hurt: (p) => hud.hurt(p),
    loading() { /* экран загрузки: следующий заход */ },
    dispose() { start.dispose(); hud.dispose(); },
  };
};
