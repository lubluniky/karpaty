"""Контролер. Компостер — старые стальные щипцы: пружина, потом укус. Недоведённый щелчок — та же пружина без укуса.
fix=1: движок не меняет ни высоту, ни громкость, поэтому каждый раз это один и тот же звук."""
from cc0 import clean, hits, loopify, rec, span
from dsp import *
from foley import H, mix, modal, pitch, thud
from reg import sound

STEEL = [1480, 2310, 3370, 4720, 6900]


def spring(r, sec):
    """Пружина натягивается: частые мелкие срывы, тон ползёт вверх."""
    n = S(sec)
    x = stick_slip(n, r, np.interp(np.arange(n) / n, [0, .7, 1], [34, 70, 120]), .12)
    lo = resonate(x, [900, 1700, 2900], [.012, .01, .007], [1, .8, .5])
    hi = resonate(x, [1350, 2550, 4300], [.012, .01, .007], [1, .8, .5])
    k = np.linspace(0, 1, n)
    return unit(lo * (1 - k) + hi * k) * (.25 + .75 * k ** 1.5)


def bite(r, i, ring=1.0):
    key = H(i % 4, 'key', [380133, 433599], 4, .14, gap=.09)
    return mix((0, unit(key)), (.0, unit(modal(r, STEEL, [.09, .07, .05, .035, .02], [1, .9, .7, .5, .3])) * .55 * ring), (0, thud(r, 190, .05) * .5))


@sound('ctl.click', 3, group='ctl', lufs=-20, ref=5, fix=1)
def _(r, i):
    """«Клац»: коротко сжал — и пробил."""
    r = rng('ctl.spring')
    return mix((0, spring(r, .12) * .45), (.115, bite(r, i)), (.2, unit(modal(r, [2100, 3900], [.02, .015], [1, .6])) * .12))


@sound('ctl.half', 1, group='ctl', lufs=-19, ref=6, fix=1)
def _(r, i):
    """Предупреждение: сжимает медленно, доходит до упора и останавливается. Укуса нет, только глухое «тк».
    Рука в клипе montage-kontroler замирает на 0,62 с — там же обрывается и звук."""
    r = rng('ctl.spring')
    s = spring(r, .625)
    stop = unit(modal(r, [820, 1480, 2310], [.018, .014, .01], [1, .8, .4]))
    return mix((0, np.tanh(s * 1.6)), (.62, stop * .42), (.62, thud(r, 240, .035) * .28))


@sound('ctl.punch', 3, group='ctl', lufs=-15, ref=7)
def _(r, i):
    """Удар: сталь смыкается и ломает то, что между челюстями."""
    return mix((0, bite(r, i, 1.4)), (0, thud(r, 68, .3) * 1.1), (.006, H(i, 'split', [177045, 249158], 4, .7) * .7), (.03, H(i, 'axe', [419928, 320733, 386222, 386224, 386223], 8, .6, gap=.25) * .5))


@sound('ctl.step', 5, group='ctl', lufs=-21, ref=5)
def _(r, i):
    """Два с половиной метра в сапогах. Доска прогибается под шагом и скрипит, когда он переносит вес."""
    b = pitch(H(i, 'wood', [119914, 388504, 366111], 10, .42, gap=.2), .7)
    n = S(r.uniform(.28, .42))
    c = stick_slip(n, r, np.interp(np.arange(n) / n, [0, .5, 1], [38, r.uniform(62, 85), 44]), .2)
    c = resonate(c, np.array([240, 520, 910, 1460]) * r.uniform(.88, 1.15), [.05, .035, .025, .015], [1, .8, .5, .3]) * np.hanning(n)
    return mix((0, unit(b)), (0, thud(r, 54, .26) * 1.1), (r.uniform(.13, .19), unit(c) * .38))


@sound('ctl.breath', 1, group='ctl', lufs=-27, ref=2.5, fix=1)
def _(r, i):
    """Один вздох: он закончил."""
    x = hp(clean(pitch(span(399622, .15, 3.1, .15, .5), .7)), 90)
    return lp(x, 5200)
