// Лежачий напарник: упал, лежит, тащат, поднялся. С 2, 5 и 10 м, на земле у поезда и в вагоне на ходу.
//   tools/qa/gpu.sh cabin --run 'node tools/qa/lezhyt.mjs'   [zemlya|vagon]  → out/lz-<где>-<миг>-<размер>.png и высоты костей
import { mkdirSync } from 'node:fs';
import { goto, launch, openFrozen, serve } from './page.mjs';
const srv = await serve(), out = []; mkdirSync('out', { recursive: true });
const WHERE = { zemlya: { spot: 'wagon', speed: 0, at: { s: 900, v: 0, frame: 0, x: 0, z: 0, yaw: 0, pitch: -8 } }, vagon: { spot: 'wagon', speed: 12, at: { s: 900, v: 12, frame: 2, x: 0, z: 3.6, yaw: 180, pitch: -14 } } };
await Promise.all(['1194x834', '844x390'].map(async (size) => {
  const b = await launch();
  for (const [name, w] of Object.entries(WHERE).filter(([k]) => !process.argv[2] || k === process.argv[2])) {
    const q = { page: `index.html?auto=1&fake=1&spot=${w.spot}&speed=${w.speed}&n=0&calm=1`, at: name === 'zemlya' ? { ...w.at, frame: 2, x: 0, z: 0 } : w.at }, p = await openFrozen(b, srv.url, q, { size }); await goto(p, q, 60);
    await p.evaluate((name) => {
      const { game: g } = globalThis.karpaty, h = g.hero, m = g.beings.mate, e = m.e, poses = g.q.net.state.frames; let far = 2, state = 0, dx = 0, dz = 0, ox = 0, oz = 0;
      if (name === 'zemlya') { const p = poses[2], c = Math.cos(p.yaw), s = Math.sin(p.yaw); h.place(0, p.x + 2.3 * c, 0, p.z - 2.3 * s, p.yaw, poses, g.at ?? g.world); h.yaw = p.yaw; h.pitch = -0.12; }
      const put = () => { const f = h.frame, yaw = h.yaw; e.frame = f; e.x = (f ? 0 : h.x) + Math.sin(yaw) * (f ? 0 : far) + ox; e.z = f ? h.z + Math.cos(yaw) * far + oz : h.z + Math.cos(yaw) * far + oz; e.y = f ? 1.05 : 0; e.yaw = yaw + (f ? Math.PI : 2.2); e.anim = state; e.speed = 0; e.pitch = -0.4; e.state = state === 7 ? 2 : 0; ox += dx; oz += dz; };
      const real = g.beings.update.bind(g.beings); g.beings.update = (...a) => { put(); real(...a); };
      globalThis.lz = (o) => { if (o.far !== undefined) far = o.far; if (o.state !== undefined) state = o.state; dx = (o.vx ?? 0) / 60; dz = (o.vz ?? 0) / 60; globalThis.karpatyStep(o.n); const v = g.beings.mate, r = v.root; r.updateWorldMatrix(true, true); const at = (n) => { const q = r.getObjectByName(n); if (!q) return null; const k = q.matrixWorld.elements, z = r.matrixWorld.elements; return [+(k[13] - z[13]).toFixed(2), +Math.hypot(k[12] - z[12], k[14] - z[14]).toFixed(2)]; }; return `голова ${at('head')} таз ${at('hips')}`; };
    }, name);
    // у поезда лежит она, в вагоне он: смотрим обе фигуры
    if (name === 'vagon') { await p.evaluate(() => { const g = globalThis.karpaty.game.beings, v = g.mate, e = v.e; globalThis.lz({ n: 1 }); g.drop(v); g.mate = null; g.fig = () => 0; g.add(e); globalThis.lz({ n: 2 }); }); await p.waitForTimeout(300); }
    const shot = async (tag, o) => { const r = await p.evaluate((o) => globalThis.lz(o), o); await p.screenshot({ path: `out/lz-${name}-${tag}-${size}.png`, animations: 'disabled' }); if (size === '1194x834') out.push(`${name} ${tag}: [выше корня, в сторону] ${r}`); };
    await shot('0-stoit', { far: 2.4, state: 0, n: 40 }); await shot('1-padaye', { state: 7, n: 40 }); await shot('2-lezhyt', { state: 7, n: 120 });
    if (name === 'zemlya') await shot('3-5m', { far: 5, n: 10 });
    await shot('4-10m', { far: name === 'zemlya' ? 10 : 6.5, n: 20 }); await p.evaluate(() => globalThis.lz({ far: 4, n: 5 }));
    await shot('5-tyahnut', { vx: name === 'zemlya' ? 0.7 : 0, vz: name === 'zemlya' ? 0.2 : -0.7, n: 80 }); await shot('6-vstaye', { state: 0, n: 32 }); await shot('7-vstav', { n: 70 });
    // вошёл в видимость, а он уже лежит
    await p.evaluate(() => { const g = globalThis.karpaty.game, v = g.beings.mate, e = v.e; globalThis.lz({ state: 7, n: 1 }); g.beings.drop(v); g.beings.mate = null; g.beings.pool.clear(); g.beings.add(e); globalThis.lz({ n: 2 }); }); await p.waitForTimeout(300); await shot('8-srazu', { n: 3 });
    out.push([...new Set(p.errors)].join(' | ').slice(0, 300)); await p.close();
  }
  await b.close();
}));
srv.close(); console.log(out.filter(Boolean).join('\n'));
