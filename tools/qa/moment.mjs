// Одно место главы на живом сервере, сразу телефон 912×420 и планшет 1194×834, обе страницы пальцем. Место берётся из сохранения пары (pair.mjs кладёт save-*.json).
//   node tools/qa/moment.mjs --from save-ride.json --case brake --out out/brake
// steam — подсказка про дрова; brake — крик на 1330-м метре, торможение раньше ели, «Зарано стали» (--fast полным ходом, без него тихим); station — подъезд к станции и итоги, кадр каждые две секунды: первый в кабине, вторая у окна; shield — щит на разбитом окне, целый и побитый.
// Пишет, когда какое слово появилось, где стоит, не вылезло ли за экран и не легло ли на другое. Код 1: ждали слово и не увидели, вылезло, наложилось, метка не там, пустой мир.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './page.mjs';
import { ours } from './host.mjs';
import { watcher } from './alive.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, what = arg('case', 'steam'), out = arg('out', `out/${what}`), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(out, { recursive: true });
const CASES = {
  steam: { sec: 40, want: ['Дрова чи вугілля, чотири рази'], stand: [[1, -0.35, -1.9, 0], [1, 0.35, -1.9, 0]] },
  brake: { sec: 90, want: ['Гальмуйте! Колію перекрито', 'Гальмо паровоза в кабіні', "Зарано стали. Дайте хід, під'їдьте ближче"], stand: [[1, -0.35, -1.9, 0], [1, 0.35, -1.9, 0]], engine: { S: 1300, V: 5, Fire: 90, Water: 80, Pressure: 90, Throttle: 35, Brake: 0, Hand: false } },
  station: { sec: 45, want: [], film: 2000, stand: [[1, 0.35, -1.9, 0], [2, 0.9, 0.7, 1.57]], engine: { S: 2720, V: 14, Fire: 90, Water: 80, Pressure: 95, Throttle: 100, Brake: 0, Hand: false } },
  shield: { sec: 8, want: [], stand: [[2, 0.2, 2.1, -1.57], [2, 0.2, -2.1, -1.57]], boards: { 30: 130, 33: 39 } },
}, c = CASES[what];
if (process.argv.includes('--fast')) Object.assign(c.engine, { V: 13, Throttle: 100 }); // полный ход, как в игре
const j = JSON.parse(readFileSync(arg('from'), 'utf8'));
if (c.engine) { Object.assign(j.rules.Engine, c.engine); for (const k in c.engine) if (k in j.train) j.train[k] = typeof c.engine[k] === 'number' ? c.engine[k] : j.train[k]; }
j.players.forEach((p, i) => { const [f, x, z, yaw] = c.stand[i]; Object.assign(p, { Frame: f, X: x, Y: 1.05, Z: z, Yaw: yaw }); });
for (const e of j.entities) if (c.boards?.[e.ID]) { e.State = 12; e.HP = 0; e.Data.Boards = c.boards[e.ID]; e.Value = Math.floor(c.boards[e.ID] * 100 / 130); }
const save = join(mkdtempSync(join(tmpdir(), 'moment-')), 'save.json'); writeFileSync(save, JSON.stringify(j));
const port = await new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
const srv = spawn(arg('server', './karpaty'), ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet'], { stdio: ['ignore', 'inherit', 'inherit'] }), bad = [], b = await launch();

/** В странице: каждые 100 мс все видимые слова с рамками. Новое слово — запись. */
const watch = () => {
  const W = (globalThis.words = { all: {}, now: [] }), t0 = performance.now(), see = (e) => { if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false; let o = 1; for (let q = e; q; q = q.parentElement) o *= Number(getComputedStyle(q).opacity); return o > 0.5; };
  setInterval(() => {
    const list = []; for (const e of document.querySelectorAll('#ui *')) { const t = e.textContent.trim(); if (!t || [...e.children].some((q) => q.textContent.trim()) || !see(e)) continue; const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); if (r.width) list.push({ t, x: r.left, y: r.top, r: r.right, b: r.bottom, cut: e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible' }); }
    // Метка на цель по десять раз в секунду: какая цель, что в прицеле, горит ли, на что легла. Снимок на занятой машине опаздывает, а это нет.
    const goal = list.find((q) => /^(Гальмуйте!|Дай хід)/.test(q.t))?.t, g = document.querySelector('.goal'); if (goal && g) { const aim = list.filter((q) => /^(Гудок|Дати хід|Прибрати хід|Гальмо паровоза|Відпустити гальмо)/.test(q.t) && q.t !== 'Гальмо паровоза в кабіні').map((q) => q.t).join('+') || 'пусто', on = g.classList.contains('on'), k = `${goal} | в прицеле ${aim}`, m = ((W.marks ??= {})[k] ??= { on: 0, off: 0, over: [] }); m[on ? 'on' : 'off']++; const r = [...g.querySelectorAll('svg')].map((q) => q.getBoundingClientRect()).find((q) => q.width); if (on && r) for (const q of list) if (!g.textContent.includes(q.t) && q.x < r.right - 2 && q.r > r.left + 2 && q.y < r.bottom - 2 && q.b > r.top + 2 && !m.over.includes(q.t)) m.over.push(q.t); }
    if (globalThis.brakeAt && globalThis.karpaty.net.state.train.s > globalThis.brakeAt) { globalThis.brakeAt = 0; globalThis.karpaty.net.act({ do: 15, id: 3, n: 100 }); }
    W.now = list; for (const q of list) W.all[q.t] ??= { at: +((performance.now() - t0) / 1000).toFixed(1), ...q };
  }, 100);
};
const near = (list, t) => { const a = list.find((q) => q.t === t); if (!a) return null; return { ...a, over: list.filter((q) => q !== a && q.x < a.r - 1 && q.r > a.x + 1 && q.y < a.b - 1 && q.b > a.y + 1).map((q) => q.t) }; };
try {
  await ours(srv, port); const eye = watcher(out, bad), say = console.log;
  const two = await Promise.all([['телефон', 912, 420, 3], ['планшет', 1194, 834, 2]].map(async ([name, width, height, deviceScaleFactor], i) => {
    const q = await b.newContext({ viewport: { width, height }, deviceScaleFactor, hasTouch: true, isMobile: true }), p = await q.newPage(); p.on('pageerror', (e) => bad.push(`${name}: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) bad.push(`${name}: ${m.text().slice(0, 200)}`); });
    await p.addInitScript(() => { try { localStorage.setItem('kin.lit', '1'); } catch { /* нет хранилища */ } });
    await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=${i}&name=${i ? 'Друга' : 'Перший'}&q=high`, { timeout: 120000 }); await p.waitForFunction(() => globalThis.karpaty?.game?.placed, null, { timeout: 120000 }); await p.evaluate(watch); return { name, p, shot: new Set() };
  }));
  const snap = async (u, tag) => { await u.p.screenshot({ path: `${out}/${what}-${tag}-${u.name}.png` }); };
  if (c.film) for (const u of two) u.film = (async () => { for (let k = 0; k * c.film < c.sec * 1000; k++) { const at = await u.p.evaluate(() => Math.round(globalThis.karpaty.net.state.train.s)).catch(() => 0); await snap(u, `${String(k).padStart(2, '0')}-${at}м`).catch(() => {}); await sleep(c.film); } })();
  if (what === 'brake') await two[1].p.evaluate((m) => { globalThis.brakeAt = m; }, process.argv.includes('--fast') ? 1375 : 1360);
  const t0 = Date.now(); let line = '';
  while (Date.now() - t0 < c.sec * 1000) {
    const s = await two[0].p.evaluate(() => { const t = globalThis.karpaty.net.state.train, q = globalThis.karpaty.net.state.quests.find((k) => !k.done); return { s: Math.round(t.s), v: +t.v.toFixed(1), q: q && `${q.id}.${q.step}` }; }), l = `${s.q} ${s.s} м, ${s.v} м/с`; if (what === 'brake' && l !== line && (s.s % 20 < 4 || s.v < 1)) say(`${((Date.now() - t0) / 1000).toFixed(1)} с: ${(line = l)}`);
    await Promise.all(two.map(async (u, i) => {
      const list = await u.p.evaluate(() => globalThis.words.now);
      for (const w of c.want) { if (u.shot.has(w)) continue; const a = near(list, w); if (!a) continue; u.shot.add(w); const n = c.want.indexOf(w) + 1; await sleep(400); await snap(u, n);
        const [W, H] = i ? [1194, 834] : [912, 420], ok = near(await u.p.evaluate(() => globalThis.words.now), w) ?? a;
        say(`${u.name}, ${((Date.now() - t0) / 1000).toFixed(1)} с, ${s.s} м: «${w}» стоит ${Math.round(ok.x)}–${Math.round(ok.r)} × ${Math.round(ok.y)}–${Math.round(ok.b)} из ${W}×${H}${ok.over.length ? `; под ним ${ok.over.join(' | ')}` : ''}; рядом на экране: ${list.map((q) => q.t).join(' | ').slice(0, 400)}`);
        if (ok.x < 0 || ok.y < 0 || ok.r > W || ok.b > H || ok.cut) bad.push(`${u.name}: «${w}» не влезло`); if (ok.over.length) bad.push(`${u.name}: «${w}» легло на «${ok.over.join('», «')}»`); }
    }));
    if (c.want.length && (await Promise.all(two.map((u) => u.p.evaluate((w) => w.every((t) => globalThis.words.all[t]), c.want)))).every(Boolean)) { if (what === 'brake') { await sleep(4000); for (const u of two) await snap(u, 'регулятор'); } break; } await sleep(100);
  }
  if (c.film) await Promise.race([Promise.all(two.map((u) => u.film)), sleep(15000)]);
  for (const u of two) { await snap(u, 'конец'); await eye(u.p, u.name, `${what}-конец`); const all = await u.p.evaluate(() => Object.values(globalThis.words.all).map((q) => `${q.at} с ${q.t}`)); say(`${u.name}, всё, что было на экране: ${all.join(' | ')}`); for (const w of c.want) { if (u.shot.has(w)) continue; const a = await u.p.evaluate((w) => globalThis.words.all[w], w), [W, H] = u.name === 'планшет' ? [1194, 834] : [912, 420]; if (!a) bad.push(`${u.name}: «${w}» не появилось за ${c.sec} с`); else { say(`${u.name}: «${w}» на ${a.at} с, снимок не успел; стояло ${Math.round(a.x)}–${Math.round(a.r)} × ${Math.round(a.y)}–${Math.round(a.b)}`); if (a.x < 0 || a.y < 0 || a.r > W || a.b > H || a.cut) bad.push(`${u.name}: «${w}» не влезло`); } } }
  if (what === 'brake') for (const u of two) { const m = await u.p.evaluate(() => globalThis.words.marks ?? {}); for (const [k, v] of Object.entries(m)) { say(`${u.name}, метка при «${k}»: горит ${v.on}, не горит ${v.off}${v.over.length ? `, под ней ${v.over.join(' | ')}` : ''}`); const own = /^Гальм/.test(k) ? /прицеле.*альмо/ : /(Дати|Прибрати) хід/; if (v.off > v.on + 3 && !own.test(k.split(' | ')[1])) bad.push(`${u.name}: метки нет при «${k}»`); if (v.over.length) bad.push(`${u.name}: метка легла на «${v.over.join('», «')}»`); } const at = await u.p.evaluate((w) => w.map((t) => globalThis.words.all[t]?.at ?? null), c.want); say(`${u.name}: крик-цель на ${at[0]} с, подсказка на ${at[1]} с, «Зарано» на ${at[2]} с`); }
  if (c.boards) say(`окна: ${JSON.stringify(await two[0].p.evaluate((n) => n.map((id) => { const e = globalThis.karpaty.net.state.entities.get(id); return e && [id, e.state, e.hp, e.value]; }), Object.keys(c.boards).map(Number)))}`);
  say(eye.told()); if (!eye.seen()) bad.push('мир на экране не смотрели ни разу');
} catch (e) { bad.push(String(e.stack ?? e).slice(0, 500)); } finally { await b.close(); srv.kill('SIGTERM'); }
if (bad.length) { console.log(`Беды: ${bad.length}\n${[...new Set(bad)].join('\n')}`); process.exit(1); }
console.log(`${what}: всё на месте`);
