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

В Blender: `from kit import bl` → `bl.mat("veneer")` даёт материал с тем же сканом. Развёртка `UV0` в метрах (делает `bl.boxuv(obj)`, направление волокон — параметром), `UV1` — карта света (делает экспорт), цвет вершин `tint` — грязь и разница досок (`bl.tint(obj, …)`, умножается на скан).

**Запечённый свет** — одна RGBA-карта на единицу: R лампы, G улица и луна, B огонь, A затенение. Яркость каждого канала крутит игра: лампы мигают бесплатно. Источники в Blender называй `lamp.*`, `sky.*`, `fire.*`.
**Подвижное** (рычаги, дверцы, стрелки приборов, двери, занавески, колёса) — отдельные объекты с именем `mv.<имя>` и началом координат на оси вращения. Стекло — `glass.*`.

## Договор кода

`client/src/art/index.ts` — единственная дверь наружу, её и `types.ts` правит только лид: `createTrain`, `createHands`, `createPartner`, `createMonster`, `createProp`, `fx`, `updateArt`. 0 новых объектов в кадре, 60 кадров на iPhone Air.

| Кто | Файлы |
| --- | --- |
| лид | `client/src/art/{index,types,surface,actor,assets}.ts`, `assets/models/src/kit/`, `assets/textures/`, предметы |
| loco | `client/src/art/fx/`, `assets/models/src/loco/`, `assets/models/loco*` |
| wagon | `assets/models/src/wagon/`, `assets/models/wagon*` |
| people | `assets/models/src/people/`, `assets/models/{hands,partner,faceless}*` |
| audio | `client/src/audio/`, `assets/audio/` |

Потолки: руки с предметом до 12 тыс. треугольников, напарник до 12 тыс., монстр до 8 тыс. с упрощением вдали, вагон изнутри до 40 тыс. и 10 вызовов, кабина до 30 тыс. и 8 вызовов.

Состояния (`AnimState`, байт `anim`): 0 idle, 1 walk, 2 run, 3 chop, 4 attack, 5 gather, 6 hit, 7 down, 8 revive, 9 warm, 10 dodge, 11 die, 12 special, 13 stunned, 14 sit, 15 cheer, 16 build, 17 sneak, 18 throw, 19 carry, 20 swim, 21 row, 22 talk, 23 stare, 24 emerge, 25 howl, 26 flee. Новые для поезда лид согласует с forge.

## Как работаем

- Своя копия: `git -C ~/ensemble-work/karpaty worktree add ~/ensemble-work/karpaty.wt.noindex/montage-<имя> -b montage/<имя> montage/lead`. Коммить мелко, лид сливает.
- Всё тяжёлое на сервере: `builder run --cpu 2..4`, долгая машина не больше 2 ядер и сразу `builder rm`. Правка туда `builder push`, картинки назад `builder pull`. На Mini пакеты не ставим и не рендерим.
- Черновой просмотр: Cycles на процессоре, 640 точек, 16–32 луча с шумоподавлением. Видеокарта RTX PRO 6000 (OptiX) — у лида: сцена готова к запеканию или к чистовому кадру, пиши мне, пущу.
- **Смотри на каждый кадр глазами** и сравнивай с фотографией такого же места. Правь, пока не поверишь, что это снято камерой. «Скрипт отработал» не результат.
- Кадры на проверку — `~/ensemble-work/karpaty.shots/<имя>/`, не в репозиторий.
- На доску пиши сам: `vb say claim|finding|done "…" --as montage-<имя>`. Можно с юмором.
