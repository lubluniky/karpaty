// Топор в углу кабины, первое дело пары: точка на видимой его части — кнопка «Взяти». Считает долю точек модели, где кнопки нет.
//   tools/qa/gpu.sh axe --run "node tools/qa/axe.mjs --save out-saves/save-axe.json"      сохранение на задании axe, его кладёт tools/qa/pair.mjs
// Настоящий хост и страница. Герой обходит кабину шагами, с каждого места взгляд идёт в видимые точки поверхности топора: заслонённое деталями кабины не в счёт. Код 1, если промахов больше --max (0,5 %).
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, copyFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, openFrozen } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, out = 'out/axe', sleep = (ms) => new Promise((r) => setTimeout(r, ms)), t0 = Date.now(), bad = [];
mkdirSync(out, { recursive: true }); const tmp = mkdtempSync(join(tmpdir(), 'axe-')), exe = join(tmp, 'host'), built = spawnSync('go', ['build', '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status !== 0) { console.error(built.stderr); process.exit(1); }
const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });

/** В странице: обойти места и посчитать. */
const measure = async () => {
  const a = globalThis.karpaty, g = a.game, h = g.hero, s = a.net.state, r = g.reach, tick = () => new Promise((f) => requestAnimationFrame(f)), v = g.beings.list.find((q) => q.name === 'axe'); if (!v?.root) return { why: 'топора нет' };
  const tris = (root, near) => { const list = []; root.updateWorldMatrix(true, true); const w0 = v.root.getWorldPosition(v.root.position.clone()), sh = [v.x - w0.x, v.y - w0.y, v.z - w0.z]; /* сцена может быть сдвинута относительно координат игры */ root.traverse((o) => { const G = o.geometry, P = G?.attributes?.position; if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !P) return; for (let q = o; q; q = q.parent) if (!q.visible) return; const m = o.matrixWorld, c = o.position.clone(), n = G.index ? G.index.count : P.count, at = (i) => { c.fromBufferAttribute(P, G.index ? G.index.getX(i) : i).applyMatrix4(m); return [c.x + sh[0], c.y + sh[1], c.z + sh[2]]; };
    const lim = Math.min(n, G.drawRange.start + G.drawRange.count); for (let i = G.drawRange.start; i + 2 < lim; i += 3) { const t = [at(i), at(i + 1), at(i + 2)]; if (!near || t.some((q) => Math.hypot(q[0] - near[0], q[1] - near[1], q[2] - near[2]) < 2.2)) list.push(t); } }); return list; };
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const ray = (o, d, list, far) => { for (const [p, q, w] of list) { const e = sub(q, p), f = sub(w, p), c = cross(d, f), k = dot(e, c); if (Math.abs(k) < 1e-9) continue; const t = sub(o, p), u = dot(t, c) / k; if (u < 0 || u > 1) continue; const z = cross(t, e), y = dot(d, z) / k; if (y < 0 || u + y > 1) continue; const l = dot(f, z) / k; if (l > 0.12 && l < far) return true; } return false; };
  const walk = async (x, z) => { for (let k = 0; k < 200; k++) { const dx = x - h.x, dz = z - h.z, l = Math.hypot(dx, dz); if (l < 0.02) break; const q = Math.min(1, 0.15 / l); h.x += dx * q; h.z += dz * q; await new Promise((f) => setTimeout(f, 30)); } await tick(); await tick(); };
  const stands = []; for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) for (const z of [-2.4, -2.1, -1.8]) stands.push([x, z]); stands.push([0, -2.7], [0, -2]);
  const res = [], won = {}; let miss = 0, all = 0;
  for (const [x, z] of stands) {
    await walk(x, z); const o = g.eyes.pos, eye = [o.x, o.y, o.z], mine = tris(v.root), centre = [v.x, v.y + 0.25, v.z], wall = tris(g.roll.groups[1], centre).filter((t) => !mine.some((m) => m[0][0] === t[0][0] && m[0][1] === t[0][1] && m[0][2] === t[0][2]));
    let n = 0, m = 0; const lost = []; for (const crouch of [0]) for (let i = 0; i < 400; i++) {
      const t = mine[Math.floor((i + 0.5) / 400 * mine.length)], u = ((i * 0.618) % 1) * 0.5, w = ((i * 0.383) % 1) * 0.5, p = [0, 1, 2].map((k) => t[0][k] * (1 - u - w) + t[1][k] * u + t[2][k] * w), d = sub(p, eye), l = Math.hypot(...d), e = d.map((q) => q / l); if (l > 2.4 || ray(eye, e, wall, l - 0.02)) continue;
      const dir = o.clone().set(...e); for (const assist of [0.04, 0.12]) { r.assist = assist; r.scan(h, { pos: o, dir }, g.world ?? a.world, s.frames); n++; if (r.deed !== 'pick' || r.seen !== v) { m++; const k = r.deed === 'pick' ? r.seen.name : r.deed === 'none' ? 'ничего' : `${r.deed} ${r.seen?.name ?? ''}`; won[k] = (won[k] ?? 0) + 1; lost.push(+(p[1] - v.y).toFixed(2)); } }
    }
    miss += m; all += n; res.push({ x: +h.x.toFixed(2), z: +h.z.toFixed(2), n, m, low: lost.length ? Math.min(...lost) : null, high: lost.length ? Math.max(...lost) : null });
  }
  const o = g.eyes.pos, w0 = v.root.getWorldPosition(v.root.position.clone()); return { dbg: [h.frame, o.x, o.y, o.z, v.x, v.y, v.z, w0.x, w0.y, w0.z].map((q) => +q.toFixed(2)).join(' '), res, won, miss, all, tris: tris(v.root).length, at: [v.e.x, v.e.y, v.e.z, v.e.yaw], quest: s.quests.filter((q) => !q.done).map((q) => `${q.id}.${q.step}`).join() };
};
const dir = mkdtempSync(join(tmp, 'g-')), file = join(dir, 'save.json'), port = await free(); copyFileSync(flag('save'), file);
const host = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', file, '-quiet', '-seed', '7'], { stdio: 'ignore' }), base = `http://127.0.0.1:${port}/`, b = await launch();
try {
  for (let i = 0; i < 100 && !(await fetch(base).then((r) => r.ok, () => false)); i++) await sleep(100);
  const sizes = ['912x420', '1194x834'], two = await Promise.all(sizes.map((size, i) => openFrozen(b, base, { page: `index.html?auto=1&hero=${i}&name=${i ? 'Друга' : 'Перший'}&q=high&dpr=1` }, { size, touch: true, frozen: false })));
  await Promise.all(two.map((p) => p.waitForFunction(() => globalThis.karpaty?.game.placed && globalThis.karpaty.net.state.entities.size > 5, null, { timeout: 60000 }))); const p = two[0]; await sleep(2500);
  const q = await p.evaluate(measure); if (q.why) throw new Error(q.why);
  console.log(q.dbg); console.log(`задание ${q.quest}, топор ${q.at}, треугольников ${q.tris}`); for (const w of q.res) console.log(`место ${w.x}, ${w.z}: точек ${w.n}, без кнопки ${w.m}${w.m ? `, высоты ${w.low}…${w.high} м` : ''}`);
  const part = q.miss / Math.max(1, q.all) * 100; console.log(`ИТОГ: точка на топоре, а «Взяти» нет: ${q.miss} из ${q.all}, ${part.toFixed(2)} %. Вместо неё: ${JSON.stringify(q.won)}`); if (q.all < 1000) bad.push(`видимых точек мало: ${q.all}`); if (part > Number(flag('max', '0.5'))) bad.push('промахов больше порога');
  // Глазами: точка на обухе, на середине и на конце топорища; слово читаем с экрана.
  for (const [tag, up] of [['верх', 0.56], ['середина', 0.25], ['низ', -0.08]]) { const w = await p.evaluate(async (up) => { const a = globalThis.karpaty, h = a.game.hero, v = a.game.beings.list.find((q) => q.name === 'axe'), c = v.root.localToWorld(v.root.position.clone().set(0, up, -0.03)).sub(v.root.getWorldPosition(v.root.position.clone())).add(v.root.position.clone().set(v.x, v.y, v.z)), o = a.game.eyes.pos; const x = c.x - o.x, z = c.z - o.z; h.yaw += Math.atan2(x, z) - h.wyaw; h.pitch = Math.atan2(c.y - o.y, Math.hypot(x, z)); await new Promise((f) => setTimeout(f, 700)); return { deed: a.game.reach.deed, words: [...document.querySelectorAll('#ui *')].filter((e) => !e.childElementCount && e.textContent.trim() && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => e.textContent.trim()).join(' | ') }; }, up); console.log(`${tag}: ${w.deed} · ${w.words}`); await p.screenshot({ path: `${out}/${tag}.jpg`, quality: 86 }); if (w.deed !== 'pick') bad.push(`${tag}: ${w.deed}`); }
  await p.locator('.pad-use').first().tap(); await p.waitForFunction(() => { const s = globalThis.karpaty.net.state; return s.self.slots.some((q) => s.items[q.item] === 'axe'); }, null, { timeout: 5000 }).then(() => console.log('взят'), () => bad.push('нажали, а топора в сумке нет'));
} catch (e) { bad.push(String(e).split('\n')[0].slice(0, 240)); } finally { await b.close(); host.kill(); }
console.log(`за ${((Date.now() - t0) / 1000).toFixed(0)} с`); if (bad.length) { console.error(`Беды: ${bad.join('; ')}`); process.exit(1); }
