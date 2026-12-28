#!/usr/bin/env python3
"""Очередь за браузером игры на этом маке: не больше трёх сразу, считая слепые пары (слово Дирижёра, 28.12).

  python3 ~/ensemble-work/karpaty.shots/ochered.py -- node tools/qa/pair.mjs …      короткая проверка
  python3 ~/ensemble-work/karpaty.shots/ochered.py --zritel -- node tools/qa/blind.mjs open …   стенд зрителя
  python3 ~/ensemble-work/karpaty.shots/ochered.py --kto                            кто сейчас держит места

Второй запуск ждёт сам, пускаем по порядку прихода. Начинает, только когда браузеров меньше трёх и mac-load говорит ok.
Коротких сразу: две, пока открыт один зритель или ни одного; одна, пока открыты двое.
Код выхода тот же, что у команды. Не дождались за --wait минут (по умолчанию 60) — код 75, команда не запускалась."""
import fcntl, json, os, signal, subprocess, sys, time
HERE = os.environ.get('OCHERED_DIR') or os.path.expanduser('~/ensemble-work/karpaty.shots/.ochered')
MAX = 3
os.makedirs(HERE, exist_ok=True)

def out(*a):
    return subprocess.run(a, capture_output=True, text=True).stdout

def comms():
    return [l.split(None, 1) for l in out('ps', '-axo', 'pid=,comm=').splitlines() if len(l.split(None, 1)) == 2]

def browsers(rows):  # только безоконный Chrome проверок, браузер владельца не считаем
    ids = [p for p, c in rows if c.strip().endswith('/MacOS/Google Chrome')]
    return [p for p in ids if '--headless' in out('ps', '-o', 'args=', '-p', p)]

def viewers(rows):
    node = {p for p, c in rows if os.path.basename(c.strip()) == 'node'}
    return [p for p in out('pgrep', '-f', 'qa/blind.mjs open').split() if p in node]

def grab(name):
    f = open(os.path.join(HERE, name), 'a+')
    try:
        fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return f
    except OSError:
        f.close()
        return None

def note(name):
    try:
        return open(os.path.join(HERE, name)).read().strip()
    except OSError:
        return ''

def alive(pid):
    try: os.kill(pid, 0)
    except ProcessLookupError: return False
    except PermissionError: pass
    return True

def queue(kind=None, add=None, drop=None):
    """Кто ждёт, по порядку прихода. Список в одном файле под замком, умершие выпадают сами."""
    with open(os.path.join(HERE, 'spisok.json'), 'a+') as f:
        fcntl.flock(f, fcntl.LOCK_EX); f.seek(0)
        try: old = json.load(f)
        except ValueError: old = []
        new = [q for q in old if q['pid'] != drop and alive(q['pid'])] + ([add] if add else [])
        if new != old:
            f.seek(0); f.truncate(); json.dump(new, f, ensure_ascii=False); f.flush()
    return [q for q in new if kind in (None, q['kind'])]

def busy():
    r = []
    for n in ('korotkaya-1', 'korotkaya-2', 'zritel-vhod'):
        f = grab(n)
        if f:
            f.close()
        else:
            r.append(f'{n}: {note(n)}')
    return r + [f'ждёт {i + 1}: {q["what"]}' for i, q in enumerate(queue())]

def main():
    a = sys.argv[1:]
    if a[:1] == ['--kto']:
        rows = comms()
        print(f'браузеров {len(browsers(rows))} из {MAX}, зрителей {len(viewers(rows))}, mac-load: {out("mac-load").strip()}')
        print('\n'.join(busy()) or 'очередь свободна')
        return 0
    zritel, wait = False, 60.0
    while a and a[0] != '--':
        k = a.pop(0)
        if k == '--zritel': zritel = True
        elif k == '--wait' and a: wait = float(a.pop(0))
        else: sys.exit(f'не понимаю {k}\n{__doc__}')
    cmd = a[1:]
    if not cmd: sys.exit(__doc__)
    kind = 'zritel' if zritel else 'korotkaya'
    queue(add={'pid': os.getpid(), 'kind': kind, 'what': f'{time.strftime("%H:%M")} {os.path.basename(os.getcwd())}: {" ".join(cmd)[:120]}'})
    try: slot, gate = turn(kind, zritel, wait)
    finally: queue(drop=os.getpid())
    return go(cmd, slot, gate, zritel) if slot else 75

def turn(kind, zritel, wait):
    t0, said, slot = time.time(), 0.0, None
    while True:
        first = queue(kind)[:1]; first = bool(first) and first[0]['pid'] == os.getpid()
        why, gate = ('другой сейчас открывает браузер', grab('vhod')) if first else ('впереди уже ждут', None)
        if gate:
            rows = comms(); n, v = len(browsers(rows)), len(viewers(rows))
            load = (out('mac-load').split() or ['?'])[0]
            names = ['zritel-vhod'] if zritel else ['korotkaya-1', 'korotkaya-2'][:max(1, min(2, MAX - v))]
            if load != 'ok': why = f'mac-load {load}'
            elif n >= MAX: why = f'браузеров уже {n}'
            elif zritel and v >= 2: why = 'зрителей уже двое'
            else:
                for name in names:
                    slot = grab(name)
                    if slot: break
                why = 'очередь занята'
            if slot: return slot, gate
            gate.close(); gate = None
        if time.time() - t0 > wait * 60:
            print(f'очередь: не дождались за {wait:g} мин, {why}', file=sys.stderr); return None, None
        if time.time() - said > 60:
            said = time.time(); print(f'очередь: жду, {why}. ' + '; '.join(busy()), file=sys.stderr, flush=True)
        time.sleep(3)

def go(cmd, slot, gate, zritel):
    before = set(browsers(comms()))
    slot.truncate(0); slot.write(f'{time.strftime("%H:%M")} pid {os.getpid()} {os.path.basename(os.getcwd())}: {" ".join(cmd)[:120]}'); slot.flush()
    p = subprocess.Popen(cmd)
    for s in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(s, lambda n, _: p.send_signal(n))
    # Вход держим, пока браузер не открылся: иначе следующий посчитает без него.
    end = time.time() + 90
    while p.poll() is None and time.time() < end and not set(browsers(comms())) - before: time.sleep(1)
    gate.close()
    if zritel:  # стенд живёт долго и дальше виден сам, вход свободен для следующего
        slot.close(); slot = None
    r = p.wait()
    return r if r >= 0 else 128 - r

if __name__ == '__main__': sys.exit(main())
