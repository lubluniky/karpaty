"""Мир: ровные подложки (петли) и редкие звуки издалека."""
from dsp import *
from reg import sound
from sfx import wood_creak, flame


def gust(N, r, hz=.35, lo=.03, deep=1.0):
    return np.clip(.5 + .5 * deep * lfo(N, r, hz, lo, .8), .02, 1.4)


def cricket(N, r, f, rate, chirp, g=1.0):
    """Сверчок: пачки импульсов на одной ноте."""
    t = T(N)
    k = round(rate * N / SR) / (N / SR)
    pulse = np.clip(np.sin(TAU * k * t), 0, 1) ** 2
    c = np.clip(lfo(N, r, chirp, chirp * .4) * 2.2 + .1, 0, 1)
    f = round(f * N / SR) / (N / SR)
    return g * np.sin(TAU * f * t + .5 * lfo(N, r, 5)) * pulse * c


@sound('amb.night', group='ch1', loop=True, sec=31, lufs=-37)
def a_night(r, i):
    """Ночной лес: ветер в кронах, редкий лист, далёкий сверчок. Больше тишины, чем звука."""
    N = S(31)
    g = gust(N, r, .3)
    x = noise(N, r, [(50, -24), (120, -6), (300, 0), (700, -5), (1600, -14), (4000, -25), (11000, -44)]) * (.35 + g ** 1.7)
    x += .35 * noise(N, r, [(400, -30), (1500, -6), (3200, 0), (6500, -8), (11000, -24)]) * g ** 2.6 * np.exp(.35 * lfo(N, r, 12, 1))
    x += 1.6 * grains(N, r, 120 * g ** 2.5, 3300, .5, (.0005, .002), .9, wrap=True)
    x += cricket(N, r, 3870, 27, .8, .03) + cricket(N, r, 4310, 31, .5, .018)
    return room(x, 'deep', .5, loop=True)


@sound('amb.birch', group='ch1', loop=True, sec=27, lufs=-35)
def a_birch(r, i):
    """Берёзы: мелкий сухой лист дрожит и пересыпается волнами."""
    N = S(27)
    g = gust(N, r, .42, .04)
    x = .5 * noise(N, r, [(60, -20), (200, -2), (500, 0), (1200, -8), (3000, -20), (9000, -40)]) * (.35 + g ** 1.5)
    x += .75 * noise(N, r, [(700, -34), (1900, -8), (3800, 0), (7000, -4), (11500, -14)]) * (.12 + g ** 2.2) * np.exp(.4 * lfo(N, r, 16, 2, .5))
    x += 2.6 * grains(N, r, 90 + 900 * g ** 2, 4600, .4, (.0004, .0016), .8, wrap=True)
    return room(x, 'forest', .35, loop=True)


@sound('amb.shore', group='ch1', loop=True, sec=33, lufs=-33)
def a_shore(r, i):
    """Берег: волна подходит, рушится, шипит и уползает по гальке."""
    L = 33
    N = S(L)
    t = T(N)
    x = .16 * noise(N, r, [(40, -14), (110, 0), (300, -6), (900, -20), (4000, -40)]) * (.7 + .3 * lfo(N, r, .5))
    at = 0.0
    n = 5
    for k in range(n):
        c = (k + .5) * L / n + r.uniform(-.7, .7)
        u = (t - c + L / 2) % L - L / 2
        rise, fall = r.uniform(1.4, 1.9), r.uniform(2.6, 3.4)
        a = r.uniform(.65, 1.0)
        e = np.where(u < 0, np.exp(-(u / rise) ** 2 * 1.6), np.exp(-u / fall * 1.5)) * a
        crash = np.where(u < 0, np.exp(-(u / .5) ** 2), np.exp(-u / .9)) * a
        fizz = np.where(u < .2, 0, np.exp(-(u - .2) / 1.9) * (1 - np.exp(-(u - .2) / .5))) * a
        fc = 420 + 1900 * crash
        x += 1.1 * svf_loop(noise(N, r), fc, .6, 'lp') * e
        x += .55 * noise(N, r, [(400, -30), (1800, -3), (4200, 0), (9000, -7)]) * (crash * .7 + fizz) * np.exp(.3 * lfo(N, r, 24, 3))
        x += 2.0 * grains(N, r, 900 * fizz, 4200, .5, (.0004, .0025), .9, wrap=True)
    return room(x, 'swamp', .15, loop=True)


