"""Главы 2–5: чего в них не хватало. Общие для них звуки главы 1 собраны заново маленькой группой late: сама группа ch1 в этих главах не нужна в памяти."""
import dsp
from cc0 import clean, rec
from dsp import *
from foley import H, mix, pitch, thud
from reg import SOUNDS, sound


def again(id, n):
    """Тот же генератор и те же случайные числа, поэтому звук тот же, до отсчёта."""
    d = SOUNDS[id]
    sound('late.' + id, n, group='late', lufs=d['lufs'], rate=d['rate'], **{k: d[k] for k in ('ref', 'fix', 'least', 'tail') if k in d})(lambda r, i: d['fn'](dsp.rng(id, i), i))


for _id, _n in {'clock.tick': 4, 'paper': 3, 'breath.relief': 2, 'knock.three': 1, 'door.knock': 3, 'breath.glass': 1, 'suitcase': 2, 'queue.ahem': 3, 'queue.sniff': 3}.items():
    again(_id, _n)


@sound('step.stone', 8, group='late', lufs=-26, ref=1.6)
def _(r, i):
    """Каблук по мокрому камню и плитке: коротко, без хруста."""
    return mix((0, hp(clean(H(i, 'stone', [50725, 219673, 431902, 422756, 422762], 8, .36, gap=.22)), 70)), (.002, thud(r, 105, .08) * .25))


@sound('drip', 6, group='ch3', lufs=-32, ref=5, rate=24000, least=24000, tail=.003)
def _(r, i):
    """Капля с тоннельного свода: четыре записи, две из них ещё раз ниже."""
    x = rec(['166955', '399581', '249806', '420220', '399581', '420220'][i])
    k = max(0, int(np.argmax(np.abs(x))) - S(.02))
    x = hp(pitch(x[k:k + S(.42)], [.8, .85, .95, .78, .66, .6][i]), 200)
    f = S(.12)
    x[-f:] *= np.cos(np.linspace(0, np.pi / 2, f)) ** 2
    return room(unit(x), 'hall', .3, tail=1.1)


@sound('plate', 1, group='ch2', lufs=-27, ref=6, rate=24000, least=24000, tail=.003)
def _(r, i):
    """За пустым окном столовой кто-то поставил тарелку."""
    x = rec('418523')
    k = max(0, int(np.argmax(np.abs(x) > .2 * np.abs(x).max())) - S(.05))
    return hp(x[k:k + S(1.3)], 90)


@sound('feet', 1, group='ch2', lufs=-24, ref=14, rate=24000)
def _(r, i):
    """С платформы сорвались сразу многие: шаркают торопливо, вразнобой, никто не кричит."""
    p = []
    for _ in range(11):
        t, d = r.uniform(0, .9), r.uniform(.24, .36)
        g = r.uniform(.35, 1)
        while t < 3.9:
            x = H(int(r.integers(10)), 'gravel', [394856, 394859, 267499, 419931], 10, .5, gap=.22, body=.09)
            p.append((t, pitch(x, r.uniform(.82, 1.1)) * g * min(1, .3 + t) * (1 if t < 2.6 else max(.05, (3.9 - t) / 1.3))))
            t += d * r.uniform(.85, 1.2)
    return lp(mix(*p), 5200)


@sound('phone.up', 1, group='ch5', lufs=-27, ref=3, rate=24000, least=24000, tail=.003)
def _(r, i):
    """Трубку сняли."""
    return hp(rec('406244'), 90)


@sound('phone.down', 1, group='ch5', lufs=-27, ref=3, rate=24000, least=24000, tail=.003)
def _(r, i):
    """Трубку положили."""
    return hp(rec('406240'), 90)


@sound('chair', 1, group='ch5', lufs=-26, ref=4, rate=24000, least=24000, tail=.003)
def _(r, i):
    """Стул отодвинули и встали."""
    x = rec('188204')
    e = np.convolve(np.abs(x), np.ones(S(.9)), 'valid')
    k = int(np.argmax(e))
    return hp(x[k:k + S(.95)] * np.interp(np.arange(S(.95)) / S(.95), [0, .1, .8, 1], [0, 1, .8, 0]), 80)


@sound('cup', 2, group='ch5', lufs=-28, ref=2.6, rate=24000, least=24000, tail=.003)
def _(r, i):
    """Чашка на блюдце."""
    return hp(rec(['389432', '272022'][i]), 120)


@sound('bird', 5, group='ch5', lufs=-31, ref=16, rate=24000)
def _(r, i):
    """Первые птицы: чёрный дрозд по фразе и синица. Издали, из-под горы. Удары по микрофону обходим: у них есть низ, у птицы нет."""
    if i == 4:
        x = rec('429156')[:S(2.6)]
    else:
        q = rec('397061')
        w = S(2.2)
        v, low = hp(lp(q, 5000), 1500), lp(q, 700)
        bad = np.convolve(np.abs(low) > 8 * np.median(np.abs(low)), np.ones(w), 'valid') > S(.004)
        e = np.convolve(v * v, np.ones(w), 'valid')
        e[bad] = -1
        for _ in range(i + 1):
            k = int(np.argmax(e))
            e[max(0, k - w):k + w] = -1
        x = q[k:k + w].copy()
    f = S(.25)
    x = hp(clean(x), 1300)
    x[:f] *= np.linspace(0, 1, f)
    x[-f:] *= np.linspace(1, 0, f)
    return room(lp(unit(x), 7000), 'forest', .4, tail=1.2)
