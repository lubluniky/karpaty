#!/bin/bash
# Снимки на настоящей видеокарте (общая RTX PRO 6000). Одна команда из корня своей копии:
#   tools/qa/gpu.sh <своё-имя> "страница?параметры|файл.png|флаги shot.mjs" ["…" …]
#   tools/qa/gpu.sh cabin "sandbox/wagon.html|wagon.png|--dpr 2" "sandbox/wagon.html|wagon-phone.png|--size 912x420 --dpr 1.75 --stats"
# Правки уезжают на карту вместе с незакоммиченными, там же собирается dist, снимки идут по четыре сразу (у карты всего 27 ядер на всех, рядом запекают) и ложатся в out/. Очереди сервера нет.
# Вместо снимка можно любую команду: tools/qa/gpu.sh cabin --run 'node tools/qa/walk.mjs --out out'
# CLEAN=1 перед командой — вторая машина (RTX 4090, ID в gpu-clean.id там же, где gpu.id): там только то, где важно чистое время (слепые проходы, замеры скорости). Её нет — пойдёт на общую.
# Карту не поднимаем и не гасим. Её ID лежит в папке «<главная копия>.shots», файл gpu.id; карты нет — снимай через builder, как в шапке tools/shot.mjs.
set -euo pipefail
[ "$(df -g / | awk 'END{print $4}')" -ge 20 ] || { echo "на диске меньше 20 ГБ: не начинаю. Убери своё лишнее и скажи лиду"; exit 8; }
N=${1:?имя}; shift; [[ "$N" =~ ^[a-z0-9-]+$ ]] || { echo "имя: латиница, цифры, дефис"; exit 2; }
[ $# -gt 0 ] || { echo "нечего снимать, пример в шапке $0"; exit 2; }
HERE=$(cd "$(dirname "$0")/.." && pwd); cd "$(git rev-parse --show-toplevel)"
D=$(git rev-parse --path-format=absolute --git-common-dir); D=${D%/.git}.shots; ID=$([ -n "${CLEAN:-}" ] && cat "$D/gpu-clean.id" 2>/dev/null || cat "$D/gpu.id" 2>/dev/null || true); F="$HOME/.config/builder/gpu/$ID.conf"
[ -n "$ID" ] && [ -f "$F" ] || { echo "карты сейчас нет: снимай через builder или спроси, кто её поднимает"; exit 3; }
S=(ssh -o BatchMode=yes -o ConnectTimeout=15 -F "$F" "$ID"); R="~/shots/w/$N"
# Ключи и личное (письмо владельца) на карту не едут.
git ls-files -co --exclude-standard | grep -vE '(^|/)\.env|\.(pem|key|p12)$|^data/personal\.json$|^assets/personal/|^assets/models/src/|^(out|builder-out)/' | while read -r f; do [ -f "$f" ] && printf '%s\n' "$f"; done > "${TMPDIR:-/tmp}/karpaty-gpu-$N.txt"
"${S[@]}" "mkdir -p $R && rm -rf $R/out $R/client $R/data"
# С мака едет только то, чего на карте ещё нет ни у кого: такие же файлы берём из шести свежих папок соседей (сверка по содержимому).
NEAR=(); while read -r d; do NEAR+=(--copy-dest="$d"); done < <("${S[@]}" "ls -dt ~/shots/w/*/ 2>/dev/null | grep -v '/$N/' | head -6")
rsync -ac ${NEAR[@]+"${NEAR[@]}"} --files-from="${TMPDIR:-/tmp}/karpaty-gpu-$N.txt" -e "ssh -o BatchMode=yes -F '$F'" ./ "$ID:${R#\~/}/"
# Съёмщик всегда тот, что рядом с этим файлом: в чужой копии он может быть старым.
rsync -a -e "ssh -o BatchMode=yes -F '$F'" "$HERE/shot.mjs" "$ID:${R#\~/}/tools/shot.mjs"
if [ "$1" = --run ]; then shift; CMD="$*"; else
  CMD='e=0; p=(); '; i=0
  for j in "$@"; do IFS='|' read -r page file flags <<<"$j"; [ -n "$page" ] && [ -n "${file:-}" ] || { echo "непонятно: $j"; exit 2; }
    CMD+="node tools/shot.mjs $(printf %q "$page") $(printf %q "out/$file") --need-gpu ${flags:-} & p+=(\$!); "; i=$((i+1)); [ $((i % 4)) = 0 ] && CMD+='for q in ${p[@]}; do wait $q || e=1; done; p=(); '; done
  CMD+='for q in ${p[@]}; do wait $q || e=1; done; exit $e'
fi
r=0; "${S[@]}" "bash -s" <<E2 || r=$?
set -euo pipefail
export PATH=~/shots/node/bin:~/shots/go/bin:\$PATH GOPATH=~/shots/gopath GOCACHE=~/shots/gocache PLAYWRIGHT_BROWSERS_PATH=~/shots/pw
( flock 9; cd ~/shots
  [ -f ok1 ] || { mkdir -p node; V=\$(curl -sfL https://nodejs.org/dist/latest-v24.x/ | grep -o 'node-v24[0-9.]*-linux-x64.tar.xz' | head -1); curl -sfL https://nodejs.org/dist/latest-v24.x/\$V | tar xJ -C node --strip-components 1
    npm init -y >/dev/null; npm i --silent --no-audit --no-fund playwright@1.66.1; npx playwright install --with-deps chromium >inst.log 2>&1; touch ok1; }
  # Без libEGL Chromium молча рисует процессором: 12 ядер на страницу, карта стоит.
  ldconfig -p | grep -q libEGL.so.1 && ldconfig -p | grep -q libGLESv2.so.2 || { apt-get update -qq && apt-get install -y -qq libegl1 libgles2; } >egl.log 2>&1
  [ -x go/bin/go ] || curl -sfL https://go.dev/dl/\$(curl -sfL 'https://go.dev/VERSION?m=text' | head -1).linux-amd64.tar.gz | tar xz
) 9>~/shots/.lock
cd $R; H=\$(sha1sum package-lock.json | cut -c1-12); M=~/shots/nm-\$H
( flock 9; [ -f \$M/ok ] || { mkdir -p \$M; cp package.json package-lock.json \$M/; (cd \$M && npm ci --silent --no-audit --no-fund && touch ok); } ) 9>~/shots/.lock
rm -rf node_modules; cp -rs \$M/node_modules node_modules 2>/dev/null || cp -r \$M/node_modules node_modules
[ -e node_modules/playwright ] || cp -r ~/shots/node_modules/playwright ~/shots/node_modules/playwright-core node_modules/
# Процессов на карте 16 896 на всех, браузер берёт под сотню. Тесно — ждём до пяти минут, а не валим соседей и поезд.
for i in \$(seq 60); do U=\$(cat /sys/fs/cgroup/pids.current 2>/dev/null || cat /sys/fs/cgroup/pids/pids.current 2>/dev/null || echo 0); [ "\$U" -gt 12000 ] || break; [ \$i != 1 ] || echo "на карте тесно: \$U процессов, жду"; sleep 5; done
npx vite build --logLevel warn; mkdir -p out
$CMD
E2
mkdir -p out; rsync -a -e "ssh -o BatchMode=yes -F '$F'" "$ID:${R#\~/}/out/" out/; exit $r
