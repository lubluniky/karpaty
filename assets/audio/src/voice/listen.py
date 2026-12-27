#!/usr/bin/env python3
"""Слепой слушатель: модель, которая слышит звук, получает дубли под номерами в случайном порядке.
  listen.py ПАПКА_С_ДУБЛЯМИ ФАЙЛ_ИТОГА модель[,модель] раундов вид(dry|radio) [шаблон]
Чьи это голоса и какой нравится автору, слушателю не говорим. Ключ номер→файл остаётся здесь."""
import base64, json, random, re, subprocess, sys, tempfile, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path.home() / 'ensemble-work/montage/engine/tools'))
from tts import key  # noqa

ASK = '''Ти — носій української мови, диктор і режисер озвучення. Перед тобою {n} записів однієї репліки{extra}. Роль: диспетчерка в рації нічного поїзда, немолода жінка, втомлена, спокійна, жива, ніби щось недоговорює. Не театральна, не солодка, не рекламна.
Текст: «{text}»
Слухай кожен запис окремо й дуже прискіпливо. Для кожного дай:
- heard: що справді почуто, дослівно, наголошену голосну познач великою літерою;
- uk: 0–10, наскільки це вимова носійки української (10 — не відрізнити від киянки; 5 — чути акцент; 0 — інша мова);
- accent: який акцент чути, якщо чути (російський, англійський, польський, немає);
- errors: конкретні помилки: наголос, г/ґ, и/і, м’якість, щ, «в» наприкінці, редукція о→а;
- age: вік на слух;
- role: 0–10, наскільки це саме ця героїня;
- alive: 0–10, наскільки це жива людина, а не синтез;
- note: одне коротке зауваження.
Потім best: три номери від найкращого, і чому одним реченням кожен. Не вигадуй: якщо не певен, пиши «не певен».
Відповідь — лише JSON: {{"clips": {{"01": {{...}}}}, "best": [{{"id": "..", "why": ".."}}]}}'''


def ask(model, clips, text, extra):
    c = [{'type': 'text', 'text': ASK.format(n=len(clips), text=text, extra=extra)}]
    for i, f in clips:
        c += [{'type': 'text', 'text': f'Запис {i}:'},
              {'type': 'input_audio', 'input_audio': {'data': base64.b64encode(f.read_bytes()).decode(), 'format': 'mp3'}}]
    b = {'model': model, 'messages': [{'role': 'user', 'content': c}], 'temperature': .3, 'max_tokens': 14000, 'usage': {'include': True}}
    r = urllib.request.Request('https://openrouter.ai/api/v1/chat/completions', data=json.dumps(b).encode(),
                               headers={'Authorization': 'Bearer ' + key(), 'Content-Type': 'application/json'})
    try:
        d = json.load(urllib.request.urlopen(r, timeout=300))
    except urllib.error.HTTPError as e:
        return {'error': e.code, 'body': e.read().decode(errors='replace')[:400]}, 0
    t = d['choices'][0]['message']['content'] or ''
    cost = (d.get('usage') or {}).get('cost', 0)
    m = re.search(r'\{.*\}', t, re.S)
    try:
        return json.loads(m.group(0)), cost
    except Exception:
        return {'error': 'не JSON', 'body': t[:800]}, cost


def main():
    D, out, models, rounds, kind = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3].split(','), int(sys.argv[4]), sys.argv[5]
    pat = sys.argv[6] if len(sys.argv) > 6 else '*'
    text = Path(sys.argv[7]).read_text().strip() if len(sys.argv) > 7 else 'Бачу на пульті дві лампочки. Це ви. Поки горять обидві — їдемо.'
    fs = sorted(p for p in D.glob(pat) if p.suffix in ('.mp3', '.wav', '.m4a'))
    tmp = Path(tempfile.mkdtemp())
    for f in fs:
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(f), '-map_metadata', '-1', '-af', 'loudnorm=I=-18:TP=-2', '-ar', '44100', '-ac', '1', '-b:a', '128k', str(tmp / (f.stem + '.mp3'))], check=True)
    extra = ', уже пропущених через стару рацію з перешкодами' if kind == 'radio' else ''
    jobs = []
    for m in models:
        for k in range(rounds):
            L = list(fs)
            random.Random(f'{m}{k}').shuffle(L)
            jobs.append((m, k, [(f'{i:02d}', f) for i, f in enumerate(L, 1)]))
    with ThreadPoolExecutor(6) as e:
        R = list(e.map(lambda j: ask(j[0], [(i, tmp / (f.stem + '.mp3')) for i, f in j[2]], text, extra), jobs))
    res, tot = [], 0
    for (m, k, L), (a, c) in zip(jobs, R):
        tot += c or 0
        K = {i: f.stem for i, f in L}
        if 'error' in a:
            print('ошибка', m, a)
            continue
        res.append(dict(model=m, round=k, clips={K.get(i.zfill(2), i): v for i, v in a['clips'].items()},
                        best=[dict(id=K.get(str(b['id']).zfill(2), b['id']), why=b.get('why')) for b in a.get('best', [])]))
    out.write_text(json.dumps(dict(cost=tot, answers=res), ensure_ascii=False, indent=1))
    num = lambda v: float(re.findall(r'[\d.]+', str(v) or '0')[0]) if re.findall(r'[\d.]+', str(v)) else 0
    print(f"{'дубль':14} {'укр':>5} {'роль':>5} {'живой':>5} {'место':>6}  возраст / акцент")
    rows = []
    for f in fs:
        v = [a['clips'][f.stem] for a in res if f.stem in a['clips']]
        pts = sum({0: 3, 1: 2, 2: 1}.get(i, 0) for a in res for i, b in enumerate(a['best']) if b['id'] == f.stem)
        av = lambda q: sum(num(x.get(q, 0)) for x in v) / max(len(v), 1)
        rows.append((pts, f.stem, av('uk'), av('role'), av('alive'), ' ; '.join(f"{x.get('age')}/{x.get('accent')}" for x in v)))
    for p, s, u, ro, al, z in sorted(rows, key=lambda q: (-q[0], -q[2] - q[3])):
        print(f'{s:14} {u:5.1f} {ro:5.1f} {al:5.1f} {p:6}  {z[:150]}')
    print('цена слушателя $%.3f' % tot)


main()
