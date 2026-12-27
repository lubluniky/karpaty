"""Огонь, шаги, работа, бой, интерфейс."""
from dsp import *
from reg import sound

# ---------- огонь ----------

BURN = [(20, -60), (42, -7), (85, 0), (170, -4), (330, -15), (900, -32), (4000, -60)]


def flame(N, r, wrap=True, wild=1.0):
    """Пламя: низкое трепетание, дыхание в середине, немного воздуха."""
    f1 = np.clip(.62 + .5 * lfo(N, r, 11, .25, 1.0) * wild, .05, None) ** 1.6
    f2 = np.clip(.5 + .5 * lfo(N, r, 6, .15, 1.3) * wild, .02, None) ** 2
    x = noise(N, r, BURN) * f1
    x += .2 * noise(N, r, [(140, -40), (420, -5), (900, 0), (2300, -9), (6000, -24), (12000, -44)]) * f2
    x += .035 * noise(N, r, [(1800, -44), (4800, -5), (8500, 0), (14000, -12)]) * np.clip(f2 * f1, 0, 3)
    return x


@sound('fire.burn', loop=True, lufs=-27, sec=17, rate=32000)
def fire_burn(r, i):
    N = S(17)
    x = flame(N, r) * .5
    d = 9 * np.exp(1.5 * lfo(N, r, 1.6, .05, 1.0))
    c = crackle(N, r, d, wrap=True)
    x += 1.15 * c / np.std(c) * np.std(x) * .8
    return room(x, 'camp', .22, loop=True)


@sound('fire.big', loop=True, lufs=-23, sec=13, rate=32000)
def fire_big(r, i):
    N = S(13)
    x = flame(N, r, wild=1.25) * .9
    x += .3 * noise(N, r, [(60, -20), (200, 0), (500, -6), (1500, -20), (5000, -40)]) * np.clip(.6 + .6 * lfo(N, r, 7, .5), 0, 3) ** 2
    c = crackle(N, r, 16 * np.exp(1.2 * lfo(N, r, 2, .1)), wrap=True)
    x += .8 * c / np.std(c) * np.std(x) * .7
    return room(x, 'camp', .22, loop=True)


@sound('fire.crackle', n=8, lufs=-29)
def fire_crackle(r, i):
    N = S(.55)
    c = crackle(N, r, env(N, [(0, 0), (.02, 60), (.1, 26), (.3, 7), (.55, 0)]), big=.3, a=1.4)
    k = .015
    rings(c, [k] * 5, logu(r, 420, 2600, 5), logu(r, .003, .011, 5), r.uniform(.4, 1.4, 5), r)
    return room(c, 'camp', .3, tail=.2)


@sound('fire.ignite', n=3, lufs=-20)
def fire_ignite(r, i):
    N = S(2.2)
    e = env(N, [(0, 0), (.09, .25), (.28, 1), (.55, .55), (1.3, .3), (2.2, 0)])
    x = flame(N, r) * e * 1.1
    x += .8 * svf(r.standard_normal(N), curve(N, [(0, 240), (.3, 1250), (.8, 520), (2.2, 300)]), .9) * env(N, [(0, 0), (.24, 1), (.5, .28), (1.2, .05), (2.2, 0)])
    x += 1.5 * thud(N, .13, 62, .13, r, 1.5, .03)
    x += .55 * crackle(N, r, env(N, [(0, 40), (.3, 20), (.6, 60), (1.4, 14), (2.2, 2)]))
    return room(x, 'camp', .25, tail=.3)


@sound('fire.feed', n=4, lufs=-22)
def fire_feed(r, i):
    N = S(1.7)
    x = np.zeros(N)
    for k in range(r.integers(2, 4)):
        at = .02 + k * r.uniform(.09, .17)
        b = r.uniform(170, 250)
        x += modal(N, at, b * np.array([1, 2.2, 3.7, 5.6, 8.3]), [.13, .1, .07, .05, .03], [1, .8, .5, .4, .25], r, .06) * .7 ** k
        x += .5 * thud(N, at, 92, .03, r) * .7 ** k
        x += .5 * burst(N, at, .012, r, 700, 5200) * .7 ** k
    x += .6 * crackle(N, r, env(N, [(0, 0), (.12, 10), (.25, 95), (.7, 35), (1.7, 3)]))
    x += .16 * flame(N, r) * env(N, [(0, 0), (.2, .1), (.55, 1), (1.1, .5), (1.7, 0)])
    x += .1 * noise(N, r, [(2500, -30), (6000, 0), (12000, -6)]) * env(N, [(0, 0), (.22, .1), (.36, 1), (.9, .1), (1.7, 0)])
    return room(x, 'camp', .25, tail=.25)


