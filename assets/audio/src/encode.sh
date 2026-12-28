#!/bin/bash
# encode.sh ПАПКА: wav и bank.json с сервера → AAC в assets/audio. Запускать на маке, нужен afconvert. Файлы, где звук тот же, не трогает (place.py).
set -e; I=$1; cd "$(dirname "$0")/.."; shopt -s nullglob
one() { case $(basename "$1") in *32.wav) b=72000;; *24.wav) b=48000;; *16.wav) b=36000;; *12.wav) b=28000;; *) b=20000;; esac; afconvert -f m4af -d aac -b $b -q 127 -s 0 "$1" "$2"; }
N=$(mktemp -d); trap 'rm -rf "$N"' EXIT; mkdir -p "$N/bank/rare" "$N/voice" voice rare
if [ -d $I/wav ]; then n=0; for f in $I/wav/*.wav $I/wav/rare/*.wav; do o=${f#$I/wav/}; one $f "$N/bank/${o%.wav}.m4a" & n=$((n+1)); [ $((n%10)) = 0 ] && wait; done; wait; python3 src/place.py "$N/bank" . $(grep -q '"only"' "$I/bank.json" && echo оставить); fi
if [ -d $I/voice ]; then n=0; for f in $I/voice/*.wav; do afconvert -f m4af -d aac@24000 -b 48000 -q 127 -s 0 $f "$N/voice/$(basename ${f%.wav}).m4a" & n=$((n+1)); [ $((n%8)) = 0 ] && wait; done; wait; python3 src/place.py "$N/voice" voice оставить; fi
python3 - $I <<'P'
import json, os, re, subprocess, sys, glob
b = json.load(open(sys.argv[1] + '/bank.json')) if os.path.exists(sys.argv[1] + '/bank.json') else json.load(open('bank.json'))
if 'only' in b:  # часть групп: старое в них уходит, остальной банк как был
    o, g = json.load(open('bank.json')), set(b.pop('only')); gone = {k for k, f in o['files'].items() if f['group'] in g}
    b = dict(mark=o['mark'], files={**{k: f for k, f in o['files'].items() if k not in gone}, **b['files']}, sounds={**{k: c for k, c in o['sounds'].items() if c['f'] not in gone}, **b['sounds']})
v = {}
for f in sorted(glob.glob('voice/*.m4a')):
    d = float(re.search(r'estimated duration: ([\d.]+)', subprocess.run(['afinfo', f], capture_output=True, text=True).stdout).group(1)); v[os.path.basename(f)[:-4]] = round(d, 2)
b['voice'] = v; json.dump(b, open('bank.json', 'w'), ensure_ascii=False, separators=(',', ':'))
P
du -ch *.m4a rare/*.m4a | tail -1; [ -d voice ] && du -sh voice; ls *.m4a | xargs ls -la | awk '{print $5,$9}'
