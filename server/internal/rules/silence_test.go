package rules

import (
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// They came along inside, on the roof, at a window and beside the train. The new stop is silent:
// all of them go away, and nobody strikes till the silence ends.
func TestTheNewStopIsSilent(t *testing.T) {
	for seed := range int64(20) {
		g, r := newGame(t, seed+1)
		a, b := g.Enter("a", 0), g.Enter("b", 1)
		tick(t, g, 0.1)
		g.Put(a, 1, 0.3, 1.05, -1.8)
		g.Put(b, 1, -0.3, 1.05, -1.8)
		hero(a).Off, hero(b).Off = true, true
		r.s.Phase, r.s.Stop = proto.PhaseRide, 0
		r.s.Engine.S, r.s.Engine.V, r.s.Engine.Hand = r.ch.Track.Stops[1].S, 0, false
		tick(t, g, 0.05)
		var all []*game.Entity
		for i, mode := range []int{modeIn, modeIn, modeIn, modeRoof, modeHang, modeHang, modeCome, modeJump} {
			x, z := beside(g, 3, float32(i)-4)
			e := r.appear(mode, x, z)
			switch mode {
			case modeIn:
				g.SetFrame(e, uint8(1+i), 0, 1.05, 1)
				if i == 0 {
					g.SetFrame(e, 1, 0, 1.05, -0.9) // behind their backs
				}
			case modeRoof:
				g.SetFrame(e, 2, 0, 3.55, 0)
			case modeHang:
				r.grab(e, mon(e), i+2)
				mon(e).Knocks = i % 2
			}
			all = append(all, e)
		}
		r.s.Phase = proto.PhaseRide
		r.halt()
		if r.s.Stop != 1 || r.s.T != 0 {
			t.Fatalf("stop %d, T %.1f", r.s.Stop, r.s.T)
		}
		out := 0.0
		for r.s.T < r.stopDef().Quiet-1 {
			tick(t, g, 0.05)
			in := false
			for _, e := range r.mons {
				in = in || e.Frame != 0
				if m := mon(e); m.Mode != modeFlee && m.Mode != modeWatch && m.Mode != modeQueue && m.Mode != modeFade {
					t.Fatalf("seed %d, %.1f s: mode %d in the silence", seed+1, r.s.T, m.Mode)
				}
			}
			if in {
				out = float64(r.s.T)
			}
		}
		if hero(a).HP < 100 || hero(b).HP < 100 {
			t.Errorf("seed %d: struck in the silence, %.0f and %.0f", seed+1, float64(hero(a).HP), float64(hero(b).HP))
		}
		if out > 9 {
			t.Errorf("seed %d: the last one left the train after %.1f s", seed+1, out)
		}
		for _, e := range all {
			if e.Alive() && g.Get(e.ID) == e && mon(e).Mode != modeFlee {
				t.Errorf("seed %d: one is still here, mode %d", seed+1, mon(e).Mode)
			}
		}
	}
}

// One that comes from behind and was never seen whispers first and waits; the second blow of the
// same one, or the first of one they have seen, does not.
func TestTheUnseenGivesASign(t *testing.T) {
	for _, seen := range []bool{false, true} {
		g, r := newGame(t, 3)
		quiet(r)
		r.s.T, r.s.Lone = r.stopDef().Quiet+60, 99
		a := g.Enter("a", 0)
		tick(t, g, 0.1)
		x, z := beside(g, 9, 0)
		g.Put(a, 0, x, 0, z)
		hero(a).Off = true
		e := r.appear(modeCome, x+1.6, z)
		mon(e).Prey = a.ID
		if seen {
			r.look(a.Entity, e.WX, e.WZ)
			tick(t, g, 0.05)
		}
		sign, up, blows := 0.0, 0.0, 0
		hp := hero(a).HP
		for range 12 * game.Rate {
			quiet(r)
			g.SetFrame(a.Entity, 0, x, 0, z)
			r.look(a.Entity, 2*x-e.WX, 2*z-e.WZ)
			was := mon(e).Known
			tick(t, g, 0.05)
			if was == 0 && mon(e).Known != 0 {
				sign = g.Now
			}
			if mon(e).Wind > 0 && up == 0 {
				up = g.Now
			}
			if hero(a).HP < hp {
				blows++
			}
			if hp = hero(a).HP; blows == 2 {
				break
			}
		}
		if blows == 0 || up == 0 {
			t.Fatalf("seen %v: it never struck", seen)
		}
		if seen == (sign != 0) || !seen && (up-sign < 1.4 || up-sign > 3) {
			t.Errorf("seen %v: the sign at %.2f, the arm at %.2f", seen, sign, up)
		}
	}
}
