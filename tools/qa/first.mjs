// Первые 60 секунд вдвоём: нет ли пустых мест и немых звуков. Звуки и часть текстур едут уже после первого кадра, на быстром стенде этого не видно, поэтому канал зажат как домашний Wi-Fi.
//   tools/qa/gpu.sh first --run '(cd server && go build -o ../karpaty-host ./cmd/karpaty) && node tools/qa/first.mjs --net 50'
// --net 50 мегабит в секунду на каждого (0 — без зажима), --sec 60, --size 1194x834, --q low, --out out/first; --deaf 45 придержать файлы звука на столько секунд, чтобы увидеть, что проверка краснеет. Первый стоит и оглядывается по кругу, второй ходит.
// Билет они не берут, поэтому реплик тут нет: голос слушает m1.mjs --ear --net 50.
// Код 1: звук просили, а он не прозвучал, хотя потом звучит; реплика скачана позже, чем её просили; редкий звук опоздал больше чем на 0,4 с; текстура доехала позже 3 с после показа; ответ 404; тишина дольше 2 с; ошибка в консоли; пустая картинка.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './page.mjs';
import { ours, fresh } from './host.mjs';
import { watcher } from './alive.mjs';
import { voidSpy } from './void.mjs';
import { ear, heard, slow, tellEar } from './ear.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [width, height] = flag('size', '1194x834').split('x').map(Number), net = Number(flag('net', '50')), sec = Number(flag('sec', '60')), out = flag('out', 'out/first'), server = flag('server', './karpaty-host'), bad = [], who = ['первый', 'второй'];
mkdirSync(out, { recursive: true }); if (typeof fresh === 'function') fresh(server);
const tmp = mkdtempSync(join(tmpdir(), 'first-')), port = await new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); });
const host = spawn(server, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', join(tmp, 's.json'), '-quiet', '-new'], { stdio: 'ignore' }); await ours(host, port);

const b = await launch(), eye = watcher(out, bad), errors = [[], []];
const two = await Promise.all([0, 1].map(async (i) => {
  const x = await b.newContext({ viewport: { width, height }, deviceScaleFactor: 1, hasTouch: true, isMobile: true }), p = await x.newPage(); await p.addInitScript(ear); await p.addInitScript(voidSpy);
  p.on('console', (m) => { if (m.type() === 'error' || /звук не/.test(m.text())) errors[i].push(m.text()); }); p.on('pageerror', (e) => errors[i].push(e.message)); p.on('response', (r) => { if (r.status() >= 400 && !/favicon|personal/.test(r.url())) bad.push(`${who[i]}: ${r.status()} ${new URL(r.url()).pathname}`); });
  if (net) await slow(p, net); if (flag('deaf')) await x.route('**/assets/audio/**', async (r) => { await sleep(Number(flag('deaf')) * 1000); await r.continue().catch(() => {}); }); return p;
}));
const mid = async (p, s) => { const l = p.locator(s).first(), q = await l.boundingBox(); await p.touchscreen.tap(q.x + q.width / 2, q.y + q.height / 2); };
const facts = (p) => p.evaluate(() => { const z = globalThis.karpaty, i = z.engine.renderer.info; return { calls: z.engine.stats.calls, tris: z.engine.stats.tris ?? i.render.triangles, textures: i.memory.textures, geometries: i.memory.geometries, programs: i.programs.length, frame: z.game.hero.frame }; });

await Promise.all(two.map(async (p, i) => {
  await p.goto(`http://127.0.0.1:${port}/?q=${flag('q', 'low')}&dpr=1&who=3`); await p.waitForSelector('.tk-name'); if (i) await p.locator('.tk-jackets label').nth(1).tap(); await p.locator('.tk-name').tap(); await p.keyboard.type(i ? 'Макс' : 'Оля'); await mid(p, 'form button.go');
  const go = p.locator('.brightbar button.go'); await go.waitFor({ timeout: 4000 }).catch(() => {}); if (await go.count()) await mid(p, '.brightbar button.go');
  await p.waitForFunction(() => globalThis.ear.t0, null, { timeout: 120000, polling: 50 });
}));
const T0 = Date.now(), t = () => (Date.now() - T0) / 1000, log = [[], []];
const shots = [0.3, 2, 5, 10, 20, 35, 50, sec - 1].filter((s) => s < sec);
await Promise.all(two.map(async (p, i) => {
  const c = await p.context().newCDPSession(p), touch = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: x === null ? [] : [{ id: 1, x, y }] }); let k = 0, n = 0;
  while (t() < sec) {
    if (k < shots.length && t() >= shots[k]) { const s = shots[k++]; log[i].push([s, await facts(p)]); await p.screenshot({ path: `${out}/${String(Math.round(s)).padStart(2, '0')}-${i}.jpg`, quality: 85 }); await eye(p, who[i], `${s} с`); continue; }
    if (i === 0) { await touch('touchStart', width * 0.6, height * 0.35); for (let q = 1; q <= 12; q++) { await touch('touchMove', width * 0.6 + q * 14, height * 0.35); await sleep(25); } await touch('touchEnd', null); await sleep(500); }
    else { const key = ['KeyW', 'KeyS'][n++ % 2]; await p.keyboard.down(key); await sleep(900); await p.keyboard.up(key); await sleep(250); }
  }
}));

const r = await Promise.all(two.map(heard));
await b.close(); host.kill('SIGTERM'); rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); writeFileSync(`${out}/first.json`, JSON.stringify({ net, r, log }, null, 1));

for (const [i, q] of r.entries()) {
  const w = who[i], gone = q.tex.find(([, l]) => !l.length)?.[0] ?? null, begin = q.tex[0]?.[1].length ?? 0;
  console.log(`${w}: игра показана через ${q.load} с; до показа скачано ${q.net.mb} МБ, ${q.net.files} файлов, последний на ${q.net.end} с (${Object.entries(q.net.kind).map((e) => e.join(' ')).join(', ')}); текстур в пути при показе ${begin}${begin ? `, последняя встала на ${gone} с` : ''}; тема скачана на ${q.theme} с`);
  for (const [s, f] of log[i]) console.log(`   ${String(s).padStart(4)} с: вызовы ${f.calls}, треугольники ${f.tris}, текстуры ${f.textures}, сетки ${f.geometries}, программы ${f.programs}`);
  tellEar(w, q, bad);
  if (gone === null) bad.push(`${w}: текстуры не доехали за ${sec} с: ${q.tex.at(-1)?.[1].join(', ')}`); else if (gone > 3) bad.push(`${w}: текстуры доехали только на ${gone} с, при показе не хватало ${q.tex[0][1].slice(0, 8).join(', ')}`);
  for (const e of new Set(errors[i])) bad.push(`${w}, консоль: ${e.slice(0, 240)}`);
}
console.log(eye.told()); if (bad.length) { console.error(`Беды: ${bad.length}\n${[...new Set(bad)].join('\n')}`); process.exit(1); } console.log(`первые ${sec} с: без пустых мест и без немых звуков, канал ${net || 'без зажима'}${net ? ' Мбит/с' : ''}`);
