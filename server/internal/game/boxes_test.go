package game

import (
	"math"
	"testing"

	"karpaty/internal/proto"
)

// A hut of thin walls, turned, 6 by 6 m with a door a metre wide, and a platform a metre high with stairs.
func village(t *testing.T, yaw, shift float32) (g *Game, out func(x, z float32) (float32, float32), base float32) {
	g = fresh(t, 0)
	p := &g.Pose[2]
	cx, _, cz := p.Out(40, 0, 0)
	cx, cz = float32(idx(cx))+shift, float32(idx(cz))+shift
	g.NearObjects(cx, cz, 30, func(i int, _ *Object) bool { g.SetObject(i, 1, 0); return true })
	for x := cx - 25; x < cx+25; x++ { // level ground
		for z := cz - 25; z < cz+25; z++ {
			m := g.Map
			m.height[m.here(idx(x), idx(z))*(tile+1)*(tile+1)+(idx(z)&(tile-1))*(tile+1)+idx(x)&(tile-1)] = 10000
			if idx(x)&(tile-1) == 0 {
				m.height[m.here(idx(x)-1, idx(z))*(tile+1)*(tile+1)+(idx(z)&(tile-1))*(tile+1)+tile] = 10000
			}
			if idx(z)&(tile-1) == 0 {
				m.height[m.here(idx(x), idx(z)-1)*(tile+1)*(tile+1)+tile*(tile+1)+idx(x)&(tile-1)] = 10000
			}
		}
	}
	base = g.Height(cx, cz)
	s64, c64 := math.Sincos(float64(yaw))
	s, c := float32(s64), float32(c64)
	out = func(u, v float32) (float32, float32) { return cx + u*c + v*s, cz + v*c - u*s }
	mk := func(u, v, hx, hz, y0, y1 float32) box {
		x, z := out(u, v)
		y1 += base
		return box{X: x, Z: z, HX: hx, HZ: hz, Yaw: yaw, Y0: base + y0, Y1: &y1}
	}
	stairs := mk(10, 4.5, 0.8, 1.5, 0, 0)
	stairs.Y, stairs.Axis = base+1, "z" // from the platform down
	deck := mk(10, 0, 3, 3, 0, 0)
	deck.Y, deck.Y1 = base+1, nil
	g.Map.raise([]box{
		mk(0, -3, 3, 0.06, 0, 2.6), mk(-3, 0, 0.06, 3, 0, 2.6), mk(3, 0, 0.06, 3, 0, 2.6),
		mk(-1.75, 3, 1.25, 0.06, 0, 2.6), mk(1.75, 3, 1.25, 0.06, 0, 2.6), mk(0, 3, 0.5, 0.06, 2.1, 2.6), // the door and what is over it
	}, []box{deck, stairs})
	return
}

func TestDoorsAndStairs(t *testing.T) {
	for i := range 10 {
		t.Run("", func(t *testing.T) {
			t.Parallel()
			yaw, shift := float32(i)*0.67, float32(i%5)*0.21
			g, out, base := village(t, yaw, shift)
			p := g.Enter("a", 0)
			for _, c := range []struct {
				name           string
				u, v, y        float32 // where the hero stands
				mu, mv         float32 // where the monster is at first
				within, atMost float32 // seconds
			}{
				{"into the hut from behind", 0, -1, 0, 0, -8, 3, 9},
				{"leaning on the wall from within", 0, -2.62, 0, 0, -8, 3, 9},
				{"out of the hut", 0, -3.5, 0, 0, -1, 1.5, 8},
				{"up the stairs", 10, -2, 1, 10, -8, 2.5, 12},
				{"down from the platform", 10, -5, 0, 10, -2, 0.3, 9},
			} {
				x, z := out(c.u, c.v)
				g.Put(p, 0, x, c.y, z)
				mx, mz := out(c.mu, c.mv)
				e := g.Spawn(proto.KindMonster, 1, mx, mz)
				e.R = 0.3
				n := 0
				for ; n < 260 && g.Chase(e, p.Entity, 4, 0.05) != Arrived; n++ {
					g.Tick++
					for j := range g.Map.boxes {
						b := &g.Map.boxes[j]
						if u, v := b.local(e.X, e.Z); max(u, -u) < b.HX && max(v, -v) < b.HZ && b.topAt(u, v) > base+e.Y+stepUp && b.Y0 < base+e.Y+tall {
							t.Fatalf("%d %s: stands in box %d", i, c.name, j)
						}
					}
				}
				if s := float32(n) / 20; s < c.within || s > c.atMost {
					t.Errorf("turned %.2f, %s: %.1f s, wanted %.1f–%.1f; stands %.2f high", yaw, c.name, s, c.within, c.atMost, e.Y)
				}
				if d := e.Y - c.y; n < 260 && (d > 0.5 || d < -0.5) {
					t.Errorf("turned %.2f, %s: stands %.2f high, the hero %.2f", yaw, c.name, e.Y, c.y)
				}
				g.Remove(e)
			}
			see := func(u1, v1, u2, v2 float32) bool {
				x1, z1 := out(u1, v1)
				x2, z2 := out(u2, v2)
				return g.Sees(x1, z1, x2, z2)
			}
			if see(0, -1, 0, -8) || see(0, -8, 0, -1) || !see(0, 0, 0, 7) || !see(-8, -8, 2, -8) || !see(10, 0, 10, -8) {
				t.Errorf("turned %.2f: sees %v %v, through the door %v, outside %v, from the platform %v", yaw, see(0, -1, 0, -8), see(0, -8, 0, -1), see(0, 0, 0, 7), see(-8, -8, 2, -8), see(10, 0, 10, -8))
			}
			x, z := out(10, 1)
			if e := g.Spawn(proto.KindItem, 0, x, z); e.Y != 1 {
				t.Errorf("a thing on the platform is %.2f high", e.Y)
			}
			x, z = out(0, 2)
			a, b := &flow{cx: idx(x), cz: idx(z), x: x, z: z}, &flow{cx: idx(x), cz: idx(z)}
			g.flood(a)
			if g.Map.gate[g.Map.at(x, z)] == 0 {
				g.slow(b)
				for k := range a.dist {
					if a.dist[k] != b.dist[k] {
						t.Fatalf("cell %d: %d, was %d", k, a.dist[k], b.dist[k])
					}
				}
			}
		})
	}
}
