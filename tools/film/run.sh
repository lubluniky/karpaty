#!/bin/bash
# Ролик настоящей игры одной командой, из корня своей копии:  tools/film/run.sh
#   --scout   сыграть и показать по кадру в секунду на сцену, без съёмки: out/film/scout/*.jpg
#   --tape    не играть заново, взять прошлую ленту; сцены, где ничего не менялось, тоже не переснимаются
#   --seed N  другая ночь;  SCENES=файл.json из tools/film — другой список сцен;  FILM_OUT=папка — куда положить готовое (out/film/gotovo)
#   FILM_RUN  чем запускать на машине с видеокартой: увозит папку, выполняет там последний аргумент и привозит out/. Пример: FILM_RUN='./my-gpu.sh film'. По умолчанию tools/qa/gpu.sh, CLEAN=1 действует как у него
#   FILM_CPUS какие ядра занять, если машина общая: FILM_CPUS=0-11.  FILM_KEEP=папка там же для лент и снятых сцен, живёт между запусками
# Что происходит: сервер собирается с тактом по зову, сборка едет на машину с видеокартой, двое играют главу на настоящих правилах (лента),
# потом сцены из scenes.json снимаются по ленте кадр за кадром вместе со звуком игры. Ленты и ролик возвращаются в out/film.
set -euo pipefail; cd "$(git rev-parse --show-toplevel)"; SEED=333; REC=1; DO=reel; OUT=${FILM_OUT:-out/film/gotovo}; T0=$SECONDS
while [ $# -gt 0 ]; do case $1 in --tape) REC=;; --scout) DO=scout;; --seed) SEED=$2; shift;; *) echo "не знаю $1"; exit 2;; esac; shift; done
RUN=${FILM_RUN:-tools/qa/gpu.sh film --run}; B=${FILM_KEEP:-../../film-bin}; H=tools/film/host
# Программа сервера и прошлые ленты едут вместе с кодом: на время запуска лежат рядом с ним.
trap 'rm -rf $H/karpaty-film $H/tape $H/tape-track' EXIT; tools/film/host.sh; cp out/film/karpaty-film $H/
GO="command -v ffmpeg >/dev/null || { apt-get update -qq && apt-get install -y -qq ffmpeg; } >/dev/null 2>&1; mkdir -p out/film/tape out/film/tape-track $B/tape $B/tape-track; "
C="${FILM_CPUS:+taskset -c $FILM_CPUS }node --no-warnings tools/film/film.mjs"
# Два заезда сразу: вся история вдвоём и дорога до ели глазами машиниста (напарником бот сервера).
if [ -n "$REC" ]; then GO+="$C record --server $H/karpaty-film --seed $SEED --sec 420 --out $B/tape & p=\$!; $C record --server $H/karpaty-film --seed $SEED --story track --sec 600 --out $B/tape-track; wait \$p; "
else mkdir -p $H/tape $H/tape-track; cp out/film/tape/[01].json $H/tape/; cp out/film/tape-track/0.json $H/tape-track/; GO+="cp $H/tape/*.json $B/tape/; cp $H/tape-track/*.json $B/tape-track/; "; fi
GO+="cp $B/tape/[01].json out/film/tape/; cp $B/tape-track/0.json out/film/tape-track/; $C $DO --parts $B/parts --tape $B/tape${SCENES:+ --scenes ./$SCENES}"
[ $DO = scout ] || GO+="; cp $B/parts/*.json out/film/; tools/film/check.sh out/film/kintseva.mp4"
$RUN "$GO"
[ $DO = reel ] || { echo "прикидка за $((SECONDS - T0)) с: out/film/scout"; exit; }
mkdir -p "$OUT"; cp out/film/kintseva.mp4 out/film/kintseva-sheet*.jpg "$OUT/"; echo "готово за $((SECONDS - T0)) с: $OUT/kintseva.mp4"
