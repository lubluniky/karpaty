// Сухо ли в поезде. node tools/qa/rain.mjs [--shots] [--only door,cab]   (через видеокарту: tools/qa/gpu.sh имя --run 'node tools/qa/rain.mjs --shots')
// Ставит героя в вагон, тамбур, дверь, кабину и наружу, стоя и на ходу. На каждом шаге рисует одни капли, без стен и глубины, и только те,
// у которых хоть один конец полосы внутри кузова. Норма — ноль точек. Для контроля то же с выключенной крышей: там точек должно быть много.
import { mkdirSync, readFileSync } from 'node:fs';
import { goto, launch, openFrozen, serve } from './page.mjs';

const train = JSON.parse(readFileSync(new URL('../../data/train.json', import.meta.url), 'utf8')), boxes = train.frames.map((f) => { const z = f.rooms.flatMap((r) => r.z); return [f.half - 0.06, f.floor, f.roof - 0.06, Math.min(...z), Math.max(...z)]; });
const game = 'index.html?auto=1&fake=1&calm=1&rain=1&spot=', SPOTS = {
  salon: { at: { s: 620, frame: 2, x: 0, z: 1, yaw: 0, held: 4 } }, window: { at: { s: 900, frame: 2, x: -0.2, z: 0.7, yaw: 90, held: 4 } },
  door: { open: 1, at: { s: 620, frame: 2, x: 0, z: 3.7, yaw: 0, held: 4 } }, porch: { open: 1, at: { s: 620, frame: 2, x: 0, z: 4.8, yaw: 60, held: 4 } },
  shop: { open: 1, at: { s: 620, frame: 3, x: 0, z: 2, yaw: 180, held: 4 } }, driver: { at: { s: 180, frame: 1, x: 0.62, z: -1.86, yaw: -5 }, view: 1 }, cab: { at: { s: 180, frame: 1, x: 0, z: -1.45, yaw: 180 } },
  side: { out: 1, at: { s: 620, frame: 0, near: 613, off: 6.5, yaw: -125, pitch: 4, held: 4 } }, eaves: { out: 1, at: { s: 620, frame: 0, near: 610, off: 3.2, yaw: -40, pitch: 14, held: 4 } },
};
const srv = await serve(), b = await launch(), shots = process.argv.includes('--shots'); mkdirSync('out', { recursive: true }); let bad = 0;
const only = process.argv[process.argv.indexOf('--only') + 1]?.split(','), list = Object.entries(SPOTS).filter(([n]) => !process.argv.includes('--only') || only.includes(n));
await Promise.all(list.map(async ([name, q]) => {
  const p = await openFrozen(b, srv.url, { page: `${game}wagon` });
  for (const v of q.out ? [0, 6] : [0, 13]) {
    if (q.open) await p.evaluate(() => { for (const e of globalThis.karpaty.net.state.entities.values()) if (e.typeName === 'door') e.state = 0; });
    await goto(p, { at: { ...q.at, v } }, 50);
    if (shots) await p.screenshot({ path: `out/rain-${name}-${v}.png` });
    const r = await p.evaluate((boxes) => {
      const { engine: e, game: g } = globalThis.karpaty, gl = e.renderer.getContext(), m = []; e.scene.traverse((o) => { if (o.name === 'rain') m.push(o); }); const rain = m[0], mat = rain.material, vs = mat.vertexShader, fs = mat.fragmentShader, vis = e.scene.children.map((c) => c.visible), px = new Uint8Array(gl.drawingBufferWidth * gl.drawingBufferHeight * 4);
      const inv = g.roll.groups.slice(1).map((o) => o.matrixWorld.clone().invert()); mat.uniforms.uCar = { value: inv }; mat.uniforms.uSize = { value: boxes.flatMap((x) => x) };
      const n = boxes.length, test = `uniform mat4 uCar[${n}]; uniform float uSize[${n * 5}]; bool inCar(vec3 p){ for (int i = 0; i < ${n}; i++) { vec3 q = (uCar[i] * vec4(p, 1.)).xyz; if (abs(q.x) < uSize[i*5] && q.y > uSize[i*5+1] && q.y < uSize[i*5+2] && q.z > uSize[i*5+3] && q.z < uSize[i*5+4]) return true; } return false; }\nvoid main(){`;
      const count = (dry) => { let s = vs.replace('void main(){', test).replace(/\}\s*$/, 'if (!inCar(p) && !inCar(p + along) && !inCar(p - along)) gl_Position = vec4(2., 2., 2., 1.); }'); if (!dry) s = s.replace('float o = 1.; int n = int(uRoomInfo.x + .5);', 'return 1.; float o = 1.; int n = 0;');
        mat.vertexShader = s; mat.fragmentShader = 'void main(){ gl_FragColor = vec4(1.); }'; mat.depthTest = false; mat.needsUpdate = true; e.scene.children.forEach((c) => { c.visible = c === rain; }); const bg = e.scene.background; e.scene.background = null;
        const r = e.renderer; r.setRenderTarget(null); r.setClearColor(0, 1); r.clear(); r.render(e.scene, e.camera); gl.readPixels(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight, gl.RGBA, gl.UNSIGNED_BYTE, px); e.scene.background = bg; let k = 0; for (let i = 0; i < px.length; i += 4) if (px[i] > 8) k++; return k; };
      let wet = 0, bare = 0; for (let i = 0; i < 24; i++) { bare += count(false); wet += count(true); mat.vertexShader = vs; mat.fragmentShader = fs; mat.depthTest = true; mat.needsUpdate = true; e.scene.children.forEach((c, k) => { c.visible = vis[k]; }); globalThis.karpatyStep(5); for (const [k, o] of g.roll.groups.slice(1).entries()) inv[k].copy(o.matrixWorld).invert(); }
      return { wet, bare, drops: rain.geometry.instanceCount, visible: rain.visible };
    }, boxes);
    const ok = r.wet === 0 && (r.bare > 0 || !!q.view); /* у машиниста стена вплотную, контроля там нет: это кадр, а сухость кабины меряет cab */ if (!ok) bad = 1; console.log(ok ? 'сухо ' : 'ПЛОХО', name.padEnd(7), `${v} м/с`, JSON.stringify(r));
  }
  for (const e of p.errors) { bad = 1; console.error('консоль', name, e.slice(0, 600)); } await p.close();
}));
await b.close(); srv.close?.(); process.exit(bad);
