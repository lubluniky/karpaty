// Бот-пара проходит главу на настоящем хосте: две страницы Хромиума, у каждой свой мозг (brain.js). Время настоящее, глава идёт 10–17 минут.
//   tools/qa/gpu.sh pair --run 'node tools/qa/pair.mjs --cap 20'            с начала, на каждом новом задании кладёт сохранение в out/pair/save-<задание>.json
//   tools/qa/gpu.sh pair --run 'node tools/qa/pair.mjs --parts out/pair --cap 5'  все отрезки сразу, каждый со своего сохранения до следующего задания
// Код 1: глава не пройдена, задание стоит дольше --stall секунд (240), ошибка в консоли, хост или сеть вышли за потолки GAME.md.
import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const cap = Number(flag('cap', '20')) * 60e3, stall = Number(flag('stall', '240')) * 1e3, out = flag('out', 'out/pair'), parts = flag('parts'), exe = join(process.cwd(), 'karpaty-host'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });
const built = spawnSync('go', ['build', '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status !== 0) { console.error('хост не собрался', built.error ?? built.stderr); process.exit(1); }
const brain = readFileSync(new URL('./brain.js', import.meta.url), 'utf8');

async function play(name, from, port, stopAfter) {
  const say = (t) => console.log(`[${name}] ${t}`), bad = [], dir = mkdtempSync(join(tmpdir(), 'pair-')), save = join(dir, 'save.json'); if (from) copyFileSync(from, save);
  const host = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', '7', ...(from ? [] : ['-new'])], { stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; host.stdout.on('data', (b) => (log += b)); host.stderr.on('data', (b) => (log += b));
  const b = await launch(), t0 = Date.now(), sec = () => ((Date.now() - t0) / 1000).toFixed(0); let bytes = 0;
  const cpu = () => { try { const f = readFileSync(`/proc/${host.pid}/stat`, 'utf8').split(') ')[1].split(' '); return (Number(f[11]) + Number(f[12])) / 100; } catch { return 0; } };
  const open = async (who, hero, w, h) => {
    const c = await b.newContext({ viewport: { width: w, height: h } }), p = await c.newPage(); p.who = who;
    p.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load|assets\/models/.test(m.text())) bad.push(`${who}: ${m.text().slice(0, 300)}`); }); p.on('pageerror', (e) => bad.push(`${who}: ${e.message}`));
    const cdp = await c.newCDPSession(p); await cdp.send('Network.enable'); cdp.on('Network.webSocketFrameReceived', (e) => (bytes += e.response.payloadData.length * 0.75));
    await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=${hero}&name=${who}&q=low&dpr=0.5`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 }); await p.addScriptTag({ content: brain }); return p;
  };
  let done = false; const seen = [];
  try {
    for (let i = 0; i < 60; i++) { if (await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)) break; await sleep(200); }
    const two = await Promise.all([open('Перший', 0, 640, 448), open('Друга', 1, 608, 280)]); await Promise.all(two.map((p, i) => p.evaluate((f) => globalThis.startBrain(f), i === 0)));
    const c0 = cpu(), w0 = Date.now(), b0 = bytes; let last = '', moved = Date.now(), quest = '';
    while (Date.now() - t0 < cap) {
      await sleep(1000);
      const [x, y] = await Promise.all(two.map((p) => p.evaluate(() => { const s = karpaty.net.state, h = karpaty.game.hero; return { q: s.quests.map((q) => [q.id, q.step, q.n, q.done]), chapter: s.chapter, link: s.link, bot: { ...bot }, at: [h.frame, +h.x.toFixed(1), +h.z.toFixed(1)], hp: s.self.hp, train: { s: Math.round(s.train.s), v: +s.train.v.toFixed(1), p: Math.round(s.train.pressure), fire: Math.round(s.train.fire) } }; })));
      const open = x.q.filter((q) => !q[3]), now = open.map((q) => q[0]).join('+') || 'ничего', mark = JSON.stringify([x.q, Math.floor(x.train.s / 30), Math.floor(x.train.p / 10)]);
      if (now !== quest) {
        if (quest) { seen.push([quest, Number(sec())]); say(`${sec()} с: ${quest} → ${now}`); await two[0].screenshot({ path: `${out}/${name}-${now}.png` }).catch(() => {}); if (existsSync(save) && !from) setTimeout(() => { try { copyFileSync(save, `${out}/save-${now}.json`); } catch { /* хост пишет */ } }, 12000); if (stopAfter && quest !== '') { done = true; break; } }
        quest = now;
      }
      if (x.chapter > 1 || (x.q.length && !open.length)) { done = true; say(`${sec()} с: глава пройдена`); break; }
      if (mark !== last) { last = mark; moved = Date.now(); } else if (Date.now() - moved > stall) { bad.push(`застряли на ${now}: ${JSON.stringify(x)} ${JSON.stringify(y)}`); break; }
      if (Number(sec()) % 30 === 0) say(`${sec()} с ${JSON.stringify(open)} ${x.bot.job} @${x.at} hp ${x.hp} | ${y.bot.job} @${y.at} hp ${y.hp} | поезд ${JSON.stringify(x.train)}`);
    }
    const wall = (Date.now() - w0) / 1000, load = (cpu() - c0) / wall * 100, kb = (bytes - b0) / wall / 1024 / 2; let mb = 0; try { mb = Number(/VmRSS:\s+(\d+)/.exec(readFileSync(`/proc/${host.pid}/status`, 'utf8'))[1]) / 1024; } catch { /* не Linux */ }
    const end = await Promise.all(two.map((p) => p.evaluate(() => ({ ...bot, link: karpaty.net.state.link })))); await Promise.all(two.map((p, i) => p.screenshot({ path: `${out}/${name}-end-${i}.png` }).catch(() => {})));
    say(`хост ${load.toFixed(1)} % ядра, ${mb.toFixed(0)} МБ; сеть ${kb.toFixed(1)} КБ/с на игрока; падали ${end.map((e) => e.downs).join(' и ')}, сервер возвращал на место ${end.map((e) => e.places).join(' и ')}`);
    if (load > 3) bad.push(`хост ${load.toFixed(1)} % ядра, потолок 3 % (на Air проверить отдельно)`); if (mb > 60) bad.push(`хост ${mb.toFixed(0)} МБ, потолок 60`); if (kb > 30) bad.push(`сеть ${kb.toFixed(1)} КБ/с, потолок 30`);
    for (const e of end) if (e.error) bad.push(`мозг: ${e.error}`); if (!done) bad.push(`не дошли за ${sec()} с, стоим на ${quest}`);
  } catch (e) { bad.push(String(e).split('\n')[0]); } finally { await b.close(); host.kill('SIGTERM'); await sleep(300); rmSync(dir, { recursive: true, force: true }); }
  if (/panic|fatal/i.test(log)) bad.push(`хост: ${log.slice(-600)}`);
  return { name, bad: [...new Set(bad)], seen, done };
}

const list = parts ? readdirSync(parts).filter((f) => /^save-.*\.json$/.test(f)).map((f) => [f.slice(5, -5), join(parts, f)]) : [['глава', null]];
const all = await Promise.all(list.map(([n, f], i) => play(n, f, 7800 + i, !!parts))); let code = 0;
for (const r of all) { console.log(`${r.done ? 'да ' : 'НЕТ'} ${r.name}: ${r.seen.map(([q, s]) => `${q} ${s} с`).join(', ')}`); for (const e of r.bad) { code = 1; console.log(`    беда: ${e}`); } }
process.exit(code);
