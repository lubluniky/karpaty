#!/usr/bin/env python3
"""Второй круг: четыре финалиста, та же фраза с другой подачей и проверочная с «щ», «ґ», «г», «и». final.py ПАПКА"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path.home() / 'ensemble-work/montage/engine/tools'))
from tts import speak  # noqa
P = {'fraza': 'Бачу на пульті дві лампочки. Це ви. Поки горять обидві — їдемо.',
     'vymova': 'Щось іде вздовж вагона. Гасіть ліхтар. На ґанку стоїть не ваш друг.'}
T = {'c': '[tired, low voice, older woman, matter-of-fact]', 'd': '[exhausted, flat, slow, quiet, after midnight]'}
O = Path(sys.argv[1])
J = [(v, p, t) for v in 'alice jessica lily matilda'.split() for p, t in (('fraza', 'c'), ('fraza', 'd'), ('vymova', 'c'))]


def one(j):
    v, p, t = j
    f = O / p / f'{v}-{t}.mp3'
    if f.exists():
        return j, 'есть', 0
    s = f'{T[t]} {P[p]}'
    r = speak(s, v, str(f))
    return j, 'ok' if r['ok'] else r, len(s) if r['ok'] else 0


with ThreadPoolExecutor(6) as e:
    R = list(e.map(one, J))
print([r[:2] for r in R if r[1] != 'ok'], 'знаков', sum(r[2] for r in R), 'цена $%.3f' % (sum(r[2] for r in R) * 8e-5))
