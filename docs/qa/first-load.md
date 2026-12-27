# Первая загрузка: что качается до входа в главу 1

Замер 27.12, сборка из программы-хоста (brotli), холодный кэш, один игрок, 50 Мбит/с: **50.1 МБ, 331 файлов**. Повторить: `tools/qa/weight.mjs --pack --all`. Размеры — по сети. Мельче 0,02 МБ сложены в последнюю строку.

- **сразу** — видно или слышно с первого шага.
- **позже** — глава 1 покажет это через минуты. До входа нужно для репетиции (`game/cast.ts`): иначе первый показ останавливает кадр.
- **нет** — вещи глав 2–5: в `props.json` и `items.json` у них глава старше первой.

Пометки расставлены по данным и именам файлов, не по кадрам: сторожка и дальние виды вагонов могут попасть в кадр и сразу.

## нет: 3.42 МБ, 66 файлов

| МБ | Файл |
| ---: | --- |
| 0.32 | `models/props/mirror.glb` |
| 0.27 | `models/props/bucket.glb` |
| 0.27 | `models/props/place3.glb` |
| 0.22 | `models/props/nailgun.glb` |
| 0.21 | `models/props/gear.glb` |
| 0.18 | `models/props/coat.glb` |
| 0.18 | `models/props/crowbar.glb` |
| 0.17 | `models/props/handset_rest.glb` |
| 0.17 | `models/props/guard_table.glb` |
| 0.16 | `models/props/chair5.glb` |
| 0.16 | `models/props/guard_keys.glb` |
| 0.14 | `models/props/ticket_wall-paper.ktx2` |
| 0.13 | `models/props/guard_log.glb` |
| 0.12 | `models/props/cup5.glb` |
| 0.11 | `models/props/key.glb` |
| 0.10 | `models/props/bulb.glb` |
| 0.10 | `models/props/fuse.glb` |
| 0.08 | `models/props/search5.glb` |
| 0.06 | `models/props/lever.glb` |
| 0.05 | `models/props/station3.glb` |
| 0.04 | `models/props/gate.glb` |
| 0.04 | `models/props/watertower.glb` |
| 0.03 | `models/props/lamp_box.glb` |
| 0.03 | `models/props/winch.glb` |
| 0.02 | `models/props/pointer.glb` |
| 0.06 | ещё 41 мелких |

## позже: 9.62 МБ, 124 файлов

| МБ | Файл |
| ---: | --- |
| 1.69 | `models/faceless.glb` |
| 0.92 | `world/places/hut-lm.ktx2` |
| 0.54 | `world/places/hut.glb` |
| 0.52 | `models/props/axe.glb` |
| 0.33 | `models/props/fallen_tree-fir.ktx2` |
| 0.30 | `models/props/lantern.glb` |
| 0.24 | `world/places/tank-lm.ktx2` |
| 0.23 | `world/places/windfall-lm.ktx2` |
| 0.21 | `models/props/hammer.glb` |
| 0.19 | `world/places/tank.glb` |
| 0.17 | `models/props/bandage.glb` |
| 0.17 | `world/places/windfall.glb` |
| 0.15 | `models/props/iron.glb` |
| 0.14 | `models/props/shutter.glb` |
| 0.13 | `models/props/tin.glb` |
| 0.13 | `models/props/coal.glb` |
| 0.13 | `models/loco-cab-lod1-lm.ktx2` |
| 0.12 | `models/props/flare.glb` |
| 0.12 | `models/loco-ext-lod1-lm.ktx2` |
| 0.12 | `models/props/tea.glb` |
| 0.12 | `models/wagon-lod1-lm.ktx2` |
| 0.12 | `models/wagon-shop-lod1-lm.ktx2` |
| 0.11 | `models/faceless-2.glb` |
| 0.11 | `models/wagon-ext-lod1-lm.ktx2` |
| 0.11 | `models/wagon-shop-ext-lod1-lm.ktx2` |
| 0.11 | `models/faceless-3.glb` |
| 0.11 | `models/props/saw.glb` |
| 0.11 | `models/faceless-1.glb` |
| 0.11 | `models/props/nails.glb` |
| 0.10 | `models/props/cloth.glb` |
| 0.10 | `models/props/plank.glb` |
| 0.09 | `models/props/sheet-case-color.ktx2` |
| 0.09 | `models/props/sheet-wood-color.ktx2` |
| 0.09 | `models/props/sheet-crate-color.ktx2` |
| 0.09 | `models/loco-cab-lod1.glb` |
| 0.09 | `models/props/sheet-crate-normal.ktx2` |
| 0.08 | `models/props/sheet-wood-normal.ktx2` |
| 0.07 | `models/loco-ext-lod1.glb` |
| 0.07 | `models/props/half.glb` |
| 0.07 | `models/wagon-lod1.glb` |
| 0.06 | `models/wagon-shop-ext-lod1.glb` |
| 0.06 | `models/props/note.glb` |
| 0.06 | `models/props/fallen_tree.glb` |
| 0.06 | `models/wagon-ext-lod1.glb` |
| 0.06 | `models/wagon-shop-lod1.glb` |
| 0.05 | `models/props/sheet-case-normal.ktx2` |
| 0.04 | `models/props/logpile.glb` |
| 0.03 | `models/loco-ext-lod2-lm.ktx2` |
| 0.03 | `models/wagon-shop-ext-lod2.glb` |
| 0.03 | `models/wagon-ext-lod2-lm.ktx2` |
| 0.03 | `models/wagon-shop-ext-lod2-lm.ktx2` |
| 0.03 | `models/wagon-ext-lod2.glb` |
| 0.03 | `models/props/suitcase-2-open.glb` |
| 0.03 | `models/props/suitcase-1-open.glb` |
| 0.03 | `models/props/suitcase-3-open.glb` |
| 0.03 | `models/props/suitcase-open.glb` |
| 0.03 | `models/props/crate-1-open.glb` |
| 0.03 | `audio/rare/cloth.wrap.1-32.m4a` |
| 0.03 | `audio/rare/cloth.wrap.0-32.m4a` |
| 0.03 | `audio/rare/breath.down.0-32.m4a` |
| 0.03 | `models/props/crate-open.glb` |
| 0.02 | `audio/rare/steam.burst.0-32.m4a` |
| 0.02 | `models/props/suitcase-1.glb` |
| 0.02 | `models/props/suitcase-3.glb` |
| 0.02 | `models/props/suitcase-2.glb` |
| 0.02 | `models/props/suitcase.glb` |
| 0.02 | `models/loco-ext-lod2.glb` |
| 0.02 | `models/props/coalheap.glb` |
| 0.02 | `audio/rare/steam.burst.1-32.m4a` |
| 0.13 | ещё 55 мелких |

