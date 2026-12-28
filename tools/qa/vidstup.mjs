// Ель в главе 1, «Спокойно»: пара допиливает, чужой в двух метрах от того, кто пилит. После последнего движения пилы он обязан сразу отходить, а не бить.
//   python3 tools/qa/ochered.py -- node tools/qa/vidstup.mjs --build <сборка> [--mode 1|2] [--out папка]     сохранение tools/qa/vidstup.json: начало задания «дерево»
// Кадры обоих экранов: до распила, на первом такте, через 0,15, 0,6 и 1,2 с. Рядом own/такты.tsv: расстояние до пилящего и движение тела на каждом такте 7 с.
// Код 1: на первом такте не AnimFlee, за секунду не отошёл на метр, кого-то ударили за 4 с или страница ошиблась.
import { Stand } from './stand.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; }, build = arg('build', 'main'), mode = Number(arg('mode', '1')), out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty.shots/check', build, `відступ-${mode}`))), own = join(out, 'own');
const FLEE = 33, COME = 2, USE = Number(arg('use', '1')), g = JSON.parse(readFileSync(new URL('./vidstup.json', import.meta.url), 'utf8')), T = g.tables.Types, SAW = g.tables.Items.indexOf('saw'), tree = g.entities.find((e) => e.Kind === 5 && T[e.Type] === 'fallen_tree');
/** вдоль рельсов и поперёк */ const d = [Math.sin(tree.Yaw), Math.cos(tree.Yaw)], r = [-d[1], d[0]], at = (a, b) => [tree.X + d[0] * a + r[0] * b, tree.Z + d[1] * a + r[1] * b], POS = [at(-1.1, -0.7), at(-1.1, 0.7)], FOE = at(-1.6, -2.65);
g.world.Mode = mode; g.rules.Saw = 0.96; tree.Value = 96; mkdirSync(own, { recursive: true });
for (const p of g.players) { const [X, Z] = POS[p.Hero]; Object.assign(p, { Frame: 0, X, Y: 0, Z, Yaw: Math.atan2(tree.X - X, tree.Z - Z), HP: 100 }); Object.assign(p.PData, { HP: 100, Down: 0, Seat: 0 }); if (p.Hero === 0) { p.Self.Slots[1] = { Item: SAW, N: 1, Wear: 0 }; p.Self.Held = SAW; } }
const one = g.entities.find((e) => e.Kind === 2), prey = g.players.find((p) => p.Hero === 0).ID; g.entities = g.entities.filter((e) => e.Kind !== 2); g.entities.push(Object.assign(one, { X: FOE[0], Y: 0, Z: FOE[1], Frame: 0, Yaw: Math.atan2(POS[0][0] - FOE[0], POS[0][1] - FOE[1]) })); Object.assign(one.Data, { Mode: COME, Prey: prey, T: 0, Cool: 0, Stun: 0 });
const from = join(own, 'start.json'); writeFileSync(from, JSON.stringify(g)); let red = 0, calm4 = null; const say = (ok, t) => { console.log(`${ok ? 'да ' : 'НЕТ'} ${t}`); if (!ok) red++; }, rows = [];
const s = await Stand.open({ build, dir: out, log: own, chapter: 1, from, pace: 0 });
const see = () => s.pages[0].evaluate(() => { const z = globalThis.karpaty, l = z.net.state, me = l.entities.get(l.me), f = [...l.entities.values()].filter((e) => e.kind === 2).map((e) => ({ d: Math.hypot(e.wx - me.wx, e.wz - me.wz), a: e.anim & 127, x: e.wx, z: e.wz })).sort((a, b) => a.d - b.d)[0], t = [...l.entities.values()].find((e) => e.typeName === 'fallen_tree'); return { tree: t ? t.hp : 0, saw: t?.value, foe: f, hp: [...l.entities.values()].filter((e) => e.kind === 1).map((e) => e.hp) }; });
const face = () => Promise.all(s.pages.map((p) => p.evaluate(() => { const z = globalThis.karpaty, h = z.game.hero, f = [...z.net.state.entities.values()].filter((e) => e.kind === 2).sort((a, b) => Math.hypot(a.wx - h.at.x, a.wz - h.at.z) - Math.hypot(b.wx - h.at.x, b.wz - h.at.z))[0]; if (!f) return; h.yaw += Math.atan2(f.wx - h.at.x, f.wz - h.at.z) - h.wyaw; h.pitch = -0.12; })));
const photo = (n) => Promise.all([0, 1].map((i) => s.photo(i, `${n}-${i}`)));
try {
  await s.board(['Перший', 'Друга']); for (let k = 0; k < 200 && !(await s.facts()).every((f) => f?.placed); k++) await s.tick(); 
  await s.pages[0].evaluate(() => 0); const a = await see(); console.log('вошли', JSON.stringify(a));
  await Promise.all(s.pages.map((p) => p.evaluate((n) => { const z = globalThis.karpaty, t = [...z.net.state.entities.values()].find((e) => e.typeName === 'fallen_tree'); z.net.act({ do: n, id: t.id }); }, USE)));
  let v = a, k = 0; for (; k < 400; k++) { await face(); await s.tick(); const q = await see(); if (!q.tree) { v = q; break; } if (k % 20 === 0) console.log('пилят', JSON.stringify(q)); if (q.saw >= 98 && v.saw < 98) await photo('0-пилят'); v = q; }
  if (v.tree) throw new Error(`не допилили: ${JSON.stringify(v)}`); const hp = v.hp, d0 = v.foe?.d; rows.push([1, v]); await photo('1-такт'); say(v.foe?.a === FLEE, `первый такт: до чужого ${d0?.toFixed(2)} м, движение ${v.foe?.a}`);
  for (let n = 2; n <= 140; n++) { if (n < 40) await face(); await s.tick(); v = await see(); rows.push([n, v]); if (n === 4) await photo('2-через-0,15'); if (n === 13) await photo('3-через-0,6'); if (n === 25) await photo('4-через-1,2'); if (n === 80) calm4 = v.hp; }
  const at20 = rows[19][1].foe; say(!at20 || at20.d > d0 + 1, `через секунду ${at20 ? at20.d.toFixed(2) : 'ушёл'} м`); say(calm4.every((h, i) => h >= hp[i]), `здоровье за 4 с: ${hp} → ${calm4}`); { const back = rows.find(([n, q]) => n > 20 && q.foe?.a === 4), hit = rows.find(([, q]) => q.hp.some((h, i) => h < hp[i])); console.log(`замах ${back ? `на такте ${back[0]}` : 'нет'}, первый удар ${hit ? `на такте ${hit[0]}, здоровье ${hit[1].hp}` : 'за 7 с не случился'}`); }
  console.log('такт: метры, движение', [1, 5, 10, 20, 40, 80].map((n) => { const f = rows[n - 1][1].foe; return `${n}: ${f ? `${f.d.toFixed(2)}, ${f.a}` : 'нет'}`; }).join(' | '));
} catch (e) { say(false, e.message.split('\n')[0]); } finally { writeFileSync(join(own, 'такты.tsv'), rows.map(([n, q]) => [n, q.foe?.d.toFixed(2), q.foe?.a, q.foe?.x.toFixed(2), q.foe?.z.toFixed(2), ...q.hp].join('\t')).join('\n')); for (const t of [...s.bad, ...new Set(s.errors)]) if (!/Close received after close/.test(t)) say(false, t); await s.close(); }
process.exit(red ? 1 : 0);
