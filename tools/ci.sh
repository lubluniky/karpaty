#!/bin/bash
# tools/ci.sh [client|server] — проверить закоммиченное в этой копии на тёплой машине: node_modules и кэш Go там уже есть, едут
# только изменённые файлы. Сначала процессор машины с видеокартой (её делят с художниками, картинки и запечка главнее: у нас nice, шесть мест
# по 4 ядра: так разрешил хозяин карты, её потолок 27 ядер на всех), нет её — постоянная машина Builder. Запускает это tools/merge.sh, руками обычно не нужно.
# Код 0 — хорошо, 1 — красно, 9 — ни одной машины нет. tools/ci.sh up — поднять машину Builder, одну на всех; down — снять её.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"; G=$(git rev-parse --path-format=absolute --git-common-dir); BOX=$G/warm.box; PART=${1:-}
T=$(mktemp -d); W=; trap 'rm -rf "$T"; free; [ -z "$W" ] || git branch -qD "ci/$W" 2>/dev/null || true' EXIT
slot(){ # $1 имя машины, $2 места по порядку, $3 now — не ждать. Замок системный, на открытом файле 8: умер хозяин и его ssh — снялся сам
  local i n q=$G/warm.q/$1.${2// /} me; mkdir -p "$q"; me=$q/$(date +%s).$$; case $PWD in */train[0-9]*) me=$q/0.$$;; esac; # поезд слияний без очереди: за ним стоят все
  [ -n "${3:-}" ] || : > "$me"
  for i in $(seq 2400); do
    if [ -n "${3:-}" ] || first "$q" "$me"; then for n in $2; do exec 8>> "$G/warm.lock.$1.$n"
      if perl -e 'open F, ">&=8"; exit !flock(F, 6)'; then N=$n; rm -f "$me"; return; fi; done; free; fi
    [ -z "${3:-}" ] || return 9; [ "$i" != 1 ] || echo "места на $1 заняты, жду: передо мной $(( $(ls "$q" | wc -l) - 1 ))"; sleep 0.5; done; rm -f "$me"; return 9; }
first(){ # кто пришёл раньше, тот и пробует; номерки умерших выбрасываем
  local f; for f in "$1"/*; do [ "$f" != "$2" ] || return 0; kill -0 "${f##*.}" 2>/dev/null && return 1; rm -f "$f"; done; return 0; }
free(){ exec 8>&-; }

card(){ # папка места живёт на машине постоянно, rsync досылает разницу
  local f="$HOME/.config/builder/gpu/$1.conf" r=0 d; local s=(ssh -o BatchMode=yes -o ConnectTimeout=8 -o ServerAliveInterval=10 -F "$f" "$1")
  slot "$1" "${MINE:-3 4 5 6}" || return 9; [ ! -e "$T/gone" ] || { free; return 9; }; d="~/ci/u$N"
  git ls-files | grep -vE '(^|/)\.env|\.(pem|key|p12)$|^data/personal|^assets/personal/|^assets/models/src/' > "$T/files" # личное на карту не едет никогда, даже заглушка
  "${s[@]}" "mkdir -p $d; [ -e $d/package.json ] || cp -r ~/ci/u1/. $d/ 2>/dev/null || cp -r ~/ci/t1/. $d/ 2>/dev/null || { s=\$(ls -dt ~/shots/w/*/ 2>/dev/null | head -1); [ -z \"\$s\" ] || cp -r \"\$s.\" $d/ 2>/dev/null; } || true
    cd $d; exec 9> ../u$N.lock; flock 9; rm -rf node_modules dist out; cat > ../u$N.files; find . -type f | sed 's|^\./||' | sort > ../u$N.have; sort ../u$N.files | comm -13 - ../u$N.have | tr '\n' '\0' | xargs -0r rm -f" < "$T/files" || { free; return 9; }
  rsync -rlpc --files-from="$T/files" -e "ssh -o BatchMode=yes -o ConnectTimeout=8 -F '$f'" ./ "$1:${d#\~/}/" || { free; return 9; }
  local LOW="nice -n 10 taskset -c \$c-\$((c+3))"; [ -z "$MINE" ] || LOW= # поезд едет без nice и на любых ядрах: так разрешил хозяин карты
  "${s[@]}" bash -s <<R || r=$?
set -e; cd $d; export PATH=~/shots/go/bin:~/shots/node/bin:\$PATH GOCACHE=~/shots/gocache GOMAXPROCS=4
K=\$(sha1sum package-lock.json | cut -c1-12); M=~/shots/nm-\$K
( flock 9; [ -f \$M/ok ] || { mkdir -p \$M; cp package.json package-lock.json \$M/; (cd \$M && npm ci --silent --no-audit --no-fund && touch ok); } ) 9> ~/shots/.lock || exit 9
ln -sfn \$M/node_modules node_modules
c=\$(( $N * 4 + 180 )); exec flock ../u$N.lock timeout 150 $LOW node tools/check.mjs $PART
R
  free; [ $r -le 1 ] || return 9; return $r; }

box(){ # машина Builder, одна команда за раз: история лежит в r.git, едет снимок без моделей и звука, проверке они не нужны. $2: now — места не ждём
  local h r=0 c k=.light no='^assets/world/'; [ "$PART" != client ] || { k=.all; no='^assets/'; } # тестам клиента нужны звук, текстуры и модели
  slot "$1" 1 ${2:-} || return 9; [ ! -e "$T/gone" ] || { free; return 9; }; h=$(cat "$G/warm.have.$1$k" 2>/dev/null || cat "$G/warm.have.$1"); W=$(git rev-parse --short=12 HEAD)-$$
  # следующий снимок поверх прошлого: едет только разница
  export GIT_INDEX_FILE=$T/index; git read-tree HEAD; git ls-files -z assets | { grep -zv "$no" || true; } | git update-index -z --force-remove --stdin; c=$(git write-tree); unset GIT_INDEX_FILE
  c=$(git commit-tree "$c" -p "$h" -m light) || { free; return 9; }
  git branch -f "ci/$W" "$c"; git -C "$T" init -q
  if git bundle create -q "$T/$W.bundle" "ci/$W" "^$h" 2>/dev/null; then (cd "$T"; builder push "$1" > /dev/null 2>&1) || { free; return 9; }; rm -f "$T/$W.bundle"; fi
  builder exec --timeout 6m "$1" -- "set -e; cd /work; export PATH=/usr/local/go/bin:\$PATH GOMAXPROCS=4
[ ! -s $W.bundle ] || flock r.lock git --git-dir=r.git fetch -q $W.bundle refs/heads/ci/$W:refs/have/$W || exit 7; rm -f $W.bundle; git --git-dir=r.git cat-file -e '$c^{commit}' || exit 7
mkdir -p w nm; trap 'rm -rf /work/w/$W' EXIT; mkdir w/$W; git --git-dir=r.git archive $c | tar x -C w/$W; cd w/$W
N=/work/nm/\$(sha256sum package-lock.json | cut -c1-16)
( flock 9; [ -e \$N/ok ] || { mkdir -p \$N; cp package.json package-lock.json \$N/; (cd \$N; npm ci --silent --no-audit --no-fund); touch \$N/ok; } ) 9> /work/nm.lock || exit 7
ln -s \$N/node_modules node_modules; node tools/check.mjs $PART" 2>&1 | grep -v '^builder:' || r=${PIPESTATUS[0]}
  [ $r -gt 1 ] || echo "$c" > "$G/warm.have.$1$k"; free; [ $r -le 1 ] || return 9; return $r; }

full(){ [ -n "$b" ] && [ -e "$G/warm.have.$b.all" ]; } # машина Builder годится клиенту, когда модели и звук на ней уже лежат: первый раз они едут долго, tools/ci.sh fill
race(){ # клиент: карта, а не успела за 35 с или не ответила — ещё и машина Builder; чей ответ первый, тот и берём. Второй доработает сам и сам вернёт место
  local a z q= n=0 c d; a=$(mktemp -d); z=$(mktemp -d)
  leg "$a" card "$id" &
  while :; do c=$(cat "$a/code" 2>/dev/null || true); d=$(cat "$z/code" 2>/dev/null || true)
    if [ -n "$c" ] && [ "$c" != 9 ]; then cat "$a/out"; break; fi
    if [ -n "$d" ] && [ "$d" != 9 ]; then echo "карта не успела, ответила машина Builder"; cat "$z/out"; c=$d; break; fi
    if [ -z "$q" ] && full && { [ $n -ge "${LATE:-70}" ] || [ "$c" = 9 ]; }; then q=1; leg "$z" box "$b" & fi
    if [ "$c" = 9 ] && { ! full || [ "$d" = 9 ]; }; then break; fi
    n=$((n+1)); sleep 0.5; done
  touch "$a/gone" "$z/gone"; [ ! -e "$a/code" ] || rm -rf "$a"; [ -n "$q" ] && [ ! -e "$z/code" ] || rm -rf "$z"; return "$c"; }
leg(){ ( trap 'free; [ -z "$W" ] || git branch -qD "ci/$W" 2>/dev/null; [ ! -e "$T/gone" ] || rm -rf "$T"' EXIT; T=$1; shift; PART=client; r=0; "$@" || r=$?; echo $r > "$T/c.tmp"; mv "$T/c.tmp" "$T/code" ) > "$1/out" 2>&1; }

case "$PART" in
up) id=$(builder up --as kintseva-ci --cpu "${CPU:-8}" --mem "${MEM:-10}" --disk 14 --hold 4h --boat never --wait 25m --no-tree | tail -1)
  git -C "$T" init -q; h=$(git rev-parse main); git bundle create -q "$T/all.bundle" main; (cd "$T"; builder push "$id")
  builder exec "$id" -- 'git init -q --bare r.git; git --git-dir=r.git fetch -q $PWD/all.bundle +main:refs/have/main && rm all.bundle'
  echo "$h" > "$G/warm.have.$id"; echo "$id" > "$BOX"; echo "машина $id готова"; exit;;
