/** Договор интерфейса. Состояние он берёт из net.state сам; игра подсказывает только то, чего сервер не знает. */
import type { Net } from '../net/types.ts';
import type { Quality } from '../engine/types.ts';

/** Что сделает умная кнопка. icon — имя значка, key — строка в i18n. */
export interface ActionHint { icon: string; key: string; /** Имя вещи, ключ перевода: «Підняти: сокира» */ what?: string; /** 0–1, пока держат */ progress: number; danger: boolean; /** Нечем или не из чего: кнопка серая, слова говорят, чего не хватает. */ off?: boolean; /** Доля дела числом рядом со словом. */ percent?: number }
export interface Settings { lang: 'uk' | 'ru'; quality: Quality | 'auto'; sound: number; music: number; /** Скорость обзора, 1 — обычная. */ look: number; /** Угол обзора по вертикали, 60–85°. */ fov: number; /** Покачивание камеры на шаге, 0–1. */ bob: number; /** 0–1, обычная 0.5. Применяет вид через setBrightness. */ brightness: number; leftHanded: boolean; shake: boolean }
export type ChooseStep = 'open' | 'light' | 'take' | 'busy' | 'back' | 'ride' | 'close';
export interface UiHooks {
  net: Net;
  /** Нажали «Грати»: здесь же браузер разрешает звук. */
  /** hero — место и половина билета. Кем едет, выберут на следующем экране: ui/choose.ts. */ onStart(name: string, hero: number): void;
  /** Экран выбора звучит: договор audio.choose. x — где человек на экране, −1…1, mate — это сделал второй. */
  onChoose?(step: ChooseStep, who?: number, x?: number, mate?: boolean): void;
  onSettings(s: Settings): void;
  /** В крафте выбрали постройку: окно уже закрыто, игра показывает призрак. recipe — номер рецепта из net.state.recipes. */
  onBuild(recipe: number): void;
  /** Тема из трёх нот (docs/story/README.md): когда её начать и когда убрать, решает интерфейс. */
  /** Віра говорит словами владельца: голоса нет, нужен только шум рации. */
  onRadio?(): void;
  onTheme?(which: 'open' | 'end' | null): void;
}
/** Кнопка вещи попутчика. Счётчики растут: выросло — случилось ещё раз. */
export interface AbilityPad { /** Self.who, 0 — кнопки нет. */ who: number; /** 0 только что нажал, 1 готова. */ part: number; /** Сколько секунд ещё ждать, целых; 0 — готова или сервер ещё не ответил. */ wait: number; /** Второй нажал своё, «ответь»: какая доля окна осталась, 0 — окна нет. */ answer: number; /** Место второго: 0 горчичное, 1 синее. */ seat: number; /** Связка действует, 1–15, 0 — нет; mate — чья вещь у второго; left — какая доля осталась. */ duo: number; mate: number; left: number; ready: number; denied: number; /** Вещь второго, 1–6, пока он ждёт, а ответить мне нечем: тихий отсвет на кольце. */ almost: number; /** Моя вещь готова, мешает только расстояние: «подойди ближе». */ closer: boolean; /** Его вещь и сторона, пока он ждёт вне взгляда: со знаком, минус — слева. */ side: number }
export interface Ui {
  readonly settings: Settings;
  /** Каждый кадр. DOM трогает, только когда значение изменилось. */
  update(dt: number): void;
  /** null — рядом ничего нет. Объект можно передавать один и тот же. */
  action(h: ActionHint | null): void;
  /** Каждый кадр, объект один и тот же. */
  ability?(p: AbilityPad): void;
  /** Надпись больше не нужна: убрать с экрана и из очереди. keep — из очереди не убирать. */ hush?(key: string, keep?: boolean): void;
  /** Метка над точкой экрана: имя напарника, стрелка к цели за краем. */
  marker(id: string, x: number, y: number, visible: boolean): void;
  /** Подпись у сундука i: что внутри (night.up<up>.name и .effect), точка на экране как у marker, up = 0 — убрать, hot — крышку держат светом. */
  offer?(i: 0 | 1, x: number, y: number, up: number, hot: boolean): void;
  /** Где вещь из задания, в мире. false — метку сейчас не показывать. Место на экране считает игра и зовёт marker('goal', …). */
  goal(out: { x: number; y: number; z: number }, points?: Record<string, { x: number; z: number; y?: number; word?: string } | undefined>): boolean;
  say(who: string, key: string, seconds?: number): void;
  /** Открыт личный листок: нажатие закрывает его, просьба на сервер не нужна. */
  fold?(): boolean;
  toast(key: string, n?: number): void;
  /** Идёт кадр без игрока: остаются только субтитры. */
  film?(on: boolean): void;
  hurt(power: number): void;
  /** Чужой замахнулся или ударил: тень с его стороны. from — угол к нему от взгляда по часовой стрелке, спрашивается каждый кадр. tail — сколько секунд ещё держать слабее, пока он не перед глазами. */
  strike(id: number, from: () => number, power: number, seconds: number, tail?: number): void;
  loading(part: number, key?: string): void;
  /** Видеокарта отняла картинку: 1 — экран со словами, 2 — ещё и кнопка, 0 — картинка снова идёт ровно. */
  blind(k: 0 | 1 | 2): void;
  /** Открыто окно: игра не принимает управление. */
  readonly busy: boolean;
  dispose(): void;
}
export type CreateUi = (root: HTMLElement, hooks: UiHooks) => Ui;
