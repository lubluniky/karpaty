#!/bin/bash
# tools/air-wait.sh [/путь/к/kintseva] — дождаться, пока MacBook Air сам выйдет на связь, отвезти на него сборку, проверить её там и закончить.
# Не будит, окон не открывает, настроек сна не меняет. На зарядке не даёт заснуть на время работы (caffeinate, до 10 минут, не чаще двух раз в час) и отпускает сразу после.
set -uo pipefail
{
A=$(cd "$(dirname "$0")" && pwd)/air.sh; M=${AIR:-$(git -C "$(dirname "$0")" config kintseva.air || true)}; W=${1:-}; X='s#https://[a-z0-9.-]*#…#'; CAF=; HELD=()
[ -n "$M" ] || { echo "не знаю, как зовут мак: git config kintseva.air ИМЯ"; exit 2; }
[ -z "$W" ] || [ -f "$W" ] || { echo "нет файла $W"; exit 2; }
sum=$(shasum -a 256 "${W:-$HOME/Library/Application Support/Kintseva-gift/bin/kintseva}" | cut -c1-64)
say() { echo "$(date +%T) $*"; }
up() { until fw exec "$M" true >/dev/null 2>&1; do sleep "${EVERY:-5}"; done; }
hold() { local now k=(); now=$(date +%s); for t in ${HELD[@]+"${HELD[@]}"}; do [ $((now-t)) -lt 3600 ] && k+=("$t"); done; HELD=(${k[@]+"${k[@]}"}); CAF=
  [ ${#HELD[@]} -lt 2 ] || return 0
  CAF=$(fw exec "$M" 'pmset -g batt | grep -q "AC Power" || exit 0; nohup caffeinate -i -s -t 600 </dev/null >/dev/null 2>&1 & echo $!' 2>/dev/null | tail -1); [ -z "$CAF" ] || HELD+=("$now"); }
OLD=() # связь пропала раньше, чем сняли запрет сна: снимем, как только мак вернётся
free() { [ -z "$CAF" ] || OLD+=("$CAF"); CAF=; [ ${#OLD[@]} -gt 0 ] || return 0
  fw exec "$M" "for p in ${OLD[*]}; do ps -o command= -p \$p | grep 'caffeinate -i -s -t 600' >/dev/null && kill \$p; done; true" >/dev/null 2>&1 && OLD=(); return 0; }
for ((;;)); do
  up; say "увидел Air"; free; hold
  if "$A" put ${W:+"$W"} > "${TMPDIR:-/tmp}/air-put.log" 2>&1; then sed -E "$X" "${TMPDIR:-/tmp}/air-put.log" | grep -v '^ '; else sed -E "$X" "${TMPDIR:-/tmp}/air-put.log" | grep -v '^ ' | tail -2; say "не довёз, продолжу в следующий раз"; free; sleep "${EVERY:-5}"; continue; fi
  got=$(fw exec "$M" 'shasum -a 256 ~/Kintseva/bin/kintseva' 2>/dev/null | cut -c1-64); [ "$got" = "$sum" ] && { say "передал, сумма сошлась: ${sum:0:16}"; break; }
  say "сумма не подтвердилась (${got:0:16}), повторяю"; free; sleep "${EVERY:-5}"
done
for ((;;)); do
  [ -n "$CAF" ] || hold; say "проверяю"; "$A" check > "${TMPDIR:-/tmp}/air-check.log" 2>&1; r=$?; sed -E "$X" "${TMPDIR:-/tmp}/air-check.log" | grep -v '^ssh:\|^! ssh'
  grep -q '! ssh' "${TMPDIR:-/tmp}/air-check.log" || break
  say "Air пропал посреди проверки, повторю её с начала"; free; up; free; "$A" free >/dev/null 2>&1 && { "$A" reset >/dev/null 2>&1; "$A" stop >/dev/null 2>&1; } # начал играть человек — не трогаем
done
free; "$A" status 2>&1 | sed -E "$X"; say "кончил, код $r"; exit $r
}