@sound('amb.old', group='ch2', loop=True, sec=33, lufs=-37)
def a_old(r, i):
    """Старый лес: тяжёлая тишина, капель, стволы постанывают."""
    N = S(33)
    g = gust(N, r, .16)
    x = noise(N, r, [(40, -10), (90, 0), (220, -3), (500, -12), (1300, -26), (5000, -46)]) * (.45 + g)
    x += .12 * noise(N, r, [(500, -20), (1500, 0), (4000, -7), (9000, -24)]) * g ** 2
    n = 26
    tt = r.uniform(0, 33, n)
    x += 1.3 * bubbles(N, r, tt, logu(r, 650, 2100, n), .5 * pareto(r, n), wrap=True, rise=(1.1, 1.35))
    c = Ring(33)
    for k in range(5):
        M = S(2.6)
        c.add(wood_creak(M, r, curve(M, [(0, 13), (1.2, 24 * r.uniform(.7, 1.3)), (2.6, 10)]), env(M, [(0, 0), (.6, .7), (1.5, 1), (2.6, 0)]), r.uniform(.5, .8)), r.uniform(0, 33), r.uniform(.15, .5))
    x += lp(c.x, 1500, 1)
    return room(x, 'deep', .8, loop=True)


@sound('amb.glow', group='ch2', loop=True, sec=29, lufs=-41)
def a_glow(r, i):
    """Светящиеся грибы: еле слышное стеклянное дыхание."""
    c = Ring(29)
    sc = [587.33, 698.46, 880, 1046.5, 1174.66, 1396.9, 1760]
    for k in range(30):
        f = r.choice(sc) * r.uniform(.997, 1.003)
        M = S(3.2)
        t = T(M)
        c.add((np.sin(TAU * f * t) + .25 * np.sin(TAU * f * 2.756 * t)) * env(M, [(0, 0), (r.uniform(.05, .7), 1), (3.2, 0)], 1.6) * (1 + .3 * np.sin(TAU * r.uniform(3, 6) * t)), r.uniform(0, 29), r.uniform(.2, 1))
    return warp(room(c.x, 'hall', .9, loop=True), r, .002)


@sound('amb.swamp', group='ch3', loop=True, sec=31, lufs=-35)
def a_swamp(r, i):
    """Болото: пузыри, капли, лягушки вдалеке, комар где-то сбоку."""
    N = S(31)
    x = .8 * noise(N, r, [(50, -14), (130, 0), (300, -5), (800, -17), (2500, -32), (9000, -50)]) * (.6 + .4 * gust(N, r, .2))
    d = 5 * np.exp(1.6 * lfo(N, r, .8, .05))
    t = poisson(r, d, N)
    n = len(t)
    x += 2.2 * bubbles(N, r, t, logu(r, 160, 900, n), .5 * pareto(r, n, 2.2), wrap=True, rise=(1.1, 1.9))
    c = Ring(31)
    for k in range(13):
        c.add(frog(r), r.uniform(0, 31), r.uniform(.1, .5))
    x += .7 * lp(c.x, 2600, 1)
    x += cricket(N, r, 5150, 44, .25, .05)
    return room(x, 'swamp', .5, loop=True)


def frog(r, f=None):
    f = f or logu(r, 420, 760)
    k = r.integers(1, 4)
    N = S(.34 * k + .1)
    o = np.zeros(N)
    for j in range(k):
        M = S(.27)
        t = T(M)
        pul = np.clip(np.sin(TAU * r.uniform(48, 62) * t * (1 + .3 * t)), 0, 1) ** 1.5
        f0 = f * (1 + .25 * np.sin(np.pi * np.clip(t / .25, 0, 1)))
        y = (np.sin(TAU * np.cumsum(f0) / SR) + .5 * np.sin(TAU * np.cumsum(f0 * 2.02) / SR) + .3 * np.sin(TAU * np.cumsum(f0 * 3.1) / SR)) * pul * env(M, [(0, 0), (.05, .7), (.17, 1), (.27, 0)])
        a = S(.34 * j)
        o[a:a + M] += y
    return o


