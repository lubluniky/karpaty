/** Песочница звука: все имена игры, весь банк, реплики и ползунки сцены. ?auto — включить сразу и проехать короткий маршрут (для проверки в браузере). */
import { audio } from '../src/audio/index.ts';
import { NAMES } from '../src/audio/names.ts';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
const scene: Record<string, number> = { ride: 0, inside: 0, cab: 0, danger: 0, tunnel: 0, bridge: 0, storm: 0 };
const bars: Record<string, HTMLInputElement> = {};
for (const k in scene) {
  const l = document.createElement('label'), i = document.createElement('input'), o = document.createElement('span'); i.type = 'range'; i.max = '1'; i.step = '0.01'; i.value = '0'; bars[k] = i;
  i.oninput = () => { scene[k] = +i.value; o.textContent = i.value; }; l.append(k, i, o); $('scene').append(l);
}
const set = (o: Record<string, number>): void => { for (const k in o) { bars[k]!.value = String(o[k]); bars[k]!.dispatchEvent(new Event('input')); } };
const button = (to: string, name: string, f: () => void): void => { const b = document.createElement('button'); b.textContent = name; b.onclick = f; $(to).append(b); };
const near = (r: number): { x: number; y: number; z: number } => { const a = Math.random() * 6.28; return { x: me.x + Math.sin(a) * r, y: 1, z: me.z + Math.cos(a) * r }; };
const me = { x: 0, z: 0, v: 0, way: 0 };

for (const n of Object.keys(NAMES)) button('names', n, () => audio.play(n, n.startsWith('step') ? undefined : near(3)));
button('names', 'rail_joint', () => audio.play('rail_joint', undefined, 0.6));
const tours: Record<string, () => Promise<void>> = {
  'вагон: рушаємо й зупиняємось': async () => { set({ inside: 1 }); await go(1, 14); await wait(8); await go(0, 9); },
  'знадвору: рушаємо й зупиняємось': async () => { set({ inside: 0 }); await go(1, 14); await wait(6); await go(0, 9); },
  'страх підходить': async () => { for (let i = 0; i <= 100; i++) { set({ danger: i / 100 }); await wait(0.12); } await wait(3); set({ danger: 0 }); },
};
const wait = (s: number): Promise<void> => new Promise((r) => { setTimeout(r, s * 1000); });
async function go(to: number, sec: number): Promise<void> { const a = scene.ride!, n = Math.ceil(sec * 30); for (let i = 1; i <= n; i++) { set({ ride: a + (to - a) * i / n }); await wait(1 / 30); } }
for (const k in tours) button('tour', k, () => { void tours[k]!(); });

let tap: AnalyserNode | null = null, peak = 0; const log: string[] = [];
function unlock(): void {
  audio.unlock(); $('go').remove(); void audio.ready().then(() => {
    const b = audio.stats().bank; for (const id in b?.sounds) if (b.sounds[id]!.v) button('bank', id, () => audio.play(id, near(2))); for (const k in b?.voice) button('voice', k, () => audio.play(k));
    document.title = 'готово'; if (location.search.includes('auto')) void tours['вагон: рушаємо й зупиняємось']!().then(() => { document.title = 'проехали'; });
  });
}
$('go').onclick = unlock;
let last = performance.now(), cost = 0;
function frame(t: number): void {
  const dt = Math.min(0.1, (t - last) / 1000); last = t; me.v = scene.ride! * 14; const was = me.way; me.way += me.v * dt; me.z += me.v * dt;
  if (Math.floor(me.way / 9) !== Math.floor(was / 9) || Math.floor((me.way + 6.6) / 9) !== Math.floor((was + 6.6) / 9)) audio.play('rail_joint', undefined, 0.25 + scene.ride! * 0.5);
  const a = performance.now(); for (const k in scene) audio.scene(k, scene[k]); audio.listener(me.x, 2.6, me.z, 0); cost += (performance.now() - a - cost) * 0.05;
  const s = audio.stats(); if (!tap && s.tap) { tap = s.tap.context.createAnalyser(); tap.fftSize = 2048; s.tap.connect(tap); }
  if (tap) {
    const d = new Float32Array(2048), g = ($('m') as HTMLCanvasElement).getContext('2d')!; tap.getFloatTimeDomainData(d); let e = 0, p = 0; for (const x of d) { e += x * x; p = Math.max(p, Math.abs(x)); } peak = Math.max(p, peak * 0.99);
    g.drawImage(g.canvas, -1, 0); g.fillStyle = '#000'; g.fillRect(559, 0, 1, 60); g.fillStyle = p > 0.98 ? '#f33' : '#c9762f'; const h = Math.max(0, 60 + 20 * Math.log10(Math.sqrt(e / 2048) + 1e-6)); g.fillRect(559, 60 - h, 1, h); log.push(p.toFixed(3)); if (log.length > 4000) log.shift();
  }
  $('s').textContent = `${s.state}  голосов ${s.shots}  петли ${s.loops.join(' ')}\nпамять ${s.pcm.toFixed(1)} МБ  файлы ${s.files.join(' ')}  кадр ${cost.toFixed(2)} мс  пик ${peak.toFixed(2)}`;
  requestAnimationFrame(frame);
}
document.documentElement.dataset.ready = '1'; requestAnimationFrame(frame); (globalThis as { audio?: unknown; peaks?: string[] }).audio = audio; (globalThis as { peaks?: string[] }).peaks = log;
if (location.search.includes('auto')) unlock();
