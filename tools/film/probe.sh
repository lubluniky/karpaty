#!/bin/bash
# Пройдёт ли пилот главу на этой сборке и что попадёт в кадр. Видеокарта не нужна: оба заезда без картинки, с SCOUT=0.5 ещё и грубая прикидка сцен (кадр в две секунды, рисует процессор, долго).
#   PROBE_RUN='./my-box.sh' tools/film/probe.sh   метки — out/film/proba.log, ленты — out/film/tape*, кадры — out/film/proba
# PROBE_RUN — чем запускать: команда берёт копию папки в Linux с Node 24 и Chromium от Playwright 1.60 (три ядра, 7 ГБ, до 50 минут), выполняет там последний аргумент и кладёт её out/film в out/film/proba.
# Личное с собой не бери: data/personal.json и assets/personal/ пробе не нужны, assets/models/src тоже.
set -euo pipefail; : "${PROBE_RUN:?чем запускать пробу, пример в шапке $0}"; cd "$(git rev-parse --show-toplevel)"; tools/film/host.sh; cp out/film/karpaty-film tools/film/host/karpaty-film; trap 'rm -f tools/film/host/karpaty-film' EXIT; rm -rf out/film/proba
$PROBE_RUN '
  npm ci --silent --no-audit --no-fund && npm i --no-save --silent playwright@1.60.0 && npx vite build > /tmp/vite.log 2>&1; mkdir -p out/film; chmod +x tools/film/host/karpaty-film; export FILM_SOFT=1
  F="node --no-warnings tools/film/film.mjs"; C="$F record --seed 333 --server tools/film/host/karpaty-film"; $C --sec 420 --out out/film/tape > out/film/a.log 2>&1 & A=$!
  # Без видеокарты три браузера разом не успевают загрузиться: второй заезд ждёт, пока первый откроет страницы.
  until grep -q "обе страницы готовы" out/film/a.log || ! kill -0 $A 2>/dev/null; do sleep 2; done; $C --story track --sec 600 --out out/film/tape-track > out/film/b.log 2>&1 & B=$!
  while sleep 10; do for q in a b; do echo "$q $(grep -v 404 out/film/$q.log | tail -1 | cut -c1-60)"; done; kill -0 $A 2>/dev/null || kill -0 $B 2>/dev/null || break; done; bad=0; wait $A || bad=1; wait $B || bad=1; cat out/film/a.log out/film/b.log | grep -v "404\|с игры"
  '${SCOUT:+"\$F scout --tape out/film/tape --per $SCOUT; "}' rm -f out/film/tape*/save*; [ $bad = 0 ] || echo "ЗАЕЗД УПАЛ, смотри out/film/a.log и b.log"; exit $bad' > out/film/proba.log 2>&1 && r=0 || r=$?
grep -A999 "— герой" out/film/proba.log | grep -v "жму" || tail -20 out/film/proba.log; exit $r
