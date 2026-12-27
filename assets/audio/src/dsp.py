"""Кирпичи синтеза. Всё считается на 48 кГц в float64, петли строятся на кольце:
шум, фильтры, комната и события периодичны по длине петли, поэтому стык точен."""
import zlib
import numpy as np
from numba import njit
from scipy import signal

SR = 48000
TAU = 2 * np.pi


def rng(name, i=0):
    return np.random.default_rng(zlib.crc32(name.encode()) + 7919 * i)


def S(sec):
    return int(round(sec * SR))


def T(N):
    return np.arange(N) / SR


def db(x):
    return 10 ** (np.asarray(x) / 20)


def logu(r, a, b, size=None):
    return np.exp(r.uniform(np.log(a), np.log(b), size))


# ---------- спектр ----------

def _gain(N, curve):
    f = np.fft.rfftfreq(N, 1 / SR)
    c = np.asarray(curve, float)
    g = np.interp(np.log(np.maximum(f, 5.0)), np.log(c[:, 0]), c[:, 1])
    g = 10 ** (g / 20)
    g[0] = 0
    return g


def shape(x, curve):
    """Кольцевой фильтр по точкам (Гц, дБ), нулевая фаза."""
    return np.fft.irfft(np.fft.rfft(x) * _gain(len(x), curve), len(x))


def noise(N, r, curve=None):
    x = r.standard_normal(N)
    if curve is None:
        return x
    x = shape(x, curve)
    return x / (np.sqrt(np.mean(x * x)) + 1e-12)


def lfo(N, r, hz, lo=0.0, beta=1.0):
    """Периодическая плавная случайность, примерно -1..1."""
    f = np.fft.rfftfreq(N, 1 / SR)
    m = (f > lo) & (f <= hz)
    m[0] = False
    if m.sum() < 2:
        m[1:3] = True
    s = np.zeros(len(f), complex)
    k = int(m.sum())
    s[m] = (r.standard_normal(k) + 1j * r.standard_normal(k)) / np.maximum(f[m], 1e-3) ** (beta / 2)
    x = np.fft.irfft(s, N)
    return x / (2.2 * np.std(x) + 1e-12)


def lp(x, fc, order=2):
    return signal.sosfilt(signal.butter(order, fc, 'low', fs=SR, output='sos'), x)


def hp(x, fc, order=2):
    return signal.sosfilt(signal.butter(order, fc, 'high', fs=SR, output='sos'), x)


def bp(x, a, b, order=2):
    return signal.sosfilt(signal.butter(order, [a, b], 'band', fs=SR, output='sos'), x)


@njit(cache=True)
def _svf(x, f, q, mode, sr):
    o = np.empty(len(x))
    a = b = 0.0
    for i in range(len(x)):
        g = np.tan(np.pi * min(f[i], sr * .47) / sr)
        k = 1.0 / q[i]
        a1 = 1.0 / (1.0 + g * (g + k))
        v3 = x[i] - b
        v1 = a1 * a + g * a1 * v3
        v2 = b + g * a1 * a + g * g * a1 * v3
        a = 2 * v1 - a
        b = 2 * v2 - b
        o[i] = v2 if mode == 0 else (v1 * k if mode == 1 else x[i] - k * v1 - v2)
    return o


def svf(x, f, q=.707, mode='bp'):
    N = len(x)
    f = np.broadcast_to(np.asarray(f, float), N).copy()
    q = np.broadcast_to(np.asarray(q, float), N).copy()
    return _svf(np.asarray(x, float), f, q, {'lp': 0, 'bp': 1, 'hp': 2}[mode], float(SR))


def svf_loop(x, f, q=.707, mode='bp'):
    """То же на кольце: второй проход уже с установившимся состоянием."""
    N = len(x)
    f = np.broadcast_to(np.asarray(f, float), N)
    q = np.broadcast_to(np.asarray(q, float), N)
    return svf(np.tile(x, 2), np.tile(f, 2), np.tile(q, 2), mode)[N:]


# ---------- огибающие ----------

def env(N, pts, power=1.0):
    """Точки (сек, значение), плавно по косинусу."""
    p = np.asarray(pts, float)
    t = T(N)
    i = np.clip(np.searchsorted(p[:, 0], t, 'right') - 1, 0, len(p) - 2)
    u = np.clip((t - p[i, 0]) / np.maximum(p[i + 1, 0] - p[i, 0], 1e-9), 0, 1)
    u = .5 - .5 * np.cos(np.pi * u)
    return (p[i, 1] + (p[i + 1, 1] - p[i, 1]) * u) ** power


