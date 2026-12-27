/** Строки. Сюжет лежит в data/i18n/<язык>.json, интерфейс в data/i18n/<язык>/ui.json и главнее при совпадении. */
export type Lang = 'uk' | 'ru';
const files = import.meta.glob<Record<string, string>>(['../../../data/i18n/*.json', '../../../data/i18n/*/*.json'], { eager: true, import: 'default' });
const all: Record<Lang, Record<string, string>> = { uk: {}, ru: {} };
for (const p of Object.keys(files).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b)))
  for (const l of ['uk', 'ru'] as const) if (p.includes(`/i18n/${l}.json`) || p.includes(`/i18n/${l}/`)) Object.assign(all[l], files[p]);
let lang: Lang = 'uk';
const subs = new Set<() => void>();
export const getLang = () => lang;
export function setLang(l: Lang) { if (l === lang) return; lang = l; document.documentElement.lang = l; for (const f of subs) f(); }
export function onLang(f: () => void) { subs.add(f); return () => subs.delete(f); }
export function t(key: string, v?: Record<string, string | number>): string {
  const s = all[lang][key] ?? all.uk[key] ?? key;
  return v ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? '')) : s;
}
