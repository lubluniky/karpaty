#!/bin/bash
# tools/ci.sh [client|server] — проверить то, что закоммичено в этой копии, на общей постоянной машине: без очереди и без
# отправки всего дерева, едут только новые коммиты. Код 9 — машины нет, проверяй через Builder.
# tools/ci.sh up — поднять машину (один раз, на всех); tools/ci.sh down — снять.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"; G=$(git rev-parse --path-format=absolute --git-common-dir); BOX=$G/ci.box; HAVE=$G/ci.have
case "${1:-}" in
up) id=$(builder up --as forge-ci --cpu "${CPU:-4}" --mem "${MEM:-7}" --disk 12 --hold 4h --boat never --wait 25m --no-tree | tail -1)
  git bundle create -q - main | builder exec "$id" -- 'cat > /tmp/all.b && git init -q --bare r.git && git --git-dir=r.git fetch -q /tmp/all.b main:refs/have/main && rm /tmp/all.b'
  git rev-parse main > "$HAVE"; echo "$id" > "$BOX"; echo "машина $id готова"; exit;;
down) id=$(cat "$BOX"); rm -f "$BOX" "$HAVE"; builder rm "$id"; exit;;
esac
[ -s "$BOX" ] && [ -s "$HAVE" ] || exit 9
id=$(cat "$BOX"); H=$(git rev-parse HEAD); M=$(git rev-parse main); W=$H-$$; F=$(mktemp); trap 'rm -f "$F"' EXIT
git branch -f "ci/$W" HEAD; trap 'rm -f "$F"; git branch -qD "ci/$W"' EXIT
git bundle create -q "$F" "ci/$W" main "^$(cat "$HAVE")" 2>/dev/null || git bundle create -q "$F" "ci/$W" "^$(git rev-parse HEAD~1)"
r=0; builder exec --timeout 6m "$id" -- "set -e; export PATH=\$PATH:/usr/local/go/bin; cat > /tmp/$W.b; export GIT_DIR=\$PWD/r.git; R=\$PWD
flock r.lock git fetch -q /tmp/$W.b '+refs/heads/*:refs/have/*'; rm /tmp/$W.b
mkdir -p w nm; trap 'rm -rf \$R/w/$W; git update-ref -d refs/have/ci/$W' EXIT; mkdir w/$W; git archive $H | tar x -C w/$W; unset GIT_DIR; cd w/$W
K=\$(sha256sum package-lock.json | cut -c1-16); N=\$R/nm/\$K
( flock 9; [ -e \$N/ok ] || { mkdir -p \$N; cp package.json package-lock.json \$N/; (cd \$N; npm ci --silent --no-audit --no-fund); touch \$N/ok; } ) 9> \$R/nm.lock
ln -s \$N/node_modules node_modules
( flock 8; echo ok-ci; node tools/check.mjs ${1:-} ) 8> \$R/slot\$(( \$\$ % 2 )).lock; echo done-ci > /dev/null" < "$F" || r=$?
[ $r = 0 ] || [ $r = 1 ] || { builder status 2>/dev/null | grep -q "$id" || { rm -f "$BOX"; exit 9; }; }
[ $r != 0 ] || echo "$M" > "$HAVE"
exit $r
