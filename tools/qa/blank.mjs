// Пустой снимок: на экране одни надписи, а мира нет (потеряна карта, погас холст). Сервер об этом не знает, поэтому проход без этой проверки остаётся зелёным.
// Берём середину экрана без надписей. На живом кадре всегда зерно плёнки, и PNG от него тяжёлый; ровный цвет сжимается почти в ноль.
//   const w = await blank(page); if (w) … — w словами говорит, что не так; null — картинка есть.
const thin = async (p) => {
  const { width, height } = p.viewportSize(), clip = { x: Math.round(width * 0.3), y: Math.round(height * 0.3), width: Math.round(width * 0.14), height: Math.round(height * 0.18) };
  return (await p.screenshot({ clip, timeout: 60000 })).length / (clip.width * clip.height);
};
/** Темнота после падения и смена главы проходят сами: ждём до ms, и только потом ругаемся. */
export async function blank(p, ms = 4000) {
  let k = 0; for (const end = Date.now() + ms; ;) { k = await thin(p); if (k >= LEAST) return null; if (Date.now() > end) break; await new Promise((r) => setTimeout(r, 400)); }
  const g = await p.evaluate(() => { const e = globalThis.karpaty?.engine, c = globalThis.cardLog; return e ? `карта потеряна: ${e.renderer.getContext().isContextLost()}, движок ждёт карту: ${e.lost}, потерь ${c?.lost ?? '?'}, возвратов ${c?.back ?? '?'}, вызовов ${e.stats.calls}` : 'игры нет'; }).catch((x) => String(x));
  return `мира на экране нет (${k.toFixed(3)} байта на точку, живой кадр от ${LEAST}); ${g}`;
}
export const LEAST = 0.15;
/** До загрузки страницы: считать, сколько раз карту отняли и вернули. */
export const watchCard = (p) => p.addInitScript(() => { const c = globalThis.cardLog = { lost: 0, back: 0, at: [] }; for (const [n, k] of [['webglcontextlost', 'lost'], ['webglcontextrestored', 'back']]) addEventListener(n, () => { c[k]++; c.at.push([k, Math.round(performance.now())]); }, true); });
