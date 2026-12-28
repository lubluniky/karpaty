/** Метка на крышу: настоящий Game.climb. Человек дважды лез на пустую крышу, потому что метка жила ещё минуту после стука. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { Anim, Kind, What } from '../net/proto.gen.ts';

const data = new URL('../../../data/', import.meta.url).href;
registerHooks({ // @data и import.meta.glob знает только сборщик
  resolve: (s, c, next) => s.startsWith('@data/') ? { url: data + s.slice(6), format: 'module', shortCircuit: true } : next(s, c),
  load: (u, c, next) => u.startsWith(data) ? { format: 'module', source: `export default ${readFileSync(new URL(u), 'utf8')}`, shortCircuit: true } : /\/client\/src\/.*\.ts$/.test(u) && !u.endsWith('.test.ts') ? { format: 'module', source: stripTypeScriptTypes(readFileSync(new URL(u), 'utf8').replace(/import\.meta\.glob(<.*?>>)?\([^)]*\)/g, '({})'), { mode: 'transform' }), shortCircuit: true } : next(u, c),
});
const { Game } = await import('./game.ts');
interface Roof { climb(): boolean; hear?(e: object): void; stair: { word: string } }
function stage(roof: boolean) {
  const guest = { id: 9, kind: Kind.monster, typeName: 'passenger', frame: 3, state: 16, anim: 0 }, entities = new Map([[9, guest]]), list = [{ kind: Kind.monster, e: guest, get anim() { return guest.anim; } }], frames = [0, 11, 0, -11].map((z) => ({ x: 0, y: 0, z, yaw: 0, pitch: 0 }));
  const g = Object.assign(Object.create(Game.prototype) as Roof, { hero: { roof, frame: 2, hop: -1, x: 0, z: 0 }, beings: { mate: null, list }, q: { net: { state: { frames, entities } } }, stair: { x: 0, y: 0, z: 0, word: '' }, called: 0 });
  return { g, guest, gone: () => { entities.clear(); list.length = 0; } };
}
test('метка на крышу есть, только пока наверху чужой: ни стук, ни голос её не держат', () => {
  const { g, guest, gone } = stage(false), knock = () => { g.hear?.({ what: What.bang, key: 'roof' }); g.hear?.({ what: What.radio, key: 'scene.ch1.roof.1' }); };
  knock(); assert.ok(g.climb(), 'стучит, он наверху'); assert.notEqual(g.stair.word, 'ui.goal.down'); guest.state = 8; assert.ok(!g.climb(), 'слез к окну'); guest.state = 16; guest.anim = Anim.die; assert.ok(!g.climb(), 'выцветает'); gone(); assert.ok(!g.climb(), 'ушёл'); knock(); assert.ok(!g.climb(), 'опоздавшая реплика не зовёт на пустую крышу');
});
test('наверху: пока чужой там, вниз не зовём, ушёл — метка вниз', () => { const { g, gone } = stage(true); assert.ok(!g.climb()); gone(); assert.ok(g.climb()); assert.equal(g.stair.word, 'ui.goal.down'); });
