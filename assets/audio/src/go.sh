# Один прогон на сервере: go.sh "фильтр id" [лист=id,id …] → in/look/*.png, in/meter.txt; без фильтра ещё in/wav и in/bank.json
cd "$(dirname "$0")"; W=$(cd ../../..; pwd); T=/tmp/a; mkdir -p $T $W/in/look
export UV_CACHE_DIR=$T/uvc NUMBA_CACHE_DIR=$T/nb MPLCONFIGDIR=$T/mpl OUT=$W/in JOBS=${JOBS:-4}
uv venv -q $T/v; . $T/v/bin/activate; uv pip install -q numpy scipy numba soundfile matplotlib
F="$1"; shift
[ -f cc0.py ] && python cc0.py fetch
python build.py "$F" || exit 1
for a in "$@"; do python look.py "$W/in/look/${a%%=*}.png" $(echo "${a#*=}" | tr , ' ') & done; wait
[ -z "$F" ] && python check.py $W/in > $W/in/check.txt; rm -rf $W/in/one