@sound('fire.die', n=2, lufs=-26)
def fire_die(r, i):
    N = S(3.4)
    x = flame(N, r) * env(N, [(0, 0), (.1, .9), (.7, .6), (1.7, .16), (3.4, 0)]) * np.clip(1 + lfo(N, r, 5, .5), .1, 2)
    x += .5 * crackle(N, r, env(N, [(0, 14), (1, 9), (2.4, 4), (3.4, .5)]))
    x += .22 * noise(N, r, [(1500, -30), (4500, 0), (9000, -5), (14000, -20)]) * env(N, [(0, 0), (.6, .35), (1.2, 1), (3.4, 0)], 1.5) * (.7 + .3 * lfo(N, r, 14, 2))
    return room(x, 'camp', .3, tail=.3)


@sound('fire.hiss', n=4, lufs=-22)
def fire_hiss(r, i):
    d = r.uniform(1.3, 2.2)
    N = S(d)
    e = env(N, [(0, 0), (.025, 1), (.2, .8), (d * .5, .35), (d, 0)], 1.4)
    rough = np.exp(.8 * lfo(N, r, 38, 3, .4))
    x = svf(r.standard_normal(N), curve(N, [(0, 7600), (.3, 6000), (d, 3200)]), .6) * e * rough
    x += .5 * svf(r.standard_normal(N), curve(N, [(0, 2600), (d, 1100)]), .7) * e ** 1.6 * rough
    t = poisson(r, 70 * e, N)
    b = bubbles(N, r, t, logu(r, 380, 1900, len(t)), r.uniform(.1, .5, len(t)))
    x += .5 * b + .35 * crackle(N, r, 40 * e ** 2)
    x += .7 * thud(N, .01, 95, .04, r)
    return room(x, 'camp', .25, tail=.25)


# ---------- шаги ----------

def gait(N, k=1.0, heel=1.0, toe=.7, gap=.13):
    """Пятка и носок: две волны давления."""
    a = env(N, [(0, 0), (.007, heel), (.05 * k, heel * .32), (.1 * k, .1), (gap * k, toe), (gap * k + .05 * k, toe * .4), (gap * k + .16 * k, 0)])
    return a


def steps(id, n, group, lufs, fn):
    @sound('step.' + id, n=n, group=group, lufs=lufs)
    def walk(r, i, fn=fn):
        return trim(fn(r, 1.0, r.uniform(.8, 1.15), r.uniform(.11, .15)))

    @sound('run.' + id, n=n, group=group, lufs=lufs + 3.5)
    def run(r, i, fn=fn):
        return trim(fn(r, .72, r.uniform(1.3, 1.6), r.uniform(.085, .11)))


def grass(r, k, h, gap):
    N = S(.42)
    g = gait(N, k, h, .75, gap)
    x = .55 * h * thud(N, .004, 74, .02, r, 1.8, .003)
    x += .9 * grains(N, r, 1500 * g, 4300, .5, (.0004, .0022), .8)
    x += .28 * noise(N, r, [(500, -30), (1800, -6), (4200, 0), (8000, -8), (14000, -26)]) * g ** 1.3 * np.exp(.7 * lfo(N, r, 130, 20, .3))
    return room(x, 'camp', .1)


def leaves(r, k, h, gap):
    N = S(.5)
    g = gait(N, k, h, .95, gap)
    x = .5 * h * thud(N, .004, 80, .018, r)
    x += 1.0 * grains(N, r, 900 * g ** 1.2, 3300, .62, (.0004, .002), 1.25)
    for _ in range(r.integers(4, 8)):
        at = abs(r.normal(.05, .07)) * k + r.choice([0, gap * k])
        x += r.uniform(.2, .7) * rings(np.zeros(N), at + np.cumsum(r.exponential(.004, 6)), logu(r, 1100, 6500, 6), logu(r, .0008, .004, 6), r.uniform(.2, .9, 6), r)
    x += .2 * noise(N, r, [(700, -30), (2600, 0), (6000, -3), (12000, -16)]) * g * np.exp(1.1 * lfo(N, r, 170, 25, .2))
    return room(x, 'camp', .1)


