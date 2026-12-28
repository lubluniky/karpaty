// Потолки одной меркой до и после: начало главы, оба экрана, плотность 1,6, q=high. Вызовы, треугольники, видеопамять по кругу взгляда; байты на игрока и процессор сервера за 30 с игры.
//   node tools/qa/caps.mjs --build before,main --ch 1,2,3,4,5 [--pair 1+4] [--out папка]     итог: таблица и <out>/потолки.jsonl
//   --fmt bc7 — форматы картинок, как на ПК (без ключа — как на Apple, это колонка iPad в docs/textures.md); --q mid,high; --stops all — ещё и на каждой остановке главы: берётся сохранение въезда, поезд ставится на остановку; --stops 1 — только эта остановка, если въезд в ту же --out уже мерили
// Экран выбора есть — берём пару и нажимаем обе вещи посреди замера; нет (сборка до персонажей) — просто едем. Кадры в секунду здесь не меряем: время идёт тактами.
import { BUILDS, SIZES, Stand, standing } from './stand.mjs';
import { stats, vram } from './page.mjs';
import { appendFileSync, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty.shots/check/caps'))), who = arg('pair', '1+4').split('+').map(Number); mkdirSync(out, { recursive: true });
/** Процессорные секунды сервера. */
const cpu = (pid) => { const t = spawnSync('ps', ['-o', 'cputime=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim().split(':').map(Number); return t.reduce((s, v) => s * 60 + v, 0); };
let red = 0;
const fmt = arg('fmt', ''), /** колонки ПК и iPad в docs/textures.md; --mb N — проверить, что счёт умеет краснеть */ MB = Number(arg('mb', fmt === 'bc7' ? 316 : 240)), jobs = []; for (const ch of arg('ch', '1').split(',').map(Number)) for (const build of arg('build', 'main').split(',')) { if (/^\d+$/.test(arg('stops', ''))) { jobs.push([ch, build, arg('q', 'high').split(',').at(-1), Number(arg('stops'))]); continue; } const n = arg('stops') === 'all' ? JSON.parse(readFileSync(join(BUILDS, build, `data/chapters/ch${ch}.json`), 'utf8')).track.stops.length : 1, qs = arg('q', 'high').split(','); for (const q of qs) jobs.push([ch, build, q, 0]); for (let k = 1; k < n - 1; k++) jobs.push([ch, build, qs.at(-1), k]); /* последняя остановка — конец главы, там уже титр */ if (n > 1 && ch === 4) for (const k of ['chase', 'away']) jobs.push([ch, build, qs.at(-1), k]); }
for (const [ch, build, q, stop] of jobs) {
  const dir = join(out, `${build}-гл${ch}-${stop}-${q}${fmt && `-${fmt}`}`), entry = join(out, `${build}-гл${ch}.save.json`); let s = null, from = '', where = 'въезд'; mkdirSync(dir, { recursive: true });
  try {
    if (stop) { const g = standing(entry, stop, join(BUILDS, build)); from = join(dir, 'start.json'); writeFileSync(from, JSON.stringify(g.save)); where = `${g.id}, ${g.s} м`; }
    s = await Stand.open({ build, dir, log: join(dir, 'own'), chapter: ch, from, q, query: fmt && `&fmt=${fmt}`, dpr: 1.6, pace: 0, hook: (p) => p.addInitScript({ content: vram }) }); await s.board();
    const hero = !!(await s.spot(0, '.choose')); if (hero) { await s.wait(800); for (const i of [0, 1]) { await s.tap(i, '.cz-zone', who[i] - 1); await s.wait(300); await s.tap(i, '.cz-deeds .go'); await s.wait(300); } await s.wait(6000); await s.settle(); }
    await s.wait(4000); const top = SIZES.map(() => [0, 0, 0]), look = async () => { for (const [i, p] of s.pages.entries()) { const m = await stats(p); for (const [k, v] of [m.calls, m.tris, m.mb].entries()) top[i][k] = Math.max(top[i][k], v); } };
    const from0 = (await s.facts())[0].s; if (stop && Math.abs(from0 - Number(where.match(/(\d+) м/)[1])) > 250) throw new Error(`поезд на ${from0} м, а мерить надо: ${where}`);
    const heard = () => Promise.all(s.pages.map((p) => p.evaluate(() => globalThis.stand.bytes))), b0 = await heard(), c0 = cpu(s.host.pid), t0 = s.ticks;
    for (let k = 0; k < 12; k++) { for (const p of s.pages) await p.evaluate((d) => { const h = globalThis.karpaty.game.hero; h.yaw += d; h.pitch = -0.05; }, Math.PI / 6); if (hero && k === 4) for (const i of [0, 1]) if (await s.spot(i, '.pad-ability')) await s.tap(i, '.pad-ability'); for (let j = 0; j < 5; j++) { await s.wait(500); await look(); } }
    const sec = (s.ticks - t0) / 20, b1 = await heard(), r = { build, ch, q, fmt: fmt || 'apple', where, s: (await s.facts())[0].s, hero, seen: await Promise.all(s.pages.map((p) => p.evaluate(() => globalThis.karpaty.net.traffic.in))), calls: top.map((t) => t[0]), tris: top.map((t) => Math.round(t[1] / 1000)), mb: top.map((t) => t[2]), kbs: b1.map((b, i) => +((b - b0[i]) / sec / 1024).toFixed(2)), cpu: +((cpu(s.host.pid) - c0) / sec * 100).toFixed(1), errors: s.errors.length }; await s.shot('конец');
    appendFileSync(join(out, 'потолки.jsonl'), `${JSON.stringify(r)}\n`); console.log(`| ${ch}, ${where}, ${q}${fmt && ` ${fmt}`} | ${build}${hero ? ` ${who.join('+')}` : ''} | ${r.calls.join(' / ')} | ${r.tris.join(' / ')} | ${r.mb.join(' / ')} | ${r.kbs.join(' / ')} | ${r.cpu} % |${r.errors ? ` ошибок ${r.errors}` : ''}`); if (Math.max(...r.calls) > 150 || Math.max(...r.tris) > 400 || Math.max(...r.mb) > MB) { red++; console.log(`   выше потолка: 150 вызовов, 400 тыс. треугольников, ${MB} МБ`); }
  } catch (e) { red++; console.log(`${build}, глава ${ch}: ${e.message.split('\n')[0]}`); } finally { if (s && !stop) try { copyFileSync(s.save, entry); } catch { /* сервер ещё не записал */ } await s?.close(); }
}
process.exit(red ? 1 : 0);
