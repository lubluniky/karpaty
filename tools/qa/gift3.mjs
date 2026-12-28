// Способности со стороны: напарник обеих фигур и тот, кто им притворился, стоя и на бегу, с топором в руке. Раскадровка и числа.
//   node tools/qa/gift3.mjs --who 1 [--kind 0] [--actor navy,mustard,mavka-navy] [--as own] [--break stay]  после vite build; stay — жест не зовём: проверка обязана покраснеть
// --as own — на фигуре самого персонажа (who-<key>), без него на прежней. У Марты (3) заодно бинт на левом запястье.
// Код 1: вещи нет на поясе, нет бинта, не пришла в руку к щелчку, осталась в руке после жеста, прежняя вещь видна вместе с ней, сгиб запястья больше 27°, ноги на бегу встали, ошибка в консоли.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { goto, launch, openFrozen, serve } from './page.mjs';
const args = process.argv.slice(2), flag = (n, d) => { const i = args.indexOf(`--${n}`); return i < 0 ? d : args[i + 1]; }, out = flag('out', 'out'), WHO = flag('who', '1').split(',').map(Number), KIND = Number(flag('kind', '0')), ACT = flag('actor', 'navy,mustard,mavka-navy').split(','), T = flag('t', '0,0.12,0.26,0.5,0.9,1.4').split(',').map(Number), broke = flag('break', ''), OWN = flag('as', '') === 'own', bad = [], told = [];
mkdirSync(`${out}/gift3`, { recursive: true }); const srv = await serve();
const line = async (list, f) => { if (process.platform !== 'darwin') return Promise.all(list.map(f)); for (const x of list) await f(x); }; // на маке по одному: видеокарта и память общие
await line(ACT, async (actor) => {
  const b = await launch(); try { for (const [mode, anim, v] of [['stand', 0, 0], ['run', 2, 4.4]]) for (const who of WHO) {
    const tag = `${actor}-${mode}-${who}`, pt = { page: `sandbox/art.html?actor=${actor}&live=1&still=1&gift=${who}${OWN ? `&as=${who}` : ''}&hold=axe&anim=${anim}&v=${v}&eye=-0.75,1.42,1.75&at=0,1.08,0&fov=46&torch=1` }, p = await openFrozen(b, srv.url, pt, { size: '520x640' }); await goto(p, pt); await p.waitForLoadState('networkidle'); await goto(p, pt, 60);
    const look = (n, act) => p.evaluate(([n, act]) => {
      const a = globalThis.karpaty.body, V = a.root.position.constructor; if (act) a.ability(act[0], act[1]); globalThis.karpatyStep(n); const g = a.socket('gift'), h = a.socket('hand_r'); a.root.updateWorldMatrix(true, true); let bend = 0; const at = (x) => a.root.getObjectByName(x)?.getWorldPosition(new V());
      for (const d of ['l', 'r']) { const e = at(`forearm_${d}`), w = at(`hand_${d}`), m = at(`fingers_${d}`); if (e && w && m) bend = Math.max(bend, Math.round(m.sub(w).angleTo(w.clone().sub(e)) * 57.29578)); }
      return { where: g?.parent?.name ?? '', shown: !!g?.visible && g.children.length > 0, axe: h?.children.some((o) => o.name === 'axe' && o.visible) ?? false, bend, foot: at('foot_l')?.toArray().map((x) => +x.toFixed(3)) };
    }, [n, act]);
    if (who === 3 && !(await p.evaluate(() => { const a = globalThis.karpaty.body; a.wrap?.(true); return a.root.getObjectByName('bandage')?.visible === true; }))) bad.push(`${tag}: нет бинта на запястье`);
    const start = await look(1); if (!start.shown || !/belt|hips/.test(start.where)) bad.push(`${tag}: на поясе вещи нет: ${JSON.stringify(start)}`); const cells = []; let at = 0, feet = new Set();
    for (const [i, t] of T.entries()) {
      const r = await look(Math.max(1, Math.round((t - at) * 60)), i || broke === 'stay' ? null : [who, KIND]); at = t; feet.add(String(r.foot)); await p.screenshot({ path: `${out}/gift3/${tag}-${t}.png`, animations: 'disabled' }); cells.push([`${tag}-${t}.png`, `${tag} ${t} с · ${r.where} · сгиб ${r.bend}°`]); console.log(tag, t, JSON.stringify(r));
      const inHand = r.where === 'socket_hand_r'; if (t > 0.2 && t < 0.95 && !inHand) bad.push(`${tag} ${t}: вещь не в руке (${r.where})`); if (inHand && r.axe) bad.push(`${tag} ${t}: две вещи в одной руке`); if (inHand && t > 0.2 && t < 0.95 && r.bend > 27) bad.push(`${tag} ${t}: сгиб ${r.bend}°`); if (t > 1.3 && (inHand || !r.axe)) bad.push(`${tag} ${t}: после жеста вещь ${r.where}, топор ${r.axe}`);
    }
    if (mode === 'run' && feet.size < T.length - 1) bad.push(`${tag}: ноги встали`); for (const e of new Set(p.errors.filter((x) => !x.endsWith('/stats')))) bad.push(`${tag}: консоль: ${e.slice(0, 200)}`); if (p.missing.size) bad.push(`${tag}: нет файлов ${[...p.missing]}`); told.push(cells); await p.close();
  } } catch (e) { bad.push(`${actor}: ${String(e).split('\n')[0].slice(0, 240)}`); } await b.close();
});
const b = await launch(), p = await b.newPage({ viewport: { width: 300 * T.length, height: 800 } }), f = resolve(out, 'gift3', 'all.html'); writeFileSync(f, `<style>body{margin:0;background:#111;color:#ddd;font:12px system-ui;display:grid;grid-template-columns:repeat(${T.length},1fr);gap:4px}img{width:100%;display:block}</style>${told.sort((a, b) => (a[0][0] < b[0][0] ? -1 : 1)).flat().map(([i, s]) => `<div><img src="${i}">${s}</div>`).join('')}`);
await p.goto(`file://${f}`); await p.screenshot({ path: `${out}/gift3.jpg`, fullPage: true, type: 'jpeg', quality: 86 }); await b.close(); srv.close();
if (bad.length) { console.error(`Беды: ${bad.length}\n${[...new Set(bad)].sort().join('\n')}`); process.exit(1); } console.log('чисто');
