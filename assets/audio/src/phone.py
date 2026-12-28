"""phone.py ПАПКА [имя=id,id …]: чем звук является в числах, раз ушей нет. Громкость, сколько теряет динамик телефона (ниже 150 Гц), середина спектра, доля тона, такт.
Сначала меряет сам себя на синусах и щелчках с известным ответом; соврал — выходит с кодом 1."""
import json, sys
import numpy as np, soundfile as sf
from scipy import signal
from build import SR, loud
from dsp import S, T


def small(x):
    return signal.sosfilt(signal.butter(4, 150, 'high', fs=SR, output='sos'), x)


def look(x):
    n = 2048
    y = np.pad(x, n)
    F = np.lib.stride_tricks.sliding_window_view(y, n)[::n // 4] * np.hanning(n)
    P = np.abs(np.fft.rfft(F, axis=1)) ** 2
    e = P.sum(1)
    P, f = P[e > e.max() * 1e-3], np.fft.rfftfreq(n, 1 / SR)
    m = P.sum(0)
    mid = float(np.exp((np.log(f[1:]) * m[1:]).sum() / m[1:].sum()))
    b = (f > 200) & (f < 9000)
    Q = P[:, b] + 1e-15
    flat = np.exp(np.log(Q).mean(1)) / Q.mean(1)
    tone = float(1 - np.average(flat, weights=Q.sum(1)) ** .25)
    h = S(.01)
    v = np.sqrt((x[:len(x) // h * h].reshape(-1, h) ** 2).mean(1))
    d = np.maximum(np.diff(np.log(v + v.max() * .02)), 0)
    pk, _ = signal.find_peaks(d, height=.45, distance=6)
    return mid, tone, len(pk) / (len(x) / SR)


def self_test():
    r = np.random.default_rng(1)
    s1, s60 = np.sin(2 * np.pi * 1000 * T(S(1))) * .1, np.sin(2 * np.pi * 60 * T(S(1))) * .1
    w = r.standard_normal(S(1)) * .05
    c = np.zeros(S(2))
    for k in range(8):
        c[S(.05 + k * .25):][:200] += .5 * np.exp(-np.arange(200) / 40)
    a, b = loud(s1, False) - loud(small(s1), False), loud(s60, False) - loud(small(s60), False)
    m, t, _ = look(s1)
    q = [('1 кГц в телефоне цел', abs(a) < .5), ('60 Гц в телефоне пропал', b > 20), ('громкость 1 кГц 0,1 = −23 LUFS', abs(loud(s1, False) + 23) < .7), ('середина 1 кГц', abs(m - 1000) < 60), ('тон тоньше шума', t > look(w)[1] + .3), ('8 щелчков за 2 с', abs(look(c)[2] - 4) < .6)]
    for n, ok in q:
        print('измеритель:', n, 'да' if ok else 'НЕТ')
    return all(ok for _, ok in q)


def film(f, marks):
    """Запись film.mjs: имя=с,до … — самые громкие 100 мс куска, тот же кусок в телефоне и на сколько он выше фона (тихая десятая часть записи)."""
    x = sf.read(f)[0]
    side = x if x.ndim == 1 else x
    m = side.mean(1) if side.ndim > 1 else side
    w = S(.1)
    lv = np.array([loud(m[k:k + w], True) for k in range(S(.5), len(m) - w, w)])
    floor = np.percentile(lv, 10)
    print(f'{f}: фон {floor:.1f} LUFS, пик {20 * np.log10(np.abs(x).max()):.1f} дБ')
    for q in marks:
        n, _, t = q.partition('=')
        a, b = map(float, t.split(','))
        y = m[S(a):S(b)]
        l = loud(y, False)
        c, tone, k = look(y)
        lr = 20 * np.log10((np.sqrt((side[S(a):S(b), 0] ** 2).mean()) + 1e-9) / (np.sqrt((side[S(a):S(b), 1] ** 2).mean()) + 1e-9))
        print(f'  {n:14} {l:6.1f} LUFS  над фоном {l - floor:5.1f}  телефон {loud(small(y), False) - l:5.1f}  центр {c:5.0f} Гц  тон {tone:.2f}  ударов/с {k:.1f}  лево−право {lr:5.1f} дБ')


if __name__ == '__main__':
    if not self_test():
        sys.exit(1)
    if sys.argv[1].endswith(('.wav', '.flac')):
        film(sys.argv[1], sys.argv[2:])
        sys.exit(0)
    O, B, bad = sys.argv[1], None, 0
    B = json.load(open(f'{O}/bank.json'))
    F = {}
    print(f"{'звук':16} {'LUFS':>6} {'телефон':>8} {'центр Гц':>8} {'тон':>5} {'ударов/с':>8}")
    for id, c in B['sounds'].items():
        f = B['files'][c['f']]
        R = f['rate']
        x = F.setdefault(c['f'], sf.read(f"{O}/wav/{f['url'][:-4]}.wav")[0])
        a, d = (c.get('v') or [(c['loop'][0], c['loop'][1] - c['loop'][0])])[0]
        y = signal.resample_poly(x[round(a * R):round((a + d) * R)] * c['g'], SR, R)
        l, p = loud(y, 'loop' in c), loud(small(y), 'loop' in c)
        m, t, k = look(y)
        no = l - p > 3
        bad += no
        print(f"{id:16} {l:6.1f} {p - l:8.1f} {m:8.0f} {t:5.2f} {k:8.1f}{'  НИЗ ПРОПАДЁТ' if no else ''}")
    sys.exit(bool(bad))
