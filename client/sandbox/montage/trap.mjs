// Ловушка на «Vertex shader is not compiled» (PMREM): грузим игру по кругу, пока не сломается, и пишем, что ответила видеокарта и сколько процессов занято на машине.
//   tools/qa/gpu.sh wagon-third --run 'node client/sandbox/montage/trap.mjs [загрузок]'
// LIMIT=8000 — через столько мс после начала загрузки запретить процессу видеокарты нашего браузера заводить новые потоки: так выглядит нехватка процессов на машине. Чужих браузеров не касается.
import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { goto, launch, openFrozen, serve } from '../../../tools/qa/page.mjs';

const read = (f) => { try { return readFileSync(f, 'utf8').trim(); } catch { return '?'; } }, sh = (c) => { try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return '?'; } };
const load = () => `процессы ${read('/sys/fs/cgroup/pids.current')} из ${read('/sys/fs/cgroup/pids.max')}, потоков ${sh('ps -eLf | wc -l')}, предел ${sh('ulimit -u')}, нагрузка ${read('/proc/loadavg').split(' ')[0]}, память карты ${sh('nvidia-smi --query-gpu=memory.used,memory.total --format=csv,noheader')}, chrome ${sh('pgrep -c chrom')}`;
const trap = () => {
  const P = WebGL2RenderingContext.prototype, log = globalThis.trap = [], t = () => Math.round(Performance.prototype.now.call(performance)), say = (...a) => { if (log.length < 60) log.push(`${t()} мс ${a.join(' ')}`); }, at = () => (new Error().stack ?? '').split('\n').slice(3, 7).map((l) => l.trim().replace(/https?:\/\/[^/]+\//, '')).join(' < ');
  const real = {}; for (const k of ['getProgramParameter', 'getError', 'checkFramebufferStatus', 'createShader', 'createProgram', 'createTexture', 'createFramebuffer']) { const f = real[k] = P[k]; P[k] = function (...a) { const r = f.apply(this, a);
    if (k === 'getError') { if (r) say('getError', r, at()); } else if (k === 'checkFramebufferStatus') { if (r !== 36053) say('буфер не готов', r, at()); }
    else if (k === 'getProgramParameter') { if (a[1] === 35714 && !r) say('программа не собрана:', JSON.stringify(this.getProgramInfoLog(a[0])), 'контекст потерян:', this.isContextLost(), (this.getAttachedShaders(a[0]) ?? []).map((s) => `[${this.getShaderParameter(s, 35663) === 35633 ? 'вершинный' : 'точечный'} собран ${this.getShaderParameter(s, 35713)} удалён ${this.getShaderParameter(s, 35712)} журнал ${JSON.stringify(this.getShaderInfoLog(s))} длина ${this.getShaderSource(s)?.length}]`).join(' ')); }
    else if (r === null) say(k, 'вернул null, контекст потерян:', this.isContextLost()); return r; }; }
  const get = HTMLCanvasElement.prototype.getContext; let n = 0; HTMLCanvasElement.prototype.getContext = function (...a) { const r = get.apply(this, a); if (/webgl/.test(a[0]) && !this.watched) { this.watched = true; say(`контекст ${++n}: ${r ? 'есть' : 'НЕ ДАЛИ'}`); for (const e of ['webglcontextlost', 'webglcontextrestored', 'webglcontextcreationerror']) this.addEventListener(e, (x) => say(e, x.statusMessage ?? '')); } return r; };
};
/** Процесс видеокарты именно нашего браузера: поднимаемся от каждого к родителям, пока не встретим себя. */
const card = () => sh('pgrep -f type=gpu-process').split('\n').find((p) => { for (let q = +p; q > 1; q = +(/^PPid:\s+(\d+)/m.exec(read(`/proc/${q}/status`))?.[1] ?? 0)) if (q === process.pid) return true; return false; });
const page = 'index.html?auto=1&fake=1&spot=wagon&speed=12&n=0&calm=1', at = (frame, x, z, yaw, pitch) => ({ page, at: { s: 900, v: 12, frame, x, z, yaw, pitch, held: 4 } }), V = [at(2, -0.35, 2, -42, 2), at(2, 0, 4.2, 180, -4), at(2, -0.2, 2.2, 90, 0), at(3, -0.55, -4.75, -8, 4)];
const max = +(process.argv[2] ?? 12), stop = +(process.argv[3] ?? 1), srv = await serve(), b = await launch(), c = await b.newContext({ viewport: { width: 1194, height: 834 } }); await c.addInitScript(trap); b.karpaty = { '1194x834@1false': c }; mkdirSync('out', { recursive: true }); let bad = 0;
for (let i = 0; i < max && bad < stop; i++) {
  const was = load(), q = V[i % 4]; let p; const slow = process.env.LIMIT && setTimeout(() => { const g = card(); console.log(`запрет на новые потоки процессу ${g}, у него сейчас ${/^Threads:\s+(\d+)/m.exec(read(`/proc/${g}/status`))?.[1]}`, sh(`prlimit --pid ${g} --nproc=1:1 && echo поставлен`)); }, +process.env.LIMIT); try { p = await openFrozen(b, srv.url, q); await goto(p, q, 30); } catch (e) { console.log(i, 'не открылась:', String(e.message).slice(0, 300)); }
  const log = p ? await p.evaluate(() => globalThis.trap).catch(() => ['страница упала']) : [], err = p ? [...new Set(p.errors)] : [];
  console.log(`загрузка ${i}: ${err.length ? 'ОШИБКА' : 'чисто'}; ${was}`); if (err.length || log.length > 4) { bad++; console.log('  после:', load()); console.log('  консоль:', err.join(' | ').slice(0, 700)); for (const l of log.slice(0, 24)) console.log('  ', l.slice(0, 600)); await p?.screenshot({ path: `out/trap-${i}.png`, animations: 'disabled' }).catch(() => 0); }
  clearTimeout(slow); await p?.close();
}
await b.close(); srv.close(); process.exit(0);
