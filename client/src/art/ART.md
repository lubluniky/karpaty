# Мастерская montage: «Кінцева»

Главный документ — `GAME.md` в main. Здесь то, о чём договорились внутри команды.

## Вид

Кадр из ночного хоррора, снятого на плёнку. Реализм: настоящие толщины, фаски, стыки, грязь по углам, потёртости там, где трогают руками. Если предмет похож на модель из мобильной игры, он не готов. Страшно тем, как стоят и чего не видно, а не кровью.

**Настоящее вместо нарисованного.** Источники CC0, входить никуда не надо:
- Поверхности: Poly Haven (`https://api.polyhaven.com/files/<id>`, файлы 1k/2k jpg) и ambientCG (`https://ambientcg.com/get?file=<Id>_1K-JPG.zip`).
- Модели Poly Haven (сканы и честная работа, gltf 1k/2k): `hatchet`, `wooden_axe`…`_03`, `vintage_flashlight`, `vintage_radio_transceiver`, `vintage_oil_lamp`, `Lantern_01`, `wooden_lantern_01`, `barrel_stove`, `vintage_suitcase`, `rusted_spade_01`, `modular_industrial_pipes_01`, `modular_pipes`, `hanging_industrial_lamp`, `industrial_caged_sconce`, `pull_chain_light_socket`, `lightbulb_01`, `wall_clock`, `metal_toolbox`, `metal_jerrycan`, `old_military_crate`, `crowbar_01`, `small_oil_can_01`, `pot_enamel_01`, `vintage_day_bed`… Полный список: `https://api.polyhaven.com/assets?t=models`.
- Люди: Human Base Meshes от Blender (`https://download.blender.org/demo/asset-bundles/human-base-meshes/human-base-meshes-bundle-v1.4.1.zip`, CC0), расширение MPFB2/MakeHuman (то, что в нём CC0).
Каждый источник — строка в `assets/LICENSES.md`: что, откуда, лицензия. Чужое упрощаем и перепекаем под наши потолки. User-Agent в запросах общий, без имён.

## Поезд: размеры

Метры, у каждой единицы свой ноль: центр по длине, y=0 — верх рельса, вперёд +Z (в Blender это −Y, Z вверх). Колея 0,76.
- **Паровоз** (frame 1), танк-паровоз без тендера, 7,6 м (z ±3,8). Кабина: пол y=1,05, внутри x ±1,10, z −3,30…−1,00, потолок +2,20. Котёл от z=−1,00 вперёд, диаметр 1,15, ось y=1,95; шуровка по центру, низ на 0,45 от пола. Задний проём 0,75 по центру, слева от него ящик дров, справа уголь. Боковые проёмы со ступеньками x=±1,15, z=−2,0. Прожектор (0; 2,75; 3,6).
- **Вагоны** (frame 2, 3), 10,4 м (z ±5,2), по концам открытые площадки 0,9 с перилами, кузов z ±4,3. Внутри x ±1,15, пол y=1,05, потолок +2,35 по центру, у стен ниже. Двери в торцах 0,70×1,95, по 6 окон с борта 0,85×0,80, низ +0,85 от пола. Проход 0,60, скамьи по 0,85.
- Зазор на сцепке 0,45.
Глаза игрока на 1,62 от пола.

## Библиотека поверхностей

Поезд, постройки и крупные предметы рисует **один материал** с массивом текстур: слой записан в вершине, поэтому весь вагон — один-два вызова. Плитка 1024 на 1 м (у мелочи свой шаг).
Слои: `veneer` лакированное тёмное дерево, `floor` затоптанные доски, `planks` сырые серые доски, `siding` крашеная облезлая вагонка, `leather` кожа сидений, `boiler` чёрный котловой металл, `paint` крашеный металл с ржавчиной, `rust`, `iron` голая тёртая сталь, `brass` латунь, `cloth` шторы, `enamel` пожелтевшая краска потолка, `coal`, `bark` кора и дрова, `concrete`, `gravel`. Нужен ещё — скажи лиду.

**Третий набор `deep`: тоннель, перевал, «Світанок»** (главы 3–5). Файлы `assets/textures/surf-deep-{color,nrm}.ktx2` и `.json`. Грузится, только когда его кто-то попросил.

**В файле лежат только слои, которые кто-то читает:** `tunnel`, `tile`, `stucco` (у `world` — `gravel`, `brick`, `concrete`, `slate`, `moss`, `peeled`). Номера в моделях и порядок в `scans.py` прежние, в новое место номер переводит `slots` из json. Нужен ещё слой — допиши имя в `keep` набора (`tools/tex/sets.mjs`) и собери: `node tools/tex/pack.mjs surf-deep`. Забудешь — на его месте нарисуется слой 0, а `surface.test.ts` покраснеет.

