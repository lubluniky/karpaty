// Лампа вагона в движении: гаснет, загорается, мигает одна из двух. Кадр за кадром по 1/60 с, яркость по клеткам 16×10.
//   node tools/qa/lampmove.mjs [--ch 1] [--size 912x420] [--out out/lamp] [--dist чужая/dist] [--view посреди]
// Скачок — вспышка: клетка ярче обоих концов (было и стало) больше чем на 4 % шкалы. Провал — темнее обоих концов, потом назад: место погасшей лампы через полсекунды занимает другой свет (engine/lights.ts, FADE); так было и до двух ламп, печатаем, но красным не считаем. Рывок — за один кадр ушло больше 45 % всей перемены. Поезд стоит, контроль без перемен меряет шум самой картины.
// Код 1: скачок, рывок, лампа ничего не поменяла, картинка пустая. Мигание не судим, только показываем: его размах, число вспышек и самый резкий кадр. Лист out/lamp/*.png по 12 кадров.
import { mkdirSync, writeFileSync } from 'node:fs';
import { goto, launch, openFrozen, serve } from './page.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, out = arg('out', 'out/lamp'), ch = arg('ch', '1'), bad = []; mkdirSync(out, { recursive: true });
const at = (x, z, yaw, pitch = 0) => ({ s: 900, v: 0, frame: 2, x, z, yaw, pitch, held: 0 }), VIEW = { 'от передней двери': at(0, 3.7, 180, -4), 'от задней двери': at(0, -3.9, 0, -4), 'посреди вагона': at(0, 0, 0, 8) };
// было → стало: [передняя, задняя], 1 горит, 0 погасла, 33 горит и мигает
const CASES = { 'без перемен': [[1, 1], [1, 1]], 'гаснет передняя': [[1, 1], [0, 1]], 'гаснет задняя': [[1, 1], [1, 0]], 'загорается передняя': [[0, 1], [1, 1]], 'гаснет вторая': [[0, 1], [0, 0]], 'загорается первая': [[0, 0], [1, 0]], 'мигает передняя': [[1, 1], [33, 1]], 'мигает задняя': [[1, 1], [1, 33]] };
const srv = await serve(arg('dist')), b = await launch(), page = `index.html?auto=1&fake=1&spot=wagon&speed=0&n=0&calm=1&ch=${ch}&weather=1`, p = await openFrozen(b, srv.url, { page }, { size: arg('size', '912x420') });
const run = (from, to, n) => p.evaluate(([from, to, n]) => {
  const set = (c) => { for (const e of globalThis.karpaty.net.state.entities.values()) if (e.typeName === 'lamp' && e.frame === 2) e.state = c[e.z > 0 ? 0 : 1]; }, view = document.getElementById('view'), W = 16, H = 10, c = Object.assign(document.createElement('canvas'), { width: W * 8, height: H * 8 }), g = c.getContext('2d', { willReadFrequently: true }), film = Object.assign(document.createElement('canvas'), { width: 1200, height: Math.round(400 * view.height / view.width) * 4 }), fg = film.getContext('2d');
  const grab = () => { g.drawImage(view, 0, 0, W * 8, H * 8); const d = g.getImageData(0, 0, W * 8, H * 8).data, r = new Array(W * H).fill(0); for (let y = 0; y < H * 8; y++) for (let x = 0; x < W * 8; x++) { const i = (y * W * 8 + x) * 4; r[(y >> 3) * W + (x >> 3)] += (d[i] * 0.2126 + d[i + 1] * 0.7152 + d[i + 2] * 0.0722) / 64; } return r; };
  set(from); globalThis.karpatyStep(150); const rows = [grab()]; set(to); const pick = [0, 1, 2, 3, 4, 6, 8, 12, 16, 24, 40, n - 1], fh = film.height / 4;
  for (let i = 0; i < n; i++) { globalThis.karpatyStep(1); rows.push(grab()); const k = pick.indexOf(i); if (k >= 0) fg.drawImage(view, (k % 3) * 400, Math.floor(k / 3) * fh, 400, fh); }
  return { rows, film: film.toDataURL('image/png') };
}, [from, to, n]);
const lamps = await p.evaluate(() => [...globalThis.karpaty.net.state.entities.values()].filter((e) => e.typeName === 'lamp' && e.frame === 2).map((e) => [e.z, e.state])); console.log('лампы вагона:', JSON.stringify(lamps)); if (lamps.length !== 2) bad.push(`ламп в вагоне ${lamps.length}, а не две`);
for (const [v, w] of Object.entries(VIEW)) {
  if (!v.includes(arg('view', ''))) continue;
  await goto(p, { page, at: w }, 30); let noise = 0;
  for (const [name, [from, to]] of Object.entries(CASES)) {
    const blink = to.includes(33), n = blink ? 240 : 90, r = await run(from, to, n), R = r.rows, C = R[0].length, mean = (q) => q.reduce((a, b) => a + b, 0) / C, m = R.map(mean); let spike = 0, sAt = 0, jerk = 0, jAt = 0, amp = 0, cell = 0, dent = 0, dAt = 0, pit = 0;
    for (let i = 0; i < C; i++) { const a = R[0][i], z = R[n][i], hi = Math.max(a, z), lo = Math.min(a, z); amp = Math.max(amp, hi - lo); for (let k = 1; k <= n; k++) { if (lo - R[k][i] > dent) { dent = lo - R[k][i]; dAt = k; pit = i; } const q = R[k][i] - hi; if (q > spike) { spike = q; sAt = k; cell = i; } const d = Math.abs(R[k][i] - R[k - 1][i]); if (d > jerk) { jerk = d; jAt = k; } } }
    writeFileSync(`${out}/${v}-${name}.png`.replaceAll(' ', '-'), Buffer.from(r.film.split(',')[1], 'base64')); if (Math.max(...R[0]) < 4) bad.push(`${v}, ${name}: картинка пустая`);
    if (name === 'без перемен') { noise = Math.max(spike, dent, jerk); console.log(`${v}: шум картины ${noise.toFixed(1)} из 255, яркость ${m[0].toFixed(1)}`); continue; }
    if (blink) { let turns = 0, dir = 0, jump = 0; for (let k = 1; k <= n; k++) { const d = m[k] - m[k - 1]; jump = Math.max(jump, Math.abs(d)); const s = Math.abs(d) < 0.15 ? dir : Math.sign(d); if (dir && s !== dir) turns++; dir = s; } console.log(`${v}, ${name}: за 4 с средняя яркость ${Math.min(...m).toFixed(1)}–${Math.max(...m).toFixed(1)}, поворотов ${turns}, самый резкий кадр ${jump.toFixed(1)}`); if (Math.max(...m) - Math.min(...m) < 0.3) bad.push(`${v}, ${name}: не мигает`); continue; }
    const t90 = m.findIndex((q) => Math.abs(q - m[0]) >= 0.9 * Math.abs(m[n] - m[0])); console.log(`${v}, ${name}: средняя ${m[0].toFixed(1)} → ${m[n].toFixed(1)}, девять десятых за ${(t90 / 60 * 1000).toFixed(0)} мс; вспышка ${spike.toFixed(1)} на кадре ${sAt}${spike > 10 ? ` (клетка ${cell % 16},${cell >> 4}: ${[0, 8, 16, 20, 24, 28, 32, 40, 60, n].map((k) => `${k}:${R[k][cell].toFixed(0)}`).join(' ')})` : ''}${dent > 10 ? `; провал ${dent.toFixed(1)} на кадре ${dAt}: ${R[0][pit].toFixed(0)} → ${R[dAt][pit].toFixed(0)} → ${R[n][pit].toFixed(0)}` : ''}; самый резкий кадр ${jerk.toFixed(1)} из ${amp.toFixed(1)} (кадр ${jAt})`);
    if (spike > Math.max(10, noise * 2)) bad.push(`${v}, ${name}: вспышка ${spike.toFixed(1)} на кадре ${sAt}`); if (amp < Math.max(3, noise)) bad.push(`${v}, ${name}: ничего не поменялось`); else if (jerk > amp * 0.45 && jerk > noise * 2) bad.push(`${v}, ${name}: рывок ${jerk.toFixed(1)} из ${amp.toFixed(1)} на кадре ${jAt}`);
  }
}
bad.push(...new Set(p.errors)); await b.close(); srv.close(); if (bad.length) { console.log(`Беды: ${bad.length}\n${bad.join('\n')}`); process.exit(1); } console.log('лампы без скачков'); process.exit(0);
