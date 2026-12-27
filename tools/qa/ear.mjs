// Немые звуки: что игра просила, что из этого прозвучало сразу, что опоздало и что промолчало.
//   import { ear, heard, tellEar, slow } from './ear.mjs'; await p.addInitScript(ear) до goto; в конце tellEar(кто, await heard(p), bad)
// Оборачивает audio.play и старт источников, ничего в игре не меняет. slow(p, 50) зажимает канал: на мгновенной сети всё загружено заранее и немых звуков не увидеть.

/** Живёт в странице до её кода. Время везде — секунды от показа игры (экран загрузки снят). */
export function ear() {
  performance.setResourceTimingBufferSize(6000);
  const E = (globalThis.ear = { t0: 0, asked: [], starts: [], tex: [], quiet: [], state: [], unlock: 0, bank: null, level: 0 }), now = () => performance.now();
  const S = AudioBufferSourceNode.prototype, start = S.start; S.start = function (...a) { E.starts.push([now(), this.buffer?.duration ?? 0]); if (!E.unlock && (this.buffer?.length ?? 0) <= 128) E.unlock = now(); return start.apply(this, a); };
  const hook = () => {
    const z = globalThis.karpaty, au = z?.game?.q?.audio; if (!au?.stats) { setTimeout(hook, 20); return; }
    const play = au.play; E.play = play.bind(au);
    au.play = function (name, pos, vol = 1) {
      const n = E.starts.length, me = z.engine.camera.position, t = now(), had = new Set(au.stats().files), r = play.call(this, name, pos, vol), o = { t, name, vol, d: pos ? [pos.x - me.x, pos.y - me.y, pos.z - me.z] : null, sync: E.starts.length - n, bank: !!au.stats().bank, files: had.size, state: au.stats().state };
      E.asked.push(o); if (!o.sync) { const look = () => { const q = au.stats().files.filter((f) => !had.has(f)); if (q.length) { o.came = [q, Math.round(now() - t)]; } else if (now() - t < 6000) setTimeout(look, 30); }; setTimeout(look, 20); } return r;
    };
    let an = null, buf, quiet = 0; setInterval(() => { // громкость на выходе: полная тишина в поезде — это поломка
      const s = au.stats(); if (!an && s.tap) { an = s.tap.context.createAnalyser(); an.fftSize = 8192; s.tap.connect(an); buf = new Float32Array(8192); } if (E.state.at(-1)?.[1] !== s.state) E.state.push([now(), s.state]); if (!an) return;
      an.getFloatTimeDomainData(buf); let q = 0; for (const v of buf) q += v * v; const db = 10 * Math.log10(q / buf.length + 1e-12); E.level = Math.max(E.level || -120, db); if (db < -62) quiet ||= now(); else if (quiet) { E.quiet.push([quiet, now()]); quiet = 0; } E.hush = quiet;
    }, 100);
  };
  hook();
  const each = () => { requestAnimationFrame(each); const z = globalThis.karpaty, l = document.querySelector('.load'), s = document.querySelector('.start'); if (!z?.game?.placed) return; if (!E.t0 && (!l || l.hidden) && (!s || s.hidden)) E.t0 = now(); if (!E.t0) return;
    const T = z.engine.textures, wait = T?.jobs ? [...T.jobs.values()].filter((j) => j.owners.length && j.stage !== 'готова').map((j) => j.path) : [], last = E.tex.at(-1); if (!last || last[1].length !== wait.length) E.tex.push([now(), wait]); };
  requestAnimationFrame(each);
}

