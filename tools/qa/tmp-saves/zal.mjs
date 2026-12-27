// Снимки караулки и зеркала главы 3 на живом хосте с сохранения. node tools/qa/ch3-hut.mjs <сохранение>
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { launch } from '../page.mjs';
const P = JSON.parse(readFileSync('assets/world/ch3.json', 'utf8')).points, sleep = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync('out/hut', { recursive: true });
if (spawnSync('go', ['build', '-o', '/tmp/ch3-zal', './cmd/karpaty'], { cwd: 'server' }).status) process.exit(1);
const props = JSON.parse(readFileSync('data/chapters/ch3.json', 'utf8')).props, b = await launch({ gpu: true }), hut = [P.lamp.x + 2.6, P.lamp.z - 0.1];
await Promise.all([['зал', null, ['station3']], ['дзеркало', null, ['mirror']]].map(async ([n, at, see], k) => {
  const s = JSON.parse(readFileSync(process.argv[2], 'utf8')), save = `/tmp/ch3-zal-${k}.json`, t = props.find((p) => p.type === see[0]), q = P[t?.point] ?? P.lamp, yaw = q.yaw ?? 0; at ??= [q.x + Math.sin(yaw) * 4, q.z + Math.cos(yaw) * 4];
  s.players.forEach((p) => { p.Frame = see[0] === 'bra' ? 2 : 0; p.X = at[0] + p.Hero * (p.Frame ? 0.2 : 0.5); p.Y = p.Frame ? 1.05 : q.y ?? 0; p.Z = at[1]; }); writeFileSync(save, JSON.stringify(s)); const port = 19460 + k, h = spawn('/tmp/ch3-zal', ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-personal', '/tmp/нет.json'], { stdio: 'ignore' }), c = await b.newContext({ viewport: { width: 1194, height: 834 } }), p = await c.newPage();
  try {
    p.on('pageerror', (e) => console.log(n, 'ошибка', e.message)); await p.addInitScript(() => localStorage.setItem('kin.lit', '1')); for (let i = 0; i < 80 && !(await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false)); i++) await sleep(100);
    await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=0&name=A&q=high&dpr=1`); await p.waitForFunction(() => globalThis.karpaty?.game?.placed && document.documentElement.dataset.ready === '1', null, { timeout: 90000 }); await sleep(2000);
    const look = () => p.evaluate((see) => { const z = globalThis.karpaty, h = z.game.hero, f = z.net.state.frames[2], bra = { x: f.x - 1.025 * Math.cos(f.yaw), y: f.y + 2.15, z: f.z + 1.025 * Math.sin(f.yaw), name: 'bra' }, o = z.game.eyes.pos, l = z.game.beings.list, e = see[0] === 'bra' ? bra : l.find((x) => x.name === see[0]) ?? l.find((x) => see.includes(x.name)); if (e) { const x = e.x - o.x, y = e.y + 0.4 - o.y, w = e.z - o.z; h.yaw = Math.atan2(x, w) - (h.frame ? f.yaw : 0); h.pitch = Math.atan2(y, Math.hypot(x, w)); } return { at: [h.at.x, h.at.y, h.at.z].map((v) => +v.toFixed(2)), things: l.filter((x) => x.kind === 5 || x.kind === 3 && x.d2 < 9).filter((x) => x.d2 < 16).map((x) => `${x.name} ${x.x.toFixed(2)},${x.y.toFixed(2)},${x.z.toFixed(2)} пол ${z.world.height(x.x, x.z).toFixed(2)}`), deed: z.game.reach.deed }; }, see);
    await look(); await p.keyboard.press('KeyF', { delay: 60 }); await sleep(900); console.log(n, JSON.stringify(await look())); await sleep(500); await p.screenshot({ path: `out/hut/${k}-${n}.jpg`, quality: 88 });
  } catch (e) { console.log(n, String(e).slice(0, 300)); } finally { await c.close(); h.kill('SIGTERM'); }
})); await b.close();
