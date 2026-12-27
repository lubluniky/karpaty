/** Имена, которыми звук зовёт игра, → что звучит на самом деле: [звук банка, громкость, задержка с]. */
export type Layer = [id: string, gain: number, delay?: number];
/** Когда натягивается каждая сцепка, секунды от трогания: за паровозом, между вагонами, хвост. По ним же игра дёргает вагоны (game/jerk.ts). */
export const WAVE: readonly number[] = [0.05, 0.31, 0.57];
export const NAMES: Record<string, Layer[]> = {
  step_wood: [['step.wood', 1]], step_gravel: [['step.gravel', 1]], step_forest: [['step.forest', 1]], step_roof: [['step.iron', 1]], step_snow: [['step.snow', 1]],
  ladder: [['step.iron', 0.8], ['cloth.move', 0.7, 0.05]], climb: [['step.iron', 0.9], ['cloth.move', 0.8, 0.06], ['step.iron', 0.7, 0.34]],
  hop: [['cloth.move', 1], ['breath.push', 0.5, 0.02]], fall: [['body.fall', 1], ['cloth.move', 0.7, 0.04]],
  click: [['light.click', 1]], swing: [['axe.swing', 1], ['cloth.move', 0.5]], chop: [['axe.wood', 1]], pry: [['wood.pry', 1]], pick: [['hand.pick', 1]],
  stoke: [['fire.door', 0.8], ['wood.log', 0.9, 0.28], ['fire.flare', 0.8, 0.42]],
  throttle: [['cab.lever', 1]], brake: [['cab.lever', 0.8], ['steam.burst', 0.35, 0.12]], door: [['door.slide', 1]],
  whistle: [['loco.whistle', 1]], radio: [['radio.click', 1]],
  hurt: [['breath.hurt', 1], ['body.hit', 0.6]], down: [['body.fall', 1], ['breath.down', 0.9, 0.1]], heal: [['cloth.wrap', 1]], revive: [['breath.gasp', 1]],
  hit: [['axe.body', 1]], wood_hit: [['wood.hit', 1]], wood_break: [['wood.break', 1]], glass_hit: [['glass.hit', 1]], glass_break: [['glass.break', 1]],
  passenger_die: [['ghost.out', 1], ['cloth.drop', 0.8, 0.12]], whisper: [['ghost.whisper', 1]], scream: [['ghost.out', 1.3]],
  craft: [['wood.pry', 0.5], ['build.hammer', 0.8, 0.25]], build: [['build.hammer', 1]], nail: [['nail.shot', 1]], throw: [['axe.swing', 0.8]],
  window_knock: [['window.knock', 1]], roof_palm: [['roof.palm', 1]], roof_nails: [['roof.nails', 1]],
  steam: [['steam.burst', 1]], bang: [['metal.bang', 0.7], ['roof.palm', 1]], flicker: [['lamp.flicker', 1]], trap: [['trap.snap', 1]], ice_glass: [['ice.glass', 1]],
  door_knock: [['door.knock', 1]], knock_three: [['knock.three', 1]], saw: [['saw', 1]], tree_fall: [['tree.fall', 1]], trunk: [['wood.break', 1], ['body.fall', 1, 0.3], ['wood.log', 1, 0.42], ['wood.log', 0.7, 0.66]],
  suitcase: [['suitcase', 1]], clock_tick: [['clock.tick', 1]], pole_waltz: [['pole.waltz', 1]], glass_breath: [['breath.glass', 1]], ticket: [['paper', 1], ['hand.pick', 0.4]], roof_step: [['step.iron', 0.9], ['roof.palm', 0.3, 0.02]], relief: [['breath.relief', 1]], queue_ahem: [['queue.ahem', 1]], queue_sniff: [['queue.sniff', 1]], queue_shift: [['step.gravel', 0.4], ['cloth.move', 0.7, 0.07], ['step.gravel', 0.3, 0.36]], queue_paper: [['paper', 0.9]], wagon_jolt: [['train.couple', 0.55], ['wood.hit', 0.5, 0.05], ['metal.settle', 0.7, 0.12], ['forest.creak', 0.9, 0.5]], wagon_creak: [['forest.creak', 0.5]], wagon_knock: [['train.couple', 0.3]], wagon_rattle: [['metal.settle', 0.35]], sigh: [['ghost.out', 0.4]], seat: [['step.wood', 0.6], ['cloth.move', 1, 0.05], ['step.wood', 0.4, 0.34]],
  eat: [['eat.tin', 1]], quest: [['ui.stamp', 1]], fail: [['ui.no', 1]],
  step_stone: [['step.stone', 1]], drip: [['drip', 1]], plate: [['plate', 1]], feet: [['feet', 1]], phone_up: [['phone.up', 1]], phone_down: [['phone.down', 1]], chair: [['chair', 1]], cup: [['cup', 1]], bird: [['bird', 1]], cloth: [['cloth.move', 1]],
};
