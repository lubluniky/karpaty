/** Страница поляны. Параметры: show, shot, t (нет — живой показ с облётом), w, h, q, tone, clip, fire, wind, exposure, bloom, dof. */
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { FxQuality } from '../../src/art/fx/index.ts';
import type { Tone } from './post.ts';
import { createStage, type ShotName } from './stage.ts';

declare global { interface Window { __ready?: boolean; __stats?: object } }
const q = new URLSearchParams(location.search), num = (k: string) => (q.has(k) ? Number(q.get(k)) : undefined);
const w = num('w') ?? innerWidth, h = num('h') ?? innerHeight, t0 = performance.now();
const stage = await createStage(document.getElementById('view') as HTMLCanvasElement, { w, h, q: (q.get('q') as FxQuality) ?? 'high', tone: (q.get('tone') as Tone) ?? 'karpaty' });
const shot = (q.get('shot') ?? 'hero-34') as ShotName;
await stage.show(q.get('show') ?? (shot === 'duo' ? 'dummy+dummy2' : 'dummy'), { shot, clip: q.get('clip') ?? undefined, fire: num('fire'), wind: num('wind') });
for (const k of ['exposure', 'bloom', 'dof', 'vig'] as const) if (q.has(k)) stage.post.set({ [k]: num(k)! });
const t1 = performance.now();
if (q.has('t')) stage.frame(num('t')!);
else { const c = new OrbitControls(stage.camera, stage.renderer.domElement); c.target.set(-0.4, 0.8, 0.2); let last = performance.now(); stage.renderer.setAnimationLoop((n: number) => { c.update(); stage.step(Math.min(0.05, (n - last) / 1000)); last = n; }); }
const i = stage.renderer.info;
window.__stats = { calls: i.render.calls, tris: i.render.triangles, programs: i.programs?.length, build: Math.round(t1 - t0), draw: Math.round(performance.now() - t1), gl: i.memory };
window.__ready = true; document.documentElement.dataset.ready = '1';
