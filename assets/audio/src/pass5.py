"""Глава 5. Три звука и много тишины. Что здесь происходит, не пересказываем: docs/story/ch5.md."""
from cc0 import hits, rec, span
from ctl import STEEL
from dsp import *
from foley import H, mix, modal, pitch, thud
from reg import sound


@sound('clack', 1, group='ch5', lufs=-17, ref=6, fix=1)
def _(r, i):
    """Один щелчок. Без пружины и без замаха: чисто, до конца, и коротко звенит."""
    return room(mix((0, unit(H(1, 'key', [380133, 433599], 4, .14, gap=.09))), (0, unit(modal(r, STEEL, [.26, .2, .14, .09, .05], [1, .8, .5, .3, .2])) * .6), (0, thud(r, 170, .05) * .4)), 'hall', .1, tail=.5)


@sound('minute', 1, group='ch5', lufs=-22, ref=3, fix=1)
def _(r, i):
    """Минутная стрелка сдвинулась: в корпусе щёлкнул рычажок, стрелка дрогнула и встала."""
    a = H(0, 'tick', [253658, 418011], 6, .25, gap=.2)
    return mix((0, unit(pitch(a, .62))), (0, thud(r, 230, .05) * .35), (.09, unit(pitch(H(2, 'tick', [253658, 418011], 6, .25, gap=.2), .8)) * .35), (0, unit(modal(r, [1960, 3120], [.3, .2], [1, .5])) * .1))


@sound('half', 3, group='ch5', lufs=-26, ref=2)
def _(r, i):
    """Кусочек картона лёг на своё место."""
    a = H(i, 'card', [412550, 344646], 6, .2, gap=.1)
    return mix((0, unit(pitch(a, .85))), (.02, thud(r, 260, .03) * .35), (.07, unit(lp(pitch(H(i + 3, 'card', [412550, 344646], 6, .2, gap=.1), .7), 3000)) * .3))
