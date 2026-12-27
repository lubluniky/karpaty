package game

import (
	"encoding/json"
	"flag"
	"math"
	"os"
	"strings"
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

// meadow is a place with nothing in it, away from the rails.
func meadow(t testing.TB, g *Game, p *Player) {
	t.Helper()
	at := &g.Pose[2]
	x, _, z := at.Out(40, 0, 0)
	g.NearObjects(x, z, 25, func(i int, _ *Object) bool { g.SetObject(i, 1, 0); return true })
	g.Put(p, 0, x, 0, z)
}

func TestChaseGoesAround(t *testing.T) {
	g := fresh(t, 0)
	p := g.Enter("a", 0)
	meadow(t, g, p)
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
	meadow(t, g, p)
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
	g.Spawn(proto.KindItem, 1, 100+512, 100) // the same cell of the folded grid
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
	if p := g.Pose[2]; g.CanBuild(p.X, p.Z, 1) {
		t.Error("a chest under the train")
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
		g.move(p, &proto.Move{Frame: p.Frame, X: float32(0.4 * math.Sin(a)), Y: p.Y, Z: float32(1.5 * math.Cos(a)), Epoch: p.epoch})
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

func TestRail(t *testing.T) {
	g := fresh(t, 0)
	r := &g.Map.Rail
	last := r.At(-10)
	for s := float32(-9.5); s < r.Len()+10; s += 0.5 {
		p := r.At(s)
		if d := hyp(p[0]-last[0], p[2]-last[2]); d < 0.47 || d > 0.53 {
			t.Fatalf("at %v a step of 0.5 m is %v", s, d)
		}
		if n := r.Near(p[0], p[2]); s > 0 && s < r.Len() && max(n-s, s-n) > 0.05 {
			t.Fatalf("near %v is %v", s, n)
		}
		last = p
	}
	p := g.CarPose(1, 700)
	x, y, z := p.Out(0.5, 1.2, -4)
	if x, y, z = p.In(x, y, z); hyp(x-0.5, z+4) > 0.001 || max(y-1.2, 1.2-y) > 0.001 {
		t.Errorf("there and back: %v %v %v", x, y, z)
	}
}

// On a train at full speed somebody walks, jumps off, runs, jumps on; nobody may pull them back.
func TestRide(t *testing.T) {
	g := fresh(t, 0)
	g.rules.(*Demo).Go = true
	p := g.Enter("a", 0)
	for range 20 * 25 {
		if err := g.Advance(); err != nil {
			t.Fatal(err)
		}
	}
	if g.Train.V < 13.9 {
		t.Fatalf("the train makes %v m/s", g.Train.V)
	}
	for i := range 40 {
		a := float64(i) / 6
		if !g.Walk(p, 2, float32(0.5*math.Sin(a)), 1, float32(1.4*math.Cos(a)), 0) {
			t.Fatal("not let to walk in the car")
		}
		_ = g.Advance()
	}
	if d := hyp(p.WX-g.Pose[2].X, p.WZ-g.Pose[2].Z); d > 3 {
		t.Errorf("left behind: %v m", d)
	}
	// Off the step, seen on the client 150 ms ago.
	at := g.CarPose(1, g.Train.S-g.Train.V*0.15)
	x, y, z := at.Out(1.9, 0.5, 4.7)
	g.Walk(p, 2, 1, 1, 1.5, 0)
	for i := range 12 {
		if !g.Walk(p, 2, 1, 1, 1.5+float32(i)*0.28, 0) {
			t.Fatal("not let to the step")
		}
		_ = g.Advance()
	}
	at = g.CarPose(1, g.Train.S-g.Train.V*0.15)
	x, y, z = at.Out(1.9, 0.5, 4.7)
	if !g.Walk(p, 0, x, y-g.Height(x, z), z, 0) || p.Frame != 0 {
		t.Error("not let off the train")
	}
	if g.Walk(p, 3, 0, 1, 0, 0) && g.Walk(p, 1, 0, 1, 0, 0) {
		t.Error("into any car from anywhere")
	}
	for range 20 * 3 {
		_ = g.Advance()
	}
	if g.Walk(p, 2, 0, 1, 0, 0) {
		t.Error("onto a train that is gone")
	}
}

// The standing train is in the way, the one that left is not.
func TestAroundTheTrain(t *testing.T) {
	g := fresh(t, 0)
	p := g.Enter("a", 0)
	at := g.Pose[2]
	g.NearObjects(at.X, at.Z, 40, func(i int, _ *Object) bool { g.SetObject(i, 1, 0); return true })
	x, _, z := at.Out(6, 0, 0)
	g.Put(p, 0, x, 0, z)
	x, _, z = at.Out(-6, 0, 0)
	e := g.Spawn(proto.KindMonster, 1, x, z)
	e.R = 0.3
	for n := range 400 {
		if g.Chase(e, p.Entity, 5, 0.05) == Arrived {
			if n < 60 {
				t.Errorf("through the car in %d ticks", n)
			}
			g.Train.V, g.Train.S = 5, g.Train.S+300
			g.roll()
			if len(g.under) != 0 || g.Map.nav[g.Map.at(at.X, at.Z)]&navTrain != 0 {
				t.Error("the place of the train stays closed")
			}
			return
		}
		lx, _, lz := at.In(e.X, at.Y, e.Z)
		if max(lx, -lx) < 1 && max(lz, -lz) < 4.8 {
			t.Fatalf("inside the car at %.1f %.1f", lx, lz)
		}
		g.Tick++
	}
	t.Fatal("never came")
}

var update = flag.Bool("update", false, "write proto/rail.json anew")

// The same rails and cars on both sides: client/src/net/rail.test.ts reads this file.
func TestRailGolden(t *testing.T) {
	const path = "../../../proto/rail.json"
	type at struct{ S, X, Y, Z, Yaw, Pitch float32 }
	type file struct {
		Rail  []float32
		Cars  []Car
		Poses [][]at
	}
	g := fresh(t, 0)
	f := file{Cars: defaultCars}
	for _, p := range g.Map.Rail.P {
		f.Rail = append(f.Rail, p[:]...)
	}
	g.Cars = defaultCars
	for c := range f.Cars {
		var l []at
		for s := float32(-20); s < g.Map.Rail.Len()+40; s += 77.7 {
			p := g.CarPose(c, s)
			l = append(l, at{s, p.X, p.Y, p.Z, p.Yaw, p.Pitch})
		}
		f.Poses = append(f.Poses, l)
	}
	b, _ := json.Marshal(f)
	if *update {
		if err := os.WriteFile(path, append(b, '\n'), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	was, err := os.ReadFile(path)
	if err != nil || strings.TrimSpace(string(was)) != string(b) {
		t.Errorf("proto/rail.json is not what the code makes (%v): go test ./internal/game -run Golden -update", err)
	}
}

// Somebody drags a hero: their own client is shown the way and has no say.
func TestLead(t *testing.T) {
	g, cs := fight(t, 0)
	p, c := g.Players[0], cs[0]
	turn(g, cs)
	epoch, seen := p.epoch, 0
	for i := range 20 {
		g.Lead(p, 0, p.WX+0.04, 0, p.WZ)
		g.move(p, &proto.Move{X: 1, Z: 1, Epoch: p.epoch})
		p.ledAt = g.Tick + 1 // the rules call it inside the tick
		_ = g.Advance()
		g.send()
		for _, o := range cs {
			o.Done(<-o.Out())
		}
		for _, e := range c.snap.Ents {
			if e.Id == p.ID && e.Has&(proto.EntHasStep|proto.EntHasAt) != 0 {
				seen++
			}
		}
		if p.epoch != epoch+1 {
			t.Fatalf("a new place at step %d", i)
		}
	}
	if seen < 18 {
		t.Errorf("the hero saw %d steps of 20", seen)
	}
	_ = g.Advance()
	if x := p.X; p.led || p.epoch != epoch+2 {
		t.Error("still led")
	} else if g.move(p, &proto.Move{X: x + 0.2, Y: p.Y, Z: p.Z, Epoch: p.epoch}); p.X == x {
		t.Error("cannot walk again")
	}
}

// The others hear at once that somebody has fallen silent, and that they are back.
func TestSilentInRoster(t *testing.T) {
	g := fresh(t, 0)
	var c [2]*Client
	for i := range c {
		c[i] = NewClient(func(string) {})
		g.handle(&input{c: c[i], what: proto.TagHello, hello: proto.Hello{Version: proto.Version, Hero: uint8(i)}})
	}
	c[0].p.Loading, c[1].p.Loading = false, false // they play
	step := func(n int, both bool) (told bool) {
		c[0].roster = false
		for range n {
			g.handle(&input{c: c[0], what: proto.TagPing})
			if both {
				g.handle(&input{c: c[1], what: proto.TagPing})
			}
			if err := g.Advance(); err != nil {
				t.Fatal(err)
			}
		}
		return c[0].roster
	}
	if step(100, true) || g.Silent(c[1].p) {
		t.Fatal("silent while they speak")
	}
	if !step(2*Rate+2, false) || !g.Silent(c[1].p) || g.World.Paused {
		t.Fatal("nobody was told, or the world stands for one of two")
	}
	if step(100, false) {
		t.Fatal("told again and again")
	}
	if !step(1, true) || g.Silent(c[1].p) {
		t.Fatal("nobody was told that they are back")
	}
}

// Whoever loads a chapter is busy, not lost: the friend is told nothing for half a minute. One who
// plays, or whose line is cut, is gone as soon as ever.
func TestLoadingIsNotAway(t *testing.T) {
	enter := func(t *testing.T) (*Game, [2]*Client) {
		g := fresh(t, 0)
		var c [2]*Client
		for i := range c {
			c[i] = NewClient(func(string) {})
			g.handle(&input{c: c[i], what: proto.TagHello, hello: proto.Hello{Version: proto.Version, Hero: uint8(i)}})
		}
		g.Players[0].Loading = false
		_ = g.Advance() // at tick 0 nobody has been heard of yet
		for i := range c {
			g.handle(&input{c: c[i], what: proto.TagPing})
		}
		return g, c
	}
	// gone is after how many ticks without a word from the second one the first is told; -1: not within n.
	gone := func(t *testing.T, g *Game, c [2]*Client, n int) int {
		for i := range n {
			c[0].roster = false
			g.handle(&input{c: c[0], what: proto.TagPing})
			if err := g.Advance(); err != nil {
				t.Fatal(err)
			}
			if c[0].roster && g.away(c[1].p) {
				return i + 1
			}
		}
		return -1
	}
	t.Run("ten seconds of loading", func(t *testing.T) {
		g, c := enter(t)
		if n := gone(t, g, c, 10*Rate); n != -1 {
			t.Fatalf("away after %d ticks of loading", n)
		}
		if g.World.Paused || !g.Silent(c[1].p) {
			t.Fatal("the world or the rules see it differently than before")
		}
		c[0].roster = false
		g.handle(&input{c: c[1], what: proto.TagAct, act: &proto.Act{Do: proto.DoReady}})
		if n := gone(t, g, c, 5*Rate); n != 2*Rate+1 {
			t.Fatalf("once in the game: away after %d ticks, not %d", n, 2*Rate+1)
		}
	})
	t.Run("stuck for ever", func(t *testing.T) {
		g, c := enter(t)
		if n := gone(t, g, c, 40*Rate); n != 30*Rate+1 {
			t.Fatalf("away after %d ticks, not %d", n, 30*Rate+1)
		}
	})
	t.Run("the line is cut while loading", func(t *testing.T) {
		g, c := enter(t)
		_ = gone(t, g, c, 3*Rate)
		c[0].roster = false
		g.handle(&input{c: c[1], what: 0})
		if !c[0].roster || !g.away(c[1].p) {
			t.Fatal("nobody was told at once")
		}
	})
	t.Run("the next chapter", func(t *testing.T) {
		g, c := enter(t)
		c[1].p.Loading = false
		if err := g.enter(g.World.Chapter); err != nil {
			t.Fatal(err)
		}
		c[0].p.Loading = false
		if n := gone(t, g, c, 10*Rate); n != -1 {
			t.Fatalf("away after %d ticks of the next chapter", n)
		}
	})
}

// Rules see how long a client has been silent and whether it still looks around.
func TestHeard(t *testing.T) {
	g := fresh(t, 0)
	c := NewClient(func(string) {})
	g.handle(&input{c: c, what: proto.TagHello, hello: proto.Hello{Version: proto.Version, Hero: 1, Fig: 0}})
	p := c.p
	g.Tick += 50
	g.handle(&input{c: c, what: proto.TagPing})
	if p.Heard != g.Tick || p.Moves != 0 {
		t.Errorf("after a ping: heard %d at %d, %d moves", p.Heard, g.Tick, p.Moves)
	}
	was := p.Epoch()
	g.handle(&input{c: c, what: proto.TagMove, move: proto.Move{Frame: p.Frame, X: p.X, Y: p.Y, Z: p.Z, Yaw: 1, Epoch: was}})
	if p.Moves != 1 || p.Yaw != 1 || p.Fig != 0 || p.Hero != 1 {
		t.Errorf("after a move: %d moves, yaw %.1f, figure %d", p.Moves, p.Yaw, p.Fig)
	}
	g.Put(p, 2, 0, 1, 0)
	g.handle(&input{c: c, what: proto.TagMove, move: proto.Move{Frame: 2, Yaw: 2, Epoch: was}})
	if p.Moves != 1 || p.Epoch() == was {
		t.Errorf("a move from before the jump counts")
	}
	g.Look(p, 0.5, -0.2)
	if p.Moves != 2 || p.Pitch != -0.2 {
		t.Errorf("a look of a bot: %d moves, pitch %.1f", p.Moves, p.Pitch)
	}
}