## сразу: 37.11 МБ, 141 файлов

| МБ | Файл |
| ---: | --- |
| 4.22 | `textures/surf-train-color.ktx2` |
| 3.36 | `textures/ground/normal.ktx2` |
| 3.36 | `textures/ground/color.ktx2` |
| 3.17 | `textures/flora/color.ktx2` |
| 2.57 | `textures/surf-train-nrm.ktx2` |
| 2.02 | `world/ch1.bin` |
| 1.67 | `textures/surf-world-color.ktx2` |
| 1.44 | `models/partner-f.glb` |
| 1.42 | `models/partner-m.glb` |
| 1.26 | `models/hands.glb` |
| 1.02 | `world/places/platform-lm.ktx2` |
| 0.97 | `textures/surf-world-nrm.ktx2` |
| 0.62 | `world/places/signs.ktx2` |
| 0.61 | `audio/core32.m4a` |
| 0.58 | `textures/flora/normal.ktx2` |
| 0.57 | `models/props/flashlight.glb` |
| 0.52 | `models/loco-cab-dials.ktx2` |
| 0.48 | `models/loco-cab-lm.ktx2` |
| 0.45 | `models/loco-ext-lm.ktx2` |
| 0.43 | `models/wagon-lm.ktx2` |
| 0.42 | `models/wagon-shop-lm.ktx2` |
| 0.41 | `models/loco-cab.glb` |
| 0.40 | `models/wagon-shop-ext-lm.ktx2` |
| 0.39 | `models/wagon-ext-lm.ktx2` |
| 0.37 | `world/places/platform.glb` |
| 0.36 | `basis/basis_transcoder.wasm` |
| 0.29 | `audio/train24.m4a` |
| 0.26 | `models/props/ticket_right.glb` |
| 0.26 | `models/props/ticket_left.glb` |
| 0.25 | `models/loco-ext.glb` |
| 0.25 | `models/wagon.glb` |
| 0.20 | `audio/train32.m4a` |
| 0.17 | `models/props/sheet-saloon-normal.ktx2` |
| 0.17 | `models/wagon-shop-ext.glb` |
| 0.16 | `models/wagon-shop.glb` |
| 0.15 | `models/wagon-ext.glb` |
| 0.15 | `models/props/clock.glb` |
| 0.14 | `models/props/sheet-saloon-color.ktx2` |
| 0.12 | `models/props/saloon-print.glb` |
| 0.12 | `models/loco-nose-lm.ktx2` |
| 0.10 | `models/props/saloon-bags.glb` |
| 0.08 | `audio/ch132.m4a` |
| 0.08 | `models/props/saloon-things.glb` |
| 0.07 | `audio/train12.m4a` |
| 0.07 | `js/three.module-CcJHKhfL.js` |
| 0.07 | `js/three.core-BgpMeTy-.js` |
| 0.06 | `ui/window-tall.webp` |
| 0.06 | `js/main-Bz7r9G0h.js` |
| 0.05 | `js/ui-0S1EtoY7.js` |
| 0.05 | `models/props/cab-print.glb` |
| 0.04 | `models/loco-nose.glb` |
| 0.04 | `js/art-D4UOLBQD.js` |
| 0.03 | `models/props/cab-things.glb` |
| 0.03 | `audio/core24.m4a` |
| 0.03 | `audio/core8.m4a` |
| 0.03 | `fonts/sofia.woff2` |
| 0.03 | `fonts/ptmono.woff2` |
| 0.03 | `models/props/semaphore.glb` |
| 0.03 | `models/props/sheet-saloon-orm.ktx2` |
| 0.03 | `models/wagon-shadow.glb` |
| 0.02 | `models/loco-cab-shadow.glb` |
| 0.02 | `js/assets-Dy7xfDCe.js` |
| 0.02 | `models/wagon-net.ktx2` |
| 0.02 | `js/world-BU6xLACT.js` |
| 0.02 | `js/flora-CTU4b5u-.js` |
| 0.23 | ещё 76 мелких |
