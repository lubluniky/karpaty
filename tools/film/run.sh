#!/bin/bash
# Ролик настоящей игры одной командой, из корня своей копии:  tools/film/run.sh
#   --tape    не играть заново, взять прошлую ленту (меняли только картинку или звук)
#   --seed N  другая ночь
# Что происходит: сервер собирается с тактом по зову, сборка едет на общую видеокарту, двое играют главу на настоящих правилах (лента),
# потом сцены из scenes.json снимаются по ленте кадр за кадром вместе со звуком игры. Итог: ~/ensemble-work/karpaty-shots/film/kintseva.mp4
set -euo pipefail; cd "$(git rev-parse --show-toplevel)"; SEED=333; REC=1; OUT=~/ensemble-work/karpaty-shots/film; T0=$SECONDS
while [ $# -gt 0 ]; do case $1 in --tape) REC=;; --seed) SEED=$2; shift;; *) echo "не знаю $1"; exit 2;; esac; shift; done
ID=$(cat ~/ensemble-work/karpaty.shots/gpu.id); S="ssh -o BatchMode=yes -F $HOME/.config/builder/gpu/$ID.conf"; B=/root/shots/film-bin
tools/film/host.sh; $S "$ID" mkdir -p $B; rsync -az -e "$S" out/film/karpaty-film "$ID:$B/"
# У контейнера 27 ядер, а видно 256: берём себе двенадцать.
C="taskset -c 60-71 node --no-warnings tools/film/film.mjs"
# Два заезда сразу: вся история вдвоём и дорога до ели глазами машиниста (напарником бот сервера).
[ -z "$REC" ] || REC="($C record --seed $SEED --sec 420 --out $B/tape & p=\$!; $C record --seed $SEED --story track --sec 600 --out $B/tape-track; r=\$?; wait \$p && exit \$r) && "
tools/qa/gpu.sh film --run "$REC$C reel --tape $B/tape && tools/film/check.sh out/film/kintseva.mp4"
mkdir -p "$OUT"; cp out/film/kintseva.mp4 out/film/kintseva-sheet*.jpg "$OUT/"; echo "готово за $((SECONDS - T0)) с: $OUT/kintseva.mp4"
