"""Реплики для игры: fx.py ОТКУДА КУДА. vira — рация, voice — голая чистота, speaker — плёнка и рупор в лесу, passenger — шёпот у самого уха.
Громкость у всех одна, имя файла = ключ реплики."""
import glob, json, os, sys
from multiprocessing import Pool
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from build import limit, loud
import soundfile as sf
from dsp import *
from radio import agc, radio
A, B = sys.argv[1], sys.argv[2]
# строки ещё не слитой главы можно положить рядом с записями: ПАПКА/voice.json
V = f'{A}/voice.json' if os.path.exists(f'{A}/voice.json') else os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../../data/voice.json')
WHO = {q['id']: q['who'] for q in json.load(open(V))['lines']}


def speaker(x, r):
    """Станционный рупор: старая плёнка, узкий рот, и лес возвращает голос дважды."""
    x = x / (np.abs(x).max() + 1e-9)
    x = x * (.3 / (agc(x, .01, .22) + .05)) ** .7  # усилитель в будке ровняет слова: конец фразы не тонет в эхе
    x = np.concatenate([np.zeros(S(.15)), x, np.zeros(S(.2))])
    x = warp(x, r, .0035, .0005, loop=False)
    x = tape(hp(lp(x, 3600, 3), 380, 3), 2.6, 4200)
    x = resonate(x, [620, 1150, 2050], [.006, .005, .004], [.6, 1, .8]) * .5 + unit(x) * .6
    x = unit(x) + .03 * noise(len(x), r, [(300, -20), (900, 0), (3000, 0), (6000, -30)])
    return room(unit(x), 'pass', .42, tail=1.6)


ROOM = tuple('scene.ch5.' + q for q in ('offer', 'tea', 'check'))


def breathless(x):
    """Чужая Віра не дышит: всё, что между словами тише речи на 24 дБ, гаснет до полной тишины. И стоит на полшага ближе, чем можно."""
    n = S(.01)
    e = np.sqrt(np.convolve(x * x, np.ones(n) / n, 'same')) + 1e-9
    k = (e > np.percentile(e, 90) * db(-24)).astype(float)
    k = signal.fftconvolve(np.convolve(k, np.ones(S(.05)), 'same') > .5, np.hanning(S(.03)) / np.hanning(S(.03)).sum(), 'same')
    x = x * np.clip(k, 0, 1)
    return x + .35 * bp(x, 130, 290)


def one(f):
    k = os.path.basename(f)[:-4]
    w = WHO[k.split('@')[0].split('#')[0]]
    x, s = sf.read(f)
    x = x if x.ndim == 1 else x.mean(1)
    x = trim(signal.resample_poly(x, SR, s), -46, .06)
    r = rng(k)
    if w == 'vira' and k.startswith(ROOM):  # она в комнате: ни рации, ни плёнки, только стены рядом
        y, L = room(hp(x, 60), 'box', .16, tail=.15), -23 if '.tea.' in k else -20
    elif k == 'scene.ch5.phone.1':  # она сняла трубку, слышно в кабине: узко и с лёгким шорохом рации
        y, L = radio(tape(hp(lp(x, 2900, 4), 420, 3), 1.5, 4000), r, .3), -19
    elif w == 'vira':
        y, L = radio(x, r, .25 if '.ch5.' in k else .5), -19
    elif w in ('voice', 'controller'):  # ничего поверх: страшно от того, что чисто
        y, L = hp(breathless(x) if w == 'voice' else x, 60), -20 if w == 'voice' else -22
    elif w == 'speaker':
        y, L = speaker(x, r), -20
    else:
        y, L = hp(x, 170), -25
    # средняя громкость речи, а не пик: иначе короткие реплики кричат
    p = y * y
    m = np.sqrt(np.mean(np.sort(p)[len(p) // 2:]))
    y = limit(y / m * db(L), db(-2), False)
    sf.write(f'{B}/{k}.wav', y.astype(np.float32), SR, subtype='PCM_16')
    return k, len(y) / SR


if __name__ == '__main__':
    os.makedirs(B, exist_ok=True)
    with Pool(int(os.environ.get('JOBS', 2))) as p:
        R = p.map(one, sorted(glob.glob(A + '/*.mp3')))
    print(len(R), 'реплик,', round(sum(t for _, t in R)), 'с')
