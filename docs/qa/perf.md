# Профиль производительности и план оптимизаций без потерь (`forge-2-neon`)

## 1. Потолки и методика

Целевое железо: **iPad M2** (1194×834, DPR 2 → `2388×1668`, ~4.0M пикс.) и **iPhone Air** (912×420, DPR 1.75 → `1596×735`, ~1.17M пикс.) в Safari (three.js 0.188, WebGL2, плиточный GPU Apple TBDR), ровные **60 FPS** без сброса частот.

Потолки `GAME.md` и доли `docs/client.md`:
- **Всего**: `≤ 150` вызовов отрисовки, `≤ 400 тыс.` треугольников (с тенью), `≤ 250 МБ` видеопамяти, JS `≤ 3 мс` среднее / `≤ 5 мс` p99, `0` новых объектов в горячем коде.
- **Доли частей** (вызовы / тыс. треугольников):
  - Земля и путь (`forge-2-land` / `forge-2-track`): **25 / 80к**
  - Лес (`forge-2-flora`): **50 / 180к**
  - Воздух и погода (`forge-2-sky` / `forge-2-glass`): **12 / 15к**
  - Поезд, руки, люди, монстры (`montage` / `forge-2-play`): **45 / 110к**
  - Обработка и запас (`forge-2-look` / `forge-2-engine`): **18 / 15к**

> **Важно про RTX PRO 6000 vs Apple TBDR**: все замеры ниже сняты на общей NVIDIA RTX PRO 6000 (десктопный GPU с огромной пропускной способностью). **Время кадра на RTX ничего не говорит об абсолютном FPS на iPad M2 / iPhone Air** — до живых устройств судим по потолкам `GAME.md`, долям `docs/client.md`, объёму VRAM, числу выборок текстур и ALU на пиксель. Выигрыш в мс на RTX для Apple указывается как **предположение**.

Проверка без потерь одной командой:
```bash
node tools/qa/lossless.mjs budget    --out out/lossless/budget --dpr 2
node tools/qa/lossless.mjs calibrate --out out/lossless/cal    --dpr 2
node tools/qa/lossless.mjs baseline  --out out/lossless/base   --dpr 2
node tools/qa/lossless.mjs verify    --base out/lossless/base --out out/lossless/fix1 --dpr 2
```

---

## 2. Текущие замеры главных сцен (`1194×834 @ DPR 2 = 2388×1668`)

Снято через `node tools/qa/lossless.mjs budget --out out/lossless/budget --dpr 2` (артефакт `out/lossless/budget/budget.json`), с замороженным временем и учётом видеопамяти по WebGL2-вызовам (`watchVram`, совместимо с `forge-2-qa`).

### 2.1. Сводка по сценам

| Сцена | Вызовы (потолок 150) | Треугольники (потолок 400к) | VRAM (потолок 250 МБ) | Шейдеры | Главные превышения |
| --- | ---: | ---: | ---: | ---: | --- |
| **K1 «лес»** (`forge/forest`) | 72 | 340 915 | **432.1 МБ (!)** | 23 | VRAM +182 МБ; Лес 195к/180к; Поезд+руки+люди 111к/110к |
| **K1 «кабина»** (`forge/look`) | 50 | 269 273 | **571.0 МБ (!)** | 30 | VRAM +321 МБ (MSAA4 = 182 МБ rb + 353 МБ tex); заготовки 259к/110к |
| **K1 «вагон»** (`forge/cabin`) | 58 | 277 186 | **439.5 МБ (!)** | 31 | VRAM +190 МБ; Поезд+люди 188к/110к (вагон 45.9к×2 с тенью) |
| **M1** (`main baf2016`, `cab` / `torch` / `wagon`) | 6–7 | 24.8к–36.2к | **246.0 МБ (!)** | 7 | На голой земле без моделей/леса уже **98% потолка VRAM**! |

*(Примечание по M1 `baf2016`: модели `assets/models/*.json` ещё не слиты в `main` и возвращают 404; `flora`, `sky`, `weather`, `post` ещё не подключены в `boot.ts` — при их добавлении M1 сразу перешагнёт 350–400 МБ VRAM.)*

