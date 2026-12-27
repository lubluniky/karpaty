# Запуск на карте: закрепиться за 8 ядрами из тех, что есть, включить источники людей и выполнить команду.
N=$(nproc --all); K=${CORES:-6}; A=$(( (${SLOT:-3} * K) % (N - K + 1) )); taskset -cp $A-$((A + K - 1)) $$ >/dev/null 2>&1; . assets/models/src/hands/src >/dev/null; "$@"
