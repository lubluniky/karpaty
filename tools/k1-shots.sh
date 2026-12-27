#!/bin/bash
# Кадры K1 одним запуском: проверка типов и сборка вместе, потом все виды разом. Вид: "имя|страница|размер|плотность"
mkdir -p out; T=$SECONDS
npm ci --silent --no-audit --no-fund 2>/dev/null; npx tsc --noEmit > out/types.log & npm i --no-save --silent playwright@1.66.1 2>/dev/null; wait
npx vite build --logLevel warn || exit 1; head -30 out/types.log; echo "собрано за $((SECONDS-T)) с"
for v in "$@"; do IFS='|' read -r name page size dpr <<<"$v"; timeout 170 node tools/shot.mjs "$page" out/$name.png --size $size --dpr $dpr --wait 200 --stats --eval '[globalThis.karpaty?.marks, globalThis.karpaty?.heavy()]' > out/$name.log 2>&1 & done; wait
for v in "$@"; do cat out/${v%%|*}.log; done; echo "всего $((SECONDS-T)) с"
