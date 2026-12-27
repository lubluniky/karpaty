// Настоящая игра на пробной главе 90 (лес → тоннель 170–410 → снег): вагон, кабина и путь под горой, снимки out/cave/. Проверяет то, чего нет в главе 1.
//   tools/qa/gpu.sh cave --run 'node tools/qa/cave.mjs'        --only wagon,cab,shift
// shift: поезд идёт под горой, кадр за кадром вокруг сдвига начала координат. Кадры out/cave/shift-*.png должны отличаться от соседних одинаково, без вспышки.
import { cpSync, mkdirSync } from 'node:fs';
import { goto, launch, openFrozen, serve, stats } from './page.mjs';

const i = process.argv.indexOf('--only'), only = i < 0 ? null : process.argv[i + 1].split(','), page = 'index.html?auto=1&fake=1&spot=wagon&speed=12&n=0';
cpSync('dist', 'dist90', { recursive: true }); for (const f of ['assets/world/ch%.json', 'assets/world/ch%.bin', 'data/biomes/ch%.json']) cpSync(`dist90/${f.replace('%', 90)}`, `dist90/${f.replace('%', 1)}`);
mkdirSync('out/cave', { recursive: true });
const POINTS = {
  wagon: { page, at: { s: 300, v: 12, frame: 2, x: 0, z: -2.6, yaw: 0, pitch: -4, held: 4 } },
  'wagon-window': { page, at: { s: 300, v: 12, frame: 2, x: -0.2, z: 0.7, yaw: 90, held: 4 } },
  'wagon-forest': { page, at: { s: 110, v: 12, frame: 2, x: 0, z: -2.6, yaw: 0, pitch: -4, held: 4 } },
  cab: { page, at: { s: 260, v: 12, frame: 1, x: 0.55, z: -2.2, yaw: 0, pitch: -3 } },
  track: { page, at: { s: 300, frame: 0, near: 262, off: 1.4, yaw: 0, held: 2 } },
  shift: { page, at: { s: 215, v: 12, frame: 1, x: 0.55, z: -2.2, yaw: 0, pitch: -3 } },
};
const srv = await serve('dist90'), b = await launch();
await Promise.all(Object.entries(POINTS).filter(([n]) => !only || only.includes(n)).map(async ([n, q]) => {
  const p = await openFrozen(b, srv.url, q, { size: '1194x834', dpr: 1 }); await goto(p, q);
  if (n !== 'shift') { await p.screenshot({ path: `out/cave/${n}.png` }); console.log(n, JSON.stringify(await stats(p)), p.errors?.length ? p.errors.slice(0, 3) : ''); await p.close(); return; }
  const where = () => p.evaluate(() => { const e = globalThis.karpaty.engine, m = e.camera.matrixWorld.elements; return { o: e.origin.z, far: Math.abs(m[14]), s: globalThis.karpaty.net.state.train.s }; });
  let w = await where(), from = w.o, left = -1, shots = [];
  for (let k = 0; k < 900 && left; k++) {
    await p.evaluate(() => globalThis.karpatyStep(1)); const v = await where(); if (left < 0 && v.o !== from) { left = 5; console.log(`сдвиг на ${v.o - from} м у s=${v.s.toFixed(1)}, кадр ${k}`); }
    if (left > 0) left--; if (v.far > 63 || left >= 0) { const f = `out/cave/shift-${String(k).padStart(3, '0')}.png`; await p.screenshot({ path: f }); shots.push(k); }
  }
  console.log('shift: кадры', shots.join(' ')); await p.close();
}));
await b.close(); srv.close();