def snow(r, k, h, gap):
    N = S(.52)
    g = env(N, [(0, 0), (.02, .6 * h), (.075 * k, 1), (.13 * k, .55), ((gap + .04) * k, .9), (.27 * k, .4), (.4 * k, 0)])
    rate = curve(N, [(0, 150), (.1 * k, 260), (.22 * k, 340), (.5, 190)]) * r.uniform(.85, 1.2)
    sq = stick_slip(N, r, rate, .22) * g
    f = np.array([620, 940, 1450, 2150, 3100]) * r.uniform(.9, 1.12)
    x = .5 * unit(resonate(sq, f, [.012, .01, .008, .006, .004], [1, .9, .8, .5, .3]))
    x += .55 * unit(grains(N, r, 4200 * g, 2300, .6, (.0006, .003), .9))
    x += .16 * noise(N, r, [(120, -20), (330, 0), (900, -7), (3000, -10), (9000, -20)]) * g
    x += .3 * h * thud(N, .01, 68, .028, r, 1.4, .008)
    return room(x, 'camp', .06)


def swamp(r, k, h, gap):
    N = S(.62)
    x = .8 * h * thud(N, .006, 66, .035, r, 1.6, .006)
    x += .55 * burst(N, .005, .03, r, 260, 2200, .003)
    a, e = gap * k + .02, (gap + .2) * k + .03
    s = svf(r.standard_normal(N), curve(N, [(0, 420), (a, 300), ((a + e) / 2, 820 * r.uniform(.8, 1.2)), (e, 1500), (.62, 900)]), 4.5)
    x += 1.5 * s * env(N, [(0, 0), (a, .06), (a + .04, .7), (e - .03, 1), (e, .12), (e + .1, 0)]) * np.exp(1.1 * lfo(N, r, 60, 12, .3))
    m = r.integers(6, 13)
    x += .55 * bubbles(N, r, np.sort(r.uniform(.05, e + .16, m)), logu(r, 320, 1500, m), r.uniform(.15, .8, m))
    x += .25 * grains(N, r, 380 * gait(N, k, h, 1, gap), 1500, .7, (.001, .004), .9)
    return room(x, 'camp', .12)


def stone(r, k, h, gap):
    N = S(.36)
    x = np.zeros(N)
    for at, a in ((.003, h), (gap * k, .5)):
        x += a * modal(N, at, [310, 720, 1450, 2300, 3700, 5200], [.035, .03, .026, .02, .016, .012], [.5, .8, .9, .7, .5, .3], r, .1)
        x += a * .6 * burst(N, at, .006, r, 900, 9000)
    x += .5 * h * thud(N, .003, 105, .014, r)
    x += .5 * grains(N, r, 420 * gait(N, k, h, .9, gap), 4800, .45, (.0004, .0016), 1.0)
    return room(x, 'camp', .22, tail=.1)


def wood(r, k, h, gap):
    N = S(.55)
    b = r.uniform(84, 104)
    x = np.zeros(N)
    for at, a in ((.003, h), (gap * k, .55)):
        x += a * modal(N, at, b * np.array([1, 1.9, 2.7, 3.9, 5.3, 7.7, 11.2]), [.2, .17, .14, .11, .085, .06, .04], [1, .9, .7, .6, .45, .3, .2], r, .06)
        x += a * .4 * burst(N, at, .007, r, 500, 5000)
    if r.random() < .45:
        c = stick_slip(N, r, curve(N, [(0, 60), (.3, 105), (.55, 80)]), .12) * env(N, [(0, 0), (.08, 0), (.2, 1), (.38, 0), (.55, 0)])
        x += .25 * unit(resonate(c, [430, 790, 1320, 2100], [.03, .025, .02, .012], [1, .8, .6, .3]))
    return room(x, 'box', .3, tail=.08)


steps('grass', 6, 'core', -31, grass)
steps('leaves', 6, 'core', -30, leaves)
steps('stone', 5, 'core', -31, stone)
steps('wood', 5, 'core', -30, wood)
steps('swamp', 6, 'ch3', -29, swamp)
steps('snow', 6, 'ch4', -29, snow)


@sound('gear.cloth', n=5, lufs=-35)
def cloth(r, i):
    N = S(.42)
    e = env(N, [(0, 0), (r.uniform(.03, .08), 1), (.14, .25), (r.uniform(.17, .24), .7), (.42, 0)])
    x = noise(N, r, [(200, -20), (700, 0), (2200, -3), (5200, -12), (11000, -30)]) * e * np.exp(.9 * lfo(N, r, 75, 8, .5))
    return x + .15 * unit(grains(N, r, 350 * e, 2600, .5, (.0004, .0015)))


