/** Мелочи для DOM: элемент одной строкой и запись только тогда, когда значение другое. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', parent?: Element, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent?.append(e);
  return e;
}
export function svg(markup: string, cls = ''): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  const s = t.content.firstElementChild as SVGSVGElement;
  if (cls) s.setAttribute('class', cls);
  return s;
}
/** Строка, которая пишет в DOM только при смене. */
export class Txt {
  private last = '';
  constructor(readonly e: Element) {}
  /** Правда, если строка новая. */
  set(v: string): boolean { if (v === this.last) return false; this.last = v; this.e.textContent = v; return true; }
}
/** Класс-переключатель без лишних записей. */
export class Flag {
  private last = false;
  constructor(readonly e: Element, readonly cls: string) {}
  get on() { return this.last; }
  set(v: boolean) { if (v !== this.last) { this.last = v; this.e.classList.toggle(this.cls, v); } }
}
/** Число в CSS-переменной, с шагом: мелкая дрожь до DOM не доходит. */
export class Num {
  private last = NaN;
  constructor(readonly e: HTMLElement | SVGElement, readonly name: string, readonly step = 0.02, readonly unit = '') {}
  set(v: number) {
    const q = Math.round(v / this.step) * this.step;
    if (q !== this.last) { this.last = q; this.e.style.setProperty(this.name, +q.toFixed(4) + this.unit); }
  }
}
