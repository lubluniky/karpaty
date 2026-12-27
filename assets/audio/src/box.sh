# Машина для звука: builder up --as montage-audio --cpu 2 --mem 6 --hold 3h, потом builder exec ID -- 'bash assets/audio/src/box.sh'
# «ear» вторым словом добавляет нейросеть-слухача (torch и две модели, 3 ГБ).
set -e
mkdir -p /tmp/a && cd /tmp/a
[ -d .venv ] || uv venv -q
. .venv/bin/activate
uv pip install -q numpy scipy numba soundfile matplotlib
if [ "$1" = ear ]; then
  uv pip install -q torch torchaudio --index-url https://download.pytorch.org/whl/cpu
  uv pip install -q transformers librosa
fi
python -c "import numba, scipy, soundfile; print('ok')"
