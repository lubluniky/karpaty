// Раскадровка движений рук: каждое движение вместе с входом из покоя и возвратом, по 16 кадров, и числом — рывки и рукав у самых глаз. Ловит то, чего не видно на отдельных кадрах.
//   tools/qa/gpu.sh people --run 'node tools/qa/handstrip.mjs [axe:4,axe:3,wood:26] [--size 1194x834]'   -> out/strip-1.jpg …
// Пара — вещь:номер движения из proto (0 покой, 2 бег, 3 рубит, 4 бьёт, 5 берёт, 7 лежит, 8 поднимает, 16 чинит, 22 лезет, 26 топит, 27 рычаг). Без вещи — «:5».
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch, serve } from './page.mjs';
const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, [w, h] = flag('size', '896x626').split('x').map(Number), out = flag('out', 'out');
const list = (args[0] && !args[0].startsWith('--') ? args[0] : 'axe:3,axe:4,axe:16,:5,:27,wood:26,:26,:4,:16,:22,:2,flashlight:4,crowbar:4,saw:3').split(',').map((s) => { const [item, anim] = s.split(':'); return { item, anim: Number(anim) }; });
const srv = await serve(), b = await launch(), items = [...new Set(list.map((x) => x.item).filter(Boolean))]; mkdirSync(out, { recursive: true });
const parts = Array.from({ length: Math.ceil(list.length / 5) }, (_, i) => list.slice(i * 5, i * 5 + 5)); let bad = 0;
await Promise.all(parts.map(async (part, n) => {
  const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', (e) => { bad = 1; console.error('ошибка:', e.message); });
  await p.goto(`${srv.url}sandbox/art.html?m=wagon&eye=${flag('eye', '0,2.75,-1.2')}&at=${flag('at', '0,2.55,6')}&fov=66&still=1&q=high&dpr=1&t=0&hands=${items.join(',')}`); await p.waitForFunction(() => document.documentElement.dataset.ready === '1', null, { timeout: 60000 }); await p.waitForTimeout(600);
  const r = await p.evaluate(async ({ part, w, h }) => {
    const { engine, hand } = globalThis.karpaty, cw = 400, ch = Math.round(cw * h / w), sheet = document.createElement('canvas'), COLS = 8; sheet.width = cw * COLS; sheet.height = part.length * (2 * ch + 24); const g = sheet.getContext('2d'); g.font = '17px system-ui'; const T = Math.tan(25 * Math.PI / 180), notes = [], V = engine.camera.position.constructor;
    const DUR = { 3: 0.62, 4: 0.62, 5: 0.7, 16: 0.8, 22: 1.1, 26: 0.95, 27: 0.8, 2: 0.72, 8: 1.6, 7: 2 };
    for (const [k, { item, anim }] of part.entries()) {
      const run = (s) => { for (let i = 0; i < Math.round(s * 60); i++) hand.update(1 / 60); }; hand.setItem(item || null); hand.setState(0, 0); await new Promise((r) => setTimeout(r, 250)); run(1); hand.setState(anim, 0); // вещь приезжает не сразу
      const end = (DUR[anim] ?? 0.7) + 0.26, y0 = k * (2 * ch + 24); let shot = 0, was = null, vel = {}, worst = 0, when = 0, jerk = 0, jt = 0; const cam = engine.camera; engine.frame(0);
      for (let f = 0; f <= Math.round(end * 60); f++) {
        const t = f / 60; hand.root.updateWorldMatrix(true, true); const pt = {};
        for (const s of ['l', 'r']) { const at = (name, v) => { const o = hand.root.getObjectByName(name); return o ? v.applyMatrix4(o.matrixWorld).applyMatrix4(cam.matrixWorldInverse) : null; }; const a = at(`hand_${s}`, new V()), u = at(`upper_${s}`, new V()); if (!a || !u) continue; pt[s] = a;
          for (let i = 1; i <= 10; i++) { const q = a.clone().lerp(u, i / 10); if (q.z > -0.03) continue; const size = 0.055 / -q.z / T, x = Math.abs(q.x / -q.z / T / (w / h)), y = Math.abs(q.y / -q.z / T); if (x < 1 + size && y < 1 + size && size > worst) { worst = size; when = t; } } }
        if (was) for (const s of ['l', 'r']) if (pt[s] && was[s]) { const d = pt[s].clone().sub(was[s]), j = vel[s] ? d.clone().sub(vel[s]).length() : 0; vel[s] = d; if (j > jerk && pt[s].z < -0.03 && Math.abs(pt[s].y / -pt[s].z / T) < 1.2) { jerk = j; jt = t; } } was = pt;
        while (shot < 16 && t >= shot * end / 15 - 1e-6) { engine.frame(0); const x = (shot % COLS) * cw, y = y0 + 24 + (shot >> 3) * ch; g.drawImage(engine.renderer.domElement, x, y, cw, ch); g.fillStyle = '#fff'; g.fillText(t.toFixed(2), x + 6, y + 20); shot++; }
        hand.update(1 / 60);
      }
      const line = `${item || 'пусто'} · ${anim}: рукав закрывает до ${(worst * 100).toFixed(0)}% полувысоты на ${when.toFixed(2)} с, рывок до ${(jerk * 100).toFixed(1)} см/кадр² на ${jt.toFixed(2)} с`; notes.push(line); g.fillStyle = worst > 0.62 ? '#f66' : '#9d9'; g.fillText(line, 6, y0 + 18);
    }
    return { notes, png: sheet.toDataURL('image/jpeg', 0.85) };
  }, { part, w, h });
  writeFileSync(`${out}/strip-${n + 1}.jpg`, Buffer.from(r.png.split(',')[1], 'base64')); console.log(r.notes.join('\n')); await p.close();
}));
await b.close(); srv.close(); process.exit(bad);
