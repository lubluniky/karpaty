// Ухо для tools/qa/pair.mjs --ear: игра получает OfflineAudioContext, который идёт ровно в ногу с тактом сервера, поэтому запись не рвётся и на медленной машине.
import { writeFileSync } from 'node:fs';
const R = 48000, LONG = 1500;

/** В странице, до её кода. */
function listen([R, LONG]) {
  if (globalThis.karpatyAudioContext) return; const c = new OfflineAudioContext(2, R * LONG, R), log = [], box = []; let t = 0, on = false;
  globalThis.karpatyAudioContext = c; globalThis.karpatySpy = (id, at, loud, far, what) => { log.push(`${at.toFixed(3)}\t${id}\t${loud.toFixed(3)}\t${far.toFixed(1)}\t${what}`); };
  const code = `registerProcessor('ear', class extends AudioWorkletProcessor { constructor() { super(); this.b = new Int16Array(${R}); this.n = 0; } process(i) { const a = i[0][0], z = i[0][1] ?? a; for (let k = 0; k < 128; k++) { this.b[this.n++] = a ? Math.max(-32767, Math.min(32767, a[k] * 32767)) : 0; this.b[this.n++] = a ? Math.max(-32767, Math.min(32767, z[k] * 32767)) : 0; if (this.n === this.b.length) { this.port.postMessage(this.b.slice(0)); this.n = 0; } } return true; } });`;
  const ready = c.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))).then(() => { const w = new AudioWorkletNode(c, 'ear', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' }); w.port.onmessage = (e) => { box.push(e.data); }; return w; });
  // Всё, что игра шлёт в колонки, слышит и ухо.
  const join = AudioNode.prototype.connect; AudioNode.prototype.connect = function (to, ...a) { if (to === c.destination) void ready.then((w) => join.call(this, w)); return join.call(this, to, ...a); };
  globalThis.karpatyEar = {
    log, box,
    async step(sec) {
      if (!on) { on = true; await ready; await c.karpatyReady; let go; const first = new Promise((r) => { go = r; }); void c.suspend(0).then(go); void c.startRendering(); await first; }
      t += sec; const n = c.suspend(t); void c.resume(); await n;
    },
    take() { const n = box.reduce((a, b) => a + b.length, 0), all = new Int16Array(n); let k = 0; for (const b of box.splice(0)) { all.set(b, k); k += b.length; } const u = new Uint8Array(all.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); },
  };
}
export const hook = (context) => context.addInitScript(listen, [R, LONG]);
export async function save(pages, base) {
  for (const [i, p] of pages.entries()) {
    const parts = []; for (;;) { const b = Buffer.from(await p.evaluate(() => { const e = globalThis.karpatyEar, hold = e.box.splice(120); const s = e.take(); e.box.push(...hold); return s; }), 'base64'); if (!b.length) break; parts.push(b); }
    const pcm = Buffer.concat(parts), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(R, 24); h.writeUInt32LE(R * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
    writeFileSync(`${base}-звук-${i}.wav`, Buffer.concat([h, pcm])); writeFileSync(`${base}-звук-${i}.tsv`, (await p.evaluate(() => globalThis.karpatyEar.log)).join('\n') + '\n');
  }
}
