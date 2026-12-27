// Прогон звука без ушей на сервере с видеокартой: tools/qa/gpu.sh audio --run 'node assets/audio/src/film.mjs first ch4'
// Страница sandbox/audio-film.html считает сцену в OfflineAudioContext и отдаёт WAV и числа, они ложатся в out/.
import { createServer } from 'node:http';
import { createReadStream, createWriteStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';
const root = new URL('../../../', import.meta.url).pathname, mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.m4a': 'audio/mp4', '.wasm': 'application/wasm' };
mkdirSync(join(root, 'out'), { recursive: true });
const srv = createServer((q, s) => {
  const p = normalize(decodeURIComponent(q.url.split('?')[0])).replace(/^(\.\.\/)+/, '');
  if (q.method === 'POST') { q.pipe(createWriteStream(join(root, 'out', p.replaceAll('/', '')))).on('finish', () => s.end('ok')); return; }
  const f = join(root, 'dist', p); if (!existsSync(f) || !statSync(f).isFile()) { s.writeHead(404).end(); return; } s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream', 'content-length': statSync(f).size }); createReadStream(f).pipe(s);
}).listen(0, '127.0.0.1'); await new Promise((r) => srv.once('listening', r));
const b = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox'] }); let code = 0;
await Promise.all(process.argv.slice(2).map(async (t) => {
  const p = await b.newPage(); p.on('pageerror', (e) => { code = 1; console.error(t, 'ошибка:', e.message); }); p.on('console', (m) => { if (m.type() !== 'log' && m.type() !== 'debug') console.error(t, m.text()); }); p.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('favicon')) console.error('нет файла:', r.url()); });
  await p.goto(`http://127.0.0.1:${srv.address().port}/sandbox/audio-film.html?t=${t}&save`); await p.waitForFunction(() => document.title === 'записано', null, { timeout: 150000 }); console.log(await p.evaluate(() => document.documentElement.dataset.result));
}));
await b.close(); srv.close(); process.exit(code);
