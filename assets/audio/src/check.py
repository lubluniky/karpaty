"""check.py ПАПКА: пики, постоянная составляющая, громкость, швы петель, длины. Код возврата 1, если что-то не так."""
import json, sys
import numpy as np, soundfile as sf
from build import SR, loud
from reg import SOUNDS
O = sys.argv[1]
B = json.load(open(f'{O}/bank.json'))
F = {k: sf.read(f"{O}/wav/{k}.wav")[0] for k in B['files']}
bad = []
# удары и щелчки: звук обязан попасть в кадр касания
QUICK = ('step.', 'light.', 'window.', 'wood.', 'glass.', 'axe.wood', 'axe.body', 'hand.', 'build.', 'metal.bang', 'train.joint', 'radio.click', 'fire.door', 'forest.knock', 'roof.palm', 'body.', 'trap.', 'nail.')
print(f"{'звук':16} {'шт':>2} {'сек':>5} {'пик':>5} {'LUFS':>6} {'цель':>5} {'шов':>4}")
from scipy.signal import resample_poly
for id, c in B['sounds'].items():
    x, R = F[c['f']], B['files'][c['f']]['rate']
    P, U, L, seam = [], [], [], 0
    for a, d in c.get('v') or [(c['loop'][0], c['loop'][1] - c['loop'][0])]:
        y = x[round(a * R):round((a + d) * R)] * c['g']
        P.append(20 * np.log10(np.abs(y).max() + 1e-9)); L.append(d)
        U.append(loud(resample_poly(y, SR, R), 'loop' in c))
        if abs(y.mean()) > .004:
            bad.append(f'{id}: постоянная {y.mean():.4f}')
        if P[-1] < -60:
            bad.append(f'{id}: тишина')
        late = np.argmax(np.abs(y) > .1 * np.abs(y).max()) / R * 1000
        if late > 12 and id.startswith(QUICK):
            bad.append(f'{id}: опаздывает на {late:.0f} мс')
    if 'loop' in c:
        # скачок на шве против обычных скачков внутри
        d = np.abs(np.diff(y)); seam = abs(y[0] - y[-1]) / (np.quantile(d, .999) + 1e-9)
        if seam > 1.5:
            bad.append(f'{id}: щелчок на шве {seam:.1f}')
    elif max(U) - min(U) > 4:
        bad.append(f'{id}: варианты разной громкости {min(U):.0f}…{max(U):.0f}')
    if max(P) > -1:
        bad.append(f'{id}: пик {max(P):.1f}')
    if abs(np.mean(U) - SOUNDS[id]['lufs']) > 3:
        bad.append(f"{id}: громкость {np.mean(U):.1f} вместо {SOUNDS[id]['lufs']}")
    print(f"{id:16} {len(L):2} {np.mean(L):5.2f} {max(P):5.1f} {np.mean(U):6.1f} {SOUNDS[id]['lufs']:5.0f} {seam or 0:4.1f}")
print('\n'.join(['', 'НЕ ТАК:'] + bad) if bad else '\nвсё в норме'); sys.exit(bool(bad))
