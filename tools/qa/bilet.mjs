// М29: половинка билета за спинкой лавки. Кнопка «Підняти» не должна гореть там, где билета не видно ни одной точки.
//   node tools/qa/bilet.mjs --build main [--out папка] [--side 0|1]      0 — планшет и левая половина, 1 — телефон и правая
// Ставим игрока сеткой по проходу, глаза прямо на билет; рисуем кадр с билетом и без него и считаем изменившиеся точки. Поезд стоит, такты сервера между местами не идут. Код 1: кнопка есть, а точек 0; или билет виден хорошо (от 800 точек), стоим ближе 0,6 м, а кнопки нет.
import { Stand } from './stand.mjs';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; }, build = arg('build', 'main'), side = Number(arg('side', '0')), out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty.shots/check', build, `билет-${side}`))), name = side ? 'ticket_right' : 'ticket_left';
const g = JSON.parse(readFileSync(new URL('./bilet.json', import.meta.url), 'utf8')), from = join(out, 'own/start.json'); mkdirSync(join(out, 'own'), { recursive: true }); for (const p of g.players) if (p.Hero !== side) p.Z = -3.4; writeFileSync(from, JSON.stringify(g));
const s = await Stand.open({ build, dir: out, log: join(out, 'own'), chapter: 3, from, pace: 0 }); let code = 0;
try {
  await s.board(['ПЕРШИЙ', 'ДРУГА']); for (let k = 0; k < 300 && !(await s.facts()).every((f) => f?.placed); k++) await s.tick(); await s.settle(); await s.wait(3000);
  const p = s.pages[side], rows = [], at = (x, z) => p.evaluate(async ([name, x, z]) => {
    const { game: G, engine: e } = globalThis.karpaty, h = G.hero, v = G.beings.list.find((q) => q.name === name); if (!v?.root) return null;
    for (let k = 0; k < 4; k++) { h.x = x; h.z = z; const o = G.eyes.pos, a = v.x - o.x, b = v.z - o.z; h.yaw += Math.atan2(a, b) - h.wyaw; h.pitch = Math.atan2(v.y + 0.03 - o.y, Math.hypot(a, b)); await globalThis.stand.step(false); }
    const r = e.renderer, c = r.getContext(), w = c.drawingBufferWidth, H = c.drawingBufferHeight, grab = (on) => { v.root.visible = on; e.frame(0); const b = new Uint8Array(w * H * 4); c.bindFramebuffer(c.FRAMEBUFFER, null); c.readPixels(0, 0, w, H, c.RGBA, c.UNSIGNED_BYTE, b); r.resetState(); return b; };
    grab(true); const A = grab(true), C = grab(true), B = grab(false); v.root.visible = true; let n = 0, noise = 0; const d = (X, Y, i) => Math.abs(X[i] - Y[i]) + Math.abs(X[i + 1] - Y[i + 1]) + Math.abs(X[i + 2] - Y[i + 2]); for (let i = 0; i < A.length; i += 4) { if (d(A, B, i) > 24) n++; if (d(A, C, i) > 24) noise++; }
    return { x: +h.x.toFixed(2), z: +h.z.toFixed(2), yaw: +h.yaw.toFixed(2), pitch: +h.pitch.toFixed(2), px: Math.max(0, n - noise), noise, btn: G.reach.deed === 'pick' && G.reach.seen?.name === name, deed: G.reach.deed, frame: h.frame };
  }, [name, x, z]);
  for (const x of [-0.25, 0, 0.25]) for (let z = 0.5; z < 2.95; z += 0.12) { const v = await at(x, z); if (!v) throw new Error(`нет ${name}`); rows.push(v); if (v.btn && !v.px && rows.filter((r) => r.btn && !r.px).length < 4) await s.photo(side, `слепая-${v.x}-${v.z}`); }
  const blind = rows.filter((r) => r.btn && !r.px), mute = rows.filter((r) => !r.btn && r.px >= 800 && Math.abs(r.z - 1.7) < 0.6); writeFileSync(join(out, 'места.tsv'), ['x\tz\tповорот\tнаклон\tточек\tкнопка', ...rows.map((r) => [r.x, r.z, r.yaw, r.pitch, r.px, r.btn ? 'есть' : r.deed].join('\t'))].join('\n'));
  console.log(`${name}: мест ${rows.length}, кнопка ${rows.filter((r) => r.btn).length}, билет виден ${rows.filter((r) => r.px).length}; кнопка при 0 точек: ${blind.length}; виден рядом, а кнопки нет: ${mute.length}`); for (const r of [...blind.slice(0, 6), ...mute.slice(0, 6)]) console.log(`  ${JSON.stringify(r)}`); if (blind.length || mute.length || !rows.some((r) => r.btn && r.px)) code = 1;
} catch (e) { console.error(e.stack.slice(0, 500)); code = 2; } finally { for (const t of new Set(s.errors)) if (!/Close received after close/.test(t)) /* часы сервера стоят, страница сама перезаходит */ { console.log(t.slice(0, 200)); code ||= 1; } await s.close(); }
process.exit(code);
