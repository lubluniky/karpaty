// Сидящий глазами: снимок из ?fake=1&spot=seat, высота глаз, стик поднимает. node tools/qa/seat.mjs → out/seat/{sit,up}.png
import { mkdirSync } from 'node:fs';
import { launch, serve } from './page.mjs';
const srv = await serve(), b = await launch(), p = await b.newPage({ viewport: { width: 1194, height: 834 } }), bad = []; mkdirSync('out/seat', { recursive: true });
p.on('pageerror', (e) => bad.push(String(e))); await p.goto(`${srv.url}/index.html?auto=1&fake=1&calm=1&n=0&spot=seat&speed=8&q=high`.replace(/([^:])\/\//g, '$1/'));
await p.waitForFunction(() => globalThis.karpaty?.game?.hero?.sit > 0.99, null, { timeout: 90000 }); await p.waitForTimeout(3000);
const see = () => p.evaluate(() => { const { hero: h, eyes: e } = globalThis.karpaty.game, m = globalThis.karpaty.net.state; return { sit: +h.sit.toFixed(2), eye: +e.eye.toFixed(3), x: +h.x.toFixed(2), z: +h.z.toFixed(2), target: m.entities.get(m.me).target, deed: globalThis.karpaty.game.reach.deed }; });
console.log('сидит', await see()); await p.screenshot({ path: 'out/seat/sit.png' });
await p.keyboard.down('KeyD'); await p.waitForTimeout(900); await p.keyboard.up('KeyD'); await p.waitForTimeout(800); const u = await see(); console.log('встал', u); await p.screenshot({ path: 'out/seat/up.png' });
if (bad.length || u.target) { console.log('ПЛОХО', bad); process.exitCode = 1; } await b.close(); srv.close(); process.exit();