/** Отчёт страницы. Промолчавшие звуки просит ещё раз, поэтому зовётся в самом конце. */
export const heard = (p) => p.evaluate(async () => {
  const E = globalThis.ear, z = globalThis.karpaty, au = z.game.q.audio, bank = au.stats().bank, me = z.engine.camera.position, rel = (x) => +((x - E.t0) / 1000).toFixed(2), wait = (ms) => new Promise((q) => setTimeout(q, ms)), asked = E.asked.slice();
  const got = performance.getEntriesByType('resource').map((q) => [q.name.split('/').slice(-2).join('/'), q.startTime, q.responseEnd]), voice = bank?.voice ?? {}, speech = [], mute = [], late = []; let far = 0, fine = 0;
  for (const o of asked) {
    const keys = [o.name, `${o.name}@0`, `${o.name}@1`].filter((k) => k in voice);
    if (keys.length) { const g = got.filter(([n]) => keys.some((k) => n === `voice/${k}.m4a`)), end = g.length ? Math.min(...g.map((q) => q[2])) : null, s = E.starts.find(([q, d]) => q >= o.t && keys.some((k) => Math.abs(d - (voice[k].d ?? voice[k][1] ?? voice[k])) < 0.12)); speech.push({ name: o.name, asked: rel(o.t), file: end === null ? null : rel(end), heard: s ? rel(s[0]) : null }); continue; }
    if (o.sync) { fine++; continue; }
    if (o.came) { late.push({ name: o.name, asked: rel(o.t), ms: o.came[1], file: o.came[0].join() }); continue; }
    // Молчал и ничего не догружал. Теперь всё загружено: тот же звук с того же расстояния. Зазвучал — значит, тогда он был немым.
    if (!o.bank || !o.files) { mute.push({ name: o.name, asked: rel(o.t), bank: o.bank, state: o.state }); continue; } // тогда не было загружено вообще ничего
    const n = E.starts.length; E.play(o.name, o.d ? { x: me.x + o.d[0], y: me.y + o.d[1], z: me.z + o.d[2] } : undefined, o.vol); if (E.starts.length > n) mute.push({ name: o.name, asked: rel(o.t), bank: o.bank, state: o.state }); else far++; await wait(120);
  }
  const theme = got.find(([n]) => /theme.*open|open.*theme/.test(n)), snd = got.filter(([n]) => /\.m4a$/.test(n)); if (E.hush) E.quiet.push([E.hush, performance.now()]);
  const all = performance.getEntriesByType('resource').filter((q) => q.startTime < E.t0), kind = {}; for (const q of all) { const k = /\.(\w+)(?:\?|$)/.exec(q.name)?.[1] ?? '?', v = (kind[k] ??= [0, 0]); v[0]++; v[1] += q.transferSize || q.encodedBodySize; }
  return { load: +(E.t0 / 1000).toFixed(1), net: { mb: +(all.reduce((n, q) => n + (q.transferSize || q.encodedBodySize), 0) / 1e6).toFixed(1), files: all.length, end: +(Math.max(...all.map((q) => q.responseEnd)) / 1000).toFixed(1), kind: Object.fromEntries(Object.entries(kind).sort((a, b) => b[1][1] - a[1][1]).slice(0, 6).map(([k, [n, m]]) => [k, `${n} шт. ${(m / 1e6).toFixed(1)} МБ`])) }, asked: asked.length, fine, far, mute, late, speech, theme: theme ? rel(theme[2]) : null, sounds: snd.length, last: snd.length ? rel(Math.max(...snd.map((q) => q[2]))) : null, tex: E.tex.map(([q, w]) => [rel(q), w]), quiet: E.quiet.map((q) => q.map(rel)).filter(([a, c]) => c - Math.max(a, 0) > 0.5 && c > 0), state: E.state.map(([q, s]) => [rel(q), s]), level: Math.round(E.level), unlock: rel(E.unlock), first: E.starts.filter(([, d]) => d > 0.01).slice(0, 1).map(([q]) => rel(q))[0] ?? null };
});
export async function slow(p, mbit) { const c = await p.context().newCDPSession(p); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 5, downloadThroughput: mbit * 125000, uploadThroughput: mbit * 125000 }); }
/** До показа игры (asked < 0) опоздания не слышно: на экране ещё загрузка. Скрип и шорохи сами по себе: в кадре им ничего не соответствует, опоздание не заметить. Остальное привязано к тому, что видно. */
const AMBIENT = /^(wagon_creak|forest_creak|twig|owl)/;
export function tellEar(w, q, bad, say = console.log) {
  say(`${w}: просили звуков ${q.asked}: сразу ${q.fine}, далеко или не для уха ${q.far}, немых ${q.mute.length}, редких с догрузкой ${q.late.length}, реплик ${q.speech.length}; звуковых файлов ${q.sounds}, последний на ${q.last} с; звук ${q.state.map(([a, s]) => `${s} ${a}`).join(' → ')}, первый звук ${q.first} с, пик ${q.level} дБ`);
  for (const s of q.speech) say(`   реплика ${s.name}: просили ${s.asked}, файл ${s.file ?? 'НЕТ'}, зазвучала ${s.heard ?? 'не видели'}`);
  if (!q.asked) bad.push(`${w}: игра не попросила ни одного звука, датчик не прижился`);
  for (const s of q.mute) bad.push(`${w}: немой звук ${s.name} на ${s.asked} с, звук ${s.state}, список звуков ${s.bank ? 'есть' : 'ещё не приехал'}`);
  for (const s of q.late) if (s.ms > 400 && s.asked >= 0 && !AMBIENT.test(s.name)) bad.push(`${w}: ${s.name} на ${s.asked} с опоздал на ${s.ms} мс (${s.file})`); else say(`   ${s.name} на ${s.asked} с: задержка ${s.ms} мс`);
  for (const s of q.speech) if (s.file === null) bad.push(`${w}: реплика ${s.name} на ${s.asked} с не скачана`); else if (s.file > s.asked + 0.3) bad.push(`${w}: реплика ${s.name} просили на ${s.asked} с, файл приехал на ${s.file} с`);
  for (const [a, c] of q.quiet) if (c - Math.max(a, 0) > 2) bad.push(`${w}: полная тишина с ${a} до ${c} с`);
  if (q.state.at(-1)?.[1] !== 'running') bad.push(`${w}: звук в конце ${q.state.at(-1)?.[1]}`);
}
