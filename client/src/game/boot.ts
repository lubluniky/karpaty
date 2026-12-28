/** Запуск: собирает части, грузит главу, держит вход, смену главы и связь. Страница и песочница зовут одно и то же. */
import type { Engine, Quality } from '../engine/types.ts';
import { createEngine } from '../engine/index.ts';
import { textures, type Tex } from '../engine/textures.ts';
import type { CreateInput } from '../input/types.ts';
import { createUi } from '../ui/index.ts';
import type { Net } from '../net/types.ts';
import { Do } from '../net/proto.gen.ts';
import { keepAwake } from '../platform/index.ts';
import type { Ui } from '../ui/types.ts';
import { ground } from '../world/ground.ts';
import { buildWorld, loadWorld } from '../world/index.ts';
import { fakeWorld } from '../world/data.ts';
import type { World } from '../world/types.ts';
import type { Art, Audio } from './art.ts';
import { createFakeNet, type FakeNet, type FakeOptions } from './fakeNet.ts';
import { rehearse } from './cast.ts';
import { early, pick } from './entry.ts';
import { ITEMS, PROPS } from './data.ts';
import { Game } from './game.ts';
import { Guard } from './guard.ts';
import { Blind } from './blind.ts';
import { BARE, mixArt } from './mix.ts';
import { stubArt } from './stubs/art.ts';
import { stubAudio } from './stubs/audio.ts';
import { stubInput } from './stubs/input.ts';
import { TRAIN } from './train.ts';
import { again, weak } from '../net/again.ts';

// Чего соседи ещё не слили, того здесь просто нет: берём заглушку, сборка не падает.
const late = import.meta.glob<Record<string, unknown>>(['../art/index.ts', '../audio/index.ts', '../input/index.ts', '../net/client.ts', '../engine/mood/index.ts', '../engine/post/index.ts']);
const part = async (path: string): Promise<Record<string, unknown> | null> => (late[path] ? late[path]() : null);

export interface BootOptions { fake?: FakeOptions; auto?: boolean; hero?: number; /** персонаж 1–6 для auto и bot */ who?: number; name?: string; quality?: Quality | 'auto'; bot?: boolean; /** мир-заглушка вместо файлов главы */ plain?: boolean }
/** Загрузка сорвалась, скорее всего пропала сеть: ждём хост и начинаем заново. */
export function comeBack(why: 'load' | 'start'): void {
  const ask = (): void => { void fetch('./stats', { cache: 'no-store' }).then((r) => { if (!r.ok || !again(why)) setTimeout(ask, r.ok ? 60e3 : 2000); }, () => setTimeout(ask, 2000)); }; setTimeout(ask, 3000);
}
/** Какая глава идёт у хоста. Спрашиваем до входа, чтобы сразу строить её мир, а не первой. Молчит дольше секунды — глава 1, настоящую скажет приветствие. */
export const chapterNow = async (get: typeof fetch = fetch): Promise<number> => { try { const r = await get('./stats', { cache: 'no-store', signal: AbortSignal.timeout(1000) }), n = Number((await r.json() as { chapter?: number }).chapter); return Number.isInteger(n) && n > 0 ? n : 1; } catch { return 1; } };
export interface App { engine: Engine; net: Net; game: Game; ui: Ui; world: World | null }

