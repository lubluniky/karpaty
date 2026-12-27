// Первые секунды после входа: когда и из-за чего кадры длинные. Время настоящее, качество и плотность выбирает движок.
//   CLEAN=1 tools/qa/gpu.sh warm --run 'node tools/qa/warm.mjs'     --secs 20;  --size 1194x834@1.6;  --query 'spot=wagon&n=4'
// Печатает по секундам: кадры, сколько длиннее 25 мс, худший, JS; потом функции, которые съели длинные кадры. Второй проход — тёплый кэш того же Хромиума.
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch, serve, throttle } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const secs = Number(flag('secs', '20')), [size, dpr] = flag('size', '1194x834@1.6').split('@'), [width, height] = size.split('x').map(Number), out = flag('out', 'out'); mkdirSync(out, { recursive: true });
const srv = await serve(), b = await launch({ gpu: true }), c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: Number(dpr ?? 1) }), report = [];
for (const run of ['первый вход', 'второй вход']) {
  const p = await c.newPage(); await p.addInitScript(() => { localStorage.setItem('kin.lit', '1');
    const f = globalThis.karpatyFrames = [], raf = requestAnimationFrame.bind(globalThis); globalThis.requestAnimationFrame = (g) => raf((t) => { const a = performance.now(); g(t); const d = performance.now() - a, l = f.at(-1); if (l && l[0] === t) l[1] += d; else f.push([t, d]); }); });
  const cdp = await c.newCDPSession(p); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start');
  await p.goto(`${srv.url}index.html?auto=1&fake=1&${flag('query', 'spot=wagon&speed=5&rain=1&n=4')}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000 });
  const from = await p.evaluate(() => performance.now()), held = throttle(); await p.waitForTimeout(secs * 1000); const hold = held();
  const { profile } = await cdp.send('Profiler.stop'), frames = await p.evaluate(() => globalThis.karpatyFrames), now = await p.evaluate(() => performance.now()), rows = [];
  for (let s = 0; s < secs; s++) { const l = frames.map((x, i) => [x[0], x[1], i ? x[0] - frames[i - 1][0] : 0]).filter((x) => x[0] >= from + s * 1000 && x[0] < from + s * 1000 + 1000); rows.push([s, l.length, l.filter((x) => x[2] > 25).length, +Math.max(0, ...l.map((x) => x[2])).toFixed(0), +(l.reduce((a, x) => a + x[1], 0) / Math.max(1, l.length)).toFixed(1)]); }
  console.log(`\n${run}: готово на ${(from / 1000).toFixed(1)} с\n  машина придерживала ${hold === null ? 'неизвестно' : `${(hold * 100).toFixed(0)} % времени`}\n  с  кадров  >25мс  худший  JS мс`); for (const r of rows) console.log(`  ${r.map((x) => String(x).padStart(5)).join(' ')}`);
  // Часы профиля и страницы сводим по концу записи. Длинный кадр — где скрипт занял больше 16 мс.
  const byId = new Map(profile.nodes.map((n) => [n.id, n])), up = new Map(); for (const n of profile.nodes) for (const k of n.children ?? []) up.set(k, n);
  const long = frames.filter((x) => x[1] > 16 && x[0] > from), own = new Map(), whole = new Map(); let t = profile.startTime; const shift = now * 1000 - profile.endTime;
  for (const [i, id] of profile.samples.entries()) { const d = profile.timeDeltas[i]; t += d; const ms = (t + shift) / 1000; if (!long.some((f) => ms >= f[0] - 1 && ms <= f[0] + f[1] + 1)) continue; const n = byId.get(id), k = (n) => `${n.callFrame.functionName || '(без имени)'} ${n.callFrame.url.split('/').pop().replace(/-[\w-]{8}\.js/, '')}:${n.callFrame.lineNumber + 1}:${n.callFrame.columnNumber + 1}`; own.set(k(n), (own.get(k(n)) ?? 0) + d / 1000); const seen = new Set(); for (let q = n; q; q = up.get(q.id)) { const a = k(q); if (!seen.has(a)) { seen.add(a); whole.set(a, (whole.get(a) ?? 0) + d / 1000); } } }
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `    ${String(Math.round(v)).padStart(5)} мс  ${k}`).join('\n');
  console.log(`  длинных по скрипту ${long.length}. Сами:\n${top(own, 12)}\n  вместе с вызванным:\n${top(whole, 30)}`); report.push({ run, ready: from, rows, own: [...own], whole: [...whole] }); await p.close();
}
writeFileSync(`${out}/warm.json`, JSON.stringify(report)); await b.close(); srv.close();
