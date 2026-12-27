"""Люди и безбілетники: дыхание, сердце, падение, ладони по крыше."""
from cc0 import clean, hits, loopify, rec, span
from dsp import *
from foley import H, mix, modal, pitch, thud
from reg import sound


@sound('breath.run', 5, lufs=-30, flat=1)
def _(r, i):
    return H(i, 'pant', [238494, 202271], 5, .55, gap=.3, rise=6)


@sound('breath.hurt', 3, lufs=-24, ref=2)
def _(r, i):
    return span([318077, 240362, 238495][i], [.15, .05, .2][i], [.95, .75, 1.1][i], .01, .2)


@sound('breath.gasp', 2, lufs=-24, ref=2)
def _(r, i):
    return span([240362, 318077][i], 0.02, [1.05, .95][i], .01, .2)


@sound('breath.down', 1, lufs=-26, ref=2)
def _(r, i):
    return span(238495, 2, 4.1, .05, .6)


@sound('breath.push', 2, lufs=-32, ref=1.5)
def _(r, i):
    return H(i, 'pant', [238494, 202271], 5, .55, gap=.3, rise=6)[:S(.35)]


@sound('body.fall', 3, lufs=-20, ref=4)
def _(r, i):
    return mix((0, span([346692, 187136, 346693][i], 0.02, [1.2, .95, 1.6][i], .004, .3)), (.02, thud(r, 66, .22) * .5))


@sound('body.hit', 3, lufs=-22, ref=2)
def _(r, i):
    return H(i, 'body', [332661, 405705, 346692], 4, .3)


@sound('body.heart', group='core', lufs=-28, loop=True, flat=1)
def _(r, i):
    n = S(.86 * 4)
    o = np.zeros(n)
    for k in range(4):
        for d, g, f in ((0, 1, 52), (.29, .6, 64)):
            x = thud(r, f, .16) * g * r.uniform(.92, 1)
            o[(S(.05 + k * .86 + d) + np.arange(len(x))) % n] += x
    return lp(o, 180)


@sound('ghost.whisper', 4, group='more', lufs=-31, hrtf=1, ref=1.2)
def _(r, i):
    """Дыхание у самого уха, без слов."""
    a, b = [(0, 1.9), (1.7, 3.6), (4.9, 6.6), (6.4, 8.4)][i]
    x = hp(clean(rec('202271')[S(a):S(b)]), 300)
    k = S(.15)
    x[:k] *= np.linspace(0, 1, k)
    x[-k:] *= np.linspace(1, 0, k)
    return pitch(x, .82)


@sound('ghost.out', 3, group='more', lufs=-23, ref=5)
def _(r, i):
    """Безбілетник пропадает: долгий выдох, который проваливается вниз."""
    x = span([431980, 318086, 318084][i], .1, [2.4, 2.6, 2.6][i], .02, .8)
    return hp(pitch(x, .72), 140)


@sound('roof.palm', 6, group='more', lufs=-22, ref=3)
def _(r, i):
    """Ладонь ложится на железную крышу и чуть проезжает."""
    p = lp(H(i % 4, 'body', [332661, 405705, 346692], 4, .3), 1500)
    s = lp(H(i, 'cloth', [381656], 6, .55, gap=.35, a=2, b=25, rise=6), 3000)
    m = unit(modal(r, [118, 203, 327, 512, 790], [.22, .18, .14, .1, .07], [1, .8, .6, .4, .2], .5))
    return mix((0, p), (.0, m * .3), (.06, s * .35))


@sound('roof.nails', 3, group='more', lufs=-29, ref=3)
def _(r, i):
    return lp(span(328525, .5 + i * 2, 1.7 + i * 2, .1, .4), 5000)


@sound('ghost.breath', group='more', lufs=-33, loop=True, ref=1.1)
def _(r, i):
    """Он просто стоит рядом: редкое медленное дыхание и шорох мокрого пальто."""
    n = S(13.6)
    o = np.zeros(n)
    B = [hp(clean(pitch(rec('202271')[S(a):S(b)], .74)), 260) for a, b in ((1.7, 3.3), (5.0, 6.5), (7.0, 8.6))]
    t = .4
    for k in range(4):
        x = B[k % 3] * np.hanning(len(B[k % 3])) ** .5
        o[(S(t) + np.arange(len(x))) % n] += unit(x) * r.uniform(.7, 1)
        t += r.uniform(2.9, 3.7)
    for _ in range(6):
        x = lp(H(r.integers(6), 'cloth', [381656], 6, .55, gap=.35, a=2, b=25, rise=6), 3500)
        o[(r.integers(n) + np.arange(len(x))) % n] += unit(x) * r.uniform(.1, .45)
    return o
