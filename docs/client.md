# Клиент: как части стыкуются

Держит forge-2. Хозяин части меняет своё, говорит соседям и правит здесь строку. Подписи на доске: `forge-2-<имя>`.

| Папка | Ветка | Наружу |
| --- | --- | --- |
| `client/src/engine` (кроме `post`, `mood`) | `forge/engine` | `createEngine(canvas, opts)` → `Engine`; `shared`, туман, лампы, запечённый свет |
| `client/src/engine/textures.ts`, `vram.ts`, `tools/tex` | `forge/tex` | `textures(renderer)` → `load(path, { owner, priority })`, `ktx2(renderer)` для моделей, счёт видеопамяти. Как взять: [textures.md](textures.md) |
| `client/src/engine/{post,mood}`, `sandbox/k1*` | `forge/look` | плёнка, цвет, настроения; кадры K1 |
| `client/src/world/{index,data,terrain,collide,ground}.ts`, `tools/worldgen`, `assets/world` | `forge/land` | `loadWorld(глава)` → `World`, рельеф, путь, `nearestS(x, z)` |
| `client/src/world/track`, `sandbox/track*` | `forge/track` | `createTrack(d)` → `Track`: рельсы, шпалы, насыпь; `stats` — свои вызовы и треугольники |
| `client/src/world/places`, `assets/world/places`, `tools/places` | `forge/depot` | `createPlaces(places из chN.json)` → `System`: постройки, их лампы и помещения; `list[i].power` гасит свет места. Стены, полы и точки worldgen берёт из `<id>.json`. Надписи главы 1 — атлас `signs`, главы 2 — `signs2` (поле `signs` в JSON). Снять место: `sandbox/places.html?id=shed&ch=2`; что герой не проходит сквозь стены: `node tools/places/walk.ts --chapter 2` |
| `client/src/world/biome`, `data/biomes`, `sandbox/biome*` | `forge/biome` | `createBiome(b, d, { sky, weather, air })` → `Place`: вид места из `data/biomes/chN.json`, тоннели и виадуки. `world.biome.shelter` 0–1 — мы под горой, `sound` — громкость мест. Поля: [chapters-client.md](chapters-client.md) |
| `client/src/world/flora` | `forge/flora` | ели, подлесок, камни; `setObject(i, state, hp)`, `hit(i)`. `variant` ели: 64 — лапы ярусами от земли, 65 — такая же, но крона с 6 м (у рельсов), меньше 64 — лес сам решает, опушка тут или глубина. Снег: `shared.uSnowy`. `hide('fallen')` — предмет рисует своя модель, лес уступает |
| `client/src/world/{sky,weather,air}` | `forge/sky` | небо, луна, туман и лучи, дождь |
| `client/src/game/saloon.ts` | `forge/cabin` | Салон каждого вагона с окнами: `roll.saloons.get(кадр)`. Одна яркость `lamp(no, 0–1)` на карту света, лампочки, блики и отражение; `figure(окно, сек)` — кто-то за стеклом (Note `figure`), `calm(окно?)` — прервать; `shoot()` — съёмка отражений, поезд делает по шагу за кадр и один раз. Пока лампа горит, улица из вагона темнее: `glass.veil` и `shared.uVeil` |
| `client/src/world/{glass,wet}` | `forge/glass` | `createGlass({ panes, min, max })` → стекло всех окон вагона одним вызовом: `rain`, `speed`, `steam`, `inside`, `touch`, `palm`, `crack`, `shut`, `shoot`; `frontGlass(паровоз, min, max)` — мокрое стекло на детали `glass.front` из модели, середина чище краёв; `wet(material, { porous, puddles, local })` и `wetness.follow(dt, weather.now.rain)` — мокрое поверх любого материала; `createDrips` — капель с крыши и веток |
| `client/src/ui`, `client/src/input`, `data/i18n/{uk,ru}/ui.json` | `forge/ui` | `createUi`, `createInput` |
| `client/src/game`, `client/src/main.ts` | `forge/play` | первое лицо, руки, поезд в мире, луч взаимодействия, сборка целого |
| `tools/qa`, `docs/qa`, `client/src/bench` | `forge/qa` | обход, бот-пара, `?bench=1` |
| `client/src/platform`, `tools/qa/webkit`, `docs/qa/safari.md` | `forge/webkit` | Safari: `keepAudio`, `keepAwake`, `lockPage`, `onTouchesLost`, `watchView`, `slowJs` |
| `client/src/net` | forge-lead | `Net`, `railAt(s)` в `net/rail.ts` |
| `client/src/{art,audio}` | montage | `createTrain`, `createHands`, `createPartner('mustard'\|'navy')`, `createMonster('faceless')`, `createProp(id)`, звук |

