"""place.py НОВОЕ ГДЕ [оставить]: кладёт m4a из папки НОВОЕ в папку ГДЕ, но трогает только те, где изменился сам звук.
afconvert пишет в файл время сборки. Обнуляем его: одинаковый звук даёт одинаковый файл, и планшет не качает банк заново.
Лишние файлы в ГДЕ удаляет; с третьим словом «оставить» — нет."""
import os, sys


def still(b):
    """Обнулить даты в mvhd, tkhd, mdhd."""
    b = bytearray(b)

    def walk(a, z):
        while a + 8 <= z:
            n, k = int.from_bytes(b[a:a + 4], 'big'), bytes(b[a + 4:a + 8])
            h = 8
            if n == 1:
                n, h = int.from_bytes(b[a + 8:a + 16], 'big'), 16
            n = n or z - a
            if n < h or a + n > z:
                raise ValueError(f'кривой атом {k} на {a}')
            if k in (b'moov', b'trak', b'mdia'):
                walk(a + h, a + n)
            elif k in (b'mvhd', b'tkhd', b'mdhd'):
                w = 16 if b[a + h] == 1 else 8
                b[a + h + 4:a + h + 4 + w] = bytes(w)
            a += n
    walk(0, len(b))
    return bytes(b)


def files(d):
    return {f for r in ('', 'rare') if os.path.isdir(os.path.join(d, r)) for f in (os.path.join(r, x) for x in os.listdir(os.path.join(d, r))) if f.endswith('.m4a')}


if __name__ == '__main__':
    A, B = sys.argv[1:3]
    new, old, same = files(A), files(B), 0
    for f in sorted(new):
        x, p = still(open(os.path.join(A, f), 'rb').read()), os.path.join(B, f)
        if f in old and still(open(p, 'rb').read()) == x:
            same += 1
            continue
        os.makedirs(os.path.dirname(p), exist_ok=True)
        open(p, 'wb').write(x)
        print('новый' if f not in old else 'другой', f)
    gone = [] if len(sys.argv) > 3 else sorted(old - new)
    for f in gone:
        os.remove(os.path.join(B, f))
        print('убран', f)
    print(f'{B}: без изменений {same} из {len(new)}')
