/** Окно Safari: поворот, клавиатура, вырез. */
export interface View { width: number; height: number; portrait: boolean; /** Сколько снизу закрыла клавиатура, px. */ keyboard: number }

/** Зовёт сразу и при каждой перемене. Поворот Safari сообщает раньше, чем меняет размеры, поэтому перечитываем ещё раз. */
export function watchView(cb: (v: View) => void): () => void {
  const vv = window.visualViewport; let last = '', timer = 0;
  const read = () => {
    const width = innerWidth, height = innerHeight, hid = vv ? Math.round(height - vv.height * vv.scale) : 0, keyboard = hid > 120 ? hid : 0;
    // Клавиатура сдвигает страницу и после закрытия иногда забывает вернуть.
    if (!keyboard && (scrollX || scrollY)) scrollTo(0, 0);
    const v = { width, height, portrait: height > width, keyboard }, key = `${width} ${height} ${keyboard}`;
    if (key !== last) { last = key; cb(v); }
  };
  const again = () => { read(); clearTimeout(timer); timer = window.setTimeout(read, 350); };
  addEventListener('resize', again); vv?.addEventListener('resize', again); screen.orientation?.addEventListener('change', again); addEventListener('focusout', again); addEventListener('pageshow', again);
  read();
  return () => { clearTimeout(timer); removeEventListener('resize', again); vv?.removeEventListener('resize', again); screen.orientation?.removeEventListener('change', again); removeEventListener('focusout', again); removeEventListener('pageshow', again); };
}
