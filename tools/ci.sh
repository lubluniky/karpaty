#!/bin/bash
# tools/ci.sh [client|server] — проверить то, что закоммичено в этой копии, на общей постоянной машине: без очереди и без
# отправки всего дерева, едут только новые коммиты. Код 9 — машины нет, проверяй через Builder.
# tools/ci.sh up — поднять машину (один раз, на всех); tools/ci.sh down — снять.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"; G=$(git rev-parse --path-format=absolute --git-common-dir); BOX=$G/ci.box; HAVE=$G/ci.have
case "${1:-}" in
up) id=$(builder up --as forge-ci --cpu "${CPU:-4}" --mem "${MEM:-7}" --disk 12 --hold 4h --boat never --wait 25m --no-tree | tail -1)
  D=$(mktemp -d); git -C "$D" init -q; git bundle create -q "$D/all.bundle" main; (cd "$D"; builder push "$id")
  builder exec "$id" -- 'git init -q --bare r.git && git --git-dir=r.git fetch -q /work/all.bundle main:refs/have/main && rm all.bundle'
  rm -rf "$D"; git rev-parse main > "$HAVE"; echo "$id" > "$BOX"; echo "машина $id готова"; exit;;
down) id=$(cat "$BOX"); rm -f "$BOX" "$HAVE"; builder rm "$id"; exit;;
esac
[ -s "$BOX" ] && [ -s "$HAVE" ] || exit 9
id=$(cat "$BOX"); H=$(git rev-parse HEAD); M=$(git rev-parse main); W=$(echo "$H" | cut -c1-12)-$$; D=$(mktemp -d)
trap 'rm -rf "$D"; git branch -qD "ci/$W" 2>/dev/null || true' EXIT
git branch -f "ci/$W" HEAD; git -C "$D" init -q
git bundle create -q "$D/$W.bundle" "ci/$W" "^$(cat "$HAVE")" 2>/dev/null || : > "$D/$W.bundle" # пусто: коммит там уже есть
(cd "$D"; builder push "$id" 2>&1 | grep -v "files," || true)
r=0; builder exec --timeout 6m "$id" -- "set -e; export PATH=\$PATH:/usr/local/go/bin; R=\$PWD; export GIT_DIR=\$R/r.git
[ ! -s $W.bundle ] || flock r.lock git fetch -q $W.bundle 'refs/heads/ci/$W:refs/have/ci/$W'; rm -f $W.bundle
mkdir -p w nm; trap 'rm -rf \$R/w/$W; git update-ref -d refs/have/ci/$W' EXIT; mkdir w/$W; git archive $H | tar x -C w/$W; unset GIT_DIR; cd w/$W
K=\$(sha256sum package-lock.json | cut -c1-16); N=\$R/nm/\$K
( flock 9; [ -e \$N/ok ] || { mkdir -p \$N; cp package.json package-lock.json \$N/; (cd \$N; npm ci --silent --no-audit --no-fund); touch \$N/ok; } ) 9> \$R/nm.lock
ln -s \$N/node_modules node_modules
( flock 8; echo ok-ci; node tools/check.mjs ${1:-} ) 8> \$R/slot\$(( \$\$ % 2 )).lock; echo done-ci > /dev/null" || r=$?
[ $r = 0 ] || [ $r = 1 ] || { builder status 2>/dev/null | grep -q "$id" || { rm -f "$BOX"; exit 9; }; }
[ $r != 0 ] || echo "$M" > "$HAVE"
exit $r
