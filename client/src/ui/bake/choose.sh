#!/bin/bash
# Сцена выбора по частям, до четырёх одновременно: choose.sh [wagon 1 2 3 4 5 6]. Логи out/choose/<часть>.log
mkdir -p out/choose; J=${JOBS:-4}
printf '%s\n' ${@:-wagon 1 2 3 4 5 6} | xargs -P $J -I{} bash -c 'python client/src/ui/bake/choose.py build {} > out/choose/{}.log 2>&1 && grep "готово" out/choose/{}.log | tail -1 || { echo "сломалось {}"; grep -v "^Info" out/choose/{}.log | tail -6; }'
