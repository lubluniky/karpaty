#!/bin/bash
# Образец яркости: безбилетник в лесу главы 1. Кадр: tools/qa/gpu.sh forge-ui-dark "sandbox/dark.html?s=60&off=9&back=220&far=8&fov=33&side=-1.3&turn=25&lean=4|a.png|--size 1824x1026 --dpr 1 --wait 1500"
# Здесь закрашены просвет в шве рукава и клин у манжеты, ноги уходят в туман, кадр темнеет вдвое и холодеет; остальное (BASE и ползунок) делает windows.ts.
# bash client/src/ui/bake/dark.sh out/a.png assets/ui/dark.webp
set -e; T=$(mktemp -d)
magick -size 1824x1026 xc:none -fill '#2f3d50' -draw 'polygon 1206,470 1210,446 1219,438 1221,446 1214,470' -fill '#667E93' -draw 'polygon 1229,500 1240,498 1250,520 1250,536 1229,536' -blur 0x1.2 "$T/coat.png"
magick -size 1824x1026 xc:none -fill '#5c7189' -draw 'ellipse 1180,712 330,34 0,360' -blur 0x22 -channel A -evaluate multiply 1.0 +channel "$T/f1.png"
magick -size 1824x1026 xc:none -fill '#4c5f75' -draw 'ellipse 1080,775 620,62 0,360' -blur 0x34 -channel A -evaluate multiply 0.72 +channel "$T/f2.png"
magick "$1" -depth 16 "$T/coat.png" -composite "$T/f2.png" -composite "$T/f1.png" -composite -channel R -evaluate multiply 0.42 -channel G -evaluate multiply 0.47 -channel B -evaluate multiply 0.52 +channel -depth 8 "$T/o.png"
cwebp -quiet -q 90 -m 6 "$T/o.png" -o "$2"; ls -l "$2"; rm -r "$T"
