// Слова владельца на настоящем сервере, всё вымышлено: node client/src/ui/own.mjs. Файл кладём во временную папку, права 600.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
const tmp = mkdtempSync(join(tmpdir(), 'own-')), exe = join(tmp, 'host'), file = join(tmp, 'personal.json'); let bad = 0; const ok = (n, v, x = '') => { if (!v) bad++; console.log(v ? 'хорошо' : 'ПЛОХО ', n, x); }, A = 'Вигадка-Перша', B = 'Вигадка-Друга';
writeFileSync(file, JSON.stringify({ names: { mustard: A, blue: B }, letter: { text: [], sign: '' }, photos: [], places: {}, radio: [] }), { mode: 0o600 });
const built = spawnSync('go', ['build', '-o', exe, './cmd/karpaty'], { cwd: 'server', encoding: 'utf8' }); if (built.status !== 0) { console.error(built.error ?? built.stderr); process.exit(1); }
const port = await new Promise((r) => { const q = createServer().listen(0, '127.0.0.1', () => { const n = q.address().port; q.close(() => r(n)); }); }), base = `http://127.0.0.1:${port}/`;
const host = spawn(exe, ['-dir', '.', '-addr', `127.0.0.1:${port}`, '-save', join(tmp, 's.json'), '-quiet', '-new'], { env: { ...process.env, KINTSEVA_PERSONAL: file } }); let said = ''; for (const s of [host.stdout, host.stderr]) s.on('data', (d) => { said += d; }); for (let i = 0; i < 100; i++) { if (await fetch(base).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }
const b = await chromium.launch({ channel: 'chromium', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist'] }), log = [];
const ready = (p) => p.waitForFunction(() => globalThis.karpaty?.game?.placed && !globalThis.karpaty.ui.busy, null, { polling: 250, timeout: 60000 });
const enter = async (name, hero) => { const c = await b.newContext({ viewport: { width: 912, height: 420 }, hasTouch: true, isMobile: true }), p = await c.newPage(); p.on('crash', () => console.log('страница упала')); p.on('console', (m) => log.push(m.text())); await p.addInitScript(([n, h]) => { localStorage.setItem('kin.lit', '1'); localStorage.setItem('kin.me', JSON.stringify({ name: n, hero: h })); }, [name, hero]); await p.goto(`${base}index.html?q=low&dpr=1`); await p.waitForSelector('.start.whole .go'); await p.tap('.start .go'); await ready(p); return p; };
const names = async (p) => { await p.tap('.pad-pause'); await p.waitForTimeout(400); const v = await p.textContent('.pause'); await p.tap('.pause .main'); return v; };
b.on('disconnected', () => console.log('браузер закрылся'));
try {
  const [x, y] = await Promise.all([enter('ВВЕДЕНЕ-А', 0), enter('ВВЕДЕНЕ-Б', 1)]); for (const [n, p] of [['первый', x], ['второй', y]]) { const v = await names(p); ok(`${n}: оба названы словами владельца`, v.includes(A) && v.includes(B) && !v.includes('ВВЕДЕНЕ'), v.includes(A)); }
  await x.context().close(); const t0 = Date.now(); await y.reload(); await ready(y); console.log('перезагрузка', Date.now() - t0, 'мс'); const v = await names(y); ok('вернулся после перезагрузки: имена снова на месте', v.includes(A) && v.includes(B), v.includes(A));
  const kept = await y.evaluate(() => JSON.stringify({ ...localStorage })); ok('ни в памяти браузера, ни в журналах имён нет', !kept.includes('Вигадка') && !log.join().includes('Вигадка') && !said.includes('Вигадка'));
} catch (e) { ok('сценарий', false, e.message.split('\n')[0]); }
host.kill(); await Promise.race([b.close(), new Promise((r) => setTimeout(r, 4000))]); console.log(bad ? `не прошло: ${bad}` : 'слова владельца на настоящем сервере: всё прошло'); process.exit(bad ? 1 : 0);
