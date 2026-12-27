// Стоянка у ели, глава 1: виден ли ствол в луче прожектора. Один и тот же кадр без ослабления тумана у глаз (do) и с ним (posle).
//   bash tools/qa/gpu.sh имя --run 'node tools/qa/elka.mjs'   (--only cut,across; --size 912x420)
import { mkdirSync } from 'node:fs';
import { launch, openFrozen, serve } from './page.mjs';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, only = arg('--only', '')?.split(',').filter(Boolean), size = arg('--size', '1194x834'), tag = size === '1194x834' ? 'ipad' : 'phone';
// l — метров вдоль пути от ели (минус — к поезду), o — вбок, на что смотрим: [вдоль, вбок, высота]; mate — где напарник
const V = {
  cut: { l: -1.6, o: 0.7, at: [0, 0, 0.5] }, across: { l: 0.3, o: 2.6, at: [0, 0, 0.5] }, six: { l: -2.5, o: -5, at: [0, 0, 0.6] }, down: { l: -1.2, o: 1.9, at: [0.2, -0.4, 0.2] },
  train: { l: 3, o: 1, at: [-8, 0, 1.8], mate: [-4.2, -1.5] }, along: { l: -2.4, o: 1.4, at: [20, 0, 1.2], mate: [9, 0.8] }, far: { l: 8, o: 0.4, at: [-3, 0, 1.2], mate: [-2.6, 1.3] },
};
const srv = await serve(), b = await launch(); mkdirSync('out', { recursive: true }); let bad = 0;
const jobs = Object.entries(V).filter(([n]) => !only.length || only.includes(n)); await Promise.all([0, 1].map(async () => {
  const p = await openFrozen(b, srv.url, { page: 'index.html?auto=1&fake=1&calm=1&n=0&spot=forest&speed=0' }, { size });
  for (let j; (j = jobs.shift()); ) for (const lamp of [1, 0]) {
    const [n, q] = j, err = await p.evaluate(([q, lamp]) => {
      const z = globalThis.karpaty, st = z.net.state, h = z.game.hero, w = z.world, t = w.point('tree'), f = t.yaw, put = (l, o) => [t.x + Math.sin(f) * l + Math.cos(f) * o, t.z + Math.cos(f) * l - Math.sin(f) * o], step = globalThis.karpatyStep, ui = document.getElementById('ui'); if (ui) ui.style.visibility = 'hidden';
      st.train.s = 1500; st.train.v = 0; for (const [k, n] of [['pressure', 92], ['fire', 60]]) Object.defineProperty(st.train, k, { get: () => n, set() {}, configurable: true }); const tree = [...st.entities.values()].find((e) => e.typeName === 'fallen_tree'); if (tree) { tree.value = 40; tree.hp = 60; } step(3); if (st.self.held !== 2) z.net.act({ do: 7, n: 1 });
      const me = st.entities.get(st.me); me.state = lamp ? me.state | 1 : me.state & ~1;
      const m = [...st.entities.values()].find((e) => e.kind === me.kind && e !== me), [mx, mz] = put(...(q.mate ?? [-30, 20])); if (m) { m.frame = 0; m.y = 0; for (const [k, n] of [['x', mx], ['z', mz], ['yaw', f + 1], ['anim', 0], ['speed', 0]]) Object.defineProperty(m, k, { get: () => n, set() {}, configurable: true }); }
      const [x, y] = put(q.l, q.o), [ax, az] = put(q.at[0], q.at[1]); h.place(0, x, 0, y, Math.atan2(ax - x, az - y), st.frames, w); step(20);
      const e = z.game.eyes.pos; h.pitch = Math.atan2(w.height(t.x, t.z) + q.at[2] - e.y, Math.hypot(ax - x, az - y)); step(145);
      return tree ? '' : 'ели нет';
    }, [q, lamp]); if (err) { bad++; console.error(n, err); }
    for (const [k, c] of [['do', 1], ['posle', null]]) { await p.evaluate((c) => { const a = globalThis.karpaty.world.air.look; globalThis.keep ??= a.close[0]; a.close[0] = c ?? globalThis.keep; globalThis.karpatyStep(1); }, c); await p.screenshot({ path: `out/elka-${tag}-${n}-${lamp}-${k}.png` }); }
  }
  for (const e of new Set(p.errors)) { bad++; console.error('консоль', e.slice(0, 300)); } await p.close();
})); await b.close(); srv.close(); console.log(bad ? `ПЛОХО: ${bad}` : 'ХОРОШО'); process.exit(bad ? 1 : 0);
