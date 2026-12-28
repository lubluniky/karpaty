# Персонажи глазами игроков

Чем смотрим: `tools/qa/heroes.mjs` (пара от билета до связки, снимки обоих экранов по шагам), `tools/qa/blind.mjs` (слепой игрок ходит по снимкам), `tools/qa/caps.mjs` (потолки до и после). Всё в Chrome на Mini с видеокартой, время идёт тактами: ход не зависит от скорости машины.

## Как запустить

```
tools/qa/stand.sh main                                   # сборка на Builder → ~/ensemble-work/karpaty.shots/stand/main
node tools/qa/heroes.mjs --build main --pair 1+4         # одна пара; --pair all — все пятнадцать
node tools/qa/heroes.mjs --build main --pair 2+3 --chapter 4 --save tools/qa/blind-4.json
node tools/qa/caps.mjs --build before,main --ch 1,2,3,4,5
```

Снимки: `~/ensemble-work/karpaty.shots/check/<сборка>/<пара>/`. Слепому игроку дать только [blind-player.md](blind-player.md) и папку `view`.

## Чему стенд можно верить

| Проверка | Итог |
| --- | --- |
| Один и тот же ход на двух свежих стендах, такт 59 мс и 17 мс | место и взгляд обоих совпали до 0,01 м и 0,01 рад |
| 5 с жизни между ходами | часы мира и оба игрока не сдвинулись |

## Находки

Сначала то, что мешает пройти или понять.

| № | Что видно | Снимок | Чьё | Состояние |
| --- | --- | --- | --- | --- |
