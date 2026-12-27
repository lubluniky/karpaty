#!/bin/bash
# tools/places/gpu.sh halt day,draft night,draft bake — каждый набор слов отдельным процессом на общей видеокарте, всё одновременно; результат в out/
# Как assets/models/src/kit/gpu, но на карту едет только нужное постройкам (набор montage, tools/places, тексты): секунды вместо всего репозитория.
set -e; S=$1; shift; N=${NAME:-depot-$S}; D=~/ensemble-work/karpaty.shots; ID=$(cat $D/gpu-bake.id 2>/dev/null || cat $D/gpu.id); F="$HOME/.config/builder/gpu/$ID.conf"; cd "$(git rev-parse --show-toplevel)"; [ -f "$F" ] || { echo "карты сейчас нет: напиши лиду montage"; exit 1; }
git ls-files -co --exclude-standard assets/models/src/kit tools/places data/i18n/uk | rsync -az --rsync-path="mkdir -p /root/w/$N/out && rsync" --files-from=- -e "ssh -F '$F'" ./ $ID:/root/w/$N/
C=""; for a in "$@"; do C+="python tools/places/$S.py ${a//,/ } > out/$S-${a//,/-}.log 2>&1 & "; done; K=${CORES:-8}; H=$(printf %s "$N" | cksum | cut -d' ' -f1)
ssh -F "$F" $ID "cd /root/w/$N || exit 9; rm -f out/$S*; C=\$(( $H % (\$(nproc) / $K) * $K )); taskset -cp \$C-\$((C+$K-1)) \$\$ >/dev/null 2>&1; . assets/models/src/kit/on; $C wait; grep -hE 'Error|error:|треуг|по деталям|готово|единица|пикс|line ' out/$S-*.log | grep -v HIP" || true
mkdir -p out; rsync -az -e "ssh -F '$F'" $ID:/root/w/$N/out/ out/
