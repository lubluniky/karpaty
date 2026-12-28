// Экран выбора вдвоём на настоящем сервере: node client/src/ui/choose.mjs <папка> [pair,late0,late1]. Нужны dist/ и go. Видеокарта не нужна: смотрим экран поверх загрузки. Без видеокарты игра под экраном считает минутами, поэтому терпение большое.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { ours } from '../../../tools/qa/host.mjs';
const out = process.argv[2] ?? 'out/ui', tmp = mkdtempSync(join(tmpdir(), 'choose-')), exe = join(tmp, 'host'); let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'хорошо' : 'ПЛОХО ', n, x); }; mkdirSync(out, { recursive: true });
const built = spawnSync('go', ['build', '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status !== 0) { console.error(built.error ?? built.stderr); process.exit(1); }
const hosts = [], fresh = async () => {
  const port = await new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
  const h = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', join(tmp, `${hosts.length}.json`), '-quiet', '-new'], { stdio: 'ignore' }); hosts.push(h); await ours(h, port); return `http://127.0.0.1:${port}/`;
};
const b = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = async (base, width, height) => { const c = await b.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true }), p = await c.newPage(); p.setDefaultTimeout(120000); p.on('pageerror', (e) => ok('ошибка страницы', false, e.message)); await p.addInitScript(() => localStorage.setItem('kin.lit', '1')); await p.goto(`${base}index.html?q=low&dpr=0.3`); await p.waitForSelector('.start.whole .go'); return p; };
const sit = async (p, name) => { await p.fill('.tk-punch input', name); await p.tap('.start .go'); }, up = (p) => p.waitForFunction(() => document.querySelector('.choose.lit'), null, { polling: 100 }).then(() => true, () => false);
const zone = (p, id) => p.locator('.cz-zone').nth(id - 1), tag = (p, id) => p.evaluate((n) => { const e = document.querySelectorAll('.cz-tag')[n - 1]; return e.classList.contains('on') ? e.textContent : ''; }, id), sees = (p, id, text) => p.waitForFunction(([n, x]) => { const e = document.querySelectorAll('.cz-tag')[n - 1]; return (e.classList.contains('on') ? e.textContent : '') === x; }, [id, text], { polling: 50, timeout: 45000 }).then(() => true, () => false), go = '.cz-deeds .go';
const placed = (p) => p.waitForFunction(() => globalThis.karpaty?.game.placed && document.querySelector('.choose').hidden && document.querySelector('.load')?.hidden, null, { polling: 200, timeout: 300000 }).then(() => true, () => false), mates = (p) => p.evaluate(() => globalThis.karpaty.net.state.mates.map((m) => [m.hero, m.who, m.eye]).sort());
let two = []; const shot = (n) => Promise.all(two.map((p, i) => p.screenshot({ path: `${out}/pair-${n}-${i}.png` })));
/** Вдвоём: лучи, гонка, обновление посреди выбора, связка, мир. */
const pair = async () => {
  const base = await fresh(), x = await page(base, 912, 420); await sit(x, 'ЛЕСЯ'); ok('первый на экране выбора', await up(x)); ok('игра ещё грузится, а выбирать уже можно', await x.evaluate(() => !globalThis.karpaty)); ok('пока один: сказано, что второе место пустое', (await x.textContent('.cz-state')).length > 5, await x.textContent('.cz-state'));
  const y = await page(base, 1194, 834); two = [x, y]; await y.waitForFunction(() => document.querySelector('.tk-jackets label.no'), null, { timeout: 8000 }).catch(() => {}); ok('второму билет сам дал свободную половину', await y.evaluate(() => document.querySelector('input[name=jacket][value="1"]').checked && document.querySelector('input[name=jacket][value="0"]').disabled)); await sit(y, 'ЮРА'); ok('второй на экране выбора', await up(y));
  await zone(x, 3).tap(); await zone(y, 4).tap(); ok('оба видят чужой луч с именем', (await sees(y, 3, 'ЛЕСЯ')) && (await sees(x, 4, 'ЮРА'))); await x.waitForTimeout(900); await shot('beams');
  await zone(y, 3).tap(); await x.waitForTimeout(400); await Promise.all([x.tap(go), y.tap(go)]); await x.waitForTimeout(800); const t3 = await Promise.all(two.map((p) => tag(p, 3))), first = t3[0] === 'Ти' ? 0 : 1; ok('гонка за Марту: достался одному, и оба это видят', t3[first] === 'Ти' && t3[1 - first] === ['ЛЕСЯ', 'ЮРА'][first], t3); const win = two[first], late = two[1 - first]; ok('опоздавший кнопки не видит', !(await late.locator(go).isVisible())); await shot('race');
  await late.reload(); ok('обновил страницу посреди выбора: снова экран выбора, без билета', await up(late)); ok('и сразу видно, кто занят', await sees(late, 3, ['ЛЕСЯ', 'ЮРА'][first])); ok('у второго ничего не сбилось', (await tag(win, 3)) === 'Ти');
  await win.reload(); ok('обновил тот, кто взял: Марта осталась за ним', (await up(win)) && await sees(win, 3, 'Ти'));
  await zone(late, 6).tap(); await late.waitForTimeout(600); await shot('pair'); ok('под описанием связка пары', (await late.textContent('.cz-pair b')).length > 3, await late.textContent('.cz-pair')); await late.tap(go); await late.waitForTimeout(900); await shot('both'); const gone = await Promise.all(two.map((p) => p.waitForFunction(() => document.querySelector('.choose').hidden, null, { polling: 100, timeout: 60000 }).then(() => true, () => false))); ok('оба выбрали: экран ушёл у обоих', gone.every(Boolean)); await shot('gone');
  const who = await Promise.all(two.map((p) => p.waitForFunction(() => globalThis.karpaty?.game.placed && globalThis.karpaty.net.state.mates.map((m) => [m.hero, m.who, m.eye]), null, { timeout: 300000 }).then((h) => h.jsonValue()))); ok('оба в мире, сервер запомнил обоих', who.every((w) => w.length === 2 && w.every((m) => m[1] > 0 && m[2] === 0) && w[0][1] !== w[1][1]), JSON.stringify(who[0]));
};
/** Один, не дожидаясь; второй приходит, когда первый уже в мире. seat — какую половину билета взял первый. */
const late = (seat) => async () => {
  const base = await fresh(), x = await page(base, 912, 420), n = `место ${seat}: `; if (seat) await x.locator('.tk-jackets label').nth(seat).tap(); await sit(x, 'ЛЕСЯ'); await up(x); await zone(x, 5).tap(); await x.waitForTimeout(900); await x.tap(go); await x.waitForTimeout(500);
  ok(`${n}один: можно ехать сразу`, await x.locator(go).isVisible()); await x.reload(); ok(`${n}обновил страницу один: выбор на месте`, (await up(x)) && await sees(x, 5, 'Ти')); await x.waitForTimeout(1300); await x.tap(go); ok(`${n}один доехал до мира`, await placed(x)); await x.screenshot({ path: `${out}/late-${seat}-world.png` });
  const y = await page(base, 1194, 834); await y.waitForFunction(() => document.querySelector('.tk-jackets label.no'), null, { timeout: 8000 }).catch(() => {}); await sit(y, 'ЮРА'); ok(`${n}второй пришёл позже: экран выбора, Орися занята`, (await up(y)) && await sees(y, 5, 'ЛЕСЯ')); await y.waitForTimeout(1200); await y.screenshot({ path: `${out}/late-${seat}-pick.png` });
  await zone(y, 2).tap(); await y.waitForTimeout(900); await y.tap(go); ok(`${n}второй в мире`, await placed(y)); const m = await mates(x); ok(`${n}у каждого свой человек и своё место`, JSON.stringify(m) === JSON.stringify(seat ? [[0, 2, 0], [1, 5, 0]] : [[0, 5, 0], [1, 2, 0]]), JSON.stringify(m));
  await y.reload(); ok(`${n}обновил страницу в мире: выбирать заново не просят`, await placed(y));
};
const all = { pair, late0: late(0), late1: late(1) }, only = process.argv[3]; // третий довод — какие сценарии
for (const k of only ? only.split(',') : Object.keys(all)) { console.log(`== ${k}`); try { await all[k](); } catch (e) { ok('сценарий', false, e.message.split('\n')[0]); } for (const c of b.contexts()) await c.close(); }
await b.close(); for (const h of hosts) h.kill(); console.log(bad ? `не прошло: ${bad}` : 'выбор вдвоём: всё прошло'); process.exit(bad ? 1 : 0);
