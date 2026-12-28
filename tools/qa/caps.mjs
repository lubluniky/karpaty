// Потолки одной меркой до и после: начало главы, оба экрана, плотность 1,6, q=high. Вызовы, треугольники, видеопамять по кругу взгляда; байты на игрока и процессор сервера за 30 с игры.
//   node tools/qa/caps.mjs --build before,main --ch 1,2,3,4,5 [--pair 1+4] [--out папка]     итог: таблица и <out>/потолки.jsonl
// Экран выбора есть — берём пару и нажимаем обе вещи посреди замера; нет (сборка до персонажей) — просто едем. Кадры в секунду здесь не меряем: время идёт тактами.
import { SIZES, Stand } from './stand.mjs';
import { stats, vram } from './page.mjs';
import { appendFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty.shots/check/caps'))), who = arg('pair', '1+4').split('+').map(Number); mkdirSync(out, { recursive: true });
/** Процессорные секунды сервера. */
const cpu = (pid) => { const t = spawnSync('ps', ['-o', 'cputime=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim().split(':').map(Number); return t.reduce((s, v) => s * 60 + v, 0); };
let red = 0;
for (const ch of arg('ch', '1').split(',').map(Number)) for (const build of arg('build', 'main').split(',')) {
  const dir = join(out, `${build}-гл${ch}`); let s = null;
  try {
    s = await Stand.open({ build, dir, log: join(dir, 'own'), chapter: ch, dpr: 1.6, pace: 0, hook: (p) => p.addInitScript({ content: vram }) }); await s.board();
    const hero = !!(await s.spot(0, '.choose')); if (hero) { await s.wait(800); for (const i of [0, 1]) { await s.tap(i, '.cz-zone', who[i] - 1); await s.wait(300); await s.tap(i, '.cz-deeds .go'); await s.wait(300); } await s.wait(6000); await s.settle(); }
    await s.wait(4000); const top = SIZES.map(() => [0, 0, 0]), look = async () => { for (const [i, p] of s.pages.entries()) { const m = await stats(p); for (const [k, v] of [m.calls, m.tris, m.mb].entries()) top[i][k] = Math.max(top[i][k], v); } };
    const heard = () => Promise.all(s.pages.map((p) => p.evaluate(() => globalThis.stand.bytes))), b0 = await heard(), c0 = cpu(s.host.pid), t0 = s.ticks;
    for (let k = 0; k < 12; k++) { for (const p of s.pages) await p.evaluate((d) => { const h = globalThis.karpaty.game.hero; h.yaw += d; h.pitch = -0.05; }, Math.PI / 6); if (hero && k === 4) for (const i of [0, 1]) if (await s.spot(i, '.pad-ability')) await s.tap(i, '.pad-ability'); for (let j = 0; j < 5; j++) { await s.wait(500); await look(); } }
    const sec = (s.ticks - t0) / 20, b1 = await heard(), r = { build, ch, hero, calls: top.map((t) => t[0]), tris: top.map((t) => Math.round(t[1] / 1000)), mb: top.map((t) => t[2]), kbs: b1.map((b, i) => +((b - b0[i]) / sec / 1024).toFixed(2)), cpu: +((cpu(s.host.pid) - c0) / sec * 100).toFixed(1), errors: s.errors.length }; await s.shot('конец');
    appendFileSync(join(out, 'потолки.jsonl'), `${JSON.stringify(r)}\n`); console.log(`| ${ch} | ${build}${hero ? ` ${who.join('+')}` : ''} | ${r.calls.join(' / ')} | ${r.tris.join(' / ')} | ${r.mb.join(' / ')} | ${r.kbs.join(' / ')} | ${r.cpu} % |${r.errors ? ` ошибок ${r.errors}` : ''}`); if (Math.max(...r.calls) > 150 || Math.max(...r.tris) > 400 || Math.max(...r.mb) > 316) { red++; console.log('   выше потолка'); }
  } catch (e) { red++; console.log(`${build}, глава ${ch}: ${e.message.split('\n')[0]}`); } finally { await s?.close(); }
}
process.exit(red ? 1 : 0);
