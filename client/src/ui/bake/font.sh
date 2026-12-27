#!/bin/bash
# Шрифт интерфейса: Sofia Sans Condensed, 400–800, только нужные знаки. По умолчанию в нём болгарские формы букв, поэтому русские (они же украинские) зашиваем в cmap.
set -e; mkdir -p out/font; cd out/font
curl -sfL -o a.ttf "https://raw.githubusercontent.com/google/fonts/main/ofl/sofiasanscondensed/SofiaSansCondensed%5Bwght%5D.ttf" & (uv venv -q v && uv pip install -q -p v/bin/python fonttools brotli) & wait
v/bin/python - <<'P'
from fontTools.ttLib import TTFont
f = TTFont('a.ttf'); g = f['GSUB'].table; m = {}
for s in g.ScriptList.ScriptRecord:
    for l in s.Script.LangSysRecord:
        if s.ScriptTag == 'cyrl' and l.LangSysTag == 'RUS ':
            for i in l.LangSys.FeatureIndex:
                r = g.FeatureList.FeatureRecord[i]
                if r.FeatureTag == 'locl':
                    for k in r.Feature.LookupListIndex:
                        for st in g.LookupList.Lookup[k].SubTable: m.update(getattr(getattr(st, 'ExtSubTable', st), 'mapping', {}))
cm = f.getBestCmap(); ch = []
for t in f['cmap'].tables:
    if t.isUnicode():
        for c, n in list(t.cmap.items()):
            if n in m: t.cmap[c] = m[n]; ch.append(chr(c))
print('заменены:', ''.join(sorted(set(ch)))); f.save('b.ttf')
P
v/bin/fonttools varLib.instancer b.ttf wght=400:800 -o c.ttf -q
v/bin/pyftsubset c.ttf --unicodes="U+0020-007E,U+00A0,U+00AB,U+00B0,U+00B7,U+00BB,U+00D7,U+0301,U+0400-045F,U+0490,U+0491,U+2010-2014,U+2018-201E,U+2026,U+202F,U+2032,U+2116,U+2212" --layout-features="kern,liga,tnum,lnum,case,mark,mkmk,ccmp" --flavor=woff2 --output-file=sofia.woff2
ls -l sofia.woff2; rm -rf v
