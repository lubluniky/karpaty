// Видят ли двое одних и тех же чужих через плохую сеть. Время настоящее, вход через билет, играют мозги brain.js; у каждой страницы свой посредник (tools/net/proxy.ts) с задержкой и потерями.
// Каждая страница раз в 0,1 с пишет, какие чужие у неё есть и нарисованы (both.js). Считаем случаи «есть у одного и нет у другого» дольше --long 1 секунды подряд.
//   tools/qa/gpu.sh bothnet --run 'cd server && CGO_ENABLED=0 go build -o ../karpaty ./cmd/karpaty && cd .. && node tools/qa/bothnet.mjs --server ./karpaty --saves a.json,b.json'
// Случаи: ровно (только задержка и потери), wifi30 (у первого связь мертва 30 с и вернулась), рваный (провалы 1, 2, 3, 5 с по очереди у обоих), прятки (проверка самой сверки: у второго одного чужого прячем на 3 с, случай обязан найтись).
// Код 1: прятки не нашлись, пара не вошла, чужих не было вовсе или разница держалась дольше 3 с после возвращения сети.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { NO_POLL } from './chrome.mjs';
import { Proxy } from '../net/proxy.ts';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const bin = arg('server', './karpaty'), saves = arg('saves', '').split(',').filter(Boolean), cases = arg('part', 'ровно,wifi30,рваный,прятки').split(','), LONG = Number(arg('long', '1')) * 1000, out = arg('out', 'out/bothnet');
const AIR = { min: 20, max: 80, rate: 0, loss: 0.03, rto: 250 }, dir = mkdtempSync(join(tmpdir(), 'bothnet-')), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });
const { chromium } = await import('playwright'), read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

/** В странице: свои чужие раз в 0,1 с. Отсечение камерой и чемодан сюда не идут: они зависят от того, куда смотришь. */
const RECORD = () => { const R = (globalThis.rec = { rows: [], frames: 0 }), f = () => { R.frames++; requestAnimationFrame(f); }; f();
  setInterval(() => { const q = globalThis.both(); R.rows.push([Date.now(), q.link, globalThis.karpaty.net.state.world.paused ? 1 : 0, q.list.map((e) => [e.id, /^(отсечено|чемодан)/.test(e.w) ? '' : e.w, e.n, e.hp, e.d ?? -1])]); }, 100); };

async function enter(p, name, hero) {
  let taps = 0; for (const end = Date.now() + 90000; Date.now() < end; await sleep(100)) {
    if (await p.evaluate(() => { const z = globalThis.karpaty; return !!z?.game.placed && z.net.state.link === 'open' && !z.ui.busy; }).catch(() => false)) return;
    if (taps || !(await p.locator('.start form').isVisible().catch(() => false))) continue;
    await sleep(400); const box = p.locator('.start form input:not([type=radio])'); if (!(await box.inputValue())) await box.fill(name);
    await p.evaluate((h) => document.querySelector(`.start input[name=jacket][value="${h}"]`)?.click(), hero); await p.locator('.start button.go').click(); taps++;
  }
  throw new Error(`не вошёл: ${await p.evaluate(() => document.body.innerText.slice(0, 200)).catch((e) => e.message)}`);
}

async function run(kind, save) {
  const name = `${kind}-${basename(save, '.json')}`, file = join(dir, `${name}.json`), cuts = []; copyFileSync(save, file); let log = '', b = null; const px = [];
  const host = spawn(bin, ['-dir', '.', '-addr', '127.0.0.1:0', '-save', file, '-quiet', '-seed', '7', '-personal', ''], { stdio: ['ignore', 'ignore', 'pipe'] }); host.stderr.on('data', (d) => (log += d));
  try {
    let port = 0; for (let k = 0; k < 200 && !port; k++) { port = Number(log.match(/http:\/\/127\.0\.0\.1:(\d+)/)?.[1] ?? 0); await sleep(50); } if (!port) throw new Error(`хост не встал: ${log.slice(-200)}`);
    b = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', NO_POLL, '--ignore-gpu-blocklist'] });
    const P = await Promise.all([[1194, 834], [912, 420]].map(async ([width, height], i) => { const x = new Proxy(port); px[i] = x; await x.listen(); const c = await b.newContext({ viewport: { width, height } }); await c.addInitScript(() => { try { localStorage.setItem('kin.lit', '1'); } catch { /* закрыто */ } }); const p = await c.newPage(); await p.goto(`http://127.0.0.1:${x.port}/index.html?q=low&who=3`, { timeout: 90000 }); await enter(p, i ? 'Друга' : 'Перший', i); return p; }));
    for (const [i, p] of P.entries()) { await p.addScriptTag({ content: read('./both.js') }); await p.addScriptTag({ content: read('./brain.js') }); await p.evaluate((first) => globalThis.startBrain(first), i === 0); }
    for (const x of px) x.weather = { ...AIR }; await sleep(1500); const t0 = Date.now(); await Promise.all(P.map((p) => p.evaluate(RECORD)));
    const cut = async (i, ms, f, g) => { const a = Date.now(); f(); await sleep(ms); g?.(); cuts.push([a, Date.now(), i]); };
    await sleep(8000);
    if (kind === 'wifi30') { await cut(0, 30000, () => { px[0].dead = true; }, () => px[0].revive()); await sleep(25000); }
    else if (kind === 'рваный') { for (const i of [0, 1]) for (const ms of [1000, 2000, 3000, 5000]) { await cut(i, ms, () => px[i].stall(ms)); await sleep(3000); } await sleep(8000); }
    else if (kind === 'прятки') { const id = await P[1].evaluate(() => { const q = globalThis.both().list.find((e) => (!e.w || /^(отсечено|чемодан)/.test(e.w)) && e.hp > 0); if (!q) return 0; const o = globalThis.karpaty.game.beings.map.get(q.id).root; Object.defineProperty(o, 'visible', { get: () => false, set() {}, configurable: true }); setTimeout(() => { delete o.visible; o.visible = true; }, 3000); return q.id; }); if (!id) throw new Error('прятать некого'); cuts.hid = id; await sleep(12000); }
    else await sleep(50000);
    const R = await Promise.all(P.map((p) => p.evaluate(() => globalThis.rec))), end = Date.now(); writeFileSync(`${out}/${name}.json`, JSON.stringify({ t0, cuts, R }));
    return { name, kind, hid: cuts.hid, lost: px.map((x) => `${x.lost}/${x.sent}`), fps: R.map((r) => Math.round(r.frames / (end - t0) * 1000)), ...tally(R, cuts, t0, end) };
  } finally { await b?.close().catch(() => {}); for (const x of px) x.close(); host.kill('SIGTERM'); }
}

