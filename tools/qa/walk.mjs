// Обход: закреплённые точки и весь путь главы, каждая точка — своя страница с остановленным временем, поэтому числа повторяются от запуска к запуску.
//   tools/qa/gpu.sh walk --run 'node tools/qa/walk.mjs'                          все точки, итог out/walk.json, снимки out/walk/, общий лист out/walk.jpg
//   … walk.mjs --only cab,torch,wagon   --size 912x420 --dpr 1.75   --jobs 4 (сколько Хромиумов сразу)   --twice (снять каждую дважды и сверить пиксели)   --page 'sandbox/k1.html?view=cab' (своя страница вместо точек)   --top (что сколько весит в видеопамяти)
//   --apple видеопамять в пересчёте на iPad и iPhone: минус 71,9 МБ в главе 1, 77,2 в главе 4, 74,4 в главе 5 (таблица в docs/textures.md), в остальных как в первой; потолок 240. Карта ПК держит сжатые текстуры крупнее, вычет посчитан, живьём на устройстве не мерили. Плотность бери как на устройстве: --dpr 1.6, телефон 1.75
//   --mate напарник в каждой точке в полутора шагах перед глазами, а не в вагоне;   --one все точки одной страницей: память копится по дороге, как в игре
// Сравнивает с docs/qa/walk.json. Принять новые числа за норму: cp out/walk.json docs/qa/walk.json
// Код 1: вышли за потолок GAME.md, ошибка в консоли, чёрный кадр, точка не открылась. Скорость здесь не меряем: часы остановлены.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { POINTS, goto, heavy, launch, openFrozen, serve, stats } from './page.mjs';

const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, t0 = Date.now();
const out = flag('out', 'out'), size = flag('size', '1194x834'), dpr = Number(flag('dpr', '1')), single = args.includes('--one'), /** --own: плотность решает движок (q=high), касания включены */ own = args.includes('--own'), jobs = single ? 1 : Number(flag('jobs', '4')), only = flag('only')?.split(','), page = flag('page');
const apple = args.includes('--apple'), LESS = { 1: 71.9, 4: 77.2, 5: 74.4 }, /** глава каждой точки, со страницы */ part = {}, less = (n) => LESS[part[n]] ?? LESS[1], LIMIT = { calls: 150, tris: 400000, mb: 250 }, limit = (n, k) => (apple && k === 'mb' ? 240 + less(n) : LIMIT[k]), key = `${size}@${dpr}`;
const all = page ? { page: { page } } : POINTS, unknown = only?.filter((n) => !all[n]) ?? [];
if (unknown.length) { console.error('нет точек:', unknown.join(', '), '\nесть:', Object.keys(all).join(', ')); process.exit(2); }
const names = Object.keys(all).filter((n) => !only || only.includes(n)), was = existsSync('docs/qa/walk.json') ? JSON.parse(readFileSync('docs/qa/walk.json', 'utf8'))[key] ?? {} : {};
mkdirSync(`${out}/walk`, { recursive: true });

const srv = await serve(), got = {}, bad = [], queue = [...names], spent = [], missing = new Set(), tops = {};
/** Напарник идёт с нами: каждый кадр ставим его перед героем, чуть сбоку, в той же системе отсчёта. */
const mate = (p) => p.evaluate(() => { const z = globalThis.karpaty, s = z.net.state, e = [...s.entities.values()].find((q) => q.kind === 1 && q.id !== s.me); if (!e) throw new Error('напарника на странице нет'); if (globalThis.karpatyMate) return; globalThis.karpatyMate = e.id; const g = z.game, old = g.update.bind(g); g.update = (...a) => { const h = g.hero, y = h.yaw, c = Math.cos(y), n = Math.sin(y); e.frame = h.frame; e.x = h.x + n * 1.4 + c * 0.35; e.z = h.z + c * 1.4 - n * 0.35; e.y = h.y; e.yaw = y + 2.6; e.speed = 0; e.state &= ~3; return old(...a); }; });
let shared = null;
const one = async (b, n) => {
  const t = Date.now(), p = single ? (shared ??= await openFrozen(b, srv.url, all.attack ?? all[n], { size, dpr, own, touch: own })) : await openFrozen(b, srv.url, all[n], { size, dpr, own, touch: own }), opened = Date.now(); if (args.includes('--mate')) await mate(p);
  try { await goto(p, all[n]); const s = await stats(p); part[n] = await p.evaluate(() => globalThis.karpaty?.net?.state.chapter ?? 1); if (own) s.dpr = await p.evaluate(() => { const c = document.getElementById('view'); return +(c.width / c.clientWidth).toFixed(2); }); const png = await p.screenshot({ path: `${out}/walk/${n}.png`, animations: 'disabled' }); if (args.includes('--top')) tops[n] = await heavy(p); p.missing.forEach((f) => missing.add(f)); spent.push([n, opened - t, Date.now() - opened]); return { s, png, errors: [...new Set(p.errors.splice(0))] }; } finally { if (!single) await p.close(); }
};
await Promise.all(Array.from({ length: Math.min(jobs, names.length) }, async () => {
  const b = await launch({ gpu: true });
  for (let n; (n = queue.shift()); ) {
    try {
      const { s, png, errors } = await one(b, n); got[n] = s;
      for (const k in LIMIT) if (s[k] > limit(n, k)) bad.push(`${n}: ${k} ${s[k]}, потолок ${limit(n, k)}`);
      for (const e of errors) bad.push(`${n}: консоль: ${e.slice(0, 200)}`);
      if (args.includes('--twice')) { const h = (x) => createHash('sha1').update(x).digest('hex'), again = await one(b, n); if (h(again.png) !== h(png)) bad.push(`${n}: второй раз вышел другой кадр`); if (JSON.stringify(again.s) !== JSON.stringify(s)) bad.push(`${n}: второй раз вышли другие числа ${JSON.stringify(again.s)}`); }
    } catch (e) { bad.push(`${n}: не открылась: ${String(e).split('\n')[0].slice(0, 200)}`); }
  }
  await b.close();
}));

