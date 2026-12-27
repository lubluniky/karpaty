# run.sh фильтр : посчитать отдельные звуки (без сборки банка)
cd "$(dirname "$0")"; . /tmp/a/.venv/bin/activate; export NUMBA_CACHE_DIR=/tmp/a/nb OUT=${OUT:-/tmp/a/out}; python build.py "$@"
