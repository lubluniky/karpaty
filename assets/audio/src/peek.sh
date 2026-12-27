# peek.sh лист=id,id… : спектры исходных записей CC0 в in/look
cd "$(dirname "$0")"; W=$(cd ../../..; pwd); T=/tmp/a; mkdir -p $T $W/in/look
export UV_CACHE_DIR=$T/uvc MPLCONFIGDIR=$T/mpl; uv venv -q $T/v; . $T/v/bin/activate; uv pip install -q numpy scipy soundfile matplotlib
python cc0.py fetch; for s in "$@"; do python cc0.py sheet $W/in/look/${s%%=*}.png $(echo ${s#*=} | tr , ' ') & done; wait; ls $T/cc0 | wc -l