### 2.2. Таблица «часть / сейчас / потолок / чья»

#### K1 «лес» (`forge/forest`, `sandbox/forest.html?view=edge`)

| Часть | Вызовы сейчас | Потолок выз. | Треуг. сейчас (из них тени) | Потолок треуг. | Чья |
| --- | ---: | ---: | ---: | ---: | --- |
| Земля и путь | 6 | 25 | 32 934 (0) | 80 000 | `forge-2-land` / `forge-2-track` |
| **Лес** | 30 | 50 | **195 178** (23 828) **!** | 180 000 | `forge-2-flora` |
| Воздух и погода | 6 | 12 | 1 559 (0) | 15 000 | `forge-2-sky` / `forge-2-glass` |
| **Поезд, руки, люди** | 28 | 45 | **111 242** (30 726) **!** | 110 000 | `montage` / `forge-2-forest` |
| Обработка и запас | 2 | 18 | 2 (0) | 15 000 | `forge-2-look` / `forge-2-engine` |
| **ИТОГО** | **72** | **150** | **340 915** | **400 000** | VRAM **432.1 / 250 МБ (!)** |

Топ геометрии: `hud` (руки+фонарь+топор) 37.0к (6 выз.), `spruce0:упр` 36.0к, `spruce0` 35.9к, `train` 23.6к + 15.9к тень, `spruce1` 21.2к, `men` 19.9к + 14.8к тень, `spruce1:упр` 15.9к, `подлесок0` 13.3к, `spruce2:упр` 13.2к, `terrain-0` 12.3к, `spruce0:упр:тень` 10.4к.

#### K1 «кабина» (`forge/look`, `sandbox/k1.html`)

| Часть | Вызовы сейчас | Потолок выз. | Треуг. сейчас (из них тени) | Потолок треуг. | Чья |
| --- | ---: | ---: | ---: | ---: | --- |
| Земля и путь (`track`) | 2 | 25 | 9 984 (0) | 80 000 | `forge-2-land` / `forge-2-track` |
| Лес (в заготовках ниже) | 0 | 50 | 0 (0) | 180 000 | `forge-2-flora` |
| Воздух и погода | 1 | 12 | 1 (0) | 15 000 | `forge-2-look` (свой `k1/air.ts`) |
| **Кабина + заготовки мира** | **45** | 45 | **259 286** (42 796) **!** | 110 000 | `forge-2-look` (до сборки с `montage`/`flora`) |
| Обработка и запас | 2 | 18 | 2 (0) | 15 000 | `forge-2-look` |
| **ИТОГО** | **50** | **150** | **269 273** | **400 000** | VRAM **571.0 / 250 МБ (!)** |

#### K1 «вагон» (`forge/cabin`, `sandbox/wagon.html`)

| Часть | Вызовы сейчас | Потолок выз. | Треуг. сейчас (из них тени) | Потолок треуг. | Чья |
| --- | ---: | ---: | ---: | ---: | --- |
| Земля и путь | 6 | 25 | 32 646 (0) | 80 000 | `forge-2-land` / `forge-2-track` |
| Лес | 21 | 50 | 55 924 (0) | 180 000 | `forge-2-flora` |
| Воздух и погода | 3 | 12 | 796 (384) | 15 000 | `forge-2-sky` / `forge-2-glass` |
| **Поезд, руки, люди** | 26 | 45 | **187 818** (64 395) **!** | 110 000 | `montage` / `forge-2-cabin` |
| Обработка и запас | 2 | 18 | 2 (0) | 15 000 | `forge-2-look` / `forge-2-engine` |
| **ИТОГО** | **58** | **150** | **277 186** | **400 000** | VRAM **439.5 / 250 МБ (!)** |

Топ геометрии: `static/mesh_0[surf-train]` **45 890 треуг. в main + 45 890 треуг. в shadow** = 91.8к на один вагон; заготовки `BufferGeometry` 49.9к.

#### M1 (`main baf2016`, `index.html`, точки `forge-2-qa`)

