#!/bin/bash
# tools/merge.sh — слить свою ветку в main. Запускать из своей копии, всё закоммичено.
# По одному за раз: остальные ждут. main проверяется на сервере до слияния.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"; B=$(git branch --show-current); MAIN=~/ensemble-work/karpaty; L=$MAIN/.git/merge.lock
[ "$B" != main ] || { echo "ты в main, работай в своей копии"; exit 2; }
[ -z "$(git status --porcelain)" ] || { echo "сначала закоммить"; git status --short; exit 2; }
for i in $(seq 180); do mkdir "$L" 2>/dev/null && break; [ $i = 180 ] && { echo "замок занят 15 минут: $(cat "$L/who" 2>/dev/null)"; exit 3; }; sleep 5; done
trap 'rm -rf "$L"' EXIT; echo "$B $(date +%T)" > "$L/who"
git merge -q --no-edit main || { echo "конфликт с main: разреши, закоммить, повтори"; exit 4; }
builder run --as "$(echo "$B" | tr / - | tr -cd 'a-z0-9-')" --cpu 4 --mem 6 --timeout 10m -- 'export PATH=$PATH:/usr/local/go/bin; npm ci --silent --no-audit --no-fund && npm run --silent check'
git -C "$MAIN" merge -q --no-edit --no-ff "$B" -m "Слияние $B"
echo "в main: $(git -C "$MAIN" rev-parse --short HEAD)"
