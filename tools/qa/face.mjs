// Камера не бывает внутри чужого: двое на настоящем хосте, безликий десять раз нападает вплотную, а игрок сам лезет ему в лицо.
//   tools/qa/gpu.sh face --run 'node tools/qa/face.mjs cab'      cab | salon | tree. Самый близкий кадр каждого нападения с обоих экранов — out/face/<место>-<номер>-<экран>.jpg
//   WHO=controller node tools/qa/face.mjs salon      вместо безликого другой: его отодвигают, но не поворачивают, поворот рисунка равен yaw сервера
// Правила боя настоящие. Временный файл проверки (go build -overlay, в репозитории его нет) только ставит нападающего рядом и лечит игроков.
// «по правилам» — где лицо оказалось бы без client/src/game/apart.ts. Код 1: кто-то ближе 0,55 м, нападений мало или ошибка в консоли.
import { NO_POLL } from './chrome.mjs';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { guard } from './alive.mjs';
import { ours } from './host.mjs';

const place = process.argv[2] ?? 'cab', N = Number(process.env.N ?? 10), wait = (ms) => new Promise((f) => setTimeout(f, ms)), dir = mkdtempSync(join(tmpdir(), 'face-')), exe = join(dir, 'host'), root = process.cwd(); mkdirSync('out/face', { recursive: true });
const FRAME = { cab: 1, salon: 2, tree: 0 }[place], rules = join(root, 'server/internal/rules/rules.go'), src = readFileSync(rules, 'utf8'), swapped = src.replace('\tr.monsters(dt)\n', '\tr.face()\n\tr.monsters(dt)\n'); if (swapped === src) { console.error('rules.go изменился: нет r.monsters(dt)'); process.exit(1); }
writeFileSync(join(dir, 'rules.go'), swapped); writeFileSync(join(dir, 'face.go'), `package rules
import ("math"; "karpaty/internal/game"; "os")
var faceN, faceT int
var faceE *game.Entity
func (r *Rules) face() {
	if len(r.g.Players) < 2 || os.Getenv("FACE") == "" { return }
	for _, p := range r.g.Players { if !p.Online { return }; hero(p).HP = r.d.Hero.HP }
	for _, e := range append([]*game.Entity(nil), r.mons...) { if e != faceE { r.vanish(e) } }
	if faceE != nil { m := mon(faceE); m.Nerve, m.Around, m.Known = 3, 0, 3 }
	if faceT++; faceT < game.Rate*5 { return }
	faceT = 0
	defer func() { if w := os.Getenv("WHO"); w != "" && faceE != nil { faceE.Type = r.d.tMonster + uint16(r.d.monsters.find(w)) } }()
	if faceE != nil { for _, e := range r.mons { if e == faceE { r.vanish(e); break } }; faceE = nil }
	i := faceN % len(r.g.Players); k := 0; faceN++
	for _, p := range r.g.Players {
		if k++; k-1 != i { continue }
		a := float64(faceN)*2.4; x, z := float32(math.Sin(a)*1.5), float32(math.Cos(a)*1.5)
		if p.Frame == 0 { faceE = r.appear(modeCome, p.WX+x, p.WZ+z); return }
		if faceE = r.appear(modeIn, p.WX, p.WZ); faceE == nil { return }
		c := &r.d.train.Frames[p.Frame-1]; to := p.Z + 1.3; if p.Frame == 1 && to > -1.3 { to = p.Z - 0.7 } else if faceN%4 > 1 && p.Frame != 1 { to = p.Z - 1.3 }
		if p.Frame == 1 && faceN%3 == 0 { r.g.SetFrame(faceE, 1, 0.75, c.Floor, -2); return } // дверь: из 0,65 м его перекидывало за спину
		r.g.SetFrame(faceE, p.Frame, 0.2, c.Floor, to)
	}
}
`);
const mod = readFileSync('server/go.mod', 'utf8').match(/^module (\S+)/m)[1]; writeFileSync(join(dir, 'face.go'), readFileSync(join(dir, 'face.go'), 'utf8').replace('karpaty/internal/game', `${mod}/internal/game`));
writeFileSync(join(dir, 'o.json'), JSON.stringify({ Replace: { [rules]: join(dir, 'rules.go'), [join(root, 'server/internal/rules/zz_face.go')]: join(dir, 'face.go') } }));
const built = spawnSync('go', ['build', '-overlay', join(dir, 'o.json'), '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status !== 0) { console.error('хост не собрался', built.error ?? built.stderr); process.exit(1); }
const hosts = []; process.on('exit', () => { for (const p of hosts) p.kill('SIGKILL'); });
const PORT = 20000 + (process.pid % 2000) * 5, host = (save, port, env, ...a) => { const p = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', '3', ...a], { stdio: ['ignore', 'ignore', 'pipe'], env: { ...process.env, ...env } }); p.log = ''; p.stderr.on('data', (b) => { p.log = (p.log + b).slice(-800); }); p.once('exit', (c) => { if (c) console.log(`хост вышел с кодом ${c}: ${p.log}`); }); hosts.push(p); return Object.assign(() => new Promise((f) => { p.once('exit', f); p.kill('SIGTERM'); }), { p }); };
const browser = guard(await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', NO_POLL, '--ignore-gpu-blocklist'] }));
const open = async (port, n, q) => { const c = await browser.newContext({ viewport: n ? { width: 912, height: 420 } : { width: 1194, height: 834 } }), p = await c.newPage(); p.bad = []; p.on('pageerror', (e) => p.bad.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning' && !/GPU stall|GL Driver/.test(m.text())) console.log(`страница ${n}: ${m.text().slice(0, 300)}`); }); let went = 0; p.on('framenavigated', () => { if (went++) console.log(`страница ${n} перезагрузилась: ${p.bad.slice(0, 2).join('; ')}`); }); await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&q=${q}&hero=${n}`, { timeout: 110000 }); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 90000 }); return p; };

/** В странице: смотрит на нападающего, через раз идёт прямо в него и бьёт. На каждое нападение помнит самый близкий кадр. */
const play = async ([n, n0]) => {
  const z = globalThis.karpaty, g = z.game, h = g.hero, s = z.net.state, cam = z.engine.camera, gl = z.engine.renderer.domElement, V = cam.position.constructor, key = (code, on) => window.dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code, key: code, bubbles: true }));
  const b = [...document.querySelectorAll('button')].find((q) => /Ледь бачу/.test(q.textContent)); b?.click();
  const c = document.createElement('canvas'); c.width = innerWidth; c.height = innerHeight; const d = c.getContext('2d'), rows = [], p = new V(), mates = { near: 9, rule: 9, melt: 9, melts: 0 }; let cur = null, tick = 0, hits = 0; const seen = new WeakSet(); let who = null; // номера сервер переиспользует, поэтому различаем по самой записи
 
  z.net.on('event', (e) => { if (cur && e.what === 1 && e.dst === cur.id) cur.hits++; if (cur && e.what === 1 && e.src === cur.id) cur.bites++; });
  const gap = (v) => { let near = 9, rule = 9; for (const b of ['head', 'chest']) { const o = v.root?.getObjectByName(b); if (!o) continue; p.setFromMatrixPosition(o.matrixWorld); const e = z.engine.origin ?? { x: 0, z: 0 }; void e; const x = p.x - cam.matrixWorld.elements[12], y = p.z - cam.matrixWorld.elements[14]; if (Math.abs(p.y - cam.matrixWorld.elements[13]) > 0.9) continue; near = Math.min(near, Math.hypot(x, y)); rule = Math.min(rule, Math.hypot(x - (v.sx ?? 0), y - (v.sz ?? 0))); } return [near, rule]; };
  const t0 = performance.now(); let walk = false; const go = (on) => { if (on !== walk) { walk = on; key('KeyW', on); } };
  while (rows.length < n && performance.now() - t0 < n * 5500 + 12000) {
    await new Promise((f) => requestAnimationFrame(f)); tick++;
    for (const q of g.beings.gone) if (q.kind === 2 && q.root) { const o = q.root.getObjectByName('head'); if (!o) continue; p.setFromMatrixPosition(o.matrixWorld); const w = cam.matrixWorld.elements; if (Math.abs(p.y - w[13]) > 0.8) continue; const a = Math.hypot(p.x - w[12], p.z - w[14]); if (a < 1.5) mates.melts++; mates.melt = Math.min(mates.melt, a); } // тающие
    const v = g.beings.list.find((q) => q.kind === 2 && q.root && !seen.has(q)) ?? g.beings.list.find((q) => q === who), m = g.beings.mate; if (m && m.e.frame === h.frame) { const [a, r] = gap(m); if (a < mates.near) { mates.near = a; mates.at = (m.e.anim & 127) + ' ' + (m.e.state & 2) + ' y' + (m.y - h.at.y).toFixed(1); } mates.rule = Math.min(mates.rule, r); }
    if (!v) { go(false); if (cur) { rows.push(cur); cur = null; } continue; }
    if (who !== v && v.root) { if (cur) { rows.push(cur); cur = null; } if (seen.has(v)) continue; seen.add(v); who = v; cur = { id: v.id, t: performance.now(), near: 9, rule: 9, hits: 0, bites: 0, anims: [], jpg: '', push: 0, turn: 0, aside: 0, door: h.frame === 1 && Math.abs(v.e.x - 0.75) < 0.1 && Math.abs(v.e.z + 2) < 0.1 }; if (cur.door && n0 === 0) { h.x = 0.1; h.z = -2; } }
    const age = performance.now() - cur.t, x = v.x + (v.sx ?? 0) - h.at.x, y = v.z + (v.sz ?? 0) - h.at.z; h.yaw += Math.atan2(Math.sin(Math.atan2(x, y) - h.wyaw), Math.cos(Math.atan2(x, y) - h.wyaw)) * 0.2; h.pitch = -0.05;
    go(!cur.door && (rows.length + n0) % 2 === 0 && age > 700 && age < (h.frame === 1 ? 1300 : 2600)); if (age > 2600 && tick % 45 === 0) { hits++; key('KeyF', true); z.net.act({ do: 0, id: v.id, yaw: h.yaw }); key('KeyF', false); }
    const a = v.e.anim & 127; if (cur.anims.at(-1) !== a) cur.anims.push(a); if (a !== 11) cur.push = Math.max(cur.push, Math.hypot(v.sx ?? 0, v.sz ?? 0)); const tw = v.root.rotation.y - v.e.yaw; if (Math.abs(v.root.rotation.x) < 1e-6) cur.turn = Math.max(cur.turn, Math.abs(Math.atan2(Math.sin(tw), Math.cos(tw))));
    { const ax = v.x - cam.position.x, az = v.z - cam.position.z, bx = ax + (v.sx ?? 0), bz = az + (v.sz ?? 0); if (Math.hypot(ax, az) > 0.45 && a !== 11) { const q = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)) * 57.3; if (q > cur.aside) { cur.aside = q; cur.where = `глаза ${h.x.toFixed(2)},${h.z.toFixed(2)} он ${v.e.x.toFixed(2)},${v.e.z.toFixed(2)} рисунок ${v.root.position.x.toFixed(2)},${v.root.position.z.toFixed(2)}`; } } }
    if (age < 250 || a === 11) continue; const [near, rule] = gap(v); cur.rule = Math.min(cur.rule, rule); if (near < cur.near) { if (near < cur.near - 0.02) { d.drawImage(gl, 0, 0, c.width, c.height); cur.jpg = c.toDataURL('image/jpeg', 0.86); } cur.near = near; const q = v.apart ?? {}; cur.at = `глаза ${h.x.toFixed(2)},${h.z.toFixed(2)} он ${v.e.x.toFixed(2)},${v.e.z.toFixed(2)} вагон ${h.frame}/${v.e.frame} сдвиг ${(q.x ?? 0).toFixed(2)},${(q.z ?? 0).toFixed(2)} рисунок ${v.root.position.x.toFixed(2)},${v.root.position.z.toFixed(2)} выпад ${(q.lean ?? 0).toFixed(2)} поза ${a}`; }
  }
  go(false); return { rows, mates, frame: h.frame, fps: tick / (performance.now() - t0) * 1000 };
};
const first = join(dir, 'first.json'); let spot = null;
{ const down = host(first, PORT, {}, '-new'); await ours(down.p, PORT); const [a] = await Promise.all([open(PORT, 0, 'low'), open(PORT, 1, 'low')]); await wait(1500);
  spot = await a.evaluate(() => { const w = globalThis.karpaty.world, h = globalThis.karpaty.game.hero.at, o = { x: 0, y: 0, z: 0 }; for (let r = 6; r < 40; r += 2) for (let k = 0; k < 24; k++) { const x = h.x + Math.sin(k / 24 * 6.283) * r, z = h.z + Math.cos(k / 24 * 6.283) * r, i = w.nearestObject(x, z, 2); if (i < 0 || w.objectType(i) !== 'spruce') continue; w.objectPos(i, o); if (Math.hypot(o.x - h.x, o.z - h.z) > 7) return [o.x, o.z, h.x, h.z]; } return null; });
  for (const c of browser.contexts()) await c.close(); await down(); }
const j = JSON.parse(readFileSync(first, 'utf8')), at = { cab: [[-0.35, -1.5], [0.4, -1.9]], salon: [[0, -0.6], [0, 0.7]] }[place];
for (const p of j.players) if (FRAME) Object.assign(p, { Frame: FRAME, X: at[p.Hero][0], Y: 1.05, Z: at[p.Hero][1] }); else { const [x, z, hx, hz] = spot, l = Math.hypot(hx - x, hz - z), a = Math.atan2(hx - x, hz - z) + (p.Hero ? 0.6 : -0.6); void l; Object.assign(p, { Frame: 0, X: x + Math.sin(a) * 1.2, Y: 0, Z: z + Math.cos(a) * 1.2 }); }
const save = join(dir, 'face.json'); writeFileSync(save, JSON.stringify(j)); const down = host(save, PORT + 1, { FACE: '1' }); await ours(down.p, PORT + 1);
const pages = await Promise.all([0, 1].map((n) => open(PORT + 1, n, 'high'))), got = await Promise.all(pages.map((p, n) => p.evaluate(play, [N, n]))); let ok = true;
got.forEach((t, n) => { t.rows.forEach((r, i) => { if (r.jpg) writeFileSync(`out/face/${place}-${i}-${n}.jpg`, Buffer.from(r.jpg.split(',')[1], 'base64')); delete r.jpg; });
  const near = Math.min(...t.rows.map((r) => r.near)), rule = Math.min(...t.rows.map((r) => r.rule)), good = t.rows.length >= N && near >= 0.45 && t.rows.every((r) => r.aside < 75 && r.push < 0.55) && t.mates.near >= 0.45 && t.mates.melt >= 0.5 && (!process.env.WHO || t.rows.every((r) => r.turn < 0.01)) && !pages[n].bad.length; ok &&= good;
  console.log(`${good ? 'хорошо' : 'ПЛОХО '} ${place}, экран ${n}: нападений ${t.rows.length}, лицо ближе всего ${near.toFixed(2)} м (по правилам ${rule.toFixed(2)}), внутри 0,55 м было бы ${t.rows.filter((r) => r.rule < 0.55).length}, сдвиг до ${Math.max(...t.rows.map((r) => r.push)).toFixed(2)} м, вбок до ${Math.max(...t.rows.map((r) => r.aside)).toFixed(0)}°, у двери ${t.rows.filter((r) => r.door).length}, напарник ${t.mates.near.toFixed(2)} в позе ${t.mates.at} (по правилам ${t.mates.rule.toFixed(2)}), тающий ${t.mates.melt.toFixed(2)} (кадров вблизи ${t.mates.melts}), укусов ${t.rows.reduce((a, r) => a + r.bites, 0)}, попаданий ${t.rows.reduce((a, r) => a + r.hits, 0)}, вагон ${t.frame}, ${t.fps.toFixed(0)} к/с ${pages[n].bad.slice(0, 2).join('; ')}`);
  for (const r of t.rows) console.log(`   ${r.door ? 'дверь ' : ''}${r.near.toFixed(2)} / ${r.rule.toFixed(2)}, сдвиг до ${r.push.toFixed(2)}, вбок ${r.aside.toFixed(0)}° (${r.where ?? ''}), лишний поворот ${r.turn.toFixed(2)}, укусов ${r.bites}, попаданий ${r.hits}, позы ${r.anims.join(' ')}; ${r.at}`); });
writeFileSync(`out/face/${place}.json`, JSON.stringify(got, null, 1)); await down(); await browser.close(); process.exit(ok ? 0 : 1);
