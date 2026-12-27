#!/usr/bin/env python3
"""Пробы голоса Віри. Запуск: TTS_TOOLS=папка с tts.py OPENROUTER_KEY_FILE=… python3 cast.py speak ПАПКА
Ключ читает общий tts.py; здесь он нигде не печатается и на серверы не уходит."""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, __import__('os').environ.get('TTS_TOOLS', '.'))
from tts import speak  # noqa

TEXT = 'Бачу на пульті дві лампочки. Це ви. Поки горять обидві — їдемо.'
VOICES = 'alice bella jessica laura lily matilda river sarah'.split()
TAKES = {
    'a': '[tired, calm, quiet, middle-aged woman, end of a long night shift]',
    'b': '[weary, low voice, unhurried, holding something back]',
}


def one(k):
    v, t = k
    f = O / 'raw' / f'{v}-{t}.mp3'
    if f.exists():
        return k, 'есть', 0
    s = f'{TAKES[t]} {TEXT}'
    r = speak(s, v, str(f))
    return k, 'ok' if r['ok'] else r, len(s) if r['ok'] else 0


if __name__ == '__main__':
    O = Path(sys.argv[2])
    with ThreadPoolExecutor(6) as e:
        R = list(e.map(one, [(v, t) for v in VOICES for t in TAKES]))
    for r in R:
        print(*r)
    print('знаков', sum(r[2] for r in R), 'цена $%.3f' % (sum(r[2] for r in R) * 8e-5))
