"""Слияние bank.json по ключам: git зовёт сам (`*bank.json merge=bank` в .gitattributes, драйвер в .git/config общей папки).
Две ветки добавили разные звуки — остаются все. Один и тот же звук поменяли обе — спор, как обычно."""
import json, sys
B, O, T = (json.load(open(p)) for p in sys.argv[1:4]); bad = []
def mix(b, o, t, at=''):
    r = {}
    for k in list(dict.fromkeys([*t, *o])):   # порядок как в приехавшей ветке, своё новое в конце
        x, y, z = b.get(k), o.get(k), t.get(k)
        if y == z: v = y
        elif y == x: v = z
        elif z == x: v = y
        elif isinstance(y, dict) and isinstance(z, dict) and at == '': v = mix(x or {}, y, z, k)
        else: bad.append(f'{at}/{k}'); v = z
        if v is not None: r[k] = v
    return r
r = mix(B, O, T); raw = open(sys.argv[2]).read()
if bad: print('bank.json: обе стороны правили', *bad, file=sys.stderr); sys.exit(1)
open(sys.argv[2], 'w').write(json.dumps(r, ensure_ascii=False, separators=(',', ':')) + ('\n' if raw.endswith('\n') else ''))
