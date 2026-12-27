// Тот ли сервер отвечает на порту. Занят порт — игра молча встаёт на следующий, и сценарий проходил главу на чужом сервере: ложная зелёная или потерянная запись.
//   const srv = spawn(…); await ours(srv, port);
// Ждёт, пока на порту ответит именно этот процесс (/stats отдаёт pid). Иначе гасит своего и бросает понятную фразу. Ещё сверяет, что программа не старше server/, а dist/ не старше client/: иначе проверяем не ту сборку.
// Нарочно гоняешь старую сборку — KARPATY_OLD=1.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const clock = (t) => new Date(t).toLocaleString('ru', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' });
/** Самый свежий исходник в папке: [время, путь]. Проверки сборку не меняют. */
const newest = (dir, want) => { let top = [0, '']; const go = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) { if (!/^(node_modules|testdata|site|\..*)$/.test(e.name)) go(p); } else if (want.test(e.name) && !/[._]test\.\w+$/.test(e.name)) { const t = statSync(p).mtimeMs; if (t > top[0]) top = [t, p]; } } }; if (existsSync(dir)) go(dir); return top; };
const stale = (what, made, dir, want) => { const [t, p] = newest(dir, want); return t > made + 1000 ? `${what} от ${clock(made)}, а ${p} новее (${clock(t)}): собери заново или скажи KARPATY_OLD=1` : ''; };

/** Программа и клиент собраны из того, что лежит в этой папке. Пустая строка — да. */
export function fresh(exe, root = '.') {
  if (process.env.KARPATY_OLD === '1') return '';
  const page = join(root, 'dist/index.html'); if (!existsSync(page)) return `нет ${page}: сначала npx vite build`;
  return stale(`программа ${exe}`, statSync(exe).mtimeMs, join(root, 'server'), /\.go$/) || stale('dist/', statSync(page).mtimeMs, join(root, 'client'), /\.(ts|css|html)$/);
}

/** Дождаться своего сервера на этом порту. root — папка, которую ему дали в -dir; null — клиента не раздаёт. */
export async function ours(child, port, { ms = 20000, root = '.', quiet = false } = {}) {
  const no = (t) => { child.kill('SIGTERM'); throw new Error(`не тот сервер: ${t}`); };
  if (!child.pid) no(`${child.spawnfile} не запустился`);
  const old = root === null ? '' : fresh(child.spawnfile, root); if (old) no(old);
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) {
    if (child.exitCode !== null || child.signalCode) no(`наш вышел, не открыв порт ${port}: код ${child.exitCode ?? child.signalCode}`);
    const r = await fetch(`http://127.0.0.1:${port}/stats`, { signal: AbortSignal.timeout(3000) }).catch((e) => (e.name === 'TimeoutError' ? { mute: true } : null)); if (!r) continue;
    const s = r.ok ? await r.json().catch(() => null) : null;
    if (!s?.pid) no(`порт ${port} занят не игрой (${r.mute ? 'молчит' : `ответ ${r.status}`}), наш с pid ${child.pid} ушёл на другой`);
    if (s.pid !== child.pid) no(`порт ${port} занят чужим, pid ${s.pid}${s.build ? `, сборка ${s.build}` : ''}; наш с pid ${child.pid} ушёл на другой. Возьми другой порт`);
    if (root !== null) { const got = await fetch(`http://127.0.0.1:${port}/index.html`).then((q) => q.text()); if (got !== readFileSync(join(root, 'dist/index.html'), 'utf8')) no('отдаёт не ту страницу, что лежит в dist/'); if (!quiet) console.log(`сервер наш: порт ${port}, pid ${s.pid}, собран ${clock(statSync(child.spawnfile).mtimeMs)}, клиент ${got.match(/<script[^>]*src="[^"]*?([\w-]+\.js)/)?.[1] ?? "?"}`); }
    return s;
  }
  no(`за ${ms / 1000} с порт ${port} не открылся`);
}
