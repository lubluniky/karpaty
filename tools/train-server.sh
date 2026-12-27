#!/bin/bash
# Сервер для поезда слияний: go vet и все тесты, отчёт go test -json в $REPORT. Пакеты rules и game долгие и последовательные,
# поэтому каждый их тест идёт своим процессом, сколько дали ядер; так же делает tools/check.mjs.
set -uo pipefail
cd "$(dirname "$0")/../server"; T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; bad=0; P=${GOMAXPROCS:-$(nproc)}; export T REPORT
go vet ./... || bad=1
go test -count=1 -json $(go list ./... | grep -vE 'internal/(rules|game)$') > "$REPORT/rest.json" || bad=1
for s in rules game; do
  go test -c -o "$T/$s" "./internal/$s" || { bad=1; continue; }
  (cd "internal/$s" && "$T/$s" -test.list .) | grep -E '^(Test|Example|Fuzz)' | sed "s/^/$s /"
done > "$T/list"
[ -s "$T/list" ] || { echo "тестов rules и game не нашёл"; exit 1; }
one() { cd "internal/$1" && GOMAXPROCS=2 go tool test2json -t -p "karpaty/internal/$1" "$T/$1" -test.v=test2json -test.timeout=5m -test.run "^$2\$" > "$REPORT/$1.$2.json"; }
export -f one
xargs -P "$P" -n 2 bash -c 'one "$1" "$2"' _ < "$T/list" || bad=1
exit $bad