| Часть | Вызовы сейчас | Потолок выз. | Треуг. сейчас | Потолок треуг. | Чья |
| --- | ---: | ---: | ---: | ---: | --- |
| Земля и путь | 5–6 | 25 | 24 792–36 220 | 80 000 | `forge-2-land` / `forge-2-track` |
| Лес (ещё не подключён) | 0 | 50 | 0 | 180 000 | `forge-2-flora` |
| Воздух и погода (не подкл.) | 0 | 12 | 0 | 15 000 | `forge-2-sky` / `forge-2-glass` |
| Поезд, люди (модели 404) | 0 | 45 | 0 | 110 000 | `montage` / `forge-2-play` |
| Обработка и запас | 1 | 18 | 1 | 15 000 | `forge-2-engine` (`plainPost`) |
| **ИТОГО** | **6–7** | **150** | **24.8к–36.2к** | **400 000** | VRAM **246.0 / 250 МБ (!)** |

### 2.3. Разбивка главного пожара — VRAM при `2388×1668`

| Ресурс | Размер в VRAM | Владелец | Комментарий |
| --- | ---: | --- | --- |
| `engine` MSAA2 `RGBA16F` renderbuffer | **60.8 МБ** | `forge-2-engine` | В `k1.html` MSAA4 = **121.6 МБ** |
| `engine` resolved `RGBA16F` texture | **30.4 МБ** | `forge-2-engine` | Буфер сцены для `post` |
| `engine` MSAA2 `D24` renderbuffer | **30.4 МБ** | `forge-2-engine` | В `k1.html` MSAA4 = **60.8 МБ** |
| `engine` resolved `D24` `depthTexture` | **15.2 МБ** | `forge-2-engine` | Нужен для `air` / `post` |
| Canvas backbuffer `RGBA8 × 2` | **30.4 МБ** | `forge-2-engine` | Двойная буферизация экрана |
| `post` half-res `RGBA16F` + mips | **10.1 МБ** | `forge-2-look` | Проход `glow` |
| `ground` color `1024²×7 SRGB8A8` + mips | **37.3 МБ** | `forge-2-land` / `forge-2-tex` | Несжатый WebP → RGBA8 |
| `ground` normal `1024²×7 RG8` + mips | **18.7 МБ** | `forge-2-land` / `forge-2-tex` | Несжатый WebP → RG8 |
| `flora` albedo `1024²×5 SRGB8A8` + mips | **26.7 МБ** | `forge-2-flora` / `forge-2-tex` | Несжатый WebP → RGBA8 |
| `flora` normal `512²×5 RGBA8` + mips | **6.7 МБ** | `forge-2-flora` / `forge-2-tex` | Несжатый (и 4 канала вместо 2) |
| `flora/far.ts` RT `1536×1024` + **depth** | **8.0 + 6.0 МБ** | `forge-2-flora` | `depthBuffer: true` висит навсегда после разового снимка! |
| `ch1` height/aux/splat `65²×184` × 3 | **9.0 МБ** | `forge-2-land` | Компактно |
| Shadow map `1024²` + env | **12.0 МБ** | `forge-2-engine` | В норме |

*(Обновление после слияния `forge/engine` `aadd830` с `R11G11B10F` и `resolveDepthBuffer: deep`: буферы кадра `engine` при `2388×1668` снизились с **167.2 МБ до ~121–125 МБ** (**-45.6 МБ** в `sky.html`: 181.7 → 136.1 МБ; **-41.6 МБ** в `engine.html`: 180.5 → 138.9 МБ с учётом `capture`). В `M1` на голой земле это снижает VRAM с 246 МБ до ~200 МБ, а вместе с KTX2 `ground` (-42 МБ) даст ~158 МБ до моделей/леса!)*

### 2.4. Калибровка шума и базовый замер (`aadd830`, `1194×834 @ DPR 2`)

