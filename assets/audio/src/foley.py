"""Вещи, шаги, дерево, стекло, рация. В основе записи CC0, синтез только там, где он и есть правда (эфир, гул лампы)."""
import dsp
from cc0 import clean, hits, loopify, rec, span
from dsp import *
from reg import sound

_C = {}


def thud(r, f, sec):
    """Глухой низ удара; sec — сколько его слышно. Длиннее он гудит, как барабан-машина."""
    return dsp.thud(S(sec * 2), .001, f, sec * .3, r)


def modal(r, f, t60, a, spread=0):
    return dsp.modal(S(max(t60) * 1.2 + .02), .001, f, t60, a, r, spread * .1)


def pitch(x, k):
    """Скорость ленты: k > 1 выше и короче."""
    return np.interp(np.arange(0, len(x) - 1, k), np.arange(len(x)), x)


def H(i, key, *a, **k):
    """Набор ударов считаем один раз на процесс."""
    if key not in _C:
        _C[key] = hits(*a, **k)
    return _C[key][i].copy()


def mix(*p):
    n = max(S(t) + len(x) for t, x in p)
    o = np.zeros(n)
    for t, x in p:
        o[S(t):S(t) + len(x)] += x
    return o


# ——— шаги ———
@sound('step.wood', 10, lufs=-27, ref=1.6)
def _(r, i):
    # доски вагона: каблук по полу, под ним пустота короба
    x = H(i, 'wood', [119914, 388504, 366111], 10, .42, gap=.2)
    return mix((0, hp(clean(x), 60)), (.002, thud(r, 78, .16) * .35 if i % 2 else thud(r, 70, .18) * .3))


@sound('step.gravel', 10, lufs=-25, ref=1.6)
def _(r, i):
    return hp(H(i, 'gravel', [394856, 394859, 267499, 419931], 10, .5, gap=.22, body=.09), 90)


@sound('step.forest', 10, lufs=-28, ref=1.6)
def _(r, i):
    return lp(hp(H(i, 'moss', [421791, 259697, 411070, 395562], 10, .5, gap=.22, body=.09), 70), 7500)


@sound('step.iron', 8, lufs=-25, ref=2)
def _(r, i):
    x = H(i, 'iron', [39473, 421134, 421147, 422687], 8, .45, gap=.2)
    return mix((0, x), (.001, modal(r, [212, 389, 655, 1010, 1610], [.16, .13, .1, .07, .05], [1, .7, .5, .3, .2], .4) * .22))


# ——— руки и вещи ———
@sound('light.click', 4, lufs=-28, ref=1)
def _(r, i):
    return H(i, 'click', [366897], 4, .12, gap=.1)


@sound('hand.pick', 5, lufs=-28, ref=1.5)
def _(r, i):
    return mix((0, H(i, 'pickc', [381656], 5, .35, gap=.25, a=1.5, b=25)), (.05, H(i, 'pickw', [405705, 332661, 346693], 5, .2) * .5))


@sound('cloth.move', 6, lufs=-33, ref=1.2)
def _(r, i):
    return H(i, 'cloth', [381656], 6, .55, gap=.35, a=2, b=25, rise=6)


@sound('cloth.wrap', 2, lufs=-30, ref=1.2)
def _(r, i):
    return span(381656, 4 + i * 7, 6.2 + i * 7, .1, .5)


@sound('cloth.drop', 2, lufs=-28, ref=2)
def _(r, i):
    return H(i, 'drop', [346692, 346693], 2, .8)


@sound('axe.swing', 4, lufs=-29, ref=1.5)
def _(r, i):
    return span([420670, 395368, 389590, 344403][i], 0, [.42, .33, .27, .5][i], .02, .08)


@sound('axe.wood', 8, lufs=-19, ref=5)
def _(r, i):
    x = H(i, 'axe', [419928, 320733, 386222, 386224, 386223], 8, .6, gap=.25)
    return mix((0, x), (.001, thud(r, 96, .13) * .4))