/** Сорвалась первая загрузка: сразу говорим об этом и даём кнопку. Сама страница откроется заново через три секунды (main.ts), но не больше четырёх раз подряд, и без кнопки человек остался бы на «Подаємо потяг». */
export async function boot(canvas: HTMLCanvasElement, root: HTMLElement, o: BootOptions): Promise<App> {
  let ui: Ui | null = null; try { return await build(canvas, root, o, (u) => { ui = u; }); } catch (e) { (ui as Ui | null)?.loading(1, 'ui.loading.failed'); throw e; }
}
async function build(canvas: HTMLCanvasElement, root: HTMLElement, o: BootOptions, made: (ui: Ui) => void): Promise<App> {
  const asked = o.fake || o.plain ? Promise.resolve(1) : chapterNow();
  const [a, au, inp, nc] = await Promise.all([part('../art/index.ts'), part('../audio/index.ts'), part('../input/index.ts'), part('../net/client.ts')]);
  let art = { ...stubArt, ...(a ?? {}) } as Art; const audio = { ...stubAudio, ...((au?.audio as object | undefined) ?? au ?? {}) } as Audio, createInput = (inp?.createInput as CreateInput | undefined) ?? stubInput;
  const engine = createEngine(canvas, { quality: o.quality ?? (weak() ? 'low' : 'auto'), onLost: () => { console.warn('картинка сломалась: видеокарта не вернулась, обновляю страницу'); leave('gl'); }, onBack: () => game?.roll.shoot() });
  /** Открыть страницу заново; пробовали уже слишком часто — пусть решит человек, кнопкой. */
  const leave = (w: 'gl' | 'guard'): void => { if (!again(w)) ui.loading(1, 'ui.loading.failed'); };
  const Client = nc?.NetClient as (new () => Net) | undefined, fake = o.fake || !Client, net: Net = fake ? createFakeNet({ hero: o.hero, ...o.fake }) : new Client!();
  let game: Game | null = null, started = false;
  const start = (name: string, hero: number, fig?: number) => { if (started) return; started = true; audio.unlock(); keepAwake(true); net.connect({ name, hero, fig }); }; // сразу: персонажей выбирают, пока глава грузится
  const missed = early(net); if (o.auto || o.bot || o.who) pick(net, o.who);
  type Film = NonNullable<Engine['post']> & { setBrightness?(v: number): void };
  const bright = (v: number) => (engine.post as Film | null)?.setBrightness?.(v);
  const ui = createUi(root, {
    net, onStart: start,
    onSettings(s) { game?.settings(s); bright(s.brightness); if (s.quality === 'auto' && weak()) engine.quality = 'low'; else if (s.quality === 'auto') engine.auto = true; else engine.quality = s.quality; (audio as Audio & { volume?: (sound: number, music: number) => void }).volume?.(s.sound, s.music); },
    onBuild(recipe) { void recipe; },
    onChoose: (...a) => { (audio as Audio & { choose?: (...a: unknown[]) => void }).choose?.(...a); },
    onTheme: (k) => { (audio as Audio & { theme?: (which: 'open' | 'end' | null) => void }).theme?.(k); }, // тема меню и последней страницы главы
    onRadio: () => { audio.play('radio'); }, // слова владельца идут без голоса, только шум рации
  });
  made(ui); ui.loading(0.05);
  await art.initArt({ renderer: engine.renderer, scene: engine.scene, base: './assets/', get quality() { return engine.quality; } });      // уровень меняется на ходу: искры и пламя читают его каждый кадр
  // Запускаем загрузку мира главы и тяжёлых текстур земли/леса параллельно с preloadArt.
  const earlyTex: Tex[] = [];
  if (!o.plain) {
    void ground().load(Math.min(8, engine.renderer.capabilities.getMaxAnisotropy()), engine.renderer);
    const tx = textures(engine.renderer);
    earlyTex.push(
      tx.load('flora/color', { owner: 'лес', layers: 5, priority: 80 }),
      tx.load('flora/normal', { owner: 'лес', layers: 5, priority: 70 }),
    );
  }
  const begin = await asked;
  let earlyWorld: Promise<World> | null = o.plain ? null : loadWorld(begin).catch((e: unknown) => {
    if (!o.fake) throw e;
    console.warn('файлов главы нет, беру заглушку', e);
    return buildWorld(fakeWorld());
  });
  earlyWorld?.catch(() => undefined);
  ui.loading(0.15); const absent = await art.preloadArt(['train', 'hands', 'faceless', ...Object.keys(ITEMS), ...Object.keys(PROPS).filter((k) => !BARE.has(k)), 'shutter'], (k, n) => ui.loading(0.15 + 0.35 * k / n)); if (a) art = mixArt(art, new Set((absent as string[] | undefined) ?? [])); ui.loading(0.5);
  // Касания ловит вся страница: кнопки рисует интерфейс поверх холста.
  const input = createInput(document.body), app: App = { engine, net, ui, world: null, game: null as unknown as Game };
  game = app.game = missed(() => new Game({ engine, net, ui, input, art, audio, bot: o.bot })); game.settings(ui.settings);
  engine.add(game);

  const [mood, film] = await Promise.all([part('../engine/mood/index.ts'), part('../engine/post/index.ts')]), setMood = mood?.setMood as ((e: Engine, name: string, k?: number) => void) | undefined, createPost = film?.createPost as ((o: { air?: unknown }) => NonNullable<Engine['post']>) | undefined;
  let chapter = 0, busy: Promise<void> = Promise.resolve(), up = false, bare = false;
  // Пока герой не встал на место, а персонажей не выбрали, на экране загрузка, а не лес с висящими рукавами.
  const waits = (): boolean => !!game && (!game.placed || game.beings.people.busy) && net.state.link === 'open' && net.state.entities.has(net.state.me);
  const show = (): void => { up = true; bare = waits(); if (bare) ui.loading(0.95, 'ui.loading.world'); else ui.loading(1); };
  const enter = async (n: number): Promise<void> => {
    if (n === chapter || !n) return; chapter = n; const old = app.world; game!.setWorld(null); game!.placed = false; if (old) { ui.loading(0.1, 'ui.loading.world'); engine.remove(old); app.world = null; }
    const taken = n === begin && earlyWorld ? earlyWorld : null;
    if (taken) earlyWorld = null;
    else if (earlyWorld) { const unused = earlyWorld; earlyWorld = null; void unused.then((u) => u.dispose?.(), () => undefined); }
    const w = o.plain ? buildWorld(fakeWorld()) : taken ? await taken : await loadWorld(n).catch((e: unknown) => { if (!o.fake) throw e; console.warn('файлов главы нет, беру заглушку', e); return buildWorld(fakeWorld()); });
    // Плёнка рисует и воздух главы, поэтому у каждой главы она своя. Пока грузился новый мир, прежняя рисовала старый воздух и завела его картинки заново: отпускаем ещё раз.
    const last = engine.post; if (createPost) { engine.post = createPost({ air: (w as World & { air?: unknown }).air }); last?.dispose?.(); (old as { air?: { dispose?(): void } } | null)?.air?.dispose?.(); bright(ui.settings.brightness); } setMood?.(engine, `ch${n}`, 1);
    app.world = w; engine.add(w); ui.loading(0.8, 'ui.loading.world');
    if (fake) (net as FakeNet).bind(w); else net.setWorld(w.data.rail, TRAIN.frames, (x, z) => w.height(x, z));
    if (old) await rehearse(engine, game!, art, n); game!.setWorld(w); if (old) { audio.warmup?.(n); if (up) show(); }
  };
  net.on('chapter', () => { if (!up) return; const n = net.state.chapter; busy = busy.then(() => enter(n)).catch((e: unknown) => { console.error('глава не загрузилась', e); ui.loading(1, 'ui.loading.failed'); comeBack('load'); }); });
  do await enter(net.state.chapter || begin); while (chapter !== (net.state.chapter || begin)); // глава могла смениться, пока грузим
  // Картинку отняли посреди игры: слова вместо пустого экрана, мир обоих стоит, пока снова не пойдут ровные кадры.
  const blind = new Blind({ show: (k) => ui.blind(k), tell: (n) => { if (net.state.link === 'open') net.act({ do: Do.pause, n }); }, usual: () => engine.stats.frame }), card = engine.renderer.getContext();
  canvas.addEventListener('webglcontextlost', () => blind.lose()); canvas.addEventListener('webglcontextrestored', () => blind.regain()); net.on('link', () => { if (net.state.link === 'open') blind.again(); });
  engine.add({ update(dt) { if (!blind.on && card.isContextLost()) blind.lose(); blind.frame(); art.updateArt(dt, engine.camera); game!.beings.people.update(dt); if (up && game!.world && bare !== waits()) show(); ui.update(dt); } }); engine.add(new Guard(game, net, { reload: () => leave('guard') }));
  await rehearse(engine, game, art, chapter);
  for (const t of earlyTex.splice(0)) t.release();
  show(); audio.warmup?.(chapter); if (net.state.chapter && net.state.chapter !== chapter) { busy = enter(net.state.chapter); await busy; }

  if (o.auto) {
    // Идём тем же путём, что и человек: заполняем билет и отправляем.
    try { localStorage.setItem('kin.lit', '1'); } catch { /* память закрыта */ } // экран яркости при проверках не нужен
    const form = root.querySelector('form'), name = root.querySelector<HTMLInputElement>('form input:not([type=radio])'), jacket = root.querySelector<HTMLInputElement>(`form input[name=jacket][value="${o.hero ?? 0}"]`);
    if (form && name) { name.value = o.name ?? 'Гість'; name.dispatchEvent(new Event('input')); jacket?.click(); form.requestSubmit(); } start(o.name ?? 'Гість', o.hero ?? 0);
  }
  return app;
}
