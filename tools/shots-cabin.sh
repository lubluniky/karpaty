#!/bin/bash
# Кадры «вагон» одним запуском: установка и сборка, потом все виды разом. Вид: "имя|параметры|размер"
mkdir -p out; T=$SECONDS; export PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
npm ci --silent --no-audit --no-fund 2>/dev/null; npx tsc --noEmit > out/types.log & npm i --no-save --silent --no-audit --no-fund playwright@1.66.1 2>/dev/null & wait
npx vite build --logLevel warn || exit 1; grep -m 25 error out/types.log; echo "собрано за $((SECONDS-T)) с"
for v in "$@"; do IFS='|' read -r name q size <<<"$v"; timeout 150 node tools/shot.mjs "sandbox/wagon.html?$q" out/$name.png --size $size --wait 100 --stats --eval 'globalThis.karpaty?.mirror' > out/$name.log 2>&1 & done; wait
for v in "$@"; do echo "== ${v%%|*}"; cat out/${v%%|*}.log; done; echo "всего $((SECONDS-T)) с"
