// Сервер для стенда (stand.mjs): тот же код, но такт идёт по зову, а молчащего не отпускают два часа, ведь игрок думает долго. Подмена через go build -overlay, исходники не трогаем.
//   node tools/qa/standbuild.mjs <куда положить программу>      GOOS=darwin GOARCH=arm64 — для Mini
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
const exe = resolve(process.argv[2] ?? 'out/host'), tmp = mkdtempSync(join(tmpdir(), 'stand-')), root = process.cwd(), pkg = join(root, 'server/internal/game'), door = join(root, 'server/internal/host/host.go');
const swap = (file, from, to) => { const a = readFileSync(file, 'utf8'), b = a.replace(from, to); if (a === b) { console.error(`${file} изменился: не нашёл ${from}`); process.exit(1); } return b; };
writeFileSync(join(tmp, 'loop.go'), swap(join(pkg, 'loop.go'), 'time.NewTicker(time.Second / Rate)', 'newFilmTicker(time.Second / Rate)'));
writeFileSync(join(tmp, 'host.go'), swap(door, /var idle = \d+ \* time\.Second/, 'var idle = 7200 * time.Second'));
copyFileSync(new URL('./ticker.go.txt', import.meta.url), join(tmp, 'ticker.go'));
writeFileSync(join(tmp, 'o.json'), JSON.stringify({ Replace: { [door]: join(tmp, 'host.go'), [join(pkg, 'loop.go')]: join(tmp, 'loop.go'), [join(pkg, 'film_ticker.go')]: join(tmp, 'ticker.go') } }));
const r = spawnSync('go', ['build', '-overlay', join(tmp, 'o.json'), '-o', exe, './cmd/karpaty'], { cwd: join(root, 'server'), stdio: 'inherit', env: { ...process.env, CGO_ENABLED: '0' } });
process.exit(r.status ?? 1);
