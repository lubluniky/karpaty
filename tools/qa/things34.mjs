// Главы 3 и 4 глазами игрока: каждая вещь с подхода и вплотную. Сервер настоящий, поезд ставим правкой сохранения, героя переставляем сами и ходы серверу не шлём.
//   tools/qa/gpu.sh m2things --run 'node tools/qa/things34.mjs --only 3,4'      --view hut,lever  часть кадров; --size 1194x834@2; кадры и числа в out/things34/
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, openFrozen, stats } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [size, dpr] = flag('size', '1194x834@1.5').split('@'), only = flag('only', '3,4').split(',').map(Number), pick = flag('view')?.split(','), out = flag('out', 'out/things34'); mkdirSync(out, { recursive: true });
// from, to: [s, d, высота] вдоль пути и вбок; ent: вещь, off: [вправо, вперёд от неё], h: куда смотреть над её нулём; frame: место в вагоне.
const V = {
  3: [
    { at: 175, v: [
      { n: '01-portal-track', from: [205, 1.6], to: [240, 0, 2.6] }, { n: '02-portal-side', from: [228, -5], to: [241, 0, 2.5] }, { n: '03-portal-cab', frame: [1, 0.55, -2.2], to: [240, 0, 2.6] } ] },
    { at: 1000, v: [
      { n: '10-hall-down', from: [1003, -5.5], to: [960, -6.5, 1.7] }, { n: '11-hall-up', from: [985, -5.5], to: [1030, -6.5, 1.7] }, { n: '13-corner-6', ent: 'station3', off: [2.2, 5.5], h: 1.4 }, { n: '13b-corner-2', ent: 'station3', off: [-1.2, 2.4], h: 1.1 }, { n: '13c-corner-clock', ent: 'station3', off: [1.1, 1.7], h: 1.95 }, { n: '13d-corner-along', ent: 'station3', off: [-6.5, 1.6], h: 1.4 }, { n: '13e-corner-edge', ent: 'station3', off: [2.9, 1.5], h: 0.5 }, { n: '12-hall-platform', from: [992, -2.9], to: [1002, -9, 1.6] },
      { n: '13-place3', ent: 'place3', off: [0.4, 4.2], h: 1.0 }, { n: '14-place3-near', ent: 'place3', off: [0.2, 1.3], h: 1.2 }, { n: '15-crates', from: [998.6, -5.8], to: [1000.8, -8.2, 0.4] }, { n: '16-logs', from: [1010, -5.2], to: [1010, -7.8, 0.5] }, { n: '17-coal', from: [962.5, -5.4], to: [962, -7.6, 0.3] }, { n: '18-pond', from: [1024.5, -5], to: [1028, -6.4, 0] },
      { n: '20-mirror', ent: 'mirror', off: [0.6, 4], h: 1.5 }, { n: '21-gallery-in', from: [971, -6.5], to: [970.5, -14, 1.5] }, { n: '22-gallery', from: [970, -15], to: [972, -21, 1.4] }, { n: '23-gallery-long', from: [979, -24], to: [994, -26, 1.5] }, { n: '24-gallery-far', from: [1016, -21.5], to: [1021, -14, 1.5] },
      { n: '30-hut', from: [994.2, -26.4], to: [994.2, -32, 1.1] }, { n: '31-hut-left', from: [994, -31.4], to: [994.4, -26.5, 1.4] }, { n: '32-box', ent: 'lamp_box', off: [0, 1.6], h: 0.6 }, { n: '33-box-near', ent: 'lamp_box', off: [0.2, 0.85], h: 0.65 }, { n: '34-table', ent: 'guard_table', off: [0, 1.7], h: 0.75 }, { n: '35-log-near', ent: 'guard_log', off: [0, 0.6], h: 0 }, { n: '36-keys', ent: 'guard_keys', off: [0, 1.8], h: 0 }, { n: '37-keys-near', ent: 'guard_keys', off: [0.05, 0.75], h: -0.02 },
      { n: '40-saloon', frame: [2, 0, -0.6], look: [0, 1.6, 4] }, { n: '41-seat', frame: [2, 0, 0.9], look: [-0.7, 1.6, 1.7] }, { n: '42-ticket', frame: [2, -0.15, 1.5], look: [-0.62, 1.6, 1.7] }, { n: '43-lamp', frame: [2, 0, 0.6], look: [0, 3.0, 1.9] }, { n: '44-window', frame: [2, -0.3, 1.5], to: [986, -9, 1.7] } ] },
    { at: 1800, v: [{ n: '50-snow-portal', from: [1790, 1.8], to: [1760, 0, 2.6] }, { n: '51-suitcases', from: [1770, 2.6], to: [1773, 4.8, 0.2] }] },
  ],
  4: [
    { at: 200, v: [{ n: '01-tunnel', from: [178, 2.4], to: [118, 0, 2.6] }] },
    { at: 560, v: [{ n: '02-cab-240', frame: [1, 0.55, -2.2], to: [806, 0, 2.5] }, { n: '03-repeater', frame: [1, 0.35, -2.4], ent: 'repeater', h: 0 }, { n: '04-repeater-near', frame: [1, 0.55, -1.65], ent: 'repeater', h: 0 }] },
    { at: 700, v: [{ n: '05-cab-100', frame: [1, 0.55, -2.2], to: [806, 0, 2.5] }] },
    { at: 760, v: [
      { n: '10-path', from: [768, -2.6], to: [806, -4, 1.8] }, { n: '11-pointer-20', ent: 'pointer', off: [1.5, -20], h: 2.4 }, { n: '12-pointer-7', ent: 'pointer', off: [1, -7], h: 2.2 }, { n: '13-pointer-near', ent: 'pointer', off: [0.3, -2.2], h: 1.8 }, { n: '13b-pointer-back', ent: 'pointer', off: [0.6, 3], h: 2 }, { n: '13c-pointer-lever', from: [805.5, -3.6], ent: 'pointer', h: 2.2 }, { n: '14-lever-6', from: [798.5, -3.8], to: [804, -4.4, 0.8] }, { n: '15-lever-2', ent: 'lever', off: [0.9, 1.9], h: 0.7 }, { n: '16-lever-near', ent: 'lever', off: [0.5, 1.0], h: 0.6 }, { n: '16b-lever-side', ent: 'lever', off: [-1.5, -0.8], h: 0.6 },
      { n: '17-points', from: [797, 0.9], to: [802.5, 0, 0] }, { n: '18-stub', from: [815, 1.6], to: [846, 10.5, 1] }, { n: '19-buffer', from: [838, 7], to: [846, 10.5, 0.7] }, { n: '20-buffer-near', from: [843.4, 9], to: [846, 10.5, 0.9] }, { n: '21-speaker', ent: 'speaker', off: [0.8, 3.5], h: 1.8 }, { n: '21b-speaker-near', ent: 'speaker', off: [0.2, 1.4], h: 1.7 }, { n: '21c-speaker-lever', ent: 'speaker', off: [-1.2, -3.2], h: 2.2 }, { n: '22-cases', from: [809.5, -4.6], to: [812.5, -6.6, 0.2] }, { n: '23-logs', from: [747, -7.5], to: [748, -10.5, 0.4] } ] },
    { at: 761, stage: 2, v: [{ n: '16c-lever-locked', ent: 'lever', off: [0.9, 1.9], h: 0.7 }, { n: '13d-pointer-straight', ent: 'pointer', off: [1, -7], h: 2.2 }] },
    { at: 1010, v: [
      { n: '30-column-7', from: [996, -5.5], to: [1005, -3.6, 1.8] }, { n: '31-column-2', ent: 'watertower', off: [0.9, 2.0], h: 1.3 }, { n: '32-column-near', ent: 'watertower', off: [0.6, 1.1], h: 1.2 }, { n: '33-column-up', ent: 'watertower', off: [1.4, 2.6], h: 3.0 }, { n: '34-hut-far', from: [1000, -5.5], to: [1006, -15, 1.6] }, { n: '35-hut-near', from: [1004, -10], to: [1006, -15, 1.6] }, { n: '36-hut-in', point: 'stand_inside_hut_3', lift: 0.32, to2: 'hut_stove', h: -0.2 }, { n: '37-hut-table', point: 'stand_inside_hut_3', lift: 0.32, to2: 'guard_book', h: -0.1 }, { n: '38-hut-book', point: 'guard_book', back: 0.7, lift: 0.32, to2: 'guard_book', h: 0 }, { n: '39-hut-bed', point: 'stand_inside_hut_3', lift: 0.32, to2: 'hut_bed', h: 0 },
      { n: '40-coal', from: [981, -11.5], to: [980, -15, 0.3] }, { n: '41-semaphore', from: [1011, 1.8], to: [1018, 0.8, 3] }, { n: '42-crates', from: [1001.5, -8.6], to: [999.5, -10.5, 0.4] } ] },
    { at: 1600, go: 8, v: [{ n: '50-viaduct-back', frame: [3, 0, -4.7], look: [0, 1.6, -20] }, { n: '51-viaduct-cab', frame: [1, 0.55, -2.2], look: [0.2, 2.6, 20] }, { n: '52-viaduct-window', frame: [2, -0.3, 0.7], look: [6, 1.9, 0.7] }] },
    { at: 1130, v: [{ n: '53-viaduct-gate', from: [1132, 2.2], to: [1175, 0, 0.5] }, { n: '54-viaduct-edge', from: [1149, 2.4], to: [1190, 3, -2] }] },
  ],
};
const tmp = mkdtempSync(join(tmpdir(), 'th34-')), exe = join(tmp, 'host'), built = spawnSync('go', ['build', '-p', '4', '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status) { console.error('хост не собрался', built.stderr); process.exit(1); }
const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
const b = await launch({ gpu: true }), rep = []; let bad = 0;
async function host(ch, save, fresh) {
  const port = await free(), url = `http://127.0.0.1:${port}/`, h = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-personal', join(tmp, 'none.json'), '-quiet', '-seed', '7', ...(fresh ? ['-new', '-chapter', String(ch)] : [])], { stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; h.stdout.on('data', (x) => (log += x)); h.stderr.on('data', (x) => (log += x));
  for (let i = 0; i < 100; i++) { if (await fetch(url).then((r) => r.ok, () => false)) break; await sleep(50); }
  const p = await openFrozen(b, url, { page: 'index.html?auto=1&q=high' }, { size, dpr: Number(dpr), frozen: false });
  return { p, stop: async () => { for (const e of new Set(p.errors)) { console.log('консоль:', e.slice(0, 200)); bad = 1; } await p.close(); await new Promise((r) => { h.once('exit', r); h.kill('SIGTERM'); }); if (/panic|fatal/i.test(log)) { console.log(log.slice(-400)); bad = 1; } } };
}
// Сцены идут рядом, до четырёх сразу: у каждой свой сервер и своя страница, браузер один.
const jobs = [], run = async () => { for (let j; (j = jobs.shift());) await j(); };
await Promise.all(only.map(async (ch) => {
  const first = join(tmp, `first${ch}.json`), h0 = await host(ch, first, true); await sleep(800); await h0.stop();
  for (const g of V[ch]) {
    const list = g.v.filter((q) => !pick || pick.some((k) => q.n.includes(k))); if (!list.length) continue; jobs.push(async () => {
    const d = JSON.parse(readFileSync(first, 'utf8')); for (const t of [d.train, d.rules.Engine]) { t.S = g.at; t.V = g.go ?? 0; t.Throttle = g.go ? 60 : 0; t.Brake = g.go ? 0 : 100; } for (const p of d.players) { p.Frame = 2; p.X = 0; p.Y = 1.05; p.Z = 0; p.PData.Off = false; } // фонарь горит, как у игрока
    if (ch === 4 && g.at >= 560) d.rules.Ch4.Stage = g.stage ?? (g.go ? 5 : g.at > 1100 ? 4 : g.at > 800 ? 3 : 1); // до будки игрок видит стрелку в тупик
    const save = join(tmp, `s${ch}-${g.at}.json`); writeFileSync(save, JSON.stringify(d)); const { p, stop } = await host(ch, save, false);
    await p.evaluate(() => { const z = globalThis.karpaty; z.net.sendMove = () => {}; const ui = document.getElementById('ui'); if (ui) ui.style.visibility = 'hidden'; const s = z.net.state.self, k = (s.slots ?? []).findIndex((q) => z.net.state.items[q.item] === 'flashlight'); if (k >= 0) z.net.act({ do: 7, n: k }); }); await sleep(1200); await p.evaluate(() => { const s = globalThis.karpaty.net.state, me = s.entities.get(s.me); if (me && !(me.state & 1)) globalThis.karpaty.net.act({ do: 13 }); }); await sleep(400);
    for (const q of list) {
      const place = () => p.evaluate((q) => {
        const z = globalThis.karpaty, w = z.world, s = z.net.state, h = z.game.hero, r = { x: 0, y: 0, z: 0, yaw: 0 }, at = (ss, d) => { w.railAt(ss, r); return [r.x + Math.cos(r.yaw) * d, r.z - Math.sin(r.yaw) * d]; };
        const e = q.ent && [...s.entities.values()].find((x) => x.typeName === q.ent); if (q.ent && !e) return `нет вещи ${q.ent}: ${[...new Set([...s.entities.values()].map((x) => x.typeName))].join(' ')}`;
        let to; if (q.to) { const [x, zz] = at(q.to[0], q.to[1]); w.railAt(q.to[0], r); to = [x, (Math.abs(q.to[1]) > 2 ? w.height(x, zz) : r.y) + q.to[2], zz]; } else if (e) to = [e.wx, e.wy + (q.h ?? 0), e.wz]; else if (q.to2) { const m = w.point(q.to2); to = [m.x, m.y + q.h, m.z]; }
        else if (q.look) { const f = s.frames[q.frame[0]], c = Math.cos(f.yaw), n = Math.sin(f.yaw), [x, y, zz] = q.look; to = [f.x + x * c + zz * n, f.y + y, f.z - x * n + zz * c]; }
        const poses = s.frames; if (q.frame) h.place(q.frame[0], q.frame[1], 1.05, q.frame[2], 0, poses, w);
        else { let x, zz, y = 0; if (q.from) [x, zz] = at(...q.from); else if (q.point) { const m = w.point(q.point), k = q.back ?? 0; x = m.x + Math.sin(m.yaw) * k; zz = m.z + Math.cos(m.yaw) * k; y = q.lift ?? 0; } else { const c = Math.cos(e.wyaw), n = Math.sin(e.wyaw), [a, f] = q.off; x = e.wx + a * c + f * n; zz = e.wz - a * n + f * c; } h.place(0, x, y, zz, 0, poses, w); }
        const o = { x: h.at.x, y: h.at.y + 1.62, z: h.at.z }, dx = to[0] - o.x, dz = to[2] - o.z; h.yaw = Math.atan2(dx, dz) - (h.frame ? poses[h.frame].yaw : 0); h.pitch = Math.atan2(to[1] - o.y, Math.hypot(dx, dz)); return [o.x, o.y, o.z, ...to].map((v) => +v.toFixed(2)).join(' ');
      }, q);
      const r = await place(); await sleep(g.go ? 700 : 1100); if (!g.go) await place(); else await place(); await sleep(250); const st = await stats(p), deed = await p.evaluate(() => { const r = globalThis.karpaty.game.reach; return [r.deed, r.seen?.name].join(' '); });
      await p.screenshot({ path: `${out}/ch${ch}-${q.n}.jpg`, quality: 88 }); rep.push({ ch, n: q.n, calls: st.calls, tris: st.tris, deed, at: r }); console.log(`${ch}-${q.n}\t${st.calls} вызовов\t${Math.round(st.tris / 1000)} тыс.\t${deed}\t${r}`);
    }
    await stop(); });
  }
}));
await Promise.all(Array.from({ length: Number(flag('jobs', '4')) }, run));
await b.close(); rmSync(tmp, { recursive: true, force: true }); writeFileSync(`${out}/report.json`, JSON.stringify(rep, null, 1)); process.exit(bad);
