import { mkdirSync } from 'node:fs';
import { POINTS, goto, launch, serve, openFrozen } from './page.mjs';
const srv = await serve(), b = await launch(), p = await openFrozen(b, srv.url, { page: `${POINTS.wagon.page}&q=high` }); mkdirSync('out/eye', { recursive: true });
for (const n of ['wagon', 'window', 'cab', 'train', 'suitcases']) { await goto(p, POINTS[n], 60); await p.screenshot({ path: `out/eye/${n}.png` }); } console.log([...p.errors]);
await b.close(); srv.close(); process.exit(0);
