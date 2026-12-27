// Упавший напарник вдвоём на настоящем сервере: лежит сразу после загрузки сохранения, лежит у другого после входа заново, поднимают по телу, встаёт.
//   tools/qa/gpu.sh down --run 'node tools/qa/down.mjs save-depart.json'   [--only track,cab] [--places папка с местами прошлого прогона out/места-N.json: минутой быстрее]   → out/down-<место>-<кто лёг>-<миг>-<чей экран>.jpg
// Место и падение ставим правкой сохранения, остальное настоящее. Код 1: кость выше или ниже земли, кнопки нет на теле, есть спиной к нему, не встал.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, openFrozen } from './page.mjs';
const args = process.argv.slice(2), only = args.includes('--only') ? args[args.indexOf('--only') + 1].split(',') : null, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), bad = [], out = 'out'; mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'down-')), exe = join(tmp, 'host'), built = spawnSync('go', ['build', '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status) { console.error(built.stderr); process.exit(1); }
// Пока грузится второй, правила успели бы поднять упавшего сами: серверу даём копию данных, где они ждут десять минут (и общее пробуждение, когда на ногах никого: спасатель выходит и входит заново).
const site = join(tmp, 'site'); mkdirSync(site); for (const f of readdirSync('.')) if (f !== 'data') symlinkSync(join(process.cwd(), f), join(site, f)); cpSync('data', join(site, 'data'), { recursive: true });
{ const f = join(site, 'data/balance.json'), was = readFileSync(f, 'utf8'), now = was.replace(/"secondWindWait": \d+/, '"secondWindWait": 600').replace(/"restartWait": \d+/, '"restartWait": 600').replace(/"wakeAt": \d+/, '"wakeAt": 600'); if (now === was) throw new Error('balance.json изменился'); writeFileSync(f, now); }
const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); }), b = await launch();
async function host(save, extra = []) { const port = await free(), url = `http://127.0.0.1:${port}/`, h = spawn(exe, ['-dir', site, '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', '7', ...extra], { stdio: 'ignore' }); for (let i = 0; i < 100; i++) { if (await fetch(url).then((r) => r.ok, () => false)) break; await sleep(50); } return { url, stop: () => new Promise((r) => { h.once('exit', r); h.kill('SIGTERM'); }) }; }
const enter = (url, i) => openFrozen(b, url, { page: `index.html?auto=1&hero=${i}&name=${i ? 'Друга' : 'Перший'}&q=high&dpr=1` }, { size: i ? '912x420' : '1194x834', touch: i === 1, frozen: false });
/** Рельсы и высоты главы: спрашиваем у самой игры. */
async function survey(chapter, from) {
  const kept = `${args[args.indexOf('--places') + 1]}/места-${chapter}.json`; if (args.includes('--places') && existsSync(kept)) { const q = JSON.parse(readFileSync(kept, 'utf8')); return { map: q.map, save: join(tmp, `s${chapter}.json`), ...(writeFileSync(join(tmp, `s${chapter}.json`), JSON.stringify(q.save)), {}) }; }
  const save = join(tmp, `s${chapter}.json`); if (from) writeFileSync(save, readFileSync(from)); const h = await host(save, from ? [] : ['-new', '-chapter', String(chapter)]), two = await Promise.all([enter(h.url, 0), enter(h.url, 1)]); await sleep(800);
  const map = await two[0].evaluate(() => { const z = globalThis.karpaty, s = z.net.state.train.s, q = {}, at = (n, ds, off) => { const r = { x: 0, y: 0, z: 0, yaw: 0 }; z.world.railAt(s + ds, r); q[n] = [r.x + Math.cos(r.yaw) * off, r.z - Math.sin(r.yaw) * off, r.yaw]; }; at('track', 22, 0); at('trackBy', 23.3, 0.3); at('bank', 20, 2.4); at('bankBy', 21.3, 2.1); at('far', 30, 3.6); at('farBy', 15, 3.6); return q; });
  for (const p of two) await p.close(); await h.stop(); writeFileSync(`${out}/места-${chapter}.json`, JSON.stringify({ map, save: JSON.parse(readFileSync(save, 'utf8')) })); return { map, save };
}
/** В странице спасателя: где кости лежачего против земли под ними и какая кнопка под взглядом. */
const probe = (p) => p.evaluate(async () => {
  const z = globalThis.karpaty, g = z.game, v = g.beings.mate, h = g.hero, V = v.root.position.constructor, wait = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); }), o = v.root.parent;
  v.root.updateWorldMatrix(true, true); const bones = {}, inv = v.e.frame ? g.roll.groups[v.e.frame].matrixWorld.clone().invert() : null, big = z.engine.world.matrixWorld.clone().invert();
  for (const n of ['head', 'hips', 'foot_l', 'foot_r', 'hand_l', 'hand_r']) { const q = v.root.getObjectByName(n); if (!q) continue; const w = new V().setFromMatrixPosition(q.matrixWorld); if (inv) { w.applyMatrix4(inv); bones[n] = [+(w.y - 1.05).toFixed(2), +w.x.toFixed(2), +w.z.toFixed(2)]; } else { w.applyMatrix4(big); bones[n] = [+(w.y - z.world.height(w.x, w.z)).toFixed(2)]; } }
  const see = async (k, up, back = 0) => { const q = g.beings.body(v, k, new V()); q.y += up; const e = g.eyes.pos, dx = q.x - e.x, dy = q.y - e.y, dz = q.z - e.z; h.yaw = Math.atan2(dx, dz) + back - (h.frame ? z.net.state.frames[h.frame].yaw : 0); h.pitch = Math.atan2(dy, Math.hypot(dx, dz)); await wait(4); return g.reach.deed; };
  const deeds = { голова: await see(0.6, 0), ноги: await see(-0.6, 0), 'метр над телом': await see(0, 1), спиной: await see(0, 0, Math.PI), пояс: await see(0, 0) };
  void o; return { bones, deeds, down: (v.e.state & 2) !== 0, anim: v.e.anim & 127, dist: +Math.sqrt(v.d2).toFixed(2) };
});
const t0 = Date.now(), [A, S] = await Promise.all([survey(1, args[0]), !only || only.includes('snow') ? survey(4) : null]); console.log(`места сняты, ${Math.round((Date.now() - t0) / 1000)} с`);
/** [сохранение, кто лежит: кадр x y z yaw, спасатель: кадр x y z] */
const PLACES = { track: [A, [0, 'track', 0.6], [0, 'trackBy']], bank: [A, [0, 'bank', 1.2], [0, 'bankBy']], far: [A, [0, 'far', 1], [0, 'farBy']], cab: [A, [1, 0.6, -1.9, 0.4], [1, 0, -2.9]], saloon: [A, [2, 0.1, 1.2, 1.4], [2, 0, -0.2]], end: [A, [2, 0.3, 4.7, 0.2], [2, 0, 3.6]], snow: S && [S, [0, 'bank', 2.2], [0, 'bankBy']] };
async function scene(name, who) {
  const [src, d, r] = PLACES[name], save = join(tmp, `${name}-${who}.json`), j = JSON.parse(readFileSync(src.save, 'utf8')), put = (p, [f, x, z, yaw]) => { const q = typeof x === 'string' ? src.map[x] : null; Object.assign(p, { Frame: f, X: q ? q[0] : x, Y: f ? 1.05 : 0, Z: q ? q[1] : z, Yaw: (q ? z : yaw) ?? 0 }); };
  const down = j.players.find((p) => p.Hero === who), up = j.players.find((p) => p.Hero !== who); put(down, d); put(up, r); const h0 = typeof down.PData === 'string' ? JSON.parse(down.PData) : down.PData; h0.Down = 0.5; h0.HP = 0; h0.Seat = 0; h0.Wind = 0; /* без второго дыхания: иначе встанет сам, пока грузится напарник */ down.PData = h0; down.Data = down.Data ?? undefined; Object.assign(j.rules, { T: 0, Spawn: 0 }); writeFileSync(save, JSON.stringify(j));
  const h = await host(save), tag = `${name}-${who ? 'она' : 'он'}`, two = await Promise.all([enter(h.url, 0), enter(h.url, 1)]), shot = (m) => Promise.all(two.map((p, i) => p.screenshot({ path: `${out}/down-${tag}-${m}-${i}.jpg`, quality: 85 }))), me = 1 - who; let p = two[me];
  try {
    await sleep(700); const a = await probe(p); await sleep(250); await shot('1-загрузка'); console.log(tag, 'после загрузки', JSON.stringify(a)); const say = (t) => bad.push(`${tag}: ${t}`);
    if (!a.down) say('сервер не считает упавшим'); for (const [n, [y]] of Object.entries(a.bones)) if (y < -0.12 || y > (n.startsWith('hand') ? 0.6 : 0.42)) say(`${n} на ${y} м от пола`);
    if (name === 'far') return; for (const k of ['голова', 'пояс', 'ноги']) if (a.deeds[k] !== 'revive' && a.dist < 1.8) say(`кнопки нет: ${k} (${a.deeds[k]})`); if (a.deeds.спиной === 'revive') say('кнопка есть, а стоят спиной');
    if (name === 'saloon' || name === 'track') { // оба входят заново: сначала упавший (спасатель смотрит), потом спасатель
      await two[who].close(); await sleep(500); const c = await probe(p); if (c.bones.head[0] > 0.42) say(`упавший вышел, а тело встало: ${c.bones.head[0]}`); two[who] = await enter(h.url, who); await sleep(600); const e = await probe(p); if (!e.down || e.bones.head[0] > 0.42) say(`упавший вошёл заново и стоит: ${JSON.stringify(e.bones.head)}`); await shot('2-он-вошёл');
      await two[me].close(); p = two[me] = await enter(h.url, me); await sleep(300); const f = await probe(p); console.log(tag, 'спасатель вошёл заново', JSON.stringify(f)); if (!f.down || f.bones.head[0] > 0.42) say('спасатель вошёл заново, а напарник стоит'); await sleep(200); await shot('3-я-вошёл');
    }
    await p.evaluate(() => globalThis.focus()); await p.keyboard.press('KeyE'); await sleep(1500); await shot('4-поднимаю'); await p.waitForFunction(() => { const v = globalThis.karpaty.game.beings.mate; return v && (v.e.state & 2) === 0; }, null, { timeout: 6000 }).catch(() => say('не поднялся')); await sleep(550); await shot('5-встаёт'); await p.waitForFunction(() => { const r = globalThis.karpaty.game.beings.mate.root; return r.getObjectByName('head').matrixWorld.elements[13] - r.matrixWorld.elements[13] > 1.4; }, null, { timeout: 9000 }).catch(() => {}); await sleep(500);
    await p.evaluate(() => { globalThis.karpaty.game.hero.pitch = -0.1; }); await sleep(150); await shot('6-встал'); const e = await p.evaluate(() => { const g = globalThis.karpaty.game, v = g.beings.mate, r = v.root; r.updateWorldMatrix(true, true); return [+(r.getObjectByName('head').matrixWorld.elements[13] - r.matrixWorld.elements[13]).toFixed(2), +r.rotation.x.toFixed(3), +r.rotation.z.toFixed(3)]; }); console.log(tag, 'встал: голова', e[0]); if (e[0] < 1.2 || e[1] || e[2]) say(`стоит криво: ${e}`);
  } catch (e) { bad.push(`${tag}: ${String(e.stack ?? e).slice(0, 300)}`); } finally { for (const q of two) { bad.push(...q.errors.map((e) => `${tag}: ${e.slice(0, 160)}`)); await q.close().catch(() => {}); } await h.stop(); }
}
const list = Object.keys(PLACES).filter((k) => PLACES[k] && (!only || only.includes(k))).flatMap((k) => [[k, 0], [k, 1]]);
await Promise.all(Array.from({ length: Number(args.includes('--jobs') ? args[args.indexOf('--jobs') + 1] : 4) }, async () => { for (let q; (q = list.shift()); ) await scene(...q).catch((e) => bad.push(`${q}: ${String(e.stack ?? e).slice(0, 300)}`)); })); await b.close(); rmSync(tmp, { recursive: true, force: true });
for (const e of new Set(bad)) console.log('беда:', e); process.exit(bad.length ? 1 : 0);