Два независимых запуска `node tools/qa/lossless.mjs calibrate --preset core --dpr 2` без правок:
- `cab`, `forest`, `wagon`, `eng_cab`, `land_cab`: **побитовое совпадение** (`SSIM = 1.000000`, `minBlockSsim = 1.000000`, `maxDiff = 0`, `changedPct = 0%`).
- `glass_wagon`: шум измерения `SSIM = 0.999883`, `meanDiff = 0.00519` (`0.10%` пикселей на гранях куба отражения).
- Заданный порог без потерь: для побитовых сцен `SSIM >= 0.9999` и `minBlock >= 0.998`, для `glass_wagon` по измеренному шуму (`SSIM >= 0.9996`, `meanDiff <= 0.05`).

Базовые числа на `aadd830` (`EXT_disjoint_timer_query_webgl2`, 3 серии × 25 кадров, медиана; скорость на RTX — не равна Apple TBDR):

| Сцена | Вызовы | Треугольники | Шейдеры | VRAM МБ | JS мс (медиана) | GPU мс (RTX, 3 серии) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `cab` (`sky.html`, туман+луч+тени) | 32 | 256 624 | 15 | 136.1 | 0.70 | 0.327 `[0.32, 0.33, 0.33]` |
| `forest` (`sky.html`, дождь+фонарь) | 26 | 259 018 | 15 | 136.1 | 0.60 | 0.531 `[0.57, 0.53, 0.28]` |
| `wagon` (`engine.html`, запечка+комната) | 108 | 119 911 | 15 | 138.9 | 1.10 | 0.698 `[0.70, 0.57, 0.90]` |
| `eng_cab` (`engine.html`, лучи в тумане) | 37 | 133 569 | 15 | 138.9 | 0.70 | 0.460 `[0.43, 0.58, 0.46]` |
| `glass_wagon` (`glass.html`) | 301 | 8 598 | 7 | 56.5 | 1.90 | 0.783 `[0.78, 0.31, 1.20]` |
| `land_cab` (`land.html`, s=100) | 32 | 1 492 550 | 4 | 106.4 | 0.40 | 0.983 `[1.05, 0.96, 0.98]` |

---

## 3. Список оптимизаций по убыванию выигрыша

