"""Рука у самых глаз: перекладываем треугольники готовой сетки туда, где виден силуэт. Развёртка и карты те же, запекать заново не надо.
Под пальто ноги не видны — их верх выкидываем, голени и тело пальто упрощаем, а кистям и манжетам делим рёбра и кладём новые точки на округлую поверхность."""
import heapq, numpy as np
from kit._simplify import simplify
LIMIT = 7360      # с кепкой и чемоданом (632) старик укладывается в 8000
COAT = .74        # доля граней, которая остаётся телу пальто
BEND = .6         # вес кости в признаках упрощения: на бёдрах и поясе точки нужны, иначе на четвереньках сквозь подол лезет нога
CUFF = .4         # миллиметр ошибки на манжете виден слабее, чем на пальце
def finer(V, N, UV, FA, PID, J, W, parts, bones, log=print):
    """-> те же массивы, перераспределённые. parts — имена частей по PID, bones — имена костей по J."""
    V, N, UV, W = (np.asarray(a, float) for a in (V, N, UV, W)); FA, PID, J = np.asarray(FA, np.int64), np.asarray(PID).copy(), np.asarray(J); t0 = len(FA); has = lambda *b: (W * np.isin(J, [i for i, n in enumerate(bones) if n.rsplit("_", 1)[0] in b])).sum(1)
    arm, low = has("upperarm", "forearm", "hand", "fingers", "thumb"), has("forearm", "hand", "fingers", "thumb"); of = lambda k: np.isin(PID, [i for i, n in enumerate(parts) if n.startswith(k)])
    top = V[:, 1] > .66; m = ~(of("leg") & top[FA].all(1)); FA, PID = FA[m], PID[m]
    leg, coat = of("leg") | of("shoes"), of("coat") & (arm[FA] < .25).all(1); out = [(FA[~leg & ~coat], PID[~leg & ~coat])]
    B = np.zeros((len(V), len(bones))); [np.add.at(B, (np.arange(len(V)), J[:, a]), W[:, a]) for a in range(J.shape[1])]; use = np.argsort(-B[np.unique(FA[coat])].sum(0))[:24]; B = B[:, use] * BEND; log("пальто держат", *(bones[i] for i in use[:12]))
    for i, n in enumerate(parts):
        for q, r, b in ((leg & (PID == i), .8 if n == 'shoes' else .72, None), (coat & (PID == i), COAT, B)):
            if q.any(): f = simplify(V, N, UV, FA[q], r, lock=True, more=b); out.append((f, np.full(len(f), i, PID.dtype)))
    FA, PID = np.concatenate([a for a, _ in out]), np.concatenate([b for _, b in out]); log("под пальто", t0, "->", len(FA), "пальто", int(coat.sum()), "ноги", int(leg.sum())); left = LIMIT - len(FA); hand = of("hand"); cuff = of("coat") & (low[FA] > .5).all(1)
    _, key = np.unique(np.round(V, 5), axis=0, return_inverse=True); key = key.reshape(-1); V = even(V, key, FA, cuff); key = list(key); V, N, UV, W, J = map(list, (V, N, UV, W, J)); F, P = [tuple(f) for f in FA], list(PID)
    area = hand | cuff; soft = set(np.where(cuff)[0].tolist())
    at, live, H, t1 = {}, set(), [], len(F); edges = lambda f: [tuple(sorted((key[f[a]], key[f[(a + 1) % 3]]))) for a in range(3)]
    rim = {e for t in np.where(~area)[0] for e in edges(F[t])}      # ребро общее с нетронутой гранью: поделить только с одной стороны — щель
    def err(i, j):
        """Насколько середина ребра должна подняться, чтобы лечь на дугу между нормалями концов."""
        m = (V[i] + V[j]) / 2; d = -(((m - V[i]) @ N[i]) * N[i] + ((m - V[j]) @ N[j]) * N[j]) / 2 * .72; L = np.linalg.norm(V[i] - V[j]); n = np.linalg.norm(d); return d * min(1, .25 * L / max(n, 1e-12)), min(n, .25 * L)
    def put(t):
        live.add(t); f = F[t]
        for a, b in ((0, 1), (1, 2), (2, 0)):
            e = tuple(sorted((key[f[a]], key[f[b]]))); s = at.setdefault(e, set()); s.add(t); len(s) == 1 and e not in rim and heapq.heappush(H, (-err(f[a], f[b])[1] * (CUFF if t in soft else 1), e))
    [put(int(t)) for t in np.where(area)[0]]
    while H and left > 0:
        w, e = heapq.heappop(H); s = [t for t in at.get(e, ()) if t in live]
        if not s or -w < 1e-5: continue
        new, k, d = {}, len(V) + 10 ** 7, None
        for t in s:
            f = F[t]; a = next(a for a in range(3) if tuple(sorted((key[f[a]], key[f[(a + 1) % 3]]))) == e); i, j, o = f[a], f[(a + 1) % 3], f[(a + 2) % 3]; q = tuple(sorted((i, j)))
            if q not in new:
                if d is None: d = err(i, j)[0]
                n = N[i] + N[j]; b = {}
                for v in (i, j):
                    for x, y in zip(J[v], W[v]): b[int(x)] = b.get(int(x), 0) + y / 2
                b = sorted(b.items(), key=lambda x: -x[1])[:4]; b += [(0, 0.)] * (4 - len(b)); c = np.array([y for _, y in b]); V.append((V[i] + V[j]) / 2 + d); N.append(n / max(np.linalg.norm(n), 1e-9)); UV.append((UV[i] + UV[j]) / 2); J.append(np.array([x for x, _ in b])); W.append(c / c.sum()); key.append(k); new[q] = len(V) - 1
            live.discard(t); m = new[q]; F[t] = (i, m, o); F.append((m, j, o)); t in soft and soft.add(len(F) - 1); P.append(P[t]); left -= 1; [at[x].discard(t) for x in edges(f)]; put(t); put(len(F) - 1)
    n = sum(parts[p].startswith("hand") for p in P); log("кисти", int(hand.sum()), "->", n, "манжеты", int(cuff.sum()), "->", int(cuff.sum()) + len(F) - t1 - n + int(hand.sum()), "осталось неровности, мм: %.2f" % (-H[0][0] * 1e3 if H else 0))
    log("всего", t0, "->", len(F))
    use, F = np.unique(np.array(F), return_inverse=True)      # ничейные точки убранных ног looks.py принял бы за пальто: подол считается от самой нижней
    return (*(np.array(a)[use] for a in (V, N, UV)), F.reshape(-1, 3), np.array(P), np.array(J)[use], np.array(W)[use])
