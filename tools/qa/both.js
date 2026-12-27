// Видят ли двое одних и тех же чужих. pair.mjs --both зовёт это в обеих страницах на каждом такте сервера и сверяет ответы.
// По строке на чужого: есть ли он в сцене, видна ли модель, где нарисован (метры мира), сколько до глаз, не выкинуло ли его отсечение, хотя тело в кадре.
globalThis.both = () => {
  const z = globalThis.karpaty, b = z.game.beings, s = z.net.state, e = z.engine, cam = e.camera, O = e.origin, out = []; e.scene.updateMatrixWorld(true);
  const V = cam.position.constructor, M = cam.matrixWorld.constructor, eye = new V().setFromMatrixPosition(cam.matrixWorld), pv = new M().multiplyMatrices(cam.projectionMatrix, new M().copy(cam.matrixWorld).invert()), m = pv.elements;
  const planes = [[1, 0], [-1, 0], [1, 1], [-1, 1]].map(([k, r]) => { const p = [0, 1, 2, 3].map((c) => m[c * 4 + 3] + k * m[c * 4 + r]), l = Math.hypot(p[0], p[1], p[2]); return p.map((q) => q / l); });
  const least = (p) => Math.min(...planes.map((q) => q[0] * p.x + q[1] * p.y + q[2] * p.z + q[3]));
  for (const q of s.entities.values()) {
    if (q.kind !== 2) continue; const v = b.map.get(q.id), r = { id: q.id, n: q.typeName, f: q.frame, a: q.anim & 127, hp: q.hp, w: '' }; out.push(r);
    if (!v) { r.w = 'нет в beings'; continue; } if (v.e !== q) { r.w = 'в beings другой'; continue; } if (!v.root) { r.w = 'нет фигуры'; continue; }
    let up = null; for (let o = v.root; o; o = o.parent) { if (!o.visible) r.w = `спрятан ${o.name || o.type}`; up = o; } if (up !== e.scene) r.w = 'не в сцене';
    const mesh = [], bone = []; v.root.traverse((o) => { if (o.isMesh && o.visible && o.layers.mask & 1) mesh.push(o); if (o.isBone) bone.push(o); }); if (!mesh.length) r.w ||= 'ни одной видимой сетки';
    const p = new V().setFromMatrixPosition(v.root.matrixWorld); r.d = +Math.hypot(p.x - eye.x, p.z - eye.z).toFixed(2); r.x = +(p.x + O.x).toFixed(2); r.z = +(p.z + O.z).toFixed(2); r.y = +(p.y + O.y).toFixed(2); r.t = +(v.actor.dissolve?.value ?? 0).toFixed(2);
    if (r.t > 0.6 && r.a !== 11) r.w ||= `растворён на ${r.t}`;
    r.k = []; for (const o of mesh) { const g = o.boundingSphere ?? o.geometry.boundingSphere; if (!o.frustumCulled || !g) continue; const c = g.center.clone().applyMatrix4(o.matrixWorld), R = g.radius * o.matrixWorld.getMaxScaleOnAxis(), far = Math.max(...bone.map((q) => new V().setFromMatrixPosition(q.matrixWorld).distanceTo(c))); r.k.push(`${v.actor.id ?? q.typeName}/${v.actor.shown ?? 0}/${o.name}: запас ${far < R ? 'есть' : 'НЕТ'}`); }
    { const o = v.actor.bag?.hand, h = bone.find((q) => q.name === 'hand_r'); if (o && h) { const g = o.boundingSphere, d = new V().setFromMatrixPosition(h.matrixWorld).distanceTo(g.center.clone().applyMatrix4(o.matrixWorld)), ok = d + 0.5 < g.radius * o.matrixWorld.getMaxScaleOnAxis(); r.k.push(`чемодан в руке: запас ${ok ? 'есть' : 'НЕТ'}`); if (!ok) r.w ||= 'чемодан вне своей сферы: гаснет, если смотреть под углом'; } }
    const inside = bone.filter((o) => least(new V().setFromMatrixPosition(o.matrixWorld)) > 0).length; r.in = inside; r.of = bone.length;
    if (inside && mesh.length) { const kept = mesh.filter((o) => { if (!o.frustumCulled) return true; const g = o.boundingSphere ?? o.geometry.boundingSphere; if (!g) return true; const c = g.center.clone().applyMatrix4(o.matrixWorld); return least(c) >= -g.radius * o.matrixWorld.getMaxScaleOnAxis(); }); if (kept.length < mesh.length) r.cut = mesh.filter((o) => !kept.includes(o)).map((o) => `${o.name}<${o.parent?.name}, r ${(o.boundingSphere ?? o.geometry.boundingSphere).radius.toFixed(1)}, материал ${o.material.name}`); if (kept.length < mesh.length) r.w ||= `отсечено сеток ${mesh.length - kept.length} из ${mesh.length}, костей в кадре ${inside} из ${bone.length}`; }
  }
  return { me: s.me, link: s.link, list: out };
};
