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

// Killed at a window or on the roof, it sinks into its coat on the snow beside the car.
func TestTheBeatenLiesOnTheGround(t *testing.T) {
	for _, mode := range []int{modeHang, modeRoof} {
		g, r := newGame(t, 1)
		quiet(r)
		a := g.Enter("a", 0)
		tick(t, g, 0.1)
		e := r.appear(modeCome, 0, 0)
		if r.grab(e, mon(e), 2); mode == modeRoof {
			g.SetFrame(e, 2, 0.6, 3.55, 0)
			r.become(e, modeRoof)
		}
		r.wound(e, 1e3, a)
		if m := mon(e); m.Mode != modeFade || e.Anim&127 != proto.AnimDie || e.Frame != 0 || e.Y != 0 {
			t.Errorf("mode %d: now %d, anim %d, car %d, y %.2f", mode, m.Mode, e.Anim&127, e.Frame, e.Y)
		}
		if _, _, z := g.LocalOf(2, e.WX, 0, e.WZ); abs32(z) > 5.2 {
			t.Errorf("mode %d: it lies at %.1f of the car", mode, z)
		}
	}
}

// Where it is and what State says are one thing in every tick of many nights.
func TestStateSaysWhere(t *testing.T) {
	seen := map[int]int{}
	for seed := range int64(3) {
		c := newPair(t, seed+1, 2, 0, "")
		for c.g.Now < 900 && !c.r.s.Done {
			c.tick(t, nil)
			for _, e := range c.r.mons {
				m := mon(e)
				if m.Mode == modeFade || m.T == 0 {
					continue
				}
				want := 0
				switch {
				case e.Frame == 0:
				case m.Mode == modeHang:
					want = monHangs
				case e.Y > 3:
					want = monRoof
				default:
					want = monInside
				}
				if seen[want]++; int(e.State)&(monHangs|monRoof|monInside) != want {
					t.Fatalf("seed %d, %.1f s: mode %d in car %d at %.1f, state %d", seed+1, c.g.Now, m.Mode, e.Frame, e.Y, e.State)
				}
			}
		}
	}
	if seen[monHangs] == 0 || seen[monInside] == 0 || seen[monRoof] == 0 {
		t.Errorf("not all of it has happened: %v", seen)
	}
}

// Thrown off the train by an axe or by the light, it lies where it fell for more than a second:
// no walking backwards while it still sits in the snow.
func TestTheThrownOffLies(t *testing.T) {
	for _, how := range []string{"window", "roof", "light"} {
		g, r := newGame(t, 1)
		quiet(r)
		r.s.T, r.s.Lone = r.stopDef().Quiet+60, 99
		a := g.Enter("a", 0)
		tick(t, g, 0.1)
		hero(a).Off = how != "light"
		e := r.appear(modeCome, 0, 0)
		if r.grab(e, mon(e), 2); how == "roof" {
			g.SetFrame(e, 2, 0.6, 3.55, 0)
			r.become(e, modeRoof)
		}
		m := mon(e)
		if m.Knocks = 0; how == "light" {
			g.Put(a, 2, 0, 1.05, e.Z)
			for range 5 * game.Rate {
				quiet(r)
				m.Cool = 1
				if r.look(a.Entity, e.WX, e.WZ); e.Frame == 0 {
					break
				}
				tick(t, g, 0.05)
			}
			hero(a).Off = true
		} else {
			r.wound(e, 1, a)
		}
		if e.Frame != 0 || e.Anim&127 != proto.AnimStunned {
			t.Fatalf("%s: car %d, anim %d", how, e.Frame, e.Anim&127)
		}
		x, z, lay := e.X, e.Z, 0
		for ; lay < 3*game.Rate && e.Anim&127 == proto.AnimStunned; lay++ {
			if hyp(e.X-x, e.Z-z) > 0.05 {
				t.Fatalf("%s: it slid %.2f m in %.2f s", how, hyp(e.X-x, e.Z-z), float64(lay)/game.Rate)
			}
			quiet(r)
			tick(t, g, 0.05)
		}
		if s := float64(lay) / game.Rate; s < 1.1 || s > 1.5 {
			t.Errorf("%s: it lay %.2f s", how, s)
		}
	}
}
