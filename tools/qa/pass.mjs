// Глава 4 с настоящим сервером и одной страницей: видеопамять и что в ней, стрелка от красного фонаря до защёлки, кадры из кабины и от рычага.
//   tools/qa/gpu.sh pass --run 'node tools/qa/pass.mjs'        --size 1194x834@1.6   --only vram|points   --ch1 рядом намерить главу 1
// Сервер свой, сохранение временное: начинаем главу 4 и двигаем поезд правкой сохранения, правила остаются настоящими.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { heavy, launch, openFrozen, stats } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; };
const [size, dpr] = flag('size', '1194x834@1.6').split('@'), only = flag('only', ''), out = flag('out', 'out'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)), bad = [];
const tmp = mkdtempSync(join(tmpdir(), 'pass-')), exe = join(tmp, 'host'), save = join(tmp, 'save.json'); mkdirSync(out, { recursive: true });
const built = spawnSync('go', ['build', '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status) { console.error('хост не собрался', built.stderr); process.exit(1); }
const port = await new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); }), base = `http://127.0.0.1:${port}/`;
/** Поднять хост. edit правит сохранение, без него — новая глава. */
async function host(chapter, edit) {
  if (edit) { const d = JSON.parse(readFileSync(save, 'utf8')); edit(d); writeFileSync(save, JSON.stringify(d)); }
  const h = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', '7', ...(edit ? [] : ['-new', '-chapter', String(chapter)])], { stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; h.stdout.on('data', (b) => (log += b)); h.stderr.on('data', (b) => (log += b));
  for (let i = 0; i < 100; i++) { if (await fetch(base).then((r) => r.ok, () => false)) break; await sleep(50); }
  return { log: () => log, stop: () => new Promise((r) => { h.once('exit', r); h.kill('SIGTERM'); }) };
}
const open = (b) => openFrozen(b, base, { page: 'index.html?auto=1&q=high' }, { size, dpr: Number(dpr), frozen: false });
/** Поезд на s, стадия правил, герой на месте: кадр и точка. С сервером не поспоришь, поэтому ставим его в сохранении. */
const at = (s, stage, who) => (d) => { if (who) for (const p of d.players ?? []) { p.Frame = who[0]; p.X = who[1]; p.Y = who[2]; p.Z = who[3]; p.Yaw = who[4]; } for (const t of [d.train, d.rules.Engine]) { t.S = s; t.V = 0; t.Throttle = 0; } d.rules.Ch4.Stage = stage; d.rules.Ch4.Wait = false; };
const b = await launch();
try {
  for (const n of only === 'points' ? [] : args.includes('--ch1') ? [1, 4] : [4]) {
    const h = await host(n), p = await open(b); await sleep(4000); const st = await stats(p), list = await heavy(p, 400), sum = new Map();
    console.log(`глава ${n}:`, JSON.stringify(st), await p.evaluate(() => { const v = globalThis.karpatyVram, m = (x) => +(x / 1048576).toFixed(1); return `текстуры ${m(v.tex)}, буферы ${m(v.buf)}, кадровые ${m(v.rb)}`; })); let all = 0; for (const [mb, , who] of list) { all += mb; const k = String(who).replace(/\.(map|normalMap|roughnessMap|aoMap|metalnessMap|lightMap|emissiveMap).*$/, ''); sum.set(k, (sum.get(k) ?? 0) + mb); }
    console.log(`  текстуры ${all.toFixed(0)} МБ, штук ${list.length}`); for (const [mb, what, who] of list.slice(0, 45)) console.log(`  ${mb}\t${what}\t${who}`);
    await p.screenshot({ path: `${out}/pass-${n}-start.jpg`, quality: 88 }); bad.push(...p.errors); await p.close(); await h.stop(); if (/panic|fatal/i.test(h.log())) bad.push(h.log().slice(-400));
  }
  if (only !== 'vram') {
    // Первый вход: сервер запоминает игрока, дальше его место правим в сохранении.
    { const h = await host(4), p = await open(b); await sleep(800); await p.close(); await h.stop(); }
    const look = (p) => p.evaluate(() => { const z = globalThis.karpaty, s = z.net.state, q = {}; for (const e of s.entities.values()) if (['lever', 'pointer', 'repeater', 'switchman'].includes(e.typeName)) q[e.typeName] = [e.state & 255, e.state >> 8, +e.yaw.toFixed(2)]; return { s: +s.train.s.toFixed(1), at: [z.game.hero.frame, +z.game.hero.at.x.toFixed(1), +z.game.hero.at.z.toFixed(1)], q, seen: globalThis.seen }; });
    const enter = async () => { const p = await open(b); await p.evaluate(() => { const w = globalThis.karpaty.world, old = w.prop.bind(w), L = (globalThis.seen = []); w.prop = (t, s) => { if (t === 'lever' && L.at(-1) !== s) L.push(s); old(t, s); }; }); await sleep(1500); return p; };
    // Кабина, 55 м до стрелки: стрелка в тупик, повторитель рядом. Пока вещи не слушают State сами, двигаем их руками.
    { const h = await host(4, at(740, 1, [1, 0.55, 1.05, -2.2, 0])), p = await enter(); for (const k of [1, 0]) { await p.evaluate((k) => { for (const v of globalThis.karpaty.game.beings.list) if ((v.name === 'pointer' || v.name === 'repeater') && !v.prop.setState) v.prop.setLevel(k); }, k); await sleep(400); await p.screenshot({ path: `${out}/pass-cab-${k ? 'тупик' : 'прямо'}.jpg`, quality: 90 }); } console.log('кабина:', JSON.stringify(await look(p))); bad.push(...p.errors); await p.close(); await h.stop(); }
    // С пути, 22 м до стрелки: куда клонится большой указатель.
    { const h = await host(4, at(740, 1, [0, 21.7, 0, 767.8, -0.115])), p = await enter(); for (const k of [1, 0]) { await p.evaluate((k) => { for (const v of globalThis.karpaty.game.beings.list) if (v.name === 'pointer' && !v.prop.setState) v.prop.setLevel(k); }, k); await sleep(400); await p.screenshot({ path: `${out}/pass-pointer-${k ? 'тупик' : 'прямо'}.jpg`, quality: 90 }); } console.log('у указателя:', JSON.stringify(await look(p))); bad.push(...p.errors); await p.close(); await h.stop(); }
    const w = JSON.parse(readFileSync('assets/world/ch4.json', 'utf8')).points.lever, h = await host(4, at(760, 1, [0, w.x + 0.9, 0, w.z - 0.9, Math.atan2(-0.9, 0.9)])), p = await enter(), id = await p.evaluate(() => [...globalThis.karpaty.net.state.entities.values()].find((e) => e.typeName === 'lever').id);
    const shot = (n) => p.screenshot({ path: `${out}/pass-lever-${n}.jpg`, quality: 90 }); await p.evaluate(() => { globalThis.karpaty.game.hero.pitch = -0.3; }); await sleep(300); console.log('у рычага:', JSON.stringify(await look(p))); await shot(0);
    for (let i = 0; i < 45; i++) { await p.evaluate((id) => { globalThis.karpaty.net.act({ do: 1, id }); }, id); await sleep(250); if (i === 14) { console.log('тянем:', JSON.stringify(await look(p))); await shot(1); } }
    const end = await look(p); console.log('в конце:', JSON.stringify(end)); await shot(2);
    if (!end.seen.some((s) => (s & 255) === 1)) bad.push('клиент не увидел стрелку в тупик'); if (end.q.lever?.[0] !== 2) bad.push('рычаг не заперт: стрелка не переведена');
    bad.push(...p.errors); await p.close(); await h.stop(); if (/panic|fatal/i.test(h.log())) bad.push(h.log().slice(-400));
  }
} finally { await b.close(); rmSync(tmp, { recursive: true, force: true }); }
for (const e of new Set(bad)) console.log('беда:', e); process.exit(bad.length ? 1 : 0);
