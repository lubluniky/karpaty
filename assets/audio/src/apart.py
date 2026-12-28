"""apart.py запись имя=с,до имя=с,до …: чем куски одной сцены отличаются на слух. По полосам: насколько громче тихого фона сцены 10 % самых громких мгновений."""
import sys
import numpy as np, soundfile as sf
from scipy import signal
x, r = sf.read(sys.argv[1])
x = x.mean(1) if x.ndim > 1 else x
B = {'выдох 350–900': (350, 900), 'свист 1380–1540': (1380, 1540), 'щелчок 2–6к': (2000, 6000)}
Q = [q.partition('=')[::2] for q in sys.argv[2:]]
print(' ' * 16, *(f'{n:>10}' for n, _ in Q))
for n, (a, b) in B.items():
    y = signal.sosfilt(signal.butter(4, [a, b], 'band', fs=r, output='sos'), x)
    h = r // 50
    e = 10 * np.log10((y[:len(y) // h * h].reshape(-1, h) ** 2).mean(1) + 1e-12)
    f = np.percentile(e, 10)
    print(f'{n:16}', *(f"{np.percentile(e[int(float(t.split(',')[0]) * 50):int(float(t.split(',')[1]) * 50)], 90) - f:10.1f}" for _, t in Q))