def curve(N, pts):
    """Точки (сек, Гц), линейно по логарифму со скруглением."""
    p = np.asarray(pts, float).copy()
    p[:, 1] = np.log(p[:, 1])
    return np.exp(env(N, p))


def hit(N, at, tau, attack=.001):
    """Удар: быстрый подъём и экспонента."""
    t = T(N) - at
    e = np.where(t >= 0, np.exp(-np.maximum(t, 0) / tau) * (1 - np.exp(-np.maximum(t, 0) / max(attack, 1e-5))), 0)
    return e


def fades(x, a=.002, b=.01):
    x = x.copy()
    na, nb = min(S(a), len(x)), min(S(b), len(x))
    if na:
        x[:na] *= .5 - .5 * np.cos(np.pi * np.arange(na) / na)
    if nb:
        x[-nb:] *= .5 + .5 * np.cos(np.pi * np.arange(nb) / nb)
    return x


# ---------- события ----------

@njit(cache=True)
def _rings(o, t0, f, tau, a, ph, df, at, wrap, sr):
    N = len(o)
    for e in range(len(t0)):
        n = int(min(tau[e] * 7.5 * sr, N))
        s = int(t0[e] * sr)
        p = ph[e]
        d = np.exp(-1.0 / (tau[e] * sr))
        k = np.exp(-1.0 / (at[e] * sr)) if at[e] > 0 else 0.0
        g, u = a[e], 1.0
        w = f[e]
        r = np.exp(np.log(df[e]) / max(n, 1))
        for i in range(n):
            j = s + i
            if j >= N:
                if not wrap:
                    break
                j %= N
            if j >= 0:
                o[j] += g * (1 - u) * np.sin(p)
            p += 6.283185307179586 * w / sr
            w *= r
            g *= d
            u *= k
    return o


def rings(o, t0, f, tau, a, r=None, glide=1.0, attack=.00008, wrap=False):
    """Добавляет затухающие синусы: щепки, пузырьки, резонансы."""
    t0 = np.atleast_1d(np.asarray(t0, float))
    n = len(t0)
    full = lambda v: np.broadcast_to(np.asarray(v, float), n).copy()
    f, tau, a, glide, attack = map(full, (f, tau, a, glide, attack))
    ok = f < SR * .45
    ph = r.uniform(0, TAU, n) if r is not None else np.zeros(n)
    return _rings(o, t0[ok], f[ok], tau[ok], a[ok], ph[ok], glide[ok], attack[ok], wrap, float(SR))


def modal(N, at, f, t60, a, r=None, spread=0.0, attack=.0002):
    """Тело, по которому ударили: набор мод с временем спада t60."""
    f = np.asarray(f, float)
    a = np.asarray(a, float)
    t60 = np.asarray(t60, float)
    if r is not None and spread:
        f = f * np.exp(r.normal(0, spread, len(f)))
        a = a * np.exp(r.normal(0, spread * 5, len(a)))
    return rings(np.zeros(N), np.full(len(f), at), f, t60 / 6.91, a, r, attack=attack)


def thud(N, at, f, tau, r, drop=1.7, soft=.004):
    """Глухой удар: низкая синусоида, съезжающая вниз, и выдох земли."""
    t = np.maximum(T(N) - at, 0)
    w = f * (1 + (drop - 1) * np.exp(-t / (tau * .45)))
    x = np.sin(TAU * np.cumsum(w) / SR) * hit(N, at, tau, soft)
    n = lp(r.standard_normal(N), f * 4, 2) * hit(N, at, tau * .5, soft)
    return x + .5 * n / (np.max(np.abs(n)) + 1e-9)


def burst(N, at, tau, r, lo, hi, attack=.0004, order=2):
    x = bp(r.standard_normal(N), lo, min(hi, SR * .46), order)
    x = x / (np.std(x) + 1e-12) * .3
    return x * hit(N, at, tau, attack)


def poisson(r, dens, N):
    """Моменты событий по плотности dens (штук в секунду, массив длиной N)."""
    c = np.cumsum(np.broadcast_to(dens, N)) / SR
    k = r.poisson(c[-1])
    return np.sort(np.searchsorted(c, r.uniform(0, c[-1], k))) / SR


def pareto(r, n, a=1.7, cap=25.0):
    return np.minimum((1 - r.random(n)) ** (-1 / a), cap) / 3


