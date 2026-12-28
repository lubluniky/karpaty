// Вдвоём у ели: не режет ли моё полотно напарника. Кадр от моих глаз и тот же миг от его глаз; напарник пилит (saw) или стоит рядом с топором (axe).
//   builder run --image mcr.microsoft.com/playwright:v1.66.1-noble --cpu 6 --mem 8 --collect out -- 'npm ci --silent && npx vite build --logLevel warn && npm i --no-save --silent playwright@1.66.1 && node tools/qa/twosaw.mjs'
//   (--only right,left; --size 912x420; --dist папка). do — полотно друга не замечает, как раньше; po — как в игре. На процессоре выходит дольше 10 минут: нужна видеокарта. Пока руки доходят до места, кадры не рисуем, только считаем: на процессоре иначе ждать минуты.
import { mkdirSync } from 'node:fs';
import { launch, openFrozen, serve } from './page.mjs';
const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; }, only = arg('--only', '').split(',').filter(Boolean), size = arg('--size', '1194x834'), screen = size === '1194x834' ? 'ipad' : 'phone';
// В осях ели: o — вдоль ствола, l — поперёк (вдоль пути), метры от пропила. При взгляде поперёк ствола с минуса l право — это минус o.
const me = [0.85, -1.15], V = {
  right: { me, mate: [0.05, -0.85] }, close: { me, mate: [0.35, -0.75] }, wide: { me, mate: [-0.45, -0.85] }, left: { me: [-0.35, -1.1], mate: [0.4, -1.0] }, behind: { me, mate: [1.6, -1.1] },
  across: { me, mate: [-0.15, 1.05] }, corner: { me, mate: [0.8, 1.1] }, alone: { me, mate: [9, -9] }, mid: { me: [0, -1.1], mate: [-0.65, -1.0] }, other: { me: [-0.8, 1.15], mate: [-0.05, 0.85] },
};
const quality = arg('--q', 'high'), pages = Number(arg('--pages', '2')), t0 = Date.now(), at = () => `${((Date.now() - t0) / 1000).toFixed(0)} с`;
const srv = await serve(arg('--dist', undefined)), b = await launch(); mkdirSync('out/twosaw', { recursive: true }); let bad = 0;
const jobs = Object.entries(V).filter(([n]) => !only.length || only.includes(n)).flatMap(([n, q]) => (n === 'alone' ? ['axe'] : ['saw', 'axe']).flatMap((does) => (does === 'saw' ? ['me', 'mate'] : ['me']).flatMap((eye) => [true, false].map((old) => [n, q, does, eye, old]))));
await Promise.all(Array.from({ length: pages }, async () => {
  for (let j; (j = jobs.shift()); ) {
    const [n, q, does, eye, old] = j, p = await openFrozen(b, srv.url, { page: `index.html?auto=1&fake=1&calm=1&n=0&spot=forest&speed=0&q=${quality}` }, { size }), tag = `${screen}-${old ? 'do' : 'po'}`;
    const said = await p.evaluate(async ([a, m, does, old]) => {
      const z = globalThis.karpaty, st = z.net.state, g = z.game, h = g.hero, w = z.world, t = w.point('tree'), f = t.yaw, put = ([o, l]) => [t.x + Math.cos(f) * (o - 0.008) + Math.sin(f) * (l + 0.067), t.z - Math.sin(f) * (o - 0.008) + Math.cos(f) * (l + 0.067)];
      const G = z.engine.renderer, draw = G.render, skip = (on) => { G.render = on ? (s, c) => { s.updateMatrixWorld(); if (!c.parent) c.updateMatrixWorld(); } : draw; }, step = async (k) => { for (let i = 0; i < k; i++) { globalThis.karpatyStep(1); for (let j = 0; j < 12; j++) await null; } }, me = st.entities.get(st.me), ell = [...st.entities.values()].find((e) => e.typeName === 'fallen_tree'), x = [...st.entities.values()].find((e) => e.kind === me.kind && e !== me);
      skip(true); if (!ell || !x) return { bad: 'нет ели или напарника' }; z.net.update = () => {}; st.train.s = 1500; st.train.v = 0; for (const [k, v] of [['pressure', 92], ['fire', 60]]) Object.defineProperty(st.train, k, { get: () => v, set() {}, configurable: true }); ell.value = 45; ell.hp = 60; for (const e of [...st.entities.values()]) if (e.kind === 2 || e.typeName === 'saw') e.x = e.z = 9999;
      const [mx, mz] = put(m), [cx, cz] = put([0, 0]), pin = { frame: 0, x: mx, y: 0, z: mz, yaw: Math.atan2(cx - mx, cz - mz) + 0.25, pitch: -0.4, anim: does === 'saw' ? 27 : 0, speed: 0, state: 1 | st.items.indexOf('axe') << 8 };
      for (const k in pin) Object.defineProperty(x, k, { get: () => pin[k], set() {}, configurable: true });
      me.state = 1 | st.items.indexOf('saw') << 8; const [px, pz] = put(a), yaw = Math.atan2(cx - px, cz - pz); h.place(0, px, 0, pz, yaw + 0.2, st.frames, w); h.pitch = -0.3; await step(20);
      if (old) g.beings.torso = (_, to) => { to.length = 0; }; const v = g.beings.map.get(ell.id), R = g.reach; R.touch.deed = 'saw'; R.touch.seen = v; R.hold = 90; R.sawn = -1; R.holdX = h.x; R.holdZ = h.z; h.keep(27, 0.2); let was = null, flips = 0; for (let i = 0; i < 200; i++) { h.yaw = yaw + 0.2; h.pitch = -0.3; R.dry = R.tries = 0; await step(1); const on = g.hands.around.on; if (on !== was) { if (was !== null) flips++; was = on; } }
      skip(false); globalThis.karpatyStep(2); const ends = () => { const o = g.hands.view.root.getObjectByName('saw'), c = z.engine.camera, V = h && g.hands.grab?.constructor; if (!o || !V) return null; const box = [9, -9], out = []; const pts = []; o.traverse((m) => { if (m.isMesh) for (let i = 0; i < m.geometry.attributes.position.count; i += 7) pts.push(new V().fromBufferAttribute(m.geometry.attributes.position, i).applyMatrix4(m.matrixWorld).applyMatrix4(c.matrixWorldInverse)); }); let A = pts[0], B = pts[0]; for (let k = 0; k < 4; k++) { for (const p of pts) if (p.distanceTo(A) > B.distanceTo(A)) B = p; [A, B] = [B, A]; } const f = (p) => p.toArray().map((x) => +x.toFixed(2)); return [f(A), f(B), (g.hands.beside ?? []).map((q) => f(q.at.clone().applyQuaternion(c.quaternion.clone().invert())))]; }; return { flips, hold: R.hold > 0, item: g.hands.item, mimo: +g.hands.swung.toFixed(2), teeth: g.hands.side && [g.hands.mark.x, g.hands.mark.y, g.hands.mark.z].map((x) => +x.toFixed(2)), ends: ends() };
    }, eye === 'me' ? [q.me, q.mate, does, old] : [q.mate, q.me, does, old]);
    if (said.bad || !said.hold || said.item !== 'saw' || said.flips > 1) { bad++; console.error('ПЛОХО', tag, n, does, eye, JSON.stringify(said)); } else console.log(at(), tag, n, does, eye, JSON.stringify(said));
    await p.evaluate(() => { const u = document.getElementById('ui'); if (u) u.style.visibility = 'hidden'; }); await p.screenshot({ path: `out/twosaw/${tag}-${n}-${does}-${eye}.jpg`, quality: 80 });
    for (const e of new Set(p.errors)) if (!e.endsWith('/stats')) { bad++; console.error('консоль', e.slice(0, 300)); } await p.close();
  }
})); await b.close(); srv.close(); console.log(bad ? `ПЛОХО: ${bad}` : 'ХОРОШО'); process.exit(bad ? 1 : 0);
