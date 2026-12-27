#!/bin/bash
# Проход с журналом самого браузера: почему пропала видеокарта. На карте: tools/qa/gpu.sh <имя> --run 'tools/qa/gpuwatch.sh --chapter 2 --hands --jobs 1'
# Всё после имени уходит в pair.mjs. Ложится в out/pair: browser.txt (слова Chromium), gpu.txt (раз в секунду: время, PID процесса видеокарты этой копии, занятая память карты, МиБ).
cd "$(dirname "$0")/../.."; O=out/pair; mkdir -p $O; H=$(pwd -P)
( while :; do ids=; for p in $(pgrep -f -- --type=gpu-process); do [ "$(readlink /proc/$p/cwd 2>/dev/null)" = "$H" ] && ids="$ids $p"; done; echo "$(date +%T)$ids | $(nvidia-smi --query-gpu=memory.used --format=csv,noheader,nounits)"; sleep 1; done > $O/gpu.txt ) & w=$!
CHROME_LOG=1 DEBUG=pw:browser node tools/qa/pair.mjs "$@" 2> $O/browser.txt | while IFS= read -r l; do echo "$(date +%T) $l"; done; r=${PIPESTATUS[0]}; kill $w
echo "--- процесс видеокарты: $(awk '{print $2}' $O/gpu.txt | uniq | tr '\n' ' ')"
grep -nE 'Received signal|SEGV|GPU process|gpu_process_host|watchdog|out of memory|GL_OUT_OF_MEMORY|context lost|blocked' $O/browser.txt | cut -c1-260 | tail -20; exit "$r"
