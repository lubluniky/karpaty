// Выбор персонажа, когда всё идёт не по порядку: обновили страницу посреди выбора и в мире, второй пришёл, когда первый уже едет.
//   node tools/qa/comeback.mjs --build main [--only место|обновил|поздний] [--out папка]      снимки по шагам, код 1 — если что-то не так
// Гонку двоих за одного человека проверяет client/src/ui/choose-stand.mjs.
import { Stand, sleep } from './stand.mjs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
const args = process.argv.slice(2), arg = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; }, build = arg('build', 'main'), out = resolve(arg('out', join(homedir(), 'ensemble-work/karpaty.shots/check', build, 'возврат')));
const bad = [], need = (ok, what) => { console.log(`${ok ? 'да ' : 'НЕТ'} ${what}`); if (!ok) bad.push(what); return ok; };
const tools = (s) => ({ zone: (i, id) => s.tap(i, '.cz-zone', id - 1).then(() => s.wait(500)), go: (i) => s.tap(i, '.cz-deeds .go').then(() => s.wait(500)), who: async () => (await s.facts()).map((f) => f?.who ?? 0), until: async (f, sec = 8) => { for (let k = 0; k < sec * 20; k++) { if (f(await s.facts())) return true; await s.tick(); } return false; }, choosing: (i) => s.spot(i, '.choose') });
const parts = {
  место: async () => { // стенд сам: оба на 13 и нажали разом, потом игрок обновляет страницу кнопкой игры. Про игру то же самое отвечает place13.mjs
    const s = await Stand.open({ build, dir: join(out, 'место'), log: join(out, 'место/own'), pace: 0 }), t = tools(s);
    try {
      for (const i of [0, 1]) { await s.tap(i, '.tk-name'); await s.pages[i].keyboard.type(['Перший', 'Друга'][i]); } const both = async (css) => { const at = await Promise.all([0, 1].map((i) => s.spot(i, css))); await s.play(at.map((a) => (a ? [['tap', ...a], ['wait', 100]] : []))); await s.wait(300); };
      await both('form button.go'); await both('.brightbar button.go'); const t0 = s.ticks; need(await s.settle(60000), `загрузка кончилась за ${((s.ticks - t0) / 20).toFixed(0)} с`); await s.wait(500); await s.shot('1-оба'); const f = await s.facts(); need(f.every((x) => x.link === 'open'), `связь у обоих есть (${f.map((x) => x.link)})`); need(await t.choosing(0) && await t.choosing(1), 'оба на выборе');
      await s.pages[1].evaluate(() => { globalThis.stand.soon(() => location.reload()); }); await s.wait(1500); need(await s.settle(60000), 'страница обновилась сама, стенд жив'); await s.wait(1000); await s.shot('2-обновил-сам'); need((await s.facts())[1].link === 'open' && await t.choosing(1), 'и второй снова на выборе');
    } finally { bad.push(...s.bad, ...new Set(s.errors)); await s.close(); }
  },
  обновил: async () => {
    const s = await Stand.open({ build, dir: join(out, 'обновил'), log: join(out, 'обновил/own'), pace: 0 }), t = tools(s);
    try {
      await s.board(); await s.wait(1000); await t.zone(0, 2); await t.go(0); await t.zone(1, 3); await s.shot('1-до'); need((await t.who())[0] === 2, 'первый взял второго персонажа');
      await s.reload(1, 1500); await s.settle(); await s.wait(1500); await sleep(500); await s.shot('2-второй-обновил'); need(await t.choosing(1), 'после обновления второй снова на выборе, а не на билете'); need((await t.who())[0] === 2, 'выбор первого не пропал');
      await t.zone(1, 2); need(!(await s.spot(1, '.cz-deeds .go')), 'занятого после обновления взять нельзя'); await s.shot('3-занят');
      await s.reload(0, 1500); await s.settle(); await s.wait(1500); await sleep(500); await s.shot('4-первый-обновил'); const w = await t.who(); console.log(`    у взявшего после обновления: ${w[0] || 'никого, выбирает заново'}`); need(await t.choosing(0), 'взявший после обновления тоже на выборе');
      if (!w[0]) { await t.zone(0, 2); await t.go(0); } await t.zone(1, 3); await t.go(1); need(await t.until((f) => f.every((x) => x.who && !x.eye)), 'после двух обновлений пара всё равно поехала'); await s.wait(1800); await s.settle(); await s.wait(3000); await s.shot('5-мир'); need((await t.who()).join() === '2,3', `в мире едут 2 и 3 (${await t.who()})`);
      const was = (await s.facts())[1].at; await s.reload(1, 1500); await s.settle(); await s.wait(1500); await s.shot('6-обновил-в-мире'); const f = (await s.facts())[1]; need(!(await t.choosing(1)) && f.who === 3 && f.placed, 'в мире обновление страницы возвращает тем же персонажем, без выбора'); need(Math.hypot(...[1, 2, 3].map((k) => f.at[k] - was[k])) < 0.5, 'и на то же место');
    } finally { if (s.missing.size) console.log(`    нет в сборке, стоит заглушка: ${[...s.missing].join(', ')}`); bad.push(...s.bad, ...new Set(s.errors)); await s.close(); }
  },
  поздний: async () => {
    const s = await Stand.open({ build, dir: join(out, 'поздний'), log: join(out, 'поздний/own'), pace: 0, late: true }), t = tools(s);
    try {
      await s.board(['Перший', 'Друга'], null, [0]); await s.wait(1000); await s.shot('1-один'); await t.zone(0, 1); await t.go(0); await s.shot('2-взял-один'); if (await s.spot(0, '.cz-deeds .go')) await t.go(0); need(await t.until((f) => f[0].who === 1 && !f[0].eye), 'один может поехать без второго'); await s.wait(1800); await s.settle(); await s.wait(4000); await s.shot('3-едет-один'); need(!(await s.facts())[0].paused, 'один едет, мир идёт');
      await s.join(); await s.board(['Перший', 'Друга'], null, [1]); await s.wait(1500); await sleep(500); await s.shot('4-второй-выбирает'); need(await t.choosing(1), 'опоздавший попал на выбор'); need(!(await t.choosing(0)), 'первого не вернуло на выбор');
      const a = (await s.facts())[0]; await s.wait(2000); const b = (await s.facts())[0]; need(a.paused && b.paused && a.t === b.t, 'пока второй выбирает, мир стоит');
      await t.zone(1, 1); need(!(await s.spot(1, '.cz-deeds .go')), 'опоздавший не может взять того, кто уже едет'); await s.shot('5-занят'); await t.zone(1, 4); await t.go(1); if (await s.spot(1, '.cz-deeds .go')) await t.go(1);
      need(await t.until((f) => f[1].who === 4 && !f[1].eye), 'опоздавший взял свободного и поехал'); await s.wait(1800); await s.settle(); await s.wait(3000); await s.shot('6-вдвоём'); const c = (await s.facts()); need(!c[0].paused, 'мир снова идёт'); need(c.map((f) => f.who).join() === '1,4', `в мире едут 1 и 4 (${c.map((f) => f.who)})`);
    } finally { if (s.missing.size) console.log(`    нет в сборке, стоит заглушка: ${[...s.missing].join(', ')}`); bad.push(...s.bad, ...new Set(s.errors)); await s.close(); }
  },
};
for (const [n, f] of Object.entries(parts)) if (!arg('only') || arg('only') === n) { console.log(`— ${n}`); try { await f(); } catch (e) { need(false, `${n}: ${e.message.split('\n')[0]}`); } }
if (bad.length) console.log(`ПЛОХО: ${bad.length}\n${bad.map((b) => `  ${b.slice(0, 300)}`).join('\n')}`); console.log(out); process.exit(bad.length ? 1 : 0);
