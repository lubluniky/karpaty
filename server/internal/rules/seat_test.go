package rules

import (
	"math"
	"slices"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// One more in the glass: once, for the one who sits alone, looks at that window and has been there a while.
func TestThird(t *testing.T) {
	set := func(t *testing.T) (*game.Game, *Rules, *game.Player, *game.Player, *game.Entity, *[]string) {
		g, r := newGame(t, 8)
		a, b := g.Enter("a", 0), g.Enter("b", 1)
		tick(t, g, 1)
		log := &[]string{}
		r.Log = func(what string, p *game.Player) {
			if what == "third" {
				*log = append(*log, p.Name)
			}
		}
		g.Put(b, 3, 0, 1.05, 0)
		r.s.Fired["scene:go"] = true
		r.s.Engine.S = 300
		i := slices.IndexFunc(r.fix[2], func(e *game.Entity) bool {
			return r.d.types[e.Type] == "bench" && e.X < 0 && abs32(e.Z-1.4) < 0.1
		})
		return g, r, a, b, r.fix[2][i], log
	}
	v := float32(5)
	quiet := func(g *game.Game, r *Rules, p *game.Player, w *game.Entity, sec float64) {
		at := r.s.Engine.S
		for end := g.Now + sec; g.Now < end; {
			r.s.Air.Queue, r.s.Air.Free = nil, min(r.s.Air.Free, g.Now-6)
			r.s.Phase, r.s.Engine.V, r.s.Engine.S = proto.PhaseRide, v, at
			for len(r.mons) > 0 {
				r.vanish(r.mons[0])
			}
			hero(p).calm = 99
			if w != nil {
				r.look(p.Entity, w.WX, w.WZ)
			}
			tick(t, g, 0.05)
		}
	}
	for _, c := range []struct {
		name string
		do   func(g *game.Game, r *Rules, a, b *game.Player, w *game.Entity)
		sec  float64
		want int
	}{
		{"all is right", func(*game.Game, *Rules, *game.Player, *game.Player, *game.Entity) {}, 6, 1},
		{"too early", func(*game.Game, *Rules, *game.Player, *game.Player, *game.Entity) {}, 2.5, 0},
		{"the friend is near", func(g *game.Game, r *Rules, a, b *game.Player, w *game.Entity) { g.Put(b, 2, 0, 1.05, 0) }, 6, 0},
		{"a shutter", func(g *game.Game, r *Rules, a, b *game.Player, w *game.Entity) { fixed(w).Boards = 3 }, 6, 0},
		{"it stands", func(*game.Game, *Rules, *game.Player, *game.Player, *game.Entity) { v = 0 }, 6, 0},
		{"before the way began", func(g *game.Game, r *Rules, a, b *game.Player, w *game.Entity) { r.s.Fired["scene:go"] = false }, 6, 0},
		{"no light", func(g *game.Game, r *Rules, a, b *game.Player, w *game.Entity) {
			for _, e := range r.fix[2] {
				if e.Type == r.d.lamp {
					e.State &^= buildOn
					break
				}
			}
		}, 6, 0},
		{"between the places", func(g *game.Game, r *Rules, a, b *game.Player, w *game.Entity) { r.s.Engine.S = 1400 }, 6, 0},
		{"a figure just before", func(g *game.Game, r *Rules, a, b *game.Player, w *game.Entity) { r.s.Air.Figure = g.Now }, 60, 0},
		{"two minutes after a figure", func(g *game.Game, r *Rules, a, b *game.Player, w *game.Entity) { r.s.Air.Figure = g.Now }, 125, 1},
	} {
		t.Run(c.name, func(t *testing.T) {
			v = 5
			g, r, a, b, e, log := set(t)
			w := r.across(e)
			if w == nil || fixed(w).Place != "r2" {
				t.Fatal("the bench looks at another window")
			}
			r.putIn(a, 2, e.X*0.3, e.Z, 0)
			r.use(a, e, -1)
			if hero(a).Seat != e.ID {
				t.Fatal("does not sit")
			}
			c.do(g, r, a, b, w)
			quiet(g, r, a, w, c.sec)
			if len(*log) != c.want {
				t.Fatalf("%d times", len(*log))
			}
			if a.Target != e.ID || hyp(a.X-e.X, a.Z-e.Z) > 0.3 {
				t.Errorf("target %d, not the bench %d; at [%.2f %.2f]", a.Target, e.ID, a.X, a.Z)
			}
			if c.want == 0 {
				return
			}
			if quiet(g, r, a, w, 200); len(*log) != 1 {
				t.Errorf("came again: %v", *log)
			}
			if r.use(a, e, -1); hero(a).Seat != 0 || abs32(a.X) > 0.1 {
				t.Error("does not get up")
			}
			if tick(t, g, 0.2); a.Target == e.ID {
				t.Error("on their feet, but the target is still the bench")
			}
		})
	}
	t.Run("looks away", func(t *testing.T) {
		v = 5
		g, r, a, _, e, log := set(t)
		r.putIn(a, 2, e.X*0.3, e.Z, 0)
		r.use(a, e, -1)
		a.Yaw = float32(math.Pi) / 2 // over the aisle
		if quiet(g, r, a, nil, 8); len(*log) != 0 {
			t.Error("showed it to the back of a head")
		}
	})
	// Every bench of the car looks at some window.
	_, r := newGame(t, 1)
	for _, e := range r.fix[2] {
		if r.d.types[e.Type] == "bench" && r.across(e) == nil {
			t.Errorf("the bench at [%.2f %.2f] looks at a wall", e.X, e.Z)
		}
	}
}
