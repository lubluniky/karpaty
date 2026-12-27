#!/bin/bash
# Подвійне клацання запускає гру. Файл kintseva має лежати поруч.
cd "$(dirname "$0")" || exit 1
printf '\033]0;Кінцева\007'
exec 2>/dev/null  # подробиці падіння лежать у журналі поруч зі збереженням
trap '' INT  # Ctrl+C отримує гра: вона зберігає й виходить сама
if [ ! -x ./kintseva ]; then chmod +x ./kintseva 2>/dev/null; fi
for try in 1 2 3 4 5; do
  (trap - INT; exec ./kintseva "$@"); code=$?
  # 0 — вийшли самі, 1 — гра вже пояснила, чому не може. Решта — впала: піднімаємо зі збереження.
  [ $code -le 1 ] && break
  [ $code -eq 129 ] || [ $code -eq 130 ] || [ $code -eq 143 ] && break
  echo; echo "  Поїзд зійшов з рейок (код $code). Ставлю назад…"; sleep 1
done
[ $code -gt 1 ] && ./kintseva -clean
[ $code -eq 0 ] || { echo; printf '  Натисни Enter, щоб закрити. '; read -r _; }
exit $code
