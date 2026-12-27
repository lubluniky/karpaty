#!/usr/bin/env python3
"""Акання и ґ/г: прямой вопрос слушателю про каждый звук. На общий вопрос «всё ли чисто» модель такое прощает.
  accent2.py ИТОГ.json voice.json ПАПКА…  — печатает только реплики, где слышна ошибка."""
import base64, json, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path.home() / 'ensemble-work/montage/engine/tools'))
from tts import key  # noqa
OUT, V, DD = Path(sys.argv[1]), json.loads(Path(sys.argv[2]).read_text()), sys.argv[3:]
T = {q['id']: q['text'] for q in V['lines']}
fs = [f for d in DD for f in sorted(Path(d).glob('*.mp3')) if re.split('[@#]', f.stem)[0] in T]
ASK = '''Ти — суворий фонетист української. Під кожним номером — запис і текст репліки. Слухай звуки, а не зміст. Знайди лише те, що справді ЧУТНО:
"a" — слова, де ненаголошене «о» звучить як [а] (акання: «адна», «вада»); "g" — слова, де «г» звучить як тверде [ґ] або «ґ» як [г]; "s" — слова з неправильним наголосом; "x" — запинка, повтор, зайве чи інше слово, інші російські звуки.
Пусто, якщо чисто. JSON {"01": {"a": [], "g": [], "s": [], "x": ""}, ...} і нічого більше.'''


def batch(b):
    c = [{'type': 'text', 'text': ASK}]
    for i, f in enumerate(b, 1):
        c += [{'type': 'text', 'text': f'{i:02d}: {T[re.split("[@#]", f.stem)[0]]}'}, {'type': 'input_audio', 'input_audio': {'data': base64.b64encode(f.read_bytes()).decode(), 'format': 'mp3'}}]
    q = {'model': 'google/gemini-4-carbon', 'messages': [{'role': 'user', 'content': c}], 'temperature': 0, 'max_tokens': 6000, 'usage': {'include': True}, 'reasoning': {'effort': 'low'}}
    for _ in range(2):
        try:
            d = json.load(urllib.request.urlopen(urllib.request.Request('https://openrouter.ai/api/v1/chat/completions', data=json.dumps(q).encode(), headers={'Authorization': 'Bearer ' + key(), 'Content-Type': 'application/json'}), timeout=60))
            a = json.loads(re.search(r'\{.*\}', d['choices'][0]['message']['content'], re.S).group(0))
            return {f.stem: a.get(f'{i:02d}') for i, f in enumerate(b, 1)}, d['usage'].get('cost', 0)
        except Exception as x:
            e = x
    return {f.stem: {'x': f'нет ответа: {e}'} for f in b}, 0


with ThreadPoolExecutor(10) as p:
    R = list(p.map(batch, [fs[i:i + 10] for i in range(0, len(fs), 10)]))
A = {k: v for r, _ in R for k, v in r.items()}
OUT.write_text(json.dumps(A, ensure_ascii=False, indent=0))
B = {k: v for k, v in A.items() if v and any(v.get(q) for q in 'agsx')}
for k, v in B.items():
    print(f"{k:24} {T[re.split('[@#]', k)[0]]}  →  " + '; '.join(f'{q}: {v[q]}' for q in 'agsx' if v.get(q)))
print(f'{len(A)} проверено, с ошибкой {len(B)}, ${sum(c for _, c in R):.3f}')
