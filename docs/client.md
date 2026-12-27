# Клиент: как части стыкуются

Держит forge-2. Хозяин части меняет своё, говорит соседям и правит здесь строку.

| Папка | Ветка и воркер | Наружу |
| --- | --- | --- |
| `client/src/engine` (кроме `post`, `mood`) | `forge/engine` | `createEngine(canvas, {quality?})` → `Engine` с `start()`, `stop()`, `frame(dt)`; `shared` |
| `client/src/engine/{post,mood}`, `sandbox/k1.html` | `forge/look` | `createPost(engine)`, `setMood(engine, имя, доля)`; кадр K1 |
| `client/src/world/{index,data,terrain,collide}.ts`, `tools/worldgen`, `assets/world` | `forge/land` | `loadWorld(глава)` → `World`, `createTerrain(d)` |
| `client/src/world/flora` | `forge/flora` | `createFlora(d)` → `System` + `setObject(i, state, hp)`, `hit(i)` |
| `client/src/world/{sky,water,weather}` | `forge/sky` | `createSky()`, `createWater(d)`, `createWeather()` → `System` |
| `client/src/ui`, `client/src/input`, `data/i18n/{uk,ru}/ui.json` | `forge/ui` | `createUi`, `createInput` |
| `client/src/game`, `client/src/main.ts` | `forge/play` | сборка целого, герой, камера, существа, умная кнопка |
| `tools/qa`, `docs/qa`, `client/src/bench` | `forge/qa` | обход карты, бот-пара, `?bench=1` |

## Общие решения

- **`WorldData`** (`client/src/world/data.ts`) — разобранный мир. Пока файлов нет, `fakeWorld()` даёт берег, поляну с костром в нуле и берёзы.
- **Свет.** В сцене всегда ровно: `HemisphereLight`, один `DirectionalLight` (луна, единственная карта теней) и четыре `PointLight` без теней. Число не меняется, иначе three пересобирает шейдеры. Лампы двигает движок, остальные зовут `engine.light(l)`.
- **Материалы.** `MeshLambertMaterial` для земли и растений, `MeshStandardMaterial` там, где виден блик. Своё добавлять через `onBeforeCompile` и `customProgramCacheKey`. Свой `ShaderMaterial` — только для неба, воды и частиц.
- **Туман** движок ставит заменой `ShaderChunk.fog_*`: он плотнее у земли и теплеет у огня. Материалу достаточно `fog: true`, своему шейдеру — тех же include.
- **Цвет.** Сцена рисуется в буфер половинной точности, тон и цветокоррекция один раз в `post`. Материалы сами тон не трогают, свечение — яркостью больше 1.
- **Общие униформы** — `client/src/engine/shared.ts`: время, ветер, ночь, огонь, кто мнёт траву. Свои копии не заводить.
- **Порядок кадра:** `input.update` → `net.update` → игра → системы мира → `updateArt` → `ui.update` → отрисовка.
- **Песочница** ставит `document.documentElement.dataset.ready = '1'`, когда кадр готов, и кладёт движок в `globalThis.karpaty = { engine }`: так его находит `tools/shot.mjs --stats`.
- **Потолок на части** (вызовы / тысячи треугольников, вместе с тенью): земля 20/70, растения 40/150, небо, вода и погода 8/15, существа и предметы 30/90, эффекты 8/10, итоговый проход и запас 14/15.
- **Строки интерфейса** — `data/i18n/{uk,ru}/ui.json`, сюжет рядом своими файлами.