@sound('axe.body', 4, lufs=-20, ref=4)
def _(r, i):
    return mix((0, H(i, 'body', [332661, 405705, 346692], 4, .3)), (.004, lp(H(i, 'axe', [419928, 320733, 386222, 386224, 386223], 8, .6, gap=.25)[:S(.12)], 1800) * .4), (.03, H(i, 'pickc', [381656], 5, .35, gap=.25, a=1.5, b=25) * .3))


@sound('wood.pry', 4, lufs=-23, ref=4)
def _(r, i):
    return mix((0, H(i, 'crack', [367826, 351422, 82802], 4, .4, a=2)), (.12, H(i, 'split', [177045, 249158], 4, .7) * .8))


@sound('wood.log', 4, lufs=-23, ref=3)
def _(r, i):
    k = H(i, 'log', [386223, 386224, 249158, 386222], 4, .4, gap=.2)
    return mix((0, lp(k, 3200)), (.11, lp(k, 2000) * .5), (.0, thud(r, 120, .1) * .35))


@sound('wood.hit', 5, lufs=-19, ref=6)
def _(r, i):
    x = H(i, 'knock', [349301, 413270, 336392], 5, .4, gap=.12)
    return mix((0, lp(x, 4200)), (.001, thud(r, 88, .2) * .7))


@sound('wood.break', 3, lufs=-17, ref=8)
def _(r, i):
    a = H(i, 'split', [177045, 249158], 4, .7)
    return mix((0, a), (.0, thud(r, 80, .25) * .8), (.05, H(i, 'crack', [367826, 351422, 82802], 4, .4, a=2) * .7), (.22, H((i + 1) % 4, 'crack', [367826, 351422, 82802], 4, .4, a=2) * .45), (.4, H(i, 'log', [386223, 386224, 249158, 386222], 4, .4, gap=.2) * .4))


@sound('window.knock', 5, lufs=-21, ref=5)
def _(r, i):
    """Костяшками в стекло снаружи: три-четыре вежливых удара, стекло дребезжит в раме."""
    o, t = [], 0
    for k in range(3 + (i % 2)):
        x = H((i + k) % 5, 'knock', [349301, 413270, 336392], 5, .4, gap=.12)[:S(.22)]
        g = modal(r, [610, 1270, 1930, 2870, 4150], [.06, .05, .04, .03, .02], [1, .8, .6, .4, .25], .25)
        o.append((t, (hp(lp(x, 3800), 180) * .7 + unit(g)[:len(x)] * .3 if len(g) >= len(x) else x) * r.uniform(.8, 1)))
        t += r.uniform(.2, .27)
    return mix(*o)


@sound('glass.hit', 4, lufs=-20, ref=6)
def _(r, i):
    g = unit(modal(r, [540, 1130, 1810, 2740, 3920, 5600], [.12, .1, .08, .06, .04, .03], [1, .8, .7, .5, .35, .2], .5))
    return mix((0, lp(H(i, 'knock', [349301, 413270, 336392], 5, .4, gap=.12), 3000)), (0, g * .5), (.03, H(i, 'chime', [341068], 4, .25, gap=.1) * .15))


@sound('glass.break', 4, lufs=-16, ref=9)
def _(r, i):
    return span([321139, 371786, 346173, 320167][i], [.1, 0, .05, .1][i], [2.6, 2.4, 2.1, 1.9][i], .004, .6)


@sound('door.slide', 3, lufs=-22, ref=4)
def _(r, i):
    """Дверь тамбура: защёлка, тяжёлое полотно едет по рельсу, удар в косяк."""
    s = span(347790, .9 + i * .5, 2.2 + i * .5, .08, .1)
    return mix((0, H(i, 'latch', [370732, 426783, 234735], 3, .3)), (.12, s * .7), (.12 + len(s) / SR - .05, H(i, 'slam', [83507, 426783, 370732], 3, .6, a=.8)), (.12 + len(s) / SR - .04, thud(r, 74, .22) * .6))


@sound('build.hammer', 4, lufs=-20, ref=6)
def _(r, i):
    o, t = [], 0
    for k in range(3):
        x = H((i + k) % 5, 'knock', [349301, 413270, 336392], 5, .4, gap=.12)[:S(.2)]
        p = 1900 * (1 + .06 * k) * r.uniform(.97, 1.03)
        o += [(t, x), (t, unit(modal(r, [p, p * 2.1, p * 3.3], [.05, .035, .02], [1, .6, .3], .2)) * .35)]
        t += r.uniform(.24, .3)
    return mix(*o)