## Мир и поезд

- **Мир** — обычные оси x, z, Y вверх. Плитки 64×64 м, хранятся только вокруг пути. Путь идёт к росту `s`: точки через 4 м, между ними Кэтмелл–Ром, одна функция `railAt(s)` на Go и TS. Формат файла: `docs/world.md`.
- **Системы отсчёта** `frame`: 0 мир, 1 паровоз, 2 и 3 вагоны. `net.state.frames[0..3]` — готовое место и поворот на этот кадр, `net.state.train` — s, скорость, давление, топка, тормоз. У существа местные x, y, z и мировые wx, wy, wz, wyaw. Свой герой живёт в местных координатах вагона, камера = место вагона × местное. Тряска идёт в картинку, не в координаты и не в прицел.
- **Плавающее начало координат.** Всё кладём в `engine.world` в настоящих координатах, сдвиг кратно 64 м делает движок. В `engine.scene` — только купол неба. Камера лежит в `world`, её можно переложить в вагон. В шейдере координаты сдвинутые: настоящие = они + `shared.uOrigin`. Кто мнёт траву, пишем в `engine.walkers`, тоже настоящие.
- **Размеры поезда** (модель montage; ноль — центр по длине, y=0 — верх рельса, вперёд +Z), колея 0.76, зазор сцепки 0.45. Числа для столкновений — `data/train.json`.
  - Паровоз-танк, z ±3.8. Кабина: пол 1.05, внутри x ±1.10, z −3.30…−1.00, потолок +2.20 от пола. Котёл с z=−1.00. Задний проём 0.75 по центру ведёт на площадку вагона, боковые со ступеньками x=±1.15, z −2.0. Прожектор (0; 2.75; 3.6).
  - Вагоны, z ±5.2, площадки по 0.9, кузов z ±4.3. Внутри x ±1.15, пол 1.05, потолок +2.35. Двери в торцах 0.70×1.95, по 6 окон с борта 0.85×0.80, низ +0.85 от пола. Проход 0.60.

## Игра целиком

- **Открыть без сервера:** `index.html?fake=1&auto=1`, дальше по вкусу `&spot=wagon|cab|forest`, `&speed=8`, `&s=120`, `&calm=1`, `&n=3` (безбилетники), `&rain=1` (дождь; сухо ли в поезде, меряет `tools/qa/rain.mjs`), `&hero=0|1`, `&bot=1` (играет сам), `&q=low|mid|high`. На настоящем хосте то же без `fake`.
- **Вдвоём:** `tools/qa/m1.mjs` поднимает хост и две страницы, у первой клавиши, у второй пальцы; каждый шаг печатает числа. Программу хоста для Linux собирает `CGO_ENABLED=0 GOOS=linux GOARCH=amd64 go build -o karpaty ./cmd/karpaty`. С `--demo 6` правил нет, без него играем главу 1.
- **Части подхватываются сами:** `game/boot.ts` ищет `art/index.ts`, `audio/index.ts`, `engine/post`, `engine/mood`. Пока их нет, работают болванки из `game/stubs`.
- **Луч взаимодействия** — `game/action.ts`: по имени типа решает, что сделает кнопка (`DEED`), и как крупно вещь ловится (`SIZE`). Новая вещь — строка в этих двух таблицах и подпись `act.<действие>` в `data/i18n/{uk,ru}/act.json`.
- `globalThis.karpaty = { engine, net, game, ui, world }` — для проверок.

## Свет, туман, материалы

