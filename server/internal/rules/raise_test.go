package rules

import (
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// A friend raises the one who fell while three of them stand around, on the snow and in the car
// on the way: nobody strikes the raised one for some seconds, and those around go away.
func TestRestAfterARaise(t *testing.T) {
	for _, ride := range []bool{false, true} {
		for seed := range int64(20) {
			g, r := newGame(t, seed+1)
			a, b := g.Enter("a", 0), g.Enter("b", 1)
			tick(t, g, 0.1)
			quiet(r)
			var l []*game.Entity
			if ride {
				rideAt(r, 8)
				r.seat(a)
				g.Put(b, a.Frame, a.X, a.Y, 0)
			} else {
				r.s.Phase, r.s.T = proto.PhaseStop, r.stopDef().Quiet+1
				x, z := beside(g, 3, 12)
				g.Put(a, 0, x, 0, z)
				g.Put(b, 0, x+1.5, 0, z)
			}
			hero(a).HP, hero(a).Down = 0, 1
			for i := range 3 {
				if ride {
					e := r.appear(modeIn, a.WX, a.WZ)
					g.SetFrame(e, a.Frame, 0, a.Y, float32(i)-1)
					l = append(l, e)
				} else {
					l = append(l, r.appear(modeCome, a.X+float32(i)-1, a.Z+1.2))
				}
			}
			r.raiseHero(a, r.d.Down.HP, b)
			hp, near := hero(a).HP, float32(99)
			for i := range 4*game.Rate - 4 {
				hero(b).HP = 100
				tick(t, g, 1.0/game.Rate)
				if hero(a).HP < hp {
					t.Fatalf("ride %t, seed %d: struck %.1f s after they were raised", ride, seed+1, float32(i)/game.Rate)
				}
			}
			for _, e := range l {
				near = min(near, between(a.Entity, e))
			}
			if !ride && near < 2.4 {
				t.Errorf("seed %d: one of them stayed %.1f m away", seed+1, near)
			}
		}
	}
}

// A late arrival wasn't in the circle at the instant of the rescue.
// Test both seats, including the 1.4 s gap observed by the live pair.
func TestRestForRescuer(t *testing.T) {
	for _, mode := range []uint8{1, 2} {
		for _, ticks := range []int{28, 4*game.Rate - 1, 4*game.Rate + 2} {
			g, r, a, b := castForTest(t, ranger, medic)
			g.World.Mode = mode
			quiet(r)
			x, z := beside(g, 6, 0)
			g.Put(a, 0, x, 0, z)
			g.Put(b, 0, x, 0, z+1)
			hero(a).HP, hero(a).Down = 0, 1
			late := r.appear(modeCome, x, z+r.d.Down.BreathNear+1)
			close := r.appear(modeCome, x, z+2)
			m := mon(close)
			m.Known = 3
			r.look(b.Entity, x, z+2)
			if !r.blow(close, m, r.d.md(close.Type), b, sight{}, .05) || m.Wind <= 0 {
				t.Fatal("expected a committed swing near the rescuer")
			}
			r.raiseHero(a, r.d.Down.HP, b)
			if m.Wind > 0 || !m.Back || mon(late).Back {
				t.Fatal("retreat should cancel only the nearby swing")
			}
			for range ticks {
				g.Now += 1.0 / game.Rate
				r.heroes(1.0 / game.Rate)
			}
			g.SetFrame(late, 0, b.WX, 0, b.WZ+1)
			wantHit := ticks >= 4*game.Rate
			for _, p := range []*game.Player{a, b} {
				hp := hero(p).HP
				if hit := r.hurt(p, 22, late); hit != wantHit || (hero(p).HP < hp) != wantHit {
					t.Errorf("mode %d, tick %d, rescuer %t: hit %t, hp %.1f -> %.1f", mode, ticks, p == b, hit, hp, hero(p).HP)
				}
			}
		}
	}
}
