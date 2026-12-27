package rules

import (
	"testing"

	"karpaty/internal/proto"
)

// As many are after them as the siege allows, and they walk into one that only looks on: it does not join in.
// While there is room for it, it comes.
func TestNoFourth(t *testing.T) {
	for _, room := range []int{1, 0} {
		g, r := newGame(t, 5)
		a, b := g.Enter("a", 0), g.Enter("b", 1)
		tick(t, g, 0.1)
		r.s.Phase, r.s.T = proto.PhaseStop, r.stopDef().Quiet+1
		step, _, _ := r.siegeNow()
		n := max(step.Max, 3) - room
		x, z := beside(g, 3, 12)
		g.Put(a, 0, x, 0, z)
		g.Put(b, 0, x+1, 0, z)
		for range n {
			mon(r.appear(modeCome, x+14, z)).Stun = 9 // busy elsewhere
		}
		e := r.appear(modeWatch, x+4.5, z)
		came := false
		for range 20 {
			tick(t, g, 0.05)
			came = came || mon(e).Mode == modeCome
		}
		if came != (room > 0) {
			t.Errorf("%d are after them, room for %d, one more is met: it came %v", n, room, came)
		}
	}
}
