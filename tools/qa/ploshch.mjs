// Площадки вагонов глазами героя: из крайних точек, куда пускает игра, во все стороны. В каждом кадре должно остаться перило, стойка или край вагона.
//   tools/qa/gpu.sh cabin --run 'node tools/qa/ploshch.mjs [до|после]'  → out/pl-<имя>-<размер>-<точка>.png и доля кадра, занятая вагоном
import { mkdirSync } from 'node:fs';
import { goto, launch, openFrozen, serve } from './page.mjs';
const tag = process.argv[2] ?? 'est', SPOTS = [['3z', 3, 0, -9], ['3zp', 3, -9, -9], ['3zl', 3, 9, -9], ['2z', 2, 0, -9], ['2zp', 2, -9, -9], ['2zl', 2, 9, -9], ['2p', 2, 0, 9], ['3p', 3, 0, 9]], srv = await serve(), out = []; mkdirSync('out', { recursive: true });
await Promise.all(['1194x834', '844x390'].map(async (size) => {
  const b = await launch(), q = { page: 'index.html?auto=1&fake=1&spot=wagon&speed=0&n=0&calm=1', at: { s: 900, v: 0, frame: 3, x: 0, z: -4.75, yaw: 180, pitch: -6 } }, p = await openFrozen(b, srv.url, q, { size }); await goto(p, q, 60);
  for (const [n, frame, gx, gz] of SPOTS) for (const yaw of gz < 0 ? [180, 135, 225, 90, 270] : [0, 45, -45]) for (const pitch of [-6, -35]) {
    const r = await p.evaluate(async ([frame, gx, gz, yaw, pitch]) => {
      const { game: g, engine: e } = globalThis.karpaty, h = g.hero, z = Math.sign(gz) * 4.75; h.frame = frame; h.x = 0; h.z = z; h.y = 1.05; h.hop = -1; h.roof = false;
      // дойти до упора настоящим шагом игры, а не поставить силой
      const wa = Math.atan2(gx, 0), walk = (dx, dz) => { h.yaw = Math.atan2(dx, dz); };
      const it = g.q.input.intents, real = g.q.input.update.bind(g.q.input); let mx = 0; g.q.input.update = (dt) => { real(dt); it.moveX = 0; it.moveY = mx; };
      const at = globalThis.karpatyStep; if (gx) { h.yaw = Math.sign(gx) * Math.PI / 2; mx = 1; at(50); } h.yaw = gz > 0 ? 0 : Math.PI; mx = 0.29; at(80); mx = 0; h.yaw = yaw * Math.PI / 180; h.pitch = pitch * Math.PI / 180; at(20); g.q.input.update = real;
      // доля кадра, где ближе 4 м лежит деталь поезда: сетка лучей
      return { frame: h.frame, x: +h.x.toFixed(2), z: +h.z.toFixed(2) };
    }, [frame, gx, gz, yaw, pitch]);
    await p.screenshot({ path: `out/pl-${tag}-${size}-${n}-${yaw}${pitch}.png`, animations: 'disabled' }); if (pitch === -6 && (yaw === 180 || yaw === 0)) out.push(`${size} ${n}: ${JSON.stringify(r)}`);
  }
  out.push([...new Set(p.errors)].join(' | ').slice(0, 300)); await b.close();
}));
srv.close(); console.log(out.filter(Boolean).join('\n'));