fill) id=$(cat "$BOX"); h=$(cat "$G/warm.have.$id"); c=$(git commit-tree "main^{tree}" -p "$h" -m all); git branch -f "ci/fill-$$" "$c"; git -C "$T" init -q; git bundle create -q "$T/fill.bundle" "ci/fill-$$" "^$h"; git branch -qD "ci/fill-$$"; ls -lh "$T/fill.bundle" | awk '{print $5}'
  (cd "$T"; builder push "$id"); slot "$id" 1; builder exec "$id" -- "cd /work; git --git-dir=r.git fetch -q /work/fill.bundle +refs/heads/ci/fill-$$:refs/have/fill && rm fill.bundle"; echo "$c" > "$G/warm.have.$id.all"; echo "модели и звук на $id"; exit;;
down) id=$(cat "$BOX"); rm -f "$BOX" "$G/warm.have.$id" "$G/warm.have.$id.light" "$G/warm.have.$id.all"; builder rm "$id"; exit;;
esac
MINE=; case $PWD in */train[0-9]*) MINE="1 2 3 4 5 6";; esac # места 1 и 2 держим для поезда, запущенным руками — остальные
r=9; id=; [ "${CI:-}" = box ] || id=$(cat "${G%/.git}.shots/gpu.id" 2>/dev/null || true) # CI=box — сразу на машину Builder
[ -n "$id" ] && [ -f "$HOME/.config/builder/gpu/$id.conf" ] || id=; b=$(cat "$BOX" 2>/dev/null || true)
here(){ # сервер на этом маке, 20 с и 4 ядра, по одному, если мак свободен: в тестах настоящие часы, на забитой машине они врут
  command -v go > /dev/null && mac-load 2> /dev/null | grep -q '^ok' && slot here 1 || return 9 # подождать здесь быстрее: на машине Builder то же идёт 90 с
  local r=0; GOMAXPROCS=4 GOFLAGS=-p=2 node tools/check.mjs server || r=$?; free; return $r; }