writeFileSync(`${out}/walk-raw.json`, JSON.stringify({ key, got, bad }, null, 1)); // лист может не сняться, числа останутся
// Общий лист и проверка на чёрный кадр: разброс яркости почти ноль.
const b = await launch({ gpu: true }), p = await b.newPage({ viewport: { width: 1600, height: 900 } }), shot = names.filter((n) => got[n]);
// Картинки листа отдаём с диска по одной: сотня мегабайт одной строкой роняла браузер на плотности 1,6 и 2.
await p.route('http://walk.local/**', (r) => { const f = new URL(r.request().url()).pathname.slice(1); return f ? r.fulfill({ path: `${out}/walk/${f}`, contentType: 'image/png' }) : r.fulfill({ body: '<!doctype html>', contentType: 'text/html' }); }); await p.goto('http://walk.local/');
await p.setContent(`<style>body{margin:0;background:#111;color:#ddd;font:13px system-ui;display:grid;grid-template-columns:repeat(5,1fr);align-content:start;gap:6px;padding:6px}img{width:100%;display:block}</style>${shot.map((n) => `<div><img id="${n}" src="http://walk.local/${n}.png">${n}: ${got[n].calls} выз., ${Math.round(got[n].tris / 1000)} тыс., ${got[n].mb} МБ</div>`).join('')}`);
const light = await p.evaluate(async () => { const r = {}; for (const i of document.images) { await i.decode(); const c = document.createElement('canvas'); c.width = 64; c.height = 48; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 64, 48); const d = g.getImageData(0, 0, 64, 48).data; let a = 0, q = 0; for (let k = 0; k < d.length; k += 4) { const y = d[k] * 0.21 + d[k + 1] * 0.72 + d[k + 2] * 0.07; a += y; q += y * y; } const n = d.length / 4; a /= n; r[i.id] = [Math.round(a * 10) / 10, Math.round(Math.sqrt(Math.max(0, q / n - a * a)) * 10) / 10]; } return r; });
for (const n of shot) { got[n].light = light[n]; if (light[n][1] < 1.5) bad.push(`${n}: кадр пустой, разброс яркости ${light[n][1]}`); }
if (shot.length) await p.screenshot({ path: `${out}/walk.jpg`, fullPage: true, quality: 82 }); await b.close(); srv.close();

const diff = (n, k) => { const a = was[n]?.[k]; return a === undefined || a === got[n][k] ? '' : ` (было ${a})`; };
for (const n of shot) { const s = got[n]; console.log(`${n.padEnd(10)} вызовы ${s.calls}${diff(n, 'calls')}, треугольники ${s.tris}${diff(n, 'tris')}, память ${s.mb} МБ${diff(n, 'mb')} (текстуры ${s.texMb}, движок считает ${s.engineMb}), шейдеры ${s.programs}${diff(n, 'programs')}`); }
const old = existsSync('docs/qa/walk.json') ? JSON.parse(readFileSync('docs/qa/walk.json', 'utf8')) : {};
writeFileSync(`${out}/walk.json`, JSON.stringify({ ...old, [key]: only || page ? { ...was, ...got } : got }, null, 1).replace(/\n {3,}/g, ' ').replace(/\n {2}\}/g, ' }') + '\n');
if (args.includes('--times')) for (const [n, a, c] of spent) console.log(`${n}: открытие ${a} мс, кадр ${c} мс`);
for (const n in tops) { console.log(`\n${n}: самые тяжёлые текстуры, МБ`); for (const [mb, what, who] of tops[n]) console.log(`  ${String(mb).padStart(6)}  ${what}  ${who}`); }
if (missing.size) console.log(`вместо моделей заглушки: ${[...missing].join(', ')}`);
{ const top = [...shot].sort((a, b) => got[b].mb - got[a].mb); console.log(`память${args.includes('--mate') ? ', напарник рядом' : ''}${single ? ', одной страницей' : ''}, ${key}${own ? `, движок выбрал плотность ${got[top[0]]?.dpr}` : ''}: больше всего ${top.slice(0, 5).map((n) => `${n} ${got[n].mb}`).join(', ')}; меньше всего ${top.at(-1)} ${got[top.at(-1)]?.mb}; выше потолка: ${top.filter((n) => got[n].mb > limit(n, 'mb')).length} из ${top.length}${apple ? `; на Apple около ${Math.max(...top.map((n) => got[n].mb - less(n))).toFixed(1)}, потолок 240` : ''}`); }
console.log(`снято ${shot.length} из ${names.length} за ${((Date.now() - t0) / 1000).toFixed(0)} с, ${key}`);
if (bad.length) { console.error(`\nБеды: ${bad.length}\n` + bad.sort().join('\n')); process.exit(1); }
console.log('в потолках');
