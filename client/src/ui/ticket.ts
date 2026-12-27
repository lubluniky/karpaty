/** Билет: рваный край, бумага, имя, пробитое компостером. */
import { el, svg } from './dom.ts';

// Точки 5×7: семь строк, каждая цифрой в счёте по 32.
const F: Record<string, string> = {
  А: 'ehhvhhh', Б: 'vgguhhu', В: 'uhhuhhu', Г: 'vgggggg', Ґ: '1vggggg', Д: '6aaaavh', Е: 'vgguggv', Є: 'ehgsghe', Ё: 'a0vgugv', Ж: 'lle4ell', З: 'eh161he', И: 'hhjlphh', Й: 'a4hjlph', І: 'e44444e', Ї: 'a0e444e', К: 'hikokih', Л: '799999h', М: 'hrllhhh', Н: 'hhhvhhh', О: 'ehhhhhe', П: 'vhhhhhh', Р: 'uhhuggg', С: 'ehggghe', Т: 'v444444', У: 'hhhf1he', Ф: '4ellle4', Х: 'hha4ahh', Ц: 'iiiiiv1', Ч: 'hhhf111', Ш: 'llllllv', Щ: 'lllllv1', Ь: 'ggguhhu', Ы: 'hhhpllp', Ъ: 'o88e99e', Э: 'eh171he', Ю: 'illtlli', Я: 'fhhf59h',
  D: 'uhhhhhu', F: 'vgguggg', G: 'ehgnhhf', J: '72222ic', L: 'ggggggv', N: 'hhpljhh', Q: 'ehhhlid', R: 'uhhukih', S: 'fgge11u', U: 'hhhhhhe', V: 'hhhhha4', W: 'hhhllla', Y: 'hha4444', Z: 'v1248gv',
  0: 'ehjlphe', 1: '4c4444e', 2: 'eh168gv', 3: 'eh161he', 4: '26aiv22', 5: 'vgu11he', 6: '68guhhe', 7: 'v124888', 8: 'ehhehhe', 9: 'ehhf12c', "'": '4480000', '-': '000e000', '.': '0000004',
};
const SAME: Record<string, string> = { A: 'А', B: 'В', C: 'С', E: 'Е', H: 'Н', I: 'І', K: 'К', M: 'М', O: 'О', P: 'Р', T: 'Т', X: 'Х', '’': "'", 'ʼ': "'", '`': "'" };
export const NAME_MAX = 12;
export function glyph(ch: string): string | undefined { const c = ch.toUpperCase(); return F[SAME[c] ?? c]; }
/** Только то, что компостер умеет пробить. */
export const cleanName = (s: string) => [...s].filter((c) => c === ' ' || glyph(c)).join('').replace(/\s+/g, ' ').replace(/^ /, '').slice(0, NAME_MAX);

export function punch(c: HTMLCanvasElement, name: string, caret: boolean) {
  const w = c.clientWidth, h = c.clientHeight, d = Math.min(devicePixelRatio || 1, 3);
  if (!w) return;
  if (c.width !== Math.round(w * d)) { c.width = Math.round(w * d); c.height = Math.round(h * d); }
  const g = c.getContext('2d')!; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
  const s = Math.min(w / (NAME_MAX * 6), h / 8), r = s * 0.40, y0 = (h - s * 6) / 2; let x = s * 0.6;
  const hole = (px: number, py: number) => {
    g.fillStyle = 'rgba(255,240,210,.55)'; g.beginPath(); g.arc(px + s * 0.07, py + s * 0.10, r, 0, 7); g.fill();
    g.fillStyle = '#0d0b0a'; g.beginPath(); g.arc(px, py, r, 0, 7); g.fill();
  };
  for (const ch of name) {
    const f = glyph(ch);
    if (f) for (let j = 0; j < 7; j++) { const row = parseInt(f[j]!, 32); for (let i = 0; i < 5; i++) if (row & (16 >> i)) hole(x + i * s, y0 + j * s); }
    x += s * 6;
  }
  if (caret && name.length < NAME_MAX) { g.fillStyle = 'rgba(158,43,32,.85)'; g.fillRect(x - s * 0.35, y0 - s * 0.6, Math.max(1.5, s * 0.34), s * 7.2); }
}

