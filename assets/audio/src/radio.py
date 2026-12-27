"""Старая поездная рация. python radio.py ОТКУДА КУДА [сила 0..1]
Голос: узкая полоса, резонансы железного динамика, перегруз, автоматическая регулировка громкости
(в паузах она вытягивает шум), замирания. Вокруг: щелчок тангенты и хвост шумоподавителя."""
import glob, os, sys
import numpy as np
import soundfile as sf
from scipy import signal
from dsp import *

BAND = [(60, -70), (200, -34), (330, -7), (520, 0), (1000, 1), (1900, 4), (2600, 0), (3100, -12), (3900, -40), (6000, -70)]


def static(N, r, g=1.0):
    """Эфир: шум в полосе, треск разрядов, гул сети и слабый свист чужой несущей."""
    x = noise(N, r, BAND) * np.exp(.28 * lfo(N, r, 2.2, .1)) * .5
    t = poisson(r, 5 * np.exp(1.3 * lfo(N, r, 1.2, .1)), N)
    c = rings(np.zeros(N), t, logu(r, 500, 2800, len(t)), logu(r, .0004, .004, len(t)), pareto(r, len(t), 1.5), r)
    x += 1.5 * shape(c, BAND)
    tt = T(N)
    hum = sum(a * np.sin(TAU * 50 * k * tt + p) for k, a, p in ((2, .5, .3), (6, .35, 1.1), (7, .2, 2), (10, .22, .4), (14, .12, 1.7)))
    f = 1130 * np.exp(.012 * lfo(N, r, .5, .02))
    x += .1 * hum + .05 * np.sin(TAU * np.cumsum(f) / SR) * (.5 + .5 * lfo(N, r, .7, .05))
    return g * x


def agc(x, fast=.004, slow=.18):
    e = np.abs(signal.hilbert(x))
    k1, k2 = np.exp(-1 / (fast * SR)), np.exp(-1 / (slow * SR))
    o = np.empty(len(e))
    v = 0.0
    from numba import njit

    @njit
    def run(e, o, k1, k2):
        v = 0.0
        for i in range(len(e)):
            k = k1 if e[i] > v else k2
            v = k * v + (1 - k) * e[i]
            o[i] = v
        return o
    return run(e, o, k1, k2)


def key_click(r, up=False):
    """Тангента: пружина и контакт."""
    N = S(.09)
    x = modal(N, .002, [410, 980, 1750, 2600], [.022, .02, .014, .01], [.7, 1, .8, .5], r, .06)
    x += .7 * burst(N, .002, .002, r, 500, 3500, .0001)
    return x * (.6 if up else 1)


def radio(v, r, k=.5, lead=.28, tail=.32):
    """v — сухой голос 48 кГц, пик около единицы."""
    a, b = S(lead), S(tail)
    v = np.concatenate([np.zeros(a), v / (np.max(np.abs(v)) + 1e-9), np.zeros(b)])
    N = len(v)
    v = warp(v, r, .0004, .00005, loop=False)
    v = hp(lp(v, 3300, 2), 260, 2)
    e = agc(v)
    v = v * (.3 / (e + .055)) ** .62
    v = v / (np.max(np.abs(v)) + 1e-9)
    d = 1.6 + 2.6 * k
    v = np.tanh(d * v + .22) - np.tanh(.22)
    v = shape(np.pad(v, S(.05)), BAND)[S(.05):-S(.05)]
    v = v / np.std(v[np.abs(v) > .02 * np.max(np.abs(v))]) * .2
    fade = np.exp(.16 * k * 2 * lfo(N, r, 1.6, .15))
    duck = np.clip(agc(v, .01, .22) / .2, 0, 1.2)
    n = static(N, r)
    n = n / np.std(n) * .2 * db(-27 + 13 * k) * (1.9 - 1.25 * np.clip(duck, 0, 1)) * (1.35 - .35 * fade)
    x = v * fade + n
    gate = env(N, [(0, 0), (.035, 0), (.045, 1), (N / SR - .13, 1), (N / SR - .125, 1), (N / SR, 0)])
    x = x * gate
    q = S(.13)
    sq = noise(q, r, BAND) * .17 * (.6 + .8 * k) * env(q, [(0, 1), (.1, .9), (.13, 0)])
    x[-q:] = .25 * x[-q:] + sq
    c = key_click(r)
    x[S(.02):S(.02) + len(c)] += .22 * c
    c = key_click(r, True)
    x = np.concatenate([x, np.zeros(S(.12))])
    x[N - 10:N - 10 + len(c)] += .22 * c
    return room(x, 'box', .22)


def main():
    A, B = sys.argv[1], sys.argv[2]
    k = float(sys.argv[3]) if len(sys.argv) > 3 else .5
    os.makedirs(B, exist_ok=True)
    for f in sorted(glob.glob(A + '/*.mp3') + glob.glob(A + '/*.wav')):
        x, s = sf.read(f)
        x = x if x.ndim == 1 else x.mean(1)
        x = trim(signal.resample_poly(x, SR, s), -46, .06)
        y = radio(x, rng(os.path.basename(f)), k)
        y = y / np.max(np.abs(y)) * .8
        sf.write(f'{B}/{os.path.splitext(os.path.basename(f))[0]}.wav', y.astype(np.float32), SR, subtype='PCM_16')
        print(os.path.basename(f), round(len(y) / SR, 2))


if __name__ == '__main__':
    main()
