#!/bin/bash
# Внутри builder (образ playwright): типы, сборка и пачка снимков разом. shots.sh "имя|страница?запрос|флаги" …
(npm ci --silent --no-audit --no-fund && npm i --no-save --silent --no-audit --no-fund playwright@1.66.1) || exit 1
npx tsc --noEmit > /tmp/tsc.txt & npx vite build --logLevel error || exit 1; wait
grep -E "flora|error" /tmp/tsc.txt | head -${TSC:-25}
mkdir -p out; for a in "$@"; do IFS='|' read -r n p f <<< "$a"; (eval "timeout 170 node tools/shot.mjs '$p' out/$n.png --stats $f" > out/$n.txt 2>&1; echo "== $n: $(tail -c 900 out/$n.txt)") & done; wait
