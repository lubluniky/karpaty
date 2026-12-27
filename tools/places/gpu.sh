#!/bin/bash
# tools/places/gpu.sh halt day,draft night,draft bake — каждый набор слов отдельным процессом на общей видеокарте, всё одновременно; результат в out/
N=$1; shift; C="mkdir -p out; "; for a in "$@"; do C+="python tools/places/$N.py ${a//,/ } > out/$N-${a//,/-}.log 2>&1 & "; done
cd "$(git rev-parse --show-toplevel)"; assets/models/src/kit/gpu "${NAME:-depot-$N}" "$C wait; grep -hE 'Error|error:|треуг|готово|единица|пикс|line ' out/$N-*.log | grep -v HIP"
