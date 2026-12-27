// Двор станции в главе 2: самый тяжёлый поворот головы в каждой точке, кто его рисует и что рисуется зря. Настоящая игра без сервера, время стоит, ворота и лебёдка на местах.
//   tools/qa/gpu.sh yard --run 'node tools/qa/yard.mjs'          --only ворота,двор   --size 912x420 --dpr 1.75   --who (раскладка по хозяевам)   --pop (щелчок на границах ступеней; с --same обе стороны одинаковы, это шум замера; --only house1,yard)   --crowd 8 (и безбилетники в кадре; с --calls каждый вызов и сколько точек от него зависит)   --list (каждый вызов)   --hide 2000 (прячем по одному всё тяжелее 2000 треугольников и считаем точки)
//   … yard.mjs --shots out/do          снимки с закреплённых мест; два запуска дают один кадр, поэтому «до» и «после» сверяются точка в точку: --diff out/do,out/posle
// Код 1: вышли за потолок GAME.md или ошибка в консоли.
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { goto, heavy, launch, openFrozen, serve, stats } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, has = (n) => args.includes(`--${n}`);
const size = flag('size', '1194x834'), dpr = Number(flag('dpr', '1')), only = flag('only')?.split(','), N = flag('n', '3'), page = `index.html?auto=1&fake=1&spot=wagon&speed=0&n=${N}&rain=1&ch=${flag('chapter', '2')}`;
/** yaw — поворот для снимка, top — второй снимок, туда, где тяжелее всего; самый тяжёлый поворот ищем по кругу. */
export const YARD = {
  вход: { s: 150, near: 128, off: 6, yaw: 14, top: 330 }, 'вид на поезд': { s: 150, point: 'train_view', yaw: -135, top: 240 }, 'вид на номер': { s: 150, point: 'train_view', yaw: 15, top: 240 }, 'к воротам': { s: 150, near: 184, off: 1.5, yaw: 3, top: 150 }, кабина: { s: 150, frame: 1, x: 0.55, z: -2.2, yaw: 0, top: 0, pitch: -3 }, 'кабина в пути': { s: 2540, v: 12, frame: 1, x: 0.55, z: -2.2, yaw: 0, top: 330, pitch: -3 },
  вывеска: { s: 150, near: 130, off: 5, yaw: 20, top: 330 }, платформа: { s: 150, near: 152, off: 3, yaw: 30, top: 0 }, столовая: { s: 150, near: 149, off: 14, yaw: 0, top: 240 }, 'в столовой': { s: 150, near: 155, off: 14.2, yaw: 0, top: 210 }, 'за столовой': { s: 150, near: 169.5, off: 14, yaw: 40, top: 210 },
  'у сарая': { s: 150, near: 186, off: 7.5, yaw: 90, top: 180 }, 'в сарае': { s: 150, near: 186, off: 15, yaw: 90, top: 210 }, штабели: { s: 150, near: 189.5, off: 32.5, yaw: 200, top: 240 }, 'у лебёдки': { s: 150, near: 197.5, off: 4.5, yaw: 180, top: 150 }, ворота: { s: 150, near: 198.5, off: 0, yaw: 180, top: 150 },
  'за воротами': { s: 150, near: 206.5, off: 1.2, yaw: 180, top: 150 }, 'поезд вышел': { s: 235, near: 206.5, off: 3, yaw: 180, top: 150 }, пилорама: { s: 150, near: 173, off: 22, yaw: 60, top: 240 }, 'за путями': { s: 150, near: 158, off: -18, yaw: 120, top: 90 },
};
/** Глава 1 (--chapter 1): место стоянки, четыре постройки и вещи у насыпи. */
const FIRST = {
  стоянка: { s: 100, near: 95, off: 12, yaw: -35, top: 145 }, кабина: { s: 100, frame: 1, x: 0.55, z: -2.2, yaw: 0, top: 180, pitch: -3 }, 'кабина в пути': { s: 1300, v: 12, frame: 1, x: 0.55, z: -2.2, yaw: 0, top: 180, pitch: -3 }, вагон: { s: 100, frame: 2, x: 0, z: 3, yaw: 180, top: 0 },
  платформа: { s: 100, near: 143, off: 6, yaw: 0, top: 180 }, водокачка: { s: 100, near: 117, off: 6, yaw: 0, top: 180 }, хата: { s: 100, near: 92, off: 19, yaw: 90, top: 270 }, 'у хаты': { s: 100, near: 99, off: 27, yaw: 150, top: 240 }, бурелом: { s: 1480, near: 1491, off: 4, yaw: 0, top: 180 },
  'вплотную к вагону': { s: 100, near: 88, off: 2.6, yaw: 270, top: 225 }, чемоданы: { s: 100, near: 57, off: -3, yaw: -9, top: 171 }, поленница: { s: 100, near: 97, off: -20, yaw: 270, top: 90 }, 'у вагона': { s: 100, near: 88, off: 3, yaw: 180, top: 0 },
};
const chapter = flag('chapter', '2'), SPOTS = chapter === '1' ? FIRST : YARD;
const names = Object.keys(SPOTS).filter((n) => !only || only.includes(n)), bad = [], rows = {};

