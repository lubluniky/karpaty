package rules

import (
	"testing"

	"karpaty/internal/proto"
)

func TestCalmSaw(t *testing.T) {
	for _, tc := range []string{"saw", "hard", "legacy", "revive", "first", "ride", "standing"} {
		t.Run(tc, func(t *testing.T) {
			g, r, p, other := atTree(t)
			g.World.Mode = 1
			want := float32(4)
			switch tc {
			case "hard":
				g.World.Mode = 2
				want = 2
			case "legacy":
				g.World.Mode = 0
			}
			switch tc {
			case "revive", "first", "ride":
				if tc == "first" {
					r.s.Stop = 0
					want = 2
				}
				if tc == "ride" {
					r.s.Phase = proto.PhaseRide
					want = 2
				}
				hero(other).Down = 1
				r.hold(p, proto.DoRevive, other.ID)
			case "standing":
				want = 0.6
			default:
				saw(g, r, p)
				if !hero(p).hands.on {
					t.Fatal("did not take the saw")
				}
			}
			e := r.appear(modeCome, p.WX+1, p.WZ)
			if !r.hurt(p, 22, e) || hero(p).grace != want {
				t.Fatalf("after hit while %s: %.2f s, want %.2f", tc, hero(p).grace, want)
			}
		})
	}
}

func TestCalmTreeCleared(t *testing.T) {
	for _, tc := range []string{"near", "far", "hard", "legacy", "longer"} {
		t.Run(tc, func(t *testing.T) {
			g, r, p, b := atTree(t)
			g.World.Mode = 1
			hero(p).grace, hero(b).grace = 0, 0
			switch tc {
			case "hard":
				g.World.Mode = 2
			case "legacy":
				g.World.Mode = 0
			case "far":
				g.Put(b, 0, p.X+11, 0, p.Z)
			case "longer":
				hero(b).grace = 6
			}
			e := r.appear(modeCome, p.WX, p.WZ+2)
			m := mon(e)
			m.Prey, m.Wind = p.ID, .1
			far := r.appear(modeCome, p.WX, p.WZ+11)
			saw(g, r, p)
			r.s.Saw = .9999
			r.sawing(p, &hero(p).hands, .05)
			if r.tree != nil {
				t.Fatal("tree still on rails")
			}
			if mon(far).Back || mon(far).Stun > 0 {
				t.Fatal("distant pursuer disturbed")
			}
			if tc == "hard" {
				if m.Back || m.Wind == 0 || hero(p).grace > 0 || hero(b).grace > 0 {
					t.Fatal("hard mode changed")
				}
				return
			}
			want := float32(4)
			if tc == "far" {
				want = 0
			}
			if tc == "longer" {
				want = 6
			}
			if hero(p).grace != 4 || hero(b).grace != want || m.Wind != 0 || !m.Back {
				t.Fatalf("grace %.2f / %.2f, wind %.2f, back %t", hero(p).grace, hero(b).grace, m.Wind, m.Back)
			}
			if tc != "near" {
				return
			}
			start := between(p.Entity, e)
			for i := 1; i <= 20; i++ {
				advance(t, g, 1)
				if i == 1 || i == 5 || i == 10 || i == 20 {
					t.Logf("tick %d, distance %.2f m, anim %d", i, between(p.Entity, e), e.Anim&127)
					if e.Anim&127 != proto.AnimFlee || between(p.Entity, e) <= start {
						t.Fatal("stood still after last stroke")
					}
				}
			}
			advance(t, g, 59)
			if r.hurt(p, 22, e) || r.hurt(b, 22, e) {
				t.Fatal("hit before four seconds")
			}
			advance(t, g, 3)
			if !r.hurt(p, 22, e) || !r.hurt(b, 22, e) {
				t.Fatal("protection lasted past four seconds")
			}
		})
	}
}
