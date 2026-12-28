#!/bin/bash
# Части одной попутчицы в кэш набора и снимок формы: bash parts_f.sh КЛЮЧ "часть,часть" ["виды"] [near|full]. Ткань, которая не зависит от другой, идёт одновременно.
. assets/models/src/kit/on; export THREADS=${THREADS:-3}; P=assets/models/src/partner; K=$1; T=$SECONDS
one(){ case ",$PARTS," in *",$1,"*) python $P/all.py $K -part $1 $2 > out/$K-$1.log 2>&1 || { echo "сломалось $K $1"; tail -4 out/$K-$1.log | cut -c1-700; }; echo "$K $1 $((SECONDS-T)) с";; esac; }
PARTS=$2; (one boots things:boots; one jeans cloth:jeans) & (one jacket cloth:jacket; one fleece wear_f:fleece; one bag wear_f:bag; one kerchief wear_f:kerchief; one scarf wear_f:scarf) & wait
python $P/view_f.py $K-body $K jacket,jeans,boots,fleece,bag,kerchief,scarf ${3:-front,34,sidel,back} $4 > out/$K-view.log 2>&1 || tail -4 out/$K-view.log | cut -c1-700