if (has('diff')) { // точки, где хоть один цвет ушёл больше чем на 8 и на 24 из 255; худшие пары рядом, с увеличенным местом, где отличий больше всего — в <вторая папка>-pary.jpg
  const [a, b] = flag('diff').split(','), br = await launch(), list = readdirSync(a).filter((f) => f.endsWith('.png') && existsSync(join(b, f))), uri = (d, f) => `data:image/png;base64,${readFileSync(join(d, f)).toString('base64')}`, got = [];
  await Promise.all([0, 1, 2, 3].map(async (k) => { const p = await br.newPage(); for (const f of list.filter((_, i) => i % 4 === k)) got.push([f, ...await p.evaluate(async (l) => { const d = []; let w, h; for (const u of l) { const i = new Image(); i.src = u; await i.decode(); const c = document.createElement('canvas'); w = c.width = i.width; h = c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); d.push(g.getImageData(0, 0, w, h).data); } let n = 0, m = 0; const C = 40, W = Math.ceil(w / C), at = new Uint32Array(W * Math.ceil(h / C)); for (let i = 0; i < d[0].length; i += 4) { const q = Math.max(Math.abs(d[0][i] - d[1][i]), Math.abs(d[0][i + 1] - d[1][i + 1]), Math.abs(d[0][i + 2] - d[1][i + 2])); if (q > 8) { n++; at[Math.floor(Math.floor(i / 4 / w) / C) * W + Math.floor((i / 4 % w) / C)]++; } if (q > 24) m++; } const t = at.indexOf(Math.max(...at)); return [n, m, w * h, (t % W + 0.5) * C, (Math.floor(t / W) + 0.5) * C, w, h]; }, [uri(a, f), uri(b, f)])]); }));
  got.sort((x, y) => y[1] / y[3] - x[1] / x[3]); for (const [f, n, m, all] of got) console.log(`${f.padEnd(34)} другие точки ${n} (${(100 * n / all).toFixed(3)} %), заметно другие ${m} (${(100 * m / all).toFixed(3)} %)`);
  const p = await br.newPage({ viewport: { width: 1600, height: 900 } }), crop = (d, f, x, y, w) => `<div style="width:260px;height:260px;background:url(${uri(d, f)}) ${130 - x * 4}px ${130 - y * 4}px / ${w * 4}px auto;image-rendering:pixelated"></div>`;
  await p.setContent(`<style>body{margin:0;background:#111;color:#ddd;font:13px system-ui}section{display:flex;gap:4px;margin-bottom:6px}img{height:260px}</style>${got.slice(0, Number(flag('worst', '6'))).map(([f, n, , , x, y, w]) => `${f}: ${n} точек, до и после, справа место с самыми частыми отличиями, вчетверо крупнее<section><img src="${uri(a, f)}"><img src="${uri(b, f)}">${crop(a, f, x, y, w)}${crop(b, f, x, y, w)}</section>`).join('')}`); await p.screenshot({ path: `${b}-pary.jpg`, fullPage: true, quality: 90 });
  await br.close(); process.exit(0);
}

