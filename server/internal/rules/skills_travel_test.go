package rules

import (
	"flag"
	"testing"

	"karpaty/internal/proto"
)

var rosterSaves = flag.Bool("rostersaves", false, "check saves at each chapter with every pair in both modes")

// This exercises the chapter boundary and a real save at each stop. The
// bot matrix separately plays each chapter from its beginning to its end.
func TestSkillJourney(t *testing.T) {
	_, defs := newGame(t, 22)
	n := 0
	for _, pair := range defs.d.roster.Pairs {
		for _, mode := range []uint8{1, 2} {
			if !*rosterSaves && (pair.ID != 7 || mode != 2) {
				continue
			}
			g, r := newGame(t, 22)
			p, q := g.Enter("a", 0), g.Enter("b", 1)
			g.Do(p, &proto.Act{Do: proto.DoMode, N: uint16(mode)})
			g.Do(p, &proto.Act{Do: proto.DoChoose, Item: 1, N: uint16(pair.A)})
			g.Do(q, &proto.Act{Do: proto.DoChoose, Item: 1, N: uint16(pair.B)})
			g.Do(q, &proto.Act{Do: proto.DoChoose, Item: 3})
			for ch := uint8(1); ch <= 5; ch++ {
				if ch > 1 {
					g.Travel(ch)
					if err := g.Advance(); err != nil {
						t.Fatal(err)
					}
					g.Do(p, &proto.Act{Do: proto.DoReady})
					g.Do(q, &proto.Act{Do: proto.DoReady})
				}
				if r.s.Skills.Pair != 0 || p.Self.Cool != 0 || q.Self.Cool != 0 {
					t.Fatal("old effect at chapter entry")
				}
				if !r.quietHands() {
					g.Do(p, &proto.Act{Do: proto.DoAbility})
					g.Do(q, &proto.Act{Do: proto.DoAbility})
					if !r.linked(pair.ID) {
						t.Fatalf("chapter %d pair %d did not act", ch, pair.ID)
					}
				}
				before := r.s.Skills
				g, r = roadGame(t, false, keepSave(t, g))
				// Come back in the opposite order.
				q, p = g.Enter("b", 1), g.Enter("a", 0)
				if g.World.Chapter != ch || g.World.Mode != mode || p.Who != pair.A || q.Who != pair.B || before != r.s.Skills {
					t.Fatalf("save ch %d pair %d: got ch %d, mode %d, players %d %d, pair %d", ch, pair.ID, g.World.Chapter, g.World.Mode, p.Who, q.Who, r.s.Skills.Pair)
				}
				n++
			}
		}
	}
	t.Logf("%d chapter saves restored", n)
}
