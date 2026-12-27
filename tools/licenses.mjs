// У каждого чужого и своего файла в assets/ есть строка в assets/LICENSES.md, у каждого скана и записи из кода сборки — тоже. Без установки, секунда.
//   node tools/licenses.mjs [папка копии]      tools/check.mjs зовёт его и печатает замечания предупреждением
// Копия без .git (машина с картой, Builder) бывает неполной: там смотрим только, у всех ли файлов есть строка.
// Первый столбец: пути от assets/ со звёздочкой, можно несколько; «папка: имя, имя» — файлы в папке. Json рядом с файлом того же имени — его описание, отдельной строки не просит.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const root = process.argv[2] ?? new URL('..', import.meta.url).pathname, read = (f) => readFileSync(join(root, f), 'utf8');
const own = existsSync(join(root, '.git')), walk = (d) => (existsSync(join(root, d)) ? readdirSync(join(root, d), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`])) : []);
const git = (...p) => (own ? execFileSync('git', ['-C', root, 'ls-files', '-z', '--', ...p], { maxBuffer: 1 << 26 }).toString().split('\0').filter(Boolean) : p.flatMap(walk));
const doc = read('assets/LICENSES.md'), rows = doc.split('\n').filter((l) => /^\| (?!---|Файл|Freesound|\[\d)/.test(l)).map((l) => l.split('|')[1].trim());
const globs = rows.flatMap((c) => {
  const flat = c.replace(/\([^)]*\)/g, ' ').replaceAll('`', ' ').trim(), m = /^(\S+\/[\w-]+):\s(.*)$/.exec(flat); let dir = '';
  if (m) return m[2].split(/[\s,;]+/).filter((t) => /^[\w*.-]+$/.test(t)).map((t) => `${m[1]}/${t}`);
  return flat.split(/[\s,;:]+/).filter((t) => /^[\w*./{}-]+$/.test(t) && /[/*]|\.\w+$/.test(t)).map((t) => { if (t.includes('/')) { dir = dirname(t); return t; } return join(dir, t); });
}).map((g) => g.replace(/^assets\//, ''));
const re = globs.map((g) => [g, new RegExp(`^${g.replace(/[.+?^$()|[\]\\]/g, '\\$&').replace(/\{([^}]*)\}/g, (_, a) => `(${a.replaceAll(',', '|')})`).replace(/\*+/g, '.*')}${/\.\w+$|\*$/.test(g) ? '' : '(\\.\\w+)?'}$`)]);
const all = git('assets').map((f) => f.slice(7)).filter((f) => !/(^|\/)(LICENSES\.md|\.gitkeep|[\w-]+-OFL\.txt)$/.test(f) && !(/(^|\/)src\//.test(f) && !/\.so$/.test(f))), set = new Set(all), bad = [], used = new Set();
for (const f of all) {
  const hit = re.filter(([, r]) => r.test(f)); hit.forEach(([g]) => used.add(g));
  if (!hit.length && !(f.endsWith('.json') && ['.glb', '-color.ktx2', '.bin'].some((e) => set.has(f.slice(0, -5) + e)))) bad.push(`нет строки: assets/${f}`);
}
for (const g of own ? new Set(globs) : []) if (!used.has(g)) bad.push(`строка есть, файлов нет: ${g}`);
// Сканы Poly Haven и ambientCG по коду сборки, записи freesound по списку звука.
const code = git('assets/models/src', 'tools', 'client/src').filter((f) => /\.(py|mjs)$|\/src$/.test(f)).map(read).join('\n');
const ids = new Set([...code.matchAll(/\b(?:ph|acg):(\w+)/g), ...code.matchAll(/\b(?:poly|parts)\("(\w+)"/g), ...code.matchAll(/\bsimple\("\w+", "(\w+)"/g)].map((m) => m[1]).filter((i) => i !== 'имя'));
for (const i of ids) if (!doc.includes(i)) bad.push(`скан из кода сборки не назван: ${i}`);
const snd = Object.keys(JSON.parse(read('assets/audio/src/cc0.json'))); for (const i of snd) if (!doc.includes(`freesound.org/s/${i}/`)) bad.push(`запись freesound не названа: ${i}`);
for (const l of new Set(doc.split('\n').filter((l, i, a) => l.startsWith('| ') && !l.startsWith('| ---') && !l.startsWith('| Файл') && a.indexOf(l) !== i))) bad.push(`строка повторена: ${l.slice(0, 90)}`);
for (const b of bad) console.error('ПЛОХО ', b);
console.log(`лицензии: файлов ${all.length}, строк ${rows.length}, сканов ${ids.size}, записей ${snd.length}, замечаний ${bad.length}`); process.exit(bad.length ? 1 : 0);
