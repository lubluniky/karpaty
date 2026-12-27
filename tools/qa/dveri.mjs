// Проёмы вдвоём на настоящем сервере: один стоит у рации, второй ходит кабина → салон → кабина и к боковым дверям, под углом до 45° и мимо середины на 25 см. Потом меняются.
//   PART=doors, out или boiler — одна часть вместо трёх, каждая около минуты.
//   tools/qa/gpu.sh dveri --run '(cd server && go build -o ../karpaty-host ./cmd/karpaty) && node tools/qa/dveri.mjs'     код 1, если кто-то застрял. То же перебором без браузера: client/src/game/doors.test.ts.
import { NO_POLL } from './chrome.mjs';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { guard } from './alive.mjs';
import { ours } from './host.mjs';

const wait = (ms) => new Promise((f) => setTimeout(f, ms)), dir = mkdtempSync(join(tmpdir(), 'dveri-')), PORT = 31000 + (process.pid % 2000) * 5, hosts = []; process.on('exit', () => { for (const p of hosts) p.kill('SIGKILL'); });
const browser = guard(await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', NO_POLL, '--ignore-gpu-blocklist'] }));
const host = (save, port, ...a) => { const p = spawn('./karpaty-host', ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', '3', ...a], { stdio: 'ignore' }); hosts.push(p); return Object.assign(() => new Promise((f) => { p.once('exit', f); p.kill('SIGTERM'); }), { p }); };
const open = async (port, n) => { const p = await (await browser.newContext({ viewport: { width: 480, height: 320 } })).newPage(); p.bad = []; p.on('pageerror', (e) => p.bad.push(e.message)); await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&q=low&hero=${n}`, { timeout: 110000 }); await p.waitForFunction(() => document.documentElement.dataset.ready === '1' && globalThis.karpaty.game.placed, null, { timeout: 90000 }); return p; };
const first = join(dir, 'first.json'); { const down = host(first, PORT, '-new'); await ours(down.p, PORT); const two = await Promise.all([open(PORT, 0), open(PORT, 1)]); await wait(2000); await down(); for (const p of two) await p.close(); }

/** Ходит настоящей клавишей: встал на место, повернулся на угол, держит W, взгляд не правит. */
const go = async (part) => {
  const z = globalThis.karpaty, h = z.game.hero, s = z.net.state, frame = () => new Promise((f) => requestAnimationFrame(() => { nf++; f(); })), key = (code, on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code, bubbles: true })), bad = []; let n = 0, back = 0, worst = 0, nf = 0; const t00 = performance.now(); z.net.on('place', () => { back++; });
  const hold = async (yaw, ms, ok) => { const t0 = performance.now(); key('KeyW', true); while (performance.now() - t0 < ms && !ok()) { h.yaw = typeof yaw === 'function' ? yaw() : yaw; await frame(); } key('KeyW', false); const t = (performance.now() - t0) / 1000; while (h.hop >= 0) await frame(); return t; };
  // Последние 25 см до точки ставим сразу: на медленной карте шаг за кадр длиннее, и точно он не попадёт никогда.
  const to = async (f, x, y) => { await hold(() => h.frame === f ? Math.atan2(x - h.x, y - h.z) : Math.atan2(-h.x, h.frame > f ? 1 : -1), 5000, () => h.frame === f && Math.hypot(x - h.x, y - h.z) < 0.3); if (h.frame === f) { h.x = x; h.z = y; h.vx = h.vz = 0; } await frame(); };
  const WAYS = [['кабина → салон', 1, 0, -2.1, Math.PI, () => h.frame === 2], ['салон → кабина', 2, 0, 4.75, 0, () => h.frame === 1 && h.hop < 0 && h.z > -2.3], ['дверь справа', 1, -0.55, -2, -Math.PI / 2, () => h.canLeap && h.leap.kind === 'alight'], ['дверь слева', 1, 0.55, -2, Math.PI / 2, () => h.canLeap && h.leap.kind === 'alight'], ['салон → площадка', 2, 0, 3.6, 0, () => h.z > 4.6 || h.frame === 1], ['площадка → салон', 2, 0, 4.75, Math.PI, () => h.z < 3.9]];
  if (!part || part === 'doors') for (const [name, f, x, y, yaw, ok] of WAYS) for (const [off, deg] of [[0, 45], [0, -45], [0.25, 0], [-0.25, 0], [0.12, 30], [-0.12, -30]]) {
    await to(f, x + off * Math.cos(yaw), y - off * Math.sin(yaw)); for (let i = 0; i < 6; i++) await frame(); const sx = h.x, sz = h.z, t = await hold(yaw + deg * Math.PI / 180, 2000, ok); n++; if (!ok()) bad.push(`${name}, мимо на ${off}, угол ${deg}: из ${sx.toFixed(2)}, ${sz.toFixed(2)} застрял ${h.frame}: ${h.x.toFixed(2)}, ${h.z.toFixed(2)}`); else worst = Math.max(worst, t);
  }
  console.log(`хід: проёмы ${n}, застрял ${bad.length}, ${((performance.now() - t00) / 1000).toFixed(0)} с`);
  // Двадцать выходов ногами от рычага и из других мест кабины до земли и обратно, поезд стоит. Кнопок не жмём.
  const outs = [], ins = []; let hp = 0; if (!part || part === 'out') for (let i = 0; i < 20; i++) {
    const side = i % 2 ? 1 : -1, run = i % 4 > 1, [x, y] = [[0.27, -1.65], [0, -2.2], [0.4, -2.2], [-0.2, -1.75], [0, -1.65]][i % 5]; await to(1, x, y); if (run) key('ShiftLeft', true);
    const t = await hold(Math.atan2(side * 1.15 - h.x, -2 - h.z), 4000, () => !h.frame && h.hop < 0); if (run) key('ShiftLeft', false); if (h.frame) { bad.push(`ногами из ${x}, ${y} в дверь ${side}${run ? ', бегом' : ''}: не вышел, ${h.x.toFixed(2)}, ${h.z.toFixed(2)}`); continue; } outs.push(t);
    for (let k = 0; k < 20; k++) await frame(); const me = s.entities.get(s.me); if (me.frame) bad.push(`сервер считает, что герой ${me.frame} в вагоне`); hp = me.hp;
    const q = s.frames[1], c = Math.cos(q.yaw), w = Math.sin(q.yaw), gx = q.x + side * c - 2 * w, gz = q.z - side * w - 2 * c; const t2 = await hold(() => Math.atan2(gx - h.x, gz - h.z), 4000, () => h.frame === 1 && h.hop < 0); if (h.frame !== 1) bad.push(`назад в дверь ${side} не поднялся`); else ins.push(t2);
  }
  console.log(`хід: выходов ${outs.length}, назад ${ins.length}, ${((performance.now() - t00) / 1000).toFixed(0)} с`);
  // Машинист у котла шагает вбок к рации, тормозу и топке: на насыпь не роняет.
  let fell = 0, side = 0; if (!part || part === 'boiler') for (let i = 0; i < 20; i++) { side++; const [name, x, y] = [['рация', -0.86, -1.2], ['тормоз', 0.72, -1.31], ['топка', 0, -1.05]][i % 3], from = [[0, -1.63], [0.27, -1.63], [-0.3, -1.63], [0.3, -1.66]][i % 4], run = i % 2 > 0; await to(1, 0, -1.9); await to(1, ...from); if (run) key('ShiftLeft', true); await hold(Math.atan2(x - h.x, y - h.z), 1200, () => !h.frame); if (run) key('ShiftLeft', false); if (!h.frame) { fell++; bad.push(`от котла к «${name}» из ${from}${run ? ' бегом' : ''}: вышел на насыпь`); break; } }
  const m = z.game.beings.mate?.e; return { side, fps: Math.round(nf / (performance.now() - t00) * 1000), fell, outs, ins, hp, n, bad, back, worst, mate: m && [m.frame, +m.x.toFixed(2), +m.z.toFixed(2)] };
};
let code = 0;
await Promise.all([0, 1].map(async (who) => {
  const save = join(dir, `${who}.json`), j = JSON.parse(readFileSync(first, 'utf8')); for (const p of j.players) Object.assign(p, p.Hero === who ? { Frame: 1, X: 0, Y: 1.05, Z: -2 } : { Frame: 1, X: -0.6, Y: 1.05, Z: -1.65 }); writeFileSync(save, JSON.stringify(j));
  const down = host(save, PORT + 1 + who); await ours(down.p, PORT + 1 + who, { quiet: true }); const pages = await Promise.all([0, 1].map((n) => open(PORT + 1 + who, n))), r = await (pages[who].on('console', (m) => { if (m.text().startsWith('хід')) console.log(`   ${who}: ${m.text()}`); }), pages[who].evaluate(go, process.env.PART ?? '')), errs = pages.flatMap((p) => p.bad);
  if (r.bad.length || errs.length || !r.mate || Math.max(0, ...r.outs) > 3) code = 1; console.log(`${r.bad.length || errs.length || !r.mate ? 'ПЛОХО ' : 'хорошо'} герой ${who}: проходов ${r.n}, застрял ${r.bad.length}, самый долгий ${r.worst.toFixed(2)} с; ногами на землю ${r.outs.length} из 20, до ${Math.max(0, ...r.outs).toFixed(2)} с, назад ${r.ins.length}, до ${Math.max(0, ...r.ins).toFixed(2)} с, здоровье ${r.hp}; от котла вбок ${r.side}, сошёл ${r.fell}; кадров в секунду ${r.fps}, сервер возвращал ${r.back}, второй стоит ${r.mate} ${errs.slice(0, 2).join('; ')}`); for (const q of r.bad) console.log('   ' + q); await down();
}));
await browser.close(); process.exit(code);