@sound('frog', n=5, group='ch3', lufs=-32)
def frogs(r, i):
    return trim(room(frog(r), 'swamp', .5, tail=.4), -46)


def whistle(N, r, f, q=26, depth=.18):
    """Ветер поёт в щели: узкая полоса, которая гуляет вместе с порывом."""
    g = gust(N, r, .5, .05)
    return svf_loop(noise(N, r), f * np.exp(depth * 2.2 * (g - .5)), q) * g ** 2.2


@sound('amb.pass', group='ch4', loop=True, sec=33, lufs=-32)
def a_pass(r, i):
    """Перевал: ветер давит, свистит в камнях и бросает крупу."""
    N = S(33)
    g = gust(N, r, .38, .03, 1.15)
    x = svf_loop(noise(N, r, [(40, -8), (110, 0), (400, -2), (1200, -7), (4000, -18), (11000, -34)]), 320 + 1500 * g ** 1.5, .6, 'lp') * (.25 + g ** 1.6)
    for f, a in ((430, 2.6), (610, 1.8), (905, 1.3), (1340, .8)):
        x += a * whistle(N, r, f)
    x += .9 * grains(N, r, 1200 * g ** 3, 5600, .35, (.0003, .0012), .8, wrap=True)
    return room(x, 'pass', .3, loop=True)


@sound('amb.summit', group='ch5', loop=True, sec=35, lufs=-34)
def a_summit(r, i):
    """Вершина: разреженный высокий ветер и гул пустого неба."""
    N = S(35)
    g = gust(N, r, .22, .02)
    x = noise(N, r, [(30, -12), (60, 0), (140, -2), (420, -13), (1500, -28), (8000, -50)]) * (.6 + .5 * g)
    x += .3 * noise(N, r, [(500, -18), (1800, 0), (4500, -5), (10000, -16)]) * g ** 2.4
    for f, a in ((293.66, 2.2), (440, 1.8), (659.26, 1.1)):
        x += a * whistle(N, r, f, 60, .035)
    return room(x, 'huge', .5, loop=True)


@sound('amb.blizzard', group='ch4', loop=True, sec=23, lufs=-27)
def a_bliz(r, i):
    N = S(23)
    g = gust(N, r, .6, .05, 1.0)
    x = svf_loop(noise(N, r), 500 + 2600 * g ** 1.4, .7, 'lp') * (.35 + g)
    x += .5 * noise(N, r, [(1200, -30), (4000, -2), (7500, 0), (11500, -6)]) * (.3 + g ** 2)
    for f, a in ((360, 3), (520, 2.6), (770, 2)):
        x += a * whistle(N, r, f, 18, .3)
    return x


@sound('amb.stream', loop=True, sec=19, group='ch1', lufs=-33)
def a_stream(r, i):
    """Ручей: тысячи пузырьков."""
    N = S(19)
    d = 330 * np.exp(.5 * lfo(N, r, 3, .1))
    t = poisson(r, d, N)
    n = len(t)
    x = bubbles(N, r, t, np.clip(1100 * np.exp(r.normal(0, .65, n)), 230, 6500), .3 * pareto(r, n, 2.2), wrap=True, rise=(1.02, 1.5))
    x = x / np.std(x)
    x += .3 * noise(N, r, [(100, -16), (350, -2), (900, 0), (2600, -7), (8000, -20)]) * (.8 + .3 * lfo(N, r, 6, .3))
    return room(x, 'camp', .2, loop=True)


@sound('amb.rain', loop=True, sec=21, group='ch1', lufs=-31)
def a_rain(r, i):
    N = S(21)
    x = noise(N, r, [(100, -24), (400, -12), (1200, -5), (3500, 0), (8000, -3), (11800, -8)]) * (.85 + .15 * lfo(N, r, 1.5, .05))
    x += 5 * grains(N, r, 700, 3000, .6, (.0004, .0025), 1.0, wrap=True)
    t = poisson(r, 26.0, N)
    n = len(t)
    x += 2.4 * bubbles(N, r, t, logu(r, 700, 3200, n), .4 * pareto(r, n, 2.2), wrap=True)
    return room(x, 'forest', .2, loop=True)


