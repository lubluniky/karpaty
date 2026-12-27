// Бот-пара проходит главу на настоящем сервере: две страницы Хромиума, у каждой свой мозг (brain.js).
// Сервер и страницы идут в ногу: такт сервера, потом три кадра страниц. Поэтому игра быстрее жизни, а медленная машина ничего не ломает.
//   tools/qa/gpu.sh pair --run 'node tools/qa/pair.mjs'                    глава с начала; на каждом новом задании кладёт out/pair/save-<задание>.json
//   tools/qa/gpu.sh pair --run 'node tools/qa/pair.mjs --parts out/pair'   все отрезки сразу, каждый со своего сохранения до следующего задания
// --cap 1500 предел в секундах игры, --stall 240 сколько можно стоять без движения, --seed 7,8,9 несколько ночей сразу, --jobs 4, --only wood,ride.
// --meek: второй герой не дерётся, его приходится поднимать. Код 1, если никто не упал или никого не подняли. Одному драться трудно: иная ночь так не проходится, это не поломка.
// Код 1: глава не пройдена, застряли, ошибка в консоли, хост или сеть вышли за потолки GAME.md.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, openFrozen } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const cap = Number(flag('cap', '1500')), stall = Number(flag('stall', '240')), seeds = flag('seed', '7').split(','), out = flag('out', 'out/pair'), parts = flag('parts'), only = flag('only')?.split(','), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });
const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });

