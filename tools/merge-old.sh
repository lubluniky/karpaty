#!/bin/bash
# tools/merge.sh — слить свою ветку в main. Запускать из своей копии, всё закоммичено.
# Проверка идёт до замка, у всех одновременно; замок держим секунду, только на само слияние.
# Пока проверялись, main ушёл вперёд: другие части (сервер и клиент) — сливаем сразу; та же часть —
# тоже сливаем, если git не спорит, и сразу проверяем уже слитый main. Красный — чинишь ты, первым делом.
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd)
cd "$(git rev-parse --show-toplevel)"; B=$(git branch --show-current); MAIN=$(git rev-parse --path-format=absolute --git-common-dir); MAIN=${MAIN%/.git}; L=$MAIN/.git/merge.lock
[ "$B" != main ] || { echo "ты в main, работай в своей копии"; exit 2; }
clean(){ [ -z "$(git status --porcelain)" ] || { echo "сначала закоммить"; git status --short; exit 2; }; }
take(){ local i; for i in $(seq 4500); do mkdir "$L" 2>/dev/null && { echo "$B $(date +%T) $$" > "$L/who"; trap 'rm -rf "$L"' EXIT; return; }; sleep 0.2
  [ $((i % 50)) = 0 ] && { p=$(cut -d' ' -f3 "$L/who" 2>/dev/null || true); [ -n "$p" ] && ! kill -0 "$p" 2>/dev/null && { echo "замок остался от умершего слияния, снимаю"; rm -rf "$L"; }; }; done; echo "замок занят 15 минут: $(cat "$L/who" 2>/dev/null)"; exit 3; }
drop(){ rm -rf "$L"; trap - EXIT; }
sync(){ git merge -q --no-edit main || { echo "конфликт с main: разреши, закоммить, повтори"; exit 4; }; }
afar(){ builder run --as "$(echo "$B" | tr / - | tr -cd 'a-z0-9-')" --cpu 2 --mem 3 --timeout 10m -- "export PATH=\$PATH:/usr/local/go/bin; $([ "$1" = server ] || echo 'npm ci --silent --no-audit --no-fund && ')node tools/check.mjs $1"; }
near(){ # сервер: полминуты на этом же маке, по одному; мак занят или очередь долгая — в Builder
  local Q=$MAIN/.git/check.lock i p; command -v go >/dev/null || return 9
  for i in $(seq 90); do
    if mkdir "$Q" 2>/dev/null; then echo $$ > "$Q/pid"; break; fi
    p=$(cat "$Q/pid" 2>/dev/null || true); [ -n "$p" ] && ! kill -0 "$p" 2>/dev/null && rm -rf "$Q"; sleep 1; done
  [ "$(cat "$Q/pid" 2>/dev/null)" = $$ ] || return 9
  local free=; for i in 1 2 3 4 5 6 7 8; do mac-load 2>/dev/null | grep -q '^ok' && { free=1; break; }; sleep 4; done # всплеск проходит за секунды
  if [ -n "$free" ]; then GOMAXPROCS=4 GOFLAGS=-p=2 node tools/check.mjs server && i=0 || i=1; else i=9; fi
  rm -rf "$Q"; return $i; }
server(){ local r=0; near || r=$?; [ $r != 9 ] || { r=0; afar server || r=$?; }; return $r; }
check(){ local r=0 w; w=$(echo $1); [ "$w" != "client server" ] || w=; bash "$HERE/ci.sh" $w || r=$?; [ $r = 9 ] || return $r; alone "$1"; } # общая машина, а нет её — сам
alone(){ local r=0 p; case "$(echo $1)" in client) afar client;; server) server;; *) afar client & p=$!; server || r=1; wait $p || r=1; return $r;; esac; }
parts(){ git diff --name-only "$1" "$2" | awk '/\.md$/{next} /^(proto|data|package|tsconfig|vite|assets\/world\/ch|tools\/(check|ci|merge))/{print "server";print "client";next} /^server\//{print "server";next} {print "client"}' | sort -u; } # что могло сломаться
clean; sync; M=$(git rev-parse main); H=$(git rev-parse HEAD)
[ "$M" != "$H" ] || { echo "сливать нечего"; exit 0; }
MINE=$(parts "$M" "$H")
if [ -z "$MINE" ]; then echo "только тексты .md, проверка не нужна"; else check "$MINE"; fi
clean; [ "$(git rev-parse HEAD)" = "$H" ] || { echo "пока шла проверка, в ветке появились новые коммиты: запусти ещё раз"; exit 5; }
take; NOW=$(git rev-parse main); AGAIN=
if [ "$NOW" != "$M" ]; then sync; [ -n "$(comm -12 <(echo "$MINE" | sed '/^$/d') <(parts "$M" "$NOW"))" ] && AGAIN=1; fi
git -C "$MAIN" merge -q --no-edit --no-ff "$B" -m "Слияние $B"; R=$(git -C "$MAIN" rev-parse --short HEAD); drop
echo "в main: $R"
[ -z "$AGAIN" ] || { echo "main за это время менялся в той же части, проверяю слитое"; sync; check "$MINE" || { echo "КРАСНО после слияния $R: сломалось вместе с чужой правкой. Чини сейчас, это твоё первое дело"; exit 6; }; echo "слитое проверено"; }
