import { goto, launch, openFrozen, serve } from '../../../tools/qa/page.mjs';
const page = 'index.html?auto=1&fake=1&spot=wagon&speed=12&n=0&calm=1', q = { page, at: { s: 900, v: 12, frame: 2, x: -0.3, z: 1.0, yaw: -24, pitch: -8, held: 4 } };
const srv = await serve(), b = await launch(), p = await openFrozen(b, srv.url, q, {}); await goto(p, q, 90);
const T = { base: '0', mist0: 'karpaty.world.air.look.mist=0', halo0: 'karpaty.world.air.look.halo=0', beam0: 'karpaty.world.air.look.beam=0', noglass: 'karpaty.game.roll.saloons.get(2).glass.root.visible=false', steam0: 'karpaty.game.roll.saloons.get(2).glass.root.visible=true;karpaty.game.roll.saloons.get(2).glass.steam=0;karpaty.game.roll.saloons.get(2).glass.dirt=0' };
for (const [n, c] of Object.entries(T)) { await p.evaluate((x) => { (0, eval)(x); globalThis.karpatyStep(2); }, c); await p.screenshot({ path: `out/p-${n}.png`, clip: { x: 640, y: 320, width: 240, height: 420 } }); }
await b.close(); srv.close();
