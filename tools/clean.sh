#!/bin/bash
# tools/clean.sh [коммит] — проверить сборку с нуля, полторы минуты: свежая копия из git, файлы сверены по суммам, пакеты и кэш Go заново.
# По умолчанию main. Нужна перед меткой: «для вечера» ставится только на коммит, который прошёл её сам. Удача пишется в .git/clean.ok строкой «коммит время».
# Код 0 — хорошо, 1 — красно, 9 — нет карты. Сервер идёт на этом маке, клиент на машине с картой. Личное не едет никуда.
set -uo pipefail
cd "$(dirname "$0")/.."; G=$(git rev-parse --path-format=absolute --git-common-dir); C=$(git rev-parse --verify "${1:-main}^{commit}") || exit 1
id=$(cat ~/ensemble-work/karpaty.shots/gpu.id 2>/dev/null); F=$HOME/.config/builder/gpu/$id.conf; [ -n "$id" ] && [ -f "$F" ] || { echo "карты нет: подними или спроси хозяина"; exit 9; }
X="ssh -o BatchMode=yes -o ConnectTimeout=8 -F $F"; T=$(mktemp -d); D=$HOME/ensemble-work/karpaty.wt.noindex/clean-$$; R=/root/ci/clean-$$
trap 'chmod -R u+w "$T" 2>/dev/null; rm -rf "$T"; git worktree remove --force "$D" 2>/dev/null; $X "$id" "rm -rf $R $R.want" 2>/dev/null' EXIT
git worktree add -q --detach "$D" "$C" || exit 1; cd "$D"; echo "с нуля: ${C:0:7}"
( GOCACHE=$T/go GOMAXPROCS=4 GOFLAGS=-p=2 node tools/check.mjs server ) > "$T/s" 2>&1 & s=$!
git ls-files | grep -vE '(^|/)\.env|\.(pem|key|p12)$|^data/personal|^assets/personal/|^assets/models/src/' > "$T/files"
tr '\n' '\0' < "$T/files" | xargs -0 shasum > "$T/want"
( $X "$id" "mkdir -p $R; cp -r /root/ci/u1/. $R/ 2>/dev/null; rm -rf $R/node_modules $R/dist $R/out" &&
  rsync -rlpc --files-from="$T/files" -e "$X" ./ "$id:$R/" &&
  $X "$id" "cat > $R.want; cd $R || exit 1; sed 's/^[0-9a-f]*  //' $R.want | sort > $R.want.n; find . -type f | sed 's|^\./||' | sort | comm -13 $R.want.n - | tr '\n' '\0' | xargs -0r rm -f; rm $R.want.n
    sha1sum --quiet -c $R.want && [ \$(find . -type f | wc -l) = \$(wc -l < $R.want) ] && echo \"файлы сошлись: \$(wc -l < $R.want), лишних нет\" &&
    export PATH=/root/shots/node/bin:/root/shots/go/bin:\$PATH && npm ci --silent --no-audit --no-fund && GOMAXPROCS=6 nice timeout 300 node tools/check.mjs client" < "$T/want" ) > "$T/c" 2>&1; c=$?
wait $s; s=$?; cat "$T/s" "$T/c"; echo "сервер: код $s, клиент: код $c"
[ $s = 0 ] && [ $c = 0 ] || exit 1
echo "$C $(date '+%F %T')" >> "$G/clean.ok"; echo "с нуля хорошо: ${C:0:7}"
