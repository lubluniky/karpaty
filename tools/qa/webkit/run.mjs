// Все страницы client/sandbox в WebKit рядом с Хромиумом. Запускать на маке из своей копии:
//   node tools/qa/webkit/run.mjs                 свои страницы и то, что в копиях соседей отличается от моей
//   node tools/qa/webkit/run.mjs --own           только свои;  --only engine,k1  страницы по имени;  --trees forge-sky,forge-look  чьи копии
//   … --mac      привезти сборки для Metal; потом отдельно:
//   … --metal    системный WebKit этого Мака (Metal, как на айпаде) на привезённых сборках. На Маке живут и играют, поэтому: одно окно,
//                при нагрузке выше 10 ждём, работаем до 50 с, пауза 60 с. Прервали — следующий запуск продолжит. --again — снять заново
//   … --list     только назвать страницы
//   … --keep     не стирать прошлые снимки, а дополнить;  --back папка,папка  взять готовые ответы сервера, ничего не запуская
//   … --lose     после снимка отобрать контекст WebGL и вернуть: кадр должен стать прежним
//   … --http     открыть без https;  --size 912x420;  --shards 3 --cpu 4 --mem 6: доли идут друг за другом, сервер общий; --at-once 2 — по две  --out папка (по умолчанию ~/ensemble-work/karpaty-shots/webkit)
// Сборка и оба браузера работают на сервере через Builder. Чужие копии только читаются, вместе с незакоммиченным.
// Код 1 — есть страница, где WebKit хуже: не открылась, ругается или не собрал шейдер.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, linkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, statSync, writeFileSync, createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { homedir, loadavg, tmpdir } from 'node:os';
import { basename, dirname, extname, join, normalize, resolve } from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; }, has = (n) => process.argv.includes('--' + n), list = (v) => (v ? v.split(',') : null);
const here = import.meta.dirname, root = resolve(here, '../../..'), WT = join(homedir(), 'ensemble-work/karpaty.wt.noindex'), out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty-shots/webkit')));
const size = arg('size', '1194x834').split('x').map(Number), only = list(arg('only')), trees = list(arg('trees'));
/** Виды страниц: без списка страница открывается один раз. */
const VIEWS = { engine: ['view=forest', 'view=car', 'view=cab', 'proof'] };
/** Чья страница. У остальных лежат её старые копии, их не открываем; кого нет в списке, тот forge-<страница>. */
const OWNER = { k1: 'forge-look', wagon: 'forge-cabin', cab: 'montage-fx', places: 'forge-depot', wet: 'forge-glass', audio: 'montage-audio', 'audio-film': 'montage-audio', art: 'montage-lead', index: 'forge-play' };
/** Страницы, которые ждут касания и сами о готовности не говорят. */
const TAP = { audio: '#go' };
const PIN = 'q=high&dpr=1';
/** Сборки для Metal, без assets и data: их отдаём из копии хозяина. */
const DISTS = out + '-dists';
if (has('metal')) process.exit(await metal());

