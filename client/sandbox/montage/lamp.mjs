// Плафоны бра и щели в торце второго вагона, в настоящей игре.
//   tools/qa/gpu.sh wagon-third --run 'node client/sandbox/montage/lamp.mjs'   → out/l-<вид>-new.png
import { mkdirSync } from 'node:fs';
import { goto, launch, openFrozen, serve } from '../../../tools/qa/page.mjs';

const page = 'index.html?auto=1&fake=1&spot=wagon&speed=12&n=0&calm=1', at = (frame, x, z, yaw, pitch) => ({ s: 900, v: 12, frame, x, z, yaw, pitch, held: 4 });
const VIEW = { near: at(2, -0.35, 2.0, -42, 2), hall: at(2, 0, 4.2, 180, -4), glass: at(2, -0.2, 2.2, 90, 0), pane: at(2, -0.75, 1.66, -30, 0), shop: at(3, -0.55, -4.75, -8, 4) };
const only = process.argv.slice(2), srv = await serve(), b = await launch(); mkdirSync('out', { recursive: true });
for (const n of Object.keys(VIEW).filter((n) => !only.length || only.includes(n))) {
  const q = { page, at: VIEW[n] }, p = await openFrozen(b, srv.url, q, { size: '1194x834', dpr: n === 'shop' ? 2 : 1 }); await goto(p, q, 60);
  await p.screenshot({ path: `out/l-${n}-new.png`, animations: 'disabled' });
  console.log(n, [...new Set(p.errors)].join(' | ').slice(0, 300) || 'без ошибок'); await p.close();
}
await b.close(); srv.close(); process.exit(0);
