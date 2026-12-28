/** Договор движка. Реализация рядом, в этой папке; остальные берут отсюда только типы. Все координаты настоящие, без сдвига: сдвигает движок. */
import type { Color, DepthTexture, Group, Object3D, PerspectiveCamera, Scene, Texture, Vector3, Vector4, WebGLRenderer } from 'three';

export type Quality = 'low' | 'mid' | 'high';

/** Ночная вещь: место в мире и радиус в метрах, цвет × сила и доля блеска, сдвиг в этом кадре. */
export interface Mark { at: Vector3; r: number; glow: Vector4; shake: Vector3 }

/** Группа света: одна ручка яркости на запечённое, лампочки и живые лампы вагона. Мигает — крути level. */
export interface Glow {
  level: number;
  /** Собрать с корня материалы, у которых есть lightMap или светящийся emissive. Материал не должен служить двум группам. */
  add(root: Object3D): void;
}

/**
 * Источник света. Поля можно менять на ходу. В шейдере всегда один прожектор с тенью, два без тени и три лампы;
 * движок выбирает самые заметные и меняет их плавно.
 */
export interface Light {
  kind: 'spot' | 'point';
  pos: Vector3; color: number; intensity: number; range: number;
  /** pos и dir заданы в осях этого предмета: лампа едет с вагоном, фонарь — с рукой. Точечная лампа без parent принадлежит улице: внутрь Room она светит только через windows. */
  parent?: Object3D;
  /** 0–1, дрожание. */
  flicker?: number;
  glow?: Glow;
  /** Лампа уже есть в карте света: запечённым поверхностям она даёт только блик, остальным светит целиком. */
  baked?: boolean;
  /** Для spot: куда светит, половина угла в радианах, мягкость края 0–1. */
  dir?: Vector3; angle?: number; soft?: number;
  /** Право на тень: тень получает прожектор с наибольшим key > 0. Свой фонарь 1, прожектор, пока ты в кабине, 2. У точечной лампы — старшинство: во столько раз она заметнее соседних (плюс один) и занимает место втрое быстрее. */
  key?: number;
  /** Фонарь в руке: вплотную не выжигает лицо и ткань, издали светит как обычно. */
  hand?: boolean;
  /** Рисунок пятна. Работает у того, кто с тенью; без него — обычный фонарь с кольцом. */
  cookie?: Texture;
  /** Солнце: стоит далеко, поэтому тень ищем только у цели, а рисунка фонаря нет. Воздух рисует такие лучи и в вагоне. */
  sun?: boolean;
}

/** Помещение: внутри нет луны и уличного света, туман начинается за стенами, у подвижных предметов свой рассеянный свет. Коробка в осях object. Видно три ближайших. */
export interface Room {
  object: Object3D; min: Vector3; max: Vector3;
  sky: Color; ground: Color; power: number;
  /** Отсвет топки от стен на людях и вещах: доля цвета огня. Стенам его даёт карта света, а подвижным без него спиной к огню темно. Множится на shared.uBake.z, поэтому дрожит и гаснет вместе с пламенем. */
  fire?: number;
  glow?: Glow;
  /** Две лампы по длине, в осях object: z и яркость каждой, сначала меньший z. Среднее яркостей равно glow.level, а свет комнаты, карта света и плафоны берут долю ближней лампы. Без него вся комната светится одинаково. */
  lamps?: { z: [number, number]; level: [number, number] };
  /** Окна в боковых стенах (по x), в осях object, ряд с ровным шагом: сквозь них внутрь светят уличные лампы. Без него стены глухие. */
  windows?: { y: number; h: number; w: number; /** первое окно, шаг, сколько их */ z: number; step: number; n: number };
  /** Отражения внутри, из engine.capture. */
  env?: Texture;
}

/** Настроение: чем залита сцена. Пишет engine/mood, движок применяет каждый кадр. Цвет дымки — shared.uFogLow и uFogHigh, направление и доля яркости луны — shared.uMoon. */
export interface Mood {
  sky: Color; ground: Color; ambient: number;
  moon: Color; moonPower: number;
  /** Плотность тумана у земли и везде, на метр; высота, на которой он редеет в e раз; как ярко светятся в нём лучи. */
  fogLow: number; fogAll: number; fogHeight: number; beams: number;
  exposure: number;
}

