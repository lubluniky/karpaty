package game

import (
	"math"
	"testing"
	"testing/fstest"

	"karpaty/internal/proto"
)

func fresh(t testing.TB, monsters int) *Game {
	t.Helper()
	g, err := New(fstest.MapFS{}, &Demo{Monsters: monsters}, 1, "")
	if err != nil {
		t.Fatal(err)
	}
	return g
}

func TestChaseGoesAround(t *testing.T) {
	g := fresh(t, 0)
	p := g.Enter("a", 0)
	e := g.Spawn(proto.KindMonster, 1, p.X, p.Z-12)
	e.R = 0.3
	// A long wall across the way, made of three.
	for i := -1; i <= 1; i++ {
		w := g.Spawn(proto.KindBuild, 3, p.X+float32(i)*4, p.Z-6)
		w.R, w.Long = 0.2, 2
		g.Block(w)
	}
	side := float32(0)
	for n := range 400 {
		if g.Chase(e, p.Entity, 4, 0.05) == Arrived {
			if side < 5 {
				t.Errorf("went through the wall: %.1f m aside", side)
			}
			t.Logf("there after %.1f s, %.1f m aside", float64(n)/20, side)
			return
		}
		side = max(side, float32(math.Abs(float64(e.X-p.X))))
		g.Tick++
	}
	t.Fatalf("not there: %.1f %.1f, wanted %.1f %.1f", e.X, e.Z, p.X, p.Z)
}

func TestWalledIn(t *testing.T) {
	g := fresh(t, 0)
	p := g.Enter("a", 0)
	for i := range 4 {
		a := float64(i) * math.Pi / 2
		w := g.Spawn(proto.KindBuild, 3, p.X+float32(3*math.Sin(a)), p.Z+float32(3*math.Cos(a)))
		w.R, w.Long, w.Yaw = 0.2, 3.4, float32(a)
		g.Block(w)
	}
	e := g.Spawn(proto.KindMonster, 1, p.X, p.Z-12)
	e.R = 0.3
	walled := false
	for range 200 {
		walled = g.Chase(e, p.Entity, 4, 0.05) == Walled || walled
		g.Tick++
	}
	if d := Dist(e, p.Entity); !walled || d < 1.5 || d > 4 {
		t.Errorf("walled %v, %.1f m away", walled, d)
	}
	// One wall down: there is a way now.
	g.Each(proto.KindBuild, func(w *Entity) {
		if w.Z < p.Z-2 && w.Long > 0 {
			g.Remove(w)
		}
	})
	for range 200 {
		g.Tick++
		if g.Chase(e, p.Entity, 4, 0.05) == Arrived {
			return
		}
	}
	t.Error("the gap was not found")
}

func TestNearAndNumbers(t *testing.T) {
	g := fresh(t, 0)
	a := g.Spawn(proto.KindItem, 1, 100, 100)
	g.Spawn(proto.KindItem, 1, 103, 100)
	n := 0
	g.Near(100, 100, 2, func(*Entity) bool { n++; return true })
	if n != 1 {
		t.Errorf("%d near", n)
	}
	g.Remove(a)
	g.Remove(a)
	if b := g.Spawn(proto.KindItem, 1, 0, 0); b.ID == a.ID || g.Get(a.ID) != nil || a.Alive() {
		t.Error("the number is used again at once")
	}
	if g.CanBuild(g.Map.Points["camp1"].X, g.Map.Points["camp1"].Z, 1) {
		t.Error("a second fire on top of the first")
	}
}

func fight(t testing.TB, monsters int) (*Game, []*Client) {
	g := fresh(t, monsters)
	var cs []*Client
	for i := range 2 {
		c := NewClient(func(r string) { t.Fatal(r) })
		g.hello(c, &proto.Hello{Version: proto.Version, Hero: uint8(i)})
		c.Done(<-c.Out())
		cs = append(cs, c)
	}
	return g, cs
}
func turn(g *Game, cs []*Client) {
	for i, p := range g.Players {
		a := float64(g.Tick)*0.05 + float64(i)
		g.move(p, &proto.Move{X: p.X + float32(0.3*math.Sin(a)), Z: p.Z + float32(0.3*math.Cos(a)), Epoch: p.epoch})
	}
	_ = g.Advance()
	g.send()
	for _, c := range cs {
		c.Done(<-c.Out())
	}
}

func BenchmarkTick60(b *testing.B) {
	g, cs := fight(b, 60)
	for range 100 {
		turn(g, cs)
	}
	at := g.stats.Bytes
	b.ReportAllocs()
	b.ResetTimer()
	for b.Loop() {
		turn(g, cs)
	}
	b.ReportMetric(float64(g.stats.Bytes-at)/float64(b.N)*Rate/2/1024, "KB/s/player")
	b.ReportMetric(float64(b.Elapsed().Nanoseconds())/float64(b.N)*Rate/1e7, "%core")
}

func TestQuietTick(t *testing.T) {
	g, cs := fight(t, 60)
	for range 200 {
		turn(g, cs)
	}
	if n := testing.AllocsPerRun(200, func() { turn(g, cs) }); n > 6 {
		t.Errorf("%v allocations in a tick", n)
	}
}
