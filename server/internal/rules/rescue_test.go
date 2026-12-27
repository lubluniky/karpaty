package rules

import (
	"sort"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// One is in the wood and does not fight back, the other one feeds the fire and does not look.
// It has to be fair: they are told at the first blow and at the fall, and the fallen stays near.
func TestRescue(t *testing.T) {
	var fall, word, call, away, wake []float64
	for seed := range int64(60) {
		g, r := newGame(t, seed+1)
		a, b := g.Enter("a", 0), g.Enter("b", 1)
		tick(t, g, 1)
		for i := range r.ch.quest("steam") {
			r.s.Quests[i].On, r.s.Quests[i].Done = true, true
		}
		r.talker.tape = true
		r.s.T, r.s.Spawn = r.stopDef().Quiet+20, 1
		r.s.Fired["after:queue"] = true
		x, _, z := g.WorldOf(2, 22+float32(seed%3)*6, 0, 2)
		g.Put(a, 0, x, 0, z)
		put(b.Self.Slots, r.d.wood, 60, 99)
		hurt, down, called := 0.0, 0.0, 0.0
		var x0, z0 float32
		r.Log = func(what string, p *game.Player) {
			if p == a && what == "hurt" && hurt == 0 {
				hurt = g.Now
			}
			if p == b && what == "called" && called == 0 {
				called = g.Now
			}
			if p == a && what == "down" && down == 0 {
				down, x0, z0 = g.Now, a.WX, a.WZ
			}
		}
		far := 0.0
		for end := g.Now + 300; g.Now < end && (down == 0 || hero(a).Down > 0); {
			if b.Frame != 1 || hyp(b.X, b.Z+1.7) > 0.5 {
				g.Put(b, 1, 0, 1.05, -1.7)
			}
			hero(b).HP = 100
			g.Do(b, &proto.Act{Do: proto.DoStoke})
			tick(t, g, 0.25)
			if down > 0 && hero(a).Down > 0 {
				far = max(far, float64(hyp(a.WX-x0, a.WZ-z0)))
			}
		}
		if down == 0 {
			continue
		}
		if called == 0 {
			t.Errorf("seed %d: nobody was told of the blows", seed+1)
		}
		fall, call = append(fall, down-hurt), append(call, called-hurt)
		away, wake = append(away, far), append(wake, g.Now-down)
		heard := -1.0
		for _, l := range r.talker.last {
			if l.name == "down" && l.at >= down {
				heard = l.at - down
				break
			}
		}
		if heard < 0 {
			t.Errorf("seed %d: nobody was told of the fall", seed+1)
		} else {
			word = append(word, heard)
		}
	}
	check := func(n string, v []float64, most float64) {
		if len(v) < 50 {
			t.Fatalf("%s: only %d of 60", n, len(v))
		}
		sort.Float64s(v)
		t.Logf("%-28s min %.1f  median %.1f  max %.1f", n, v[0], v[len(v)/2], v[len(v)-1])
		if v[len(v)-1] > most {
			t.Errorf("%s: %.1f is more than %.0f", n, v[len(v)-1], most)
		}
	}
	check("first blow to the fall, s", fall, 1e9)
	check("first blow to the call, s", call, 1)
	check("fall to Vira's word, s", word, 6)
	check("dragged away, m", away, 30)
	check("lies until they wake, s", wake, float64(61))
	if fall[0] < 9 { // to run there from the fire and to raise them takes as long
		t.Errorf("one falls in %.1f s after the first blow", fall[0])
	}
}
