"""python build.py [фильтр id]  →  out/wav/<файл>.wav и out/bank.json; отдельные звуки в out/one/."""
import json, os, sys, time
from multiprocessing import Pool
import numpy as np
import soundfile as sf
from scipy import signal
from scipy.ndimage import minimum_filter1d
from dsp import SR, S, db
from reg import SOUNDS
for m in ('train', 'foley', 'real', 'forest', 'people', 'ctl', 'empty', 'pass4', 'pass5', 'pass6', 'pass7', 'pass8', 'heroes', 'music'):
    if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), m + '.py')):
        __import__(m)

# удары и щелчки: звук обязан попасть в кадр касания
QUICK = ('step.', 'light.', 'window.', 'wood.', 'glass.', 'axe.wood', 'axe.body', 'hand.', 'build.', 'metal.bang', 'train.joint', 'radio.click', 'fire.door', 'forest.knock', 'roof.palm', 'body.fall', 'body.hit', 'trap.', 'nail.', 'ctl.punch', 'ctl.step', 'latch', 'ratchet', 'gate', 'lever', 'clack', 'minute', 'half', 'suitcase', 'door.knock', 'clock.', 'saw', 'late.clock.', 'late.door.', 'late.suitcase', 'plate', 'cup', 'warmer', 'gauze', 'key.', 'watch', 'buckle', 'dynamo', 'held.gauze', 'held.window', 'held.dodge', 'pair.bell', 'pair.saloon', 'choose.dark')
# длинные и редкие: лежат сжатыми, каждый вариант в своём файле, движок раскрывает их по требованию
RARE = {'loco.whistle', 'ghost.out', 'ghost.whisper', 'metal.settle', 'train.flange', 'steam.burst', 'steam.injector', 'forest.owl', 'forest.creak', 'forest.twig', 'forest.knock', 'ctl.breath', 'cloth.wrap', 'roof.nails', 'breath.down', 'lamp.flicker', 'water', 'gate', 'theme.open', 'theme.end', 'tree.fall', 'bird', 'feet', 'late.breath.glass', 'late.breath.relief', 'late.queue.ahem'}
OUT = os.environ.get('OUT', 'out')
PEAK, MARK, PAD, EDGE = db(-2.2), .1, .03, .16
KBPS = {('core', 32000): 72, 'music': 56, 'bed': 44}


def kweight(x):
    y = signal.lfilter([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585], x)
    return signal.lfilter([1, -2, 1], [1, -1.99004745483398, .99007225036621], y)


def loud(x, loop):
    """LUFS: по всей длине у петли, по самым громким 100 мс у короткого звука."""
    y = kweight(np.tile(x, 2))[len(x):] if loop else kweight(np.concatenate([x, np.zeros(S(.1))]))
    p = y * y
    if loop:
        m = p.mean()
    else:
        w = S(.1)
        c = np.cumsum(np.concatenate([[0], p]))
        m = np.max(c[w:] - c[:-w]) / w if len(c) > w else p.sum() / w
    return -.691 + 10 * np.log10(m + 1e-12)