@sound('gear.lantern', n=6, lufs=-37)
def lantern(r, i):
    N = S(.8)
    x = np.zeros(N)
    b = r.uniform(1900, 2700)
    at = .003
    for k in range(r.integers(2, 5)):
        x += .75 ** k * r.uniform(.6, 1) * modal(N, at, b * np.array([1, 1.51, 2.29, 2.94, 3.83, 4.9]), [.42, .34, .25, .19, .13, .09], [.8, 1, .7, .5, .4, .2], r, .03)
        x += .1 * .75 ** k * modal(N, at, [560, 830], [.09, .07], [1, .7], r, .05)
        at += r.uniform(.045, .15)
    if r.random() < .5:
        q = stick_slip(N, r, curve(N, [(0, 520), (.16, 830), (.8, 700)]), .05) * env(N, [(0, 0), (.05, 1), (.17, 0), (.8, 0)])
        x += .12 * unit(resonate(q, [1650, 2480, 3900], [.02, .02, .01], [1, .7, .4]))
    return trim(tape(x, .7, 9000))


# ---------- работа ----------

def axe(r, power=1.0):
    N = S(.7)
    b = r.uniform(138, 176)
    x = modal(N, .003, b * np.array([1, 2.25, 3.8, 5.7, 8.2, 11.6, 16]), [.17, .15, .11, .075, .05, .035, .025], [1, .95, .75, .55, .42, .3, .2], r, .05)
    x += .8 * thud(N, .003, 98, .03, r, 1.6, .001)
    x += .9 * burst(N, .003, .006, r, 900, 9500, .0002)
    x += .5 * burst(N, .004, .03, r, 500, 4200, .001)
    n = r.integers(12, 26)
    x += .55 * rings(np.zeros(N), .004 + r.exponential(.028, n), logu(r, 1300, 7000, n), logu(r, .0006, .003, n), pareto(r, n), r)
    x += .1 * modal(N, .003, [2950, 4480, 6350], [.11, .08, .05], [1, .7, .5], r, .02)
    return x * power


@sound('chop', n=6, lufs=-19)
def chop(r, i):
    return trim(room(axe(r), 'forest', .2, tail=.5), -52)


@sound('chop.last', n=2, lufs=-18)
def chop_last(r, i):
    x = np.concatenate([axe(r, 1.1), np.zeros(S(.5))])
    N = len(x)
    n = 38
    x += .8 * rings(np.zeros(N), .05 + np.sort(r.beta(1.2, 2.4, n)) * .7, logu(r, 500, 3800, n), logu(r, .0015, .007, n), pareto(r, n, 1.4), r)
    return trim(room(x, 'forest', .22, tail=.6), -52)


def wood_creak(N, r, rate, amp, base=1.0, jitter=.16):
    s = stick_slip(N, r, rate, jitter) * amp
    f = np.array([210, 385, 610, 960, 1480, 2300, 3300]) * base
    return unit(resonate(s, f, [.06, .05, .04, .03, .022, .015, .01], [.7, 1, .9, .75, .55, .35, .2]))


@sound('tree.fall', n=2, lufs=-17)
def tree_fall(r, i):
    N = S(4.6)
    imp = r.uniform(2.55, 2.85)
    x = .5 * wood_creak(N, r, curve(N, [(0, 11), (.9, 24), (1.8, 70), (4.6, 70)]), env(N, [(0, 0), (.15, .5), (1.3, 1), (1.9, .5), (2.2, 0), (4.6, 0)]), r.uniform(.8, 1.0))
    d = env(N, [(0, 3), (1.0, 14), (1.7, 60), (2.1, 14), (imp - .02, 8), (imp + .03, 170), (imp + .4, 40), (4.6, 0)])
    t = poisson(r, d, N)
    n = len(t)
    for _ in range(3):
        rings(x, t, logu(r, 320, 4200, n), logu(r, .001, .008, n), .45 * pareto(r, n, 1.5), r)
    wh = env(N, [(0, 0), (1.5, 0), (imp - .12, 1), (imp + .05, .5), (imp + .3, 0), (4.6, 0)], 1.8)
    x += .8 * svf(r.standard_normal(N), curve(N, [(0, 300), (1.5, 330), (imp, 1500), (4.6, 500)]), .7) * wh
    x += .5 * grains(N, r, 2600 * wh, 3600, .5, (.0005, .002))
    x += 2.4 * thud(N, imp, 43, .15, r, 1.9, .006)
    x += 1.3 * modal(N, imp, [68, 112, 176, 251, 382, 560], [.5, .42, .33, .25, .18, .12], [1, .9, .7, .5, .35, .25], r, .06)
    x += 1.6 * burst(N, imp, .11, r, 90, 1100, .004)
    x += .9 * thud(N, imp + .34, 55, .08, r) + .5 * burst(N, imp + .34, .06, r, 200, 1800, .004)
    x += .9 * grains(N, r, 2300 * env(N, [(0, 0), (imp, 0), (imp + .06, 1), (imp + .5, .32), (4.6, 0)]), 3400, .55, (.0005, .0025), 1.0)
    return room(x, 'forest', .3, tail=.6)


