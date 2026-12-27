// Вещи мира главы 1 (поленницы, уголь, ящики, чемоданы): кадры без них и с ними, вызовы, треугольники и видеопамять.
//   tools/qa/gpu.sh things --run 'node tools/qa/things.mjs'      снимки в out/things/
import { mkdirSync } from 'node:fs';
import { goto, launch, openFrozen, serve, stats } from './page.mjs';

const AT = { чемоданы: { s: 100, frame: 0, held: 2, near: 57, off: -3, yaw: -9, pitch: -12 }, у_поезда: { s: 100, frame: 0, held: 2, near: 66, off: 3, yaw: 25, pitch: -18 }, поленница: { s: 100, frame: 0, held: 2, near: 97, off: -23.5, yaw: -80, pitch: -12 }, ящики: { s: 100, frame: 0, held: 2, near: 157.5, off: 4.6, yaw: 12, pitch: -18 }, уголь: { s: 930, frame: 0, held: 2, near: 978.5, off: 6.2, yaw: 14, pitch: -16 } };
const SIZE = { ipad: { size: '1194x834', dpr: 2 }, iphone: { size: '912x420', dpr: 2, touch: true } }, out = 'out/things'; mkdirSync(out, { recursive: true });
const srv = await serve(), b = await launch({ gpu: true }), start = 'index.html?auto=1&fake=1&spot=wagon&n=0'; let red = 0;
await Promise.all(Object.entries(SIZE).map(async ([dev, o]) => {
  const open = async (bare) => { const c = await b.newContext({ viewport: { width: +o.size.split('x')[0], height: +o.size.split('x')[1] }, deviceScaleFactor: o.dpr, hasTouch: !!o.touch, isMobile: !!o.touch }); if (bare) await c.route(/props\/(suitcase|logpile|coalheap|crate)[-\w]*\.json/, (r) => r.fulfill({ status: 404, body: '' })); return openFrozen({ karpaty: { [`${o.size}@${o.dpr}${!!o.touch}`]: c } }, srv.url, { page: start }, o); };
  const [was, now] = await Promise.all([open(true), open(false)]);
  for (const [n, at] of Object.entries(AT)) {
    await Promise.all([was, now].map((p) => goto(p, { at }))); const [x, y] = await Promise.all([was, now].map(stats)); await was.screenshot({ path: `${out}/${n}-${dev}-было.jpg`, quality: 85 }); await now.screenshot({ path: `${out}/${n}-${dev}.jpg`, quality: 85 });
    console.log(`${dev} ${n}: вызовы ${x.calls} → ${y.calls}, треугольники ${x.tris} → ${y.tris}, видеопамять ${x.mb} → ${y.mb} МБ`); if (y.calls - x.calls > 2 || y.tris - x.tris > 15000) red = 1;
  }
  // Начатая куча: осталось полтора-два удара.
  await now.evaluate(() => { const w = globalThis.karpaty.world, d = w.data; for (let i = 0; i < d.count; i++) if (['logpile', 'coalheap'].includes(d.types[d.type[i]])) w.setObject(i, 0, d.hp[i] >> 1); }); for (const k of ['поленница', 'уголь']) { await goto(now, { at: AT[k] }); await now.screenshot({ path: `${out}/${k}-${dev}-начато.jpg`, quality: 85 }); }
  // Открытые и собранные: чемоданы ложатся набок, куча исчезает.
  const n = await now.evaluate(() => { const w = globalThis.karpaty.world, d = w.data; let n = 0; for (let i = 0; i < d.count; i++) if (['suitcase', 'crate', 'logpile', 'coalheap'].includes(d.types[d.type[i]])) { w.setObject(i, 1, 0); n++; } return n; });
  for (const k of ['чемоданы', 'поленница', 'ящики']) { await goto(now, { at: AT[k] }); await now.screenshot({ path: `${out}/${k}-${dev}-взято.jpg`, quality: 85 }); }
  console.log(`${dev}: взято ${n}`); for (const e of now.errors) { red = 1; console.log('консоль:', e); }
}));
await b.close(); srv.close(); process.exit(red);