# ---------- издалека ----------

def far(x, wet=.9, dry=.35, top=2600, kind='deep', tail=.9):
    return room(lp(x, top, 1), kind, wet, tail=tail, dry=dry)


@sound('far.owl', n=4, group='ch1', lufs=-31, far=1)
def owl(r, i):
    """Неясыть: долгое «ху», пауза, короткое «ху» и дрожащее «хуууу»."""
    f = r.uniform(690, 760)
    def hoot(d, pts, trem=0, a=1):
        N = S(d)
        t = T(N)
        p = curve(N, [(u * d, f * k) for u, k in pts])
        e = env(N, [(0, 0), (.06, .6), (d * .4, 1), (d * .75, .8), (d, 0)])
        if trem:
            e = e * (1 - trem * (.5 + .5 * np.sin(TAU * (8.5 + 2 * t / d) * t)) * np.clip(1.5 - 1.7 * t / d, 0, 1))
        ph_ = TAU * np.cumsum(p) / SR
        return a * e * (np.sin(ph_) + .11 * np.sin(2 * ph_) + .05 * np.sin(3 * ph_) + .04 * svf(r.standard_normal(N), p, 12) * 4)
    a = hoot(.75, [(0, .93), (.3, 1.03), (1, .95)])
    parts = [(a, 0, 1)]
    if i != 1:
        parts += [(hoot(.16, [(0, .9), (1, .95)], a=.5), 1.7, 1), (hoot(1.35, [(0, .92), (.35, 1.0), (.7, 1.04), (1, .9)], .75), 2.05, 1)]
    N = S(3.5 if i != 1 else .9)
    return far(place(N, parts), 1.0, .4)


@sound('far.twig', n=5, group='ch1', lufs=-31, far=1)
def twig(r, i):
    N = S(.9)
    x = np.zeros(N)
    at = .01
    for k in range(r.integers(1, 4)):
        g = r.uniform(.4, 1)
        x += g * modal(N, at, logu(r, .75, 1.2) * np.array([420, 830, 1500, 2600]), [.03, .025, .018, .012], [.8, 1, .8, .5], r, .1) + g * .7 * burst(N, at, .003, r, 700, 7000)
        at += r.exponential(.13) + .03
    x += .3 * grains(N, r, 300 * env(N, [(0, 0), (.1, 1), (.5, .2), (.9, 0)]), 2600, .5, (.0005, .002))
    return trim(far(x, 1.0, .5, 3500), -46)


@sound('far.creak', n=4, group='ch1', lufs=-33, far=1)
def creak(r, i):
    N = S(2.8)
    x = wood_creak(N, r, curve(N, [(0, 12), (r.uniform(.8, 1.5), logu(r, 24, 55)), (2.8, 13)]), env(N, [(0, 0), (.5, .5), (1.3, 1), (2.2, .3), (2.8, 0)]), r.uniform(.5, .95), .2)
    return trim(far(x, 1.1, .4, 2200), -46)


@sound('far.gust', n=4, group='ch1', lufs=-32, far=1)
def gusts(r, i):
    """Порыв пробежал по кронам."""
    N = S(5.2)
    c = r.uniform(1.8, 2.8)
    e = np.exp(-((T(N) - c) / 1.05) ** 2) * env(N, [(0, 0), (.6, 1), (4.4, 1), (5.2, 0)])
    x = svf(r.standard_normal(N), 260 + 1100 * e, .7, 'lp') * e
    x += .5 * noise(N, r, [(900, -30), (2600, -4), (4600, 0), (9000, -7), (14000, -24)]) * e ** 1.7 * np.exp(.4 * lfo(N, r, 14, 2))
    x += 1.4 * grains(N, r, 1300 * e ** 2, 3900, .5, (.0004, .002))
    return room(x, 'forest', .3)