/** Готовый кадр сцены: линейный цвет, половинная точность, яркость бывает больше 1. */
export interface Frame { color: Texture; depth: DepthTexture | null; width: number; height: number; outWidth: number; outHeight: number }
/** Итоговая обработка. Рисует кадр в renderTarget = null, тон и sRGB на ней. */
export interface Post {
  /** Нужна ли глубина сцены. Стоит памяти, поэтому по просьбе. */
  readonly depth?: boolean;
  render(f: Frame, e: Engine, dt: number): void;
  /** Размер кадра сменился: зовётся до render, редко. */
  resize?(f: Frame, e: Engine): void;
  dispose?(): void;
}

export interface Engine {
  readonly renderer: WebGLRenderer;
  /** Сюда только то, что ездит за камерой, например небо. Всё остальное — в world. */
  readonly scene: Scene;
  /** Мир в настоящих координатах. Движок держит его сдвиг, чтобы вдали от нуля не дрожало. */
  readonly world: Group;
  /** Лежит в world. Можно переложить в вагон. Обзор fov ставит игра. */
  readonly camera: PerspectiveCamera;
  /** Текущий сдвиг, кратен 64 м. Нужен только тем, кто сам пишет координаты в шейдер. */
  readonly origin: Vector3;
  /** Присвоил — закрепил. Чтобы движок снова выбирал сам: auto = true. */
  quality: Quality;
  auto: boolean;
  /** Секунды с начала, стоит, пока страница свёрнута. */
  time: number;
  /** 0 — рассвет, 1 — глухая ночь. Ставит игра из net.state.world. */
  night: number;
  /** 0–1, туман и осадки. */
  fog: number;
  /** 0–1: взгляд из кабины паровоза. Дымка реже и темнее, луч прожектора светит туман только вдали. Ставит игра */
  clear: number;
  readonly mood: Mood;
  post: Post | null;
  add(s: System): void;
  remove(s: System): void;
  light(l: Light): void;
  unlight(l: Light): void;
  room(r: Room): void;
  unroom(r: Room): void;
  /** Одно имя — одна и та же группа. */
  glow(name: string): Glow;
  /** Предмет в руки: свой угол обзора 50°, стены не протыкает, лишнего прохода нет. Координаты — в осях камеры. */
  hold(root: Object3D): void;
  drop(root: Object3D): void;
  /** Блестящим материалам с этого корня — отражения того места, где камера. */
  reflects(root: Object3D): void;
  /** Снять отражения из точки. Дорого, на загрузке. */
  capture(at: Vector3): Texture;
  /** Кто мнёт траву: xyz и радиус. */
  readonly walkers: Vector4[];
  /** Ночные вещи: отсвет и дрожь вокруг точки мира без новой лампы. r 0 — место свободно. */
  readonly marks: Mark[];
  /** Собрать шейдеры заранее. start() делает это сам для всей сцены; для того, что появится позже, зови до появления. */
  warm(root?: Object3D): Promise<void>;
  /** Дождаться init всех систем, прогреть шейдеры и пойти. ready — между прогревом и первым кадром: убрать лишнее со сцены, снять отражения. Уже идёт — всё то же самое, без остановки. */
  start(ready?: () => void): Promise<void>;
  stop(): void;
  /** Один кадр вручную, dt в секундах. */
  frame(dt: number): void;
  dispose(): void;
  /** Видеокарта отобрала контекст: картинки нет, игра идёт. */
  readonly lost: boolean;
  /** Кадров подряд, где отрисовка бросила ошибку: картинка стоит. */ readonly torn: number;
  /** Где глаза. Пишет движок по камере в конце кадра; вокруг этого LOD, подгрузка и отбор света. */
  readonly focus: Vector3;
  /** frame и js — мс, сглажены; own — сам движок без систем и отрисовки; calls и tris — весь прошлый кадр с тенью и обработкой; mb — текстуры и буферы. */
  readonly stats: { frame: number; js: number; /** сколько мс видеокарта доделывает кадр после скрипта, с запасом до 2–4 мс; 0 — ещё не мерили; замеры, где процессор опоздал взглянуть, не в счёт */ gpu: number; own: number; calls: number; tris: number; dpr: number; programs: number; mb: number };
}

export interface EngineOptions {
  quality?: Quality | 'auto';
  /** Закрепить плотность пикселей. Без неё движок подбирает сам. */
  dpr?: number;
  /** Контекст не вернулся за 5 секунд: пора перезагрузить страницу. */
  onLost?: () => void;
  /** Видеокарта вернулась, шейдеры собраны: снятое один раз (отражения) пропало, снимать заново. */
  onBack?: () => void;
}

/** init один раз до первого кадра, update каждый кадр в порядке add. В update новых объектов не создавать. */
export interface System { init?(e: Engine): void | Promise<void>; update(dt: number, e: Engine): void; dispose?(): void }
