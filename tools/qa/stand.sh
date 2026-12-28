#!/bin/bash
# Готовая сборка для стенда на Mini: собирает Builder, на маке ничего не ставится.
#   tools/qa/stand.sh <имя>        сборка этой копии вместе с незакоммиченным → ~/ensemble-work/karpaty.shots/stand/<имя>/{dist,data,host,commit}
#   tools/qa/stand.sh <имя> <коммит или ветка>     то же для другого коммита; съёмщик и набор сервера всегда из этой копии
# Потом: node tools/qa/blind.mjs … или node tools/qa/heroes.mjs … с --build <имя>
set -euo pipefail
N=${1:?имя сборки}; [[ "$N" =~ ^[a-z0-9-]+$ ]] || { echo "имя: латиница, цифры, дефис"; exit 2; }
cd "$(git rev-parse --show-toplevel)"; D=$HOME/ensemble-work/karpaty.shots/stand; mkdir -p "$D"; T=$(mktemp -d)
if [ $# -gt 1 ]; then # временная копия рядом, за собой убираем; наши файлы кладём поверх, иначе старый коммит не соберёт сервер с тактами
  W="$(dirname "$PWD")/.stand-$N"; ME=$PWD; git worktree add -q --detach "$W" "$2"; trap 'cd "$ME"; git worktree remove --force "$W"' EXIT; cp tools/qa/standbuild.mjs tools/qa/ticker.go.txt "$W/tools/qa/"; cd "$W"
fi
builder run --as forge-2-check-build --on studio --on foundry --cpu 2 --mem 2 --exclude assets/models/src --exclude assets/audio/src --collect out/stand --out "$T" -- \
  'npm ci --silent --no-audit --no-fund && npx vite build --logLevel warn && mkdir -p out/stand && cp -r dist out/stand/dist && GOOS=darwin GOARCH=arm64 node tools/qa/standbuild.mjs out/stand/host'
S=$(find "$T" -type d -name stand | head -1); [ -f "$S/host" ] || { echo "сборка не приехала"; exit 1; }
cp -r data "$S/data"; ln -s dist/assets "$S/assets"; git describe --always --dirty > "$S/commit"; chmod +x "$S/host"; rm -rf "$D/$N"; mv "$S" "$D/$N"; rm -rf "$T"; echo "$D/$N $(cat "$D/$N/commit")"
