"""Поезд слияний. Ветки встают в очередь по времени прихода; первый, кому достался замок, становится машинистом: берёт всех,
кто ждёт, сливает подряд поверх main и проверяет один раз. Зелёное целиком уходит в main. Красное — каждая ветка проверяется
отдельно и сразу все, виноватые сходят, остальные едут дальше. Пока поезд в пути, собирается следующий.
Машиниста убили — замок снимется сам, поезд поведёт другой. Коды: 0 слито, 1 красно, 2 не закоммичено, 4 спор с main, 8 на диске меньше 20 ГБ."""
import fcntl, os, re, shutil, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
run = lambda *a, cwd=None: subprocess.run(a, cwd=cwd, capture_output=True, text=True, errors='replace')
def git(*a, cwd=None):
    r = run('git', *a, cwd=cwd)
    if r.returncode: raise RuntimeError(f"git {' '.join(a)}: {r.stderr.strip() or r.stdout.strip()}")
    return r.stdout.strip()

G = Path(git('rev-parse', '--path-format=absolute', '--git-common-dir'))
MAIN, YARD = G.parent, Path(os.environ.get('YARD') or G.parent.parent / 'karpaty.wt.noindex' / 'train')
Q, R, LOG = G / 'train.q', G / 'train.r', G / 'train.log'
WAIT = float(os.environ.get('WAIT', 15))   # с между повторами, когда машина молчит
CHECK = os.environ.get('CHECK') or f'bash {HERE}/ci.sh'   # своя команда — только для проверки самого поезда

def alive(pid):
    try: os.kill(int(pid), 0); return True
    except ProcessLookupError: return False
    except PermissionError: return True
def red(who, out):   # полный вывод красной проверки остаётся в .git/train.red
    d = G / 'train.red'; d.mkdir(exist_ok=True); (d / f"{time.strftime('%H%M%S')}-{who.replace('/', '-')}.txt").write_text(out)
def say(t):
    with LOG.open('a') as f: f.write(f"{time.strftime('%H:%M:%S')} {t}\n")

class Ticket:
    def __init__(s, path):
        s.path, s.pid = path, path.name.split('.')[-1]
        s.branch, s.sha = path.read_text().split()
    def done(s, code, text):
        t = R / (s.path.name + '.new'); t.write_text(f'{code}\n{text}'); t.rename(R / s.path.name)
        s.path.unlink(missing_ok=True); say(f'  {s.branch}: код {code}, {text.splitlines()[0]}')
def waiting():
    out = []
    for p in sorted(Q.glob('[0-9]*')):
        if p.suffix == '.new': continue
        if not alive(p.name.split('.')[-1]): p.unlink(missing_ok=True); continue
        try: out.append(Ticket(p))
        except (OSError, ValueError): pass
    return out

def parts(a, b):   # что могло сломаться: server, client
    out = set()
    for f in git('diff', '--name-only', a, b, cwd=MAIN).splitlines():
        if f.endswith('.md'): continue
        if re.match(r'(proto|data|package|tsconfig|vite|assets/world/ch|tools/(check|ci|merge|train))', f): out |= {'server', 'client'}
        else: out.add('server' if f.startswith('server/') else 'client')
    return out
def yard(n):
    d = YARD.with_name(f'{YARD.name}{n}')
    if not (d / '.git').exists(): run('git', 'worktree', 'prune', cwd=MAIN); git('worktree', 'add', '-q', '--detach', str(d), 'main', cwd=MAIN)
    return d
def couple(d, base, riders):   # сливает подряд; кто не сцепился, тот отдельно
    git('reset', '-q', '--hard', cwd=d); git('clean', '-qfd', cwd=d); git('checkout', '-q', '--detach', base, cwd=d)
    on, off = [], []
    for t in riders:
        if run('git', 'merge-base', '--is-ancestor', t.sha, 'HEAD', cwd=d).returncode == 0: on.append(t); continue
        r = run('git', 'merge', '--no-ff', '--no-edit', '-m', f'Слияние {t.branch}', t.sha, cwd=d)
        if r.returncode == 0: on.append(t)
        else: off.append((t, git('diff', '--name-only', '--diff-filter=U', cwd=d).split() or [r.stderr.strip()[:200]])); run('git', 'merge', '--abort', cwd=d)
    return git('rev-parse', 'HEAD', cwd=d), on, off
def check(d, base, head, only=None):   # код и вывод; 9 — машин нет. base == head: проверяется сам main
    p = set(only or ()) if base == head else parts(base, head) & (only or {'server', 'client'})
    if not p: return 0, 'только тексты, проверка не нужна'
    cmd = f"{CHECK} {'' if len(p) == 2 else p.pop()}"
    for again in range(4):   # машина оборвала связь — ветка не виновата: ждём и повторяем
        r = run('bash', '-c', cmd, cwd=d)
        if r.returncode in (0, 1): break
        if again < 3: say(f'  машина не ответила (код {r.returncode}), повтор {again + 1} из 3'); time.sleep(WAIT)
    return r.returncode, (r.stdout + r.stderr)[-6000:]
class Hold:   # main стоит, пока поезд в пути: старый скрипт ждёт этого же замка
    lock = G / 'merge.lock'
    def __enter__(s):
        for _ in range(3000):
            try: s.lock.mkdir(); break
            except FileExistsError:
                try: pid = (s.lock / 'who').read_text().split()[-1]
                except (OSError, IndexError): pid = None
                if pid and not alive(pid): run('rm', '-rf', str(s.lock))
                time.sleep(0.1)
        else: raise RuntimeError('замок старого слияния занят пять минут')
        (s.lock / 'who').write_text(f"train {time.strftime('%T')} {os.getpid()}\n")
    def __exit__(s, *_): run('rm', '-rf', str(s.lock))