@sound('stone.hit', n=6, lufs=-20)
def stone_hit(r, i):
    N = S(.75)
    b = r.uniform(2150, 2650)
    x = .55 * modal(N, .003, b * np.array([1, 1.42, 2.06, 2.73, 3.9]), [.2, .16, .12, .08, .05], [1, .8, .7, .5, .3], r, .025)
    x += modal(N, .003, [390, 760, 1240, 1900, 3050], [.05, .045, .04, .03, .02], [.8, 1, .9, .6, .4], r, .08)
    x += 1.1 * burst(N, .003, .007, r, 1200, 12000, .0001)
    x += .6 * thud(N, .003, 128, .016, r)
    n = r.integers(16, 36)
    at = .03 + r.exponential(.13, n)
    x += .6 * rings(np.zeros(N), at, logu(r, 1100, 6500, n), logu(r, .0008, .0035, n), pareto(r, n) * np.exp(-at * 5), r)
    return trim(room(x, 'forest', .16, tail=.4), -52)


@sound('stone.break', n=3, lufs=-19)
def stone_break(r, i):
    N = S(1.6)
    x = 1.3 * thud(N, .004, 82, .05, r) + burst(N, .004, .03, r, 300, 9000, .0005)
    n = 26
    at = .004 + np.sort(r.exponential(.24, n))
    for a in at:
        s = np.exp(-a * 1.7) * r.uniform(.3, 1)
        x += s * modal(N, a, logu(r, .8, 1.5) * np.array([330, 690, 1180, 2100, 3600]), [.05, .04, .03, .022, .015], [.7, 1, .8, .6, .4], r, .12)
    x += .8 * grains(N, r, 1500 * env(N, [(0, 0), (.02, 1), (.4, .5), (1.6, 0)]), 3600, .6, (.0005, .003), 1.0)
    return room(x, 'forest', .2, tail=.4)


@sound('gather.berry', n=5, lufs=-28)
def berry(r, i):
    N = S(.5)
    at = r.uniform(.1, .15)
    e = env(N, [(0, 0), (.04, .7), (at, .5), (at + .03, 1), (at + .14, .2), (.5, 0)])
    x = .5 * grains(N, r, 700 * e, 3900, .5, (.0004, .0018), .9)
    x += .09 * noise(N, r, [(900, -20), (3200, 0), (7000, -6), (13000, -24)]) * e * np.exp(.8 * lfo(N, r, 90, 10, .3))
    x += .9 * rings(np.zeros(N), [at], [r.uniform(520, 760)], [.011], [1.0], r, glide=1.7, attack=.0006)
    x += .3 * rings(np.zeros(N), [at + .001] * 3, logu(r, 1500, 3600, 3), [.002] * 3, [.7] * 3, r)
    return trim(room(x, 'camp', .1))


@sound('gather.branch', n=5, lufs=-25)
def branch(r, i):
    N = S(.6)
    x = np.zeros(N)
    at = .05
    for k in range(r.integers(1, 4)):
        g = r.uniform(.5, 1)
        x += g * modal(N, at, logu(r, .8, 1.25) * np.array([640, 1180, 1950, 3100, 4700]), [.028, .024, .018, .013, .009], [.6, 1, .9, .7, .4], r, .1)
        x += g * .8 * burst(N, at, .003, r, 1200, 10000, .0001)
        at += r.exponential(.05) + .015
    e = env(N, [(0, 0), (.04, .8), (.16, .5), (.3, .9), (.6, 0)])
    x += .5 * grains(N, r, 600 * e, 3100, .6, (.0005, .002), 1.0)
    x += .05 * noise(N, r, [(500, -20), (2200, 0), (6000, -6), (12000, -24)]) * e
    return trim(room(x, 'camp', .14))


@sound('build', n=5, lufs=-21)
def build(r, i):
    N = S(1.15)
    b = r.uniform(235, 300)
    x = np.zeros(N)
    at = .02
    k = 3 if r.random() < .6 else 2
    for j in range(k):
        g = [.75, .9, 1.1][j] * r.uniform(.9, 1.1)
        p = 1 + .05 * j
        x += g * modal(N, at, p * b * np.array([1, 1.83, 2.9, 4.4, 6.6, 9.4]), [.13, .11, .085, .06, .042, .03], [1, 1, .8, .6, .45, .3], r, .025)
        x += g * .7 * thud(N, at, 92, .024, r) + g * .7 * burst(N, at, .005, r, 1000, 8500, .0002)
        at += r.uniform(.21, .27)
    x += .16 * wood_creak(N, r, 48 + 25 * lfo(N, r, 3), env(N, [(0, 0), (at - .15, 0), (at, 1), (at + .25, 0), (1.15, 0)]), 1.25)
    return trim(room(x, 'forest', .16, tail=.3), -52)


