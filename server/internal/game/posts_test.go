package game

import (
	"math"
	"testing"

	"karpaty/internal/proto"
)

// A water tank on four posts: one alone, and three at once as they come, get round them from any side.
func TestPosts(t *testing.T) {
	for i := range 12 {
		t.Run("", func(t *testing.T) {
			t.Parallel()
			yaw, shift := float32(i)*0.55, float32(i%6)*0.17
			g, out, base := village(t, yaw, shift)
			y1 := base + 4
			var posts []box
			for _, p := range [][2]float32{{-1.4, -12}, {1.4, -12}, {-1.4, -14.8}, {1.4, -14.8}} {
				x, z := out(p[0], p[1])
				posts = append(posts, box{X: x, Z: z, HX: 0.2, HZ: 0.2, Yaw: yaw, Y0: base, Y1: &y1})
			}
			g.Map.boxes, g.Map.boxAt, g.Map.gate = nil, nil, nil
			for k := range g.Map.nav {
				g.Map.nav[k] &^= navNear
			}
			g.Map.raise(posts, nil)
			p := g.Enter("a", 0)
			for _, r := range []float32{0.35, 0.45} {
				for k := range 24 {
					a := float64(k) * math.Pi / 12
					s, c := float32(math.Sin(a)), float32(math.Cos(a))
					x, z := out(6*s, -13.4+6*c)
					g.Put(p, 0, x, 0, z)
					var es []*Entity
					for j := range 1 + k%2*2 {
						o := float32(j) * 1.1
						mx, mz := out(-6*s+c*o, -13.4-6*c-s*o)
						e := g.Spawn(proto.KindMonster, 1, mx, mz)
						e.R = r
						es = append(es, e)
					}
					n, first := 0, -1
					for ; n < 200 && first < 0; n++ {
						g.Tick++
						for j, e := range es {
							if g.Chase(e, p.Entity, 4, 0.05) == Arrived {
								first = j
							}
						}
					}
					if s := float32(n) / 20; s > 5 {
						t.Errorf("turned %.2f, r %.2f, %d of them from %d°: %.1f s, stands at %.2f %.2f from the middle", yaw, r, len(es), k*15, s, es[0].X-g.Map.boxes[0].X, es[0].Z-g.Map.boxes[0].Z)
					}
					for _, e := range es {
						g.Remove(e)
					}
				}
			}
		})
	}
}
