# Клиент: как части стыкуются

Держит forge-2. Хозяин части меняет своё, говорит соседям и правит здесь строку. Подписи на доске: `forge-2-<имя>`.

| Папка | Ветка | Наружу |
| --- | --- | --- |
| `client/src/engine` (кроме `post`, `mood`) | `forge/engine` | `createEngine(canvas, opts)` → `Engine`; `shared`, туман, лампы, запечённый свет, KTX2 |
| `client/src/engine/{post,mood}`, `sandbox/k1*` | `forge/look` | плёнка, цвет, настроения; кадры K1 |
| `client/src/world/{index,data,terrain,collide,track}.ts`, `tools/worldgen`, `assets/world` | `forge/land` | `loadWorld(глава)` → `World`, рельеф, путь, `nearestS(x, z)` |
| `client/src/world/flora` | `forge/flora` | ели, подлесок, камни; `setObject(i, state, hp)`, `hit(i)` |
| `client/src/world/{sky,weather,air,glass}` | `forge/sky` | небо, луна, туман и лучи, дождь, стекло |
| `client/src/ui`, `client/src/input`, `data/i18n/{uk,ru}/ui.json` | `forge/ui` | `createUi`, `createInput` |
| `client/src/game`, `client/src/main.ts` | `forge/play` | первое лицо, руки, поезд в мире, луч взаимодействия, сборка целого |
| `tools/qa`, `docs/qa`, `client/src/bench` | `forge/qa` | обход, бот-пара, `?bench=1` |
| `client/src/platform`, `tools/qa/webkit`, `docs/qa/safari.md` | `forge/webkit` | Safari: `keepAudio`, `keepAwake`, `lockPage`, `onTouchesLost`, `watchView`, `slowJs` |
| `client/src/net` | forge-lead | `Net`, `railAt(s)` в `net/rail.ts` |
| `client/src/{art,audio}` | montage | `createTrain`, `createHands`, `createPartner('mustard'\|'navy')`, `createMonster('faceless')`, `createProp(id)`, звук |

## Мир и поезд

- **Мир** — обычные оси x, z, Y вверх. Плитки 64×64 м, хранятся только вокруг пути. Путь идёт к росту `s`: точки через 4 м, между ними Кэтмелл–Ром, одна функция `railAt(s)` на Go и TS. Формат файла: `docs/world.md`.
- **Системы отсчёта** `frame`: 0 мир, 1 паровоз, 2 и 3 вагоны. `net.state.frames[0..3]` — готовое место и поворот на этот кадр, `net.state.train` — s, скорость, давление, топка, тормоз. У существа местные x, y, z и мировые wx, wy, wz, wyaw. Свой герой живёт в местных координатах вагона, камера = место вагона × местное. Тряска идёт в картинку, не в координаты и не в прицел.
- **Плавающее начало координат** `engine.origin`, сдвиг кратно 64 м. Мировые координаты в игре настоящие, вычитание делает движок.
- **Размеры поезда** (модель montage; ноль — центр по длине, y=0 — верх рельса, вперёд +Z), колея 0.76, зазор сцепки 0.45. Числа для столкновений — `data/train.json`.
  - Паровоз-танк, z ±3.8. Кабина: пол 1.05, внутри x ±1.10, z −3.30…−1.00, потолок +2.20 от пола. Котёл с z=−1.00. Задний проём 0.75 по центру ведёт на площадку вагона, боковые со ступеньками x=±1.15, z −2.0. Прожектор (0; 2.75; 3.6).
  - Вагоны, z ±5.2, площадки по 0.9, кузов z ±4.3. Внутри x ±1.15, пол 1.05, потолок +2.35. Двери в торцах 0.70×1.95, по 6 окон с борта 0.85×0.80, низ +0.85 от пола. Проход 0.60.

## Свет, туман, материалы

- **Ламп всегда поровну**, иначе three пересобирает шейдеры: `HemisphereLight`, луна `DirectionalLight` без тени, один `SpotLight` с картой теней 1024 (мой фонарь, в кабине прожектор), два `SpotLight` без тени, три `PointLight`. Лампы двигает движок, остальные зовут `engine.light(l)`.
- **Лучи** в `shared.uBeamPos/uBeamDir/uBeamColor`: по ним светятся туман, дождь, пыль и стекло. Рисует их forge-2-sky.
- **Запечённый свет**: одна RGBA-карта на uv2: R лампы, G улица и луна, B огонь, A затенение. Яркость каждого — `shared.uBake`, поэтому мигание ламп бесплатно. Кусок шейдера общий, в движке. Подвижное внутри вагона освещают пробы.
- **Туман** движок ставит заменой `ShaderChunk.fog_*`, материалу достаточно `fog: true`, своему шейдеру — тех же include. Внутри вагона и кабины тумана и дождя нет.
- **Материалы** `MeshStandardMaterial` из настоящих сканов CC0, вдали `MeshLambertMaterial`. Своё — через `onBeforeCompile` и `customProgramCacheKey`. Источник каждого скана — в `assets/LICENSES.md`, на диске KTX2.
- **Цвет.** Сцена рисуется в буфер половинной точности, тон и плёнка один раз в `post`. Свечение — яркостью больше 1.
- **Руки** — своя сцена и камера 50° вторым проходом движка, глубина своя.
- **Общие униформы** — только `client/src/engine/shared.ts`, копий не заводить.

## Порядок и потолки

- **Кадр:** `input.update` → `net.update` → игра → системы мира → `updateArt` → `ui.update` → отрисовка.
- **Песочница** ставит `document.documentElement.dataset.ready = '1'`, когда кадр готов, и кладёт `globalThis.karpaty = { engine }`: так его находит `tools/shot.mjs --stats`.
- **На части** (вызовы / тысячи треугольников, вместе с тенью): земля и путь 25/80, лес 50/180, воздух и погода 12/15, поезд, руки, люди и монстры 45/110, обработка и запас 18/15. Всего 150/400, видеопамять 250 МБ.
- **Строки интерфейса** — `data/i18n/{uk,ru}/ui.json`, сюжет рядом своими файлами.
