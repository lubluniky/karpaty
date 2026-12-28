// Вещи попутчиков кадр за кадром, часы стоят: node tools/qa/gifts.mjs <сцена> [--who 1] [--mate 2] [--spot wagon] [--size 1194x834] [--q high] [--out out/gifts]
// --gpu — на видеокарте Mini из готового dist, по одному, под общим замком с tools/shot.mjs. Без него рисует процессор: годится для проверок, не для картинки.
// button — кнопка: покой, нажата, половина, готова, «ответь», отказ, левша, клавиши. Заодно считает поломки, код 1, если кнопка ведёт себя не так.
import { launch, openFrozen, serve } from './page.mjs';
import { mkdirSync, rmdirSync } from 'node:fs';
const [scene = 'button', ...rest] = process.argv.slice(2), flag = (n, d) => { const i = rest.indexOf(`--${n}`); return i < 0 ? d : rest[i + 1]; };
const who = +flag('who', 1), mate = +flag('mate', 2), spot = flag('spot', 'wagon'), size = flag('size', '1194x834'), q = flag('q', 'high'), dir = flag('out', 'out/gifts'); mkdirSync(dir, { recursive: true });
const gpu = rest.includes('--gpu'), lock = '/tmp/karpaty-gpu.lock'; let mine = false; process.on('exit', () => { if (mine) rmdirSync(lock); }); for (const k of ['SIGINT', 'SIGTERM']) process.on(k, () => process.exit(130));
if (gpu) for (let i = 0; !mine; i++) { try { mkdirSync(lock); mine = true; } catch { if (i > 120) { console.error('видеокарта занята, замок', lock); process.exit(3); } await new Promise((r) => setTimeout(r, 1000)); } }
const srv = await serve(), b = gpu ? await (await import('playwright-core')).chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }) : await launch(); let bad = 0; const say = (ok, w) => { console.log(ok ? 'да ' : 'НЕТ', w); if (!ok) bad++; };
const page = `sandbox/ability.html?bare=1&who=${who}&mate=${mate}&spot=${spot}&n=${flag('n', 0)}&calm=1&q=${q}`, p = await openFrozen(b, srv.url, { page }, { size, dpr: 1, touch: scene !== 'keys' });
const step = (s) => p.evaluate((n) => globalThis.karpatyStep(n), Math.round(s * 60)), snap = (n) => p.screenshot({ path: `${dir}/${scene}-${who}${mate}-${spot}-${size}-${n}.png`, timeout: 60000 });
const press = (side) => p.evaluate((s) => (s ? globalThis.karpaty.fake.press(1) : globalThis.karpaty.game.ability.tap()), side), pad = () => p.evaluate(() => { const e = document.querySelector('.pad-ability'), r = e.getBoundingClientRect(), c = getComputedStyle(e.querySelector('.full')).clipPath; return { on: getComputedStyle(e).display !== 'none', cls: e.className, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), clip: c, note: document.querySelector('.note.on')?.textContent ?? '', name: e.querySelector('b').textContent }; });
/** Кнопки не налезают друг на друга и целиком на экране. */
const apart = () => p.evaluate(() => { const c = [...document.querySelectorAll('.pad')].filter((e) => getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width).map((e) => { const r = e.getBoundingClientRect(); return { n: e.dataset.act, x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 }; }), out = []; for (let i = 0; i < c.length; i++) { if (c[i].x - c[i].r < 0 || c[i].x + c[i].r > innerWidth || c[i].y - c[i].r < 0 || c[i].y + c[i].r > innerHeight) out.push(`${c[i].n} за краем`); for (let j = 0; j < i; j++) if (Math.hypot(c[i].x - c[j].x, c[i].y - c[j].y) < c[i].r + c[j].r) out.push(`${c[i].n} на ${c[j].n}`); } return out; });
await step(1.5);
if (scene === 'button' || scene === 'keys') {
  let s = await pad(); say(s.on, `кнопка есть: ${JSON.stringify(s)}`); if (scene === 'button') { const a = await apart(); say(!a.length, `кнопки врозь ${a.join(', ')}`); } await snap('1-ready');
  await press(0); await step(1 / 60); s = await pad(); say(/empty/.test(s.cls) && !/ no/.test(s.cls), `нажал, тот же кадр: ${s.clip}`); await step(0.4); await snap('2-pressed');
  await press(0); await step(0.1); s = await pad(); say(/\bno\b/.test(s.cls) && s.note !== '', `рано: ${s.cls}, «${s.note}»`); await snap('3-denied');
  const cool = await p.evaluate(() => globalThis.karpaty.net.state.self.coolMax / 10); await step(cool * 0.4); s = await pad(); say(/empty/.test(s.cls), `набирается: ${s.clip}`); await snap('4-half');
  await step(cool * 0.6 - 0.3); s = await pad(); say(!/empty/.test(s.cls) && /ready/.test(s.cls), `готова: ${s.cls}`); await snap('5-again');
  await press(1); await step(0.3); s = await pad(); say(/asks/.test(s.cls), `второй нажал: ${s.cls}`); await p.waitForTimeout(400); await snap('6-answer'); await step(5); s = await pad(); say(!/asks/.test(s.cls), `окно закрылось: ${s.cls}`);
  await p.evaluate(() => { for (const m of globalThis.karpaty.net.state.mates) m.who = 0; }); await step(0.1); // без письма mates: на него помощник входа выбрал бы снова
  s = await pad(); say(!s.on, 'не выбран: кнопки нет');
  if (scene === 'button') { await p.evaluate((w) => { globalThis.karpaty.fake.choose(w[0], w[1]); document.getElementById('ui').classList.add('lefty'); }, [who, mate]); await step(0.2); const a = await apart(); s = await pad(); say(s.x < 100 && !a.length, `левша: x ${s.x} ${a.join(', ')}`); await snap('7-lefty'); }
}
for (const e of p.errors) say(false, `консоль: ${e}`); await b.close(); srv.close(); process.exit(bad ? 1 : 0);
