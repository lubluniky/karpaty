"""Тема из трёх нот. python music.py ОТКУДА: набросок в theme.wav.
Ля — соль-диез — фа: между второй и третьей ступенью увеличенная секунда, гуцульский лад. Старое пианино, расстроенное, на плёнке.
Третий раз последняя нота не приходит. В финале те же три шага вниз, но чистые: ля — соль — фа-диез, и лад становится светлым."""
import sys
from cc0 import clean, rec
from dsp import *

KEYS = {'83131': 'F#1', '83127': 'D#2', '83132': 'F#2', '83116': 'A2', '83122': 'C3', '83133': 'F#3', '83129': 'D#4', '83118': 'A4', '83124': 'C5'}
N = {'C': 0, 'C#': 1, 'D': 2, 'D#': 3, 'E': 4, 'F': 5, 'F#': 6, 'G': 7, 'G#': 8, 'A': 9, 'A#': 10, 'B': 11}
hz = lambda k: 440 * 2 ** ((N[k[:-1]] + 12 * (int(k[-1]) - 4) - 9) / 12)
# у автора записей октавы сдвинуты: его A4 звучит на 880 Гц
KEYS = {i: k[:-1] + str(int(k[-1]) + 1) for i, k in KEYS.items()}
_c = {}


def tone(i):
    """Запись одной клавиши: с начала удара, и её настоящая высота."""
    if i not in _c:
        x = rec(i)
        x = x[max(0, int(np.argmax(np.abs(x) > .06 * np.abs(x).max())) - S(.004)):]
        y = x[S(.15):S(1.4)] * np.hanning(S(1.4) - S(.15))
        P = np.abs(np.fft.rfft(y, 1 << 19))
        f = np.fft.rfftfreq(1 << 19, 1 / SR)
        g = hz(KEYS[i])
        best = max((sum(P[np.searchsorted(f, h * q)] ** .5 for h in (1, 2, 3)), q) for q in g * 2 ** (np.arange(-150, 151, 2) / 1200))
        _c[i] = x, best[1]
        print(i, KEYS[i], f'{g:.1f} → {best[1]:.1f} Гц, {len(x) / SR:.1f} с', flush=True)
    return _c[i]


def key(k, vel=1.0, cents=0.0, two=0.0, sec=6.0):
    """Нота k. two — на сколько центов разошлась вторая струна."""
    f = hz(k)
    i = min(KEYS, key=lambda q: abs(np.log2(hz(KEYS[q]) / f)))
    x, f0 = tone(i)

    def at(c):
        r = f / f0 * 2 ** (c / 1200)
        n = min(int(len(x) / r) - 2, S(sec))
        return np.interp(np.arange(n) * r, np.arange(len(x)), x)
    y = at(cents)
    if two:
        z = at(cents + two)
        n = min(len(y), len(z))
        y = y[:n] + .7 * z[:n]
    y = y / np.sqrt(np.mean(y[:S(.4)] ** 2)) * vel
    y = lp(y, 900 + 5200 * vel, 1)  # тише удар — глуше молоточек
    k = min(len(y) // 2, S(1.2))
    y[-k:] *= np.linspace(1, 0, k) ** 2
    return y


def sketch():
    r = rng('theme')
    o, c = np.zeros(S(31)), np.zeros(S(31))

    def put(b, t, x):
        a = S(t)
        x = x[:len(b) - a]
        b[a:a + len(x)] += x
    for t, k, v, ct, tw in ((.5, 'A4', .5, 0, 14), (2.15, 'G#4', .42, -16, 11), (3.9, 'F4', .5, 7, 19),
                            (7.6, 'A4', .55, 0, 14), (9.1, 'G#4', .46, -16, 11), (10.8, 'F4', .56, 7, 19), (10.83, 'D2', .5, -9, 8), (10.9, 'F3', .28, 4, 12),
                            (14.6, 'A4', .5, 0, 14), (16.3, 'G#4', .36, -16, 11), (16.36, 'D2', .22, -9, 8)):
        put(o, t, key(k, v, ct, tw))
    # третья клавиша нажата, струна не отозвалась
    put(o, 18.4, thud(S(.4), .004, 95, .05, r) * .5)
    o = warp(o, r, .0042, .0006, loop=False)[:len(o)]
    o = tape(hp(lp(o, 5200, 2), 90, 2), 1.7, 5200)
    o = unit(o) + .02 * noise(len(o), r, [(100, -20), (900, -4), (3000, 0), (7000, -14)])
    o = room(o, 'wagon' if 'wagon' in ROOMS else 'deep', .42, tail=1.5)[:len(c)]
    f = np.interp(T(len(o)), [0, .3, 20.3, 21.6], [0, 1, 1, 0])
    for t, k, v in ((21.4, 'A4', .62), (22.8, 'G4', .52), (24.4, 'F#4', .6), (24.42, 'D3', .4), (24.44, 'A3', .26), (24.4, 'D2', .3)):
        put(c, t, key(k, v, 0, 0, 7))
    c = room(c, 'pass', .3, tail=1.5)[:len(o)]
    y = unit(o * f) * .8 + unit(c) * .62
    y[-S(1.5):] *= np.linspace(1, 0, S(1.5)) ** 2
    return y / np.abs(y).max() * db(-3)


if __name__ == '__main__':
    import soundfile as sf
    sf.write(sys.argv[1], sketch().astype(np.float32), SR, subtype='PCM_24')