@sound('build.place', n=4, lufs=-22)
def build_place(r, i):
    N = S(.8)
    x = 1.1 * thud(N, .01, 68, .06, r, 1.5, .004)
    for at, g in ((.01, 1), (r.uniform(.07, .12), .5), (r.uniform(.17, .22), .25)):
        x += g * modal(N, at, r.uniform(.9, 1.1) * np.array([128, 226, 371, 580, 890, 1340]), [.17, .14, .1, .08, .05, .035], [1, .9, .7, .5, .35, .25], r, .05)
        x += g * .3 * burst(N, at, .012, r, 300, 3600, .001)
    x += .4 * grains(N, r, 700 * env(N, [(0, 0), (.02, 1), (.2, .3), (.8, 0)]), 2700, .6, (.0005, .002))
    return trim(room(x, 'forest', .14, tail=.25), -50)


@sound('wall.hit', n=5, lufs=-18)
def wall_hit(r, i):
    N = S(1.0)
    x = 1.7 * thud(N, .004, 56, .075, r, 1.8, .003)
    x += modal(N, .004, r.uniform(.92, 1.08) * np.array([88, 141, 214, 333, 520, 790, 1230]), [.34, .3, .24, .17, .12, .08, .05], [1, 1, .85, .65, .5, .35, .25], r, .04)
    x += .8 * burst(N, .004, .02, r, 250, 4200, .0006)
    for k in range(r.integers(3, 7)):
        at = .05 + r.exponential(.09)
        x += .4 * np.exp(-at * 6) * modal(N, at, logu(r, .8, 1.4) * np.array([240, 430, 760, 1250, 2050]), [.09, .07, .05, .035, .02], [1, .9, .7, .5, .3], r, .08)
    return trim(room(x, 'forest', .2, tail=.4), -52)


@sound('wall.break', n=3, lufs=-16)
def wall_break(r, i):
    N = S(2.1)
    x = 2 * thud(N, .004, 50, .1, r, 1.9) + 1.2 * burst(N, .004, .05, r, 150, 5000, .0006)
    n = r.integers(15, 22)
    for a in np.sort(np.concatenate([[.004, .03], r.beta(1.1, 2.2, n) * 1.5])):
        g = np.exp(-a * 1.3) * r.uniform(.3, 1)
        x += g * modal(N, a, logu(r, .7, 1.8) * np.array([130, 236, 402, 660, 1090, 1800]), [.2, .16, .11, .08, .05, .03], [1, .9, .75, .55, .4, .3], r, .08)
        x += g * .35 * burst(N, a, .008, r, 600, 6500, .0003)
    m = 60
    x += .7 * rings(np.zeros(N), .004 + r.exponential(.2, m), logu(r, 700, 5200, m), logu(r, .001, .006, m), pareto(r, m, 1.5), r)
    x += .22 * noise(N, r, [(150, -20), (500, 0), (1800, -8), (6000, -24)]) * env(N, [(0, 0), (.06, 1), (.6, .4), (2.1, 0)])
    return room(x, 'forest', .24, tail=.5)


@sound('trap.set', n=2, lufs=-26)
def trap_set(r, i):
    N = S(1.1)
    x = np.zeros(N)
    at = .02
    for k in range(5):
        x += (.6 + .1 * k) * modal(N, at, (1 + .05 * k) * np.array([720, 1580, 2700, 4300]), [.03, .035, .03, .02], [.8, 1, .7, .4], r, .04)
        x += .3 * modal(N, at, [260, 470], [.05, .04], [1, .7], r, .05)
        at += .13 - .012 * k
    x += .9 * modal(N, at + .06, [310, 640, 1150, 2400], [.07, .06, .05, .03], [1, .8, .7, .4], r, .04)
    return trim(room(x, 'camp', .2, tail=.1))


