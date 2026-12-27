# voice/go.sh ПАПКА-С-MP3 [лист=ключ,ключ] : реплики под обработкой → in/voice/*.wav
cd "$(dirname "$0")"; W=$(cd ../../../..; pwd); T=/tmp/a; mkdir -p $T $W/in/look
export UV_CACHE_DIR=$T/uvc NUMBA_CACHE_DIR=$T/nb MPLCONFIGDIR=$T/mpl JOBS=2; uv venv -q $T/v; . $T/v/bin/activate; uv pip install -q numpy scipy numba soundfile matplotlib
python fx.py $W/$1 $W/in/voice; shift
mkdir -p $T/one; for a in "$@"; do for k in $(echo ${a#*=} | tr , ' '); do cp "$W/in/voice/$k.wav" "$T/one/$k.wav"; done; OUT=$T python ../look.py $W/in/look/${a%%=*}.png $(echo ${a#*=} | tr , ' '); done
