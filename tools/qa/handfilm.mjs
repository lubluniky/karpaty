// Руки в живом прохождении: видео обоих экранов, журнал клипов и лист кадров на каждое новое движение. Подключает m1.mjs --film.
// Журнал ищет: рывок (кисть прыгнула за кадр на смене движения; сам замах не в счёт), срез рукава в кадре, вещь в руке после броска, движение без своего клипа.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const pages = [];
/** В странице: после каждого шага рук смотрим, что вышло. Координаты — в осях камеры. */
function watch() {
  const g = globalThis.karpaty.game, H = g.hands, up = H.update, log = (globalThis.handlog = []), cam = globalThis.karpaty.engine.camera; let was = null, key = '', anim = -1, beat = -1, turn = 0; const cut = { l: 0, r: 0 };
  H.update = function (dt, h, eyes) {
    up.call(this, dt, h, eyes); const root = this.view.root, clip = this.view.cur?.getClip?.().name ?? '—', item = this.item ?? '', now = Date.now(), k = `${clip}|${item}`, V = root.position.constructor, name = h.anim & 127;
    if (k !== key || name !== anim || h.beat !== beat) { if (k !== key || name !== anim) log.push({ t: now, kind: 'clip', clip, item, anim: name, deed: g.reach.deed ?? '', from: key, hop: +(h.hop ?? -1).toFixed(2), swap: this.next !== this.item }); key = k; anim = name; beat = h.beat; turn = now; }
    root.updateWorldMatrix(true, true); const inv = root.parent.parent ? cam.matrixWorldInverse : cam.matrixWorldInverse, at = {}, T = Math.tan(25 * Math.PI / 180);
    for (const s of ['l', 'r']) {
      const b = root.getObjectByName(`hand_${s}`), u = root.getObjectByName(`upper_${s}`); if (!b || !u) continue; at[s] = b.getWorldPosition(new V()).applyMatrix4(inv);
      let seen = 0; for (let i = 0; i < 8; i++) { const p = new V(Math.cos(i * 0.785) * 0.065, Math.sin(i * 0.785) * 0.065, 0.33).applyMatrix4(u.matrixWorld).applyMatrix4(inv); if (p.z < -0.03 && Math.abs(p.x / -p.z / T / cam.aspect) < 1 && Math.abs(p.y / -p.z / T) < 1) seen++; }
      if (seen && now - cut[s] > 700) { cut[s] = now; log.push({ t: now, kind: 'срез', side: s, clip, item, seen, at: at[s].toArray().map((x) => +x.toFixed(2)) }); }
    }
    if (was) for (const s of ['l', 'r']) if (at[s] && was[s]) { const d = at[s].clone().sub(was[s]), j = d.clone().sub(was[`v${s}`] ?? d).length(), k2 = Math.max(1, dt * 60), vis = (p) => p.z < -0.03 && Math.abs(p.y / -p.z / T) < 1.25; at[`v${s}`] = d; if (j / k2 > 0.045 && now - turn < 250 && (vis(at[s]) || vis(was[s]))) log.push({ t: now, kind: 'рывок', side: s, cm: Math.round(j * 100), dt: +dt.toFixed(3), clip, item, from: was[s].toArray().map((x) => +x.toFixed(2)), to: at[s].toArray().map((x) => +x.toFixed(2)) }); }
    was = at;
  };
}
export async function attach(p, name, out) {
  const dir = join(out, `film-${name}`), one = { p, name, dir, out, frames: [], n: 0 }; mkdirSync(dir, { recursive: true }); pages.push(one);
  await p.evaluate(watch); const cdp = (one.cdp = await p.context().newCDPSession(p));
  cdp.on('Page.screencastFrame', (e) => { const f = join(dir, `${String(one.n++).padStart(6, '0')}.jpg`); writeFileSync(f, Buffer.from(e.data, 'base64')); one.frames.push([e.metadata.timestamp * 1000, f]); cdp.send('Page.screencastFrameAck', { sessionId: e.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 82, everyNthFrame: 3 });
}
export async function finish(browser) {
  for (const o of pages) {
    const log = await o.p.evaluate(() => globalThis.handlog).catch(() => []); await o.cdp.send('Page.stopScreencast').catch(() => {});
    writeFileSync(join(o.out, `hands-${o.name}.json`), JSON.stringify({ t0: o.frames[0]?.[0], log, frames: o.frames.map((f) => [Math.round(f[0]), f[1].split('/').pop()]) }));
  }
  for (const o of pages) await sheet(browser, o.out, o.name);
}
/** Листы по 9 движений (hands-a-1.jpg …), ролик и сводка. Можно собрать заново из журнала: node tools/qa/handfilm.mjs out/m1 a */
export async function sheet(browser, out, name) {
  const { t0, log, frames } = JSON.parse(readFileSync(join(out, `hands-${name}.json`), 'utf8')), dir = join(out, `film-${name}`); if (!frames.length) return;
  const near = (t) => frames.reduce((b, f) => (Math.abs(f[0] - t) < Math.abs(b[0] - t) ? f : b)), sec = (t) => ((t - t0) / 1000).toFixed(1), many = {}, rows = [];
  for (const e of log) {
    const k = e.kind === 'clip' ? `${e.clip}|${e.item}|${e.anim}|${e.deed}` : `${e.kind}|${e.clip}|${e.item}`; many[k] = (many[k] ?? 0) + 1; if (many[k] > (e.kind === 'clip' ? 1 : 2) || rows.length >= 72) continue;
    const text = `${sec(e.t)} с · ${e.kind} · ${e.clip} · вещь ${e.item || '—'}${e.kind === 'clip' ? ` · движение ${e.anim} · дело ${e.deed || '—'}` : e.kind === 'рывок' ? ` · ${e.side} ${e.cm} см` : ` · ${e.side}`}`;
    rows.push(`<h3>${text}</h3>${[-0.1, 0.05, 0.15, 0.28, 0.45, 0.75, 1.1].map((d) => `<img src="film-${name}/${near(e.t + d * 1000)[1]}">`).join('')}`);
  }
  await Promise.all(Array.from({ length: Math.ceil(rows.length / 9) }, async (_, i) => {
    const html = join(out, `sheet-${name}-${i}.html`), s = await browser.newPage({ viewport: { width: 2100, height: 900 } }); s.setDefaultTimeout(120000);
    writeFileSync(html, `<meta charset="utf-8"><style>body{margin:0;background:#111;color:#ddd;font:15px system-ui;display:grid;grid-template-columns:repeat(7,1fr);gap:4px;padding:4px}h3{grid-column:1/-1;margin:6px 0 0;font-size:16px}img{width:100%;display:block}</style>${rows.slice(i * 9, i * 9 + 9).join('')}`);
    await s.goto(pathToFileURL(resolve(html)).href).then(() => s.screenshot({ path: join(out, `hands-${name}-${i + 1}.jpg`), fullPage: true, quality: 80 })).catch((e) => console.error('лист:', e.message)); await s.close(); rmSync(html, { force: true });
  }));
  writeFileSync(join(dir, 'list.txt'), frames.map((f, i) => `file '${f[1]}'\nduration ${Math.max(0.01, ((frames[i + 1]?.[0] ?? f[0] + 40) - f[0]) / 1000).toFixed(3)}`).join('\n'));
  const v = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'), '-vf', 'fps=25,scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p', join(out, `film-${name}.mp4`)], { encoding: 'utf8' }); if (v.status) console.error('видео:', v.stderr?.slice(0, 300)); else rmSync(dir, { recursive: true });
  const bad = log.filter((e) => e.kind !== 'clip'), sum = {}; for (const e of bad) { const k = `${e.kind} ${e.side} · ${e.clip} · ${e.item || 'пусто'}`; (sum[k] ??= { n: 0, t: sec(e.t), cm: 0 }).n++; sum[k].cm = Math.max(sum[k].cm, e.cm ?? 0); }
  console.log(`руки ${name}: кадров ${frames.length} за ${sec(frames.at(-1)[0])} с, клипы: ${[...new Set(log.filter((e) => e.kind === 'clip').map((e) => `${e.clip}${e.anim ? `(${e.anim}${e.deed ? ` ${e.deed}` : ''})` : ''}`))].join(', ')}`); for (const [k, v2] of Object.entries(sum)) console.log(`   ${k}: ${v2.n} раз, первый на ${v2.t} с${v2.cm ? `, до ${v2.cm} см` : ''}`);
}
if (process.argv[1]?.endsWith('handfilm.mjs')) { const { chromium } = await import('playwright'), b = await chromium.launch(); await sheet(b, process.argv[2], process.argv[3]); await b.close(); }
