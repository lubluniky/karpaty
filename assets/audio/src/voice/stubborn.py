#!/usr/bin/env python3
"""Упрямые реплики: три написания каждой, потом defects.py выбирает чистое. stubborn.py ПАПКА"""
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
sys.path.insert(0, str(Path.home() / 'ensemble-work/montage/engine/tools'))
from tts import speak  # noqa
A = '\u0301'
L = {
 'scene.ch1.after.2': ('matilda', ['Ви дОбре тримаєтесь. Попередні тут уже сварилися.', 'Добре ви тримаєтесь. Попередні тут уже сварилися.', f'Ви до{A}бре… тримаєтесь. Попередні тут уже сварилися.'], 'praising, absent-minded'),
 'scene.ch1.board.1': ('matilda', ['…hальмо' + A + ' відпустило! Тепер сідайте! Обоє!', 'ГальмО відпустило! Тепер сідайте! Обоє!', f'Так! Гальмо{A} відпустило! Тепер сідайте! Обоє!'], 'joyful, urgent'),
 'scene.ch1.first.1': ('matilda', ['О… Одна лампочка.', 'О! Одна лампочка.', 'О. Є одна лампочка.'], 'surprised'),
 'scene.ch1.siege.1': ('lily', ['Увага. Посадку розпОчато.', 'Увага. Посадку роз-по' + A + 'чато.', 'Увага. Посадку розпоочато.'], 'polite railway station announcement'),
 'scene.ch1.speaker.2': ('lily', ['Виходьте, будь ласка, по одному.', 'ВихОдьте, будь лАска, по однОму.', f'Вихо{A}дьте будь ласка… по одно{A}му.'], 'polite railway station announcement, slow'),
 'scene.ch1.steam.2': ('matilda', ['…hудок не чіпайте. Він їх кличе.', 'Гудок… не чіпайте. Він їх кличе.', 'А гудок не чіпайте. Він їх кличе.'], 'warning, serious'),
 'vira.apart.3': ('matilda', [f'…hукніть одне{A} о{A}дного. Просто так.', 'ГукнІть однЕ Одного. Просто так.', f'Та гукніть одне{A} о{A}дного. Просто так.'], 'worried'),
 'vira.down.3': ('matilda', [f'Одна ледь жеврі{A}є. Біжіть!', 'ОднА ледь жеврІє! Біжіть!'], 'alarmed, quick'),
 'vira.left_one.2': ('matilda', ['…hальмуйте! Обоє або ніхто!', 'Гальмуйте! Гальмуйте! Обоє або ніхто!', 'Та гальмуйте! Обоє або ніхто!'], 'frightened, shouting'),
 'vira.low_fire.1': ('matilda', ['Топка hасне. Дров!', 'Топка гасне! Дров!'], 'hurrying'),
 'vira.low_fire.2': ('matilda', ['Тиск падає. Нагодуйте топку.', 'ТИск падає. Нагодуйте топку.'], 'hurrying'),
 'vira.low_water.1': ('matilda', [f'Води{A} на денці. Долийте, не проґавте.', f'Води{A} на денці. Долийте, не проgaвте.'], 'serious'),
}
O = Path(sys.argv[1])
J = [(f'{i}@{chr(97 + k)}', v, f'[{"" if v == "lily" else "low voice, "}{d}] {t}') for i, (v, T, d) in L.items() for k, t in enumerate(T)]
with ThreadPoolExecutor(8) as e:
    R = list(e.map(lambda j: speak(j[2], j[1], str(O / (j[0] + '.mp3')))['ok'] and len(j[2]), J))
print(len(J), 'дублей', sum(R), 'знаков $%.3f' % (sum(R) * 8e-5))
