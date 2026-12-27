"""Самые свободные K ядер подряд за полсекунды: наша работа не садится на чужие. Печатает «a-b» для taskset."""
import sys, time
K = int(sys.argv[1]); r = lambda: [(sum(map(int, x[1:])), int(x[4]) + int(x[5])) for x in (l.split() for l in open("/proc/stat")) if x[0][:3] == "cpu" and x[0] != "cpu"]
a = r(); time.sleep(.5); b = r(); busy = [1 - (q[1] - p[1]) / max(1, q[0] - p[0]) for p, q in zip(a, b)]; i = min(range(0, len(busy) - K + 1, K), key=lambda i: sum(busy[i:i + K])); print(f"{i}-{i + K - 1}")