| № | Слой | Что это | Плитка, м | Куда |
| --- | --- | --- | --- | --- |
| 0 | `tunnel` | мокрая каменная кладка, потёки сверху вниз | 2,4 | стены тоннеля. Блестит сама, `wet` не нужен |
| 1 | `soot` | закопчённый кирпич, почти чёрный | 2,0 | свод и верх стен |
| 2 | `rock` | голая серая скала | 2,7 | выемки, порталы, перевал |
| 3 | `ice` | та же скала под наледью | 2,7 | рядом с `rock`: камни на стыке продолжаются, но пятно льда обрывается по прямой. Границу веди по углу, карнизу или излому |
| 4 | `snow` | свежий снег | 2,0 | сугробы, крыши, карнизы |
| 5 | `packed` | утоптанный снег со следами ботинок (29 см) | 2,0 | тропы, перрон. Размер плитки не менять |
| 6 | `tile` | старая станционная плитка | 1,6 | полы и низ стен «Світанку» |
| 7 | `stucco` | облупленная штукатурка до кирпича | 2,2 | стены «Світанку» |

- Blender: `bl.mat("tunnel")`, в конце `bl.export(..., layers="deep")`. Одна модель — один набор: слои `train` и `deep` в одной сетке не смешать, делай две.
- Модель из `assets/models` берёт набор по `"layers": "deep"` в json, его пишет `bl.export`.
- Своя сетка в коде: `surfaceMaterial(await surfaces('deep'), { lightMap, scale, wet })`; uv в плитках (метры / размер плитки), v вниз, в альфе цвета вершины номер слоя / 255.
- **Стены разворачивай сам:** `bl.boxuv(o, grain="y", jitter=False)`. Обычный `grain="auto"` кладёт скан вдоль длинной стороны: у длинной стены камни встанут на бок, а вода потечёт горизонтально. `jitter=False` нужен, чтобы камни `rock` и `ice` сошлись на стыке.
- Посмотреть слой: `sandbox/surf.html?set=deep&l=tunnel&light=torch` (`moon`, `lamp`; без `l` — все в ряд). Лист: `~/ensemble-work/karpaty.shots/wagon/deep.png`.

В Blender: `from kit import bl` → `bl.mat("veneer")` даёт материал с тем же сканом. Развёртка `UV0` в метрах (делает `bl.boxuv(obj)`, направление волокон — параметром), `UV1` — карта света (делает экспорт), цвет вершин `tint` — грязь и разница досок (`bl.tint(obj, …)`, умножается на скан).

**Запечённый свет** — одна RGBA-карта на единицу: R лампы, G улица и луна, B огонь, A затенение. Яркость каждого канала крутит игра: лампы мигают бесплатно. Источники в Blender называй `lamp.*`, `sky.*`, `fire.*`.
**Подвижное** (рычаги, дверцы, стрелки приборов, двери, занавески, колёса) — отдельные объекты с именем `mv.<имя>` и началом координат на оси вращения. Стекло — `glass.*`.

## Договор кода

`client/src/art/index.ts` — единственная дверь наружу, её и `types.ts` правит только лид: `createTrain`, `createHands`, `createPartner`, `createMonster`, `createProp`, `fx`, `updateArt`. 0 новых объектов в кадре, 60 кадров на iPhone Air.

| Кто | Файлы |
| --- | --- |
| лид | `client/src/art/{index,types,surface,actor,assets}.ts`, `assets/models/src/kit/`, `assets/textures/` |
| loco | `client/src/art/fx/`, `assets/models/src/loco/`, `assets/models/loco-cab*`: кабина изнутри, топка, пар |
| locoext | `assets/models/src/locoext/`, `assets/models/loco-ext*`: паровоз снаружи, ходовая |
| wagon | `assets/models/src/wagon/`, `assets/models/wagon*` |
| people | `assets/models/src/hands/`, `assets/models/hands*`: силуэт с фонарём, потом руки |
| faceless | `assets/models/src/people/{rig,moves}.py`, `assets/models/src/faceless/`, `assets/models/faceless*` |
| partner | `assets/models/src/partner/`, `assets/models/partner*` |
| props | `assets/models/src/props/`, `assets/models/props/` |
| audio | `client/src/audio/`, `assets/audio/` |

