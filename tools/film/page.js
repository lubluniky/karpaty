// Живёт в странице, ставится до её кода (addInitScript). Кино: сеть с ленты, звук тем же ходом часов, что и картинка, взгляд и шаги от сценария.
// Игру не меняет: подменяет только то, что даёт браузер, — WebSocket, AudioContext, и ждёт fetch с decodeAudioData. Часы и случайность держит tools/qa/page.mjs.
(({ mode, frames, rate, fps }) => {
  const film = (globalThis.karpatyFilm = { mode, step: 0, tape: { net: [], me: [] }, pending: 0, plays: [] });

  // ——— загрузки: часы стоят, пока хоть что-то не докачано и не раскодировано ———
  const track = (o, k) => { const f = o[k]; o[k] = function (...a) { film.pending++; const r = f.apply(this, a), done = () => { film.pending--; }; Promise.resolve(r).then(done, done); return r; }; };
  track(globalThis, 'fetch'); track(BaseAudioContext.prototype, 'decodeAudioData');
  for (const k of ['arrayBuffer', 'json', 'blob', 'text']) track(Response.prototype, k);
  const macro = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  /** Две пустые проверки подряд: после ответа код страницы часто сразу просит следующее. */
  film.idle = async () => { for (let calm = 0; calm < 2; ) { await macro(); calm = film.pending ? 0 : calm + 1; } };

  // ——— звук: вместо AudioContext обычный офлайн-граф, который мы сами двигаем по кадрам ———
  const Off = globalThis.OfflineAudioContext, off = OfflineAudioContext.prototype;
  let ctx = null, sound = null, at = null;
  if (mode !== 'live') globalThis.AudioContext = globalThis.webkitAudioContext = function () {
    if (ctx) return ctx;
    ctx = new Off(2, Math.ceil((frames + 2) * rate / fps), rate);
    Object.defineProperties(ctx, { state: { get: () => 'running' }, baseLatency: { value: 0 }, outputLatency: { value: 0 }, resume: { value: async () => {} }, suspend: { value: async () => {} }, close: { value: async () => {} } });
    return ctx;
  };
  film.roll = async () => { if (!ctx || mode === 'record') return false; at = off.suspend.call(ctx, 0); sound = off.startRendering.call(ctx); await at; return true; };
  /** Звук доигрывает до начала следующего кадра и снова замирает. */
  const hear = async (n) => { if (!sound) return; at = off.suspend.call(ctx, n / fps); off.resume.call(ctx); await at; };
  film.wav = async () => {
    if (!sound) return null; off.resume.call(ctx); const b = await sound, n = Math.round(film.step * rate / fps), l = b.getChannelData(0), r = b.getChannelData(1), d = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { d[i * 2] = l[i]; d[i * 2 + 1] = r[i]; } film.pcm = new Uint8Array(d.buffer); return film.pcm.length;
  };
  film.chunk = (i, n) => { const a = film.pcm.subarray(i, i + n); let s = ''; for (let k = 0; k < a.length; k += 8192) s += String.fromCharCode(...a.subarray(k, k + 8192)); return btoa(s); };

  // ——— сеть: при записи складывает входящее на ленту и отдаёт строго в начале кадра, при повторе берёт с ленты ———
  const Real = globalThis.WebSocket, b64 = (b) => { const a = new Uint8Array(b); let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode(...a.subarray(i, i + 8192)); return btoa(s); }, un = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
  let inbox = [], sock = null, ready = false;
  const give = (data) => { film.got = (film.got ?? 0) + 1; sock?.onmessage?.({ data }); };
  if (mode === 'record') globalThis.WebSocket = class extends Real {
    constructor(...a) { super(...a); sock = this; let f = null; Object.defineProperty(this, 'onmessage', { get: () => f, set: (g) => { f = g; } }); super.addEventListener('message', (e) => { if (ready) inbox.push(e.data); else { film.tape.net.push([0, b64(e.data)]); give(e.data); } film.heard = (film.heard ?? 0) + 1; }); }
  };
  if (mode === 'replay') globalThis.WebSocket = class {
    readyState = 0; binaryType = 'arraybuffer'; bufferedAmount = 0; onopen = null; onmessage = null; onclose = null;
    constructor() { sock = this; setTimeout(() => { this.readyState = 1; this.onopen?.({}); }); }
    // Приветствие ушло — отвечаем всем, что лежит на ленте до первого кадра, по одному за кадр: так часы сети привыкают к ходу.
    send() { if (this.hi) return; this.hi = true; const first = film.tape.net.filter((m) => m[0] === 0); const go = () => { const m = first.shift(); if (!m) return; give(un(m[1])); if (first.length > 12) go(); else requestAnimationFrame(go); }; go(); }
    close() { this.readyState = 3; }
    static OPEN = 1;
  };

  // ——— кадр ———
  let next = 0; const frozen = new WeakMap();
  /** Переходы и анимации интерфейса идут по тем же часам. */
  const css = (ms) => { for (const a of document.getAnimations()) { let t = frozen.get(a); if (t === undefined) { t = Number(a.currentTime ?? 0) || 0; if (t > 40) t = 0; a.pause(); } t += ms; frozen.set(a, t); const end = Number(a.effect?.getComputedTiming().endTime ?? Infinity); if (t >= end) a.finish(); else a.currentTime = t; } };
  const hero = () => globalThis.karpaty?.game?.hero;
  const KEEP = ['frame', 'x', 'y', 'z', 'yaw', 'pitch', 'vx', 'vz'];
  /** Один кадр игры: сеть → сценарий → игра → звук. */
  film.tick = async () => {
    const h = hero(), t = film.tape, n = film.step; ready = true;
    // Сторож пустого экрана (engine/sight.ts) обновил бы страницу: при записи и промотке мы нарочно не рисуем. Пустые кадры при съёмке ловит film.mjs.
    const eye = globalThis.karpaty?.engine?.sight; if (eye && !eye.film) { eye.film = true; eye.look = () => false; } if (n === 0 && !eye) console.error('кино: не нашёл engine.sight');
    if (mode === 'record') { for (const d of inbox) { t.net.push([n + 1, b64(d)]); give(d); } inbox = []; }
    if (mode === 'replay') { if (!next) next = t.net.findIndex((m) => m[0] > 0); while (next >= 0 && next < t.net.length && t.net[next][0] <= n + 1) give(un(t.net[next++][1])); const was = t.me[n]; if (h && was) for (let i = 0; i < KEEP.length; i++) h[KEEP[i]] = was[i]; }
    if (mode === 'record' && h) t.me.push(KEEP.map((k) => Math.round(h[k] * 1e5) / 1e5));
    if (film.pilot) film.pilot(mode === 'replay' ? t.keys?.[n] : null);
    globalThis.karpatyStep(1); css(1000 / fps); film.step++;
    await film.idle(); await hear(film.step); return film.step;
  };
  film.ticks = async (k) => { for (let i = 0; i < k; i++) await film.tick(); return film.step; };
  /** Промотка: игра идёт, но не рисует. */
  film.blind = (on) => { const r = globalThis.karpaty?.engine?.renderer; if (!r) return; if (on && !r.karpatyDraw) { r.karpatyDraw = r.render; r.render = () => {}; } else if (!on && r.karpatyDraw) { r.render = r.karpatyDraw; r.karpatyDraw = null; } };
})
