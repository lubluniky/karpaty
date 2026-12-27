#!/bin/bash
# tools/merge.sh — слить свою ветку в main. Запускать из своей копии, всё закоммичено. Как это устроено — в шапке train.py.
# FIRST=1 — без очереди, только по слову лида. Запас, если поезд сломался: tools/merge-old.sh.
exec python3 "$(cd "$(dirname "$0")" && pwd)/train.py" "$@"
