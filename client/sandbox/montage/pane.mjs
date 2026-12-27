// Окно салона: насколько видно лес сквозь отражение. Пары «сила отражения : завеса», каждая — свой кадр.
//   tools/qa/gpu.sh wagon-third --run 'node client/sandbox/montage/pane.mjs 3:0.8 2:0.4'   → out/w-<вид>-<отражение>-<завеса>.png
import { mkdirSync } from 'node:fs';
import { goto, launch, openFrozen, serve } from '../../../tools/qa/page.mjs';

const page = 'index.html?auto=1&fake=1&spot=wagon&speed=12&n=0&calm=1', at = (x, z, yaw, pitch) => ({ s: 900, v: 12, frame: 2, x, z, yaw, pitch, held: 0 });
const VIEW = { stand: at(0.1, -2.6, -90, -2), slant: at(0, 1.2, -62, -3) }, pairs = process.argv.slice(2).map((s) => s.split(':').map(Number)), srv = await serve(), b = await launch(); mkdirSync('out', { recursive: true });
for (const n of Object.keys(VIEW)) {
  const q = { page, at: VIEW[n] }, p = await openFrozen(b, srv.url, q); await goto(p, q, 40);
  for (const [m, v] of pairs) { await p.evaluate(([m, v]) => { const g = globalThis.karpaty.game.roll.saloons.get(2).glass; if (m) { g.mirrored = m; g.veil = v; } globalThis.karpatyStep(2); }, [m, v]); await p.screenshot({ path: `out/w-${n}-${m}-${v}.png`, animations: 'disabled' }); }
  console.log(n, [...new Set(p.errors)].join(' | ').slice(0, 300) || 'без ошибок'); await p.close();
}
await b.close(); srv.close(); process.exit(0);
