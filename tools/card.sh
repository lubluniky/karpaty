#!/bin/bash
# tools/card.sh — единственная дорога файлов с мака на карту и обратно. Другие скрипты зовут его, своего rsync и scp у них нет: следит tools/card.test.mjs.
#   tools/card.sh list [путь…]                               что поедет из этой копии, по строке на файл
#   tools/card.sh put <карта> <папка там> [путь…] [-- ключи rsync]   отвезти то же самое; без ключей -a
#     пути как у git ls-files, можно ':!чего не надо'; первым -c — только то, что уже в git; QUIET=1 — об отказах уже сказал list
#   tools/card.sh get <карта> <путь там> <папка здесь> [ключи rsync]  забрать
#   tools/card.sh traces <карта>                             что личного по имени лежит на карте, только список: смотреть перед её удалением
# Едет только то, что git видит (в нём или новое, но не из .gitignore), и только из папок списка FROM. В data/ и в корне новое сперва git add.
# Всё, где в пути есть personal, letter или photos, ключи и ссылки не едут никогда, исключений нет. Имена отказов — в stderr, остальное едет.
# Имя мешает коду — переименовать код, а не ослаблять список.
set -euo pipefail; shopt -s nocasematch
FROM='^(assets/(audio|basis|fonts|models|textures|ui|world)|client|data/(biomes|chapters|dialogs|i18n)|docs|proto|server|tools)/'
KNOWN='^(assets/|data/)?[^/]+$' # одиночные файлы: только те, что уже в git
no(){ [ -n "${QUIET:-}" ] || echo "НЕ ВЕЗУ: $1 — $2" >&2; }
own(){ # личное называем всегда: и спрятанное в .gitignore, и когда едут только две папки
  local w d s=(); for w in personal letter photos; do s+=(":(icase,glob)*$w*"); for d in assets client data docs proto server tools; do s+=(":(icase)$d/*$w*"); done; done
  git ls-files -zco -- "${s[@]}" | sort -zu | while IFS= read -r -d '' f; do no "$f" "личное"; done; }
list(){ # один проход по новым, второй по известным; -z — чтобы git не кавычил кириллицу
  local f k n all="c o"; [ "${1:-}" != -c ] || { all=c; shift; }; own; for k in $all; do n=$([ $k = c ] || echo --exclude-standard); git ls-files -z$k $n -- "$@" | while IFS= read -r -d '' f; do
    case $f in *personal*|*letter*|*photos*) continue;; .env*|*/.env*|*.pem|*.key|*.p12) no "$f" "ключ"; continue;; *$'\n'*) no "$f" "перенос строки в имени"; continue;; esac
    case $f in *.json|*.txt) if [ -f "$f" ] && grep -qF '"_letter"' "$f"; then no "$f" "внутри вид личного файла"; continue; fi;; esac
    if [ -L "$f" ]; then no "$f" "ссылка"; continue; fi; [ -f "$f" ] || continue # удалён, но ещё не закоммичен
    if [[ $f =~ $FROM ]] || { [ $k = c ] && [[ $f =~ $KNOWN ]]; }; then printf '%s\n' "$f"; else no "$f" "нет в списке папок"; fi; done; done; }
way(){ F="$HOME/.config/builder/gpu/$1.conf"; [ -f "$F" ] || { echo "карты $1 нет" >&2; exit 9; }; X="ssh -o BatchMode=yes -o ConnectTimeout=${WAIT:-15} -F '$F'"; }
D=${1:-}; [ $# = 0 ] || shift
case $D in
list) cd "$(git rev-parse --show-toplevel)"; list "$@";;
put) [ $# -ge 2 ] || { sed -n '2,7s/^# //p' "$0"; exit 2; }; way "$1"; to=$1:$2/; shift 2; at=(); while [ $# -gt 0 ] && [ "$1" != -- ]; do at+=("$1"); shift; done; [ $# = 0 ] || shift; [ $# != 0 ] || set -- -a
  cd "$(git rev-parse --show-toplevel)"; T=$(mktemp); trap 'rm -f "$T"' EXIT; list ${at[@]+"${at[@]}"} > "$T"; [ -s "$T" ] || { echo "везти нечего" >&2; exit 2; }
  rsync "$@" --files-from="$T" -e "$X" ./ "$to";;
get) [ $# -ge 3 ] || { sed -n '2,7s/^# //p' "$0"; exit 2; }; way "$1"; from=$1:$2; to=$3; shift 3; mkdir -p "$to"; rsync -a "$@" -e "$X" "$from" "$to";;
traces) way "$1"; ssh -o BatchMode=yes -F "$F" "$1" "find / -xdev \( -path /proc -o -path /sys -o -path /usr -o -path '*/node_modules' -o -path /root/kit -o -path '/root/shots/[!w]*' \) -prune -o -type f \( -ipath '*personal*' -o -ipath '*letter*' -o -ipath '*photos*' \) -print";;
*) sed -n '2,9s/^# //p' "$0"; exit 2;;
esac
