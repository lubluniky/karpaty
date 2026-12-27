// Готовит собранный клиент к раздаче: node tools/pack.mjs dist server/internal/web/site
// Каждому файлу хеш, тому, что сжимается, — двойник .br. Мак игроков потом ничего не считает и не жмёт.
// gzip не нужен: игра идёт по https, там Safari берёт br.
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { brotliCompress, constants } from 'node:zlib';
import { promisify } from 'node:util';

const [from, to] = process.argv.slice(2);
if (!from || !to) { console.error('node tools/pack.mjs <dist> <site>'); process.exit(2); }
const br = promisify(brotliCompress), sha = (b) => createHash('sha256').update(b).digest('hex').slice(0, 20);
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
const ready = /\.(ktx2|m4a|mp3|ogg|png|jpg|webp|woff2)$/; // уже сжаты

statSync(join(from, 'index.html'));
for (const f of readdirSync(to)) if (f !== 'README') rmSync(join(to, f), { recursive: true });
mkdirSync(to, { recursive: true });
cpSync(from, to, { recursive: true, filter: (f) => !/(^|\/)\.[^/]+$/.test(relative(from, f)) });

const names = walk(to).map((f) => relative(to, f)).filter((f) => f !== 'README').sort();
const files = {}, twins = {};
for (const f of names) files[f] = sha(readFileSync(join(to, f)));
const build = sha(JSON.stringify(files)).slice(0, 12);
// Страница знает свою сборку и называет её серверу: см. /ws?build= в internal/host.
for (const f of names) if (f.endsWith('.html')) {
  const page = readFileSync(join(to, f), 'utf8'), tagged = page.replace(/<head>/i, `<head>\n<meta name="build" content="${build}">`);
  if (tagged === page) { if (f === 'index.html') throw new Error(`${f}: нет <head>`); continue; } // песочницам сборка не нужна
  writeFileSync(join(to, f), tagged);
  files[f] = sha(tagged);
}
let raw = 0, sent = 0;
await Promise.all(names.map(async (f) => {
  const b = readFileSync(join(to, f));
  raw += b.length;
  if (!ready.test(f) && b.length > 256) {
    const z = await br(b, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_LGWIN]: 22, [constants.BROTLI_PARAM_SIZE_HINT]: b.length } });
    if (z.length < b.length * 0.95) { writeFileSync(join(to, f + '.br'), z); twins[f] = z.length; sent += z.length; return; }
  }
  sent += b.length;
}));
writeFileSync(join(to, '.pack.json'), JSON.stringify({ build, files, br: twins }));
const mb = (n) => (n / 2 ** 20).toFixed(1);
console.log(`сборка ${build}: ${names.length} файлов, ${mb(raw)} МБ, по сети ${mb(sent)} МБ`);