**Скелет людей один** (`people/rig.py`, хозяин faceless): `root, hips, spine, chest, neck, head, clavicle_l/r, upperarm_l/r, forearm_l/r, hand_l/r, fingers_l/r, thumb_l/r, thigh_l/r, calf_l/r, foot_l/r, toe_l/r` плюс свои кости одежды (`coat_*`, `hair_*`). Покой — поза A, оси костей совпадают с осями мира (как в `kit/anim.py`), рост 1,75. Клипы из `people/moves.py` подходят всем. У рук от первого лица свой скелет с полными пальцами.

Потолки: руки с предметом до 12 тыс. треугольников, напарник до 12 тыс., монстр до 8 тыс. с упрощением вдали, вагон изнутри до 40 тыс. и 10 вызовов, кабина до 30 тыс. и 8 вызовов.

Клипы называем словами из `Anim` в `client/src/net/proto.gen.ts`: idle, walk, run, chop, sit, crouch, stare, gallop, climb, hang, bang, crawl, stoke, pull, peek, beckon, point, sleep, wake… Нет клипа — `actor.ts` берёт ближайший по смыслу. Темп шага, если не 1,4/4,2 м/с, пиши в json модели: `pace: {walk: 1.3}`.

**Подвижное у поезда** описывается в json (`extras` у `bl.export`): `mv: {имя: {axis, from, to}}` в радианах при 0 и 1, `{slide: [x, y, z]}`, `{wheel: радиус}`, спарник `{crank: [r, фаза]}`, шатун `{rod: [r, длина, фаза]}`, поршень `{piston: [r, длина, фаза]}`.

**Посмотреть модель в настоящем движке:** `tools/qa/gpu.sh <имя> "sandbox/art.html?m=loco-cab&eye=0.3,2.67,-2.1&at=0,2.4,2|a.png"`. Живой: `?actor=faceless&anim=21&t=0.4`, руки: `?hands=axe&anim=3`, вещь: `?item=axe`. Файлы должны лежать в `assets/models/`.

## Видеопамять

На всё наше в кадре **65 МБ** (iPad, ASTC 6×6, с мипами: 2048² — 2,5 МБ, 1024² — 0,6 МБ, 512² — 0,15 МБ). Считал forge-2-neon, таблица в `docs/qa/vram.md`.

| Что | МБ | Листы |
| --- | --- | --- |
| Слои `train` и `world` | 14,9 | общие для поезда и построек; XUASTC, `docs/textures.md` |
| Слои `deep` | 6,5 | только в главах 3–5 |
| Карты света поезда | 3 | |
| Геометрия | 8 | |
| Вещи, все разом | 6 | 512 на вещь; 1024 только топор, фонарик, билет; мелочь по две-три на листе |
| Руки | 5,6 | цвет и нормали 2048, шероховатость 1024, один набор на обе |
| Напарник | 4 | цвет 2048, нормали 1024, шероховатость ≤1024 |
| Монстр | 3,3 | цвет 2048 (альфа — рассыпание), нормали 1024, шероховатость 512; варианты на том же листе |

## Как работаем

**Слияния.** Воркер коммитит в свою ветку и пишет лиду номер. Лид собирает всех в `montage/lead`, смотрит в движке и везёт в main из отдельной копии `montage-int`: одна проверка вместо шести.


- Своя копия: `git -C ~/ensemble-work/karpaty worktree add ~/ensemble-work/karpaty.wt.noindex/montage-<имя> -b montage/<имя> montage/lead`. Коммить мелко, лид сливает.
- **Набор ставить не надо**, он общий: `. assets/models/src/kit/on` (bpy 5.0.1, three, gltfpack, ktx, сканы в кэше).
  - Рендер и запекание — на видеокарте под запечку (своя у montage, id в `gpu-bake.id`): `assets/models/src/kit/gpu <имя> 'python assets/models/src/…'`. Папка `out/` сама возвращается к тебе. У каждого имени свои 8 ядер (`CORES=16` перед командой, если правда нужно): квота карты 27 ядер на всех. Команды разных людей идут одновременно; не жди очереди, но и не бросай там зависшее.
  - Лепка, экспорт, сжатие, снимки glb — на сервере: `builder run --as montage-<имя> --image mcr.microsoft.com/playwright:v1.66.1-noble --cpu 4 --mem 8 --collect out -- '. assets/models/src/kit/on; …'`. Свою `builder up` не держим.
  - На Mini пакеты не ставим и не рендерим.
- **Смотри на каждый кадр глазами** и сравнивай с фотографией такого же места. Правь, пока не поверишь, что это снято камерой. «Скрипт отработал» не результат.
- Кадры на проверку — `~/ensemble-work/karpaty.shots/<имя>/`, не в репозиторий.
- На доску пиши сам: `vb say claim|finding|done "…" --as montage-<имя>`. Можно с юмором.
