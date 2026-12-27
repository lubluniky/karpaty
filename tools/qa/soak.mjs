// Долгий прогон: растёт ли память. Время настоящее, одно окно. Круг в минуту: вагон 20 с, лес с фонарём и безбилетниками 20 с, кабина 20 с.
//   tools/qa/gpu.sh soak --run 'node tools/qa/soak.mjs --minutes 20'      --minutes 1 — проверка самого прогона;  --size 1194x834;  --out out;  --from 1 начать со второго места
// Поезд каждую минуту стоит на новом из четырёх мест главы, поэтому каждое место повторяется раз в четыре минуты: сравниваем одинаковые.
// Сервер понарошку (fake=1), клиент настоящий. Раз в минуту сборка мусора и запись: видеопамять по вызовам WebGL2, куча, текстуры, сетки, программы, узлы страницы.
// Итог: out/soak.json и график out/soak.png. Код 1 — растёт. Первые четыре минуты прогрев: вещи показываются впервые.
import { mkdirSync, writeFileSync } from 'node:fs';
import { heavy, launch, openFrozen, serve } from './page.mjs';
import { watcher } from './alive.mjs';
import { voidSpy } from './void.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const minutes = Number(flag('minutes', '20')), out = flag('out', 'out'), STOPS = [120, 700, 1480, 2600], MB = 1048576; mkdirSync(out, { recursive: true });
const srv = await serve(), b = await launch({ gpu: true }), nc = b.newContext.bind(b); b.newContext = async (o) => { const c = await nc(o); await c.addInitScript(voidSpy); return c; };
const p = await openFrozen(b, srv.url, { page: 'index.html?auto=1&fake=1&spot=wagon&n=6' }, { size: flag('size', '1194x834'), frozen: false }), cdp = await p.context().newCDPSession(p); await cdp.send('HeapProfiler.enable'); await cdp.send('Performance.enable');
await p.waitForFunction(() => globalThis.karpaty.game.placed, null, { timeout: 60000 });
await p.evaluate(([STOPS, FROM]) => {
  const z = globalThis.karpaty, h = z.game.hero, w = z.world, s = z.net.state, spot = { x: 0, y: 0, z: 0, yaw: 0 }, say = globalThis.karpatySoak = { laps: 0, frames: 0, leg: '', long: 0 }; let leg = -1, t0 = performance.now(), last = t0, swing = 0;
  const hold = (n) => { if (s.self.held !== n) z.net.act({ do: 7, n: n - 1 }); };
  /** Журнал: потеря контекста, новый мир, смена качества, прыжки видеопамяти — с секундой и местом. */
  const ev = (globalThis.karpatyEv = []), T0 = performance.now(), note = (q) => { if (ev.length < 200) ev.push(`${((performance.now() - T0) / 1000).toFixed(1)} с, ${say.leg} на ${Math.round(s.train.s)} м: ${q}`); }, mem = () => (karpatyVram.tex + karpatyVram.buf + karpatyVram.rb) / 1048576; let world = z.world, chapter = s.chapter, quality = z.engine.quality, mb = mem(); const lines = () => [karpatyVram.tex, karpatyVram.buf, karpatyVram.rb].map((q) => Math.round(q / 1048576)).join('/');
  for (const k of ['webglcontextlost', 'webglcontextrestored']) document.getElementById('view').addEventListener(k, () => note(k)); const watch = () => { if (z.world !== world) { world = z.world; note('мир пересоздан'); } if (s.chapter !== chapter) { chapter = s.chapter; note(`глава ${chapter}`); } if (z.engine.quality !== quality) { quality = z.engine.quality; note(`качество ${quality}`); } const m = mem(); if (Math.abs(m - mb) > 5) { note(`видеопамять ${mb.toFixed(0)} → ${m.toFixed(0)} МБ (текстуры/буферы/кадр ${lines()}, текстур ${karpatyVram.textures})`); mb = m; } };
  const old = z.engine.frame.bind(z.engine); z.engine.frame = (dt) => {
    const now = performance.now(), t = (now - t0) / 1000 + FROM * 60, lap = Math.floor(t / 60), k = t % 60, at = Math.floor(k / 20), q = (k % 20) / 20, id = lap * 3 + at, S = STOPS[lap % STOPS.length]; say.frames++; if (now - last > 100) say.long++; last = now; say.laps = lap;
    if (id !== leg) { leg = id; say.leg = ['вагон', 'лес', 'кабина'][at]; const tr = s.train; tr.s = S; tr.v = at === 1 ? 0 : 5; tr.drive = tr.v ? 100 : 0; tr.brake = 0; hold(at === 1 ? 2 : at === 0 ? 4 : 1); }
    if (at === 1) { w.railAt(S - 12, spot); const a = q * Math.PI * 2, r = 7 + 14 * Math.sin(q * Math.PI), x = spot.x + Math.cos(spot.yaw) * r + Math.sin(a) * 9, y = spot.z - Math.sin(spot.yaw) * r + Math.cos(a) * 9; h.frame ? h.place(0, x, 0, y, a, s.frames, w) : (h.x = x, h.z = y, h.y = w.height(x, y)); h.yaw = a * 2; if (now > swing) { swing = now + 900; z.net.act({ do: 0 }); } }
    else { const f = at === 0 ? 2 : 1, zz = at === 0 ? -2.8 + 6 * Math.sin(q * Math.PI) : -2.2; if (h.frame !== f) h.place(f, at === 0 ? 0 : 0.4, 1.05, zz, 0, s.frames, w); h.z = zz; h.yaw = Math.sin(q * 12) * 1.6; }
    s.self.hp = 100; old(dt); watch();
  };
}, [STOPS, Number(flag('from', '0'))]);
const blank = [], eye = watcher(out, blank), rows = [], look = async (min) => {
  await eye(p, 'память', `${min}-мин`);
  await cdp.send('HeapProfiler.collectGarbage'); const u = await cdp.send('Runtime.getHeapUsage'), { metrics } = await cdp.send('Performance.getMetrics'), m = (n) => metrics.find((q) => q.name === n)?.value ?? 0;
  const r = { min, heap: u.usedSize / MB, nodes: m('Nodes'), listeners: m('JSEventListeners'), ...(await p.evaluate(() => { const i = karpaty.engine.renderer.info, v = karpatyVram; return { vram: (v.tex + v.buf + v.rb) / 1048576, tex: v.tex / 1048576, textures: i.memory.textures, geometries: i.memory.geometries, programs: i.programs.length, entities: karpaty.net.state.entities.size, calls: karpaty.engine.stats.calls, ...karpatySoak }; })) };
  rows.push(r); for (const q of await p.evaluate(() => karpatyEv.splice(0))) console.log(`  ${q}`); console.log(`${String(min).padStart(2)} мин (${r.leg}): видеопамять ${r.vram.toFixed(1)} МБ, куча ${r.heap.toFixed(2)} МБ, текстуры ${r.textures}, сетки ${r.geometries}, программы ${r.programs}, узлы ${r.nodes}, слушатели ${r.listeners}, существа ${r.entities}, кадров ${r.frames}, длиннее 100 мс ${r.long}`); writeFileSync(`${out}/soak.json`, JSON.stringify(rows, null, 1));
};
/** Прыгнула видеопамять — сразу говорим, какие текстуры и буферы прибавились. */
let tops = null; const blame = async () => { const n = rows.length, now = await heavy(p, 400), count = (l) => { const m = new Map(); for (const [mb, what, who] of l) { const k = `${what} ${who}`, q = m.get(k) ?? [0, 0]; q[0]++; q[1] += mb; m.set(k, q); } return m; }, a = tops && count(tops), z = count(now); tops = now; if (n > 1 && Math.abs(rows[n - 1].vram - rows[n - 2].vram) > 15) { console.log(`  прыжок ${(rows[n - 1].vram - rows[n - 2].vram).toFixed(1)} МБ, текстуры ${(rows[n - 1].tex - rows[n - 2].tex).toFixed(1)} МБ:`); [...new Set([...a.keys(), ...z.keys()])].map((k) => [k, (z.get(k)?.[1] ?? 0) - (a.get(k)?.[1] ?? 0), z.get(k)?.[0] ?? 0]).filter((q) => Math.abs(q[1]) > 0.5).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 12).forEach(([k, d, c]) => console.log(`    ${d > 0 ? '+' : ''}${d.toFixed(1)} МБ, штук ${c}: ${k.slice(0, 160)}`)); } };
const t0 = Date.now(); await p.waitForTimeout(2000); await look(0); await blame();
for (let i = 1; i <= minutes; i++) { await p.waitForTimeout(Math.max(0, t0 + i * 60000 - 1500 - Date.now())); await look(i); await blame(); }

