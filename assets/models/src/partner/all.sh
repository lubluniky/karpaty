#!/bin/bash
# Всё с нуля: all.sh m|f  (одежда тканью -> сборка -> запечка -> раскраска -> glb). Логи out/<кто>-*.log
set -e; P=assets/models/src/partner; w=$1; run(){ python $P/$1.py $2 $w > out/$w-$2.log 2>&1 || { echo "сломалось $2"; tail -3 out/$w-$2.log; exit 1; }; }
run things boots & a=$!; run things beanie & b=$!; run cloth jacket & c=$!; run cloth hood & d=$!; wait $a; run cloth jeans & e=$!; wait $c; run things pack & f=$!; for x in $b $d $e $f; do wait $x; done; echo "части $w: $SECONDS с"
python $P/build.py $w > out/$w-build.log 2>&1 || { tail -4 out/$w-build.log; exit 1; }; python $P/paint.py $w > out/$w-paint.log 2>&1 || { tail -4 out/$w-paint.log; exit 1; }; echo "готово $w: $SECONDS с"; grep "треуг\|атлас\|попали\|уровни" out/$w-build.log out/$w-paint.log
python $P/pack.py $w > out/$w-pack.log 2>&1 || { tail -4 out/$w-pack.log; exit 1; }; echo "упаковано $w: $SECONDS с"; grep "МБ\|файл" out/$w-pack.log
