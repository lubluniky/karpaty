// Утечки и мусор. Время шагает вручную, поэтому пять минут игры проходят быстрее пяти минут.
//   tools/qa/gpu.sh leaks --run 'npx vite build --logLevel warn --minify false --outDir ../dist-dev && ln -sfn ../dist/assets dist-dev/assets && ln -sfn ../dist/data dist-dev/data && node tools/qa/leaks.mjs --dist dist-dev'
//   --minutes 5  сколько игры в каждом сценарии;  --only ride,attack,stream;  --cap 55  секунд на всё: не успели — пишем, сколько прошли на самом деле
// Сценарии идут одновременно: ride — едем в вагоне, attack — отбиваемся в лесу, stream — поезд пробегает главу кругами, куски мира грузятся и освобождаются.
// Без ссылок на assets и data мир молча подменяется заглушкой; такой прогон считается проваленным.
// Код 1: после прогрева куча растёт быстрее 0,5 МБ за минуту игры, растут геометрии, текстуры или видеопамять (хотя бы в трёх замерах: одна ступенька — это вещь, показанная впервые), появились новые программы шейдеров.
import { mkdirSync, writeFileSync } from 'node:fs';
import { POINTS, goto, launch, openFrozen, serve } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const minutes = Number(flag('minutes', '5')), cap = Number(flag('cap', '55')) * 1000, out = flag('out', 'out'), t0 = Date.now(), MB = 1048576;
const SCENES = {
  ride: { point: POINTS.wagon }, attack: { point: { ...POINTS.attack, steps: 30 }, each: 'fight' },
  // Круг по главе за 20 секунд игры: 2800 м, вчетверо быстрее поезда не бывает, зато каждый кусок грузится по многу раз.
  stream: { point: POINTS.wagon, each: 'run' },
};
const names = (flag('only') ?? Object.keys(SCENES).join(',')).split(',');
const srv = await serve(new URL(`../../${flag('dist', 'dist')}`, import.meta.url).pathname), bad = [], report = {};

const slope = (a, k) => { const n = a.length, mx = a.reduce((s, q) => s + q.min, 0) / n, my = a.reduce((s, q) => s + q[k], 0) / n; let u = 0, d = 0; for (const q of a) { u += (q.min - mx) * (q[k] - my); d += (q.min - mx) ** 2; } return d ? u / d : 0; };
await Promise.all(names.map(async (name) => {
  const s = SCENES[name], b = await launch();
  try {
    const p = await openFrozen(b, srv.url, s.point, { size: '480x336' }), cdp = await p.context().newCDPSession(p); await goto(p, s.point); await cdp.send('HeapProfiler.enable');
    if (p.errors.some((e) => /^404 \/(assets\/world|data)\//.test(e))) throw new Error('нет файлов мира, меряли бы заглушку: проверь ссылки dist-dev/assets и dist-dev/data');
    const look = async (min) => { await cdp.send('HeapProfiler.collectGarbage'); const h = await cdp.send('Runtime.getHeapUsage'); return { min, heap: h.usedSize / MB, ...(await p.evaluate(() => { const i = karpaty.engine.renderer.info, v = karpatyVram; return { geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs.length, vram: (v.tex + v.buf + v.rb) / 1048576, entities: karpaty.net.state.entities.size }; })) }; };
    const go = (n) => p.evaluate(([n, kind]) => { const a = karpaty, h = a.game.hero, t = a.net.state.train; for (let i = 0; i < n; i++) { const k = (globalThis.karpatyN = (globalThis.karpatyN ?? 0) + 1); if (kind === 'run') { t.s = 60 + (k * 2800 / 1200) % 2800; t.v = 12; } else if (kind === 'fight') { h.yaw += 0.03; if (k % 40 === 0) a.net.act({ do: 0 }); } karpatyStep(1); } }, [n, s.each]);
    const STEP = 1200, total = Math.round(minutes * 3600), rows = [await look(0)]; let done = 0;
    while (done < total && Date.now() - t0 < cap) { await go(Math.min(STEP, total - done)); done += STEP; rows.push(await look(Math.min(done, total) / 3600)); }
    // Кто выделяет память в кадре: выборка по выделениям, включая уже собранное.
    await cdp.send('HeapProfiler.startSampling', { samplingInterval: 2048, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true }); const N = 600; await go(N);
    const { profile } = await cdp.send('HeapProfiler.stopSampling'), by = new Map(); let sum = 0;
    const walk = (n) => { const own = n.selfSize, f = n.callFrame, k = `${f.functionName || '(без имени)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`; if (own) { by.set(k, (by.get(k) ?? 0) + own); sum += own; } n.children.forEach(walk); }; walk(profile.head);
    const top = [...by].sort((x, y) => y[1] - x[1]).slice(0, 8).map(([k, v]) => [k, Math.round(v / N)]);
    const tail = rows.slice(Math.max(1, Math.floor(rows.length / 3))), last = rows.at(-1), first = tail[0], heap = slope(tail, 'heap'), garbage = Math.round(sum / N);
    report[name] = { minutes: last.min, heapPerMinute: heap, garbagePerFrame: garbage, top, rows };
    console.log(`${name}: ${last.min.toFixed(1)} мин игры, куча ${rows[0].heap.toFixed(1)} → ${last.heap.toFixed(1)} МБ, ${heap >= 0 ? '+' : ''}${heap.toFixed(2)} МБ/мин; геометрии ${first.geometries} → ${last.geometries}, текстуры ${first.textures} → ${last.textures}, программы ${rows[0].programs} → ${last.programs}, видеопамять ${first.vram.toFixed(1)} → ${last.vram.toFixed(1)} МБ, существа ${last.entities}`);
    console.log(`  мусор ${garbage} байт на кадр: ${top.map(([k, v]) => `${k} ${v}`).join('; ')}`);
    if (p.missing.size) console.log(`  вместо моделей заглушки: ${p.missing.size}`);
    if (last.min < minutes) console.log(`  не успели: пройдено ${last.min.toFixed(1)} из ${minutes} мин`);
    if (tail.length < 3) bad.push(`${name}: замеров мало (${tail.length}), вывода нет`);
    else { if (heap > 0.5) bad.push(`${name}: куча растёт на ${heap.toFixed(2)} МБ в минуту игры`); for (const k of ['geometries', 'textures', 'vram']) { const g = slope(tail, k), ups = tail.filter((r, i) => i && r[k] > tail[i - 1][k]).length; if (g > 0.5 && last[k] > first[k] && ups >= 3) bad.push(`${name}: ${k} растёт на ${g.toFixed(1)} в минуту`); } }
    if (last.programs > rows[0].programs) bad.push(`${name}: в игре собрались новые шейдеры: ${rows[0].programs} → ${last.programs}`);
    for (const e of new Set(p.errors)) bad.push(`${name}: консоль: ${e.slice(0, 200)}`);
  } catch (e) { bad.push(`${name}: ${String(e).split('\n')[0].slice(0, 300)}`); } finally { await b.close(); }
}));
srv.close(); mkdirSync(out, { recursive: true }); writeFileSync(`${out}/leaks.json`, JSON.stringify(report, null, 1)); console.log(`всего ${((Date.now() - t0) / 1000).toFixed(0)} с`);
if (bad.length) { console.error(`Беды: ${bad.length}\n` + bad.join('\n')); process.exit(1); } console.log('утечек не видно');
