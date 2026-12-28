"""Человек целиком по описанию: python all.py КЛЮЧ [с какого шага: parts|build|paint|pack] [часть,часть — только эти части пересчитать].
Части (одежда тканью) -> сборка и запечка -> раскраска -> glb. Готовые части лежат в кэше набора ($KIT/partner), поэтому правка цвета не ждёт ткань. Журналы: out/<ключ>-*.log"""
import os, subprocess, sys, time
P = os.path.dirname(os.path.abspath(__file__))
def part(key, name, fn):
    from kit import bl; bl.reset(); from partner import who; who.pick(fn)(key)
if len(sys.argv) > 3 and sys.argv[2] == "-part": part(sys.argv[1], sys.argv[3], sys.argv[4]); raise SystemExit
from partner import who
from partner.cloth import D
key = sys.argv[1]; start = sys.argv[2] if len(sys.argv) > 2 else "parts"; only = sys.argv[3].split(",") if len(sys.argv) > 3 else None; o = who.load(key); T = time.time()
def run(name, *cmd):
    f = open(f"out/{key}-{name}.log", "w"); return name, time.time(), subprocess.Popen([sys.executable, *cmd], stdout=f, stderr=subprocess.STDOUT)
def wait(j):
    n, t, p = j
    if p.wait(): print(f"сломалось: {n}\n" + "".join(open(f"out/{key}-{n}.log").readlines()[-12:])); raise SystemExit(1)
    print(f"{n}: {time.time() - t:.0f} с", flush=True)
STEPS = ("parts", "build", "paint", "pack"); at = STEPS.index(start)
if at == 0:
    fn = {k: v for k, v in o["parts"].items() if v} | {x["name"]: x["make"] for x in o["extra"]}; fn = {k: v for k, v in fn.items() if v and (not only or k in only)}
    after = dict(jeans=("boots",), pack=("jacket",), hood=("jacket",), hat=("hood",) if o.get("hoodgrp") else (), **{x["name"]: ("jacket", "hood", "pack") for x in o["extra"]}); left, live, most = dict(fn), {}, int(os.environ.get("JOBS", 3))
    while left or live:
        for k in [k for k in left if len(live) < most and not any(a in left or a in live for a in after.get(k, ()))][:most - len(live)]: live[k] = run(k, P + "/all.py", key, "-part", k, left.pop(k))
        k = next((k for k in live if live[k][2].poll() is not None), None)
        if k: wait(live.pop(k))
        else: time.sleep(.3)
for s in STEPS[max(1, at):]:
    wait(run(s, f"{P}/{s}.py", key)); print("".join(l for l in open(f"out/{key}-{s}.log") if any(w in l for w in ("треуг", "атлас", "попали", "уровни", "МБ", "файл", "цвет лица"))).rstrip(), flush=True)
print(f"готово {key}: {time.time() - T:.0f} с")
