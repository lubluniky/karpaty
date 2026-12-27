package rules

import (
	"math/rand"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Two who board no window, keep the flashlights off and look ahead from the cab arrive at the tree
// with guests aboard. The quiet of a new stop is quiet for them too: nobody hits them in it.
func TestQuietAtTheStop(t *testing.T) {
	aboard, games := 0, 0
	for seed := int64(1); seed <= 12; seed++ {
		g, r := newGame(t, seed)
		var bots [2]*bot
		for i := range bots {
			bots[i] = &bot{g: g, r: r, p: g.Enter("ab"[i:i+1], uint8(i)), skill: 1, target: -1, rnd: rand.New(rand.NewSource(seed*2 + int64(i)))}
		}
		for g.Now < 1500 && (r.s.Phase == proto.PhaseStop || r.s.Engine.S < 150) {
			for _, b := range bots {
				b.tick()
			}
			advance(t, g, 1)
		}
		for _, w := range r.wins {
			w.State &^= buildBoarded
		}
		halt, before := 0.0, 0
		r.Log = func(what string, p *game.Player) {
			switch {
			case what == "halt" && r.s.Stop == 1 && halt == 0:
				halt, games, aboard = g.Now, games+1, aboard+before
			case what == "hurt" && halt != 0:
				t.Errorf("seed %d: hit %.1f s after the train stood", seed, g.Now-halt)
			}
		}
		e := &r.s.Engine
		for g.Now < 1500 && (halt == 0 || g.Now-halt < float64(r.stopDef().Quiet)-1) {
			for i, b := range bots {
				if p := b.p; hero(p).Down == 0 {
					if p.Frame != 1 {
						g.Put(p, 1, 0.5*float32(2*i-1), r.d.train.Frames[0].Floor, -1.7)
					}
					p.Yaw, hero(p).Off = 0.1*float32(g.Tick/20%2), true // the hands are not off, see away
				}
			}
			if halt == 0 {
				e.Fire, e.Pressure, e.Hand = 80, 80, false
				if e.Throttle, e.Brake = 80, 0; e.S > 1400 {
					if e.Throttle, e.Brake = 0, 50; e.V < 1 && e.S < 1474 {
						e.Throttle, e.Brake = 40, 0
					}
				}
			}
			before = 0
			for _, m := range r.mons {
				if m.Frame != 0 {
					before++
				}
			}
			advance(t, g, 1)
		}
	}
	if games != 12 || aboard == 0 {
		t.Fatalf("%d games came to the tree with %d aboard: it proves nothing", games, aboard)
	}
	t.Logf("%d games, %d aboard when the train stood", games, aboard)
}
