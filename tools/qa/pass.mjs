// Глава 4 с настоящим сервером: видеопамять и что в ней, стрелка от красного фонаря до защёлки, погоня на виадуке и её звук, кадры.
//   tools/qa/gpu.sh pass --run 'node tools/qa/pass.mjs'        --size 1194x834@1.6   --only vram|points   --scene cab,way,lever,chase   --ch1 рядом намерить главу 1
// Сервер свой, сохранение временное: начинаем главу 4 и двигаем поезд правкой сохранения, правила остаются настоящими.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { heavy, launch, openFrozen, stats } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const [size, dpr] = flag('size', '1194x834@1.6').split('@'), only = flag('only', ''), out = flag('out', 'out'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), bad = [];
const tmp = mkdtempSync(join(tmpdir(), 'pass-')), exe = join(tmp, 'host'); mkdirSync(out, { recursive: true });
const built = spawnSync('go', ['build', '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status) { console.error('хост не собрался', built.stderr); process.exit(1); }
const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
/** Поднять хост со своим портом и сохранением. edit правит копию сохранения from, без него — новая глава. */
async function host(name, chapter, from, edit) {
  const save = join(tmp, `${name}.json`), port = await free(), url = `http://127.0.0.1:${port}/`; if (edit) { const d = JSON.parse(readFileSync(from, 'utf8')); edit(d); writeFileSync(save, JSON.stringify(d)); }
  const h = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', '7', ...(edit ? [] : ['-new', '-chapter', String(chapter)])], { stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; h.stdout.on('data', (b) => (log += b)); h.stderr.on('data', (b) => (log += b));
  for (let i = 0; i < 100; i++) { if (await fetch(url).then((r) => r.ok, () => false)) break; await sleep(50); }
  const p = await openFrozen(b, url, { page: 'index.html?auto=1&q=high' }, { size, dpr: Number(dpr), frozen: false });
  return { p, save, stop: async () => { bad.push(...p.errors); await p.close(); await new Promise((r) => { h.once('exit', r); h.kill('SIGTERM'); }); if (/panic|fatal/i.test(log)) bad.push(log.slice(-400)); } };
}
/** Поезд на s, стадия правил, герой на месте: кадр и точка. С сервером не поспоришь, поэтому ставим его в сохранении. */
const at = (s, stage, who) => (d) => { if (who) for (const p of d.players ?? []) { p.Frame = who[0]; p.X = who[1]; p.Y = who[2]; p.Z = who[3]; p.Yaw = who[4]; } for (const t of [d.train, d.rules.Engine]) { t.S = s; t.V = 0; t.Throttle = 0; } d.rules.Ch4.Stage = stage; d.rules.Ch4.Wait = false; };
const b = await launch();
try {
  for (const n of only === 'points' ? [] : args.includes('--ch1') ? [1, 4] : [4]) {
    const h = await host(`mb${n}`, n), { p } = h; await sleep(4000); const st = await stats(p), list = await heavy(p, 400), sum = new Map();
    console.log(`глава ${n}:`, JSON.stringify(st), await p.evaluate(() => { const v = globalThis.karpatyVram, m = (x) => +(x / 1048576).toFixed(1); return `текстуры ${m(v.tex)}, буферы ${m(v.buf)}, кадровые ${m(v.rb)}`; })); let all = 0; for (const [mb, , who] of list) { all += mb; const k = String(who).replace(/\.(map|normalMap|roughnessMap|aoMap|metalnessMap|lightMap|emissiveMap).*$/, ''); sum.set(k, (sum.get(k) ?? 0) + mb); }
    console.log(`  текстуры ${all.toFixed(0)} МБ, штук ${list.length}`); for (const [mb, what, who] of list.slice(0, 45)) console.log(`  ${mb}\t${what}\t${who}`);
    await p.screenshot({ path: `${out}/pass-${n}-start.jpg`, quality: 88 }); await h.stop();
  }
  if (only !== 'vram') {
    // Первый вход: сервер запоминает игрока, дальше его место правим в копиях сохранения. Сцены идут рядом, у каждой свой сервер.
    const first = await host('first', 4); await sleep(500); await first.stop();
    const look = (p) => p.evaluate(() => { const z = globalThis.karpaty, s = z.net.state, q = {}; for (const e of s.entities.values()) if (['lever', 'pointer', 'repeater', 'switchman', 'deadtrain'].includes(e.typeName)) q[e.typeName] = [e.state & 255, e.state >> 8, e.value]; return { s: +s.train.s.toFixed(1), at: [z.game.hero.frame, +z.game.hero.at.x.toFixed(1), +z.game.hero.at.z.toFixed(1)], q }; });
    const enter = async (name, edit) => { const h = await host(name, 4, first.save, edit); await h.p.evaluate(() => { const z = globalThis.karpaty, w = z.world, old = w.prop.bind(w), L = (globalThis.seen = []); w.prop = (t, s) => { if (t === 'lever' && L.at(-1) !== s) L.push(s); old(t, s); }; }); await sleep(1200); return h; };
    /** Большой указатель и повторитель в обоих положениях. Пока вещи не слушают State сами, двигаем их руками. */
    const arrows = async (name, edit) => { const h = await enter(name, edit), { p } = h; for (const k of [1, 0]) { await p.evaluate((k) => { for (const v of globalThis.karpaty.game.beings.list) if ((v.name === 'pointer' || v.name === 'repeater') && !v.prop.setState) v.prop.setLevel(k); }, k); await sleep(400); await p.screenshot({ path: `${out}/pass-${name}-${k ? 'тупик' : 'прямо'}.jpg`, quality: 90 }); } const l = await look(p); console.log(`${name}:`, JSON.stringify(l)); if (l.q.pointer?.[0] !== 1 || l.q.repeater?.[0] !== 1) bad.push(`${name}: стрелка не в тупик`); await h.stop(); };
    const w = JSON.parse(readFileSync('assets/world/ch4.json', 'utf8')).points.lever;
    const lever = async () => {
      const h = await enter('lever', at(760, 1, [0, w.x + 0.9, 0, w.z - 0.9, Math.atan2(-0.9, 0.9)])), { p } = h, shot = (n) => p.screenshot({ path: `${out}/pass-lever-${n}.jpg`, quality: 90 }), _ = await p.evaluate(() => { const z = globalThis.karpaty; z.game.hero.pitch = -0.45; });
      await sleep(300); await shot(0); const deed = () => p.evaluate(() => { const r = globalThis.karpaty.game.reach; return [r.deed, r.seen?.name, r.hint.key, +r.hint.progress.toFixed(2)]; }), first = await deed(); await p.mouse.click(400, 300); await p.keyboard.press('KeyE');
      for (let i = 0; i < 60; i++) { await sleep(250); if (i === 10) { await shot(1); console.log('кнопка:', first, 'тянем:', await deed()); } if (i > 10 && (await p.evaluate(() => globalThis.seen.at(-1))) === 2) break; } await sleep(400); console.log('отпустили:', await deed()); if (first[1] !== 'lever') bad.push('на рычаге нет кнопки');
      const end = await look(p), seen = await p.evaluate(() => globalThis.seen); await shot(2); console.log('рычаг:', JSON.stringify(end), `шагов рукояти ${seen.length}, до ${Math.max(...seen.map((s) => s >> 8))} %`);
      if ((seen[0] & 255) !== 1) bad.push('клиент не увидел стрелку в тупик'); if (end.q.lever?.[0] !== 2 || seen.at(-1) !== 2) bad.push('рычаг не заперт: стрелка не переведена'); await h.stop();
    };
    /** Погоня на виадуке: что игра просит у звука. */
    const chase = async () => {
      const h = await enter('chase', (d) => { at(1600, 5, [2, 0, 1.05, 0, Math.PI])(d); Object.assign(d.rules.Ch4, { T: 60, Seen: true, Gap: 40 }); for (const t of [d.train, d.rules.Engine]) { t.V = 8; t.Throttle = 60; } }), { p } = h;
      const r = await p.evaluate(async () => { const a = globalThis.karpaty.game.q.audio, got = { chase: [] }, sc = a.scene, ch = a.chase; a.scene = (n, k) => { got[n] = k; sc(n, k); }; a.chase = (q, m) => { got.chase.push(q ? m : -1); ch(q, m); }; for (let i = 0; i < 300 && got.chase.length < 10; i++) await new Promise((r) => setTimeout(r, 50)); /* кадры, а не секунды: карта общая */ const t = a.stats(); a.scene = sc; a.chase = ch; return { ...got, chase: [got.chase.length, Math.min(...got.chase), Math.max(...got.chase)], empty: t.files.filter((f) => f.startsWith('empty')).length, snow: t.scene.snow }; });
      console.log('погоня:', JSON.stringify(await look(p)), JSON.stringify(r)); await p.screenshot({ path: `${out}/pass-chase.jpg`, quality: 90 });
      if (r.viaduct !== 1 || r.bridge !== 1) bad.push('виадук не звучит'); if (!(r.chase[1] > 0)) bad.push('второго ритма нет'); if (!r.empty || r.snow !== 1) bad.push('звуки главы 4 не загружены'); await h.stop();
    };
    const scenes = { cab: () => arrows('кабина', at(740, 1, [1, 0.55, 1.05, -2.2, 0])), way: () => arrows('путь', at(740, 1, [0, 21.7, 0, 767.8, -0.115])), lever, chase }, pick = flag('scene', 'cab,way,lever,chase').split(',');
    await Promise.all(pick.map((k) => scenes[k]().catch((e) => bad.push(`${k}: ${String(e.stack ?? e).slice(0, 300)}`))));
  }
} finally { await b.close(); rmSync(tmp, { recursive: true, force: true }); }
for (const e of new Set(bad)) console.log('беда:', e); process.exit(bad.length ? 1 : 0);
