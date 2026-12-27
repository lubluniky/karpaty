#!/bin/bash
# Пройдёт ли пилот главу на этой сборке и что попадёт в кадр. Видеокарта не нужна: оба заезда без картинки, с SCOUT=0.5 ещё и грубая прикидка сцен (кадр в две секунды, рисует процессор, долго).
#   tools/film/probe.sh   метки — out/film/proba.log, ленты — out/film/tape*, кадры — out/film/builder
set -euo pipefail; cd "$(git rev-parse --show-toplevel)"; tools/film/host.sh; cp out/film/karpaty-film tools/film/host/karpaty-film; trap 'rm -f tools/film/host/karpaty-film' EXIT; rm -rf out/film/builder
builder run --as "${PROBE_AS:-film-probe}" --cpu "${CPU:-3}" --mem 7 --timeout 50m --image mcr.microsoft.com/playwright:v1.60.0-noble --exclude data/personal.json --exclude assets/models/src --collect out/film --out out/film/builder -- '
  npm ci --silent --no-audit --no-fund && npm i --no-save --silent playwright@1.60.0 && npx vite build > /tmp/vite.log 2>&1; mkdir -p out/film; chmod +x tools/film/host/karpaty-film; export FILM_SOFT=1
  F="node --no-warnings tools/film/film.mjs"; C="$F record --seed 333 --server tools/film/host/karpaty-film"; $C --sec 420 --out out/film/tape > out/film/a.log 2>&1 & A=$!; $C --story track --sec 600 --out out/film/tape-track > out/film/b.log 2>&1 & B=$!
  while sleep 10; do for q in a b; do echo "$q $(grep -v 404 out/film/$q.log | tail -1 | cut -c1-60)"; done; kill -0 $A 2>/dev/null || kill -0 $B 2>/dev/null || break; done; cat out/film/a.log out/film/b.log | grep -v "404\|с игры"
  '${SCOUT:+"\$F scout --tape out/film/tape --per $SCOUT; "}' rm -f out/film/tape*/save*' > out/film/proba.log 2>&1 && r=0 || r=$?
grep -A999 "— герой" out/film/proba.log | grep -v "жму" || tail -20 out/film/proba.log; exit $r
