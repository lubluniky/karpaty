package rules

import (
	"fmt"
	"math"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// What a player can see and rely on, one rule a test.

// field: two heroes on the ground by the living car, no siege of its own, lamps and lights off.
func field(t testing.TB, seed int64) (*game.Game, *Rules, *game.Player, *game.Player) {
	g, r := newGame(t, seed)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	r.s.T = 200
	r.s.Spawn, r.s.Watch = 1e9, 1e9
	quiet(r)
	x, _, z := g.WorldOf(2, 6, 0, 0)
	g.Put(a, 0, x, 0, z)
	x, _, z = g.WorldOf(2, 6, 0, 4)
	g.Put(b, 0, x, 0, z)
	return g, r, a, b
}

func quiet(r *Rules) {
	r.s.Spawn, r.s.Watch = 1e9, 1e9
	r.ch.Queue.N = 0
}

func beside(g *game.Game, off, along float32) (x, z float32) {
	x, _, z = g.WorldOf(2, off, 0, along)
	return
}

func away(r *Rules, p *game.Player, e *game.Entity) {
	r.look(p.Entity, 2*p.WX-e.WX, 2*p.WZ-e.WZ)
}

// It comes nearer only while no light is on it and not both look.
func TestWatcherWaitsForTheDark(t *testing.T) {
	for _, c := range []struct {
		name        string
		a, b, light bool
		comes       bool
	}{{"nobody looks", false, false, false, true}, {"one looks", true, false, false, true}, {"both look", true, true, false, false}, {"one has a light", true, false, true, false}} {
		g, r, a, b := field(t, 3)
		x, z := beside(g, 21, 1)
		for k := float32(-8); k < 12 && (!g.Sees(a.WX, a.WZ, x, z) || !g.Sees(b.WX, b.WZ, x, z)); k++ {
			x, z = beside(g, 21, k)
		}
		e := r.appear(modeWatch, x, z)
		hero(a).Off, hero(b).Off = !c.light, true
		r.s.T = 600
		if !g.Sees(a.WX, a.WZ, x, z) || !g.Sees(b.WX, b.WZ, x, z) {
			t.Fatal("the test needs an open place")
		}
		d := between(e, a.Entity)
		for range 25 * game.Rate {
			r.s.T = 600
			for _, l := range []struct {
				p  *game.Player
				at bool
			}{{a, c.a}, {b, c.b}} {
				if l.at {
					r.look(l.p.Entity, e.WX, e.WZ)
				} else {
					away(r, l.p, e)
				}
			}
			was := between(e, a.Entity)
			tick(t, g, 0.05)
			if !e.Alive() {
				break
			}
			if v := (was - between(e, a.Entity)) * game.Rate; v > 6 {
				t.Fatalf("%s: jumped at %.1f m/s", c.name, v)
			}
		}
		if came := e.Alive() && between(e, a.Entity) < d-2; came != c.comes {
			t.Errorf("%s: from %.1f to %.1f m, mode %d", c.name, d, between(e, a.Entity), mon(e).Mode)
		}
	}
}

// Half a second before every blow the arm is up; from behind there is more time.
func TestBlowIsSeenBefore(t *testing.T) {
	g, r, a, b := field(t, 1)
	hero(a).Off, hero(b).Off = true, true
	for i := range 4 {
		x, z := beside(g, 16, float32(i)*3-4)
		r.appear(modeCome, x, z)
	}
	up := map[uint16]int{}
	hits, most := 0, 0
	hp := []float32{hero(a).HP, hero(b).HP}
	for range 60 * game.Rate {
		tick(t, g, 0.05)
		for i, p := range g.Players {
			if h := hero(p); h.HP < hp[i] {
				hits++
				ok := false
				for _, e := range r.mons {
					ok = ok || mon(e).Prey == p.ID && mon(e).Wind == 0 && up[e.ID] >= 9
				}
				if !ok {
					t.Fatalf("a blow without a warning: %v", up)
				}
			}
			hero(p).HP = 100
			hp[i] = 100
		}
		n := map[uint16]int{}
		for _, e := range r.mons {
			if e.State&monWindup != 0 && mon(e).Wind > 0 {
				up[e.ID]++
				n[mon(e).Prey]++
				most = max(most, n[mon(e).Prey])
			} else {
				up[e.ID] = 0
			}
		}
	}
	if hits < 10 || most != 1 {
		t.Fatalf("%d hits, %d arms up at once against one", hits, most)
	}
	t.Logf("%d hits in a minute on two who stand still", hits)
}

// They stand around, not in one place, and share the two between them.
func TestTheySurround(t *testing.T) {
	g, r, a, b := field(t, 2)
	x, z := beside(g, 12, 0)
	g.Put(a, 0, x, 0, z)
	x, z = beside(g, 12, 9)
	g.Put(b, 0, x, 0, z)
	for i := range 8 {
		x, z := beside(g, 26, float32(i)*1.5-4)
		r.appear(modeCome, x, z)
	}
	near, close := 0, 0
	for i := range 40 * game.Rate {
		for _, p := range g.Players {
			hero(p).HP = 100
		}
		tick(t, g, 0.05)
		if i < 15*game.Rate {
			continue
		}
		for _, p := range g.Players {
			hunt, _, _ := r.hunters(nil, p.ID)
			if hunt > r.d.Passenger.Grabbers {
				t.Fatalf("%d hunters on one", hunt)
			}
			if hunt > 0 {
				near++
			}
		}
		for k, e := range r.mons {
			for _, o := range r.mons[:k] {
				if e.Frame == 0 && o.Frame == 0 && between(e, o) < 0.45 {
					close++
				}
			}
		}
	}
	if near < 45*game.Rate {
		t.Errorf("somebody was left alone: %d", near)
	}
	if close > 5*game.Rate {
		t.Errorf("they stand in each other: %d", close)
	}
}

// From any place around, a train that stands is reached and nobody gets stuck.
func TestReachTheTrain(t *testing.T) {
	for seed := range 6 {
		g, r := newGame(t, int64(seed+1))
		a := g.Enter("a", 0)
		quiet(r)
		hero(a).Off = true
		for k := range 24 {
			quiet(r)
			ang := float64(k) * math.Pi / 12
			p := &g.Pose[2]
			x, z := p.X+34*float32(math.Sin(ang)), p.Z+34*float32(math.Cos(ang))
			if !g.Walkable(x, z) {
				continue
			}
			e := r.appear(modeCome, x, z)
			end := g.Now + 40
			for g.Now < end && e.Alive() && e.Frame == 0 {
				quiet(r)
				hero(a).HP = 100
				tick(t, g, 0.05)
			}
			if !e.Alive() || e.Frame == 0 {
				t.Errorf("seed %d, %d°: still at %.1f %.1f after 40 s, %+v", seed, k*15, e.X, e.Z, mon(e))
			} else {
				r.vanish(e)
			}
		}
	}
}

func rideAt(r *Rules, v float32) {
	e := &r.s.Engine
	e.V, e.Hand, e.Brake, e.Throttle, e.Pressure, e.Fire, e.Water = v, false, 0, 100, 100, 100, 100
	r.s.Phase = proto.PhaseRide
}

// Slower than outrun they catch the train, faster they stay behind; a jumper takes any speed.
func TestCatchTheTrain(t *testing.T) {
	for _, c := range []struct {
		v     float32
		mode  int
		holds bool
	}{{5, modeCome, true}, {7, modeCome, true}, {11, modeCome, false}, {13, modeJump, true}} {
		held := 0
		for seed := range 5 {
			g, r := newGame(t, int64(seed+1))
			a := g.Enter("a", 0)
			quiet(r)
			hero(a).Off = true
			r.s.Jumper = 99
			tick(t, g, 0.2)
			rideAt(r, c.v)
			s := r.tail() - 3
			if c.mode == modeJump {
				s = r.s.Engine.S + 45
			}
			x, z := r.beside(s, 2.8)
			e := r.appear(c.mode, x, z)
			for range 14 * game.Rate {
				rideAt(r, c.v)
				if tick(t, g, 0.05); !e.Alive() || e.Frame != 0 {
					break
				}
			}
			if e.Alive() && e.Frame != 0 {
				held++
			}
		}
		if (held >= 4) != c.holds || !c.holds && held > 0 {
			t.Errorf("at %.0f m/s, mode %d: %d of 5 hold on", c.v, c.mode, held)
		}
	}
}

// The light throws off the one who hangs outside, one blow does the same, three kill.
func TestLightAndAxe(t *testing.T) {
	g, r := newGame(t, 1)
	a := g.Enter("a", 0)
	quiet(r)
	tick(t, g, 0.2)
	k := 2
	for r.entries[k].frame != 2 || r.entries[k].win == nil {
		k++
	}
	x, z := beside(g, 9, 0)
	e := r.appear(modeCome, x, z)
	r.grab(e, mon(e), k)
	w := &r.entries[k]
	g.Put(a, 2, 0, 1.05, w.z)
	hero(a).Off = false
	for i := 0; i < 3*game.Rate && e.Frame != 0; i++ {
		r.look(a.Entity, e.WX, e.WZ)
		tick(t, g, 0.05)
	}
	if e.Frame != 0 || e.HP != e.HPMax {
		t.Fatalf("the light did not drive it off: frame %d hp %d", e.Frame, e.HP)
	}
	r.grab(e, mon(e), k)
	r.wound(e, 20, a)
	if e.Frame != 0 || mon(e).Mode == modeFade {
		t.Fatal("a blow on the hands did not throw it down")
	}
	r.wound(e, 20, a)
	r.wound(e, 20, a)
	if mon(e).Mode != modeFade {
		t.Fatal("three blows of an axe are enough")
	}
}

// They break a window and come in, but it takes time; a boarded one takes far more.
func TestWindow(t *testing.T) {
	in := map[bool]float64{}
	for _, boards := range []bool{false, true} {
		g, r := newGame(t, 1)
		a := g.Enter("a", 0)
		quiet(r)
		tick(t, g, 0.2)
		hero(a).Off = true
		g.Put(a, 3, 0, 1.05, 0)
		k := 2
		for r.entries[k].frame != 2 || r.entries[k].win == nil {
			k++
		}
		if boards {
			fixed(r.entries[k].win).Boards = r.d.bd(r.d.shutter).HP
			r.entries[k].win.State |= buildBoarded
		}
		x, z := beside(g, 9, 0)
		e := r.appear(modeCome, x, z)
		r.grab(e, mon(e), k)
		mon(e).Knocks = 0
		from := g.Now
		for g.Now < from+60 && mon(e).Mode != modeIn {
			tick(t, g, 0.05)
		}
		in[boards] = g.Now - from
	}
	if in[false] < 3 || in[false] > 12 || in[true] < 14 {
		t.Fatalf("inside after %.1f s, by boards %.1f s", in[false], in[true])
	}
}

// The fallen are not hit any more, they are dragged away; a friend in time makes them let go.
func TestTheyDragTheFallen(t *testing.T) {
	g, r, a, b := field(t, 1)
	hero(a).Off, hero(b).Off = true, true
	for i := range 3 {
		x, z := beside(g, 13, float32(i)*3-4)
		r.appear(modeCome, x, z)
	}
	x, z := beside(g, -14, 0)
	g.Put(b, 0, x, 0, z) // on the other side
	x, z = a.WX, a.WZ
	hero(a).HP = 1
	for i := 0; i < 20*game.Rate && hero(a).Down == 0; i++ {
		tick(t, g, 0.05)
	}
	if hero(a).Down == 0 {
		t.Fatal("not even one blow")
	}
	from := r.trainFar(a.WX, a.WZ)
	for range 18 * game.Rate {
		hero(b).HP = 100
		if tick(t, g, 0.05); hero(a).HP > 0 {
			t.Fatal("up by themselves")
		}
	}
	if d := r.trainFar(a.WX, a.WZ) - from; d < 3 || d > 16 || a.State&heroHeld == 0 {
		t.Fatalf("dragged %.1f m in 18 s, state %b", d, a.State)
	}
	// The friend comes and raises them.
	g.Put(b, 0, a.WX+0.9, 0, a.WZ)
	for i := 0; i < 12*game.Rate && hero(a).Down > 0; i++ {
		hero(b).HP = 100
		if !hero(b).hands.on {
			g.Do(b, &proto.Act{Do: proto.DoRevive, Has: proto.ActHasId, Id: a.ID})
		}
		tick(t, g, 0.05)
	}
	if hero(a).Down > 0 {
		t.Fatal("the friend was in time and could not help")
	}
}

// Whatever happens, nobody stands for long without a reason.
func TestNobodyIsStuck(t *testing.T) {
	for seed := range 4 {
		g, r := newGame(t, int64(seed+10))
		a, b := g.Enter("a", 0), g.Enter("b", 1)
		r.s.T = 500
		type was struct {
			x, z float32
			n    int
		}
		at := map[uint16]*was{}
		for i := range 180 * game.Rate {
			for _, p := range g.Players {
				hero(p).HP = 100
			}
			if i%200 == 0 { // from one end of the train to the other, out and in
				x, z := beside(g, float32(3+i/200%3*7), float32(i/200%7*4-12))
				if i/200%2 == 0 {
					g.Put(a, 0, x, 0, z)
				} else {
					g.Put(a, 2, 0, 1.05, 3)
				}
				g.Put(b, uint8(1+i/200%3), 0, 1.05, -2)
			}
			tick(t, g, 0.05)
			for _, e := range r.mons {
				m := mon(e)
				w := at[e.ID]
				if w == nil {
					w = &was{}
					at[e.ID] = w
				}
				if hyp(e.X-w.x, e.Z-w.z) > 0.5 || m.Mode != modeCome || e.Anim&127 != proto.AnimGallop {
					*w = was{e.X, e.Z, 0}
				} else if w.n++; w.n == 8*game.Rate {
					t.Errorf("seed %d: runs in one place at %s, %+v", seed, fmt.Sprint(e.X, e.Z), m)
				}
			}
		}
	}
}

// A light in the face where there is no way back does not hold for ever: it breaks through or
// throws itself out.
func TestCorner(t *testing.T) {
	rushed, left := 0, 0
	for seed := range 12 {
		g, r := newGame(t, int64(seed+1))
		a := g.Enter("a", 0)
		quiet(r)
		tick(t, g, 0.2)
		g.Put(a, 2, 0, 1.05, 0)
		hero(a).Off = false
		x, z := beside(g, 9, 0)
		e := r.appear(modeCome, x, z)
		r.g.SetFrame(e, 2, 0, 1.05, -3.9)
		r.become(e, modeIn)
		r.Log = func(what string, _ *game.Player) {
			if what == "rush" {
				rushed++
			}
		}
		i := 0
		for ; i < 12*game.Rate && e.Alive() && e.Frame != 0 && between(e, a.Entity) > 1.5; i++ {
			hero(a).HP = 100
			r.look(a.Entity, e.WX, e.WZ)
			tick(t, g, 0.05)
		}
		if i == 12*game.Rate {
			t.Fatalf("seed %d: it stands in the light, %+v", seed, mon(e))
		}
		if e.Frame == 0 {
			left++
		}
	}
	if rushed == 0 || left == 0 {
		t.Fatalf("%d broke through, %d left", rushed, left)
	}
}
