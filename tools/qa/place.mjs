// Личное место главы 1 вдвоём, на живом хосте и живых часах: увидел с тропы → подошёл → нажал видимую кнопку → листок открылся у обоих → закрылся; потом жмёт второй.
// Первый клавишами 1194×834, второй пальцем 912×420. Слова и снимок выдуманы здесь же, файла владельца сценарий не касается (-personal всегда свой).
//   tools/qa/gpu.sh place --run 'npx vite build --logLevel warn && node tools/qa/place.mjs --save tools/qa/<сохранение у дров>.json'
// Два случая: место заполнено и владелец ничего не вписал. Код 1: кнопки нет, листок не открылся, не закрылся или в консоли ошибка.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), out = flag('out', 'out/place'); mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'place-')), exe = join(tmp, 'host'), built = spawnSync('go', ['build', '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status !== 0) { console.error(built.stderr); process.exit(1); }
const free = () => new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
const WORDS = 'Вигаданий текст для перевірки. ' + 'Тут могло б бути кілька теплих рядків, які читають уголос удвох і не поспішають. '.repeat(4).trim(), point = JSON.parse(readFileSync('assets/world/ch1.json', 'utf8')).points.place1;
const me = (p) => p.evaluate(() => { const h = globalThis.karpaty.game.hero; return { x: h.x, z: h.z, frame: h.frame, yaw: h.yaw }; });
const aim = (p, x, z, y) => p.evaluate(([x, z, y]) => { const h = globalThis.karpaty.game.hero, c = globalThis.karpaty.engine.camera.position, dx = x - c.x, dz = z - c.z, g = globalThis.karpaty.world.height(x, z) + y - c.y; h.yaw = Math.atan2(dx, dz); h.pitch = Math.atan2(g, Math.hypot(dx, dz)); }, [x, z, y]);
const leaf = (p) => p.evaluate(() => { const l = document.querySelector('.leaf'), i = l?.querySelector('img'); return { on: !!l?.classList.contains('on'), text: l?.innerText.trim() ?? '', photo: i ? `${i.naturalWidth}×${i.naturalHeight}` : '' }; });
const until = async (f, ms = 8000) => { for (let t = 0; t < ms; t += 100) { if (await f()) return true; await sleep(100); } return false; };