// Сравниваем минуты с одинаковым местом: вторую четвёрку с последней.
const bad = [], KEYS = { vram: ['видеопамять, МБ', 1], heap: ['куча, МБ', 1.5], textures: ['текстуры', 0], geometries: ['сетки', 0], programs: ['программы', 0], nodes: ['узлы страницы', 20] };
const mean = (a, k) => a.reduce((q, r) => q + r[k], 0) / a.length;
if (minutes >= 12) for (const [k, [name, slack]] of Object.entries(KEYS)) { const a = rows.slice(5, 9), z = rows.slice(-4), d = mean(z, k) - mean(a, k), per = d / (mean(z, 'min') - mean(a, 'min')); console.log(`${name}: минуты 5–8 ${mean(a, k).toFixed(2)}, последние четыре ${mean(z, k).toFixed(2)}, ${d >= 0 ? '+' : ''}${d.toFixed(2)} (${per.toFixed(3)} в минуту)`); const late = rows.length > 18 ? mean(z, k) - mean(rows.slice(10, 14), k) : d; if (d > slack && late > slack / 2) bad.push(`${name} растёт: +${d.toFixed(2)}`); else if (d > slack) console.log(`   ${name}: одна ступенька +${d.toFixed(2)}, с десятой минуты ровно`); } // утечка растёт всё время, вещь, показанная впервые, прибавляет один раз
bad.push(...blank); console.log(eye.told()); if (eye.seen() < rows.length) bad.push(`мир смотрели ${eye.seen()} раз из ${rows.length}`); for (const e of new Set(p.errors)) bad.push(`консоль: ${e.slice(0, 200)}`); if (rows.at(-1).frames < minutes * 60 * 20) bad.push(`кадров мало: ${rows.at(-1).frames}, прогон нечестный`);
{ // график: свой ряд для каждой величины, шкала от нуля
  const W = 1200, H = 150, line = (k, [name], n) => { const top = Math.max(...rows.map((r) => r[k])) * 1.15 || 1, x = (m) => 190 + (m / Math.max(1, minutes)) * (W - 290), y = (v) => H - 22 - (v / top) * (H - 46); return `<g transform="translate(0,${n * H})"><text x="16" y="34" class="n">${name}</text><text x="16" y="58" class="s">${rows[0][k].toFixed(k === 'vram' || k === 'heap' ? 1 : 0)} → ${rows.at(-1)[k].toFixed(k === 'vram' || k === 'heap' ? 1 : 0)}</text><line x1="190" x2="${W - 100}" y1="${y(0)}" y2="${y(0)}" class="a"/><polyline points="${rows.map((r) => `${x(r.min).toFixed(1)},${y(r[k]).toFixed(1)}`).join(' ')}"/>${rows.map((r) => `<circle cx="${x(r.min).toFixed(1)}" cy="${y(r[k]).toFixed(1)}" r="3"/>`).join('')}${rows.filter((r) => r.min % 5 === 0).map((r) => `<text x="${x(r.min)}" y="${H - 5}" class="t">${r.min}</text>`).join('')}</g>`; };
  const q = await b.newPage({ viewport: { width: W, height: H * 6 + 20 } }); await q.setContent(`<style>body{margin:0;background:#fff}text{font:14px system-ui,sans-serif;fill:#333}.n{font-weight:600}.s{fill:#666}.t{fill:#888;font-size:12px;text-anchor:middle}.a{stroke:#ccc}polyline{fill:none;stroke:#1f6feb;stroke-width:2}circle{fill:#1f6feb}</style><svg width="${W}" height="${H * 6 + 20}">${Object.entries(KEYS).map(([k, v], n) => line(k, v, n)).join('')}</svg>`); await q.screenshot({ path: `${out}/soak.png` });
}
await b.close(); srv.close(); if (bad.length) { console.error(`Беды: ${bad.length}\n${bad.join('\n')}`); process.exit(1); } console.log(minutes >= 12 ? 'не растёт' : 'прогон короткий: о росте не судим');
