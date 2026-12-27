# ear.sh id-шаблоны… : оба слухача одновременно
cd "$(dirname "$0")"; . /tmp/a/.venv/bin/activate; export OUT=${OUT:-/tmp/a/out} HF_HOME=/tmp/hf HF_HUB_DISABLE_PROGRESS_BARS=1 TRANSFORMERS_VERBOSITY=error
python ear.py ast "$@" >/tmp/a/ast.txt 2>/tmp/a/ast.err & python ear.py clap "$@" >/tmp/a/clap.txt 2>/tmp/a/clap.err & wait
paste -d'\n' /tmp/a/ast.txt /tmp/a/clap.txt; grep -E "Error" /tmp/a/*.err | head -5
