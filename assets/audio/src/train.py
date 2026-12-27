"""Поезд. Физика: удар оси о стык, выхлоп цилиндра, качение, кузов. Ритм собирает движок по скорости,
здесь только отдельные удары и ровные слои. out — снаружи, in — через пол вагона."""
from dsp import *
from reg import sound


def rail_hit(N, at, r, hard=1.0):
    """Колесо провалилось в стык: рельс, колесо, накладки, щебень."""
    b = r.uniform(.94, 1.06)
    x = modal(N, at, b * np.array([285, 610, 980, 1430, 2050, 2880, 4100]), [.09, .1, .085, .06, .045, .03, .02], [.8, 1, .8, .7, .5, .35, .2], r, .05)
    x += .9 * modal(N, at + r.uniform(.001, .003), b * np.array([505, 1210, 1890, 3300]), [.13, .1, .07, .04], [.5, .6, .4, .25], r, .03)
    x += .9 * burst(N, at, .005, r, 600, 7500, .0002)
    x += 1.2 * thud(N, at, 74, .035, r, 1.6, .001)
    x += .35 * burst(N, at + .004, .03, r, 250, 2600, .002)
    return hard * x


@sound('train.joint', group='train', ref=6, n=8, lufs=-22)
def joint(r, i):
    N = S(.34)
    x = rail_hit(N, .003, r)
    if r.random() < .6:
        x += rail_hit(N, .003 + r.uniform(.012, .024), r, .35)
    return trim(room(np.tanh(x * .8), 'forest', .12, tail=.12), -48)


@sound('train.joint.in', group='train', ref=6, n=8, lufs=-21)
def joint_in(r, i):
    """Тот же удар из вагона: тележка, рессора, пол, доски, тронутое стекло."""
    N = S(.5)
    b = r.uniform(.93, 1.07)
    x = 1.7 * thud(N, .004, 58, .055, r, 1.7, .003)
    x += modal(N, .004, b * np.array([92, 137, 208, 296, 415, 640]), [.17, .15, .12, .1, .07, .05], [1, .9, .75, .5, .35, .2], r, .05, attack=.0015)
    x += .16 * lp(rail_hit(N, .003, r), 1700, 2)
    x += .5 * lp(burst(N, .006, .02, r, 160, 900, .002), 900, 1)
    for k in range(r.integers(1, 4)):
        x += .07 * modal(N, .012 + r.exponential(.03), logu(r, .85, 1.2) * np.array([1750, 2900, 4300]), [.03, .025, .015], [1, .7, .4], r, .06)
    return trim(room(x, 'box', .45, tail=.1), -46)


@sound('train.switch', group='train', ref=6, n=3, lufs=-18)
def switch(r, i):
    """Стрелка: крестовина и перья, лязг пачкой под одной тележкой."""
    N = S(1.0)
    x = np.zeros(N)
    at = .005
    for k in range(5):
        x += rail_hit(N, at, r, r.uniform(.5, 1.1))
        at += r.uniform(.05, .12)
    e = env(N, [(0, 0), (.06, 1), (.4, .7), (1.0, 0)])
    x += .5 * resonate(stick_slip(N, r, 340 + 80 * lfo(N, r, 6), .3) * e, [1180, 1960, 3150, 4700], [.05, .05, .04, .02], [1, .8, .6, .3])
    return trim(room(np.tanh(x * .7), 'forest', .2, tail=.2), -48)


@sound('train.roll', group='train', ref=6, loop=True, sec=13, lufs=-26, rate=32000)
def roll(r, i):
    """Качение: сталь по стали. Движок меняет громкость и высоту от скорости."""
    N = S(13)
    a = np.exp(.28 * lfo(N, r, 9, .3, .7))
    x = noise(N, r, [(40, -20), (90, -4), (210, 0), (480, -2), (900, -5), (1800, -9), (3600, -16), (8000, -30), (14000, -46)]) * a
    # колесо поёт на своих частотах, каждое чуть по-своему
    for f, g in ((415, .5), (672, .7), (1105, .55), (1730, .3), (2480, .16)):
        x += g * svf_loop(noise(N, r), f * np.exp(.004 * lfo(N, r, 2)), 32) * np.exp(.5 * lfo(N, r, 3, .2)) * 2.2
    # окружность колеса неровная: слабое биение
    t = T(N)
    x *= 1 + .16 * np.sin(TAU * round(3.2 * 13) / 13 * t) + .1 * np.sin(TAU * round(4.7 * 13) / 13 * t + 1)
    x += .7 * grains(N, r, 260, 2600, .6, (.0004, .002), 1.0, wrap=True)
    return room(x, 'forest', .12, loop=True)


