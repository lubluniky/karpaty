#!/bin/bash
# tools/worktree.sh <папка> <ветка>  — новая рабочая копия, которая почти не занимает места.
# Ассеты не пишутся заново, а клонируются из главной копии (APFS): место нужно только тому,
# что потом изменится. Ветки нет — заводит её от main.
set -euo pipefail
[ $# = 2 ] || { sed -n '2s/^# //p' "$0"; exit 2; }
MAIN=$(cd "$(git -C "$(dirname "$0")" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)
D=$MAIN.wt.noindex/$1
[ ! -e "$D" ] || { echo "$D уже есть"; exit 1; }
if git -C "$MAIN" show-ref -q --verify "refs/heads/$2"; then git -C "$MAIN" worktree add -q --no-checkout "$D" "$2"
else git -C "$MAIN" worktree add -q --no-checkout -b "$2" "$D" main; fi
# Только то, что лежит в git: личное владельца (assets/personal) остаётся в главной копии.
git -C "$MAIN" ls-files -z -- assets | (cd "$MAIN" && while IFS= read -r -d '' f; do
  mkdir -p "$D/${f%/*}"; cp -c "$f" "$D/$f" 2>/dev/null || true
done)
# Git сверяет клоны с веткой по содержимому, пишет недостающее, заменяет другие версии
# и убирает то, чего в этой ветке нет.
git -C "$D" reset -q
git -C "$D" reset -q --hard
git -C "$D" clean -qfd -- assets
echo "$D, ветка $2"
