// Кладёт личное владельца (письмо, снимки) в готовую сборку на этом маке: node tools/personal.mjs <корень> <site>
// Содержимое и имена снимков никогда не печатаем. Поэтому же ошибка разбора без подробностей: JSON.parse цитирует текст.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const [root, site] = process.argv.slice(2), list = join(site, '.pack.json'), letter = 'data/personal.local.json', photos = join(root, 'assets/personal');
try {
  const pack = JSON.parse(readFileSync(list, 'utf8'));
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.name.startsWith('.') ? [] : e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  const all = [...(existsSync(join(root, letter)) ? [letter] : []), ...(existsSync(photos) ? walk(photos).map((f) => relative(root, f)) : [])];
  if (all[0] === letter) JSON.parse(readFileSync(join(root, letter), 'utf8'));
  for (const f of all) {
    mkdirSync(dirname(join(site, f)), { recursive: true }); copyFileSync(join(root, f), join(site, f));
    pack.files[f] = createHash('sha256').update(readFileSync(join(site, f))).digest('hex').slice(0, 20);
  }
  writeFileSync(list, JSON.stringify(pack));
} catch { console.error('личный файл есть, но в сборку не лёг: это не JSON или файл не читается'); process.exit(1); }