@sound('train.roll.in', group='train', ref=6, loop=True, sec=17, lufs=-25)
def roll_in(r, i):
    """Гул под полом вагона."""
    N = S(17)
    a = np.exp(.32 * lfo(N, r, 5, .15, .9))
    x = noise(N, r, [(26, -16), (45, -3), (82, 0), (140, -3), (260, -10), (520, -19), (1200, -31), (4000, -52)]) * a
    for f, g in ((61, .9), (97, .8), (148, .5), (223, .3)):
        x += g * svf_loop(noise(N, r), f, 14) * np.exp(.5 * lfo(N, r, 2, .1)) * 2
    x += .16 * noise(N, r, [(300, -20), (900, 0), (2400, -8), (7000, -28)]) * np.exp(.5 * lfo(N, r, 3, .2))
    return room(x, 'box', .4, loop=True)


@sound('train.bridge', group='train', ref=6, loop=True, sec=11, lufs=-23)
def bridge(r, i):
    """Мост: балки подхватывают гул, пустота под ногами."""
    N = S(11)
    x = noise(N, r, [(30, -12), (55, 0), (120, -2), (260, -7), (700, -14), (2200, -26), (8000, -48)]) * np.exp(.4 * lfo(N, r, 7, .3))
    for f, g in ((73, 1), (118, .9), (187, .7), (311, .5), (508, .3), (840, .18)):
        x += g * svf_loop(noise(N, r), f, 38) * np.exp(.7 * lfo(N, r, 4, .3)) * 3
    return room(x, 'deep', .5, loop=True)


# ---------- паровоз ----------

@sound('loco.chuff', group='train', ref=6, n=8, lufs=-18)
def chuff(r, i):
    """Выхлоп: отсечка пара рвётся в трубу. Четыре такта оборота слегка разные (i % 4), как у живой машины."""
    k = i % 4
    N = S(.42)
    d = [.075, .066, .082, .07][k] * r.uniform(.92, 1.08)
    p = [1.0, .93, 1.06, .97][k]
    e = hit(N, .004, d, .006) + .3 * hit(N, .03, d * 2.2, .02)
    x = 1.2 * svf(r.standard_normal(N), curve(N, [(0, 760 * p), (.05, 430 * p), (.2, 270 * p), (.42, 210)]), 1.5) * e
    x += .9 * svf(r.standard_normal(N), 172 * p, 3.2) * e
    x += .34 * noise(N, r, [(500, -16), (1300, 0), (3200, -5), (7000, -13), (14000, -30)]) * hit(N, .003, d * .75, .004)
    x += .8 * thud(N, .003, 86 * p, .04, r, 1.5, .004)
    x *= 1 + .35 * lfo(N, r, 90, 20, .3)
    return trim(room(np.tanh(1.3 * unit(x)), 'forest', .3, tail=.45), -44)


@sound('loco.drift', group='train', ref=6, loop=True, sec=6, lufs=-28, rate=32000)
def drift(r, i):
    """Без пара: клапаны, шатуны, масло. Такт привязан к обороту, движок крутит rate."""
    L, n = 6, 12
    c = Ring(L)
    for k in range(n * 2):
        at = k * L / (n * 2)
        M = S(.3)
        y = .8 * modal(M, .004, r.uniform(.96, 1.04) * np.array([240, 520, 1130, 1840, 2900]) * (1 if k % 2 else .86), [.05, .05, .035, .025, .015], [.8, 1, .7, .5, .3], r, .05)
        y += .5 * thud(M, .004, 88, .03, r) + .3 * burst(M, .004, .006, r, 700, 5000)
        c.add(y, at + r.normal(0, .004), r.uniform(.7, 1))
    N = c.N
    x = c.x / np.std(c.x) + .5 * noise(N, r, [(200, -18), (700, 0), (2500, -6), (8000, -22)]) * np.exp(.3 * lfo(N, r, 4))
    return room(x, 'forest', .15, loop=True)


