// Песочница в WebKit на Metal прямо на маке: настоящий ASTC, без сервера и без node_modules. Секунды вместо очереди.
//   bun tools/tex/mac.mjs out/ 'land.html?at=s:100&head=1&torch=0&weather=rain' 'tex.html?close=1'
//   --over assets/models/hands.glb=out/A.glb  подменить один файл: сравнить варианты сжатия, не трогая ассеты
//   --root ПАПКА  собрать из другой копии (например из main: снимок «до»)    --size 912x420    --tag до  приставка к имени
// Не умеет страницы с import.meta.glob (целая игра): для них vite и сервер.
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync, spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const a = process.argv.slice(2), opt = (n, d) => { const i = a.indexOf(n); return i < 0 ? d : a.splice(i, 2)[1]; };
const root = resolve(opt('--root', join(import.meta.dirname, '../..'))), [w, h] = opt('--size', '1194x834').split('x'), tag = opt('--tag', ''), over = opt('--over', '').split('=').map((x, i) => (i ? resolve(x) : x)), out = resolve(a.shift() ?? 'out'), keep = join(tmpdir(), 'karpaty-tex'); mkdirSync(out, { recursive: true }); mkdirSync(keep, { recursive: true });
const v = (await Bun.file(join(root, 'package.json')).json()).dependencies.three, three = join(keep, `three-${v}`), app = join(keep, 'webkit'), src = join(import.meta.dirname, 'webkit.swift');
if (!existsSync(join(three, 'package/build'))) { const r = await fetch(`https://registry.npmjs.org/three/-/three-${v}.tgz`); if (!r.ok) throw new Error(`three: ${r.status}`); mkdirSync(three, { recursive: true }); await Bun.write(`${three}.tgz`, r); execFileSync('tar', ['-xzf', `${three}.tgz`, '-C', three, 'package/build', 'package/examples/jsm', 'package/package.json']); }
if (!existsSync(app) || statSync(app).mtimeMs < statSync(src).mtimeMs) execFileSync('swiftc', ['-O', src, '-o', app], { stdio: 'inherit' });
const P = join(three, 'package'), pages = new Map(), plugin = { name: 'three', setup(b) { b.onResolve({ filter: /^three$/ }, () => ({ path: join(P, 'build/three.module.js') })); b.onResolve({ filter: /^three\/(addons|examples\/jsm)\// }, (x) => ({ path: join(P, 'examples/jsm', x.path.replace(/^three\/(addons|examples\/jsm)\//, '')) })); } };
/** Страница: html как есть, её модуль собран в один файл. */
async function page(name) {
  const html = await Bun.file(join(root, 'client/sandbox', name)).text(), m = /src="([^"]+\.ts)"/.exec(html); if (!m) throw new Error(`${name}: нет модуля`);
  const r = await Bun.build({ entrypoints: [resolve(root, 'client/sandbox', m[1])], target: 'browser', plugins: [plugin], define: { 'import.meta.env.DEV': 'true' } }); if (!r.success) throw new Error(r.logs.join('\n')); pages.set(`/sandbox/${name}`, html.replace(m[1], `${name}.js`)); pages.set(`/sandbox/${name}.js`, await r.outputs[0].text());
}
const jobs = a.map((x) => ({ x, name: x.split('?')[0] })); await Promise.all([...new Set(jobs.map((j) => j.name))].map(page));
const srv = Bun.serve({ port: 0, hostname: '127.0.0.1', async fetch(q) { const p = decodeURIComponent(new URL(q.url).pathname), t = pages.get(p); if (t) return new Response(t, { headers: { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8' } }); if (p.startsWith('/libs/basis/') && !p.includes('..')) return new Response(Bun.file(join(P, 'examples/jsm', p))); // штатный KTX2Loader из three
  if (!/^\/(assets|data)\//.test(p) || p.includes('..')) return new Response('', { status: 404 }); const f = Bun.file(over[1] && p === `/${over[0]}` ? over[1] : join(root, p)); return (await f.exists()) ? new Response(f) : new Response('', { status: 404 }); } });
let bad = 0; const todo = [...jobs];
await Promise.all([0, 1].map(async () => { for (let j; (j = todo.shift());) {
  const file = join(out, `${tag}${j.x.replace('.html', '').replace(/[^\wа-я.-]+/gi, '-')}.png`), k = spawn(app, [`http://127.0.0.1:${srv.port}/sandbox/${j.x}`, file, w, h, '40']); let s = ''; k.stdout.on('data', (d) => { s += d; }); const code = await new Promise((r) => k.on('close', r));
  writeFileSync(file.replace(/png$/, 'txt'), s); const err = s.split('\n').filter((l) => /консоль: (error|warn)|ошибка|отказ|переход:|умер|НЕ ДОЖ/.test(l)); if (code || err.some((l) => !/консоль: warn/.test(l))) bad = 1; console.log(`${code ? 'ПЛОХО' : 'есть'} ${file}`); for (const l of [...new Set(err)].slice(0, 6)) console.log('  ', l.slice(0, 300));
} })); srv.stop(true); process.exit(bad);
