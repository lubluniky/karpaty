#!/bin/bash
# Машина на сервере для лепки и съёмки. Из корня своей копии репозитория:
#   id=$(builder up --as montage-ИМЯ --image mcr.microsoft.com/playwright:v1.66.1-noble --cpu 4 --mem 10 --disk 14 --hold 3h 2>/dev/null | tail -1)
#   builder exec $id -- 'bash assets/models/src/kit/box.sh'
# Правка и просмотр одной командой:
#   builder push $id; builder exec $id -- '. ~/kit/on; DRAFT=1 python assets/models/src/heroes/lad.py && look out/lad.glb -o out/lad.png'; builder pull $id out/lad.png
# DRAFT=1: текстуры вчетверо меньше и без сжатия, вдвое-втрое быстрее. Чистовик — без него.
set -e
S=$(cd "$(dirname "$0")" && pwd); K=$HOME/kit; mkdir -p $K; cd $K; export PATH=$K/bin:$HOME/.local/bin:$PATH
command -v uv >/dev/null || { mkdir -p bin; curl -sfL https://github.com/astral-sh/uv/releases/latest/download/uv-x86_64-unknown-linux-musl.tar.gz | tar xz -C bin --strip-components 1; }
[ -d v ] || uv venv -q -p 3.12 v
. v/bin/activate
(uv pip install -q numpy scipy scikit-image pillow xatlas fast-simplification numba ziglang) &
[ -d node_modules/three ] || (npm init -y >/dev/null; npm i --silent --no-audit --no-fund three@0.188.0 esbuild playwright@1.66.1) &
wait
[ -x gltfpack ] || { curl -sfL -o g.zip https://github.com/zeux/meshoptimizer/releases/download/v1.0/gltfpack-ubuntu.zip && python -m zipfile -e g.zip . && chmod +x gltfpack; }
[ -f libmeshopt.so ] || { curl -sfL https://github.com/zeux/meshoptimizer/archive/refs/tags/v1.0.tar.gz | tar xz; if command -v g++ >/dev/null; then C="g++"; else C="python -m ziglang c++"; fi; $C -O2 -shared -fPIC -o libmeshopt.so meshoptimizer-1.0/src/*.cpp; }
cp $S/look.mjs $K/look.mjs
printf 'export PATH=%s/bin:$PATH NUMBA_CACHE_DIR=%s/nc\n. %s/v/bin/activate\nlook(){ cp %s/look.mjs %s/look.mjs; node %s/look.mjs "$@"; }\n' $K $K $K $S $K $K > on
echo "готово: . ~/kit/on"