@sound('steam.idle', group='train', ref=6, loop=True, sec=15, lufs=-29, rate=32000)
def steam_idle(r, i):
    """Стоит под паром: сифон тянет, пар подтекает, вода под давлением звенит."""
    N = S(15)
    x = noise(N, r, [(200, -34), (900, -14), (2600, -3), (5200, 0), (9500, -4), (15000, -14)]) * np.exp(.22 * lfo(N, r, 3, .1))
    x += .55 * noise(N, r, [(60, -14), (130, 0), (300, -5), (800, -14), (2500, -30)]) * np.exp(.35 * lfo(N, r, 6, .3))
    x += .3 * svf_loop(noise(N, r), 1650 * np.exp(.02 * lfo(N, r, 1)), 22) * np.exp(.6 * lfo(N, r, 1.4, .1)) * 2
    t = poisson(r, 7 * np.exp(lfo(N, r, .6, .05)), N)
    x += .5 * bubbles(N, r, t, logu(r, 260, 900, len(t)), .5 * pareto(r, len(t), 2.2), wrap=True)
    return room(x, 'forest', .15, loop=True)


@sound('steam.burst', group='train', ref=6, n=4, lufs=-19)
def steam_burst(r, i):
    """Продувка цилиндров: струя бьёт в щебень."""
    d = r.uniform(1.1, 1.9)
    N = S(d)
    e = env(N, [(0, 0), (.02, 1), (d * .35, .8), (d * .7, .3), (d, 0)])
    x = noise(N, r, [(180, -26), (700, -9), (2200, 0), (5500, -1), (11000, -7), (17000, -20)]) * e * (1 + .25 * lfo(N, r, 50, 8, .3))
    x += .6 * svf(r.standard_normal(N), curve(N, [(0, 900), (.1, 1500), (d, 700)]), 2) * e
    x += .5 * grains(N, r, 700 * e, 2800, .6, (.0006, .003), 1.0)
    return room(x, 'forest', .3, tail=.5)


@sound('steam.injector', group='train', ref=6, n=2, lufs=-24)
def injector(r, i):
    """Инжектор: захлебнулся, схватил, запел."""
    N = S(4.2)
    g = env(N, [(0, 0), (.1, .8), (.5, .5), (.7, 1), (3.5, .9), (4.2, 0)])
    f = curve(N, [(0, 900), (.35, 1500), (.55, 1050), (.8, 2150), (3.4, 2230), (4.2, 1300)])
    x = noise(N, r, [(300, -20), (1500, -4), (4200, 0), (9000, -6), (15000, -20)]) * g
    x += 2.6 * svf(r.standard_normal(N), f, 28) * g + 1.2 * svf(r.standard_normal(N), f * 1.98, 28) * g
    t = poisson(r, env(N, [(0, 60), (.6, 50), (.9, 14), (3.4, 14), (3.6, 60), (4.2, 5)]), N)
    x += .8 * bubbles(N, r, t, logu(r, 250, 1500, len(t)), .5 * pareto(r, len(t), 2.2))
    return room(x, 'camp', .3, tail=.3)


@sound('loco.whistle', group='train', ref=6, n=3, lufs=-13)
def whistle(r, i):
    """Гудок узкоколейки: три колокола аккордом, пар рвётся раньше тона, эхо по горам."""
    d = [1.9, .7, 3.2][i]
    N = S(d + .25)
    t = T(N)
    p = env(N, [(0, 0), (.05, .5), (.16, 1), (d - .12, .97), (d + .12, 0), (d + .25, 0)])
    x = np.zeros(N)
    for f, a in ((466.2, 1), (554.4, .85), (698.5, .7)):
        w = f * (.93 + .07 * np.clip(p, 0, 1) ** .7) * np.exp(.0022 * lfo(N, r, 7, .5))
        q = TAU * np.cumsum(w) / SR
        for m, b in ((1, 1), (2, .22), (3, .3), (4, .07), (5, .1), (7, .03)):
            x += a * b * np.sin(m * q + r.uniform(0, 6)) * p ** (1 + .25 * m)
        x += a * 1.3 * svf(r.standard_normal(N), w, 30) * p
    x += .8 * noise(N, r, [(500, -20), (1700, -3), (4000, 0), (9000, -8), (15000, -24)]) * env(N, [(0, 0), (.02, 1), (.2, .45), (d, .4), (d + .2, 0), (d + .25, 0)])
    return room(np.tanh(x * .55), 'pass', .5, tail=1.6)


