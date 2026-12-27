#!/usr/bin/env python3
"""Озвучка главы из data/voice.json. Запускать на Mini: OPENROUTER_KEY_FILE=… python3 record.py ПАПКА [id-шаблон] [--again]
Сухие дубли ложатся в ПАПКА/<id>.mp3, готовые не повторяет. Рация, плёнка и шёпот накладываются на сервере (voicefx.py)."""
import fnmatch, json, re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path.home() / 'ensemble-work/montage/engine/tools'))
from tts import speak  # noqa
ROOT = Path(__file__).resolve().parents[4]
VIRA = 'matilda'
# Подача: коротко и по-английски, так модель слушается лучше. Общая нота Віри — низко, устало, без театра.
S = {
 'call.1': 'careful, quiet, not expecting an answer', 'call.2': 'quieter, listening', 'first.1': 'exhales, surprised', 'first.2': 'afraid to hear the answer',
 'second.1': 'long pause after the first word, relieved', 'second.2': 'everyday, tired smile', 'second.3': 'simple', 'second.4': 'serious, slow', 'second.5': 'gently interrupting', 'second.6': 'matter-of-fact',
 'axe.1': 'fond, dry humor', 'axe.2': 'matter-of-fact', 'axe.3': 'voice turns cold', 'watch.1': 'casual', 'watch.2': 'quiet, flat',
 'speaker.3': 'dry, pretending to be calm', 'queue.1': 'very calm, forced calm', 'queue.2': 'joking to hide fear', 'queue.3': 'whispering', 'queue.4': 'gently hurrying',
 'siege.2': 'urgent, almost shouting', 'steam.1': 'warm, listening', 'steam.2': 'warning, serious', 'brake.1': 'quick, matter-of-fact', 'brake.2': 'reluctant', 'brake.3': 'guilty, sincere',
 'board.1': 'sharp, joyful, urgent', 'go.1': 'whispering tenderly', 'go.2': 'exhales', 'go.3': 'firm', 'roof.1': 'listening', 'roof.2': 'quick, calm',
 'word.1': 'cozy, relaxed', 'word.2': 'pause, flat, no smile', 'dawn.1': 'thinking aloud', 'dawn.2': 'short, closing the subject', 'fallen.1': 'alarmed, shouting', 'stopped.1': 'puzzled, to herself', 'stopped.2': 'matter-of-fact',
 'saw.1': 'steady, soothing', 'saw.2': 'tense, pleading quietly', 'clear.1': 'calling out, relieved', 'after.1': 'counting, calming down', 'after.2': 'praising, absent-minded', 'after.3': 'caught off guard, lying',
 'end.1': 'soft', 'end.2': 'quiet, wary', 'not_me.1': 'confused', 'not_me.2': 'slow, realizing', 'not_me.3': 'very serious, quiet',
 'down': 'alarmed, quick', 'revived': 'relieved', 'wake_again': 'quiet, resigned', 'low_fire': 'hurrying', 'low_water': 'serious', 'long_stop': 'uneasy, restrained', 'crowd': 'tense', 'roof': 'listening, quiet',
 'knock': 'whispering, dry humor', 'window': 'sharp, matter-of-fact', 'apart': 'worried', 'left_one': 'frightened, almost shouting', 'aboard': 'satisfied, short', 'whistle': 'tired reproach', 'answer': 'everyday, warm', 'talk': 'cozy, to herself, slow',
}
# Переписано по браку: ^ после гласной — знак ударения; у PLAIN подача проще, чтобы не запиналась.
FIX = {
 'passenger.1': "Тут ві^льно?", 'passenger.2': "Посу^ньтеся…", 'passenger.6': "Притри^майте две^рі…",
 'scene.ch1.after.2': "Ви до^бре трима^єтесь. Попере^дні тут уже^ свари^лися.",
 'scene.ch1.board.1': "Гальмо^ відпусти^ло! Тепе^р сіда^йте! Обо^є!", 'scene.ch1.brake.3': "Так, там, де че^рга. Ви^бачте.",
 'scene.ch1.first.1': "О. Одна^ ла^мпочка.", 'scene.ch1.not_me.2': "Чай налива^ла. Мо^вчки.",
 'scene.ch1.siege.1': "Ува^га. Поса^дку розпо^чато.", 'scene.ch1.speaker.2': "Вихо^дьте, будь ла^ска, по одно^му.",
 'scene.ch1.steam.2': "А гудо^к не чіпа^йте. Він їх кли^че.", 'scene.ch1.word.2': "«Пі^шки» не підхо^дить. Перевіря^ла.",
 'vira.answer.2': "Слу^хаю. Ті^льки ко^ротко.", 'vira.apart.3': "Та гукні^ть одне о^дного. Про^сто так.",
 'vira.down.3': "Одна^ ледь жеврі^є. Біжі^ть!", 'vira.knock.2': "То не провідни^к. Провідника^ нема^.",
 'vira.left_one.2': "Та гальму^йте! Обо^є або ніхто^!", 'vira.low_fire.1': "Вого^нь сла^бшає. Дров!", 'vira.low_fire.2': "Стрі^лка па^дає. Нагоду^йте то^пку.",
 'vira.low_water.1': "Води^ на де^нці. Доли^йте, не проґа^вте.", 'vira.talk.4': "Тут кі^шка була^. Теж ви^йшла на хвили^нку.",
}
PLAIN = {'scene.ch1.brake.3', 'scene.ch1.first.1', 'scene.ch1.word.2', 'vira.answer.2', 'vira.knock.2', 'vira.talk.4', 'scene.ch1.after.2'}
acc = lambda t: t.replace('^', '\u0301')

WHO = {1: ('george', 'jessica'), 2: ('laura', 'bill'), 3: ('daniel', 'river'), 4: ('alice', 'brian'), 5: ('chris', 'sarah'), 6: ('bella', 'eric')}


def jobs():
    for q in json.loads((ROOT / 'data/voice.json').read_text())['lines']:
        i, w, t = q['id'], q['who'], q['text']
        a, n = i.split('.')[-2:]
        t = acc(FIX.get(i, t))
        if w == 'vira':
            yield i, VIRA, (f'[low voice, calm] {t}' if i in PLAIN else f"[tired, low voice, {S.get(f'{a}.{n}') or S.get(a) or 'calm'}] {t}")
        elif w == 'voice':
            for k, d in enumerate(('calm, warm, perfectly even', 'soft, smooth, emotionless', 'gentle, slow, very close')):
                yield f'{i}@{k}', VIRA, f'[{d}] {t}'
        elif w == 'speaker':
            yield i, 'lily', f'[polite railway station announcement, friendly, slow] {t}'
        else:
            for k, v in enumerate(WHO[int(n)]):
                yield f'{i}@{k}', v, f'[whispering, polite, very quiet] {t}'


def main():
    O, pat, again = Path(sys.argv[1]), next((a for a in sys.argv[2:] if a[0] != '-'), '*'), '--again' in sys.argv
    J = [j for j in jobs() if fnmatch.fnmatch(j[0], pat) and (again or not (O / (j[0] + '.mp3')).exists())]

    def one(j):
        for _ in range(3):
            r = speak(j[2], j[1], str(O / (j[0] + '.mp3')))
            if r['ok']:
                return len(j[2])
        print('не вышло', j[0], r.get('status'), str(r.get('error'))[:200])
        return 0
    with ThreadPoolExecutor(8) as e:
        n = sum(e.map(one, J))
    print(f'{len(J)} реплик, {n} знаков, ${n * 8e-5:.3f}')


main()