async function run(name, full, bad, b) {
  const dir = mkdtempSync(join(tmp, 'g-')), own = join(dir, 'personal.json'), save = join(dir, 'save.json'), port = await free(), say = (t) => console.log(`[${name}] ${t}`), no = (t) => { bad.push(`${name}: ${t}`); say(`НЕТ: ${t}`); };
  if (full) { // снимок рисуем сами
    const q = await b.newPage({ viewport: { width: 900, height: 600 } }); await q.setContent('<body style="margin:0;background:linear-gradient(#e8b45c,#5a7d9a);font:64px sans-serif;color:#222;display:grid;place-items:center;height:100vh">ТЕСТ-ФОТО</body>'); mkdirSync(join(dir, 'photos')); await q.screenshot({ path: join(dir, 'photos', 'test.jpg'), type: 'jpeg' }); await q.close();
    writeFileSync(own, JSON.stringify({ places: { ch1: { text: WORDS, photo: 'test.jpg' } } }), { mode: 0o600 });
  }
  const s = JSON.parse(readFileSync(flag('save'), 'utf8')); s.players.forEach((p) => { const i = p.Hero; p.Frame = 0; p.X = i ? -1.9 : -2; p.Y = 0; p.Z = i ? 112.6 : 114; }); writeFileSync(save, JSON.stringify(s));
  const host = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', '7', '-personal', own], { stdio: ['ignore', 'pipe', 'pipe'] }); let log = ''; host.stdout.on('data', (d) => (log += d)); host.stderr.on('data', (d) => (log += d));
  const base = `http://127.0.0.1:${port}/`, ctx = [], two = [];
  try {
    if (!(await until(() => fetch(base).then((r) => r.ok, () => false), 15000))) throw new Error('хост не поднялся');
    for (const i of [0, 1]) {
      const c = await b.newContext(i ? { viewport: { width: 912, height: 420 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1194, height: 834 } }); ctx.push(c); const p = await c.newPage(); two.push(p);
      p.on('pageerror', (e) => no(`страница ${i}: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) no(`консоль ${i}: ${m.text().slice(0, 200)}`); }); await p.addInitScript(() => { try { localStorage.setItem('kin.lit', '1'); } catch { /* */ } });
    }
    await Promise.all(two.map((p, i) => p.goto(`${base}index.html?auto=1&hero=${i}&name=${i ? 'Друга' : 'Перший'}&q=high&dpr=1`)));
    await Promise.all(two.map((p) => p.waitForFunction(() => globalThis.karpaty?.game?.placed && document.documentElement.dataset.ready === '1', null, { timeout: 90000 }))); await sleep(2500);
    const at = await me(two[0]); say(`первый у паровоза: ${at.x.toFixed(1)}, ${at.z.toFixed(1)}, вагон ${at.frame}; чемодан ${point.x}, ${point.z}`);
    // Как его видит идущий за дровами: смотрит на поленницу, не на чемодан.
    await Promise.all(two.map((p) => aim(p, -23, 99, 1))); await sleep(1500); await Promise.all(two.map((p, i) => p.screenshot({ path: `${out}/${name}-1-тропа-${i}.jpg`, quality: 88 })));
    // То же с фонарём, как ходят на самом деле: от ступеней и через секунду пути.
    await two[0].keyboard.press('KeyF', { delay: 60 }); await two[1].locator('.pad-light').tap(); await sleep(900); await Promise.all(two.map((p, i) => p.screenshot({ path: `${out}/${name}-1-фонарь-${i}.jpg`, quality: 88 })));
    await two[0].keyboard.down('KeyW'); await sleep(450); await two[0].keyboard.up('KeyW'); await sleep(500); await two[0].screenshot({ path: `${out}/${name}-1-фонарь-ближе-0.jpg`, quality: 88 });
    for (const i of [0, 1]) {
      const p = two[i], far = async () => { const m = await me(p); return Math.hypot(m.x - point.x, m.z - point.z); };
      if (i) { // палец: стик с середины левой половины
        const c = await ctx[1].newCDPSession(p), t = (type, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: y === null ? [] : [{ id: 1, x: 150, y }] }); await aim(p, point.x, point.z, 0.4); await t('touchStart', 300); await t('touchMove', 270); await t('touchMove', 235); await until(async () => { await aim(p, point.x, point.z, 0.4); return (await far()) < 1.6; }, 9000); await t('touchEnd', null);
      } else { await aim(p, point.x, point.z, 0.4); await p.keyboard.down('KeyW'); await until(async () => { await aim(p, point.x, point.z, 0.4); return (await far()) < 1.6; }, 9000); await p.keyboard.up('KeyW'); }
      await aim(p, point.x, point.z, 0.4); await sleep(700); const who = i ? 'палец' : 'клавиши', d = await far(), g = await p.evaluate(() => ({ deed: globalThis.karpaty.game.reach?.deed, words: [...document.querySelectorAll('#ui *')].filter((e) => !e.childElementCount && e.textContent.trim() && e.checkVisibility({ opacityProperty: true, visibilityProperty: true })).map((e) => e.textContent.trim()) }));
      say(`${who}: подошёл на ${d.toFixed(2)} м, на экране: ${g.words.join(' | ')}`); if (!g.words.includes('Прочитати бирку')) no(`${who}: кнопки «Прочитати бирку» нет`); await p.screenshot({ path: `${out}/${name}-2-кнопка-${i}.jpg`, quality: 88 });
      if (i) await p.locator('.pad-use').first().tap({ timeout: 4000 }); else await p.keyboard.press('KeyE', { delay: 80 });
      for (const [k, q] of two.entries()) { const ok = await until(async () => { const l = await leaf(q); return l.on && (!full || !!l.photo); }), l = await leaf(q); say(`${who} нажал, у ${k ? 'пальца' : 'клавиш'} листок ${l.on ? 'открыт' : 'закрыт'}: «${l.text.replace(/\n/g, ' ')}» фото ${l.photo || 'нет'}`); if (!ok) no(`${who} нажал, а у ${k} листок не открылся`); if (full ? !l.text.includes(WORDS) : /place\.|ch1|undefined/.test(l.text) || l.text.length < 10) no(`у ${k} не те слова`); }
      await sleep(500); await Promise.all(two.map((q, k) => q.screenshot({ path: `${out}/${name}-3-листок-жал${i}-${k}.jpg`, quality: 88 })));
      const press = () => (i ? p.locator('.pad-use').tap({ timeout: 4000 }) : p.keyboard.press('KeyE', { delay: 80 })), other = two[1 - i];
      if (full && !i) { // сам не исчезает, и реплика его не перекрывает
        await two[0].evaluate(() => globalThis.karpaty.ui.say('vira', 'scene.ch1.axe.1', 20)).catch((e) => no(`реплику не показать: ${e.message.slice(0, 80)}`)); await two[1].evaluate(() => globalThis.karpaty.ui.say('vira', 'scene.ch1.axe.1', 20)).catch(() => {}); await sleep(900);
        for (const [k, q] of two.entries()) { const c = await q.evaluate(() => { const a = document.querySelector('.leaf-page'), b = a.getBoundingClientRect(), miss = []; for (const [u, v] of [[0.3, 0.2], [0.5, 0.5], [0.5, 0.85], [0.5, 0.95], [0.8, 0.9]]) { const e = document.elementFromPoint(b.x + b.width * u, b.y + b.height * v); if (!a.contains(e)) miss.push(`${u},${v}: ${e?.className}`); } return { miss, low: Math.round(b.bottom), high: innerHeight, cut: a.scrollHeight - a.clientHeight }; }); say(`реплика поверх листка у ${k}: ${JSON.stringify(c)}`); if (c.miss.length) no(`у ${k} листок чем-то закрыт`); await q.screenshot({ path: `${out}/${name}-4-реплика-${k}.jpg`, quality: 88 }); }
        await sleep(25000); for (const [k, q] of two.entries()) if (!(await leaf(q)).on) no(`у ${k} листок исчез сам за 25 с`); else say(`у ${k} листок открыт и через 26 с`);
      }
      await press(); if (!(await until(async () => !(await leaf(p)).on, 1500))) no(`${who}: повторное нажатие не закрыло`); await sleep(1200); if ((await leaf(p)).on) no(`${who}: после закрытия открылся снова`); if (!(await leaf(other)).on) no(`${who} закрыл у себя, а закрылось и у напарника`); else say(`${who}: повторное нажатие закрыло у себя, напарник читает дальше`);
      await press(); if (!(await until(async () => (await leaf(p)).on, 3000))) no(`${who}: третье нажатие не открыло`);
      if (i) { const z = two[0], gap = async () => { const m = await me(z); return Math.hypot(m.x - point.x, m.z - point.z); }; await z.keyboard.press('Escape'); await z.keyboard.down('KeyW'); await until(async () => { await aim(z, point.x, point.z, 0.4); return (await gap()) < 1.4; }, 6000); await z.keyboard.up('KeyW'); await aim(z, point.x, point.z, 0.4); await sleep(500); const how = await z.evaluate(([x, z]) => { const g = globalThis.karpaty.game, h = g.hero, m = g.beings.mate, o = g.eyes.pos, d = g.eyes.dir, l = Math.hypot(d.x, d.z), t = ((m.x - o.x) * d.x + (m.z - o.z) * d.z) / l, off = Math.abs((m.x - o.x) * d.z - (m.z - o.z) * d.x) / l; return `до чемодана ${Math.hypot(h.x - x, h.z - z).toFixed(2)} м, напарник впереди на ${t.toFixed(2)} м, сбоку от взгляда на ${off.toFixed(2)} м, действие ${g.reach.deed}, меню ${globalThis.karpaty.ui.busy}`; }, [point.x, point.z]); say(`клавиши перед нажатием: ${how}`); await z.screenshot({ path: `${out}/${name}-5-вдвоём-0.jpg`, quality: 88 }); await two[0].keyboard.press('KeyE', { delay: 80 }); if (await until(async () => (await leaf(two[0])).on, 3000)) { await two[0].keyboard.down('KeyS'); if (!(await until(async () => !(await leaf(two[0])).on, 4000))) no('отошёл, а листок не закрылся'); else say('отошёл: листок закрылся'); await two[0].keyboard.up('KeyS'); } else no('клавиши: снова не открыл'); }
      // Закрывают по-разному: клавиши Esc, палец касанием, а в первый раз первого «бьют».
      if (!i) { await two[0].evaluate(() => { globalThis.karpaty.net.state.self.hp -= 10; }); if (!(await until(async () => !(await leaf(two[0])).on, 1500))) no('ударили, а листок не закрылся'); else say('удар −10 hp: листок закрылся сам'); } else await two[0].keyboard.press('Escape');
      await two[1].locator('.leaf-page').tap({ timeout: 4000 }); for (const [k, q] of two.entries()) if (!(await until(async () => !(await leaf(q)).on, 2500))) no(`у ${k} листок не закрылся`); await sleep(400); say('закрыт у обоих');
      if (!i) { await p.keyboard.down('KeyS'); await sleep(900); await p.keyboard.up('KeyS'); }
    }
  } catch (e) { no(String(e.stack ?? e).slice(0, 500)); } finally { for (const c of ctx) await c.close(); host.kill('SIGTERM'); await sleep(300); if (log.includes(WORDS)) no('слова места попали в журнал хоста'); }
}
/** Обычная записка: та же кнопка открывает и закрывает. */
async function note(bad, b) {
  const dir = mkdtempSync(join(tmp, 'n-')), save = join(dir, 'save.json'), port = await free(), q = JSON.parse(readFileSync('assets/world/ch1.json', 'utf8')).points.note2, s = JSON.parse(readFileSync(flag('save'), 'utf8')), no = (t) => { bad.push(`записка: ${t}`); console.log('[записка] НЕТ:', t); };
  s.players.forEach((p) => { p.Frame = 0; p.X = q.x + 1; p.Y = 0; p.Z = q.z + (p.Hero ? 1.5 : 0); }); writeFileSync(save, JSON.stringify(s));
  const host = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', save, '-quiet', '-seed', '7', '-personal', join(dir, 'нет.json')], { stdio: 'ignore' }), c = await b.newContext({ viewport: { width: 1194, height: 834 } }), p = await c.newPage();
  try {
    await p.addInitScript(() => localStorage.setItem('kin.lit', '1')); await until(() => fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false), 15000); await p.goto(`http://127.0.0.1:${port}/index.html?auto=1&hero=0&name=Перший&q=high&dpr=1`); await p.waitForFunction(() => globalThis.karpaty?.game?.placed && document.documentElement.dataset.ready === '1', null, { timeout: 90000 }); await sleep(2500);
    await aim(p, q.x, q.z, 0.05); await sleep(600); await p.keyboard.press('KeyE', { delay: 80 }); if (!(await until(async () => (await leaf(p)).on, 3000))) return no('не открылась'); await sleep(700); await p.keyboard.press('KeyE', { delay: 80 }); if (!(await until(async () => !(await leaf(p)).on, 1500))) no('второе нажатие не закрыло'); else console.log('[записка] открылась и закрылась той же кнопкой');
  } finally { await c.close(); host.kill('SIGTERM'); }
}
const bad = []; await Promise.all([launch({ gpu: true }).then(async (b) => { try { await note(bad, b); } catch (e) { bad.push(`записка: ${String(e).slice(0, 300)}`); } finally { await b.close(); } }), ...[['текст', true], ['пусто', false]].map(async ([n, f]) => { const b = await launch({ gpu: true }); try { await run(n, f, bad, b); } finally { await b.close(); } })]);
for (const x of bad) console.log('беда:', x); console.log(bad.length ? 'НЕТ' : 'да, оба случая'); process.exit(bad.length ? 1 : 0);