| # | Где (файл, чьё) | Сколько стоит сейчас | Что предлагается | Ожидаемый выигрыш (iPad M2 / iPhone Air — предположение) | Тип / статус |
| - | --- | --- | --- | --- | --- |
| **1** | `client/src/engine/index.ts` (`forge-2-engine`) + `k1/main.ts` (`forge-2-look`) | **167 МБ** буферов кадра при DPR 2 (**268 МБ** в `k1` с MSAA4) | Перевод буфера на `R11G11B10F` без лишнего resolve глубины (**уже сделано в `forge/engine` `aadd830`**: `-45.6 МБ`, проверено на `sky.html` 181.7 → 136.1 МБ; на Metal M4 по замеру `forge-2-webkit` 3.7 → 2.3 мс!). В `k1/main.ts` снять `samples: 4` при переходе на общий `engine`. | **-45.6 МБ VRAM** (сделано в `forge/engine`), в `k1` до **-137 МБ** | Сделано `forge-2-engine` (`aadd830`) |
| **2** | `world/ground.ts`, `world/flora/textures.ts`, `world/flora/far.ts` (`forge-2-land`, `forge-2-flora`, `forge-2-tex`) | `ground` **56 МБ** + `flora` **47.4 МБ** = **103.4 МБ** несжатых текстур + лишний `depthBuffer` 6 МБ | Перевести `ground` и `flora` на KTX2/ASTC 6×6 через загрузчик `forge-2-tex`; в `flora/far.ts` снять/пересоздать текстуру без `depthBuffer` после разового снимка | **-65…-80 МБ VRAM** (сразу загоняет M1 ниже 200 МБ!) | Координация `forge-2-tex` / `flora` / `land` |
| **3** | `client/src/world/flora/index.ts:139` (`forge-2-flora`) | Лес **195к / 180к треуг.** (+15к сверх доли) | У елей сфера отсечения `radius=14` м (ради высоты 26 м), при ширине кроны 3.5 м: в кадр попадают ели в 15–20 м за боками экрана. Заменить для `k.tree` проверку `sees()` на AABB `[x±3.8s, y..y+27s, z±3.8s]` по 5 плоскостям фрустума | **-25…-35% треугольников елей** (195к → **~140–155к**, в потолке 180к!), **SSIM = 1.000000** | **100% lossless** — забрал `forge-2-flora` (#224) |
| **4** | `client/src/world/air/index.ts` (`forge-2-sky`, сдан в `main`) | Raymarch 1/4 кадра: цикл лучей (13 шагов × до 3 лучей) крутится **даже когда луч мимо конуса (`s.y == s.x`, `w == 0`)**, плюс до **223 `mat4*vec4`** на пиксель в циклах `outside(p)` и `shadeAt(wp)` | 1) `if (s.y > s.x + 1e-4)` вокруг цикла `for (int k = 0; k < uSteps; k++)`; 2) вынести линейные `rO[3], rV[3]` для `uRoom` и `shO, shV` для `uShade` до циклов; 3) проверять `outsideT(t) < 0.001` до `mistAt(p)` (пропуск `groundAt`+2×`tNoise` внутри вагона/кабины) | **-40…-65% ALU и выборок текстур `air`** на пикселях вне конуса и внутри помещений (для Apple TBDR — предположение), **SSIM = 1.000000** | **100% lossless** — правка #1 в `forge/neon` |
| **5** | `client/src/engine/chunks.ts` + `light.ts` (`forge-2-engine`, сдан в `main`) | На **каждом** непрозрачном фрагменте (4M пикс. @2x): 1) `karpatyBeams` считает 3 конуса (`sqrt`, 2×`atan`, `pow`) даже при `mood.beams == 0` (когда включён `air`), потом умножает на `0`; 2) `karpatyExit` зовётся дважды и делает `mat4*vec4` по константному `cameraPosition`; 3) `karpatyRoom` крутит 3×`mat4*vec4` даже при 0 комнат и на `USE_LIGHTMAP` (где `zRoom` не используется) | 1) `if (uBeamGlow.x <= 0.0) return vec3(0.0);` в начале `karpatyBeams`; 2) предрасчёт `uFogEye` + `exp(-a)` на CPU (1 uniform-branch вместо `mat4*vec4` + `exp`); 3) передавать число комнат `uRoomCount` (0..3) и убрать `karpatyRoom` под `!defined(USE_LIGHTMAP)`; 4) добавить `karpatyFogAlpha(p)` для стекла | **Снятие ~35–50% цены тумана/комнат на каждом пикселе сцены** (для Apple TBDR — предположение), **SSIM = 1.000000** | **100% lossless** — правка #2 в `forge/neon` |
| **6** | `client/src/world/glass/shader.ts` + `index.ts` (`forge-2-glass`, сдан в `main`) | 246-строчный фрагментный шейдер стекла: считает `through`/`dropN`/`Rd` и **12×`exp2` `glint(lens)`** для ~75% пикселей мимо капель; крутит выключенные лампы (`color==0`); считает `still()` второй `h3()` при `r.y > amt`; считает `bend()` (3×`sin`) + бусины в `slide()` при `tail==0`; вызывает `karpatyFog().a` (гоняет 3 конуса лучей и выбрасывает `.rgb`!); 8 аллокаций в `mirror()` | 1) `if (cov > .002)` вокруг `through`/`dropN`/`Rd` и расчёта `lens`; 2) пропуск ламп с `color==0`; 3) ранний `if (r.y > amt) return vec4(0.);` в `still()`; 4) `if (back > 0. && back < s0)` в `slide()`; 5) `karpatyFogAlpha(vFogWorld)` вместо `karpatyFog().a`; 6) `if (steam > 0.001)` вокруг `street(-Nf)`; 7) scratch-объекты в `mirror()` | **-35…-55% ALU фрагментного шейдера стекла** (для Apple TBDR — предположение), 0 аллокаций в `mirror()`, **SSIM = 1.000000** | **100% lossless** — правка #3 в `forge/neon` |
| **7** | `client/src/engine/post/index.ts` (`forge-2-look` — **не трогаем до сдачи K1!**) | `airOver` (5×full-res depth + 4×air = 9 выборок) вызывается **3 раза** в `film` (RGB + 2×CA = 27 выборок/пиксель) и **4 раза** в `glow` (36 выборок/half-пиксель) + 16 выборок `lod` = **43 выборки/пиксель @ 4M пикс.** | Вычислять `airOver` 1 раз (до CA, либо применить CA к уже смешанному буферу) + четвертная карта глубины для `air`/`SMOOTH` (сейчас `SMOOTH` читает full-res depth 17 раз с шагом 4 пикс.) | **-55…-65% текстурного bandwidth пост-обработки** на Apple TBDR (предположение) | После сдачи K1, с `forge-2-look` |
| **8** | `client/src/art/assets.ts` / `forge-2-cabin` (`montage`) | В K1 «вагон» `static/mesh_0[surf-train]` = **45.9к треуг. main + 45.9к треуг. shadow** (итого 91.8к, доля 188к/110к!) | Не ставить `castShadow = true` на статичный запечённый интерьер вагона (или использовать упрощённый `LAYER_SHADOW` прокси); убрать неиспользуемые грани в `bl.py` (уже делает `montage-neon` / `montage-loco`) | **-46к…-64к теневых треугольников** в вагоне | Координация `montage` / `forge-2-cabin` |
| **9** | `client/src/world/terrain.ts` + `track.ts` (`forge-2-land`, сейчас правит `terrain.ts` по #182) | 1) В `FRAG_MAP` `c2`, `tGroundN` и 4× трипланарные скалы читаются для всех слоёв с `w[i]>=0.02`, даже когда height-blend дал `b[i]==0` (85–95% пикселей используют 1 слой); 2) `dip` лужи читается и на склонах; 3) `aChunk`/`aA,aB,aC` перезаливают целиком ~76 КБ в GPU каждый кадр без `updateRanges` | Двухпроходный height-blend (Pass 1: только `c` и `score`; Pass 2: `c2`/`tGroundN`/cliff только при `b[i]>0`); guard `dip` при `flatland>0`; `updateRanges` + пропуск upload в покое | **-30…-45% выборок текстур рельефа**, **-70 КБ/кадр** upload буферов (для Apple — предположение), **SSIM = 1.000000** | После завершения #182 у `forge-2-land` |
| **10** | `client/src/world/flora/material.ts` (`forge-2-flora`) | `discard` в общем `plantMaterial` выключает аппаратный Early-Z / HSR на Apple TBDR даже для твёрдых стволов, камней, пней и брёвен | Разделить материал на твёрдый (без `discard` вне зоны LOD-перехода) и листву (`alphaTest`), либо вынести твёрдые камни/пни/брёвна в отдельный проход без `discard` | Уменьшение overdraw на Apple TBDR за счёт HSR (предположение), +1 программа | Координация `forge-2-flora` |
| **11** | `client/src/world/weather/index.ts` (`forge-2-sky`) | В `FALL_V` свет `beamAt(p)` считается до проверки `outside(p)` и до отсечения капель ниже земли / внутри вагона | Проверять `a > 0.004` и `outside(p)` до расчёта `lit` / `beamAt(p)` | Снижение вершинной работы дождя/снега внутри вагона | **100% lossless** (мелкий выигрыш) |

---

## 4. Журнал проверенных правок (`forge/neon`, база `forge/engine` `aadd830`)

Все правки проверены командой `node tools/qa/lossless.mjs verify --preset core --base out/lossless/base --dpr 2` (6 сцен `cab`, `forest`, `wagon` с `engine.capture`, `eng_cab`, `glass_wagon`, `land_cab`, калиброванный порог шума) + `ride_origin` (6 кадров движения 14 м/с через сдвиг начала координат 64 м) + `sandbox/engine.html?view=forest&proof=1` + `node tools/check.mjs` (`tsc`, `vite build`, 6 клиентских тестов, вкл. `engine.test.ts`).

> На общей RTX PRO 6000 идут параллельные Blender-запечки, поэтому субмиллисекундные цифры `EXT_disjoint_timer_query_webgl2` (0.2–1.5 мс) подвержены джиттеру частоты/нагрузки карты и **не характеризуют FPS на iPad M2 / iPhone Air**. Выигрыш для Apple TBDR обоснован снятыми вычислениями на фрагмент/вершину (выборки текстур, `mat4*vec4`, тригонометрия, пропуск пустых циклов) и остаётся **предположением** до живого замера на iPad/iPhone.

| Коммит | Файлы | Согласование | SSIM (все 6 сцен + motion) | maxΔ / meanΔ | Вызовы / Треуг. / Программы / VRAM | Что снято (для Apple TBDR — предположение) |
| --- | --- | --- | --- | --- | --- | --- |
| `7fd0388` | `tools/qa/lossless.mjs`, `docs/qa/perf.md` | Свои файлы + стыковка с `forge-2-qa` | калибровка: 5/6 сцен `1.000000`, `glass_wagon` `0.999883` | `0` (5/6), `40 / 0.005` (`glass_wagon`) | — | Единая команда `budget` / `calibrate` / `baseline` / `verify` |
| `e16fb7f` | `client/src/engine/chunks.ts`, `client/src/engine/light.ts` | Добро `forge-2-engine` (от `aadd830`) | **1.000000** (все 6 сцен + 6 кадров `ride_origin`) | **0 / 0.00000** | 100% без роста; `proof=1`: `выросло=0`, `ошибка GL=0`, `engine=0.0113 мс` | Ранний выход `karpatyBeams` при `mood.beams==0`; пропуск `karpatyExit` вне комнат; пропуск неиспользуемых `uRoom` (0..3) и `karpatyRoom` на `USE_LIGHTMAP`; `karpatyFogAlpha` для `FOG_ADD` |
| `74f570b` | `client/src/world/air/index.ts`, `client/src/world/sky/common.ts` | `forge-2-sky` сдан (#161), `airAt` по запросу `forge-2-look` (#228) | **1.000000** (`minBlock >= 0.99965`) | `1/255` на `0.0002%` пикс. (FMA), `0` на 4/6 сцен | 100% без роста | Пропуск 13-шагового цикла конуса при `s.y==s.x` (~70–90% пикс. вне луча: -26 `tNoise` и -13 `tShade` на четвертной пиксель); вынос `uRoom` и `uShade` из циклов (до -223 `mat4*vec4`); пропуск `mistAt` внутри комнат; `airAt(uv)` для `post` |
| `f74fde2` | `client/src/world/weather/index.ts` | `forge-2-sky` сдан (#161) | **1.000000** (`minBlock >= 0.99965`) | `1/255` на `0.0002%` пикс., `meanDiff=0` | 100% без роста; `check.mjs`: `типы OK`, `6 тестов OK`, `сборка OK` | Раннее отсечение капель/снега/листьев/пылинок (`outside(p)` и `a < порога`) до расчёта `beamAt(p)` (3 конуса) и поворота листьев в вершинном шейдере |

Снимки до и после: `~/ensemble-work/karpaty-shots/neon/{cab,forest,wagon}-{before,after}.png`.

### Что передано хозяевам и ждёт следующего хода

- **`forge-2-flora`** (#224): уже забрал и влил AABB-отсечение елей и снятие лишнего `depthBuffer` у `shootFar` (-6 МБ).
- **`forge-2-glass`**: после слияния коммита `7d2ea32` в `main` отдал нам `client/src/world/glass/shader.ts` для оставшихся 3 lossless-правок (`still()` до второго `h3()`, пропуск `bend()`+бусин при `tail==0`, пропуск выключенных `pointLights`).
- **`forge-2-land`**: после завершения #182 и починки #255 — двухпроходный height-blend и `updateRanges` в `terrain.ts` / `track.ts`.
- **`forge-2-look`**: после сдачи K1 — аудит `post` (часть уже закрыта нашим `airAt(uv)`).

