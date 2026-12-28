"""Audit matched TestRosterRuns JSONL exports. Python 3 standard library."""
import argparse
import collections
import itertools
import json
import statistics
import sys
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("exports", type=Path, nargs="+")
    parser.add_argument("--pilot", action="store_true", help="summarise a subset and skip full-grid acceptance")
    parser.add_argument("--pairs", action="store_true")
    args = parser.parse_args()
    errors = collections.Counter()

    def check(value, error):
        if not value:
            errors[error] += 1

    rows = []
    for path in args.exports:
        with path.open() as f:
            rows.extend(map(json.loads, f))
    if not rows:
        sys.exit("empty input")

    pairs = list(itertools.combinations(range(1, 7), 2))
    seeds = sorted({r["Seed"] for r in rows})
    groups = collections.defaultdict(list)
    nights = collections.defaultdict(set)
    grid = set()
    seats = {}
    seen, drawn, won, lost = (collections.Counter() for _ in range(4))
    hero = collections.defaultdict(collections.Counter)
    actual = collections.defaultdict(set)
    presses = collections.Counter()
    for r in rows:
        ch, seed, pair, mode = (r[k] for k in ("Ch", "Seed", "Pair", "Mode"))
        skill, who = tuple(r["Skill"]), tuple(r["Who"])
        check(ch in range(1, 6) and mode in (1, 2), "unknown chapter or mode")
        check(1 <= pair <= 15 and tuple(sorted(who)) == pairs[pair - 1], "wrong passengers")
        check(r["Done"] and not r["Stuck"] and not r["Timeout"] and 0 < r["Min"] <= r["Limit"]/60 + .01, "incomplete game")
        check(r["Events"] == sum(r["Night"].values()), "night event totals")
        policy = "off" if not r["Ability"] else ("react" if r.get("React") else "spam")
        if not args.pilot:
            check(r.get("React") and not r["WaitForThreat"], "different perception in the control")
        check(len(r["Buttons"]) == 2 and min(r["Buttons"]) >= 0, "button counts")
        for passenger, count in zip(who, r["Buttons"]):
            presses[ch, mode, skill, policy, passenger] += count
        key = ch, seed, pair, mode, skill, policy
        check(key not in grid, "duplicate game")
        grid.add(key)
        # A matched itinerary uses the same seats across chapters, profiles
        # and both button policies. Check the comparison itself even in pilots.
        check(seats.setdefault((pair, seed), who) == who, "seats changed within a night")
        first = r.get("FirstDown", 0)
        check((r["Falls"] == 0 and first == 0) or (r["Falls"] > 0 and 0 < first <= 60*r["Min"] + .01),
              "invalid first fall time")
        groups[ch, mode, skill, policy].append(r)
        check("Saved" in r and "Ordinary" in r and "Plan" in r, "missing instrumentation")
        check(0 <= r.get("Ordinary", 0) <= r["Blows"], "ordinary blows")
        check(0 <= r.get("Saved", 0) <= r["Uses"] <= sum(r["Buttons"]), "saves vs uses")
        if not r["Ability"] or ch == 5:
            check(not (r["Uses"] or r["Combos"] or sum(r["Buttons"])), "ability in control or chapter 5")
        check(r["Combos"]*2 <= r["Uses"], "more combos than button pairs")
        if ch == 5:
            continue
        uses = r.get("UsesBy") or [0] * 6
        saves = r.get("SavedBy") or [0] * 6
        check(len(uses) == len(saves) == 6 and sum(uses) == r["Uses"] and sum(saves) == r.get("Saved"), "invalid person totals")
        check(0 <= r.get("FirstAid", 0) <= uses[2], "healing without a medic")
        for i, (u, s) in enumerate(zip(uses, saves), 1):
            check(0 <= s <= u and (not u or i in who), "attribution")
            if policy == "react" and mode == 2 and skill == (.5, .5):
                hero[ch, i].update(uses=u, saves=s)
        plan = r.get("Plan") or [[0, 0]] * 4
        itinerary = tuple(i for section in plan for i in section if i)
        nights[seed].add(itinerary)
        check(len(itinerary) == len(set(itinerary)) in (5, 6), "wrong night length")
        check(all(len(leg) == 2 for leg in plan), "wrong number of slots")
        check(len(plan) == 4 and all(any(leg) and all(4*j < i <= 4*j+4 for i in leg if i) for j, leg in enumerate(plan)), "wrong chapter")
        picked = set(plan[ch - 1]) - {0}
        drawn.update(picked)
        logged = {}
        for label, totals in (("seen", seen), ("won", won), ("lost", lost)):
            prefix = "night:" + label + ":"
            marks = [int(k[len(prefix):]) for k, v in r["Night"].items() if k.startswith(prefix) for _ in range(v)]
            check(len(set(marks)) == len(marks) and set(marks) <= picked, "duplicate or unplanned encounter")
            logged[label] = set(marks)
            totals.update(marks)
        check(logged["won"].isdisjoint(logged["lost"]) and (logged["won"] | logged["lost"]) <= logged["seen"], "contradictory result")
        if r["Done"]:
            check(logged["won"] | logged["lost"] == logged["seen"], "encounter without a result")
        actual[seed, pair, mode, skill, policy].update(logged["seen"])

    plans = {p for values in nights.values() for p in values if p}
    print(len(rows), "games,", len(seeds), "seeds,", len(plans), "distinct plans,", len(seen), "different encounters seen")
    print("encounter, drawn / seen / won / lost")
    for i in sorted(drawn):
        print(i, drawn[i], seen[i], won[i], lost[i])
    check(all(len(values) == 1 for values in nights.values()), "different choice on one seed")
    if not args.pilot:
        for i in range(1,17):
            check(0 < seen[i] <= drawn[i], f"no sightings for scene {i}")
        check(len(seeds) >= 40 and len(plans) >= 30, "insufficient variation")
        check(set(seen) == set(range(1, 17)), "missing encounter")
        expected = set(itertools.product(range(1, 6), seeds, range(1, 16), (1, 2), ((0, 0), (.5, .5), (.6, 0)), ("off", "react")))
        print("missing",len(expected-grid),"unexpected",len(grid-expected))
        check(grid == expected, "incomplete grid")
        for i, pair in enumerate(pairs, 1):
            order = collections.Counter(seats.get((i, seed)) for seed in seeds)
            check(order[pair] == order[pair[::-1]], f"unbalanced seats for pair {i}")
        check(all(5 <= len(s) <= 6 for s in actual.values()), "fewer than five encounters actually shown")
        print("actual encounters per itinerary", sorted(collections.Counter(map(len, actual.values())).items()))
        print("distinct actual nights", len({tuple(sorted(s)) for s in actual.values()}))
        repeats = sum(nights[i] == nights[j] for i, j in zip(seeds, seeds[1:]))
        print("successive seeds with identical plans", repeats, "of", len(seeds) - 1)

    def total(group, k):
        return sum(r.get(k, 0) for r in group)

    def rate(group, k):
        return 100 * total(group, k) / len(group)

    def fraction(a,b):
        return f"{a}/{b} ({100*a/b:.1f}%)" if b else "—"

    def report(g):
        return (len(g), total(g,"Falls"), round(rate(g,"Falls"),2), total(g,"Wipes"), max(r["Wipes"] for r in g),
                total(g,"Blows"), total(g,"Ordinary"), fraction(total(g,"Saved"),sum(sum(r["Buttons"]) for r in g)),
                fraction(total(g,"Saved"),total(g,"Uses")), total(g,"FirstAid"),
                round(statistics.median(r["Min"] for r in g),2))
    print("chapter mode skill policy | games falls falls/100 wipes worst blows ordinary saved/presses saved/uses first-aid median(min)")
    for k,g in sorted(groups.items()):
        print(*k, "|", *report(g))
    if not args.pilot:
        for (ch, mode, skill, policy), calm in list(groups.items()):
            if mode != 1:
                continue
            hard = groups.get((ch, 2, skill, policy))
            if hard:
                check(rate(calm, "Falls") <= rate(hard, "Falls"),
                      f"calm harder than hard in chapter {ch}, {skill}, {policy}")
            if ch == 2 and policy == "react":
                check(rate(calm, "Falls") <= 40, f"calm yard above 40 falls per 100, {skill}")
    print("first fall, ch 1 | mode skill policy games-with-fall before-180s min(s) median(s)")
    for (ch,mode,skill,policy), g in sorted(groups.items()):
        if ch != 1:
            continue
        times = [r["FirstDown"] for r in g if r.get("FirstDown")]
        print("first", mode, skill, policy, len(times), sum(t < 180 for t in times),
              round(min(times),2) if times else "—", round(statistics.median(times),2) if times else "—")
    for ch in range(1, 5):
        a,b = (groups[ch,2,(.5,.5),p] for p in ("off","react"))
        if not a or not b:
            continue
        if ch < 4:
            off,on = rate(a,"Falls"),rate(b,"Falls")
            print("change", ch, round(100*(on-off)/off,2) if off else "undefined")
            if not args.pilot:
                check(40 <= on <= 80, f"chapter {ch} falls outside 40–80")
                check(off > 0 and on <= off * 2/3 + 1e-8, f"chapter {ch} reduction below 1/3")
                check(max(r["Wipes"] for r in b) <= 2, f"chapter {ch} needed over two retries")
            def paired(rows):
                return {(r["Pair"], r["Seed"]): r["Falls"] for r in rows}
            x,y = paired(a), paired(b)
            changes = [y[k]-x[k] for k in x.keys() & y.keys()]
            print("fewer/same/more falls",ch,sum(d<0 for d in changes),changes.count(0),sum(d>0 for d in changes))
        elif not args.pilot:
            check(20 <= rate(b, "Falls") <= 40, "chapter 4 falls outside 20–40")
            check(total(b,"Ordinary") > 0, "no ordinary blows in chapter 4")
        print("saved/presses by person", ch, [fraction(hero[ch,i]["saves"], presses[ch,2,(.5,.5),"react",i]) for i in range(1,7)])
        print("saved/uses by person",ch,[fraction(hero[ch,i]["saves"], hero[ch,i]["uses"]) for i in range(1,7)])
    if args.pairs:
        for i in range(1,16):
            g = [r for r in rows if r["Pair"] == i and r["Ability"]]
            if g:
                print("pair",i,*report(g))
    if errors:
        print("RED", dict(errors))
        return 1
    print("Pilot only" if args.pilot else "PASS")
    return 0


if __name__ == "__main__":
    sys.exit(main())
