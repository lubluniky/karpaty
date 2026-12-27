"""Тема из трёх нот: theme.open — меню и конец главы, theme.end — только конец игры.
Ля — соль-диез — фа: между второй и третьей ступенью увеличенная секунда, гуцульский лад. Старое пианино, расстроенное, на плёнке.
Третий раз последняя нота не приходит. В финале те же три шага вниз, но чистые: ля — соль — фа-диез, и лад становится светлым."""
from cc0 import rec
from dsp import *
from reg import sound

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


def lay(N, parts, two=1):
    o = np.zeros(S(N))
    for t, k, v, ct, tw in parts:
        x = key(k, v, ct, tw * two, 7)[:len(o) - S(t)]
        o[S(t):S(t) + len(x)] += x
    return o


@sound('theme.open', group='music', lufs=-19, rate=24000, flat=1, fix=1)
def _(r, i):
    """Три раза одна и та же просьба. На третий последняя нота не приходит: клавиша нажата, струна молчит."""
    o = lay(23, ((.3, 'A4', .5, 0, 14), (1.95, 'G#4', .42, -16, 11), (3.7, 'F4', .5, 7, 19),
                 (7.4, 'A4', .55, 0, 14), (8.9, 'G#4', .46, -16, 11), (10.6, 'F4', .56, 7, 19), (10.63, 'D2', .5, -9, 8), (10.7, 'F3', .28, 4, 12),
                 (14.6, 'A4', .5, 0, 14), (16.3, 'G#4', .36, -16, 11), (16.36, 'D2', .22, -9, 8)))
    k = thud(S(.4), .004, 95, .05, r) * .5
    o[S(18.4):S(18.4) + len(k)] += k
    o = warp(o, r, .0042, .0006, loop=False)
    o = tape(hp(lp(o, 5200, 2), 90, 2), 1.7, 5200)
    o = room(unit(o) + .02 * noise(len(o), r, [(100, -20), (900, -4), (3000, 0), (7000, -14)]), 'deep', .42)[:len(o)]
    return o * np.interp(T(len(o)), [0, .25, 19.5, 23], [0, 1, 1, 0])


@sound('theme.end', group='music', lufs=-18, rate=24000, flat=1, fix=1)
def _(r, i):
    """Те же три шага, но чисто. Сначала одна, потом с нижней рукой: последняя нота наконец пришла."""
    o = lay(21, ((.1, 'A4', .5, 0, 0), (1.6, 'G4', .44, 0, 0), (3.3, 'F#4', .5, 0, 0), (3.32, 'D3', .3, 0, 0),
                 (7.0, 'A4', .6, 0, 0), (7.04, 'F#3', .3, 0, 0), (8.5, 'G4', .54, 0, 0), (8.54, 'E3', .3, 0, 0), (10.3, 'F#4', .62, 0, 0), (10.32, 'D3', .42, 0, 0), (10.34, 'A3', .3, 0, 0), (10.3, 'D2', .34, 0, 0),
                 (13.4, 'D5', .34, 0, 0)))
    o = room(o, 'pass', .28)[:len(o)]
    return o * np.interp(T(len(o)), [0, .02, 16, 21], [0, 1, 1, 0])
