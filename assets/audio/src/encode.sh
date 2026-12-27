#!/bin/bash
# encode.sh ПАПКА: wav и bank.json с сервера → AAC в assets/audio. Запускать на маке, нужен afconvert.
set -e; I=$1; cd "$(dirname "$0")/.."; shopt -s nullglob
one() { case $(basename "$1") in *32.wav) b=72000;; *24.wav) b=48000;; *16.wav) b=36000;; *12.wav) b=28000;; *) b=20000;; esac; afconvert -f m4af -d aac -b $b -q 127 -s 0 "$1" "$2"; }
if [ -d $I/wav ]; then rm -f *.m4a rare/*.m4a; mkdir -p rare; n=0; for f in $I/wav/*.wav $I/wav/rare/*.wav; do o=${f#$I/wav/}; one $f ${o%.wav}.m4a & n=$((n+1)); [ $((n%10)) = 0 ] && wait; done; wait; fi
if [ -d $I/voice ]; then mkdir -p voice; n=0; for f in $I/voice/*.wav; do afconvert -f m4af -d aac@24000 -b 48000 -q 127 -s 0 $f "voice/$(basename ${f%.wav}).m4a" & n=$((n+1)); [ $((n%8)) = 0 ] && wait; done; wait; fi
python3 - $I <<'P'
import json, os, re, subprocess, sys, glob
b = json.load(open(sys.argv[1] + '/bank.json')) if os.path.exists(sys.argv[1] + '/bank.json') else json.load(open('bank.json'))
v = {}
for f in sorted(glob.glob('voice/*.m4a')):
    d = float(re.search(r'estimated duration: ([\d.]+)', subprocess.run(['afinfo', f], capture_output=True, text=True).stdout).group(1)); v[os.path.basename(f)[:-4]] = round(d, 2)
b['voice'] = v; json.dump(b, open('bank.json', 'w'), ensure_ascii=False, separators=(',', ':'))
P
du -ch *.m4a rare/*.m4a | tail -1; [ -d voice ] && du -sh voice; ls *.m4a | xargs ls -la | awk '{print $5,$9}'
