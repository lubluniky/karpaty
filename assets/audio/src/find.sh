# Весь поиск одним запуском на 4 ядрах: ранжир в in/rank.txt, лучшие клипы в in/top
cd "$(dirname "$0")"; W=$(cd ../../..; pwd); T=/tmp/a; mkdir -p $T $W/in/top
export UV_CACHE_DIR=$T/uvc HF_HOME=$T/hf FSD=$T/fsd HF_HUB_DISABLE_PROGRESS_BARS=1 TRANSFORMERS_VERBOSITY=error; mkdir -p $FSD
uv venv -q $T/v; . $T/v/bin/activate
(uv pip install -q numpy scipy soundfile && python find.py get | tail -3) & 
(uv venv -q $T/t && . $T/t/bin/activate && uv pip install -q numpy scipy soundfile transformers librosa && uv pip install -q torch torchaudio --index-url https://download.pytorch.org/whl/cpu) & wait
. $T/t/bin/activate; python find.py embed 0/40 2>$T/e | tail -1
for i in 0 1 2 3; do python find.py embed $i/4 2>>$T/e & done; wait; tail -2 $T/e
python find.py rank 10 $W/in/top > $W/in/rank.txt; ls $W/in/top | wc -l; du -sh $W/in/top