@sound('train.brake', group='train', ref=6, loop=True, sec=6, lufs=-22, rate=32000)
def brake(r, i):
    """Чугунная колодка по бандажу: визг из нескольких тонов, который бродит, и шорох металла."""
    N = S(6)
    x = np.zeros(N)
    for f, a in ((1240, .5), (1873, .8), (2655, 1), (3410, .55), (4790, .3)):
        w = f * np.exp(.006 * lfo(N, r, 6, .3) + .009 * lfo(N, r, .8, .05))
        k = np.round(np.sum(w) / SR)
        q = TAU * (np.cumsum(w) / SR) * k / (np.sum(w) / SR)
        g = np.clip(.45 + .8 * lfo(N, r, 2.6, .1), 0, 2) ** 1.7
        x += 2.2 * a * (np.sin(q) + .3 * np.sin(2 * q + .4)) * g * (1 + .4 * lfo(N, r, 70, 15, .3))
    x += .9 * noise(N, r, [(150, -14), (420, 0), (1400, -4), (4000, -8), (11000, -22)]) * np.exp(.4 * lfo(N, r, 18, 1))
    return room(x, 'forest', .25, loop=True)


@sound('train.flange', group='train', ref=6, n=4, lufs=-24)
def flange(r, i):
    """Реборда в кривой: сухой стон рельса."""
    N = S(2.4)
    e = env(N, [(0, 0), (.5, .7), (1.2, 1), (1.8, .5), (2.4, 0)])
    f = r.uniform(780, 1350)
    w = curve(N, [(0, f), (1.1, f * r.uniform(1.02, 1.1)), (2.4, f * .96)]) * np.exp(.004 * lfo(N, r, 12, 1))
    q = TAU * np.cumsum(w) / SR
    x = sum(a * np.sin(m * q) for m, a in ((1, 1), (2.01, .35), (2.98, .25), (4.2, .12))) * e * np.clip(.6 + .8 * lfo(N, r, 9, .6), 0, 2)
    x += .8 * resonate(stick_slip(N, r, w / 9, .3) * e, [f, f * 1.7, f * 2.6], [.05, .04, .03], [1, .7, .5])
    return room(x, 'forest', .4, tail=.5)


@sound('train.couple', group='train', ref=6, n=4, lufs=-16)
def couple(r, i):
    """Рывок состава: зазоры в сцепке выбираются один за другим."""
    N = S(1.7)
    x = np.zeros(N)
    at, g = .01, 1.0
    for k in range(3):
        b = r.uniform(.85, 1.15)
        x += g * modal(N, at, b * np.array([118, 196, 342, 560, 905, 1480, 2350]), [.34, .3, .26, .2, .14, .09, .05], [1, 1, .9, .7, .55, .35, .2], r, .06)
        x += g * (1.6 * thud(N, at, 48, .08, r, 1.8, .002) + .8 * burst(N, at, .012, r, 300, 6000, .0003))
        for a in at + r.exponential(.06, 5):
            x += .2 * g * modal(N, a, logu(r, .8, 1.5) * np.array([820, 1530, 2650]), [.1, .08, .05], [1, .8, .5], r, .08)
        at += r.uniform(.2, .34)
        g *= .72
    return trim(room(np.tanh(x * .7), 'forest', .3, tail=.6), -50)


# ---------- остановились: металл остывает ----------

@sound('metal.tick', group='train', ref=6, n=8, lufs=-33)
def tick(r, i):
    """Котёл и печные трубы остывают: сухие щелчки, у каждого своё железо."""
    N = S(.5)
    b = logu(r, .7, 1.7)
    x = np.zeros(N)
    at = .003
    for k in range(r.integers(1, 3)):
        x += .6 ** k * modal(N, at, b * np.array([870, 1540, 2620, 3980, 5900]), [.12, .1, .07, .045, .025], [.5, 1, .8, .5, .3], r, .06)
        x += .5 * .6 ** k * burst(N, at, .0015, r, 1500, 11000, .00005)
        at += r.uniform(.03, .16)
    return trim(room(x, 'camp', .3, tail=.15), -50)


@sound('metal.settle', group='train', ref=6, n=4, lufs=-28)
def settle(r, i):
    """Рама осела: низкий вздох железа."""
    N = S(1.9)
    e = env(N, [(0, 0), (.3, .7), (.8, 1), (1.4, .4), (1.9, 0)])
    s = stick_slip(N, r, curve(N, [(0, 22), (.7, logu(r, 40, 85)), (1.9, 18)]), .22) * e
    x = unit(resonate(s, np.array([96, 173, 318, 540, 905, 1560]) * r.uniform(.85, 1.2), [.16, .14, .11, .09, .06, .04], [1, 1, .8, .55, .35, .2]))
    return trim(room(x, 'forest', .4, tail=.6), -48)
