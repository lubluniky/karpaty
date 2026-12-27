/** Заглушки ростом 1,7 м, пока нет моделей: проверить свет, а не красоту. */
import { CapsuleGeometry, ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, SphereGeometry, TorusGeometry, Color } from 'three';
import { solid } from './mats.ts';

const cloth = (a: string, b: string, k = 1) => { const f = (s: string) => { const c = new Color(s); return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`; }; return solid({ roughness: 0.9 }, { color: `vec4 a = texture(uNoise, vOP * 3.0), b = texture(uNoise, vOP * 11.0); diffuseColor.rgb = mix(${f(a)}, ${f(b)}, a.r * 0.5 + b.b * 0.5); h = b.b * 0.016 + a.b * 0.012;`, bump: k }); };

export function dummy(light = false): Group {
  const g = new Group(), add = (geo: ConstructorParameters<typeof Mesh>[0], m: ReturnType<typeof cloth>, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rz = 0) => { const o = new Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.z = rz; o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const coat = light ? cloth('#b9a582', '#efe0bf') : cloth('#1c2f27', '#42604c'), fur = light ? cloth('#b04a22', '#d9632e', 2) : cloth('#cdb98f', '#f4e6c8', 2.5), skin = cloth('#d99a70', '#f0bd93', 0.1), dark = cloth('#2a1c13', '#563a26'), red = cloth('#a8300f', '#e0521f'), hair = light ? cloth('#7a5a34', '#b98f56') : cloth('#2c190e', '#5a3620');
  add(new CapsuleGeometry(0.235, 0.42, 8, 24), coat, 0, 0.78, 0, 1, 1, 0.86); add(new CylinderGeometry(0.24, 0.33, 0.34, 24), coat, 0, 0.55, 0, 1, 1, 0.86);
  for (const s of [-1, 1]) { add(new CapsuleGeometry(0.085, 0.34, 6, 14), coat, s * 0.31, 0.86, 0.02, 1, 1, 1, s * 0.22); add(new SphereGeometry(0.085, 16, 12), dark, s * 0.37, 0.60, 0.05); add(new CapsuleGeometry(0.095, 0.2, 6, 14), dark, s * 0.13, 0.24, 0); add(new SphereGeometry(0.12, 18, 12), dark, s * 0.13, 0.09, 0.05, 1, 0.75, 1.4); }
  add(new TorusGeometry(0.17, 0.085, 12, 28), fur, 0, 1.17, 0, 1.12, 0.95, 1.2).rotation.x = Math.PI / 2; add(new TorusGeometry(0.31, 0.05, 10, 28), fur, 0, 0.40, 0, 1, 0.86, 1).rotation.x = Math.PI / 2;
  if (!light) add(new CapsuleGeometry(0.06, 0.4, 6, 12), red, -0.14, 0.98, -0.24, 1, 1, 0.6, 0.25);
  add(new SphereGeometry(0.21, 32, 24), skin, 0, 1.43, 0.01, 1, 1.05, 0.98); add(new SphereGeometry(0.235, 28, 20), light ? red : hair, 0, 1.475, -0.045, 1, 1.02, 1);
  if (light) add(new ConeGeometry(0.17, 0.26, 20), red, 0, 1.70, -0.09).rotation.x = -0.35;
  const eye = solid({ roughness: 0.08, color: '#120b08' }, {}), white = new MeshBasicMaterial({ color: '#fff2df' }); for (const s of [-1, 1]) { add(new SphereGeometry(0.036, 18, 14), eye, s * 0.078, 1.42, 0.192, 0.85, 1.15, 0.5); const w = new Mesh(new SphereGeometry(0.009, 8, 6), white); w.position.set(s * 0.078 - 0.01, 1.436, 0.212); g.add(w); }
  return g;
}

export function dummyMonster(): Group {
  const g = new Group(), soot = cloth('#050505', '#1c1a18', 2), bark = solid({ roughness: 0.6 }, { color: 'vec4 b = texture(uNoise, vec3(vOP.x * 1.2, vOP.y * 14.0, vOP.z)); diffuseColor.rgb = mix(vec3(0.62, 0.59, 0.53), vec3(0.03), smoothstep(0.60, 0.68, b.b)); h = b.b * 0.01;', bump: 1 });
  const add = (geo: ConstructorParameters<typeof Mesh>[0], m: ReturnType<typeof solid>, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rz = 0) => { const o = new Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.z = rz; o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  add(new SphereGeometry(0.22, 24, 18), soot, 0, 0.42, -0.06, 1, 1.35, 1); for (const s of [-1, 1]) { add(new CapsuleGeometry(0.035, 0.55, 6, 10), soot, s * 0.27, 0.32, 0.08, 1, 1, 1, s * 0.12); add(new CapsuleGeometry(0.045, 0.14, 6, 10), soot, s * 0.10, 0.10, 0); }
  add(new SphereGeometry(0.16, 28, 20), bark, 0, 0.70, 0.10, 0.92, 1.2, 0.5);
  const hole = new MeshBasicMaterial({ color: '#000' }), glow = new MeshBasicMaterial({ color: new Color(3.2, 3.0, 2.2) }); for (const s of [-1, 1]) { const h = new Mesh(new SphereGeometry(0.034, 14, 10), hole); h.position.set(s * 0.055, 0.73, 0.165); h.scale.z = 0.5; const e = new Mesh(new SphereGeometry(0.008, 8, 6), glow); e.position.set(s * 0.055, 0.73, 0.186); g.add(h, e); } const mo = new Mesh(new SphereGeometry(0.03, 14, 10), hole); mo.position.set(0, 0.61, 0.168); mo.scale.set(0.7, 1.2, 0.4); g.add(mo);
  return g;
}