def crackle(N, r, dens, wrap=False, lo=1300, hi=10500, big=.12, a=1.6):
    """Треск углей: щелчки со степенным разбросом силы, крупные ломаются очередью."""
    o = np.zeros(N)
    t = poisson(r, dens, N)
    amp = pareto(r, len(t), a)
    many_t, many_a = [], []
    for ti, ai in zip(t, amp):
        many_t.append(ti)
        many_a.append(ai)
        if ai > 1.2:
            k = r.integers(1, 5)
            many_t += list(ti + np.cumsum(r.exponential(.012, k)))
            many_a += list(ai * r.uniform(.15, .6, k))
    if not many_t:
        return o
    t, amp = np.array(many_t), np.array(many_a)
    for _ in range(4):
        rings(o, t, logu(r, lo, hi, len(t)), logu(r, .00025, .0022, len(t)), amp * r.uniform(.2, 1, len(t)), r, wrap=wrap)
    m = amp > np.quantile(amp, 1 - big)
    if m.any():
        for _ in range(3):
            rings(o, t[m], logu(r, 330, 1500, m.sum()), logu(r, .002, .009, m.sum()), amp[m] * r.uniform(.2, .8, m.sum()), r, wrap=wrap)
    return o


def grains(N, r, dens, fc, sig, tau, amp_sig=.8, wrap=False):
    """Шорох: тысячи крошечных щелчков с лог-нормальными частотами."""
    o = np.zeros(N)
    t = poisson(r, dens, N)
    n = len(t)
    if not n:
        return o
    f = np.clip(fc * np.exp(r.normal(0, sig, n)), 90, 15000)
    return rings(o, t, f, logu(r, tau[0], tau[1], n), np.exp(r.normal(0, amp_sig, n)) * .3, r, wrap=wrap)


def bubbles(N, r, t, f, amp, wrap=False, rise=(1.05, 1.6)):
    """Пузырьки по Миннарту: чистый тон, чуть вверх, быстро гаснет."""
    n = len(t)
    tau = 1 / (.13 * f + .0072 * f ** 1.5) * 2.2
    return rings(np.zeros(N), t, f, tau, amp, r, glide=r.uniform(*rise, n), attack=.0008, wrap=wrap)


def stick_slip(N, r, rate, jitter=.25, wrap=False):
    """Скрип: срывы трения. rate — срывов в секунду, массив."""
    c = np.cumsum(np.broadcast_to(rate, N)) / SR
    k = int(c[-1])
    p = np.arange(k) + r.normal(0, jitter, k)
    t = np.interp(np.clip(p, 0, c[-1]), c, np.arange(N))
    o = np.zeros(N)
    np.add.at(o, t.astype(int) % N, np.exp(r.normal(0, .5, k)))
    return o


def resonate(x, f, t60, a):
    """Возбуждение через набор резонаторов."""
    o = np.zeros(len(x))
    for fi, ti, ai in zip(f, t60, a):
        R = 10 ** (-3 / (ti * SR))
        o += ai * (1 - R) * 12 * signal.lfilter([1, 0, -1], [1, -2 * R * np.cos(TAU * fi / SR), R * R], x)
    return o


# ---------- голос ----------

@njit(cache=True)
def _harm(N, f0, amp, F, B, A, tilt, sr, ph0):
    o = np.zeros(N)
    nf = F.shape[0]
    K = 90
    for k in range(1, K + 1):
        p = ph0[k]
        for i in range(N):
            f = f0[i] * k
            p += 6.283185307179586 * f / sr
            if f > 11500 or amp[i] < 1e-5:
                continue
            g = 0.0
            for j in range(nf):
                d = (f - F[j, i]) / B[j, i]
                g += A[j, i] / (1 + d * d)
            edge = 1.0 if f < 10000 else (11500 - f) / 1500
            o[i] += amp[i] * g * edge * k ** tilt * np.sin(p)
    return o


def voiced(f0, amp, F, B, A, tilt=-1.0, r=None):
    """Голос суммой гармоник: форманты F (n×N) с полосами B и силой A."""
    N = len(f0)
    fx = lambda v: np.array([np.broadcast_to(np.asarray(q, float), N) for q in v])
    ph = np.zeros(200) if r is None else r.uniform(0, .6, 200)
    return _harm(N, np.asarray(f0, float), np.asarray(amp, float), fx(F), fx(B), fx(A), float(tilt), float(SR), ph)


def breathy(N, amp, F, Q, A, r):
    """Воздух через те же форманты."""
    x = r.standard_normal(N) * amp
    return sum(np.asarray(a) * svf(x, f, q) for f, q, a in zip(F, Q, A))


# ---------- комната и плёнка ----------