half(){ # серверная половина: этот мак, машина Builder; 9 — остаётся карта
  local r=0; here || r=$?; [ $r = 9 ] && [ -n "$b" ] || return $r; r=0; PART=server box "$b" || r=$?; return $r; }
if [ "$PART" != client ] && [ "${CI:-}" != box ]; then # половины идут одновременно
  mkdir "$T/b"; ( trap 'git branch -qD "ci/$W" 2>/dev/null || true' EXIT; T=$T/b; r=0; half || r=$?; echo $r > "$T/code" ) & p=$!
  c=0; [ "$PART" = server ] || [ -z "$id" ] || { race || c=$?; }
  wait $p || true; s=$(cat "$T/b/code" 2>/dev/null || echo 9)
  [ $c != 1 ] && [ $s != 1 ] || exit 1
  [ $s = 9 ] || { [ "$PART" != server ] && { [ $c = 9 ] || [ -z "$id" ]; } || exit 0; PART=client; }
  [ $s != 9 ] || [ "$PART" = server ] || [ $c = 9 ] || [ -z "$id" ] || PART=server
fi
if [ "$PART" = client ] && [ -n "$id" ]; then r=0; race || r=$?; exit $r; fi
[ -z "$id" ] || { r=0; card "$id" || r=$?; }
[ $r != 9 ] || [ -z "$b" ] || { r=0; box "$b" || r=$?; }
exit $r
