// Замер скорости JavaScript на живом айфоне и айпаде. Ничего ставить не надо:
//   node tools/qa/webkit/speed.mjs            → печатает ссылку, её открывают в Safari в той же сети Wi-Fi
// Ответы устройств печатаются здесь и дописываются в speed-results.jsonl (--log путь). Порт: --port 8033. Стоп: Ctrl+C.
import { createServer } from 'node:http';
import { appendFileSync, readFileSync } from 'node:fs';
import { hostname, networkInterfaces } from 'node:os';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
const port = Number(arg('port', 8033)), log = arg('log', 'speed-results.jsonl'), page = readFileSync(new URL('./speed.html', import.meta.url));
createServer((q, s) => {
  const path = q.url.split('?')[0];
  if (q.method === 'POST' && path === '/result') {
    let b = ''; q.on('data', (d) => { b += d; if (b.length > 4000) q.destroy(); });
    q.on('end', () => { try { const r = JSON.parse(b); appendFileSync(log, JSON.stringify(r) + '\n'); console.log(`${r.kind === 'fast' ? 'БЫСТРО' : r.kind === 'mid' ? 'СРЕДНЕ' : 'МЕДЛЕННО'} ${r.ms} мс — ${r.device}, Safari ${r.version}, ${r.icon ? 'значок' : 'Safari'}, ${r.scheme}`); s.writeHead(204).end(); } catch { s.writeHead(400).end(); } });
  } else if (path === '/') s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(page);
  else s.writeHead(404).end();
}).listen(port, '0.0.0.0', () => {
  const ips = Object.values(networkInterfaces()).flat().filter((a) => a.family === 'IPv4' && !a.internal && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01]))/.test(a.address)).map((a) => a.address);
  console.log('Открой в Safari на устройстве в той же сети:'); for (const h of [...ips, hostname().replace(/\.local$/, '') + '.local']) console.log(`  http://${h}:${port}/`);
});