ROOMS = {
    #          t60 низ, верх, ранних, их разлёт, предзадержка, эхо [(сек, дБ)]
    'camp': (.5, .16, 14, .06, .006, []),
    'forest': (1.1, .3, 26, .19, .016, [(.21, -11), (.34, -17)]),
    'deep': (1.9, .55, 34, .24, .024, [(.29, -10)]),
    'swamp': (1.0, .22, 10, .2, .03, [(.37, -14)]),
    'pass': (2.0, .35, 8, .3, .05, [(.41, -7), (.73, -11), (1.18, -16)]),
    'huge': (5.2, .7, 30, .3, .05, [(.6, -9)]),
    'hall': (3.0, .8, 40, .09, .018, []),
    'box': (.16, .07, 10, .012, .001, []),
}
_ir = {}


def ir(kind):
    if kind in _ir:
        return _ir[kind]
    lo, hi, ne, spread, pre, echo = ROOMS[kind]
    r = rng('ir.' + kind)
    N = S(lo * 1.15 + pre + .1)
    bands = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
    o = np.zeros(N)
    t = T(N) - pre
    for i, f in enumerate(bands):
        u = i / (len(bands) - 1)
        t60 = lo * (1 - u) ** 1.2 + hi * (1 - (1 - u) ** 1.2)
        n = noise(N, r, [(f / 2.8, -70), (f / 1.5, -8), (f, 0), (f * 1.5, -8), (min(f * 2.8, 23900), -70)])
        o += n * np.where(t > 0, 10 ** (-3 * np.maximum(t, 0) / t60) * (1 - np.exp(-np.maximum(t, 0) / .012)), 0) * db(-1.6 * i)
    o *= .5 / np.sqrt(np.sum(o * o))
    e = np.zeros(N)
    for ti, ai in list(zip(pre + spread * r.random(ne) ** 1.3, .32 * r.uniform(.3, 1, ne) * r.choice([-1, 1], ne))):
        e[S(ti)] += ai * np.exp(-(ti - pre) / spread)
    e = lp(e, 5200, 1)
    for ti, d in echo:
        q = np.zeros(N)
        for _ in range(7):
            j = S(ti + r.normal(0, .009))
            if 0 < j < N:
                q[j] += db(d) * r.uniform(.3, .8)
        e += lp(q, 1700, 1)
    o = hp(o + e, 90, 1)
    _ir[kind] = o / np.sqrt(np.sum(o * o))
    return _ir[kind]


def room(x, kind, wet=.25, loop=False, tail=None, dry=1.0):
    h = ir(kind)
    if loop:
        N = len(x)
        hh = np.zeros(N)
        for i in range(0, len(h), N):
            hh[:len(h[i:i + N])] += h[i:i + N]
        w = np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(hh), N)
        return dry * x + wet * w
    w = signal.fftconvolve(x, h)
    o = wet * w
    o[:len(x)] += dry * x
    if tail is not None:
        o = fades(o[:len(x) + S(tail)], 0, tail * .8)
    return o


def tape(x, drive=1.0, top=11000):
    """Плёнка: мягкое насыщение вокруг пиков и скруглённый верх."""
    p = np.max(np.abs(x)) + 1e-12
    u = signal.resample_poly(x / p * drive, 2, 1)
    u = np.tanh(u + .06 * u * u) / np.tanh(drive)
    y = signal.resample_poly(u, 1, 2)[:len(x)] * p
    return lp(y, top, 1)


def warp(x, r, wow=.0012, flutter=.0002, loop=True):
    """Детонация: читаем звук с чуть гуляющей скоростью."""
    N = len(x)
    d = lfo(N, r, 1.1, .2) * wow * SR + lfo(N, r, 9, 4) * flutter * SR
    if not loop:
        d = d - d[0]
    i = np.arange(N) + d
    return np.interp(i % N if loop else np.clip(i, 0, N - 1), np.arange(N + 1), np.append(x, x[0] if loop else 0))


class Ring:
    """Холст петли: всё, что вылезло за край, продолжается с начала."""

    def __init__(self, sec):
        self.N = S(sec)
        self.x = np.zeros(self.N)

    def add(self, y, at=0.0, g=1.0):
        i = (np.arange(len(y)) + S(at)) % self.N
        np.add.at(self.x, i, y * g)


def place(N, parts):
    o = np.zeros(N)
    for y, at, g in parts:
        s = S(at)
        e = min(N, s + len(y))
        if e > s:
            o[s:e] += y[:e - s] * g
    return o


def trim(x, floor=-58, keep=.02):
    """Срезает тишину: начало впритык к звуку, хвост — до порога."""
    p = np.max(np.abs(x))
    m = np.abs(x) > p * db(floor)
    a = max(int(np.argmax(m)) - 24, 0)
    b = min(len(x) - int(np.argmax(m[::-1])) + S(keep), len(x))
    return fades(x[a:b], .0004, min(.03, (b - a) / SR / 4))


def unit(x):
    return x / (np.max(np.abs(x)) + 1e-12)
