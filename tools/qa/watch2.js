// Сторож главы 2: раз в секунду игры сверяет то, что видит человек, с тем, что говорит сервер. Страницу ему даёт pair.mjs --chapter 2.
// watch() отдаёт беды и то, что успел проверить; чего из MUST ни разу не было, того проход не доказал.
globalThis.watchMust = ['ворота держат', 'ворота пускают', 'полотно поднято', 'лебёдка без рукояти', 'лебёдка с рукоятью', 'Мавка', 'лом вскрыт'];
globalThis.watch = () => {
  const g = globalThis.karpaty.game, w = g.world, s = globalThis.karpaty.net.state, bad = [], ok = [], by = (n) => g.beings.list.find((v) => v.name === n), part = (v, n) => { let q = null; v.root.traverse((o) => { if (o.name === n) q = o; }); return q; };
  const gate = by('gate'), winch = by('winch'), sham = by('mavka'), mem = (globalThis.watchMem ??= { y: null, still: 0, was: -1 });
  if (gate) {
    const k = gate.e.state >> 8, o = { x: gate.x, z: gate.z - 1.5 }; for (let i = 0; i < 30; i++) w.slide(o.x, o.z, 0, 0.1, 0.3, o); // идём сквозь створ шагами по 10 см
    const through = o.z > gate.z + 0.5; if (through !== k >= 100) bad.push(`ворота на ${k} %: ${through ? 'проходимы' : 'держат'}`); ok.push(through ? 'ворота пускают' : 'ворота держат');
    const m = part(gate, 'mv.gate'); mem.still = k === mem.was ? mem.still + 1 : 0; mem.was = k; if (m && k === 0) mem.y ??= m.position.y;
    if (m && mem.y !== null && mem.still > 2) { const up = m.position.y - mem.y; if (Math.abs(up - 4.35 * k / 100) > 0.1) bad.push(`полотно на ${up.toFixed(2)} м при ходе ${k} %`); else if (k >= 100) ok.push('полотно поднято'); }
  }
  if (winch) { const m = part(winch, 'mv.crank'), fit = (winch.e.state & 1) === 1; if (m) { if (m.visible !== fit) bad.push(`рукоять лебёдки ${m.visible ? 'видна' : 'скрыта'}, а у сервера ${fit ? 'стоит' : 'её нет'}`); ok.push(fit ? 'лебёдка с рукоятью' : 'лебёдка без рукояти'); } }
  if (sham) {
    if (!sham.partner) bad.push('Мавка нарисована не напарником'); if (g.beings.mate === sham) bad.push('игра приняла Мавку за напарника'); if (g.reach.deed === 'attack' && g.reach.seen === sham) bad.push('на Мавку предлагают напасть');
    const l = document.querySelector('#ui .mate'), down = g.beings.mate && (g.beings.mate.e.state & 2) !== 0; if (l && !down && l.checkVisibility({ opacityProperty: true, visibilityProperty: true })) bad.push('подпись напарника выдаёт Мавку'); ok.push('Мавка');
  }
  for (const q of g.wares.list) if ((s.objects.get(q.i)?.state ?? 0) > 0) { let whole = false, broken = false; q.v.root.traverse((o) => { if (o.name.startsWith('whole')) whole ||= o.visible; if (o.name.startsWith('broken')) broken ||= o.visible; }); if (whole || !broken) bad.push(`вскрытое ${q.i} стоит целым`); ok.push('лом вскрыт'); }
  return { bad, ok };
};
