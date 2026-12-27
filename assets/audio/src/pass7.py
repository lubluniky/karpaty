"""Глава 1: столб без проводов. Объявление кончилось, а он тихо играет дальше: обрывок вальса, и иголку заедает на одном такте."""
from cc0 import clean, rec, span
from dsp import *
from foley import mix
from reg import sound


def pole(x, r):
    """Старая пластинка в станционном рупоре: плывёт, хрипит, лес возвращает её дважды."""
    x = warp(x, r, .005, .0009, loop=False)
    s = unit(hp(rec('350324')[S(1.2):], 700))
    s = np.tile(s, 1 + len(x) // len(s))[:len(x)]
    x = tape(hp(lp(unit(x) + .16 * s, 3200, 3), 420, 3), 2.2, 3800)
    x = resonate(x, [620, 1150, 2050], [.006, .005, .004], [.6, 1, .8]) * .5 + unit(x) * .6
    n = len(x)
    x = x * np.interp(np.arange(n) / SR, [0, .5, n / SR - .9, n / SR], [0, 1, 1, 0])
    return room(unit(x), 'pass', .5, tail=1.4)


def stuck(x, a, b, times):
    """Иголка прыгает назад: кусок от a до b повторяется, на стыке щелчок."""
    q = x[S(a):S(b)].copy()
    k = S(.004)
    q[:k] *= np.linspace(0, 1, k)
    q[-k:] *= np.linspace(1, 0, k)
    c = np.zeros(S(.03)); c[:S(.0012)] = np.hanning(S(.0012)) * .9
    out = [x[:S(b)]]
    for _ in range(times):
        q2 = q.copy(); q2[:len(c)] += c; out.append(q2)
    return np.concatenate(out)


@sound('pole.waltz', 4, group='ch1', lufs=-27, ref=14, rate=16000)
def _(r, i):
    """Вальсы Шопена и гармонь с дырявыми мехами, по три-восемь секунд: на большее столба не хватает."""
    if i == 3:
        return pole(pitch_(rec('255223')[S(.1):S(8.2)], .9), r)
    x = rec(['433855', '433850', '433845'][i])
    x = pitch_(x, .93)
    n = len(x) / SR
    return pole(stuck(x, n * [.52, .4, .6][i], n * [.86, .97, .93][i], [3, 1, 2][i]), r)


@sound('breath.glass', 2, group='ch1', lufs=-27, ref=2.2, rate=16000)
def _(r, i):
    """Дышат вплотную к стеклу: два медленных выдоха, второй длиннее, стекло чуть отвечает."""
    v = rec('202271')
    a, b = [((1.7, 3.3), (7.0, 8.6)), ((5.0, 6.5), (1.7, 3.3))][i]
    p, q = (hp(clean(pitch_(v[S(u):S(w)], k)), 200) for (u, w), k in ((a, .72), (b, .62)))
    p, q = (unit(x * np.hanning(len(x)) ** .4) for x in (p, q))
    x = mix((0, p * .8), (2.0, q))
    return unit(x) + .25 * unit(resonate(x, [640, 1480, 2900], [.03, .02, .012], [1, .6, .4]))


def pitch_(x, k):
    from foley import pitch
    return pitch(unit(x), k)