def even(V, key, FA, area, n=8):
    """Край рукава после упрощения рваный: разглаживаем открытое кольцо вдоль него самого (Таубин: зубцы уходят, обхват остаётся)."""
    from collections import Counter; E = np.sort(np.concatenate([key[FA[:, [a, (a + 1) % 3]]] for a in range(3)]), 1); c = Counter(map(tuple, E.tolist())); mine = set(key[np.unique(FA[area])].tolist()); by = {}
    for (a, b), k in c.items():
        if k == 1 and a in mine and b in mine: by.setdefault(a, []).append(b); by.setdefault(b, []).append(a)
    ring = [k for k, q in by.items() if len(q) == 2]; P = np.zeros((key.max() + 1, 3)); P[key] = V; O = P.copy()
    if not ring: return V
    q = np.array([by[k] for k in ring])
    for _ in range(n):
        for w in (.5, -.52): P[ring] += w * (P[q].mean(1) - P[ring])
    print("край рукава", len(ring), "точек, сдвиг до %.1f мм" % (np.linalg.norm(P - O, axis=1).max() * 1e3)); return P[key]
def model(M):
    J, W = M.weights(); a = finer(M.V, M.N, M.UV, M.FA, M.PID, J, W, [p.name for p in M.parts], M.rig.names, getattr(M, "log", print)); t = [x.dtype for x in (M.V, M.N, M.UV, M.FA, np.asarray(M.PID), J, W)]
    M.V, M.N, M.UV, M.FA, M.PID, J, W = (x.astype(d) for x, d in zip(a, t)); M.jw = (J, W)
