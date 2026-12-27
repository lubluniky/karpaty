package game

import (
	"os"
	"testing"

	"karpaty/internal/proto"
)

// slow is the old way to fill a flow, a question to the map for every neighbour.
func (g *Game) slow(f *flow) {
	for i := range f.dist {
		f.dist[i] = far
	}
	x0, z0 := f.cx-span/2, f.cz-span/2
	open := func(lx, lz int) bool {
		if lx < 0 || lz < 0 || lx >= span || lz >= span {
			return false
		}
		i := g.Map.cell(lx+x0, lz+z0)
		return g.Map.nav[i]&(navWalk|navTrain) == navWalk && g.Map.solid[i] == 0
	}
	s := span/2*span + span/2
	f.dist[s] = 0
	for q := []int{s}; len(q) > 0; q = q[1:] {
		c := q[0]
		lx, lz := c%span, c/span
		for dz := -1; dz <= 1; dz++ {
			for dx := -1; dx <= 1; dx++ {
				if dx == 0 && dz == 0 || !open(lx+dx, lz+dz) {
					continue
				}
				w := 10
				if dx != 0 && dz != 0 {
					if w = 14; !open(lx+dx, lz) || !open(lx, lz+dz) {
						continue
					}
				}
				if i := g.Map.cell(lx+x0, lz+z0); g.Map.gate != nil {
					if b := g.Map.gate[i]; b&bit(dx, dz) != 0 || dx != 0 && dz != 0 && b&(bit(dx, 0)|bit(0, dz)) != 0 {
						continue
					}
				}
				if n := (lz+dz)*span + lx + dx; int(f.dist[c])+w < int(f.dist[n]) {
					f.dist[n] = f.dist[c] + uint16(w)
					q = append(q, n)
				}
			}
		}
	}
}

func bit(dx, dz int) uint8 {
	for k, d := range sides {
		if d == [2]int{dx, dz} {
			return 1 << k
		}
	}
	return 0
}

// The quick way gives the same distances to the last one, on the real map and past its edge.
func TestFlood(t *testing.T) {
	g, err := New(os.DirFS("../../.."), &Demo{}, 1, "")
	if err != nil {
		t.Fatal(err)
	}
	g.roll()
	a, b := &flow{}, &flow{}
	for i := range 24 {
		p := g.Map.Rail.At(g.Train.S + float32(i*110) - 100)
		a.cx, a.cz = idx(p[0])+i%5*14-28, idx(p[2])
		b.cx, b.cz = a.cx, a.cz
		g.flood(a)
		g.slow(b)
		n := 0
		for k := range a.dist {
			if a.dist[k] != b.dist[k] {
				t.Fatalf("goal %d %d, cell %d: %d, was %d", a.cx, a.cz, k, a.dist[k], b.dist[k])
			}
			if a.dist[k] != far {
				n++
			}
		}
		if i == 1 && n < 2000 {
			t.Fatalf("only %d cells are reached: the test sees nothing", n)
		}
	}
}

func BenchmarkFlood(b *testing.B) {
	g, err := New(os.DirFS("../../.."), &Demo{}, 1, "")
	if err != nil {
		b.Fatal(err)
	}
	p := g.Map.Rail.At(g.Train.S)
	f := &flow{cx: idx(p[0]) + 6, cz: idx(p[2])}
	b.ReportAllocs()
	for b.Loop() {
		g.flood(f)
	}
}

// A place at the train, in a cell that is closed, and somebody has just asked for the way to the
// cell next to it: who takes those ways must not stop in the middle of that cell for good.
func TestTheLastStep(t *testing.T) {
	g, err := New(os.DirFS("../../.."), &Demo{}, 1, "")
	if err != nil {
		t.Fatal(err)
	}
	g.roll()
	n := 0
	x, _, z := g.WorldOf(2, 0, 0, 0)
	for dz := -9; dz <= 9; dz++ {
		for dx := -6; dx <= 6; dx++ {
			ax, az := float32(idx(x)+dx)+0.5, float32(idx(z)+dz)+0.5
			for _, s := range [2]float32{-1, 1} {
				if tx := ax + s; g.clear(ax, az, ax, az, nil) && !g.clear(tx, az, tx, az, nil) && !g.Map.near(ax, az) {
					e := g.Spawn(proto.KindMonster, 1, ax-s*0.1, az)
					e.R = 0.3
					g.Tick += Rate
					g.flowTo(ax, az)
					near := float32(9)
					for range 2 * Rate {
						g.Tick++
						g.Go(e, tx-s*0.45, az, 2, 1.0/Rate)
						near = min(near, hyp(tx-s*0.45-e.X, az-e.Z))
					}
					g.Remove(e)
					if n++; near > 0.35 && hyp(e.X-ax, e.Z-az) < 0.1 { // the side of the car itself may hold it off
						t.Errorf("from %.1f,%.1f to %.2f: stays at %.2f,%.2f", ax, az, tx-s*0.45, e.X, e.Z)
					}
				}
			}
		}
	}
	if n < 10 {
		t.Errorf("only %d places at the train", n)
	}
}

// The same, but the ways were made for the closed cell beside the goal: from there one still gets
// to the goal, not to the middle of that other cell through the side of the train.
func TestTheStepBeside(t *testing.T) {
	g, err := New(os.DirFS("../../.."), &Demo{}, 1, "")
	if err != nil {
		t.Fatal(err)
	}
	g.roll()
	n := 0
	for _, side := range [2]float32{-1, 1} {
		for z := float32(-4); z <= 4; z += 0.25 {
			for _, off := range [2]float32{-1, 1} {
				tx, _, tz := g.WorldOf(2, side*1.6, 0, z)
				ox, oz := tx, tz+off
				if !g.Walkable(tx, tz) || g.Map.nav[g.Map.at(tx, tz)]&navTrain == 0 || g.Map.nav[g.Map.at(ox, oz)]&navTrain == 0 || g.Map.near(tx, tz) {
					continue
				}
				ex, _, ez := g.WorldOf(2, side*3, 0, z+off*0.5)
				e := g.Spawn(proto.KindMonster, 1, ex, ez)
				e.R = 0.3
				g.Tick += Rate
				g.flows = nil
				g.flowTo(ox, oz)
				near := float32(9)
				for range 4 * Rate {
					g.Tick++
					g.Go(e, tx, tz, 2, 1.0/Rate)
					near = min(near, hyp(tx-e.X, tz-e.Z))
				}
				g.Remove(e)
				if n++; near > 0.6 {
					t.Errorf("side %.0f, z %.2f, ways to %+.0f: no nearer than %.2f", side, z, off, near)
				}
			}
		}
	}
	if n < 20 {
		t.Errorf("only %d places at the train", n)
	}
}