@sound('far.thunder', n=3, group='ch3', lufs=-26, far=1)
def thunder(r, i):
    N = S(6)
    e = np.exp(1.5 * lfo(N, r, 3.5, .3)) * env(N, [(0, 0), (.25, 1), (1.4, .6), (3.5, .2), (6, 0)])
    x = noise(N, r, [(22, -12), (45, 0), (90, -3), (220, -13), (700, -30), (3000, -56)]) * e
    return room(x, 'pass', .5)


def chirp(d, pts, r, am=0, h=.08):
    N = S(d)
    p = curve(N, pts)
    q = TAU * np.cumsum(p) / SR
    e = env(N, [(0, 0), (min(.012, d * .2), 1), (d * .7, .8), (d, 0)])
    if am:
        e = e * (1 + .6 * np.sin(TAU * am * T(N))) / 1.6
    return e * (np.sin(q) + h * np.sin(2 * q))


@sound('bird', n=8, group='dawn', lufs=-29, far=1)
def bird(r, i):
    """Первые птицы: синица, дрозд, зарянка, пеночка."""
    N = S(2.6)
    p, at = [], .02
    kind = i % 4
    if kind == 0:
        a, b = r.uniform(4300, 4800), r.uniform(3300, 3700)
        for k in range(r.integers(3, 6)):
            p += [(chirp(.1, [(0, a * 1.04), (.1, a)], r), at, .8), (chirp(.13, [(0, b), (.13, b * .97)], r), at + .13, 1)]
            at += .31
    elif kind == 1:
        for k in range(r.integers(4, 7)):
            d = r.uniform(.1, .32)
            f = r.choice([1480, 1760, 1975, 2217, 2637])
            p.append((chirp(d, [(0, f * r.uniform(.9, 1.1)), (d * .5, f), (d, f * r.uniform(.85, 1.2))], r, h=.14), at, r.uniform(.6, 1)))
            at += d + r.uniform(.03, .14)
        p.append((chirp(.2, [(0, 5200), (.1, 6900), (.2, 4600)], r, 55), at, .3))
    elif kind == 2:
        f = r.uniform(3800, 5200)
        for k in range(r.integers(9, 16)):
            d = r.uniform(.035, .12)
            g = f * np.exp(r.normal(-.04 * k / 4, .16))
            p.append((chirp(d, [(0, g), (d, g * r.uniform(.72, 1.3))], r, r.choice([0, 60, 90])), at, r.uniform(.4, 1)))
            at += d + r.uniform(.01, .05)
    else:
        for k in range(r.integers(5, 9)):
            f = [3700, 4500][k % 2] * r.uniform(.98, 1.02)
            p.append((chirp(.11, [(0, f * 1.5), (.03, f * 1.05), (.11, f)], r), at, r.uniform(.7, 1)))
            at += .23
    return trim(room(place(N, p), 'forest', .55, tail=.6, dry=.7), -46)


# ---------- вода и мир крупно ----------

@sound('water.splash', n=4, group='ch3', lufs=-23)
def splash(r, i):
    N = S(1.5)
    e = env(N, [(0, 0), (.012, 1), (.12, .5), (.5, .14), (1.5, 0)])
    x = svf(r.standard_normal(N), curve(N, [(0, 900), (.05, 2600), (.4, 1400), (1.5, 800)]), .6) * e + .8 * thud(N, .005, 82, .05, r)
    n = 46
    x += .55 * bubbles(N, r, .03 + r.exponential(.26, n), logu(r, 380, 3200, n), .5 * pareto(r, n, 2.2))
    return room(x, 'swamp', .2, tail=.2)


@sound('water.drip', n=5, group='ch2', lufs=-33, far=1)
def drip(r, i):
    N = S(.35)
    x = bubbles(N, r, np.array([.01, .01 + r.uniform(.03, .08)]), logu(r, 800, 1900, 2), np.array([1, .35]), rise=(1.15, 1.5))
    x += .15 * burst(N, .006, .003, r, 2000, 9000)
    return trim(room(x, 'deep', .5, tail=.6), -46)
