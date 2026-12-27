#!/usr/bin/env python3
"""The table of TestRuns: python3 tools/runs.py out.jsonl..."""
import json,sys,collections as C
G=C.OrderedDict()
for f in sys.argv[1:]:
    for l in open(f):
        r=json.loads(l); G.setdefault((r['Ch'],r['Pair']),[]).append(r)
def q(l,p):
    l=sorted(l); return l[min(len(l)-1,int(p*len(l)))] if l else 0
print("| Глава | Кто | Игр | Дошли | Минут: середина, 10–90 % | Падений на 100 игр | Поражений на 100 | Ударов на игру | Удары без предупреждения | Больше трёх сразу, игр / с | После беды до удара, с (10 %) |\n|---|---|---|---|---|---|---|---|---|---|---|")
for (ch,p),l in sorted(G.items(),key=lambda x:x[0][0]):
    n=len(l); d=[r for r in l if r['Done']]; m=[r['Min'] for r in d]
    b=sum(r['Blows'] for r in l); s=[r['Soon'] for r in l if r['Soon']>=0]
    o=[r['Over3'] for r in l if r['Over3']>0]
    print(f"| {ch} | {p} | {n} | {100*len(d)/n:.0f} % | {q(m,.5):.1f}, {q(m,.1):.1f}–{q(m,.9):.1f} | {100*sum(len(r['Falls'] or []) for r in l)/n:.0f} | {100*sum(r['Wipes'] for r in l)/n:.0f} | {b/n:.1f} | {100*sum(r['Silent'] for r in l)/max(1,b):.0f} % | {len(o)} / {q(o,.5):.0f} | {q(s,.1):.1f} ({len(s)}) |")
for (ch,p),l in sorted(G.items(),key=lambda x:x[0][0]):
    print(f"\n## глава {ch}, {p}")
    w=C.Counter(); far=0; by=C.Counter()
    for r in l:
        for f in r['Falls'] or []:
            w[f"{f['Where']}, вагон {f['Frame']}"]+=1
            far+= f['Mate']>12 or (f['Mate']>=0 and f['MateF']!=f['Frame'])
            by['удар' if f['By'] else 'не удар']+=1
    u=[x for r in l for x in r.get('Ups') or [] if x['Friend']]
    if u:
        z=[x['Blow'] for x in u if x['Blow']>=0]
        print(f"поднял друг: {len(u)}, снова упал за 15 с: {sum(0<=x['Again']<15 for x in u)}; лежал {q([x['Lay'] for x in u],.5):.0f} с; до удара после подъёма: 10 % {q(z,.1):.1f}, середина {q(z,.5):.1f}; от падения до него: середина {q([x['Lay']+x['Blow'] for x in u if x['Blow']>=0],.5):.0f}")
    if w: print("падения:",dict(w.most_common(8)),"| друг далеко или в другом вагоне:",far,dict(by))
    L=C.defaultdict(list)
    for r in l:
        t=C.Counter()
        for g in r['Legs']: t[g['Name']]+=g['Sec']
        for k,v in t.items(): L[k].append(v)
    for k,v in L.items():
        n=sum(x>120 for x in v)
        if n: print(f"  {k}: середина {q(v,.5):.0f} с, 90 % {q(v,.9):.0f}, дольше 120 с — {n} из {len(v)}, самое долгое {max(v):.0f}")
    bk=C.Counter(b.split()[0] for r in l for b in r['Back'] or [])
    if bk: print("  откаты:",dict(bk),[(r['Seed'],r['Back'][0]) for r in l if r['Back']][:3])
    x=C.Counter()
    for r in l:
        for k,v in r['Extra'].items(): x[k]+=v
    if x: print("  ещё:",dict(x))
    st=C.defaultdict(list)
    for r in l:
        if not r['Done']: st[r['Stuck'].split('\n')[0][:110]].append(r['Seed'])
    for k,v in st.items(): print(f"  НЕ ДОШЛИ {len(v)}: {k} зёрна {v[:12]}")