@sound('metal.bang', 4, lufs=-18, ref=10)
def _(r, i):
    return mix((0, H(i, 'bang', [340490, 386196, 209772], 4, .9, gap=.2)), (0, thud(r, 62, .3) * .5))


@sound('cab.lever', 3, lufs=-24, ref=2)
def _(r, i):
    return mix((0, span(386205, .4 + i * 1.6, 1.1 + i * 1.6, .01, .1)), (.62, H(i, 'latch', [370732, 426783, 234735], 3, .3) * .8))


@sound('fire.door', 3, lufs=-22, ref=3)
def _(r, i):
    return mix((0, H(i, 'slam', [83507, 426783, 370732], 3, .6, a=.8)), (0, unit(modal(r, [318, 540, 835, 1290, 2040], [.3, .24, .18, .12, .08], [1, .8, .6, .4, .2], .7)) * .3))


@sound('fire.flare', 3, lufs=-24, ref=3)
def _(r, i):
    x = span(317832, .4 + i * 1.5, 1.9 + i * 1.5, .15, .7)
    return x


@sound('fire.roar', group='train', lufs=-25, loop=True, ref=2.2)
def _(r, i):
    a = loopify(hp(rec('387924'), 45), 9, 2)
    b = loopify(hp(clean(rec('91114')[S(.3):]), 200), 9, 2)
    return unit(a) * 1 + unit(b) * .8


@sound('eat.tin', 1, lufs=-28, ref=1.5)
def _(r, i):
    return mix((0, H(0, 'spoon', [398396, 328525], 3, .25)), (.4, H(1, 'spoon', [398396, 328525], 3, .25) * .7), (.85, H(2, 'spoon', [398396, 328525], 3, .25) * .8))


@sound('ui.stamp', 2, lufs=-27, ref=1, flat=1)
def _(r, i):
    return mix((0, H(i, 'stamp', [433599, 380133], 2, .25)), (.0, thud(r, 110, .08) * .4))


@sound('ui.no', 1, lufs=-29, flat=1)
def _(r, i):
    return mix((0, thud(r, 150, .07)), (.11, thud(r, 118, .1)))


@sound('trap.snap', 2, lufs=-19, ref=5)
def _(r, i):
    return mix((0, H(i, 'bang', [340490, 386196, 209772], 4, .9, gap=.2)[:S(.35)]), (0, H(i, 'slam', [83507, 426783, 370732], 3, .6, a=.8) * .7))


@sound('nail.shot', 3, lufs=-20, ref=5)
def _(r, i):
    return mix((0, noise(S(.05), r) * np.exp(-T(S(.05)) / .012)), (.0, thud(r, 140, .06)), (.03, H(i, 'knock', [349301, 413270, 336392], 5, .4, gap=.12)[:S(.15)] * .5))


@sound('lamp.flicker', 3, lufs=-32, ref=2.5)
def _(r, i):
    x, t = np.zeros(S(1)), 0
    while t < .8:
        d = r.uniform(.02, .09)
        q = T(S(d))
        b = np.sign(np.sin(2 * np.pi * 100 * q)) * np.exp(-((q * 200 % 1) / .12)) + noise(len(q), r) * .2
        x[S(t):S(t) + len(b)] += b * np.hanning(len(b)) ** .3
        t += d + r.exponential(.09)
    return hp(lp(x, 6000), 250)


# ——— рация: эфир и есть шум, поэтому синтез ———
@sound('radio.click', 3, lufs=-26, ref=2)
def _(r, i):
    from radio import static, key_click
    k = key_click(r)
    n = static(S(.38), r)
    return mix((0, k), (.02, unit(n) * np.exp(-T(len(n)) / .11) * .5))


@sound('radio.static', lufs=-31, loop=True, group='train', ref=1.5)
def _(r, i):
    from radio import static
    return loopify(static(S(10), r), 8, 1.2)
