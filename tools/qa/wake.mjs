// Никто не поднял: лежащий ждёт все 60 с, просыпается в вагоне, а чужой уже стоит в шаге от этого места. Четыре секунды не бьют, чужой отходит, дальше можно идти.
//   node tools/qa/wake.mjs --server ./karpaty --from save-ride.json --out out/wake [--side 1: чужой с другой стороны, у двери]
// Лежит телефон 912×420, напарник с планшета стоит в кабине на ходу и не помогает. Чужой оглушён до 58-й секунды, чтобы не ушёл раньше времени.
// Код 1: не проснулся за 56–75 с, проснулся не в вагоне, ударили в первые 4 с, чужой не отошёл, не пошёл пальцем, пустой мир.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './page.mjs';
import { ours } from './host.mjs';
import { watcher } from './alive.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, out = arg('out', 'out/wake'), sleep = (ms) => new Promise((r) => setTimeout(r, ms)); mkdirSync(out, { recursive: true });
const loot = JSON.parse(readFileSync('data/chapters/ch1.json', 'utf8')).loot.find((l) => l.hero === 1 && (l.frame ?? 2) === 2), bed = { x: 0.2, z: loot.at[2] + 0.6 }; // hero.go, seat(): здесь просыпается второй
const j = JSON.parse(readFileSync(arg('from'), 'utf8')), set = (o, v) => Object.assign(o, v), run = { S: 300, V: 8, Fire: 90, Water: 80, Pressure: 80, Throttle: 60, Brake: 0, Hand: false }; set(j.rules.Engine, run); for (const k in run) if (k in j.train && typeof run[k] === 'number') j.train[k] = run[k];
const save = join(mkdtempSync(join(tmpdir(), 'wake-')), 'save.json'); writeFileSync(save, JSON.stringify(j));
const port = await new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
const host = () => spawn(arg('server', './karpaty'), ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet'], { stdio: ['ignore', 'inherit', 'inherit'] }); let srv = host(); const bad = [], w = await launch(), say = (t) => console.log(t);
try {
  await ours(srv, port, { quiet: true }); const eye = watcher(out, bad, say);
  const [mate, p] = await Promise.all([[1194, 834, 2], [912, 420, 3]].map(async ([width, height, deviceScaleFactor], i) => {
    const p = await (await w.newContext({ viewport: { width, height }, deviceScaleFactor, hasTouch: true, isMobile: true })).newPage(); p.on('pageerror', (e) => bad.push(e.message)); await p.addInitScript(() => { try { localStorage.setItem('kin.lit', '1'); } catch { /* нет хранилища */ } });
    await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=${i}&name=${i ? 'Друга' : 'Перший'}&q=mid`, { timeout: 120000 }); await p.waitForFunction(() => globalThis.karpaty?.game?.placed, null, { timeout: 120000 }); return p;
  }));
  const put = (u, f, x, z, yaw) => u.evaluate(([f, x, z, yaw]) => { const g = globalThis.karpaty; g.game.hero.place(f, x, 1.05, z, yaw, g.net.state.frames, g.world); }, [f, x, z, yaw]); await put(mate, 1, 0, -1.9, 0); await put(p, 3, 0, 0.5, 0); await sleep(1200);
  srv.kill('SIGTERM'); await new Promise((r) => (srv.exitCode === null ? srv.once('exit', r) : r())); const k = JSON.parse(readFileSync(save, 'utf8')), one = k.players.find((x) => x.Hero === 1), two = k.players.find((x) => x.Hero !== 1);
  one.HP = 0; one.State |= 2; one.Self.Hp = 0; set(one.PData, { HP: 0, Down: 0.01, Wind: 0 }); two.HP = 100; two.Self.Hp = 100; two.PData.HP = 100; set(k.rules.Engine, run);
  const foe = structuredClone(JSON.parse(readFileSync(arg('from'), 'utf8')).entities.find((e) => e.Kind === 2)); if (!foe) throw new Error('в сохранении нет ни одного чужого'); // отставшие от поезда из нового сохранения уже пропали
  k.entities = k.entities.filter((e) => e.Kind !== 2); if ([...k.entities, ...k.players].some((e) => e.ID === foe.ID)) foe.ID = Math.max(...[...k.entities, ...k.players].map((e) => e.ID)) + 1; k.entities.push(foe); // один, чтобы было видно, кто бьёт
  set(foe, { Frame: 2, X: bed.x * 0.5, Y: 1.05, Z: bed.z + Number(arg('side', '-1')), State: 0, HP: 60 }); set(foe.Data, { Mode: 6, T: 0, Cool: 0, Wind: 0, Still: false, Stun: 58, Aboard: true }); writeFileSync(save, JSON.stringify(k));
  srv = host(); await ours(srv, port, { quiet: true }); await p.waitForFunction(() => { const s = globalThis.karpaty.net.state; return s.link === 'open' && !!(s.entities.get(s.me)?.state & 2); }, null, { timeout: 40000, polling: 50 });
  await p.evaluate((id) => { const L = (globalThis.lay = { t0: performance.now(), up: 0, line: [], words: new Set() }), s = globalThis.karpaty.net.state; setInterval(() => {
    const me = s.entities.get(s.me); if (!me) return; const down = !!(me.state & 2), t = performance.now(); if (!down && !L.up) L.up = t; const e = s.entities.get(id); if (down || t - L.up < 12000) L.line.push([+((t - (L.up || L.t0)) / 1000).toFixed(2), down ? 1 : 0, s.self.hp, me.frame, +me.x.toFixed(2), +me.z.toFixed(2), e ? +Math.hypot(e.wx - me.wx, e.wz - me.wz).toFixed(2) : -1, e?.frame ?? -1]);
    for (const q of document.querySelectorAll('#ui *')) if (!q.childElementCount && q.textContent.trim() && q.checkVisibility({ opacityProperty: true, visibilityProperty: true })) L.words.add(q.textContent.trim()); }, 50); }, foe.ID);
  for (const t of [10, 45]) { await p.waitForFunction((t) => performance.now() - globalThis.lay.t0 > t * 1000, t, { timeout: 60000, polling: 100 }); await p.screenshot({ path: `${out}/лежит-${t}.png` }); }
  await p.waitForFunction(() => globalThis.lay.up, null, { timeout: 45000, polling: 50 }).catch(() => bad.push('не проснулся за 90 с')); await p.screenshot({ path: `${out}/проснулся.png` }); await sleep(4300); await p.screenshot({ path: `${out}/через-4с.png` });
  // Дальше играет: палец на стик, шаг вперёд.
  const at = () => p.evaluate(() => { const h = globalThis.karpaty.game.hero; return [h.frame, +h.x.toFixed(2), +h.z.toFixed(2)]; }), was = await at(), c = await p.context().newCDPSession(p), t = (type, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: y ? [{ id: 1, x: 150, y }] : [] }); await t('touchStart', 300); for (let y = 290; y >= 230; y -= 10) await t('touchMove', y); await sleep(1500); await t('touchEnd'); const now = await at(), went = was[0] === now[0] ? Math.hypot(now[1] - was[1], now[2] - was[2]) : 9; say(`палец на стике 1,5 с: из ${was} в ${now}, прошёл ${went.toFixed(1)} м`);
  const L = await p.evaluate(() => ({ line: globalThis.lay.line, words: [...globalThis.lay.words], took: (globalThis.lay.up - globalThis.lay.t0) / 1000 })), after = L.line.filter((q) => !q[1]), first = after.filter((q) => q[0] <= 3.9);
  say(`лежал ${L.took.toFixed(1)} с; проснулся в вагоне ${after[0]?.[3]} на ${after[0]?.[4]}; ${after[0]?.[5]} (ждали ${bed.x}; ${bed.z.toFixed(2)}), здоровье ${after[0]?.[2]}, чужой в ${after[0]?.[6]} м`); let last = -1; say(`после пробуждения, секунда: здоровье, до чужого: ${after.filter((q) => { const k = Math.floor(q[0] * 2); if (k === last) return false; last = k; return true; }).map((q) => `${q[0]}: ${q[2]}, ${q[6]}`).join(' | ')}`); say(`слова: ${L.words.join(' | ').slice(0, 900)}`);
  if (L.took < 56 || L.took > 75) bad.push(`лежал ${L.took.toFixed(1)} с, а должен 60`); if (after[0]?.[3] !== 2) bad.push(`проснулся не во втором вагоне: ${after[0]?.[3]}`); if (first.some((q, i) => i && q[2] < first[i - 1][2])) bad.push(`ударили в первые 4 с: здоровье ${first[0][2]} → ${Math.min(...first.map((q) => q[2]))}`); const far = Math.max(...first.map((q) => q[6])); if (first[0]?.[6] > 2) bad.push(`чужой был в ${first[0][6]} м: случай не поставлен`); say(`чужой отошёл с ${first[0]?.[6]} до ${far} м, первый удар ${after.find((q, i) => i && q[2] < after[i - 1][2])?.[0] ?? 'не было за 12'} с`); if (far < first[0]?.[6] + 0.6) bad.push(`чужой не отошёл: был в ${first[0]?.[6]} м, самое большее ${far} м`); if (went < 0.4) bad.push('после пробуждения не пошёл');
  await eye(p, 'лежал', 'после'); await eye(mate, 'напарник', 'после'); say(eye.told());
} catch (e) { bad.push(String(e.stack ?? e).slice(0, 500)); } finally { await w.close(); srv.kill('SIGTERM'); }
if (bad.length) { console.log(`Беды: ${bad.length}\n${[...new Set(bad)].join('\n')}`); process.exit(1); } console.log('проснулся и играет дальше');
