// Последняя глава и беды: обновили страницу, пропала сеть, потерялась видеокарта. Две настоящие страницы, настоящие часы (pair.mjs так не умеет: там время ведёт проход).
//   tools/qa/gpu.sh имя --run 'cd server && CGO_ENABLED=0 go build -o ../karpaty ./cmd/karpaty && cd .. && node tools/qa/back5.mjs --saves tools/qa/tmp5 [--part …]'
// Сохранения check, half и dawn пишет `CH5_SAVES=папка go test -run Ch5ForTwo ./internal/rules`. Каждая часть — свой хост. Код 1, если хоть одна не прошла. Личный файл хосту не даём.
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './page.mjs';
import { Proxy } from '../net/proxy.ts';
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; }, saves = arg('saves', 'tools/qa/tmp5'), only = arg('part', '').split(',').filter(Boolean), out = 'out/back5'; mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, ms = 15000) => { for (const e = Date.now() + ms; Date.now() < e; await sleep(60)) { const v = await f(); if (v) return v; } return null; }, dir = mkdtempSync(join(tmpdir(), 'back5-')), b = await launch();
const INIT = () => { try { localStorage.setItem('kin.lit', '1'); } catch { /* закрыто */ } const w = (globalThis.q5 = { heard: [], dawn: [], vira: [] }); const t = setInterval(() => { const n = globalThis.karpaty?.net; if (!n) return; clearInterval(t); n.on('event', (e) => { if (e.key) w.heard.push(e.key); }); setInterval(() => { for (const e of n.state.entities.values()) { const l = w[e.typeName]; if (l && l.at(-1) !== e.state) l.push(e.state); } }, 50); }, 5); };
class Rig {
  constructor(save) { this.save = join(dir, `${Math.random()}.json`); copyFileSync(join(saves, `${save}.json`), this.save); this.bad = []; }
  async start() {
    let log = ''; this.p = spawn('./karpaty', ['-dir', '.', '-addr', '127.0.0.1:0', '-save', this.save, '-quiet', '-seed', '7', '-personal', ''], { stdio: ['ignore', 'ignore', 'pipe'] }); this.p.stderr.on('data', (x) => { log += x; });
    const port = Number((await until(() => log.match(/http:\/\/127\.0\.0\.1:(\d+)/)))?.[1]); if (!port) throw new Error(`хост не встал: ${log.slice(-200)}`); this.px = new Proxy(port); await this.px.listen(); this.ports = [this.px.port, port];
    [this.a, this.b] = await Promise.all([this.page(0), this.page(1)]); await Promise.all([this.in(this.a), this.in(this.b)]); return this;
  }
  async page(i) { const c = await b.newContext(i ? { viewport: { width: 912, height: 420 }, hasTouch: true, isMobile: true } : { viewport: { width: 1194, height: 834 } }); await c.addInitScript(INIT); const p = await c.newPage(); p.on('pageerror', (e) => this.bad.push(`${'АБ'[i]}: ${e.message.slice(0, 160)}`)); p.setDefaultNavigationTimeout(60000); await p.goto(`http://127.0.0.1:${this.ports[i]}/index.html?auto=1&hero=${i}&name=${'ab'[i]}&q=low&dpr=1`); return p; }
  async in(p) { if (!(await until(() => p.evaluate(() => !!globalThis.karpaty?.game?.placed && globalThis.karpaty.net.state.link === 'open').catch(() => false), 60000))) throw new Error('страница не вошла'); }
  async stop() { await Promise.all([this.a, this.b].map((p) => p?.context().close().catch(() => {}))); this.px?.close(); this.p.kill('SIGKILL'); }
}
const st = (p, n) => p.evaluate((n) => { for (const e of globalThis.karpaty.net.state.entities.values()) if (e.typeName === n) return e.state; return -1; }, n), ears = (p) => p.evaluate(() => globalThis.q5), times = (l, k) => l.filter((x) => x === k).length, twice = (l) => [...new Set(l.filter((k) => k.startsWith('scene.') || k === 'clack'))].filter((k) => times(l, k) > 1);
const lum = (p) => p.evaluate(() => { const e = globalThis.karpaty.engine, c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'); e.frame(1 / 60); g.drawImage(e.renderer.domElement, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] + d[i + 1] + d[i + 2]; return n / 3072; });
/** Рассвет только прибывает. */
const down = (l) => { for (let i = 1; i < l.length; i++) if (l[i] < l[i - 1]) return `${l[i - 1]} → ${l[i]}`; return ''; };
/** Беда с первой страницей; отдаёт, что страница слышала до неё: после обновления список чистый. */
const woes = {
  'обновление': async (r) => { const was = await ears(r.a); await r.a.reload(); await r.in(r.a); return was; },
  'сеть': async (r) => { r.px.dead = true; await sleep(9000); const text = await r.a.evaluate(() => document.querySelector('.link')?.textContent.trim() ?? ''); console.log(`   у пропавшего на экране «${text}»`); r.px.revive(); await until(() => r.a.evaluate(() => globalThis.karpaty.net.state.link === 'open'), 15000); return { heard: [], dawn: [] }; },
  'видеокарта': async (r) => { await r.a.evaluate(() => { const e = globalThis.karpaty.engine.renderer.getContext().getExtension('WEBGL_lose_context'); e.loseContext(); setTimeout(() => e.restoreContext(), 1500); }); await sleep(3000); await until(() => r.a.evaluate(() => !!globalThis.karpaty?.game?.placed && !globalThis.karpaty.engine.renderer.getContext().isContextLost()).catch(() => false), 40000); return { heard: [], dawn: [] }; },
};
/** save, когда случается, чем кончается, что обязано прозвучать у второй ровно раз. */
const scenes = {
  check: { when: async () => sleep(1500), end: async () => { await sleep(3000); return true; }, check: async (r) => ((await st(r.a, 'controller')) & 256 ? 'дверь открылась одному' : '') },
  half: { when: async () => sleep(1200), end: (r) => until(async () => (await st(r.b, 'vira')) & 8 && (await ears(r.b)).heard.includes('scene.ch5.tea.1'), 40000), once: ['scene.ch5.tea.1'] },
  tea: { save: 'half', when: (r) => until(async () => (await ears(r.b)).heard.includes('scene.ch5.tea.1'), 40000), end: (r) => until(async () => r.b.evaluate(() => globalThis.karpaty.net.state.quests.some((q) => q.id === 'ch5.home')), 60000), once: ['scene.ch5.tea.1'] },
  dawn: { when: (r) => until(async () => (await st(r.b, 'dawn')) >= 20, 40000), end: (r) => until(async () => (await st(r.b, 'dawn')) >= 100, 80000), once: ['scene.ch5.dawn.1', 'scene.ch5.dawn.2', 'scene.ch5.dawn.3', 'scene.ch5.dawn.4'] },
};
let bad = 0; const jobs = []; for (const s of Object.keys(scenes)) for (const w of Object.keys(woes)) if (!only.length || only.includes(`${s}-${w}`) || only.includes(s)) jobs.push([s, w]);
if (process.argv.includes('--look')) { const r = await new Rig('check').start(); const v = JSON.parse(await r.a.evaluate(() => { const g = globalThis.karpaty, h = g.game.hero; return JSON.stringify({ глаза: g.game.eyes.pos.y, ноги: h.at.y, вещи: g.game.beings.list.filter((v) => /5$|wall|vira|contr|loner/.test(v.name)).map((v) => [v.name, +v.y.toFixed(2), +v.e.wy.toFixed(2), +v.e.y.toFixed(2)]) }); })); const off = v.вещи.filter((q) => Math.abs(q[1] - q[2]) > 0.1); console.log(JSON.stringify(v)); if (off.length) { bad++; console.log(`НЕТ высота вещи и высота её места расходятся: ${off.map((q) => q[0]).join()}`); } await r.stop(); }
for (const [s, w] of jobs) {
  const t0 = Date.now(), c = scenes[s], no = []; let r;
  try {
    r = await new Rig(c.save ?? s).start(); if (!(await c.when(r))) if (c.when.length) no.push('сцена не началась'); const was = await woes[w](r); await sleep(900); await r.a.screenshot({ path: `${out}/${s}-${w}.jpg`, quality: 85 }); const l = await lum(r.a); if (!(l > 1)) no.push(`кадр чёрный (${l.toFixed(1)})`);
    if (!(await c.end(r))) no.push('сцена не дошла до конца'); const a = await ears(r.a), o = await ears(r.b), more = await c.check?.(r); if (more) no.push(more);
    const d2 = twice(o.heard); if (d2.length) no.push(`вторая слышала дважды: ${d2.join()}`); const d1 = twice([...a.heard]); if (d1.length) no.push(`вернувшийся слышал дважды: ${d1.join()}`);
    for (const k of c.once ?? []) { if (!times(o.heard, k)) no.push(`вторая не слышала ${k}`); if (!times([...was.heard, ...a.heard], k)) no.push(`вернувшийся не слышал ${k}`); }
    for (const [n, x] of [['вернувшийся', a], ['вторая', o]]) { const z = down(x.dawn); if (z) no.push(`${n}: рассвет откатился ${z}`); } if (r.bad.length) no.push(`ошибки: ${[...new Set(r.bad)].slice(0, 3).join(' | ')}`);
    const again = was.heard.filter((k) => /^scene|clack/.test(k) && a.heard.includes(k)); if (again.length) console.log(`   повторено вернувшемуся: ${again.join()}`);
  } catch (e) { no.push(String(e.message).slice(0, 300)); }
  await r?.stop().catch(() => {}); if (no.length) bad++; console.log(`${no.length ? 'НЕТ' : 'да '} ${s}, ${w}: ${no.join('; ') || 'сцена дошла до конца'} (${Math.round((Date.now() - t0) / 1000)} с)`);
}
await b.close(); process.exit(bad ? 1 : 0);
