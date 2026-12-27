#!/usr/bin/env python3
"""Брак в озвучке: дешёвая модель слышит реплики пачками и пишет, что услышала. Расхождение с текстом — повод переписать.
  defects.py ПАПКА ИТОГ.json [id-шаблон] [модель]"""
import base64, fnmatch, json, re, subprocess, sys, tempfile, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path.home() / 'ensemble-work/montage/engine/tools'))
from tts import key  # noqa
ROOT = Path(__file__).resolve().parents[4]
D, OUT = Path(sys.argv[1]), Path(sys.argv[2])
PAT = sys.argv[3] if len(sys.argv) > 3 else '*'
MODEL = sys.argv[4] if len(sys.argv) > 4 else 'google/gemini-4-neon'
V = json.loads(Path(next((a[8:] for a in sys.argv if a.startswith('--voice=')), ROOT / 'data/voice.json')).read_text())
TXT = {q['id']: q['text'] for q in V['lines']}
ASK = '''Ти — коректор української озвучки. Нижче записи коротких реплік, кожен під номером. Тексту я тобі не показую.
Для кожного запиши: "t" — дослівно, що чуєш, українською, наголошену голосну в кожному слові з двох і більше складів познач ВЕЛИКОЮ;
"bad" — порожньо, якщо все чисто, інакше коротко: запинка, повтор, зайве слово, обрив, російська чи англійська вимова, г замість ґ, цокання, цифровий збій, сторонній звук.
Відповідь — лише JSON {"01": {"t": "...", "bad": ""}, ...}.'''
fs = sorted(f for f in D.glob('*.mp3') if fnmatch.fnmatch(f.stem, PAT))
tmp = Path(tempfile.mkdtemp())


def small(f):
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(f), '-af', 'loudnorm=I=-18:TP=-2', '-ar', '24000', '-ac', '1', '-b:a', '64k', str(tmp / f.name)], check=True)


def batch(b):
    c = [{'type': 'text', 'text': ASK}]
    for i, f in enumerate(b, 1):
        c += [{'type': 'text', 'text': f'{i:02d}:'}, {'type': 'input_audio', 'input_audio': {'data': base64.b64encode((tmp / f.name).read_bytes()).decode(), 'format': 'mp3'}}]
    q = {'model': MODEL, 'messages': [{'role': 'user', 'content': c}], 'temperature': 0, 'max_tokens': 9000, 'usage': {'include': True}, 'reasoning': {'effort': 'low'}}
    r = urllib.request.Request('https://openrouter.ai/api/v1/chat/completions', data=json.dumps(q).encode(), headers={'Authorization': 'Bearer ' + key(), 'Content-Type': 'application/json'})
    d = json.load(urllib.request.urlopen(r, timeout=200))
    m = re.search(r'\{.*\}', d['choices'][0]['message']['content'] or '', re.S)
    a = json.loads(m.group(0)) if m else {}
    return {f.stem: a.get(f'{i:02d}', {'t': '', 'bad': 'нет ответа'}) for i, f in enumerate(b, 1)}, (d.get('usage') or {}).get('cost', 0)


norm = lambda s: re.sub(r'[^а-яіїєґ ]', '', s.lower().replace('’', '').replace("'", '')).split()
with ThreadPoolExecutor(6) as e:
    list(e.map(small, fs))
    R = list(e.map(batch, [fs[i:i + 15] for i in range(0, len(fs), 15)]))
A, cost = {}, sum(c for _, c in R)
for a, _ in R:
    A.update(a)
ST = [w for w in V['stress']['words']]
n = 0
for k, v in A.items():
    t = TXT[k.split('@')[0]]
    diff = norm(t) != norm(v['t'])
    st = []
    for w in ST:
        for q in w.split():
            if re.search(r'[а-яіїє][А-ЯІЇЄ]|^[А-ЯІЇЄ][а-яіїє]', q) and any(ch.isupper() for ch in q):
                for h in re.findall(r"[А-Яа-яІіЇїЄєҐґ'’]+", v['t']):
                    if h.lower() == q.lower() and any(ch.isupper() for ch in h) and [x for x in h] != [x for x in q] and h[1:] != q[1:]:
                        st.append(f'{h}≠{q}')
    v.update(diff=diff, stress=st)
    if diff or v['bad'] or st:
        n += 1
        print(f"{k:22} «{t}» → «{v['t']}» {v['bad']} {' '.join(st)}")
OUT.write_text(json.dumps(A, ensure_ascii=False, indent=1))
print(f'{len(A)} проверено, на пересмотр {n}, ${cost:.3f}')
