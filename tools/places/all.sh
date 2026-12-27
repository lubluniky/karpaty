#!/bin/bash
# tools/places/all.sh <скрипт> <место> "параметры|имя.png|флаги" … — запечь место и снять его в игре. Итог в assets/world/places и out/
set -e; cd "$(git rev-parse --show-toplevel)"; S=$1; P=$2; shift 2
if [ "$S" != - ]; then tools/places/gpu.sh "$S" bake; for f in $P.glb $P-lm.ktx2 $P.json signs.ktx2 signs2.ktx2; do [ -f "out/$f" ] && cp "out/$f" assets/world/places/; done; fi
J=(); for a in "$@"; do IFS='|' read -r q f fl <<<"$a"; J+=("sandbox/places.html?id=$P&$q|$f|--stats $fl"); done
tools/qa/gpu.sh "depot-$P" "${J[@]}" 2>&1 | grep -vE "RENDERER|didn't resolve|^$" | cut -c1-260
