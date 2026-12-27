// Чемодан в руке безбилетника не гаснет ни под каким углом: вокруг фигуры, вблизи и вдали, в середине кадра и у самого края.
//   node tools/qa/case.mjs [--dist чужая/dist] [--out out/case]
// Правда — вершины чемодана в кадре (с костями), ответ — нарисовал ли его движок настоящей камерой. Код 1: вершины в кадре есть, а чемодан не рисуется; или чемодана в модели нет.
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch, openFrozen, serve } from './page.mjs';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, out = arg('out', 'out/case'); mkdirSync(out, { recursive: true });
const srv = await serve(arg('dist')), b = await launch(); let bad = 0;
await Promise.all(Object.entries({ стоит: 0, идёт: 1, смотрит: 20 }).map(async ([name, anim]) => {
  const p = await openFrozen(b, srv.url, { page: `sandbox/art.html?actor=faceless&anim=${anim}&v=${anim === 1 ? 1.2 : 0}&t=99&still=1&exp=2&torch=1` }, { size: '912x420' });
  const r = await p.evaluate(() => {
    const e = globalThis.karpaty.engine, c = e.camera, all = []; e.scene.traverse((o) => { if (o.isSkinnedMesh) all.push(o); });
    const single = (o) => { const I = o.geometry.attributes.skinIndex, W = o.geometry.attributes.skinWeight; if (!I) return false; for (let i = 0; i < I.count; i++) for (let k = 0; k < 4; k++) if (W.getComponent(i, k) > 0.01 && o.skeleton.bones[I.getComponent(i, k)]?.name !== 'hand_r') return false; return true; };
    const m = all.find(single); if (!m) return { names: all.map((o) => `${o.name}/${o.geometry.attributes.position.count}`) }; // чемодан — единственная сетка, которая вся висит на кисти
    let drawn = 0; const old = m.onBeforeRender; m.onBeforeRender = function (...a) { if (a[2] === c) drawn++; return old?.apply(this, a); };
    const V = c.position.constructor, v = new V(), mid = new V(), n = m.geometry.attributes.position.count, jump = Math.max(1, Math.floor(n / 150)), lost = [], pics = []; let seen = 0, edge = 0;
    const where = (i) => { m.getVertexPosition(i, v); return v.applyMatrix4(m.matrixWorld); };
    m.visible = true; globalThis.karpatyStep(3);
    for (const far of [0.9, 1.6, 3, 6]) for (const high of [0.5, 1.6, 2.4]) for (let a = 0; a < 16; a++) for (const off of [-0.95, -0.6, 0, 0.6, 0.95]) {
      mid.set(0, 0, 0); let k = 0; for (let i = 0; i < n; i += jump) { mid.add(where(i)); k++; } mid.divideScalar(k);
      const t = a / 16 * Math.PI * 2; c.position.set(mid.x + Math.sin(t) * far, high, mid.z + Math.cos(t) * far); c.lookAt(mid); c.rotateY(off * Math.atan(Math.tan(c.fov * Math.PI / 360) * c.aspect)); c.updateMatrixWorld(true);
      drawn = 0; globalThis.karpatyStep(1); m.visible = true; c.updateMatrixWorld(true); let inside = 0; k = 0;
      for (let i = 0; i < n; i += jump) { where(i).project(c); k++; if (Math.abs(v.x) < 1 && Math.abs(v.y) < 1 && v.z > -1 && v.z < 1) inside++; }
      if (!inside) continue; seen++; if (inside < k) edge++; const tell = `${far} м, глаз ${high} м, ${a * 22.5}°, край ${off}: в кадре ${Math.round(100 * inside / k)} %`;
      if (!drawn) { lost.push([tell, inside / k]); if (pics.length < 1 && inside === k) pics.push(e.renderer.domElement.toDataURL('image/jpeg', 0.85)); } else if (a === 4 && far === 1.6 && high === 1.6 && !off) pics.unshift(e.renderer.domElement.toDataURL('image/jpeg', 0.85));
    }
    return { name: m.name, n, seen, edge, lost, pics };
  });
  if (!r.name && !r.seen) { bad++; console.log(`НЕТ ${name}: чемодана в модели не нашёл: ${r.names}`); return; }
  r.pics.forEach((q, i) => writeFileSync(`${out}/${name}-${i}.jpg`, Buffer.from(q.split(',')[1], 'base64'))); const whole = r.lost.filter((q) => q[1] === 1).length;
  if (r.lost.length || r.seen < 500) bad++; console.log(`${r.lost.length || r.seen < 500 ? 'НЕТ' : 'да '} ${name}: чемодан в кадре ${r.seen} раз (у края ${r.edge}), не нарисован ${r.lost.length}, из них целиком в кадре ${whole}${r.lost.length ? `; например ${r.lost.sort((x, y) => y[1] - x[1]).slice(0, 3).map((q) => q[0]).join(' | ')}` : ''}`);
  for (const q of p.errors) { bad++; console.log(`НЕТ ${name}: ${q}`); }
}));
await b.close(); srv.close?.(); process.exit(bad ? 1 : 0);
