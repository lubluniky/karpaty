#!/usr/bin/env python3
"""Озвучка главы из data/voice.json. Запуск: ключ в переменной OPENROUTER_API_KEY, python3 record.py ПАПКА [id-шаблон] [--again] [--voice=voice.json]
Сухие дубли ложатся в ПАПКА/<id>.mp3, готовые не повторяет. Рация, плёнка и шёпот накладываются на сервере (fx.py)."""
import fnmatch, json, re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from tts import speak  # noqa
ROOT = Path(__file__).resolve().parents[4]
VIRA = 'matilda'
# Подача — ТОЛЬКО по-украински. С английскими пометками тот же голос «акает» («адна лампачка») и говорит «ґора» вместо «гора»;
# с украинскими произношение чистое. Проверено вслепую: 6 из 6 против 0 из 6.
SKIP = re.compile(r'перешкод|рац|майже криком')
# Слова, которых голос не умеет: бери другое. «жевріє» — говорит «же́вріє», так во всех четырёх проверенных дублях, ^ не помог в двух.
# Точечные правки после проверки: дефис после безударного «о» держит его чистым, «ґґ» даёт твёрдый звук, ^ — ударение.
FIX = {}
FIX_FILE = Path(__file__).with_name('fix.json')
if FIX_FILE.exists():
    FIX = json.loads(FIX_FILE.read_text())
acc = lambda t: t.replace('^', '\u0301')
WHO = {1: ('george', 'jessica'), 2: ('sarah', 'bill'), 3: ('daniel', 'river'), 4: ('alice', 'brian'), 5: ('chris', 'sarah'), 6: ('bella', 'eric')}


def how(q):
    """Подача из сценария: одна пометка, без слов про рацию. От двух и больше голос повторяет слова."""
    h = [x.strip() for x in re.split('[,;]', q.get('how') or '') if x.strip() and not SKIP.search(x)]
    return h[0] if h else 'тихо'


def jobs(V):
    for q in V:
        i, w = q['id'], q['who']
        t = acc(FIX.get(i, q['text']))
        if w == 'vira':
            yield i, VIRA, f'[{how(q)}] {t}'
        elif w == 'voice':
            for k, d in enumerate(('тепло', 'м’яко', 'лагідно')):
                yield f'{i}@{k}', VIRA, f'[{d}] {t}'
        elif w == 'speaker':
            yield i, 'lily', f'[привітно] {t}'
        elif w == 'controller':
            yield i, 'bill', f'[тихо] {t}'
        else:
            for k, v in enumerate(WHO[int(i.split('.')[-1])]):
                yield f'{i}@{k}', v, f'[пошепки] {t}'


def main():
    O, pat, again = Path(sys.argv[1]), next((a for a in sys.argv[2:] if a[0] != '-'), '*'), '--again' in sys.argv
    V = json.loads(Path(next((a[8:] for a in sys.argv if a.startswith('--voice=')), ROOT / 'data/voice.json')).read_text())['lines']
    J = [j for j in jobs(V) if fnmatch.fnmatch(j[0], pat) and (again or not (O / (j[0] + '.mp3')).exists())]

    def one(j):
        for _ in range(3):
            r = speak(j[2], j[1], str(O / (j[0] + '.mp3')))
            if r['ok']:
                return len(j[2])
        print('не вышло', j[0], r.get('status'), str(r.get('error'))[:200])
        return 0
    with ThreadPoolExecutor(12) as e:
        n = sum(e.map(one, J))
    print(f'{len(J)} реплик, {n} знаков, ${n * 8e-5:.3f}')


main()
