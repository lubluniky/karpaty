#!/bin/bash
# Готовит машину на сервере для лепки. Из корня своей копии репозитория:
#   id=$(builder up --as montage-ИМЯ --root --cpu 4 --mem 10 --hold 3h); builder exec $id -- 'bash assets/models/src/kit/box.sh'
# Дальше: builder push $id && builder exec $id -- 'k assets/models/src/heroes/lad.py'; builder pull $id assets/models/lad.glb
set -e
K=$HOME/kit; mkdir -p $K; cd $K
[ -d v ] || uv venv -q -p 3.11 v
. v/bin/activate
uv pip install -q numpy scipy scikit-image pillow xatlas fast-simplification numba
[ -x gltfpack ] || { curl -sfL -o g.zip https://github.com/zeux/meshoptimizer/releases/download/v1.0/gltfpack-ubuntu.zip && python -m zipfile -e g.zip . && chmod +x gltfpack; }
[ -f libmeshopt.so ] || { curl -sfL https://github.com/zeux/meshoptimizer/archive/refs/tags/v1.0.tar.gz | tar xz && g++ -O2 -shared -fPIC -o libmeshopt.so meshoptimizer-1.0/src/*.cpp; }
echo "готово: . $K/v/bin/activate"
