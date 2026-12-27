// Портреты с поляны montage одной командой, из корня своей копии репозитория на Mini:
//   node client/sandbox/montage/shot.mjs --as montage-heroes --show lad --shots hero-front,hero-34,face
// Кадры лягут в ~/ensemble-work/karpaty.shots/<имя после montage->/. Модель бери любую из assets/models/<id>.glb, коммит не нужен.
//   --show a,b     модели через запятую (для duo и lineup: --show lad+lass)     --shots  ракурсы через запятую, all = все
//   --t 2.5        момент времени     --size 1600x1000     --q high|mid|low     --extra "clip=walk&fire=2"
//   --box ID       снимать на своей поднятой машине (образ playwright): повторы идут за секунды, а не за минуту
// Внутри контейнера тот же файл сам собирает страницу, снимает в несколько вкладок и печатает вызовы и треугольники.
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { availableParallelism, homedir } from 'node:os';

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf(`--${n}`); return i < 0 ? d : argv[i + 1]; };
const ALL = 'hero-front,hero-34,hero-back,face,duo,monster,monster-dark,turn,lineup';
const show = opt('show', 'dummy').split(','), shots = opt('shots', 'hero-34').replace(/^all$/, ALL).split(',');
const root = new URL('../../../', import.meta.url).pathname;

if (!argv.includes('--inside')) {
  const as = opt('as'); if (!as) { console.error('нужно --as montage-<имя>'); process.exit(2); }
  const out = opt('out', join(homedir(), 'ensemble-work/karpaty.shots', as.replace(/^montage-/, '')));
  mkdirSync(out, { recursive: true });
  const pass = argv.filter((a, i) => !['--as', '--box', '--out'].includes(a) && !['--as', '--box', '--out'].includes(argv[i - 1]));
  const inner = `node client/sandbox/montage/shot.mjs --inside ${pass.map((a) => `'${a}'`).join(' ')}`;
  const run = (a) => spawnSync('builder', a, { cwd: root, stdio: 'inherit' }).status ?? 1;
  const box = opt('box');
  let code;
  if (box) { run(['push', box]); code = run(['exec', box, '--', inner]); run(['pull', box, 'out/shots', '--out', out]); }
  else code = run(['run', '--as', as, '--image', 'mcr.microsoft.com/playwright:v1.66.1-noble', '--cpu', '6', '--mem', '8', '--boat', 'never', '--collect', 'out/shots', '--out', out, '--', inner]);
  console.log('кадры:', out); process.exit(code);
}

const t0 = Date.now(), sh = (c) => { const r = spawnSync('bash', ['-c', c], { cwd: root, stdio: 'inherit' }); if (r.status) process.exit(r.status); };
if (!existsSync(join(root, 'node_modules/playwright'))) sh('npm ci --silent --no-audit --no-fund && npm i --no-save --silent playwright@1.66.1');
sh('rm -rf out/shots && mkdir -p out/shots && npx vite build --logLevel warn');
const dist = join(root, 'dist');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.wasm': 'application/wasm', '.glb': 'model/gltf-binary', '.png': 'image/png', '.jpg': 'image/jpeg' };
const srv = createServer((q, s) => {
  const f = join(dist, normalize(decodeURIComponent(q.url.split('?')[0])));
  if (!f.startsWith(dist) || !existsSync(f) || !statSync(f).isFile()) { s.writeHead(404).end(); return; }
  s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream' }); createReadStream(f).pipe(s);
}).listen(0, '127.0.0.1');
await new Promise((r) => srv.once('listening', r));
const { chromium } = await import('playwright');
const browser = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] });
const [w, h] = opt('size', '1600x1000').split('x').map(Number);
const jobs = show.flatMap((s) => shots.map((k) => [s, k]));
let code = 0;
const worker = async () => {
  for (let j; (j = jobs.shift()); ) {
    const [s, k] = j, name = `${s.replace(/\W+/g, '-')}-${k}${opt('tag', '') && '-' + opt('tag', '')}.png`, page = await browser.newPage({ viewport: { width: w, height: h } });
    page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/ReadPixels/.test(m.text())) { if (m.type() === 'error' && !/404/.test(m.text())) code = 1; console.log(`${name}: ${m.text().slice(0, 1500)}`); } });
    page.on('pageerror', (e) => { code = 1; console.log(`${name}: ошибка ${e.stack}`); });
    try {
      await page.goto(`http://127.0.0.1:${srv.address().port}/sandbox/montage.html?show=${encodeURIComponent(s)}&shot=${k}&t=${opt('t', '2.5')}&w=${w}&h=${h}&q=${opt('q', 'high')}&${opt('extra', '')}`, { waitUntil: 'commit' });
      await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
      await page.screenshot({ path: join(root, 'out/shots', name), timeout: 60000 });
      console.log(name, JSON.stringify(await page.evaluate(() => window.__stats)));
    } catch (e) { code = 1; console.log(`${name}: ${e.message.split('\n')[0]}`); }
    await page.close();
  }
};
await Promise.all(Array.from({ length: Math.max(1, Math.floor(availableParallelism() / 2)) }, worker));
await browser.close(); srv.close(); console.log(`готово за ${((Date.now() - t0) / 1000).toFixed(1)} с`); process.exit(code);
