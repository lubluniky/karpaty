package game

import (
	"math/rand/v2"
	"testing"

	"karpaty/internal/proto"
)

// What PreviewStep says of a copy some ticks ahead is where Step takes the monster, and asking moves nobody.
func TestPreviewStep(t *testing.T) {
	const ahead = 4
	r, bent, up := rand.New(rand.NewPCG(7, 7)), 0, 0
	for i := range 6 {
		g, out, _ := village(t, float32(i)*0.67, float32(i%5)*0.21)
		spawn := func(u, v, rad float32) *Entity {
			x, z := out(u, v)
			e := g.Spawn(proto.KindMonster, 0, x, z)
			e.R = rad
			return e
		}
		spawn(5, 0, 0.5)
		wall := spawn(-6, 0, 0.8)
		wall.Solid = true
		for range 3000 {
			e := spawn(r.Float32()*24-10, r.Float32()*16-8, 0.35)
			e.Y = r.Float32() * 1.2
			dx, dz := r.Float32()*0.8-0.4, r.Float32()*0.8-0.4
			was, all, c := *e, len(g.grid[e.cell]), *e
			for range ahead {
				c.X, c.Y, c.Z = g.PreviewStep(&c, dx, dz)
			}
			if *e != was || len(g.grid[e.cell]) != all {
				t.Fatalf("the monster was moved by the question: %+v, was %+v", *e, was)
			}
			for range ahead {
				g.Step(e, dx, dz)
			}
			if e.X != c.X || e.Y != c.Y || e.Z != c.Z {
				t.Fatalf("Step went to %v %v %v, PreviewStep said %v %v %v", e.X, e.Y, e.Z, c.X, c.Y, c.Z)
			}
			if hyp(e.X-was.X-dx*ahead, e.Z-was.Z-dz*ahead) > 0.01 {
				bent++
			}
			if e.Y != was.Y {
				up++
			}
			g.Remove(e)
		}
		p := &Entity{ID: 9, Frame: 2, X: 0.3, Y: 1, Z: 2}
		if x, y, z := g.PreviewStep(p, 0.5, -0.5); x != 0.8 || y != 1 || z != 1.5 {
			t.Fatalf("in the car: %v %v %v", x, y, z)
		}
	}
	if bent < 1000 || up < 1000 {
		t.Fatalf("too little was in the way: turned %d times, %d times up or down", bent, up)
	}
	t.Logf("turned %d, up or down %d of 18000", bent, up)
}