/** Рваный край: случайная, но всегда одинаковая ломаная. */
function tear(w: number, h: number, off = 0): string {
  let s = 41; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pts: string[] = []; let y = 0, x = w - 16;
  while (y < h) { pts.push(`${(x + off + (r() - 0.5) * 3.4).toFixed(1)} ${y.toFixed(1)}`); y += 2.2 + r() * 4.5; x += (r() - 0.5) * 8 + (w - 17 + Math.sin(y / 31) * 6 - x) * 0.22; }
  pts.push(`${(x + off).toFixed(1)} ${h}`);
  const R = 5, bite = (cy: number) => `L0 ${cy + 4}A4 4 0 0 0 0 ${cy - 4}`;
  return `M${R} 0L${pts.join('L')}L${R} ${h}Q0 ${h} 0 ${h - R}${[0.86, 0.72, 0.58, 0.44, 0.30, 0.16].map((k) => bite(h * k)).join('')}L0 ${R}Q0 0 ${R} 0Z`;
}
/** Бумага половины билета. Для правой половины рисунок зеркалится целиком. */
export function paper(): SVGSVGElement {
  const W = 420, H = 330; let waves = '';
  for (let i = 0; i < 26; i++) { const y = 8 + i * 12.6; let d = `M0 ${y}`; for (let x = 0; x <= W; x += 14) d += `Q${x + 3.5} ${y - 7 + 3 * Math.sin(i * 0.8 + x / 60)} ${x + 7} ${y}T${x + 14} ${y}`; waves += `<path d="${d}"/>`; }
  return svg(`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs>
<clipPath id="tk"><path d="${tear(W, H, -4)}"/></clipPath>
<filter id="pp" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".9 .55" numOctaves="3" seed="4" result="a"/><feColorMatrix in="a" values="0 0 0 0 .20  0 0 0 0 .13  0 0 0 0 .06  0 0 0 .62 -.20" result="g"/><feTurbulence type="fractalNoise" baseFrequency=".011 .017" numOctaves="4" seed="9" result="b"/><feColorMatrix in="b" values="0 0 0 0 .34  0 0 0 0 .21  0 0 0 0 .09  0 0 0 1.1 -.52" result="s"/><feMerge><feMergeNode in="s"/><feMergeNode in="g"/></feMerge></filter>
<linearGradient id="lt" x1="0" y1="0" x2="1" y2=".7"><stop offset="0" stop-color="#ffd9a0" stop-opacity=".40"/><stop offset=".5" stop-color="#c79a66" stop-opacity="0"/><stop offset="1" stop-color="#0c1016" stop-opacity=".30"/></linearGradient>
<linearGradient id="fd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-opacity="0"/><stop offset=".485" stop-opacity=".04"/><stop offset=".5" stop-opacity=".26"/><stop offset=".508" stop-color="#fff" stop-opacity=".20"/><stop offset=".53" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<path d="${tear(W, H)}" fill="#e6dcc6"/><g clip-path="url(#tk)"><rect width="${W}" height="${H}" fill="#cfc0a0"/><g fill="none" stroke="#8d4a3c" stroke-width=".7" opacity=".20">${waves}</g><rect x="0" y="0" width="${W}" height="42" fill="#7d2f27" opacity=".86"/><rect width="${W}" height="${H}" filter="url(#pp)"/><rect width="${W}" height="${H}" fill="url(#fd)"/></g><path d="${tear(W, H)}" fill="url(#lt)"/></svg>`, 'paper');
}
/** Целый лист для окон: та же бумага и красная шапка, края ровные. */
export function sheet(): SVGSVGElement {
  const W = 900, H = 560; let waves = '';
  for (let i = 0; i < 45; i++) { const y = 6 + i * 12.6; let d = `M0 ${y}`; for (let x = 0; x <= W; x += 14) d += `Q${x + 3.5} ${(y - 7 + 3 * Math.sin(i * 0.8 + x / 60)).toFixed(1)} ${x + 7} ${y}T${x + 14} ${y}`; waves += `<path d="${d}"/>`; }
  return svg(`<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><defs>
<filter id="wp" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="3" seed="7" result="a"/><feColorMatrix in="a" values="0 0 0 0 .20  0 0 0 0 .13  0 0 0 0 .06  0 0 0 .55 -.19" result="g"/><feTurbulence type="fractalNoise" baseFrequency=".006 .009" numOctaves="4" seed="23" result="b"/><feColorMatrix in="b" values="0 0 0 0 .34  0 0 0 0 .21  0 0 0 0 .09  0 0 0 1 -.50" result="s"/><feMerge><feMergeNode in="s"/><feMergeNode in="g"/></feMerge></filter>
<radialGradient id="wl" cx=".28" cy=".1" r="1.05"><stop offset="0" stop-color="#ffdca8" stop-opacity=".34"/><stop offset=".45" stop-color="#b98d5c" stop-opacity="0"/><stop offset="1" stop-color="#0c1016" stop-opacity=".50"/></radialGradient>
<linearGradient id="wf"><stop offset="0" stop-opacity="0"/><stop offset=".487" stop-opacity=".03"/><stop offset=".5" stop-opacity=".20"/><stop offset=".505" stop-color="#fff" stop-opacity=".16"/><stop offset=".53" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>
<rect width="${W}" height="${H}" fill="#cfc0a0"/><g fill="none" stroke="#8d4a3c" stroke-width=".7" opacity=".15">${waves}</g><rect width="${W}" height="${H}" filter="url(#wp)"/><rect width="${W}" height="${H}" fill="url(#wf)"/><rect width="${W}" height="${H}" fill="url(#wl)"/></svg>`, 'paper');
}
/** Куртка, лежащая ровно: одна форма, цвет ткани свой. */
export function jacket(k: 0 | 1): SVGSVGElement {
  const [a, b, c, d] = k ? ['#4a6d96', '#2c4767', '#182a40', '#7f9dbf'] : ['#d09a35', '#a06e1b', '#5e3d0d', '#ecc478'];
  return svg(`<svg viewBox="0 0 100 92" aria-hidden="true"><defs><linearGradient id="j${k}" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
<path d="M33 9 15 19C9 23 7 30 5 40L1 69c0 4 11 6 14 3l7-25v40c8 4 48 4 56 0V47l7 25c3 3 14 1 14-3l-4-29c-2-10-4-17-10-21L67 9Z" fill="url(#j${k})" stroke="${c}" stroke-width="1.4"/>
<path d="M22 47c1-8 1-13-1-19M78 47c-1-8-1-13 1-19" fill="none" stroke="${c}" stroke-width="1.6"/>
<path d="M33 9c2 9 9 15 17 17C58 24 65 18 67 9c-5-5-29-5-34 0Z" fill="${c}"/><path d="M33 9c-3 5-3 10-1 15 6 5 12 6 18 2-9-3-15-9-17-17ZM67 9c3 5 3 10 1 15-6 5-12 6-18 2 9-3 15-9 17-17Z" fill="${b}" stroke="${c}" stroke-width="1.200"/>
<path d="M50 26v63" stroke="${c}" stroke-width="2.600"/><path d="M50 27v61" stroke="${d}" stroke-width=".9" stroke-dasharray="1.300 1.700"/>
<path d="M28 35h15v3H28zM57 35h15v3H57z" fill="${c}" opacity=".75"/><path d="m27 74 13-10M73 74 60 64" stroke="${c}" stroke-width="2"/><path d="M22 82c10 3 46 3 56 0" fill="none" stroke="${c}" stroke-width="1.300"/>
<path d="M17 24c-5 6-7 14-9 25M37 40c-2 12-2 24 0 38M64 44c1 11 1 21-1 33" fill="none" stroke="${d}" stroke-width="1.300" opacity=".32"/></svg>`, 'jacket');
}
/** Фигура: знак, какие висят на дверях в вагонах. 0 мужская, 1 женская, как fig в протоколе. */
export const person = (k: 0 | 1): SVGSVGElement => svg(`<svg viewBox="0 0 40 60" aria-hidden="true"><circle cx="20" cy="8" r="6.200"/>${k ? '<path d="M14.500 17h11c2 0 3 1 3.600 2.800l5 14.200-3.600 1.400-4.600-11L31 43h-5.500v14h-4.300V43h-2.400v14h-4.300V43H9l5.100-18.600-4.600 11L5.900 34l5-14.200C11.500 18 12.500 17 14.500 17Z"/>' : '<path d="M13 17h14c3 0 5 2 5 5v16h-4V24h-1v33h-5.600V39h-2.800v18H13V24h-1v14H8V22c0-3 2-5 5-5Z"/>'}</svg>`, 'person');
/** Пустая половина билета: дальше её заполняет экран. */
export function half(parent: Element): { root: HTMLDivElement; body: HTMLDivElement } {
  const root = el('div', 'ticket', parent); root.append(paper()); return { root, body: el('div', 'tk', root) };
}
