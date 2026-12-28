package rules

import (
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The quest invites both to sit as soon as the light is back. At that
// instant a guest may already be inside, one tick from landing a blow.
func TestCalmLight(t *testing.T) {
	for _, tc := range []string{"inside", "legacy", "dark", "hard", "after", "drag", "ground", "call", "key"} {
		t.Run(tc, func(t *testing.T) {
			crew, _ := newTunnel(t, 403, 2, 0, "")
			g, r := crew.g, crew.r
			c := r.play.(*ch3)
			g.World.Mode = 1
			r.s.Phase = proto.PhaseStop
			if tc == "hard" {
				g.World.Mode = 2
			}
			if tc == "legacy" {
				g.World.Mode = 0
			}
			a, b := g.Players[0], g.Players[1]
			a.Who, b.Who = stoker, ranger
			r.putIn(a, 2, -.9, 1.4, 0)
			r.putIn(b, 2, .1, 1.4, 0)
			e := r.appear(modeIn, a.WX+1, a.WZ)
			g.SetFrame(e, 2, -.9, r.d.train.Frames[1].Floor, .45)
			m := mon(e)
			m.Entry = -1
			m.Prey, e.Target, m.Wind = a.ID, a.ID, .01
			if tc == "key" {
				a.Who = attendant
				for _, o := range r.doors {
					if o.Frame == 2 {
						o.State &^= buildOpen
					}
				}
				r.skill(a).Active = g.Now + 10
				r.skill(a).GuardFrame = 2
			}
			if tc == "call" {
				m.Call = callMark{Until: g.Now + 6, Frame: 2, X: a.X, Z: a.Z}
			}
			if tc == "drag" || tc == "ground" {
				g.SetFrame(e, 0, a.WX+4, 0, a.WZ)
				m.Mode = modeCome
				if tc == "drag" {
					m.Mode = modeDrag
					hero(a).Held = true
					hero(a).Down = 1
				}
			}
			if tc != "dark" {
				put(b.Self.Slots, c.item, 1, 1)
				var lamp *game.Entity
				for _, l := range r.fix[2] {
					if l.Type == r.d.lamp && l.Z > 0 {
						lamp = l
						break
					}
				}
				if lamp == nil || !c.fix(b, lamp) || !r.quietHands() {
					t.Fatal("missing or inactive lamp")
				}
			}
			if tc == "after" {
				c.s.In.Phase = inDone
			}
			before := hero(a).HP
			z := e.Z
			r.monsters(1.0 / game.Rate)
			if tc == "dark" || tc == "hard" || tc == "after" {
				if m.Mode == modeFlee || hero(a).HP >= before {
					t.Fatalf("unrelated swing lost, mode %d, health %.1f", m.Mode, hero(a).HP)
				}
				return
			}
			if m.Mode != modeFlee || m.Wind != 0 || m.Call.Until != 0 || hero(a).Held || hero(a).HP != before {
				t.Fatalf("ordinary pursuit continued, mode %d, health %.1f, wind %.2f, held %t", m.Mode, hero(a).HP, m.Wind, hero(a).Held)
			}
			if tc == "key" {
				for i := 0; i < 10*game.Rate; i++ {
					if e.Frame != 2 || hero(a).HP != before || r.s.Stats.Broken != 0 {
						t.Fatalf("passed a locked exit in tick %d, frame %d, hp %.1f", i, e.Frame, hero(a).HP)
					}
					g.Now += 1.0 / game.Rate
					r.monsters(1.0 / game.Rate)
				}
				r.skill(a).Active = 0
				for i := 0; i < 8*game.Rate && e.Frame != 0; i++ {
					r.monsters(1.0 / game.Rate)
				}
				if e.Frame != 0 || r.s.Stats.Broken != 0 {
					t.Fatalf("did not leave by door after unlock: frame %d, broken %d", e.Frame, r.s.Stats.Broken)
				}
			}
			if tc == "inside" {
				if e.Frame != 2 || e.Z == z {
					t.Fatalf("no first step to an exit: frame %d, z %.2f", e.Frame, e.Z)
				}
				for i := 0; i < 8*game.Rate && e.Frame != 0; i++ {
					r.monsters(1.0 / game.Rate)
				}
				if e.Frame != 0 || r.s.Stats.Broken != 0 || hero(a).HP != before {
					t.Fatalf("frame %d, broken %d, hp %.1f", e.Frame, r.s.Stats.Broken, hero(a).HP)
				}
			}
		})
	}
}

// A locked door should make the pursuer wait at the far end of the aisle,
// facing the door, not within arm's reach of the pair.
func TestCalmLightAisle(t *testing.T) {
	for _, tc := range []string{"locked", "blocked", "both", "open"} {
		t.Run(tc, func(t *testing.T) {
			crew, _ := newTunnel(t, 403, 2, 0, "")
			g, r := crew.g, crew.r
			g.World.Mode = 1
			r.s.Phase = proto.PhaseStop
			r.play.(*ch3).s.Lit = true
			a, b := g.Players[0], g.Players[1]
			a.Who, b.Who = attendant, stoker
			r.putIn(a, 2, 0, 1.5, 0)
			r.putIn(b, 2, -.1, .35, 0)
			z, want := float32(2.5), float32(1)
			if tc == "blocked" || tc == "open" {
				z, want = .45, -1
				r.putIn(b, 2, .1, 2.4, 0)
			}
			if tc == "both" {
				r.putIn(b, 2, -.22, 3.35, 0)
			}
			for _, o := range r.doors {
				if o.Frame == 2 {
					o.State &^= buildOpen
				}
			}
			if tc != "open" {
				r.skill(a).Active = g.Now + 10
				r.skill(a).GuardFrame = 2
			}
			e := r.appear(modeIn, a.WX, a.WZ)
			g.SetFrame(e, 2, 0, r.d.train.Frames[1].Floor, z)
			const dt = 1.0 / game.Rate
			for i := 0; i < 9*game.Rate; i++ {
				r.monsters(dt)
				g.Now += dt
				if e.Frame == 0 {
					if tc != "open" {
						t.Fatal("walked through a lock")
					}
					break
				}
				if i == 0 && (e.Z-z)*want <= 0 {
					t.Fatalf("first step %.2f to %.2f, direction %.0f", z, e.Z, want)
				}
				for _, p := range g.Players {
					if hyp(e.X-p.X, e.Z-p.Z) < .4 {
						t.Fatalf("crossed a player at tick %d: %.2f %.2f", i, e.X, e.Z)
					}
				}
				wx, _, wz := g.WorldOf(2, 0, e.Y, 4.3*want)
				if i >= 4*game.Rate && (e.Z*want < 3.75 || e.Z*want > 4.24 || r.turn(e, wx, wz) > .25) {
					t.Fatalf("waiting at %.2f %.2f, yaw %.2f", e.X, e.Z, e.Yaw)
				}
			}
			r.skill(a).Active = 0
			for i := 0; i < 3*game.Rate && e.Frame != 0; i++ {
				r.monsters(dt)
			}
			if e.Frame != 0 || r.s.Stats.Broken != 0 || hero(a).HP != 100 || hero(b).HP != 100 {
				t.Fatal("unsafe exit")
			}
		})
	}
}