@sound('trap.snap', n=4, lufs=-18)
def trap_snap(r, i):
    N = S(.9)
    x = 1.2 * burst(N, .003, .008, r, 700, 11000, .0001) + thud(N, .003, 105, .03, r)
    x += modal(N, .003, [290, 540, 930, 1520], [.1, .09, .06, .04], [1, .9, .7, .5], r, .06)
    b = r.uniform(850, 1050)
    w = b * (1 + .12 * np.exp(-T(N) / .05) * np.cos(TAU * 23 * T(N)))
    for m, a, d in ((1, .5, .11), (2.76, .5, .08), (5.4, .3, .05), (8.9, .15, .03)):
        x += a * np.sin(TAU * np.cumsum(w * m) / SR) * hit(N, .006, d)
    for a in .08 + np.sort(r.exponential(.12, 9)):
        x += .22 * np.exp(-a * 4) * modal(N, a, logu(r, .8, 1.3) * np.array([1750, 2900, 4300]), [.08, .06, .04], [1, .8, .5], r, .05)
    return trim(room(x, 'forest', .18, tail=.3), -52)


# ---------- бой ----------

@sound('swing', n=5, lufs=-26)
def swing(r, i):
    N = S(.36)
    p = r.uniform(.12, .16)
    e = np.exp(-((T(N) - p) / .052) ** 2) + .25 * np.exp(-((T(N) - p - .07) / .06) ** 2)
    x = svf(r.standard_normal(N), curve(N, [(0, 380), (p, 1500 * r.uniform(.85, 1.15)), (.36, 420)]), 1.1) * e
    x += 1.3 * svf(r.standard_normal(N), curve(N, [(0, 300), (p, 780 * r.uniform(.9, 1.1)), (.36, 330)]), 9) * e
    x += .12 * hp(r.standard_normal(N), 5000) * e ** 2
    return trim(x, -45)


@sound('swing.heavy', n=3, lufs=-23)
def swing_heavy(r, i):
    N = S(.6)
    p = .24
    e = np.exp(-((T(N) - p) / .09) ** 2)
    x = svf(r.standard_normal(N), curve(N, [(0, 170), (p, 760), (.6, 200)]), 1.0) * e
    x += 1.5 * svf(r.standard_normal(N), curve(N, [(0, 130), (p, 330), (.6, 140)]), 7) * e
    return trim(x, -45)


@sound('hit.wood', n=5, lufs=-18)
def hit_wood(r, i):
    N = S(.42)
    x = 1.1 * thud(N, .002, 96, .032, r, 2.0, .001)
    x += modal(N, .002, r.uniform(.9, 1.12) * np.array([245, 455, 810, 1370, 2200, 3500]), [.08, .07, .055, .04, .028, .018], [1, 1, .85, .65, .45, .3], r, .06)
    x += .9 * burst(N, .002, .007, r, 900, 9500, .0001)
    n = 14
    x += .5 * rings(np.zeros(N), .003 + r.exponential(.03, n), logu(r, 1500, 7000, n), logu(r, .0005, .0022, n), pareto(r, n), r)
    return trim(room(x, 'forest', .1, tail=.2), -50)


@sound('hit.bone', n=5, lufs=-18)
def hit_bone(r, i):
    N = S(.45)
    x = .9 * thud(N, .002, 118, .024, r, 1.9, .001)
    b = r.uniform(560, 760)
    for at, g in ((.002, 1), (r.uniform(.028, .05), .45), (r.uniform(.07, .1), .22)):
        x += g * modal(N, at, b * np.array([1, 1.62, 2.55, 3.7, 5.3]), [.05, .055, .045, .03, .02], [.9, 1, .8, .5, .3], r, .05)
    x += .8 * burst(N, .002, .004, r, 1500, 11000, .0001)
    return trim(room(x, 'forest', .1, tail=.2), -50)


@sound('hit.wet', n=5, lufs=-18)
def hit_wet(r, i):
    N = S(.6)
    x = 1.4 * thud(N, .002, 76, .05, r, 2.0, .002)
    x += 1.0 * burst(N, .002, .022, r, 300, 5200, .0006)
    x += 1.3 * svf(r.standard_normal(N), curve(N, [(0, 1500), (.09, 480), (.25, 900), (.6, 500)]), 3.5) * env(N, [(0, 0), (.01, 1), (.08, .25), (.15, .5), (.3, 0), (.6, 0)]) * np.exp(lfo(N, r, 70, 10, .3))
    n = r.integers(12, 22)
    x += .7 * bubbles(N, r, .03 + r.exponential(.11, n), logu(r, 420, 2300, n), r.uniform(.1, .7, n))
    return trim(room(x, 'forest', .1, tail=.2), -50)


