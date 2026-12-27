#!/bin/bash
# Сервер игры с тактом по зову: настоящий код server/, подменён только источник тактов. Готовая программа под Linux — out/film/karpaty-film.
set -euo pipefail; cd "$(git rev-parse --show-toplevel)"; mkdir -p out/film; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; P=$PWD/server/internal/game
sed 's/time\.NewTicker(time\.Second \/ Rate)/newFilmTicker(time.Second \/ Rate)/' "$P/loop.go" > "$T/loop.go"; grep -q newFilmTicker "$T/loop.go" || { echo "loop.go изменился: не нашёл тактов"; exit 1; }
printf '{"Replace":{"%s/loop.go":"%s/loop.go","%s/film_ticker.go":"%s/tools/film/host/ticker.go"}}' "$P" "$T" "$P" "$PWD" > "$T/o.json"
cd server; GOOS=linux GOARCH=amd64 CGO_ENABLED=0 go build -overlay "$T/o.json" -o ../out/film/karpaty-film ./cmd/karpaty
