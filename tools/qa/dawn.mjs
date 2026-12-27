// Рассвет главы 5: скачок на число даёт ту же картину, что и проигрывание; битых точек нет; кадр не белый.
//   bash tools/qa/gpu.sh имя --run 'node tools/qa/dawn.mjs --shots'   (--only seat,jump — часть проверки)
import { mkdirSync } from 'node:fs';
import { goto, launch, openFrozen, serve } from './page.mjs';
const pick = process.argv[process.argv.indexOf('--only') + 1], only = process.argv.includes('--only') ? pick.split(',') : null, shots = process.argv.includes('--shots'), srv = await serve(), b = await launch(); let bad = 0; mkdirSync('out', { recursive: true });
const P = {
  sit: { in: 2, x: -0.35, z: 0.45, yaw: -70, pitch: 3, low: 0.75 },
  seat: { in: 2, x: 0.3, z: 1.2, yaw: -75, pitch: 0 }, table: { in: 2, x: 0.75, z: 2.6, yaw: -110, pitch: -12 }, aisle: { in: 2, x: 0, z: -2.6, yaw: 0, pitch: -4 }, mate: { in: 2, x: -0.1, z: 0.3, yaw: 8, pitch: -4 },
  valley: { near: -2, off: -5, yaw: -80, pitch: 3 }, back: { near: 6, off: -9, yaw: 100, pitch: 4 }, station: { s: 2540, near: -22, off: -6, yaw: -30, pitch: 2 }, ride: { in: 2, x: 0.3, z: 1.2, yaw: -75, pitch: 0, v: 13 }, driver: { in: 1, x: 0.62, z: -1.86, yaw: -5, pitch: 0, v: 13 },
};
const set = (p, k) => p.evaluate((k) => { for (const e of globalThis.karpaty.net.state.entities.values()) if (e.typeName === 'dawn') e.state = k; }, k);
const state = (p) => p.evaluate(() => { const z = globalThis.karpaty, m = z.engine.mood, d = z.game.dawn, l = d.sun, sk = z.world.sky; return JSON.stringify([d.now, z.engine.night, m.ambient, m.moonPower, m.exposure, m.moon.getHex(), sk.dawn, Math.round(l.intensity / 50), z.engine.scene.children.filter((o) => o.isDirectionalLight).map((o) => [o.position.toArray().map(Math.round), +o.intensity.toFixed(3)])]); });
const pixels = async (p, file) => { // доли чёрных и белых точек готового кадра
  const s = (await p.screenshot(file ? { path: file } : {})).toString('base64'); // один снимок на кадр: без нового кадра второй бывает пустым
  return p.evaluate(async (s) => { const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); const d = c.getImageData(0, 0, i.width, i.height).data; let w = 0, k = 0, sum = 0; for (let j = 0; j < d.length; j += 4) { const m = Math.min(d[j], d[j + 1], d[j + 2]), M = Math.max(d[j], d[j + 1], d[j + 2]); if (m > 245) w++; if (M < 2) k++; sum += M; } const n = d.length / 4; return { white: +(100 * w / n).toFixed(2), black: +(100 * k / n).toFixed(2), mean: Math.round(sum / n) }; }, s);
};
const jobs = [...Object.entries(P).filter(([n]) => !only || only.includes(n)).map(([n, q]) => async () => {
  const p = await openFrozen(b, srv.url, { page: 'index.html?auto=1&fake=1&calm=1&n=0&spot=wagon&ch=5&dawn=0' }), S = q.s ?? 1350, line = [];
  for (const k of [0, 45, 75, 100]) {
    await set(p, k); await goto(p, { at: { s: S, v: q.v ?? 0, frame: q.in ?? 0, x: q.x, z: q.z, near: S + (q.near ?? 0), off: q.off, yaw: q.yaw, pitch: q.pitch, held: 0 } }, 40);
    if (q.low) await p.evaluate((l) => { Object.defineProperty(globalThis.karpaty.game.hero, 'crouch', { get: () => l, set() {}, configurable: true }); globalThis.karpatyStep(12); }, q.low); // сидя: стоя глаза на уровне верха окна
    const c = await pixels(p, shots && `out/dawn-${n}-${String(k).padStart(3, '0')}.png`); line.push(`${k}: бел ${c.white} чёрн ${c.black} ср ${c.mean}`); if (c.white > 2 || c.black > 0.02) bad++;
  }
  console.log(n.padEnd(8), line.join(' | ')); for (const e of new Set(p.errors.filter((e) => !e.includes('/data/biomes/ch5.json')))) { bad++; console.error('консоль', e.slice(0, 300)); } await p.close();
}), ...(!only || only.includes('jump') ? [async () => {
  const open = () => openFrozen(b, srv.url, { page: 'index.html?auto=1&fake=1&calm=1&n=0&spot=wagon&ch=5&dawn=0' }), at = { at: { s: 1350, v: 0, frame: 2, x: 0.3, z: 1.2, yaw: -75, held: 0 } }, a = await open(), c = await open(), times = [];
  await goto(a, at, 10); await goto(c, at, 10);
  for (let k = 1; k <= 100; k++) { await set(a, k); if (k < 30 || k > 44) { await a.evaluate(() => globalThis.karpatyStep(3)); continue; } // по одному кадру только там, где луна сменяется солнцем
    for (let i = 0; i < 6; i++) { const t = performance.now(); await a.evaluate(() => globalThis.karpatyStep(1)); times.push(performance.now() - t); } }
  await a.evaluate(() => globalThis.karpatyStep(240)); await set(c, 100); await c.evaluate(() => globalThis.karpatyStep(1)); const x = await state(a), y = await state(c), same = x === y; if (!same) bad++;
  console.log('скачок за один кадр = проигрыванию:', same ? 'да' : `НЕТ\n${x}\n${y}`, '| шаг кадра при проигрывании, мс: середина', times.toSorted((x, y) => x - y)[45].toFixed(1), 'худший', Math.max(...times).toFixed(1), 'на', Math.floor(times.indexOf(Math.max(...times)) / 6) + 30);
}] : [])];
// По три страницы: карта общая.
await Promise.all([0, 1, 2].map(async () => { for (let f; (f = jobs.shift()); ) await f(); }));
await b.close(); srv.close(); console.log(bad ? `ПЛОХО: ${bad}` : 'ХОРОШО'); process.exit(bad ? 1 : 0);
