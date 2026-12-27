"""Реестр звуков. Каждый генератор получает (r, i) и возвращает моно на 48 кГц.
lufs — насколько громким звук слышен в игре: по самым громким 100 мс у коротких, по всей длине у петель."""
SOUNDS = {}


def sound(id, n=1, group='core', lufs=-24.0, loop=False, rate=None, **kw):
    def d(fn):
        SOUNDS[id] = dict(id=id, n=n, group=group, lufs=lufs, loop=loop, rate=rate or (24000 if loop else 32000), fn=fn, **kw)
        return fn
    return d