// Сервер тот же, подменён только источник тактов: ticker.go.txt (имя с .txt, чтобы Go не принял его за пакет).
const tmp = mkdtempSync(join(tmpdir(), 'pair-')), exe = join(tmp, 'host'), pkg = join(process.cwd(), 'server/internal/game'), loop = readFileSync(join(pkg, 'loop.go'), 'utf8'), swapped = loop.replace('time.NewTicker(time.Second / Rate)', 'newFilmTicker(time.Second / Rate)');
if (swapped === loop) { console.error('loop.go изменился: не нашёл тактов'); process.exit(1); }
copyFileSync(new URL('./ticker.go.txt', import.meta.url), join(tmp, 'ticker.go')); writeFileSync(join(tmp, 'loop.go'), swapped); writeFileSync(join(tmp, 'o.json'), JSON.stringify({ Replace: { [join(pkg, 'loop.go')]: join(tmp, 'loop.go'), [join(pkg, 'film_ticker.go')]: join(tmp, 'ticker.go') } }));
const built = spawnSync('go', ['build', '-overlay', join(tmp, 'o.json'), '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status !== 0) { console.error('хост не собрался', built.error ?? built.stderr); process.exit(1); }
const brain = readFileSync(new URL('./brain.js', import.meta.url), 'utf8');

/** В странице: сообщения сети ждут начала шага, рисование выключено, пока не нужен снимок. */
function pace() {
  const Real = globalThis.WebSocket, P = (globalThis.pace = { heard: 0, bytes: 0, held: false }); let box = [], sock = null;
  globalThis.WebSocket = class extends Real { constructor(...a) { super(...a); sock = this; let f = null; Object.defineProperty(this, 'onmessage', { get: () => f, set: (g) => { f = g; } }); super.addEventListener('message', (e) => { P.heard++; P.bytes += e.data.byteLength ?? e.data.length; if (P.held) box.push(e.data); else f?.({ data: e.data }); }); } };
  P.blind = (on) => { const r = globalThis.karpaty.engine.renderer; if (on && !P.draw) { P.draw = r.render; r.render = () => {}; } else if (!on && P.draw) { r.render = P.draw; P.draw = null; } };
  let was = 0;
  /** Дождаться ответа сервера на такт и прожить три кадра. */
  P.step = async (full) => {
    P.held = true; for (let k = 0; k < 60 && P.heard === was; k++) await new Promise((r) => setTimeout(r, 1)); was = P.heard;
    const a = box; box = []; for (const d of a) sock?.onmessage?.({ data: d }); globalThis.karpatyStep(3); if (!full) return null;
    const s = globalThis.karpaty.net.state, h = globalThis.karpaty.game.hero, t = s.train;
    return { q: s.quests.map((q) => [q.id.replace(/^ch\d+\./, ''), q.step, q.n, q.done]), chapter: s.chapter, link: s.link, bot: { ...globalThis.bot }, at: [h.frame, +h.x.toFixed(1), +h.z.toFixed(1)], hp: s.self.hp, foes: [...s.entities.values()].filter((e) => e.kind === 2).length, bytes: P.bytes, train: { s: Math.round(t.s), v: +t.v.toFixed(1), p: Math.round(t.pressure), fire: Math.round(t.fire) } };
  };
}

async function play(name, from, stopAfter, seed) {
  const say = (t) => console.log(`[${name}] ${t}`), bad = [], dir = mkdtempSync(join(tmp, 'g-')), save = join(dir, 'save.json'), [port, beat] = await Promise.all([free(), free()]); if (from) copyFileSync(from, save);
  const host = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', seed, ...(from ? [] : ['-new'])], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, FILM_TICK: String(beat) } }); let log = ''; host.stdout.on('data', (b) => (log += b)); host.stderr.on('data', (b) => (log += b));
  const cpu = () => { try { const f = readFileSync(`/proc/${host.pid}/stat`, 'utf8').split(') ')[1].split(' '); return (Number(f[11]) + Number(f[12])) / 100; } catch { return 0; } };
  const base = `http://127.0.0.1:${port}/`, b = await launch(), seen = []; let done = false, sec = 0, two = [];
  const shots = async (tag) => { for (const [i, p] of two.entries()) { await p.evaluate(() => { globalThis.pace.blind(false); globalThis.karpatyStep(2); }); await p.screenshot({ path: `${out}/${name}-${tag}-${i}.jpg`, quality: 88 }).catch(() => {}); await p.evaluate(() => globalThis.pace.blind(true)); } };
  try {
    for (let i = 0; i < 100; i++) { if (await fetch(base).then((r) => r.ok, () => false)) break; await sleep(100); }
    const sizes = ['1194x834', '912x420'], ctx = await Promise.all(sizes.map((s) => { const [width, height] = s.split('x').map(Number); return b.newContext({ viewport: { width, height } }); })); b.karpaty = {}; for (const [i, c] of ctx.entries()) { await c.addInitScript(pace); b.karpaty[`${sizes[i]}@1false`] = c; }
    two = await Promise.all(sizes.map((size, i) => openFrozen(b, base, { page: `index.html?auto=1&hero=${i}&name=${i ? 'Друга' : 'Перший'}&q=low&dpr=1` }, { size })));
    await Promise.all(two.map(async (p, i) => { await p.addScriptTag({ content: brain }); await p.evaluate(async ([first, meek]) => { globalThis.pace.blind(true); await globalThis.startBrain(first, meek); }, [i === 0, i === 1 && args.includes('--meek')]); }));
    const t0 = Date.now(); let c0 = 0, b0 = 0, last = '', moved = 0, quest = '', keep = null, x = null, y = null;
    for (let n = 1; sec < cap; n++) {
      const full = n % 20 === 0;
      for (let k = 0; ; k++) { if ((await fetch(`http://127.0.0.1:${beat}/tick`)).ok) break; if (k > 20) throw new Error('сервер не делает такт'); }
      const r = await Promise.all(two.map((p) => p.evaluate((f) => globalThis.pace.step(f), full))); if (!full) continue;
      [x, y] = r; sec = n / 20; if (sec === 1) { c0 = cpu(); b0 = x.bytes + y.bytes; }
      const open = x.q.filter((q) => !q[3]), now = open.map((q) => q[0]).join('+') || 'ничего', mark = JSON.stringify([x.q, Math.floor(x.train.s / 30), Math.floor(x.train.p / 10)]);
      if (now !== quest) {
        if (quest) { seen.push([quest, sec]); say(`${sec} с: ${quest} → ${now} (${Math.round((Date.now() - t0) / 1000)} с жизни)`); await shots(now); if (!from && seed === seeds[0] && open.length) keep = { now, was: existsSync(save) ? statSync(save).mtimeMs : 0 }; if (stopAfter && quest !== 'ничего') { done = true; break; } }
        quest = now;
      }
      if (keep && existsSync(save) && statSync(save).mtimeMs > keep.was) { copyFileSync(save, `${out}/save-${keep.now}.json`); keep = null; }
      if (x.chapter > 1 || seen.some(([q]) => q !== 'ничего') && !open.length) { done = true; say(`${sec} с: глава пройдена`); break; }
      if (mark !== last) { last = mark; moved = sec; } else if (sec - moved > stall) { bad.push(`застряли на ${now}: ${JSON.stringify(x)} ${JSON.stringify(y)}`); break; }
      if (sec % 30 === 0) say(`${sec} с ${JSON.stringify(open)} врагов ${x.foes} ${x.bot.job} @${x.at} hp ${x.hp} | ${y.bot.job} @${y.at} hp ${y.hp} | ${JSON.stringify(x.train)}`);
    }
    const load = (cpu() - c0) / Math.max(1, sec - 1) * 100, kb = (x.bytes + y.bytes - b0) / Math.max(1, sec - 1) / 1024 / 2; let mb = 0; try { mb = Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${host.pid}/status`, 'utf8'))[1]) / 1024; } catch { /* не Linux */ }
    await shots('end'); const end = [x.bot, y.bot];
    say(`${sec} с игры за ${Math.round((Date.now() - t0) / 1000)} с; хост ${load.toFixed(1)} % ядра на секунду игры, ${mb.toFixed(0)} МБ; сеть ${kb.toFixed(1)} КБ/с на игрока; падали ${end.map((e) => e.downs).join(' и ')}, вставали ${end.map((e) => e.ups ?? 0).join(' и ')}, сервер возвращал на место ${end.map((e) => e.places).join(' и ')}, упирались ${end.map((e) => e.stuck ?? 0).join(' и ')}`);
    if (load > 3) bad.push(`хост ${load.toFixed(1)} % ядра, потолок 3 % (на Air проверить отдельно)`); if (mb > 60) bad.push(`хост ${mb.toFixed(0)} МБ, потолок 60`); if (kb > 30) bad.push(`сеть ${kb.toFixed(1)} КБ/с, потолок 30`);
    if (args.includes('--meek') && !parts) { const d = end[0].downs + end[1].downs, u = (end[0].ups ?? 0) + (end[1].ups ?? 0); if (!d) bad.push('никто не упал: подъём не проверен'); else if (!u) bad.push(`упали ${d} раз, никого не подняли`); }
    for (const e of end) { if (e.error) bad.push(`мозг: ${e.error}`); if (e.nudged) bad.push('клиент не прислал ready, за него это сделал мозг'); } if (!done) bad.push(`не дошли за ${sec} с игры, стоим на ${quest}`);
  } catch (e) { bad.push(String(e.stack ?? e).slice(0, 400)); } finally { for (const p of two) bad.push(...p.errors); await b.close(); host.kill('SIGTERM'); await sleep(200); }
  if (/panic|fatal/i.test(log)) bad.push(`хост: ${log.slice(-600)}`);
  return { name, bad: [...new Set(bad)], seen, done };
}

const list = parts ? readdirSync(parts).filter((f) => /^save-.*\.json$/.test(f)).map((f) => [f.slice(5, -5), join(parts, f)]).filter(([n]) => !only || only.includes(n)) : seeds.map((s) => [`ночь-${s}`, null, s]), queue = [...list], all = []; let code = 0;
await Promise.all(Array.from({ length: Math.min(Number(flag('jobs', '4')), queue.length) }, async () => { for (let q; (q = queue.shift()); ) all.push(await play(q[0], q[1], !!parts, q[2] ?? seeds[0])); }));
rmSync(tmp, { recursive: true, force: true });
for (const r of all) { console.log(`${r.done ? 'да ' : 'НЕТ'} ${r.name}: ${r.seen.map(([q, s]) => `${q} ${s} с`).join(', ')}`); for (const e of r.bad) { code = 1; console.log(`    беда: ${e}`); } }
process.exit(code || !all.length ? 1 : 0);