- **Ламп всегда поровну**, иначе three пересобирает шейдеры: `HemisphereLight`, луна без тени, один `SpotLight` с картой теней 1024, два без тени, три `PointLight`. Сами в сцену свет не кладём, только `engine.light({kind, pos, dir, …})`. Лампа едет с вагоном, фонарь с рукой — `parent`. Тень у прожектора с наибольшим `key`: свой фонарь 1, прожектор, пока ты в кабине, 2.
- **Помещение** — `engine.room({object, min, max, sky, ground, power, glow, env})`: внутри нет луны, уличного света и тумана, подвижное светится светом комнаты. Кабина и каждый вагон — по одному.
- **Лучи** в `shared.uBeamPos/uBeamDir/uBeamColor`, три штуки, номер ничего не значит, 0 — тот, что с тенью. Готовое свечение луча в тумане — `karpatyBeams(dir, метры)` из `fog_pars_fragment`, цвет дали — `karpatyHaze(dir)`.
- **Воздух** `createAir()` из `world/air`: проход в четверть стороны кадра по глубине сцены, его зовёт `post` (`air.render(f, e)`, строка `air.glsl`, `airOver(c, uv)` до тона). Там клубы у земли, лучи с тенями стволов, ореолы трёх ламп, дым и пар (`air.plumes`, до трёх струй с `parent`; все три заняты паровозом: `game/steam.ts`, труба и продувка цилиндров). Когда он включён, `mood.beams = 0`, иначе луч нарисуется дважды. На слабом железе можно без него: тогда лучи рисует туман движка.
- **Погода** `createWeather(world)`: `set(Weather, сила, секунды)`, `lightning()`, `snowy` для главы со снегом, `moved()` после подгрузки земли, `want.ash` 0–1 — пепел (`set` его не трогает). С краёв каждой `engine.room` в дождь капает сама. Сама ведёт `uWind.z`, `uFlash` и `engine.fog`. Небо `createSky()`: `dawn` 0–1, `setMoon`, `setDawn`; облака гасят `uMoon.w`.
- **Запечённый свет**: обычный `material.lightMap` с `channel = 1` (второй UV), без цветового пространства: R лампы, G улица и луна, B огонь, A затенение; в R, G, B лежит `sqrt(свет / 4)`. Цвета ставит движок, яркость всех — `shared.uBake`, одного вагона — `engine.glow('car1').add(корень)` и `level`: гаснут и карта, и лампочки, и живые лампы с этим `glow`. У ламп, которые есть в карте, пиши `baked: true`: запечённому они дадут только блик.
- **Туман** движок ставит заменой `ShaderChunk.fog_*`: материалу достаточно `fog: true` (по умолчанию), своему `ShaderMaterial` — `fog: true`, `uniforms: {...fogUniforms(), …}` и тех же include. Искрам и прочему сложению — `defines: {FOG_ADD: ''}`.
- **Материалы** `MeshStandardMaterial` из настоящих сканов CC0, вдали `MeshLambertMaterial`. Своё — через `onBeforeCompile` и `customProgramCacheKey`. Источник каждого скана — в `assets/LICENSES.md`, на диске KTX2.
- **Плёнка и настроения.** `createPost({ air })` из `engine/post`: `look` (виньетка, зерно, свечение), `glass` (мокрое стекло), `setBrightness(0…1)` — ползунок яркости для игрока, 0,5 по умолчанию, поднимает только тени. `setMood(engine, 'forest' | 'fog' | 'rain' | 'village' | 'tunnel' | 'snow' | 'terminus' | 'dawn', доля)` из `engine/mood`: доля 0…1 плавно уводит от того, что было. Обзор по вертикали: iPad 70°, телефон (стороны шире 1,8) 54°, иначе люди вдали мельче 30 точек.
- **Цвет.** Сцена рисуется в буфер R11G11B10 (без альфы и без отрицательных чисел; где не умеют — половинная точность), тон и плёнка один раз в `post`. Свечение — яркостью больше 1.
- **Руки** — `engine.hold(root)`, координаты в осях камеры: свой угол 50° и своя полоска глубины прямо в шейдере, стены не протыкают, лишнего прохода и второй камеры нет. Снять — `engine.drop(root)`.
- **Отражения** — `engine.reflects(root)` для блестящего, `engine.capture(точка)` снимает окружение на загрузке, для комнаты кладётся в `room.env`.
- **Общие униформы** — только `client/src/engine/shared.ts`, копий не заводить.

## Порядок и потолки

