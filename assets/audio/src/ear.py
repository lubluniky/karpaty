#!/usr/bin/env python3
"""Разбор записи tools/qa/pair.mjs --ear: ear.py ИМЯ-звук-0.wav …  → рядом .png (спектр, громкость, что звучало) и список подозрительного.
Подозрительно: провал тише −62 дБ не по замыслу, один и тот же вариант дважды подряд, речь тише фона, перегруз, звук чаще, чем бывает в жизни."""
import sys
from collections import Counter, defaultdict
import numpy as np
import soundfile as sf
from scipy import signal


def k(x, r):
    s = signal.iirfilter(2, 38, btype='high', fs=r, ftype='butter', output='sos')
    b, a = signal.butter(1, 1500, 'high', fs=r)
    y = signal.sosfilt(s, x, axis=0)
    return y + .58 * signal.lfilter(b, a, y, axis=0)


def look(p):
    x, r = sf.read(p, dtype='float32')
    log = [l.rstrip('\n').split('\t') for l in open(p[:-3] + 'tsv') if l.strip()]
    ev = [(float(a), b, float(c), float(d), v) for a, b, c, d, v, *_ in log]
    y = k(x, r)
    h = r // 10
    n = len(y) // h
    e = 10 * np.log10((y[:n * h] ** 2).sum(1).reshape(n, h).mean(1) + 1e-10)
    b = signal.sosfilt(signal.butter(4, [300, 3400], 'band', fs=r, output='sos'), x, axis=0)
    b = 10 * np.log10((b[:n * h] ** 2).sum(1).reshape(n, h).mean(1) + 1e-10)
    peak = np.abs(x).max()
    bad = []
    say = [v for v in ev if v[1].startswith('голос')]
    N = {v[0]: v[1][6:] for v in say}
    # тихие места
    a = None
    for i in range(n + 1):
        q = i < n and e[i] < -62
        if q and a is None:
            a = i
        if not q and a is not None:
            if i - a >= 12:
                bad.append(f'{a / 10:.1f}–{i / 10:.1f} с тихо, ниже −62 дБ')
            a = None
    # повторы одного варианта подряд
    last, runs = {}, Counter()
    for t, i, g, d, v in ev:
        if last.get(i) == v and v != '-':
            runs[i] += 1
        last[i] = v
    cnt = Counter(i for _, i, *_ in ev)
    for i, c in runs.items():
        if cnt[i] > 3 and c > cnt[i] * .15 and not i.startswith('голос'):
            bad.append(f'{i}: {c} повторов подряд из {cnt[i]}')
    # чаще двенадцати раз в секунду одно и то же
    T = defaultdict(list)
    for t, i, *_ in ev:
        T[i].append(t)
    for i, q in T.items():
        q = np.array(sorted(q))
        c = np.searchsorted(q, q + 1) - np.arange(len(q))
        if i.startswith('train.joint') or i == 'loco.chuff':
            continue
        if c.max() > 6:
            bad.append(f'{i}: {c.max()} раз за секунду на {q[c.argmax()]:.1f} с')
    # речь против фона, обе в полосе голоса 300–3400 Гц: громкая половина реплики и паузы между её словами
    low = []
    for t, i, g, d, v in say:
        o = int(t * 10)
        L = int(float(v) * 10) if v.replace('.', '', 1).isdigit() else 20
        if o < 10 or o + L >= n:
            continue
        s, f = np.sort(b[o:o + L])[-max(3, L // 2):].mean(), np.sort(b[o:o + L])[:max(2, L // 8)].mean()
        low.append((s - f, t, s, f, d))
    for q, t, s, f, d in sorted(low)[:8]:
        if q < 5:
            bad.append(f'{t:.1f} с {N[t]}: речь {s:.0f} дБ, фон в паузах {f:.0f}, разница {q:.0f} (от нас {d:.0f} м)')
    if peak > .97:
        bad.append(f'перегруз: пик {peak:.2f}')
    m = e[: n // 10 * 10].reshape(-1, 10)
    print(f'== {p.split("/")[-1]}: {len(x) / r:.0f} с, пик {peak:.2f}, средняя {10 * np.log10((10 ** (e / 10)).mean()):.0f} дБ, реплик {len(say)}, разница речь−фон в середине {np.median([q[0] for q in low]) if low else 0:.0f} дБ')
    print('   по 5 с:', ' '.join(f'{10 * np.log10((10 ** (e[i:i + 50] / 10)).mean()):.0f}' for i in range(0, n - 20, 50)))
    print('   чаще всего:', ', '.join(f'{i} {c}' for i, c in cnt.most_common(28)))
    for b in bad:
        print('   !', b)
    import matplotlib
    matplotlib.use('Agg')
    import matplotlib.pyplot as plt
    rows = max(1, -(-len(x) // (r * 60)))
    F, A = plt.subplots(rows * 2, 1, figsize=(20, rows * 3.3), gridspec_kw=dict(height_ratios=[3, 2] * rows), squeeze=False)
    for q in range(rows):
        s = x[q * 60 * r:(q + 1) * 60 * r].mean(1)
        s = s[::2] if len(s) else np.zeros(r)
        u, w = A[q * 2][0], A[q * 2 + 1][0]
        u.specgram(s + 1e-7 * np.random.randn(len(s)), 2048, r // 2, noverlap=1024, vmin=-150, vmax=-55, cmap='magma', xextent=(q * 60, q * 60 + len(s) * 2 / r)); u.set_yscale('symlog', linthresh=500); u.set_ylim(40, 11000); u.set_xlim(q * 60, q * 60 + 60); u.tick_params(labelsize=6)
        z = np.arange(n) / 10
        w.plot(z, e, lw=.8); w.set_xlim(q * 60, q * 60 + 60); w.set_ylim(-75, -5); w.grid(alpha=.3); w.tick_params(labelsize=6)
        col = 0
        seen = {}
        for t, i, g, d, v in ev:
            if not q * 60 <= t < q * 60 + 60 or g < .06 or i.startswith(('train.joint', 'loco.chuff', 'step.', 'clock', 'metal.tick')) or t - seen.get(i, -9) < 1.5:
                continue
            seen[i] = t
            w.text(t, -14 - 9 * (col % 7), i.replace('голос ', ''), fontsize=6, color='crimson' if i.startswith('голос') else 'k')
            col += 1
    plt.tight_layout(pad=.4)
    plt.savefig(p[:-3] + 'png', dpi=70)


for p in sys.argv[1:]:
    look(p)
