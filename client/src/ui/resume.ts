/** «Я ещё в поезде»: метка, по которой закрытая или обновлённая страница возвращается в игру сама. */
const KEY = 'kin.on', LONG = 30 * 60e3; // дольше — новый вечер, начинаем с билета
let wrote = 0;
export function keep(): void { const now = Date.now(); if (now - wrote < 5000) return; wrote = now; try { localStorage.setItem(KEY, String(now)); } catch { /* частный режим */ } }
export function forget(): void { wrote = Infinity; try { localStorage.removeItem(KEY); } catch { /* частный режим */ } }
/** Кто играл, если это было недавно. Проверки с auto=1 заполняют билет сами. */
export function recall(): { name: string; hero: number; fig: number } | null {
  if (new URLSearchParams(location.search).has('auto')) return null;
  try {
    const ago = Date.now() - Number(localStorage.getItem(KEY) ?? 0), me = JSON.parse(localStorage.getItem('kin.me') ?? '{}') as { name?: string; hero?: number; fig?: number };
    return ago >= 0 && ago < LONG && me.name ? { name: me.name, hero: me.hero === 1 ? 1 : 0, fig: me.fig ?? (me.hero === 1 ? 0 : 1) } : null;
  } catch { return null; }
}