@sound('hit.ice', n=5, group='ch4', lufs=-18)
def hit_ice(r, i):
    N = S(.8)
    x = thud(N, .002, 110, .03, r, 1.8, .001) + .9 * burst(N, .002, .006, r, 1500, 13000, .0001)
    b = r.uniform(1150, 1500)
    x += .8 * modal(N, .002, b * np.array([1, 1.57, 2.21, 3.36, 4.7, 6.9]), [.12, .11, .09, .07, .05, .03], [.7, 1, .9, .7, .5, .35], r, .06)
    for a in .02 + r.exponential(.09, 15):
        x += .35 * np.exp(-a * 5) * modal(N, a, logu(r, .8, 1.9) * np.array([2400, 3900, 6100]), [.05, .04, .025], [1, .8, .5], r, .1)
    x += .6 * grains(N, r, 1300 * env(N, [(0, 0), (.01, 1), (.15, .3), (.8, 0)]), 4300, .5, (.0005, .0025), 1.0)
    return trim(room(x, 'forest', .12, tail=.25), -50)


@sound('dodge', n=4, lufs=-27)
def dodge(r, i):
    N = S(.6)
    e = env(N, [(0, 0), (.09, 1), (.2, .4), (.3, .55), (.6, 0)])
    x = svf(r.standard_normal(N), curve(N, [(0, 500), (.1, 1500), (.35, 700), (.6, 400)]), .8) * e
    x += .8 * noise(N, r, [(300, -20), (900, 0), (2600, -4), (6000, -16), (12000, -36)]) * e * np.exp(.9 * lfo(N, r, 60, 7, .5))
    at = r.uniform(.27, .33)
    x += 1.2 * thud(N, at, 72, .035, r, 1.5, .006)
    x += .8 * grains(N, r, 1100 * env(N, [(0, 0), (at - .02, 0), (at + .02, 1), (at + .16, 0), (.6, 0)]), 3400, .55, (.0005, .002))
    return trim(x, -46)


# ---------- интерфейс ----------

def bar(N, at, f, t60=.6, a=1.0, bright=1.0):
    """Тёплая пластинка, как у калимбы: основной тон и два обертона."""
    x = modal(N, at, [f, f * 2.0, f * 5.42, f * 8.9], [t60, t60 * .55, t60 * .16, t60 * .07], [a, .16 * a, .2 * a * bright, .07 * a * bright], None, attack=.0008)
    return x


@sound('ui.tap', n=3, lufs=-30)
def ui_tap(r, i):
    N = S(.16)
    x = bar(N, .003, 587.33 * [1, 1.122, .944][i], .1, .7, .5)
    x += .5 * modal(N, .003, [420, 1130, 2300], [.03, .02, .012], [1, .6, .3], r, .05)
    return trim(tape(x, .8, 7000))


@sound('ui.pick', n=4, lufs=-26)
def ui_pick(r, i):
    N = S(.5)
    a, b = [(587.33, 880), (698.46, 880), (587.33, 783.99), (698.46, 1046.5)][i]
    x = bar(N, .003, a, .22, .7) + bar(N, .07, b, .4, .8)
    x += .12 * noise(N, r, [(500, -20), (1600, 0), (5000, -10), (10000, -30)]) * env(N, [(0, 0), (.02, 1), (.09, 0), (.5, 0)])
    return trim(room(tape(x, .9, 8000), 'camp', .12))


@sound('ui.craft', n=3, lufs=-23)
def ui_craft(r, i):
    N = S(1.1)
    x = .8 * modal(N, .003, [260, 480, 830, 1390], [.09, .08, .06, .04], [1, .9, .7, .4], r, .05)
    x += .9 * modal(N, .14, [300, 560, 960, 1600], [.1, .08, .06, .04], [1, .9, .7, .4], r, .05)
    for k, f in enumerate([[587.33, 880, 1174.66], [698.46, 880, 1396.9], [523.25, 783.99, 1174.66]][i]):
        x += bar(N, .26 + .065 * k, f, .55, .55)
    x += .1 * unit(crackle(N, r, env(N, [(0, 0), (.2, 0), (.28, 90), (.7, 10), (1.1, 0)])))
    return trim(room(tape(x, .9, 9000), 'camp', .2, tail=.1))


@sound('ui.deny', n=2, lufs=-28)
def ui_deny(r, i):
    N = S(.4)
    x = bar(N, .003, 293.66, .16, .8, .3) + bar(N, .11, [277.18, 261.63][i], .24, .8, .3)
    x += .4 * modal(N, .003, [170, 390], [.05, .03], [1, .5], r, .05) + .4 * modal(N, .11, [160, 370], [.05, .03], [1, .5], r, .05)
    return trim(tape(x, .8, 5000))
