#!/bin/bash
# tools/merge.sh — слить свою ветку в main. С 27.12 это делает общий поезд ансамблей, train: настройки в train.json, ответы разобраны в ~/ensemble/tools/README.md.
# Старый поезд (train.py) рядом с новым не запускай: они не знают друг о друге.
exec train "$@"
