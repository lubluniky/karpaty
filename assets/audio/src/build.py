"""python build.py [фильтр id]  →  out/wav/<файл>.wav и out/bank.json; отдельные звуки в out/one/."""
import json, os, sys, time
from multiprocessing import Pool
import numpy as np
import soundfile as sf
from scipy import signal
from scipy.ndimage import minimum_filter1d
from dsp import SR, S, db
from reg import SOUNDS
for m in ('train', 'foley', 'real', 'forest', 'people', 'music'):
    if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), m + '.py')):
        __import__(m)

OUT = os.environ.get('OUT', 'out')
PEAK, MARK, PAD, EDGE = db(-2.2), .1, .06, .16
KBPS = {('core', 32000): 72, 'music': 56, 'bed': 44}


def kweight(x):
    y = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585], x)
    return signal.lfilter([1, -2, 1], [1, -1.99004745483398, .99007225036621], y)


def loud(x, loop):
    """LUFS: по всей длине у петли, по самым громким 100 мс у короткого звука."""
    y = kweight(np.tile(x, 2))[len(x):] if loop else kweight(np.concatenate([x, np.zeros(S(.1))]))
    p = y * y
    if loop:
        m = p.mean()
    else:
        w = S(.1)
        c = np.cumsum(np.concatenate([[0], p]))
        m = np.max(c[w:] - c[:-w]) / w if len(c) > w else p.sum() / w
    return -.691 + 10 * np.log10(m + 1e-12)


def limit(x, thr, loop):
    """Ограничитель с заглядыванием на 3 мс."""
    w = S(.003)
    y = np.concatenate([x[-SR // 4:], x, x[:SR // 4]]) if loop else np.pad(x, w * 4)
    g = np.minimum(1, thr / (np.abs(y) + 1e-12))
    g = minimum_filter1d(g, w * 2 + 1)
    h = np.hanning(w * 2 + 1)
    y = y * signal.fftconvolve(g, h / h.sum(), 'same')
    k = SR // 4 if loop else w * 4
    return y[k:k + len(x)]


def one(a):
    try:
        return make(a)
    except Exception as e:
        import traceback
        print('СЛОМАН', a, repr(e), traceback.format_exc().splitlines()[-3].strip(), flush=True)
        return *a, None


def make(a):
    id, i = a
    d = SOUNDS[id]
    from dsp import rng
    x = np.asarray(d['fn'](rng(id, i), i), float)
    assert np.isfinite(x).all(), id
    if d['loop']:
        X = np.fft.rfft(x)
        f = np.fft.rfftfreq(len(x), 1 / SR)
        X *= f ** 4 / (f ** 4 + 24 ** 4)
        x = np.fft.irfft(X, len(x))
    else:
        x = signal.sosfilt(signal.butter(2, 28, 'high', fs=SR, output='sos'), x)
        k = min(S(.012), len(x) // 4)
        x[-k:] *= np.linspace(1, 0, k)
    # громкость: тянем до цели; если пик не пускает, мягко прижимаем
    x = x * db(d['lufs'] - loud(x, d['loop']))
    for _ in range(4):
        if np.max(np.abs(x)) <= PEAK:
            break
        x = limit(x, PEAK * .98, d['loop'])
        x = x * db(np.clip(d['lufs'] - loud(x, d['loop']), 0, 3))
    p = np.max(np.abs(x))
    if p > PEAK:
        x = limit(x, PEAK * .98, d['loop'])
        p = np.max(np.abs(x))
    os.makedirs(f'{OUT}/one', exist_ok=True)
    sf.write(f'{OUT}/one/{id}.{i}.wav', x.astype(np.float32), SR, subtype='FLOAT')
    return id, i, x


def main():
    flt = sys.argv[1] if len(sys.argv) > 1 else ''
    ids = [k for k in SOUNDS if flt in k or any(k.startswith(p) for p in flt.split(','))]
    t = time.time()
    with Pool(int(os.environ.get('JOBS', 2))) as p:
        res = p.map(one, [(k, i) for k in ids for i in range(SOUNDS[k]['n'])], chunksize=1)
    print(f'{len(res)} клипов за {time.time() - t:.0f} с')
    if flt:
        return
    clips = {}
    for id, i, x in res:
        if x is None:
            continue
        clips.setdefault(id, []).append(x)
    files, sounds = {}, {}
    os.makedirs(f'{OUT}/wav', exist_ok=True)
    for id, d in SOUNDS.items():
        if id not in clips:
            continue
        f = files.setdefault(f"{d['group']}{d['rate'] // 1000}", dict(group=d['group'], rate=d['rate'], parts=[], at=.2, kbps=0))
        xs = clips[id]
        # у звука одна громкость на все варианты: файл пишем громче, а в игре возвращаем
        up = min(PEAK / max(np.max(np.abs(x)) for x in xs), db(24))
        e = dict(f=f"{d['group']}{d['rate'] // 1000}", g=round(1 / up, 4))
        R = d['rate']
        q = lambda s: round(s * R) / R
        if d['loop']:
            x = xs[0] * up
            k = S(EDGE)
            f['parts'].append((f['at'], np.concatenate([x[-k:], x, x[:k]])))
            e['loop'] = [round(f['at'] + EDGE, 5), round(f['at'] + EDGE + len(x) / SR, 5)]
            f['at'] = q(f['at'] + len(x) / SR + 2 * EDGE + PAD)
        else:
            e['v'] = []
            for x in xs:
                f['parts'].append((f['at'], x * up))
                e['v'].append([round(f['at'], 5), round(len(x) / SR, 4)])
                f['at'] = q(f['at'] + len(x) / SR + PAD)
        for k in ('flat', 'hrtf', 'ref'):
            if k in d:
                e[k] = d[k]
        sounds[id] = e
    bank = dict(mark=MARK, files={}, sounds=sounds)
    for k, f in files.items():
        o = np.zeros(S(f['at'] + .15))
        m = np.arange(-S(.004), S(.004)) / SR
        o[S(MARK) - S(.004):S(MARK) + S(.004)] = .7 * np.exp(-(m / .0005) ** 2)
        for at, x in f['parts']:
            o[S(at):S(at) + len(x)] += x
        y = signal.resample_poly(o, f['rate'], SR) if f['rate'] != SR else o
        sf.write(f'{OUT}/wav/{k}.wav', np.clip(y, -1, 1), f['rate'], subtype='PCM_24')
        bank['files'][k] = dict(url=k + '.m4a', group=f['group'], rate=f['rate'], sec=round(len(y) / f['rate'], 2))
        print(f"{k:12} {len(y) / f['rate']:7.1f} с  PCM {len(y) * 4 / 1e6:5.1f} МБ")
    json.dump(bank, open(f'{OUT}/bank.json', 'w'), separators=(',', ':'))


if __name__ == '__main__':
    main()
