#!/bin/bash
# Тяжёлые сетки одежды в общий кэш $KIT/partner, без сборки glb: bash client/src/ui/bake/parts.sh [m f]. Готовое не пересчитывает.
# Источники качаем по одному и с паузой: сервер MakeHuman на залп отвечает 429.
P=assets/models/src/partner; D=$KIT/partner; mkdir -p out $D
for n in mh mpfb faceunits01; do for i in 1 2 3 4 5 6 7 8; do [ -d $KIT/people-src/$n ] && break; [ $i = 1 ] || sleep 50; [ -d $KIT/people-src/$n ] && break; python $P/src.py $n; done; [ -d $KIT/people-src/$n ] || { echo "нет источника $n"; exit 1; }; done; echo "источники: $SECONDS с"
one(){ [ -f $D/$2-$3.npz ] || python $P/$1.py $3 $2 > out/$2-$3.log 2>&1 || { echo "сломалось $2 $3"; tail -3 out/$2-$3.log; }; }
who(){ w=$1; one things $w boots & a=$!; one things $w beanie & b=$!; one cloth $w jacket & c=$!; one cloth $w hood & d=$!; wait $a; one cloth $w jeans; wait $b $c $d; echo "части $w: $SECONDS с"; }
for w in "${@:-m}"; do who $w & done; wait; ls -l $D
