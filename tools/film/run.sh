#!/bin/bash
# Ролик настоящей игры одной командой, из корня своей копии:  tools/film/run.sh
#   --scout   сыграть и показать по кадру в секунду на сцену, без съёмки: out/film/scout/*.jpg
#   --tape    не играть заново, взять прошлую ленту; сцены, где ничего не менялось, тоже не переснимаются
#   --seed N  другая ночь;  SCENES=файл.json из tools/film — другой список сцен;  CLEAN=1 — вторая машина, как у tools/qa/gpu.sh
# Что происходит: сервер собирается с тактом по зову, сборка едет на машину с видеокартой, двое играют главу на настоящих правилах (лента),
# потом сцены из scenes.json снимаются по ленте кадр за кадром вместе со звуком игры. Ленты и ролик возвращаются в out/film.
set -euo pipefail; cd "$(git rev-parse --show-toplevel)"; SEED=333; REC=1; DO=reel; OUT=${FILM_OUT:-out/film/gotovo}; T0=$SECONDS
while [ $# -gt 0 ]; do case $1 in --tape) REC=;; --scout) DO=scout;; --seed) SEED=$2; shift;; *) echo "не знаю $1"; exit 2;; esac; shift; done
D=~/ensemble-work/karpaty.shots; ID=$([ -n "${CLEAN:-}" ] && cat $D/gpu-clean.id 2>/dev/null || cat $D/gpu.id); S="ssh -o BatchMode=yes -F $HOME/.config/builder/gpu/$ID.conf"; B=/root/shots/film-bin
tools/film/host.sh; $S "$ID" mkdir -p $B/tape $B/tape-track; rsync -az -e "$S" out/film/karpaty-film "$ID:$B/"
[ -n "$REC" ] || for t in tape tape-track; do rsync -az -e "$S" --include='[01].json' --exclude='*' out/film/$t/ "$ID:$B/$t/"; done
# На общей машине берём себе двенадцать ядер, на чистой мы одни.
C="$([ -n "${CLEAN:-}" ] || echo 'taskset -c 60-71') node --no-warnings tools/film/film.mjs"
GO="command -v ffmpeg >/dev/null || { apt-get update -qq && apt-get install -y -qq ffmpeg; } >/dev/null 2>&1; mkdir -p out/film/tape out/film/tape-track; "
# Два заезда сразу: вся история вдвоём и дорога до ели глазами машиниста (напарником бот сервера).
[ -z "$REC" ] || GO+="$C record --seed $SEED --sec 420 --out $B/tape & p=\$!; $C record --seed $SEED --story track --sec 600 --out $B/tape-track; wait \$p; "
GO+="cp $B/tape/[01].json out/film/tape/; cp $B/tape-track/0.json out/film/tape-track/; $C $DO --parts $B/parts --tape $B/tape${SCENES:+ --scenes ./$SCENES}"
[ $DO = scout ] || GO+="; cp $B/parts/*.json out/film/; tools/film/check.sh out/film/kintseva.mp4"
tools/qa/gpu.sh film --run "$GO"
[ $DO = reel ] || { echo "прикидка за $((SECONDS - T0)) с: out/film/scout"; exit; }
mkdir -p "$OUT"; cp out/film/kintseva.mp4 out/film/kintseva-sheet*.jpg "$OUT/"; echo "готово за $((SECONDS - T0)) с: $OUT/kintseva.mp4"
