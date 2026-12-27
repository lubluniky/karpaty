"""Порожняк дышит. Две петли, вдох и выдох: громкость и темп ведёт фаза из игры, поэтому звук всегда идёт вместе с боками вагона.
Никакого рыка: только воздух в пустой длинной трубе с щелями. Источник — запись ветра, труба — стоячие волны вагона в 13 метров."""
from cc0 import loopify, rec
from dsp import *
from reg import sound


def tube(x, r, open_):
    """Вагон как труба: чётные и нечётные волны; открытая дверь поднимает их и добавляет щелей."""
    f = np.array([1, 2, 3, 4, 5, 7, 9, 12, 16, 21]) * (13.2 if open_ else 11.8) * 3
    f = f * np.exp(r.normal(0, .012, len(f)))
    y = sum(svf_loop(x, q, 9 + 5 * (q < 200)) * a for q, a in zip(f, ([.5, .8, 1, .9, .8, .7, .6, .45, .3, .2] if open_ else [1, 1, .9, .7, .5, .35, .22, .14, .08, .05])))
    return y


def air(r, a, b, open_):
    N = S(5)
    w = loopify(hp(rec('250653')[S(a):S(b)], 50), 5, 1.2)
    x = unit(w) + .6 * noise(N, r, [(40, 0), (160, -3), (500, -10), (1500, -22), (5000, -44)])
    y = unit(tube(x, r, open_)) * np.exp(.35 * lfo(N, r, 1.6, .2))
    # щели между досками: их слышно и на маленьком динамике
    s = svf_loop(noise(N, r), 410 if open_ else 330, 5) + .5 * svf_loop(noise(N, r), 930 if open_ else 700, 7)
    return room(y + unit(s) * (.2 if open_ else .12) * np.exp(.5 * lfo(N, r, 2.3, .3)), 'deep', .3, loop=True)


@sound('empty.in', group='empty', lufs=-27, loop=True, ref=10)
def _(r, i):
    return air(r, 2.4, 9.2, True)


@sound('empty.out', group='empty', lufs=-25, loop=True, ref=10)
def _(r, i):
    return air(r, 3.0, 9.8, False)