def land(base, head):
    if git('rev-parse', 'main', cwd=MAIN) != base: return False   # кто-то слил руками мимо замка
    git('merge', '-q', '--ff-only', head, cwd=MAIN); return True

def train(riders):
    base = git('rev-parse', 'main', cwd=MAIN); d = yard(0); t0 = time.time()
    head, on, off = couple(d, base, riders)
    for t, files in off:
        if run('git', 'merge-tree', '--write-tree', base, t.sha, cwd=MAIN).returncode:
            t.done(4, 'спор с main: git merge main, разреши, закоммить, повтори\n' + '\n'.join(files))
        else: say(f'  {t.branch}: спорит с попутчиком ({" ".join(files)}), едет следующим')
    if not on: return
    say(f'поезд от {base[:7]}: ' + ', '.join(t.branch for t in on))
    code, out = check(d, base, head)
    if code == 0:
        if not land(base, head): say('  main ушёл, собираемся заново'); return
        for t in on: t.done(0, f'в main: {head[:7]}, поездом из {len(on)}, проверка {time.time() - t0:.0f} с')
        return
    if code not in (0, 1):
        for t in on: t.done(9, f'машины для проверки не ответили (код {code}), повтори или tools/merge-old.sh\n{out[-1500:]}')
        return
    red('поезд' if len(on) > 1 else on[0].branch, out); say(f'  красно за {time.time() - t0:.0f} с, ' + ('проверяю каждую ветку отдельно' if len(on) > 1 else 'смотрю, не сам ли main'))
    sick = ({'server'} if 'ПЛОХО  go' in out else set()) | ({'client'} if re.search('ПЛОХО  (?!go)', out) else set()) or {'server', 'client'}   # только упавшая половина
    if len(on) == 1:
        d1 = yard(1); couple(d1, base, []); ill = check(d1, base, base, sick)[0] == 1
        on[0].done(1, ('Красный сам main, не твоя ветка: повтори, когда его починят' if ill else 'КРАСНО, в main не пошло') + f'\n{out}'); return
    def alone(n, t):
        h, ok, _ = couple(yard(n), base, [t])
        return check(yard(n), base, h, sick) if ok else (4, 'спор с main')
    for n in range(1, len(on) + 2): yard(n)
    with ThreadPoolExecutor(6) as ex:
        own = ex.submit(lambda n: (couple(yard(n), base, []), check(yard(n), base, base, sick))[1], len(on) + 1)   # а не сам ли main красный
        res = list(ex.map(alone, range(1, len(on) + 1), on)); ill = own.result()[0] == 1
    if ill: red('main', own.result()[1]); say(f'  сам main {base[:7]} красный: виноватых не ищу, едут те, с кем он зелёный')
    good = [t for t, (c, _) in zip(on, res) if c == 0]
    for t, (c, o) in zip(on, res):
        if c == 1 and ill and good: continue   # подождёт починенного main в очереди
        if c == 1: red(t.branch, o); t.done(1, ('Красный сам main, не твоя ветка: повтори, когда его починят' if ill else 'КРАСНО, в main не пошло') + f'\n{o}')
    if len(good) == len(on):   # порознь хороши, вместе нет: едет первая половина, остальные следом
        say('  порознь зелёные, вместе красные: пополам'); train(on[:len(on) // 2])
    elif good: train(good)

def main():
    top = Path(git('rev-parse', '--show-toplevel')); os.chdir(top)
    b = git('branch', '--show-current')
    if b in ('', 'main'): print('ты в main или без ветки: работай в своей копии'); return 2
    if (left := shutil.disk_usage(MAIN).free / 1e9) < 20: print(f'на диске {left:.0f} ГБ, меньше 20: не начинаю. Убери своё лишнее и скажи forge-lead'); return 8
    if s := git('status', '--porcelain'): print('сначала закоммить\n' + s); return 2
    sha = git('rev-parse', 'HEAD')
    if run('git', 'merge-base', '--is-ancestor', sha, 'main').returncode == 0: print('сливать нечего'); return 0
    Q.mkdir(exist_ok=True); R.mkdir(exist_ok=True)
    name = f"{0 if os.environ.get('FIRST') else int(time.time() * 10):012d}.{os.getpid()}"
    (Q / (name + '.new')).write_text(f'{b} {sha}'); (Q / (name + '.new')).rename(Q / name)
    mine, res, told = Q / name, R / name, None
    try:
        with (G / 'train.lock').open('a') as lock:
            while not res.exists():
                try: fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    n = sum(p.name < name for p in Q.glob('[0-9]*'))
                    if told is None: print(f'поезд в пути, жду следующего; передо мной {n}', flush=True); told = n
                    time.sleep(0.5); continue
                try:
                    while not res.exists():
                        if not mine.exists(): break
                        time.sleep(1)   # чтобы успели подойти
                        with Hold(): train(waiting()[:12])
                finally: fcntl.flock(lock, fcntl.LOCK_UN)
        code, text = res.read_text().split('\n', 1); res.unlink(); print(text)
    finally: mine.unlink(missing_ok=True)
    if code == '0' and git('rev-parse', 'HEAD') == sha and not git('status', '--porcelain'): run('git', 'merge', '-q', '--ff-only', 'main')
    return int(code)

if __name__ == '__main__':
    try: sys.exit(main())
    except RuntimeError as e: print(e); sys.exit(3)