// Границы ступеней построек в сборке — просто числа: в копии выносим их наружу, остальное — ссылки на dist.
const root = resolve(flag('dist', 'dist')), two = resolve(`dist2-${process.pid}`); mkdirSync(two); let turned = 0;
const mirror = (from, to) => { for (const e of readdirSync(from, { withFileTypes: true })) { const a = join(from, e.name), b = join(to, e.name); if (e.isDirectory() && e.name !== 'assets') { mkdirSync(b); mirror(a, b); } else if (e.isDirectory()) { mkdirSync(b); for (const q of readdirSync(a)) if (q.endsWith('.js')) copy(join(a, q), join(b, q)); else symlinkSync(join(a, q), join(b, q)); } else if (e.name.endsWith('.js')) copy(a, b); else symlinkSync(a, b); } };
const copy = (a, b) => { const t = readFileSync(a, 'utf8'), q = t.replace('[10,22,40,60]', '(globalThis.karpatyFine??=[10,22,40,60])'); /* границы ступеней построек, для --pop */ if (q !== t) turned++; writeFileSync(b, q); };
mirror(root, two); if (!turned) { rmSync(two, { recursive: true }); console.error('не нашёл в сборке границ ступеней построек'); process.exit(2); }

const srv = await serve(two), shots = flag('shots'); if (shots) mkdirSync(shots, { recursive: true });
/** Ворота и лебёдка: на сервере их ставит глава. */
const props = (p) => p.evaluate((want) => {
  const got = globalThis.karpaty.net.state.chapter; if (got !== want) throw new Error(`открылась глава ${got}, а нужна ${want}`);
  const z = globalThis.karpaty, s = z.net.state, seed = [...s.entities.values()][0], w = z.world; let id = 910000;
  for (const [n, k] of [['gate', 'gate'], ['winch', 'winch']]) { const at = w.point(k); if (!at || [...s.entities.values()].some((e) => e.typeName === n)) continue; const y = n === 'gate' ? 0 : w.height(at.x, at.z), e = { ...seed, id: id++, kind: 5, typeName: n, type: s.types.indexOf(n), frame: 0, x: at.x, y, z: at.z, wx: at.x, wy: y, wz: at.z, yaw: 0, wyaw: 0, hp: 1, hpMax: 1, state: 0, value: 0, target: 0, owner: 0 }; s.entities.set(e.id, e); z.game.beings.add(e); }
}, Number(chapter));
/** Безбилетники в кадре: трое в 4–10 м, остальные в 30–45 м, все в той стороне, куда смотрит герой. Сами они при стоящем времени не приходят. */
const crowd = (p, n) => p.evaluate((n) => {
  const z = globalThis.karpaty, s = z.net.state, h = z.game.hero, seed = [...s.entities.values()][0];
  for (let i = 0; i < n; i++) { const d = i < 3 ? 4 + i * 3 : 30 + (i - 3) * 15 / Math.max(1, n - 4), a = h.yaw + ((i * 7 % n) / n - 0.5) * 0.9, x = h.x + Math.sin(a) * d, q = h.z + Math.cos(a) * d, id = 920000 + i, e = s.entities.get(id) ?? { ...seed, id, kind: 2, typeName: 'passenger', type: s.types.indexOf('passenger'), frame: 0, hp: 60, hpMax: 60, state: 1, value: i * 37 % 256, target: 0, owner: 0, speed: 0 }, was = s.entities.has(id); Object.assign(e, { x, y: 0, z: q, wx: x, wy: 0, wz: q, /* высоту земли прибавит beings.ts */ yaw: a + Math.PI, wyaw: a + Math.PI }); if (!was) { s.entities.set(id, e); z.game.beings.add(e); } }
}, n), party = (p) => p.evaluate(() => { const g = globalThis.karpaty.game, h = g.hero; return g.beings.list.filter((v) => v.e.id >= 920000 && v.root?.visible).map((v) => Math.round(Math.hypot(v.x - h.x, v.z - h.z))); });
/** Кто рисует, а с min — ещё и сколько точек кадра от каждого зависит. */
const look = (p, min) => p.evaluate((min) => {
  const z = globalThis.karpaty, e = z.engine, r = e.renderer, gl = r.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, own = new Map(); let on = null, hide = null, side = 0;
  z.game.roll.groups.forEach((g, i) => g && own.set(g, `вагон ${i}`)); for (const v of z.game.beings.list) if (v.root) own.set(v.root, v.kind === 2 ? 'безбилетник' : v.partner ? 'напарник' : `вещь ${v.name}`);
  const name = (o) => { const c = []; for (let q = o; q; q = q.parent) { if (own.has(q)) return `${own.get(q)}: ${c.at(-1) ?? ''}`; if (q === e.camera) return `руки: ${c.at(-1) ?? ''}`; if (q === e.scene || q === e.world) break; if (q.name) c.unshift(q.name); } return `мир: ${c[0] ?? o.type}${c.length > 1 ? ` / ${c.at(-1)}` : ''}`; };
  const old = r.renderBufferDirect; r.renderBufferDirect = function (c, s, g, m, o, k) { const sh = o.isMesh && c !== e.camera && !!e.lighting && c === e.lighting.key.shadow.camera ? 1 : 0; if (o === hide && sh === side) return; const b = r.info.render.triangles; old.call(this, c, s, g, m, o, k); if (on) { const q = `${o.id}|${sh}`, a = on.get(q) ?? { o, sh, t: 0, n: 0 }; a.n++; a.t += r.info.render.triangles - b; on.set(q, a); } };
  const shot = () => { e.frame(0); const a = new Uint8Array(w * h * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; }, diff = (p, q) => { let n = 0; for (let i = 0; i < p.length; i += 4) if (Math.abs(p[i] - q[i]) > 6 || Math.abs(p[i + 1] - q[i + 1]) > 6 || Math.abs(p[i + 2] - q[i + 2]) > 6) n++; return n; };
  shot(); on = new Map(); const base = shot(), all = [...on.values()]; on = null; const noise = diff(base, shot()), rows = [];
  for (const a of all.sort((x, y) => y.t - x.t)) { let px = -1; if (min && a.t >= min) { hide = null; const was = shot(); hide = a.o; side = a.sh; px = diff(was, shot()); } rows.push([name(a.o), a.sh, a.t, px, a.n]); }
  r.renderBufferDirect = old; return { rows, noise };
}, min);
if (has('pop')) { // щелчок: герой с фонарём стоит на границе ступени и смотрит на постройку, один и тот же кадр со ступенью до и после
  const b = await launch({ gpu: true }), jobs = 4, all = []; await Promise.all(Array.from({ length: jobs }, async (_, i) => {
    const p = await openFrozen(b, srv.url, { page }, { size, dpr }); await goto(p, { at: { ...SPOTS.платформа, frame: 0, held: 2 } }, 30);
    all.push(...await p.evaluate(([i, jobs, same, only]) => {
      const z = globalThis.karpaty, e = z.engine, g = z.game, F = globalThis.karpatyFine, E = [...F], c = e.renderer.domElement, spots = [], V = e.camera.position.constructor, seen = new Set(); if (!F) return [{ n: 'границ в сборке нет', px: -1 }];
      e.world.traverse((o) => { if (!o.name.startsWith('place:')) return; o.updateMatrixWorld(true); o.traverse((m) => { const q = m.geometry?.boundingBox; if (!m.isMesh || !q || m.name === 'тень' || m.geometry.index.count < 3000) return; const l = [], v = new V(); for (const x of [q.min.x, q.max.x]) for (const y of [q.min.y, q.max.y]) for (const w of [q.min.z, q.max.z]) { v.set(x, y, w).applyMatrix4(m.matrixWorld); l.push([v.x + e.origin.x, v.z + e.origin.z]); } const x0 = Math.min(...l.map((a) => a[0])), x1 = Math.max(...l.map((a) => a[0])), z0 = Math.min(...l.map((a) => a[1])), z1 = Math.max(...l.map((a) => a[1])), k = [o.name, x0, z0].join(); if (seen.has(k)) return; seen.add(k); E.forEach((d, n) => [[x0 - d, (z0 + z1) / 2], [x1 + d, (z0 + z1) / 2], [(x0 + x1) / 2, z0 - d], [(x0 + x1) / 2, z1 + d]].forEach(([x, w]) => spots.push({ n: `${o.name.slice(6)} ${d} м (${x.toFixed(0)}; ${w.toFixed(0)})`, x, z: w, tx: (x0 + x1) / 2, tz: (z0 + z1) / 2, d, k: n }))); }); });
      const grab = () => { for (let q = 0; q < 3; q++) e.frame(0); const t = document.createElement('canvas'); t.width = c.width; t.height = c.height; const x = t.getContext('2d', { willReadFrequently: true }); x.drawImage(c, 0, 0); return { t, n: e.renderer.info.render.triangles, d: x.getImageData(0, 0, t.width, t.height).data }; }, out = [];
      for (const s of spots.filter((o) => !only || only.includes(o.n.split(' ')[0])).filter((_, q) => q % jobs === i)) {
        F.splice(0, 4, ...E); g.hero.place(0, s.x, 0, s.z, Math.atan2(s.tx - s.x, s.tz - s.z), z.net.state.frames, z.world); g.hero.pitch = 0; globalThis.karpatyStep(20);
        F[s.k] = s.d + 4; globalThis.karpatyStep(1); const A = grab(); if (!same) F[s.k] = s.d - 4; z.world.update(0, e); const B = grab(); let n = 0, m = 0; for (let q = 0; q < A.d.length; q += 4) { const r = Math.max(Math.abs(A.d[q] - B.d[q]), Math.abs(A.d[q + 1] - B.d[q + 1]), Math.abs(A.d[q + 2] - B.d[q + 2])); if (r > 8) n++; if (r > 24) m++; }
        out.push({ n: s.n, less: A.n - B.n, px: n, big: m, of: A.d.length / 4, u: [A.t.toDataURL('image/png'), B.t.toDataURL('image/png')] }); out.sort((a, b) => b.big - a.big || b.px - a.px); for (const o of out.slice(4)) delete o.u;
      } return out;
    }, [i, jobs, has('same'), only])); await p.close();
  })); await b.close(); srv.close(); rmSync(two, { recursive: true }); all.sort((a, b) => b.big - a.big || b.px - a.px); console.log(`границ проверено ${all.length}`); for (const o of all.slice(0, 20)) console.log(`${o.n.padEnd(30)} другие точки ${o.px} (${(100 * o.px / o.of).toFixed(3)} %), заметно ${o.big} (${(100 * o.big / o.of).toFixed(3)} %), легче на ${o.less}`);
  for (const d of ['out/pop-a', 'out/pop-b']) { rmSync(d, { recursive: true, force: true }); mkdirSync(d, { recursive: true }); } /* прошлые пары попали бы на лист */ all.filter((o) => o.u).slice(0, 8).forEach((o, i) => o.u.forEach((u, k) => writeFileSync(`out/pop-${'ab'[k]}/${i}-${o.n.replace(/[^а-яa-z0-9]+/gi, '-')}.png`, Buffer.from(u.split(',')[1], 'base64')))); process.exit(0);
}
const sum = (l, k) => { const m = new Map(); for (const q of l) m.set(k(q), (m.get(k(q)) ?? 0) + q[2]); return [...m].sort((a, b) => b[1] - a[1]); }, th = (n) => (n / 1000).toFixed(1).padStart(6), jobs = Number(flag('jobs', '4')), browsers = await Promise.all([0, 1].slice(0, jobs).map(() => launch({ gpu: true })));
// Страница открывается дольше, чем снимается точка, поэтому каждая обходит свой постоянный список: у двух сборок одна и та же история, и кадры сверяются честно.
await Promise.all(Array.from({ length: Math.min(jobs, names.length) }, async (_, i) => {
  const p = await openFrozen(browsers[i % 2] ?? browsers[0], srv.url, { page }, { size, dpr }); await props(p);
  for (const n of names.filter((_, k) => k % jobs === i)) { try {
    const at = { frame: 0, held: 2, ...SPOTS[n] }; await goto(p, { at }, 60);
    if (shots) { for (const [k, yaw] of [['', at.yaw], ['-top', at.top]]) { if (k) await goto(p, { at: { ...at, yaw } }, 30); await p.screenshot({ path: `${shots}/${n.replaceAll(' ', '-')}${k}-${size}.png` }); const s = await stats(p); rows[n + k] = s; console.log(`${n}${k}: снято, ${s.calls} вызовов, ${s.tris} треугольников, ${s.mb} МБ`); } continue; }
    const here = await stats(p); let top = { ...here, yaw: at.yaw }; for (let yaw = 0; yaw < 360; yaw += 30) { await goto(p, { at: { ...at, yaw } }, 8); const s = await stats(p); if (s.tris > top.tris) top = { ...s, yaw }; }
    rows[n] = { ...top, here: here.tris, hereCalls: here.calls }; let text = `${n.padEnd(14)} прямо ${here.tris} / ${here.calls}; тяжелее всего ${String(top.yaw).padStart(3)}°: ${top.tris} треугольников, ${top.calls} вызовов, ${top.mb} МБ`;
    if (has('who') || has('hide')) {
      await goto(p, { at: { ...at, yaw: top.yaw } }, 8); const { rows: l, noise } = await look(p, Number(flag('hide', '0')));
      text += `\n  экран ${th(l.filter((q) => !q[1]).reduce((a, q) => a + q[2], 0))} тыс., тень ${th(l.filter((q) => q[1]).reduce((a, q) => a + q[2], 0))} тыс., шум ${noise} точек\n` + sum(l, (q) => `${q[1] ? 'тень ' : 'экран'} ${q[0].split(' / ')[0].split(':')[0] === 'мир' ? q[0].split(' / ')[0] : q[0].split(':')[0]}`).slice(0, 22).map(([k, t]) => `  ${th(t)}  ${k}`).join('\n');
      if (has('hide')) text += '\n  по одному:\n' + l.filter((q) => q[3] >= 0).map((q) => `  ${th(q[2])}  ${q[1] ? 'тень ' : 'экран'} ${String(q[3]).padStart(7)} точек  ${q[0]}`).join('\n');
    }
    if (has('crowd')) { await goto(p, { at: { ...at, yaw: top.yaw } }, 8); await crowd(p, Number(flag('crowd'))); await goto(p, { at: { ...at, yaw: top.yaw } }, 60); const s = await stats(p); text += `\n  с безбилетниками: ${s.tris} треугольников, ${s.calls} вызовов; видны в метрах: ${await party(p)}`; if (s.tris > 400000) bad.push(`${n} с безбилетниками: ${s.tris} треугольников`); if (s.calls > 150) bad.push(`${n} с безбилетниками: ${s.calls} вызовов`); await p.screenshot({ path: `out/crowd-${n.replaceAll(' ', '-')}.png` }); if (has('calls')) text += `\n${(await look(p, 1)).rows.sort((x, y) => x[3] - y[3]).map((q) => `  ВЫЗОВ ${q[1] ? 'тень ' : 'экран'} ${String(q[2]).padStart(6)} ×${q[4]} ${String(q[3]).padStart(7)} точек  ${q[0]}`).join('\n')}`; await p.evaluate(() => { const z = globalThis.karpaty; for (const id of [...z.net.state.entities.keys()]) if (id >= 920000) { z.net.state.entities.delete(id); z.game.beings.leave(id); } }); await goto(p, { at }, 200); }
    if (has('list')) text += `\n${(await look(p, 0)).rows.map((q) => `  ВЫЗОВ ${q[1] ? 'тень ' : 'экран'} ${q[2]} ${q[4]} ${q[0]}`).join('\n')}`;
    if (has('top')) text += `\n${(await heavy(p, 40)).map((q) => `  ${String(q[0]).padStart(6)} МБ  ${q[1]}  ${q[2]}`).join('\n')}`;
    console.log(text); for (const e of new Set(p.errors)) bad.push(`${n}: консоль: ${e.slice(0, 200)}`); if (top.tris > 400000) bad.push(`${n}: ${top.tris} треугольников`); if (top.calls > 150) bad.push(`${n}: ${top.calls} вызовов`);
  } catch (e) { bad.push(`${n}: ${e.message.slice(0, 300)}`); } } await p.close();
})); await Promise.all(browsers.map((b) => b.close())); srv.close(); rmSync(two, { recursive: true }); mkdirSync('out', { recursive: true }); writeFileSync(join('out', `yard${shots ? `-${shots.split('/').pop()}` : ''}-${size}.json`), JSON.stringify(rows, null, 1));
if (bad.length) { console.error(`\nБеды: ${bad.length}\n${bad.join('\n')}`); process.exit(1); }