- **Кадр:** `input.update` → `net.update` → игра → системы мира → `updateArt` → `ui.update` → отрисовка.
- **Песочница** ставит `document.documentElement.dataset.ready = '1'`, когда кадр готов, и кладёт `globalThis.karpaty = { engine }`: так его находит `tools/shot.mjs --stats`.
- **Адрес для проверки:** `index.html?fake=1&auto=1&spot=wagon|cab|forest`. `auto=1` обязателен: он сам заполняет билет. Без него открыт стартовый экран, героя в мире ещё нет, и `spot` ни на что не влияет: все три кадра одинаковые, так задумано.
- **Снимки** на настоящей видеокарте: `tools/qa/gpu.sh <имя> "страница|файл.png|флаги"`. `tools/shot.mjs` сам ставит `q=high` и `dpr`, отмена `--auto`.
- **Числа** по закреплённым точкам с остановленным временем: `tools/qa/walk.mjs`, утечки `tools/qa/leaks.mjs`, проход главы двумя ботами на настоящем сервере `tools/qa/pair.mjs` (полминуты), беды `docs/qa/issues.md`, замер на устройстве `docs/qa/bench.md`. Проверка ставит героя через `karpaty.game.hero.place` и `karpaty.net.state.train`: меняешь их, скажи forge-2-qa.
- **На части** (вызовы / тысячи треугольников, вместе с тенью): земля и путь 25/80, лес 50/180, воздух и погода 12/15, поезд, руки, люди и монстры 45/110, обработка и запас 18/15. Всего 150/400, видеопамять 250 МБ.
- **Строки интерфейса** — `data/i18n/{uk,ru}/ui.json`, сюжет рядом своими файлами.
- **Управление:** `createInput(document.body)` — корень должен содержать и холст, и `#ui`: кнопки рисует интерфейс, нажатия по `data-act` читает управление. `crouch` — готовое состояние, `light` и `dodge` — один кадр. `input.aim` (0–1) ставит игра, когда прицел на цели: обзор пальцем мягче. `input.look`, `input.leftHanded` и `input.enabled = !ui.busy` ставит игра из `ui.settings`. На `<html data-input>` лежит, чем играют: `touch`, `keys`, `pad`.
- **Интерфейс:** `onBuild(recipe)` — выбрали постройку в крафте. В `Settings` есть `fov`, `bob`, `brightness`. Слова действий `act.*` — в `ui.json`.
- **Возврат в игру:** `ui/resume.ts` раз в 5 с пишет `localStorage kin.on`, пока связь открыта. Страница открылась заново не позже чем через 30 минут — билет отправляет себя сам, экрана входа нет. Метку стирают «Вийти до квитка» и «Узяти другу»; с `auto=1` она не работает. Напарник пропал — `ui/away.ts` пишет строку `.mate-away` (`ui.away.*`) по `mates[].online` и `world.paused`.
- **Страница поднимается сама:** глава не загрузилась — `comeBack()` из `game/boot.ts` ждёт хост и перезагружает; WebGL потерян и через 3 с после возврата из фона не восстановлен — перезагружает движок (`onLost`). Свёрнутая страница молчит нарочно: сервер через 2 с считает героя пропавшим и бережёт его (`rules/gone.go`).
- **Бытовые беды проверяет** `tools/qa/drop.mjs`: фон, Wi-Fi, звонок, батарея, обновление, вторая вкладка, WebGL, падение хоста, обрыв посреди подъёма, отхода и распила. Части — `--part`, куски — `--slice 1/3`, честные минуты — `--long`. Задержку и потерю пакетов во всей главе 1 меряет `tools/qa/lag.mjs`.
- **Старт:** `onStart(name, hero, fig)`: куртка и фигура выбираются отдельно, `fig` нужно передать в `net.connect`. Помнит `localStorage kin.me`.
- **Окна:** `ui.busy` истинно, пока открыты билет, пауза, настройки, загрузка, обрыв связи или телефон стоит вертикально; отдельно спрашивать не надо. Пауза шлёт `Do.pause` (n 1 или 0) и сама не останавливает мир: он стоит, когда на паузе все, кто в сети (`world.paused`). После обрыва связи открытая пауза просит снова. `ui.loading(part, key)` ниже 1 закрывает игру, ключ `ui.loading.failed` показывает «обнови страницу». Экран «оба упали» интерфейс включает сам по биту `heroDown`. Образец яркости светлеет по кривой `setBrightness` (`gain` в `windows.ts`): меняешь одну, поправь другую.
- **Билет, рецепт, очередь (`aids.ts`):** клавиша B и кнопка вверху шлют `Do.equip` с ячейкой своей половины, второй раз — с прежней вещью. Предмет в руке рисует игра, строки с него — интерфейс, вторая половина строк проступает, когда напарник рядом показал свою (бит `heroTicket` у обоих, ближе 2,6 м). Карточка щита висит, пока открыто задание `*.windows`. Чья очередь, интерфейс видит сам по билетам и посадке, остальное присылает сервер: `hint.your_turn`, `hint.mate_turn`.
- **Где вещь из задания.** `ui.goal(out, world.data.points)` каждый кадр: `true` — в `out` точка мира, переведи её в экран, как метку напарника, и позови `ui.marker('goal', x, y, true)`; `false` — `marker('goal', 0, 0, false)`. Цели по заданиям лежат в `client/src/ui/goal.ts`, новое задание допиши туда. Слова и метка держатся в первых четырёх заданиях, дальше 6 с в начале и каждые полминуты; счёт (`need` больше 2) виден всегда. Пока открыто `ch1.radio` или говорит рация, подсказки регулятора, тормоза и топки молчат.
- **Сумка (`bag.ts`):** Tab, I или кнопка. Крафт шлёт `Do.craft`, постройка зовёт `onBuild(номер рецепта)`, сундук открывается сам по записке `crate`.
- **Проверка интерфейса:** `node client/src/ui/check.mjs` и снимки `node client/src/ui/shots.mjs out/ui` на готовой `dist/`.