/** Сводим две записи по часам одной машины: у каждой страницы берём последнее, что у неё было на экране. */
function tally([A, B], cuts, t0, end) {
  const open = new Map(), all = [], ids = new Set(); let i = 0, j = 0, pairs = 0; const shut = (k, t) => { const o = open.get(k); open.delete(k); all.push({ ...o, ms: t - o.at }); };
  for (let t = Math.max(A.rows[0][0], B.rows[0][0]); t < end; t += 50) {
    while (A.rows[i + 1]?.[0] <= t) i++; while (B.rows[j + 1]?.[0] <= t) j++; const a = new Map(A.rows[i][3].map((e) => [e[0], e])), b = new Map(B.rows[j][3].map((e) => [e[0], e])), now = new Set();
    for (const id of new Set([...a.keys(), ...b.keys()])) { ids.add(id); pairs++; const x = a.get(id), y = b.get(id), okX = !!x && !x[1], okY = !!y && !y[1]; if (okX === okY) continue; const k = `${id}/${okX ? 'второго' : 'первого'}`, z = okX ? x : y; now.add(k); if (!open.has(k)) open.set(k, { id, who: okX ? 'второго' : 'первого', n: z[2], hp: z[3], d: z[4], why: (okX ? y : x)?.[1] || 'не пришёл', at: t }); }
    for (const k of [...open.keys()]) if (!now.has(k)) shut(k, t);
  }
  for (const k of [...open.keys()]) { open.get(k).open = true; shut(k, end); }
  // Сеть вернулась, а разница ещё держится: сколько она прожила после конца последнего провала, который её задел.
  const long = all.filter((o) => o.ms > LONG).map((o) => { const c = cuts.filter(([a, z]) => a < o.at + o.ms && z > o.at - 1500).at(-1); return { ...o, sec: +((o.at - t0) / 1000).toFixed(1), after: c ? Math.max(0, o.at + o.ms - Math.max(c[1], o.at)) : null }; });
  return { foes: ids.size, pairs, short: all.length - long.length, shortMax: Math.max(0, ...all.filter((o) => o.ms <= LONG).map((o) => o.ms)), long, paused: +(A.rows.filter((r) => r[2]).length / 10).toFixed(1), lostLink: [A, B].map((r) => +(r.rows.filter((q) => q[1] !== 'open').length / 10).toFixed(1)) };
}

const bad = [], jobs = cases.flatMap((k) => (k === 'прятки' ? saves.slice(-1) : saves).map((s) => [k, s]));
await Promise.all(jobs.map(async ([k, s], n) => { await sleep(n * 700); const r = await run(k, s).catch((e) => { bad.push(`${k} ${basename(s)}: ${e.message}`); return null; }); if (!r) return;
  const top = r.long.toSorted((a, b) => b.ms - a.ms); console.log(`\n[${r.name}] чужих ${r.foes}, сравнений ${r.pairs}, кадров/с ${r.fps.join(' и ')}, потеряно пакетов ${r.lost.join(' и ')}, связи не было ${r.lostLink.join(' и ')} с, мир стоял ${r.paused} с\n  короче порога: ${r.short}, самый долгий ${r.shortMax} мс; ДОЛЬШЕ: ${r.long.length}${top[0] ? `, самый долгий ${(top[0].ms / 1000).toFixed(1)} с` : ''}`);
  for (const o of top.slice(0, 12)) console.log(`   на ${o.sec} с нет у ${o.who} ${(o.ms / 1000).toFixed(1)} с: ${o.n} №${o.id}, здоровье ${o.hp}, до него ${o.d} м, ${o.why}${o.after === null ? ', ВНЕ ПРОВАЛА' : `, после возвращения сети ещё ${(o.after / 1000).toFixed(1)} с`}${o.open ? ', не закончилось' : ''}`);
  if (!r.foes) bad.push(`${r.name}: чужих не было`); if (k === 'прятки' && !r.long.some((o) => o.id === r.hid && o.who === 'второго')) bad.push(`${r.name}: спрятанного не нашли`); if (k !== 'прятки') for (const o of r.long) if (o.after === null || o.after > 3000) bad.push(`${r.name}: №${o.id} нет у ${o.who} ${(o.ms / 1000).toFixed(1)} с`); }));
console.log(bad.length ? `\nПЛОХО:\n${bad.join('\n')}` : '\nхорошо'); process.exit(bad.length ? 1 : 0);
