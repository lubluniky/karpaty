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

// Those who come because somebody followed the mavka wait while the siege is full, and still come, both of them.
func TestGuestsWaitForRoom(t *testing.T) {
	for seed := range 10 {
		g, r := ch2Game(t)
		g.Rand.Seed(int64(seed))
		a, b := g.Enter("a", 0), g.Enter("b", 1)
		c := r.play.(*ch2)
		q, _ := g.Point("shed_out")
		g.Put(a, 0, q.X, 0, q.Z)
		g.Put(b, 0, q.X+1, 0, q.Z)
		c.s.Shown, c.s.Kept = 255, true // she herself does not come
		tick(t, g, 0.1)
		x, z := beside(g, 3, 25)
		for range 3 {
			r.appear(modeCome, x, z)
		}
		c.s.Guests, c.s.Wait = 2, 0
		for range 200 {
			for _, e := range r.mons {
				if m := mon(e); m.Mode == modeCome {
					m.Stun = 9
				}
			}
			hero(a).HP, hero(b).HP = 100, 100
			tick(t, g, 0.05)
		}
		if c.s.Guests != 2 {
			t.Fatalf("seed %d: %d left to come among three", seed, c.s.Guests)
		}
		for len(r.mons) > 0 {
			r.vanish(r.mons[0])
		}
		for end := g.Now + 60; g.Now < end && c.s.Guests > 0; {
			hero(a).HP, hero(b).HP = 100, 100
			a.Yaw += 0.1 // they look around
			b.Yaw += 0.1
			tick(t, g, 0.05)
		}
		if c.s.Guests != 0 {
			t.Errorf("seed %d: %d never came", seed, c.s.Guests)
		}
	}
}
