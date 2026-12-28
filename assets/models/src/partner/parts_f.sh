#!/bin/bash
# Части одной попутчицы в кэш набора и снимок формы: bash parts_f.sh КЛЮЧ "часть,часть" ["виды"] [near|full]. Ткань, которая не зависит от другой, идёт одновременно. Что чем шьётся — в who/КЛЮЧ.py.
. assets/models/src/kit/on; export THREADS=${THREADS:-3}; P=assets/models/src/partner; K=$1; T=$SECONDS; PARTS=$2; mkdir -p out
fn(){ python -c "from partner import who;o=who.load('$K');d={**o['parts'],**{x['name']:x['make'] for x in o['extra']}};print(d.get('$1') or '')"; }
one(){ case ",$PARTS," in *",$1,"*) python $P/all.py $K -part $1 $(fn $1) > out/$K-$1.log 2>&1 || { echo "сломалось $K $1"; tail -4 out/$K-$1.log | cut -c1-700; }; echo "$K $1 $((SECONDS-T)) с";; esac; }
(one boots; one jeans; one skirt) & (one jacket; one fleece; one bag; one kerchief; one scarf) & wait
python $P/view_f.py $K-body $K jacket,jeans,skirt,boots,fleece,bag,kerchief,scarf ${3:-front,34,sidel,back} $4 > out/$K-view.log 2>&1 || tail -4 out/$K-view.log | cut -c1-700
