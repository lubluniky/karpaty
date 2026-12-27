// Сидящий глазами: снимок из ?fake=1&spot=seat, высота глаз, стик поднимает. node tools/qa/seat.mjs → out/seat/{sit,up}.png
// Потом кладёт его лицом в потолок и поднимает: глаза сами опускаются к горизонту.
import { mkdirSync } from 'node:fs';
import { launch, serve } from './page.mjs';
const srv = await serve(), b = await launch(), p = await b.newPage({ viewport: { width: 1194, height: 834 } }), bad = []; mkdirSync('out/seat', { recursive: true });
p.on('pageerror', (e) => bad.push(String(e))); await p.goto(`${srv.url}/index.html?auto=1&fake=1&calm=1&n=0&spot=seat&speed=8&q=high`.replace(/([^:])\/\//g, '$1/'));
await p.waitForFunction(() => globalThis.karpaty?.game?.hero?.sit > 0.99, null, { timeout: 90000 }); await p.waitForTimeout(3000);
const see = () => p.evaluate(() => { const { hero: h, eyes: e } = globalThis.karpaty.game, m = globalThis.karpaty.net.state; return { sit: +h.sit.toFixed(2), eye: +e.eye.toFixed(3), x: +h.x.toFixed(2), z: +h.z.toFixed(2), target: m.entities.get(m.me).target, deed: globalThis.karpaty.game.reach.deed }; });
console.log('сидит', await see()); await p.screenshot({ path: 'out/seat/sit.png' });
await p.keyboard.down('KeyD'); await p.waitForTimeout(900); await p.keyboard.up('KeyD'); await p.waitForTimeout(800); const u = await see(); console.log('встал', u); await p.screenshot({ path: 'out/seat/up.png' });
const down = (on) => p.evaluate((q) => { const m = globalThis.karpaty.net.state, e = m.entities.get(m.me); e.state = q ? e.state | 2 : e.state & ~2; if (q) globalThis.karpaty.game.hero.pitch = 1.4; }, on), pitch = () => p.evaluate(() => +globalThis.karpaty.game.hero.pitch.toFixed(2));
await down(true); await p.waitForTimeout(1500); const lay = await pitch(); await down(false); await p.waitForTimeout(1600); const up = await pitch(); console.log('наклон: лежал', lay, 'поднялся', up); if (lay < 1 || up > 0.15) bad.push('взгляд остался в потолке');
if (bad.length || u.target) { console.log('ПЛОХО', bad); process.exitCode = 1; } await b.close(); srv.close(); process.exit();
