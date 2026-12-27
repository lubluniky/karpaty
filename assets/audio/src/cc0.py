"""Записи CC0 из FSD50K: cc0.py fetch — скачать отобранные (cc0.json), cc0.py sheet out.png id… — спектры, cc0.py licenses — строки для LICENSES.md.
Из модулей: rec(id) — моно 48 кГц, hits(...) — отдельные удары, span(...) — кусок, loopify(...) — бесшовная петля."""
import json, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from functools import lru_cache
import numpy as np
SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
D = os.environ.get('CC0', '/tmp/a/cc0')
HF = 'https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/'
L = json.load(open(f'{HERE}/cc0.json'))


def fetch():
    os.makedirs(D, exist_ok=True)
    def one(i):
        p = f'{D}/{i}.wav'
        if os.path.exists(p):
            return
        for k in range(4):
            try:
                urllib.request.urlretrieve(f"{HF}{L[i]['split']}/{i}.wav", p + '.t')
                return os.rename(p + '.t', p)
            except Exception as e:
                err = e
        print('нет', i, err)
    with ThreadPoolExecutor(24) as p:
        list(p.map(one, L))


@lru_cache(maxsize=6)
def rec(i):
    import soundfile as sf
    from math import gcd
    from scipy.signal import resample_poly
    x, s = sf.read(f'{D}/{i}.wav')
    x = x if x.ndim == 1 else x.mean(1)
    g = gcd(SR, s)
    x = resample_poly(x, SR // g, s // g) if s != SR else x
    return (x - x.mean()) / (np.abs(x).max() + 1e-9)


def level(x, w=.005):
    """Огибающая в дБ, шаг w."""
    n = int(w * SR)
    m = len(x) // n
    return 20 * np.log10(np.sqrt((x[:m * n].reshape(m, n) ** 2).mean(1)) + 1e-6)


def onsets(x, gap=.12, rise=9):
    """Начала ударов: подъём над тем, что было 40 мс назад."""
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    e = level(x)
    e = uniform_filter1d(e, 3)
    d = e - np.minimum(np.roll(e, 8), np.roll(e, 5))
    d[:8] = 0
    k = int(gap / .005)
    q = (d == maximum_filter1d(d, k)) & (d > rise) & (e > np.percentile(e, 97) - 26)
    out = []
    for i in np.flatnonzero(q):
        j = i
        while j > 0 and i - j < 10 and e[j - 1] < e[j]:
            j -= 1
        if not out or j * .005 - out[-1] > gap:
            out.append(j * .005)
    return out


def hits(ids, n, sec, pre=.008, gap=.12, rise=9, a=0, b=1e9, tail=.35, body=0):
    """n самых чистых ударов из записей: громких, с тихим местом перед ними и без соседа внутри."""
    C = []
    for i in ids:
        x = rec(str(i))
        o = [t for t in onsets(x, gap, rise)]
        for k, t in enumerate(o):
            if not a <= t <= b:
                continue
            nx = o[k + 1] if k + 1 < len(o) else len(x) / SR
            d = min(sec, nx - t - .01, len(x) / SR - t)
            if d < min(.07, sec * .4):
                continue
            # удар начинается там, где он слышен: иначе шаг отстаёт от ноги
            e = level(x[int(t * SR):int((t + d) * SR)])
            t2 = t + max(0, int(np.argmax(e > e.max() - 11)) - 1) * .005
            d = min(sec, nx - t2 - .01, len(x) / SR - t2)
            if d < min(.07, sec * .4):
                continue
            s = max(0, int((t2 - pre) * SR))
            y = x[s:s + int((d + pre) * SR)].copy()
            # начало — за 3 мс до первого слышимого отсчёта, иначе звук отстаёт от руки
            y = y[max(0, int(np.argmax(np.abs(y) > .1 * np.abs(y).max())) - int(.003 * SR)):]
            if len(y) < .05 * SR:
                continue
            top = level(y).max()
            # одинокий камешек — не шаг: у шага есть тело
            if body and (level(y)[:60] > top - 22).sum() * .005 < body:
                continue
            floor = level(x[max(0, s - int(.05 * SR)):s + 1200]).min()
            C.append((min(top - floor, 40) + 14 * min(d / sec, 1), y, top, i))
    C.sort(key=lambda q: -q[0])
    out = []
    for _, y, top, i in C[:n]:
        y = y / (np.abs(y).max() + 1e-9)
        f = min(int(tail * len(y)), len(y) - 200)
        y[-f:] *= np.cos(np.linspace(0, np.pi / 2, f)) ** 1.5
        y[:96] *= np.linspace(0, 1, 96)
        out.append(y)
    if len(out) < n:
        print(f'  ! {ids}: нашлось {len(out)} из {n}')
    return [out[k % len(out)] for k in range(n)] if out else [np.zeros(4800)] * n


def span(i, a, b, fi=.01, fo=.08):
    x = rec(str(i))[int(a * SR):int(b * SR)].copy()
    p, q = int(fi * SR), int(fo * SR)
    x[:p] *= np.linspace(0, 1, p) ** 2
    x[-q:] *= np.cos(np.linspace(0, np.pi / 2, q)) ** 2
    return x


def calm(x, sec=1.5):
    """Выровнять медленные скачки громкости."""
    from scipy.ndimage import uniform_filter1d
    e = np.sqrt(uniform_filter1d(x * x, int(sec * SR), mode='wrap') + 1e-9)
    return x * np.median(e) / e


def loopify(x, sec, x_fade=1.2, flat=1.5):
    """Петля ровно sec секунд: хвост вливается в начало по закону равной мощности."""
    n, k = int(sec * SR), int(x_fade * SR)
    if len(x) < n + k:
        k = max(2400, len(x) - n)
        assert len(x) >= n + k, f'мало записи: {len(x) / SR:.1f} с'
    if flat:
        x = calm(x, flat)
    y = x[:n + k].copy()
    t = np.linspace(0, np.pi / 2, k)
    y[:k] = y[:k] * np.sin(t) + y[n:n + k] * np.cos(t)
    return y[:n]


def untone(x, over=1.8, lo=300):
    """Убрать ровный свист и гудение из петли: линии спектра, торчащие над соседями, прижать к их уровню."""
    from scipy.ndimage import median_filter
    X = np.fft.rfft(x)
    m = np.abs(X)
    k = int(120 * len(x) / SR) | 1
    top = median_filter(m, k) * over
    f = np.fft.rfftfreq(len(x), 1 / SR)
    # ширина линии: соседние полосы сравниваем сглаженно, иначе шум станет ровным
    w = max(3, int(4 * len(x) / SR)) | 1
    s = np.convolve(m, np.ones(w) / w, 'same')
    g = np.where((s > top) & (f > lo), top / (s + 1e-12), 1)
    return np.fft.irfft(X * g, len(x))


def clean(x, dep=14, q=.12):
    """Спектральный шумодав: профиль берём по самым тихим кадрам, режем не больше dep дБ, чтобы не булькало."""
    from scipy.signal import istft, stft
    from scipy.ndimage import uniform_filter
    f, t, Z = stft(np.pad(x, 2048), SR, nperseg=2048, noverlap=1536)
    M = np.abs(Z)
    N = np.quantile(M, q, axis=1, keepdims=True) * 1.8
    g = uniform_filter(np.clip((M - N) / (M + 1e-9), 10 ** (-dep / 20), 1), (3, 5))
    return istft(Z * g, SR, nperseg=2048, noverlap=1536)[1][2048:2048 + len(x)]


def sheet(out, ids):
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    c = 3
    r = -(-len(ids) // c)
    F, A = plt.subplots(r, c, figsize=(c * 6, r * 2.1))
    for q, i in zip(np.ravel(A), ids):
        i, _, w = i.partition(':')
        x = rec(i)
        if w:
            u, v = map(float, w.split('-'))
            x = x[int(u * SR):int(v * SR)]
        q.specgram(x + 1e-7 * np.random.randn(len(x)), 1024, SR, noverlap=512, vmin=-150, vmax=-50, cmap='magma')
        q.set_ylim(40, 16000); q.set_yscale('symlog', linthresh=1000); q.tick_params(labelsize=6)
        s = len(x) / SR
        q.set_xticks(np.arange(0, s, 1 if s > 6 else .5 if s > 2 else .1))
        q.set_title(f"{i} {L[i]['t'][:42]}", fontsize=7, pad=2)
    plt.tight_layout(pad=.3); plt.savefig(out, dpi=80)


if __name__ == '__main__':
    a = sys.argv[1]
    if a == 'fetch':
        fetch()
    elif a == 'sheet':
        sheet(sys.argv[2], sys.argv[3:])
    else:
        for i, v in L.items():
            print(f"| freesound {i} | {v['t']} | {v['by']} | CC0 |")
