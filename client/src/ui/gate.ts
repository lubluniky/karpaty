/** Всё, что закрывает игру само: загрузка, обрыв связи, отказ, поворот телефона, оба упали. */
import { again as reopen } from '../net/again.ts';
import type { Net } from '../net/types.ts';
import { Kind, What } from '../net/proto.gen.ts';
import { el, Flag, Num, svg, Txt } from './dom.ts';
import { Fate } from './fate.ts';
import { icon } from './icons.ts';
import { onLang, t } from './i18n.ts';
import { BUTTON, NOBODY, Stuck } from './stuck.ts';
import { nameOf } from './who.ts';

export const DOWN = 2; // state героя, server/internal/rules: heroDown
const STOPS = 5, RULES = 6;
export interface Gate { /** Игру сейчас не видно или она не слушает. */ readonly closed: boolean; /** 1 — оба упали, темно; 2 — очнулись, темнота уходит. */ readonly dark: number; start(): void; loading(part: number, key?: string): void; blind(k: 0 | 1 | 2): void; /** Ночь началась снова не потому, что упали: сразу темно, и сказано почему. */ lost(key: string): void; update(dt: number): void; dispose(): void }
export function createGate(parent: Element, net: Net, progress: (p: number) => void, back: () => void, menu: () => boolean): Gate {
  // загрузка: чёрный экран и линия, по которой едет огонёк. Страница в это время занята разбором моделей и сборкой шейдеров,
  // поэтому всё, что движется, — CSS на transform и opacity: его ведёт браузер сам, без скрипта.
  const load = el('section', 'load', parent); load.hidden = true; load.dataset.ui = '';
  const name = new Txt(el('h2', '', load)), time = new Txt(el('span', 'load-time', load)), way = el('div', 'way', load), done = el('i', 'way-done', way), lamp = el('i', 'way-lamp', way), stops = Array.from({ length: STOPS }, () => new Flag(el('b', '', way), 'been'));
  const what = new Txt(el('p', 'load-what', load)), rule = new Txt(el('p', 'load-rule', load)), again = el('button', 'go', load), againT = new Txt(el('span', '', again)); again.type = 'button'; again.hidden = true; again.onclick = () => { reopen('hand'); };
  const run = el('i', 'way-run', way), pct = new Txt(el('b', 'load-n', load)), long = new Txt(el('p', 'load-long', load)); void run;
  /** Где кончается каждый кусок загрузки: до него огонёк доползает сам, не дожидаясь вестей. */
  const LEGS = [0.15, 0.5, 0.8, 1]; let rolled = -1, tick = 0;
  const put = (p: number, sec: number) => { for (const i of [done, lamp]) i.style.transitionDuration = `${sec}s`; way.style.setProperty('--p', p.toFixed(3)); };
  const real = () => { const m = /^matrix\(([^,]+)/.exec(getComputedStyle(done).transform); return m ? Number(m[1]) : 0; };
  const count = () => { const p = real(); pct.set(`${Math.round(p * 100)} %`); stops.forEach((s, i) => s.set(p >= (i + 1) / STOPS - 0.005)); };
  /** Полоса показана на p: дальше ползёт почти до конца куска, всё медленнее. */
  const roll = (p: number, stand: boolean) => {
    if (p === rolled) return; if (p < rolled || rolled < 0 || stand) { put(p, 0); void done.offsetWidth; } rolled = p;
    if (!stand) put(p + ((LEGS.find((q) => q > p) ?? 1) - p) * 0.9, p < 0.8 ? 9 : p < 1 ? 25 : 0.6); count();
  };
  // связь: узкая полоса со шкалой приёмника, мир под ней замер
  const link = el('section', 'link', parent); link.hidden = true; link.dataset.ui = ''; const box = el('div', 'link-box', link); box.append(svg(`<svg class="dial" viewBox="0 0 300 34" aria-hidden="true"><path d="${Array.from({ length: 31 }, (_, i) => `M${i * 10} ${i % 5 ? 22 : 13}V32`).join('')}"/><path class="needle" d="M0 4V34"/></svg>`));
  const lT = new Txt(el('h2', '', box)), lP = new Txt(el('p', '', box)), lB = el('button', 'go', box), lBT = new Txt(el('span', '', lB)); lB.type = 'button';
  // поворот: решает CSS, здесь только слова
  const turn = el('section', 'turn', parent); turn.dataset.ui = ''; turn.append(icon('rotate')); const tT = new Txt(el('p', '', turn)), tall = matchMedia('(orientation:portrait) and (pointer:coarse) and (max-width:700px)');
  // оба упали: темнеет, репродуктор объявляет конечную, потом снова 03:33
  const end = el('section', 'end', parent); end.hidden = true; const eT = new Txt(el('h2', '', end)), eP = new Txt(el('p', '', end)), eC = new Txt(el('b', '', end)), eS = new Txt(el('small', '', end)), eW = new Txt(el('em', '', end)), fate = new Fate(), fSay = new Flag(end, 'say'), fClock = new Flag(end, 'clock'), vEnd = new Num(end, 'opacity', 0.02);

  let started = false, part = 0, key = '', lost = 0, seen = false, wipe = 0, hold = 0, ruleN = Math.floor(Math.random() * RULES), ruleT = 0, linkKey = '', dark: 0 | 1 | 2 = 0, stood = 0, why = ''; const stuck = new Stuck();
  const other = () => { const s = net.state; return s.mates.find((m) => m.id !== s.me); };
  /** Второй ещё решает, кем ехать: мир ждёт его. */
  const picks = () => { const o = other(); return !!o?.online && (!o.who || o.eye > 0); };
  const failed = () => key === 'ui.loading.failed', here = () => net.state.link !== 'connecting' && net.state.entities.has(net.state.me);
  const showLoad = () => {
    load.classList.toggle('gl', dark > 0); const on = failed() || (started && net.state.link !== 'refused' && (dark > 0 || part < 1 || (!seen && !here()))); if (load.hidden === on) load.hidden = !on; if (!on) { if (started && here()) seen = true; stuck.at(false); rolled = -1; clearInterval(tick); tick = 0; return; }
    const wait = stuck.at(started && !failed() && !dark && part >= 1);
    const c = Math.max(1, net.state.chapter || 1); name.set(t(`chapter.${c}`)); const tm = t(`chapter.${c}.time`); time.set(tm.startsWith('chapter.') ? '03:33' : tm); load.classList.toggle('stuck', failed() || dark > 0); load.classList.toggle('ready', part >= 1); long.set(t('ui.long')); roll(failed() ? 0.4 : part, failed() || dark > 0); tick ||= window.setInterval(count, 120);
    what.set(t(failed() ? key : dark ? 'ui.loading.gl' : part < 1 ? 'ui.loading.world' : wait > NOBODY ? 'ui.loading.nobody' : 'ui.loading.link')); const press = failed() || dark > 1 || wait > BUTTON; rule.set(failed() || wait > BUTTON ? '' : t(`ui.rule.${ruleN + 1}`)); /* кнопка встаёт на место правила */ againT.set(t('ui.reload')); if (again.hidden === press) again.hidden = !press;
  };
  const showLink = () => {
    const s = net.state, no = s.link === 'refused', still = !no && lost <= 0.8 && stood > 0.5, on = no || still || (seen && lost > 0.8); if (link.hidden === on) link.hidden = !on; if (!on) return;
    const why = no ? (['version', 'hero_taken', 'replaced'].includes(s.reason) ? s.reason : 'other') : still ? (picks() ? 'picks' : 'still') : lost > 15 ? 'long' : 'lost'; if (why === linkKey) return; linkKey = why; const name = still ? nameOf(other()!) : '';
    link.className = no ? 'link no' : 'link'; lT.set(t(`ui.link.${why}`, { name })); lP.set(t(`ui.link.${why}.more`, { name })); lB.hidden = why === 'lost' || still; lBT.set(t(why === 'hero_taken' ? 'ui.link.swap' : why === 'replaced' ? 'ui.link.here' : 'ui.reload'));
  };
  lB.onclick = () => { if (linkKey === 'hero_taken') back(); reopen('hand'); };
  const showEnd = (dt: number) => {
    const s = net.state, me = s.entities.get(s.me); let all = seen && s.link === 'open' && !!me && (me.state & DOWN) !== 0;
    if (all) for (let i = 0; i < s.mates.length; i++) { const m = s.mates[i]!; if (m.id === s.me) continue; if (!m.online) { if (m.name) { all = false; break; } continue; } /* пропал, а не упал: хост поражения не засчитает, лежачий встанет сам */ const e = s.entities.get(m.id); if (e && (e.state & DOWN) === 0) { all = false; break; } }
    if (all) { if (!why || !fSay.on) { why = fate.key; eW.set(t(why)); } wipe = Math.min(1, wipe + dt / 3); hold = 3.6; } else if (hold > 0 && wipe > 0.5) { wipe = Math.min(1, wipe + dt * 3); hold -= dt; } else if (wipe > 0) wipe = Math.max(0, wipe - dt / 1.8); else { why = ''; return; }
    const on = wipe > 0; if (end.hidden === on) end.hidden = !on; vEnd.set(wipe * wipe * (3 - 2 * wipe)); fSay.set(all && wipe > 0.45); fClock.set(!all && hold > 0);
  };
  const words = () => { tT.set(t('ui.turn')); eT.set(t('ui.end')); eP.set(t('ui.end.more')); eC.set('03:33'); eS.set(t('ui.end.kept')); if (why) eW.set(t(why)); linkKey = ''; showLoad(); showLink(); };
  words(); const offs = [onLang(words), net.on('event', (e) => {
    const s = net.state; if (e.what === What.hit) { const v = s.entities.get(e.dst), by = s.entities.get(e.src); if (v?.kind === Kind.player && by?.kind === Kind.monster) fate.struck(by.typeName, e.dst === s.me && s.self.warmth <= 0); } else if (e.what === What.revive) fate.up();
  }), net.on('link', () => { if (net.state.link === 'open') lost = 0; linkKey = ''; showLoad(); showLink(); })];
  return {
    get closed() { return !load.hidden || !link.hidden || tall.matches; },
    get dark() { return wipe <= 0 ? 0 : fClock.on || hold <= 0 ? 2 : fSay.on || wipe > 0.45 ? 1 : 0; },
    start() { started = true; showLoad(); showLink(); },
    loading(p, k) { part = p; key = k ?? ''; progress(p); showLoad(); },
    blind(k) { dark = k; showLoad(); },
    lost(k) { why = k; eW.set(t(k)); wipe = 1; hold = 4; },
    update(dt) {
      // Мир стоит, а мы на месте и не в меню: у напарника пропала картинка. Полсекунды запаса — наше собственное меню, закрытое только что.
      stood = seen && !dark && net.state.link === 'open' && net.state.world.paused && !menu() && other() ? stood + dt : 0;
      if (started && !load.hidden) { if ((ruleT += dt) > 6) { ruleT = 0; ruleN = (ruleN + 1) % RULES; } }
      if (started && (!seen || !load.hidden)) showLoad();
      const l = net.state.link; if (l === 'lost' || (seen && l === 'connecting')) { lost += dt; showLink(); } else if (!link.hidden || stood > 0.5) showLink();
      showEnd(dt);
    },
    dispose() { clearInterval(tick); for (const f of offs) f(); load.remove(); link.remove(); turn.remove(); end.remove(); },
  };
}