def limit(x, thr, loop):
    """Ограничитель с заглядыванием на 3 мс."""
    w = S(.003)
    y = np.concatenate([x[-SR // 4:], x, x[:SR // 4]]) if loop else np.pad(x, w * 4)
    g = np.minimum(1, thr / (np.abs(y) + 1e-12))
    g = minimum_filter1d(g, w * 2 + 1)
    h = np.hanning(w * 2 + 1)
    y = y * signal.fftconvolve(g, h / h.sum(), 'same')
    k = SR // 4 if loop else w * 4
    return y[k:k + len(x)]


RATES = (8000, 12000, 16000, 24000, 32000)


def cheap(x, cap, lufs):
    """Самая низкая частота, которую не слышно. Считаем две беды: что срезано сверху и что добавит сам браузер —
    он тянет буфер до 48 кГц по прямой, и верх отражается от частоты файла вниз. Вместе они на 28 дБ тише самого звука;
    у тихих, до -30, хватает 18: сама ошибка тогда ниже -48 и тонет в шуме поезда."""
    n, thr = 1024, 10 ** -(2.8 + np.clip((lufs + 20) / 10, -1, 0))
    y = kweight(np.concatenate([x, np.zeros(n)]))
    F = np.lib.stride_tricks.sliding_window_view(y, n)[::n // 2] * np.hanning(n)
    P = np.abs(np.fft.rfft(F, axis=1)) ** 2
    e = P.sum(1)
    P = P[e > e.max() * 10 ** -2.4]
    f = np.fft.rfftfreq(n, 1 / SR)
    for r in RATES:
        if r >= cap:
            break
        w = np.where(f > r * .45, 1., np.where(r - f < 15000, np.sinc(1 - f / r) ** 4, 0))
        w[f > 16000] = 0
        if np.percentile((P * w).sum(1) / P.sum(1), 90) < thr:
            return r
    return cap


def one(a):
    try:
        return make(a)
    except Exception as e:
        import traceback
        print('СЛОМАН', a, repr(e), traceback.format_exc().splitlines()[-3].strip(), flush=True)
        return *a, None


def make(a):
    id, i = a
    d = SOUNDS[id]
    from dsp import rng
    x = np.asarray(d['fn'](rng(id, i), i), float)
    assert np.isfinite(x).all(), id
    if d['loop']:
        X = np.fft.rfft(x)
        f = np.fft.rfftfreq(len(x), 1 / SR)
        X *= f ** 4 / (f ** 4 + 24 ** 4)
        x = np.fft.irfft(X, len(x))
    else:
        x = signal.sosfilt(signal.butter(2, 28, 'high', fs=SR, output='sos'), x)
        if id.startswith(QUICK):
            x = x[max(0, int(np.argmax(np.abs(x) > .1 * np.abs(x).max())) - S(.003)):]
            x[:96] *= np.linspace(0, 1, 96)
        # тишина по краям: спереди это опоздание, сзади память
        m = np.flatnonzero(np.abs(x) > d.get('tail', .012) * np.abs(x).max())  # tail меньше — звук слышат в полной тишине, хвост не резать
        x = x[max(0, m[0] - S(.004)):m[-1] + S(.02)]
        k = min(S(.012), len(x) // 4)
        x[-k:] *= np.linspace(1, 0, k)
    # громкость: тянем до цели; если пик не пускает, мягко прижимаем
    x = x * db(d['lufs'] - loud(x, d['loop']))
    for _ in range(4):
        if np.max(np.abs(x)) <= PEAK:
            break
        x = limit(x, PEAK * .98, d['loop'])
        x = x * db(np.clip(d['lufs'] - loud(x, d['loop']), 0, 3))
    p = np.max(np.abs(x))
    if p > PEAK:
        x = limit(x, PEAK * .98, d['loop'])
        p = np.max(np.abs(x))
    os.makedirs(f'{OUT}/one', exist_ok=True)
    sf.write(f'{OUT}/one/{id}.{i}.wav', x.astype(np.float32), SR, subtype='FLOAT')
    return id, i, x


def main():
    flt = sys.argv[1] if len(sys.argv) > 1 else ''
    # ONLY=h1,h2,pair — собрать банк только из этих групп; encode.sh вложит их в общий, остальное не тронет
    only = [g for g in os.environ.get('ONLY', '').split(',') if g]
    ids = [k for k in SOUNDS if flt in k or any(k.startswith(p) for p in flt.split(','))]
    if only:
        ids = [k for k in ids if SOUNDS[k]['group'] in only]
    t = time.time()
    with Pool(int(os.environ.get('JOBS', 2))) as p:
        res = p.map(one, [(k, i) for k in ids for i in range(SOUNDS[k]['n'])], chunksize=1)
    print(f'{len(res)} клипов за {time.time() - t:.0f} с')
    if flt:
        return
    clips = {}
    for id, i, x in res:
        if x is None:
            continue
        clips.setdefault(id, []).append(x)
    files, sounds, size = {}, {}, []
    os.makedirs(f'{OUT}/wav/rare', exist_ok=True)
    for id, d in SOUNDS.items():
        if id not in clips:
            continue
        xs = clips[id]
        R = d['rate'] if d['group'] == 'music' else max(d.get('least', 0), *(cheap(x, d['rate'], d['lufs']) for x in xs))  # least — ниже не опускать: в полной тишине слышен и слабый верх
        size.append((sum(len(x) for x in xs) / SR * R * 4e-6 * (id not in RARE), id, R))
        if id in RARE:
            up = min(PEAK / max(np.max(np.abs(x)) for x in xs), db(24))
            for i, x in enumerate(xs):
                files[f'{id}.{i}'] = dict(group=d['group'], rate=R, parts=[(.2, x * up)], at=.2 + len(x) / SR + PAD, rare=1)
            sounds[id] = dict(f=f'{id}.0', g=round(1 / up, 4), rare=1, v=[[.2, round(len(x) / SR, 4)] for x in xs], **{k: d[k] for k in ('flat', 'hrtf', 'ref', 'fix') if k in d})
            continue
        f = files.setdefault(f"{d['group']}{R // 1000}", dict(group=d['group'], rate=R, parts=[], at=.2, kbps=0))
        # у звука одна громкость на все варианты: файл пишем громче, а в игре возвращаем
        up = min(PEAK / max(np.max(np.abs(x)) for x in xs), db(24))
        e = dict(f=f"{d['group']}{R // 1000}", g=round(1 / up, 4))
        q = lambda s: round(s * R) / R
        if d['loop']:
            x = xs[0] * up
            k = S(EDGE)
            f['parts'].append((f['at'], np.concatenate([x[-k:], x, x[:k]])))
            e['loop'] = [round(f['at'] + EDGE, 5), round(f['at'] + EDGE + len(x) / SR, 5)]
            f['at'] = q(f['at'] + len(x) / SR + 2 * EDGE + PAD)
        else:
            e['v'] = []
            for x in xs:
                f['parts'].append((f['at'], x * up))
                e['v'].append([round(f['at'], 5), round(len(x) / SR, 4)])
                f['at'] = q(f['at'] + len(x) / SR + PAD)
        for k in ('flat', 'hrtf', 'ref', 'fix'):
            if k in d:
                e[k] = d[k]
        sounds[id] = e
    bank = dict(mark=MARK, files={}, sounds=sounds, **({'only': only} if only else {}))
    for k, f in files.items():
        o = np.zeros(S(f['at'] + .15))
        m = np.arange(-S(.004), S(.004)) / SR
        o[S(MARK) - S(.004):S(MARK) + S(.004)] = .7 * np.exp(-(m / .0005) ** 2)
        for at, x in f['parts']:
            o[S(at):S(at) + len(x)] += x
        y = signal.resample_poly(o, f['rate'], SR) if f['rate'] != SR else o
        w = f"rare/{k}-{f['rate'] // 1000}" if 'rare' in f else k
        sf.write(f'{OUT}/wav/{w}.wav', np.clip(y, -1, 1), f['rate'], subtype='PCM_24')
        bank['files'][k] = dict(url=w + '.m4a', group=f['group'], rate=f['rate'], sec=round(len(y) / f['rate'], 2), **({'rare': 1} if 'rare' in f else {}))
        'rare' in f or print(f"{k:12} {len(y) / f['rate']:7.1f} с  PCM {len(y) * 4 / 1e6:5.1f} МБ")
    print(f'всего {sum(q[0] for q in size):.1f} МБ:', '  '.join(f'{k} {r // 1000}к {m:.2f}' for m, k, r in sorted(size, reverse=True)[:45]))
    json.dump(bank, open(f'{OUT}/bank.json', 'w'), separators=(',', ':'))


if __name__ == '__main__':
    main()
