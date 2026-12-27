#!/bin/bash
# На сервере: bash client/src/ui/bake/run.sh <доля> <лучи> [wide tall]. Картинки в out/bake.
set -e; S=${1:-1}; N=${2:-96}; shift 2 || true
[ -d v ] || { (apt-get update -qq && apt-get install -y -qq libxrender1 libxi6 libxkbcommon0 libsm6 libxxf86vm1 libxfixes3 libgl1 libegl1 libgomp1) >/dev/null 2>&1; uv venv -q -p 3.11 v && uv pip install -q -p v/bin/python bpy==4.5.3 numpy pillow --extra-index-url https://download.blender.org/pypi/; }
mkdir -p out/bake; for k in "${@:-wide}"; do if [ $k = forest ] || [ $k = dark ]; then A="$k.py"; else A="window.py $k"; fi; v/bin/python client/src/ui/bake/$A out/bake/$k.png $S $N 2>&1 | grep -v "^Fra:\|^$" | tail -12; done; ls -l out/bake