/** Файлы страницы вместе со всем, что она тянет: по ним видно, отличается ли она от моей. */
function closure(tree, page) {
  const seen = new Map(), base = join(tree, 'client'), queue = [join(tree, 'client', page)];
  const find = (f) => [f, f + '.ts', join(f, 'index.ts')].find((x) => existsSync(x) && statSync(x).isFile());
  while (queue.length) {
    const f = queue.pop(); if (seen.has(f)) continue;
    const text = readFileSync(f, 'utf8'); seen.set(f, text);
    for (const m of text.matchAll(/(?:from\s*|import\s*\(?\s*|src=|href=)["']([^"']+)["']/g)) {
      const s = m[1].split('?')[0], to = s.startsWith('.') ? resolve(dirname(f), s) : s.startsWith('@/') ? join(base, 'src', s.slice(2)) : s.startsWith('@data/') ? join(tree, 'data', s.slice(6)) : null, hit = to && find(to);
      if (hit && /\.(ts|js|css|json|html)$/.test(hit)) queue.push(hit);
    }
  }
  const files = [...seen.keys()].sort(), h = createHash('sha1'); for (const f of files) h.update(f.slice(tree.length)).update(seen.get(f)); return { hash: h.digest('hex'), live: seen.size > 1, files: files.map((f) => f.slice(tree.length + 1)) };
}
const git = (tree, ...a) => execFileSync('git', ['-C', tree, ...a], { maxBuffer: 1 << 26 }).toString().split('\0').filter(Boolean);
/** Что сосед поменял сам, вместе с незакоммиченным. Просто отставшая от main копия сюда не попадёт. */
const changed = (tree) => new Set([...git(tree, 'diff', '--name-only', '-z', execFileSync('git', ['-C', tree, 'merge-base', 'HEAD', 'main']).toString().trim()), ...git(tree, 'ls-files', '-oz', '--exclude-standard')]);
const pagesOf = (tree) => { const d = join(tree, 'client/sandbox'); return [...(existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.html')).map((f) => 'sandbox/' + f) : []), 'index.html'].filter((p) => existsSync(join(tree, 'client', p))); };

const mine = basename(root), known = new Set(), pages = [], used = new Set(), skipped = [];
const names = trees ?? [mine, ...(has('own') ? [] : readdirSync(WT).filter((n) => n !== mine && existsSync(join(WT, n, 'client'))))];
for (const name of names) {
  const tree = name === mine ? root : join(WT, name); if (!existsSync(join(tree, 'client'))) { console.error('нет копии', name); continue; }
  const his = name === mine ? null : changed(tree);
  for (const page of pagesOf(tree)) {
    const short = basename(page, '.html'); if (only && !only.includes(short)) continue;
    const c = closure(tree, page); if (!c.live) { if (name === mine) skipped.push(page + ' (пустая)'); continue; } // заготовка без скрипта
    const owner = OWNER[short] ?? 'forge-' + short; if (his && !trees && name !== owner) continue; // черновые копии и чужие старые страницы: только по --trees
    if (his && !c.files.some((f) => his.has(f))) continue;
    if (known.has(page + c.hash)) continue; known.add(page + c.hash); used.add(name);
    for (const v of VIEWS[short] ?? ['']) pages.push({ id: [name, short, v.replace(/\W+/g, '-')].filter(Boolean).join('--'), tree: name, page, tap: TAP[short], query: [PIN, v].filter(Boolean).join('&') });
  }
}
if (!pages.length) { console.error('нечего открывать'); process.exit(2); }
if (has('list')) { for (const p of pages) console.log(p.id); process.exit(0); }

const stage = mkdtempSync(join(tmpdir(), 'karpaty-webkit-')); let code = 1;
try {
  // Ключи и письмо владельца на сервер не едут; модели-исходники и снимки не нужны.
  const no = /(^|\/)\.env|\.(pem|key|p12)$|^data\/personal\.json$|^assets\/models\/src\/|^(out|builder-out|dist|server|proto|docs)\/|\.(blend|psd|exr)$/;
  // Одинаковые файлы разных копий едут один раз: карта мира и сканы лежат у всех.
  const map = {}; mkdirSync(join(stage, 'blobs'));
  for (const name of used) {
    const tree = name === mine ? root : join(WT, name), m = (map[name] = {});
    for (const f of git(tree, 'ls-files', '-coz', '--exclude-standard')) {
      if (no.test(f) || f.endsWith('.gitignore') || !existsSync(join(tree, f)) || !statSync(join(tree, f)).isFile()) continue;
      const b = readFileSync(join(tree, f)), h = createHash('sha1').update(b).digest('hex'); m[f] = h; if (!existsSync(join(stage, 'blobs', h))) writeFileSync(join(stage, 'blobs', h), b);
    }
  }
  writeFileSync(join(stage, 'files.json'), JSON.stringify(map));
  for (const f of ['package.json', 'package-lock.json']) cpSync(join(root, f), join(stage, f));
  for (const f of ['inside.mjs', 'probe.js']) cpSync(join(here, f), join(stage, f));
  writeFileSync(join(stage, 'plan.json'), JSON.stringify({ size, timeout: Number(arg('timeout', 120)) * 1000, http: has('http'), lose: has('lose'), pages, dist: has('mac') }));
  console.error(`страниц ${pages.length} из копий: ${[...used].join(', ')}; ${(readdirSync(join(stage, 'blobs')).reduce((n, f) => n + statSync(join(stage, 'blobs', f)).size, 0) / 1e6).toFixed(0)} МБ`);
  // Доли едут друг за другом: сервер общий. Готовую сразу кладём в out, чтобы остановка её не потеряла.
  if (!has('keep')) for (const d of [out, DISTS]) rmSync(d, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const old = join(out, 'report.json'), r = existsSync(old) ? JSON.parse(readFileSync(old, 'utf8')) : { sec: 0, cores: 0, broken: {}, rows: [] }; r.sec = 0; r.skipped = skipped;
  const take = (got) => {
    const f = join(got, 'out/report.json'); if (!existsSync(f)) return false; const p = JSON.parse(readFileSync(f, 'utf8'));
    cpSync(join(got, 'out'), out, { recursive: true }); if (existsSync(join(got, 'dists'))) for (const t of readdirSync(join(got, 'dists'))) { rmSync(join(DISTS, t), { recursive: true, force: true }); cpSync(join(got, 'dists', t), join(DISTS, t), { recursive: true, filter: (f) => !/^\/(assets|data)(\/|$)/.test(f.slice(join(got, 'dists', t).length)) }); }
    const key = (x) => x.id + x.engine, fresh = new Set(p.rows.map(key)); r.rows = [...r.rows.filter((x) => !fresh.has(key(x))), ...p.rows]; r.sec += p.sec; r.cores = p.cores; for (const t of new Set(p.rows.map((x) => x.tree))) delete r.broken[t]; Object.assign(r.broken, p.broken);
    writeFileSync(old, JSON.stringify(r, null, 1)); return true;
  };
  const back = list(arg('back')); if (back) for (const d of back) { if (!take(d)) throw new Error('нет отчёта в ' + d); }
  else {
    const n = Math.min(Number(arg('shards', 3)), pages.length), all = pages.map((p, i) => ({ ...p, shard: Math.floor((i * n) / pages.length) })), files = JSON.parse(readFileSync(join(stage, 'files.json'), 'utf8')), plan = JSON.parse(readFileSync(join(stage, 'plan.json'), 'utf8')), queue = Array.from({ length: n }, (_, k) => k);
    const go = async (k) => {
      const dir = join(stage, 'shard' + k), got = join(stage, 'back' + k), own = all.filter((p) => p.shard === k), need = new Set(own.map((p) => p.tree)); mkdirSync(dir);
      const map = Object.fromEntries(Object.entries(files).filter(([t]) => need.has(t))); mkdirSync(join(dir, 'blobs')); for (const h of new Set(Object.values(map).flatMap((m) => Object.values(m)))) linkSync(join(stage, 'blobs', h), join(dir, 'blobs', h));
      for (const f of ['package.json', 'package-lock.json', 'inside.mjs', 'probe.js']) cpSync(join(stage, f), join(dir, f));
      writeFileSync(join(dir, 'files.json'), JSON.stringify(map)); writeFileSync(join(dir, 'plan.json'), JSON.stringify({ ...plan, pages: own })); execFileSync('git', ['init', '-q'], { cwd: dir });
      const c = await new Promise((ok) => spawn('builder', ['run', '--as', 'forge-2-webkit', '--image', 'mcr.microsoft.com/playwright:v1.66.1-noble', '--cpu', arg('cpu', '4'), '--mem', arg('mem', '6'), '--timeout', '25m', '--wait', '12m', '--collect', 'out', ...(has('mac') ? ['--collect', 'dists'] : []), '--out', got, '--',
        'npm ci --silent --no-audit --no-fund && npm i --no-save --silent --no-audit --no-fund playwright@1.66.1 && node inside.mjs'], { cwd: dir, stdio: ['ignore', 'inherit', 'inherit'] }).on('close', ok));
      if (!take(got)) { r.lost = [...(r.lost ?? []), ...own.map((p) => p.id)]; console.error(`доля ${k}: сервер не вернул отчёт, код ${c}`); }
    };
    await Promise.all(Array.from({ length: Number(arg('at-once', 1)) }, async () => { for (let k; (k = queue.shift()) !== undefined;) await go(k); }));
  }
  writeFileSync(join(out, 'report.json'), JSON.stringify(r, null, 1)); code = table(r);
} finally { rmSync(stage, { recursive: true, force: true }); }
process.exit(code);

/** Те же сборки в системном WebKit: Metal, настоящие пределы видеокарты Apple. */
async function metal() {
  const file = join(out, 'report.json'), r = JSON.parse(readFileSync(file, 'utf8')), sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), LOAD = Number(arg('load', 10)), only = list(arg('only'));
  const bin = join(tmpdir(), 'karpaty-wk-' + createHash('sha1').update(readFileSync(join(here, 'mac.swift'))).digest('hex').slice(0, 10));
  if (!existsSync(bin)) execFileSync('swiftc', ['-O', '-suppress-warnings', join(here, 'mac.swift'), '-o', bin], { stdio: 'inherit' });
  const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };
  const pages = []; for (const x of r.rows) if (existsSync(join(DISTS, x.tree)) && !pages.some((p) => p.id === x.id) && (!only || only.some((o) => x.id.includes(o)))) pages.push({ id: x.id, tree: x.tree, page: x.page, tap: x.tap, query: x.query });
  const done = new Set(has('again') ? [] : r.rows.filter((x) => x.engine === 'metal').map((x) => x.id)), left = pages.filter((p) => !done.has(p.id)), ports = {}, servers = [];
  for (const t of new Set(left.map((p) => p.tree))) {
    const src = t === basename(root) ? root : join(WT, t), srv = createServer((q, s) => { const u = normalize('/' + decodeURIComponent(q.url.split('?')[0])), f = /^\/(assets|data)\//.test(u) && u !== '/data/personal.json' ? join(src, u) : join(DISTS, t, u); if (!existsSync(f) || !statSync(f).isFile()) return void s.writeHead(404).end(); s.writeHead(200, { 'content-type': mime[extname(f)] ?? 'application/octet-stream', 'content-length': statSync(f).size }); createReadStream(f).pipe(s); }).listen(0, '127.0.0.1');
    await new Promise((ok) => srv.once('listening', ok)); ports[t] = srv.address().port; servers.push(srv);
  }
  const lock = '/tmp/karpaty-gpu.lock'; let since = 0;
  for (const p of left) {
    if (since && Date.now() - since > 25000) { console.error('пауза 60 с'); await sleep(60000); since = 0; } // страница до 25 с, вместе меньше 50
    for (let told = false; loadavg()[0] > LOAD; await sleep(10000)) { if (!told) console.error(`нагрузка ${loadavg()[0].toFixed(1)}, жду`); told = true; since = 0; }
    for (let i = 0; ; i++) { try { mkdirSync(lock); break; } catch { if (i > 180) throw new Error('видеокарта занята: ' + lock); await sleep(1000); } }
    since ||= Date.now(); const row = { ...p, engine: 'metal', console: [], ok: false, sec: 0 };
    try {
      const text = await new Promise((ok) => { let s = ''; const k = spawn(bin, [`http://127.0.0.1:${ports[p.tree]}/${p.page}?${p.query}`, join(out, p.id + '.metal.png'), '--size', size.join('x'), '--timeout', '25', ...(p.tap ? ['--ready', `!!document.querySelector('${p.tap}')`] : []), '--inject', join(here, 'probe.js'), '--eval', '__probe.collect()']); k.stdout.on('data', (d) => (s += d)); k.on('close', () => ok(s)); });
      const v = JSON.parse(text || '{"ok":false,"sec":0,"console":["системный WebKit не ответил"]}'); Object.assign(row, { ok: v.ok, sec: v.sec, console: v.console, probe: v.value ?? null, load: loadavg()[0] });
    } finally { rmdirSync(lock); }
    r.rows = [...r.rows.filter((x) => x.id !== p.id || x.engine !== 'metal'), row]; writeFileSync(file, JSON.stringify(r, null, 1)); console.error('metal', p.id, row.ok ? 'готово' : 'НЕТ', row.sec.toFixed(0) + 'с');
  }
  for (const s of servers) s.close(); return table(r);
}

function table(r) {
  const bad = (x) => [...(x.probe?.shaderLogs ?? []), ...(x.probe?.programLogs ?? []), ...(x.probe?.fb ?? []).map((f) => 'неполный буфер ' + f), ...(x.probe?.glErrors ?? []).map((e) => 'ошибка GL ' + e), ...x.console], pad = (s, n) => String(s).slice(0, n).padEnd(n);
  const E = { webkit: 'WebKit', chromium: 'Хромиум', metal: 'Metal' }; let worst = 0; const pages = []; for (const x of r.rows) if (!pages.some((p) => p.id === x.id)) pages.push(x);
  console.log(`\n${pad('страница', 38)}${pad('движок', 9)}${pad('итог', 9)}${pad('сек', 6)}${pad('шейд.', 7)}${pad('жалоб', 7)}${pad('varying', 9)}${pad('карт', 6)}${pad('проходов', 10)}разница с Хромиумом`);
  for (const p of pages) for (const x of r.rows.filter((y) => y.id === p.id).sort((a, b) => Object.keys(E).indexOf(a.engine) - Object.keys(E).indexOf(b.engine))) {
    const n = bad(x).length, q = x.probe; if (x.engine !== 'chromium' && (!x.ok || n)) worst = 1;
    console.log(pad(p.id, 38) + pad(E[x.engine], 9) + pad(x.ok ? 'открылась' : 'НЕТ', 9 + 1) + pad(x.sec.toFixed(1), 6) + pad(q?.programs ?? '-', 6) + pad(n || '-', 7) + pad(q?.maxVarying?.[0] || '-', 9) + pad(q?.maxSamplers?.[0] || '-', 6) + pad(q?.frame?.length || '-', 10) + (x.diff ? `${x.diff.mean.toFixed(1)} из 255, заметно ${x.diff.far.toFixed(1)} %` : ''));
  }
  for (const x of r.rows) if (x.lose) { const [a, b] = x.lostLight ?? [0, 0]; if (x.lose !== 'вернулся' || Math.abs(a - b) > Math.max(2, a * 0.15)) worst = 1; console.log(`потеря контекста  ${pad(x.id, 38)}${x.lose}, яркость ${a.toFixed(1)} → ${b.toFixed(1)}`); }
  for (const x of r.rows) if (x.probe?.proof) console.log(`самопроверка ${E[x.engine]} ${x.id}: ${JSON.stringify(x.probe.proof)}`);
  const notes = new Map(); for (const x of r.rows) for (const s of bad(x)) { const k = `[${E[x.engine]}] ${s}`; notes.set(k, [...(notes.get(k) ?? []), x.id]); }
  if (notes.size) { console.log('\nЖалобы:'); for (const [k, v] of notes) console.log(`- ${v.length > 2 ? v.length + ' страниц, ' + v[0] : v.join(', ')}\n  ${k.slice(0, 500).replace(/\n/g, '\n  ')}`); }
  if (r.lost?.length) { worst = 1; console.log('\nНЕ ПРОВЕРЕНЫ, сервер не ответил:', r.lost.join(', ')); }
  if (r.skipped?.length) console.log('\nПропущены:', r.skipped.join(', '));
  console.log(`\nна сервере ${r.sec.toFixed(0)} с, ядер ${r.cores}. Снимки и report.json: ${out}`); return worst;
}
