"""Лес: ветер в елях, капли, редкие звуки вдалеке. Почти всё — записи."""
from cc0 import calm, clean, hits, loopify, rec, span
from dsp import *
from foley import H, mix, modal, pitch, thud
from reg import sound


@sound('amb.wind', group='bed', lufs=-33, loop=True)
def _(r, i):
    a = loopify(hp(rec('79253'), 60), 6.8, 1.2, 0)
    b = loopify(hp(rec('250653')[S(2.4):S(9.2)], 80), 5.6, 1.1)
    n = S(6.8 * 2)
    # две записи разной длины: шов и повтор не совпадают
    A = np.tile(a, 2)[:n]
    k = n // 4
    B = np.tile(b, 5)[:n + S(1.2)]
    t = np.linspace(0, np.pi / 2, S(1.2))
    B[:S(1.2)] = B[:S(1.2)] * np.sin(t) + B[n:n + S(1.2)] * np.cos(t)
    B = B[:n]
    e = .75 + .25 * np.sin(2 * np.pi * np.arange(n) / n + 1)
    return unit(A) * e + unit(lp(B, 5000)) * .55 * (1.5 - e)


@sound('amb.drops', group='bed', lufs=-38, loop=True)
def _(r, i):
    n = S(13)
    o = np.zeros(n)
    D = [clean(rec(q))[:S(.4)] for q in ('166315', '166316', '166317', '166319', '166320', '166321', '166325')]
    for _ in range(32):
        x = D[r.integers(len(D))]
        x = pitch(x, r.uniform(.75, 1.5)) if r.random() < .8 else x
        x = lp(x, r.uniform(1800, 7000)) * r.pareto(2.2) if r.random() < .9 else x * 2
        at = r.integers(n)
        idx = (at + np.arange(len(x))) % n
        o[idx] += np.clip(x, -3, 3)
    return o


@sound('amb.rush', group='bed', lufs=-26, loop=True)
def _(r, i):
    return loopify(hp(rec('69509')[S(.2):], 110), 7.6, 1.6, 1) * 1.0


@sound('amb.rain', group='bed', lufs=-29, loop=True)
def _(r, i):
    return loopify(hp(rec('338372')[S(.2):], 90), 8.4, 1.8, 1)


@sound('forest.twig', 6, group='bed', lufs=-27, rate=24000, ref=9)
def _(r, i):
    return span([319231, 319230, 354103, 351422, 367826, 82802][i], [.15, .1, .1, 0, 5.2, .3][i], [1.3, 1.2, 1.4, 1.3, 6.5, 1.6][i], .004, .4)


@sound('forest.creak', 3, group='bed', lufs=-30, rate=24000, ref=9)
def _(r, i):
    """Ствол скрипит о ствол."""
    n = S(1.6 + i * .4)
    x = stick_slip(n, r, np.interp(np.arange(n) / n, [0, .4, .7, 1], [28, 46, 60, 34]) * (1 + .1 * i))
    return lp(resonate(x, [180 + 30 * i, 420, 760, 1240], [.05, .04, .03, .02], [1, .8, .5, .3]), 2600) * np.hanning(n) ** .5


@sound('forest.knock', 3, group='bed', lufs=-26, rate=24000, ref=12)
def _(r, i):
    """Далёкий стук, которого здесь быть не должно: три удара, слишком ровно."""
    x = lp(H(i, 'knock', [349301, 413270, 336392], 5, .4, gap=.12), 900)
    return mix(*[(k * .62, x * (1 - .1 * k)) for k in range(3)])


@sound('forest.owl', 2, group='bed', lufs=-30, rate=24000, ref=12)
def _(r, i):
    return span(72718, .2 + i * 8, 5 + i * 8, .05, .6)


@sound('dread.low', group='bed', lufs=-27, loop=True)
def _(r, i):
    n = S(16)
    t = np.arange(n) / SR
    o = np.zeros(n)
    for f, a, m in ((41, 1, 1), (43.5, .8, 2), (61.5, .5, 3), (82.25, .35, 2), (87.5, .3, 5), (123.5, .12, 3)):
        f = round(f * 16) / 16
        o += a * np.sin(2 * np.pi * f * t + r.uniform(0, 6)) * (.6 + .4 * np.sin(2 * np.pi * m / 16 * t + r.uniform(0, 6)))
    b = loopify(lp(rec('69509'), 240), 8, 1)
    return np.tanh(o * .8) + np.tile(unit(b), 2)[:n] * .5
