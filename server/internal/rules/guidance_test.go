package rules

import (
	"testing"
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func TestGuidancePair(t *testing.T) {
	for _, reason := range []string{"far", "cool", "ready", "down", "bot", "unselected"} {
		t.Run(reason, func(t *testing.T) {
			g, r, p, q := castForTest(t, stoker, signal)
			g.Put(p, 0, 22, 0, 92)
			g.Put(q, 0, 22, 0, 99.7)
			switch reason {
			case "far":
				g.Put(q, 0, 22, 0, 110)
			case "cool":
				r.skill(q).Ready = g.Now + 10
			case "bot":
				q.Bot = true
			case "down":
				hero(q).Down = 5
			case "unselected":
				q.Who = 0
			}
			hints := map[string]int{}
			log := func(key string, to *game.Player) {
				if key == "hint.ability_first" || key == "hint.ability_pair" {
					if to != q {
						t.Error("hint delivered to wrong passenger")
					}
					hints[key]++
				}
			}
			r.Log = log
			tap := proto.Act{Do: proto.DoAbility}
			g.Do(p, &tap)
			if reason == "far" || reason == "cool" {
				if hints["hint.ability_pair"] != 1 || r.s.Skills.First {
					t.Fatalf("missed teaching opportunity %v", hints)
				}
				r = earlyResume(t, r)
				g = r.g
				p, q = g.Players[0], g.Players[1]
				r.Log = log
				g.Now += 50
				r.skill(q).Ready = g.Now + 10
				g.Do(p, &tap)
				if hints["hint.ability_pair"] != 1 || r.s.Skills.First {
					t.Fatalf("repeated on load %v", hints)
				}
				g.Put(q, 0, p.X+1, p.Y, p.Z)
				g.Now += 50
				g.Do(p, &tap)
				if hints["hint.ability_first"] != 1 {
					t.Fatalf("no invitation once ready %v", hints)
				}
			} else if reason == "ready" {
				if hints["hint.ability_first"] != 1 || hints["hint.ability_pair"] != 0 {
					t.Fatal(hints)
				}
			} else if len(hints) > 0 {
				t.Fatal(hints)
			}
		})
	}
}

func TestGuidanceCache(t *testing.T) {
	r, a, b := cacheAndGlass(t, 11, 2)
	r.s.Quests[r.ch.quest("axe")].Done = true
	r.s.Air.Free = 0
	r.s.Air.Queue = nil
	for _, p := range []*game.Player{a, b} {
		r.g.Put(p, 1, 0, 1, 0)
	}
	nightTicks(r, 1)
	e := r.g.Get(r.s.Events.Cache)
	if e == nil || e.Fx != 20 || !r.s.Deck.Scene[1].Seen {
		t.Fatal("the glint should already be in the world")
	}
	if r.s.Events.Noticed {
		t.Fatal("heard a hint inside the cab")
	}
	r.g.Put(a, 0, e.X+20, 0, e.Z)
	nightTicks(r, 1)
	if r.s.Events.Noticed {
		t.Fatal("hint too far")
	}
	r.g.Put(a, 0, e.X+12, 0, e.Z)
	r.s.Air.Free = r.g.Now + 1
	nightTicks(r, 1)
	if r.s.Events.Noticed {
		t.Fatal("hint interrupted speech")
	}
	r.g.Now = r.s.Air.Free
	nightTicks(r, 1)
	if !r.s.Events.Noticed {
		t.Fatal("missing hint near cache")
	}
}

func TestGuidanceRoles(t *testing.T) {
	for _, swap := range []bool{false, true} {
		g, r, a, b := castForTest(t, signal, stoker)
		if swap {
			a, b = b, a
		}
		st := &r.ch.Quests[r.ch.quest("wood")].Steps[0]
		if st.Tip.tool == 0 {
			t.Fatal("need the wood step")
		}
		put(a.Self.Slots, st.Tip.tool, 1, 1)
		a.Self.Held = st.Tip.tool
		g.Now = 40
		r.worked = g.Now
		hero(b).did = g.Now
		r.idle(st, &questState{T: 20})
		if r.s.Fired["idle:hint.idle.light"] {
			t.Fatal("gave light duty to the cutter")
		}
		hero(b).did = 0
		r.idle(st, &questState{T: 20})
		if hero(b).told != g.Now || hero(a).told == g.Now {
			t.Fatal("wrong seat after handoff")
		}
	}
}
