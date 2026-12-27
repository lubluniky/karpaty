# Несколько видов сразу, каждый на своих ядрах: bash views.sh ИМЯ "front color" "34 color" ... -> out/ИМЯ.png
N=$1; shift; i=0; for v in "$@"; do taskset -c $((100 + i * 4))-$((103 + i * 4)) python assets/models/src/faceless/clay.py out/_$i.png $v > out/_$i.log 2>&1 & i=$((i + 1)); done; wait
python - "$N" $i <<'P'
import sys, cv2, numpy as np
a = [cv2.imread(f"out/_{i}.png") for i in range(int(sys.argv[2]))]; h = max(x.shape[0] for x in a); cv2.imwrite(f"out/{sys.argv[1]}.png", np.hstack([cv2.resize(x, (x.shape[1] * h // x.shape[0], h)) for x in a]))
P
rm -f out/_*.png; tail -qn1 out/_*.log | cut -c1-120
