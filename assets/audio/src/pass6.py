"""Глава 1: то, что игра показывает, а звука у этого не было. Пила, ель, чемоданы, часы, дождь по крыше, стук в дверь, выдох."""
from cc0 import clean, hits, loopify, rec, span
from dsp import *
from foley import H, mix, modal, pitch, thud
from reg import sound


@sound('saw', 8, group='ch1', lufs=-23, ref=3)
def _(r, i):
    """Двуручная пила: один ход полотна по сырой ели. Чётные — на себя, нечётные — от себя, чуть выше и короче."""
    x = H(i, 'saw', [319640], 8, .33, gap=.2, a=.5, b=6, body=.12)
    x = pitch(x, .58 if i % 2 == 0 else .66)
    return mix((0, unit(hp(lp(x, 7500), 280))), (.02, unit(lp(noise(len(x), r), 300) * np.hanning(len(x))) * .18))


@sound('tree.fall', 2, group='ch1', lufs=-17, ref=14)
def _(r, i):
    """Ель пошла: треск у пня, короткий стон ствола, крона набирает ветер, на 1,5 с удар о землю и осыпь веток. Время как у падения на экране."""
    n = S(1.62)
    groan = lp(resonate(stick_slip(n, r, np.interp(np.arange(n) / n, [0, .3, .85, 1], [20, 38, 70, 24])), [120, 260, 480, 830], [.07, .05, .04, .03], [1, .8, .5, .25]), 2100) * np.interp(np.arange(n) / n, [0, .1, .6, .88, 1], [0, 1, .8, .25, 0])
    air = lp(noise(n, r), 2900) * np.interp(np.arange(n) / n, [0, .25, .93, 1], [0, .06, 1, .3]) ** 1.6
    cr = [span(183453, .04, .98, .002, .1), span(183450, .1, 1.05, .002, .1)][i]
    cr2 = [span(183450, 1.32, 1.78, .002, .1), span(183453, .98, 1.5, .002, .1)][i]
    land = mix((0, unit(pitch(span(354099, .12, 2.2, .002, .5), .78))), (.03, unit(pitch(span(354095, .05, 1.1, .002, .3), .7)) * .7), (.32, unit(span(378292, .4, 3.4, .01, .8)) * .35))
    return mix((0, unit(pitch(cr, .88)) * .85), (.4, unit(pitch(cr2, .84)) * .5), (.03, unit(groan) * .32), (.05, unit(air) * .55), (1.46, land * 1.5), (1.47, thud(r, 46, .5) * 1.2), (1.53, thud(r, 74, .22) * .8))


@sound('suitcase', 5, group='ch1', lufs=-20, ref=6)
def _(r, i):
    """Чемодан выпал из руки на гравий: пустая фанера, замки, камешки."""
    box = modal(r, [118 + 9 * i, 236 + 13 * i, 395, 610, 905], [.12, .1, .07, .05, .035], [1, .8, .55, .35, .2], .25)
    a = H(i, 'knock', [349301, 413270, 336392], 5, .4, gap=.12)
    g = H(i, 'gravel', [394856, 394859, 267499, 419931], 10, .5, gap=.22, body=.09)
    lock = H(i, 'pickc', [381656], 5, .35, gap=.25, a=1.5, b=25)
    d = r.uniform(.13, .19)
    return mix((0, unit(pitch(a, .6)) * .8), (0, unit(box) * .6), (0, thud(r, 78, .12) * .7), (.004, unit(g) * .5), (.01, unit(hp(lock, 1200)) * .22), (d, unit(pitch(a, .7)) * .35), (d, unit(box) * .22), (d + .01, unit(hp(lock, 1500)) * .12))


@sound('door.knock', 4, group='ch1', lufs=-24, ref=6)
def _(r, i):
    """Костяшками в дощатую дверь, один удар. Три подряд складывает движок."""
    t = [1.925, 2.2, 2.425, 2.63][i]
    return mix((0, unit(span(94773, t, t + .2, .002, .08))), (0, thud(r, 105, .09) * .3))


@sound('clock.tick', 4, group='ch1', lufs=-37, ref=1.6)
def _(r, i):
    """Часы стоят, а механизм бьётся: щелчок и стрелка упала назад."""
    x = H(i, 'alarm', [408741], 6, .16, gap=.4)
    return mix((0, unit(hp(x, 200))), (.11, unit(hp(pitch(H((i + 1) % 6, 'alarm', [408741], 6, .16, gap=.4), 1.3), 500)) * .3))


@sound('rain.roof', group='bed', lufs=-31, loop=True)
def _(r, i):
    """Дождь по железной крыше, как его слышно изнутри: без шипения, с отдельными каплями."""
    return lp(hp(loopify(rec('415236')[S(.4):], 6.6, 1.6, 1), 110), 4200)


@sound('paper', 3, group='ch1', lufs=-30, ref=1.4)
def _(r, i):
    """Билет: картонка и сгиб."""
    t = [.35, 1.35, 2.2][i]
    return mix((0, unit(hp(span(426816, t, t + .42, .01, .2), 500))), (.06, unit(H(i, 'card', [412550, 344646], 6, .2, gap=.1)) * .5))


@sound('breath.relief', 2, group='ch1', lufs=-29, ref=1.5)
def _(r, i):
    """Отпустило: один длинный выдох, без голоса."""
    return hp(pitch([span(398944, .27, 1.5, .02, .4), span(340984, .28, .92, .02, .2)][i], [.92, .8][i]), 140)
