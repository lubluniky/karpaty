"""Глава 4: перевал. Рычаг стрелки, защёлка, колонка, лёд на стекле, ветер на виадуке и второй ритм колёс за хвостом.
И две вещи главы 2: храповик лебёдки и ворота."""
from cc0 import clean, hits, loopify, rec, span
from dsp import *
from foley import H, mix, modal, pitch, thud
from real import RAIL
from reg import sound


@sound('lever', 3, group='ch4', lufs=-19, ref=7)
def _(r, i):
    """Рывок рукояти: железо стронулось, застонало, упёрлось в следующий зуб."""
    g = pitch(span(399453, .4 + i * .8, 1.15 + i * .8, .12, .25), [.62, .56, .66][i])[:S(.8)]
    g = hp(lp(g, 2600), 120) * np.interp(T(min(len(g), S(.8))), [0, .12, .5, .8], [0, 1, .7, 0])
    return mix((0, unit(pitch(span(94133, .1, .3, .003, .1), .6)) * .7), (.05, unit(g) * .5), (.72, unit(pitch(span(334683, .79, 1.15, .002, .2), .7))), (.72, thud(r, 74, .12) * .9))


@sound('latch', 1, group='ch4', lufs=-14, ref=9, fix=1)
def _(r, i):
    """Защёлка упала. Один чистый щелчок: по нему узнают, что рычаг можно отпустить."""
    return mix((0, unit(span(334683, 3.474, 3.87, .001, .25))), (0, unit(modal(r, [1180, 2790, 4360], [.22, .16, .09], [1, .8, .4])) * .8), (0, thud(r, 150, .05) * .5), (.085, unit(modal(r, [1180, 2790], [.12, .08], [1, .6])) * .22))


@sound('water', 1, group='ch4', lufs=-20, ref=6)
def _(r, i):
    """Колонка: вентиль скрипнул, вода пошла в железный бак, вентиль закрыли."""
    v = lp(pitch(span(54269, 3.55, 4.3, .05, .2), .5), 3000)
    w = pitch(span(384181, .25, 3.1, .12, .7), .72)
    m = pitch(span(82414, 2.2, 5.0, .4, .8), .8)
    return mix((0, unit(v) * .35), (.45, unit(w)), (.7, unit(m) * .6), (.45, thud(r, 60, .2) * .4))


@sound('ice.glass', 5, group='ch4', lufs=-26, ref=2.2)
def _(r, i):
    """Обледенелое стекло: трещинка бежит, стекло отвечает тонким звоном."""
    a = pitch(H(i, 'ice', [342546, 262635], 8, .3, gap=.12), r.uniform(1.05, 1.35))
    f = r.uniform(.9, 1.15)
    ring = modal(r, np.array([2130, 3490, 5260, 7350]) * f, [.5, .38, .24, .14], [.6, 1, .6, .3])
    return room(mix((0, unit(hp(a, 500))), (.004, unit(ring) * .4), (r.uniform(.07, .16), unit(hp(pitch(H(i + 3, 'ice', [342546, 262635], 8, .3, gap=.12), 1.5), 900)) * .35)), 'box', .3, tail=.15)


@sound('step.snow', 10, group='ch4', lufs=-26, ref=2.2)
def _(r, i):
    """Глубокий снег: наст проломился, снег сжался под подошвой и скрипнул. Три записи, все приведены к одной окраске."""
    k = [422630, 231852, 187381][i % 3]
    x = H(i // 3, f'snow{k}', [k], 4, .46, gap=.25, body=.1)
    e = [np.sqrt((bp(x, a, b) ** 2).mean()) + 1e-9 for a, b in ((70, 250), (250, 900), (900, 3000), (3000, 12000))]
    g = [np.clip(t + 20 * np.log10(e[1] / q), -12, 9) for q, t in zip(e, (-7, 0, -1.5, -6))]
    # одна плавная кривая, а не сумма полос: полосы на границах гасят друг друга
    f = np.fft.rfftfreq(2 * len(x), 1 / SR)
    y = np.fft.irfft(np.fft.rfft(x, 2 * len(x)) * 10 ** (np.interp(np.log(f + 20), np.log([140, 480, 1650, 6000]), g) / 20))[:len(x)]
    y = hp(y, 70)
    return mix((0, unit(pitch(y, r.uniform(.94, 1.05)))), (.01, thud(r, 85, .06) * .15))


@sound('amb.viaduct', group='ch4', lufs=-25, loop=True)
def _(r, i):
    """Мост над пустотой: ветер ровный, снизу, и свистит в фермах."""
    N = S(8)
    a = loopify(hp(rec('113173'), 55), 8, 2)
    w = sum(g * svf_loop(noise(N, r), f, 34) * np.exp(.9 * lfo(N, r, .5, .1)) for f, g in ((590, 1), (884, .7), (1330, .35)))
    return unit(a) + unit(w) * .3


@sound('empty.wheels', group='ch4', lufs=-19, loop=True, ref=9)
def _(r, i):
    """Второй ритм: чужие тяжёлые колёса на тех же стыках. Слышно через рельс, поэтому глухо, но удар отчётливый и на маленьком динамике."""
    R = Ring(4.4)
    for k in range(4):
        for d, g in ((0, 1), (.21, .8)):
            a = lp(pitch(H((k * 2 + (d > 0)) % 8, 'rail', RAIL, 8, .3, gap=.09), .55), 1500, 2)
            y = mix((0, unit(a)), (0, thud(r, 58, .16) * 1.2), (0, unit(modal(r, [205, 390, 640], [.1, .07, .05], [1, .8, .6])) * .7))
            R.add(room(y, 'deep', .16, tail=.5), k * 1.1 + d + r.normal(0, .006), g * r.uniform(.85, 1))
    n = noise(R.N, r, [(40, -4), (75, 0), (180, -9), (500, -24), (1500, -44)]) * np.exp(.3 * lfo(R.N, r, 3, .3))
    return unit(R.x) + unit(n) * .3


@sound('ratchet', 5, group='ch2', lufs=-20, ref=7)
def _(r, i):
    """Храповик лебёдки: собачка падает на зуб, цепь чуть подтянулась."""
    a = pitch(H(i, 'coaster', [171510], 8, .24, gap=.12), .72)
    return mix((0, unit(a)), (0, unit(modal(r, [640, 1420, 2380], [.09, .07, .04], [1, .7, .4])) * .5), (0, thud(r, 120, .05) * .5), (.05, unit(pitch(span(386172, .05 + i * .04, .36, .02, .15), .8)) * .22))


@sound('gate', 1, group='ch2', lufs=-13, ref=22)
def _(r, i):
    """Ворота встали наверху: удар на весь двор, полотно дрожит, цепь осыпается."""
    a = pitch(span(336888, 5.59, 9.3, .002, 1.2), .88)
    c = [(.35 + k * .19 + r.uniform(0, .06), unit(pitch(span(147589, .1 + k * .83, .75 + k * .83, .02, .3), .85)) * .2 * .8 ** k) for k in range(5)]
    return room(mix((0, unit(a)), (0, thud(r, 44, .5) * 1.1), *c), 'pass', .25, tail=.8)
