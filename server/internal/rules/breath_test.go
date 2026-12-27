package rules

import (
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// One of the two falls among three of them: for some seconds nobody strikes the other one.
func TestBreathAfterAFall(t *testing.T) {
	for seed := range int64(20) {
		g, r := newGame(t, seed+1)
		a, b := g.Enter("a", 0), g.Enter("b", 1)
		tick(t, g, 0.1)
		r.s.Phase, r.s.T = proto.PhaseStop, r.stopDef().Quiet+1
		x, z := beside(g, 3, 12)
		g.Put(a, 0, x, 0, z)
		g.Put(b, 0, x+1.5, 0, z)
		var e *game.Entity
		for i := range 3 {
			e = r.appear(modeCome, x+float32(i), z+1.2)
		}
		hero(a).grace, hero(b).grace = 0, 0
		r.hurt(a, 999, e)
		if hero(a).Down == 0 {
			t.Fatal("not down")
		}
		hp := hero(b).HP
		tick(t, g, float64(r.d.Down.Breath)-0.2)
		if hero(b).HP < hp-1 {
			t.Errorf("seed %d: struck at once, %.0f of %.0f", seed+1, hero(b).HP, hp)
		}
	}
}
