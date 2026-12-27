package rules

import (
	"encoding/json"
	"fmt"
	"math"
	"testing"
	"time"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// What a player can see and rely on, one rule a test.

// field: two heroes on the ground by the living car, no siege of its own, lamps and lights off.
func field(t testing.TB, seed int64) (*game.Game, *Rules, *game.Player, *game.Player) {
	g, r := newGame(t, seed)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	r.s.T = 200
	r.s.Lone = 99 // nobody stands apart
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
		open := func(x, z float32) bool {
			return g.Sees(a.WX, a.WZ, x, z) && g.Sees(b.WX, b.WZ, x, z) && min(hyp(a.WX-x, a.WZ-z), hyp(b.WX-x, b.WZ-z)) > 13 && hyp(a.WX-x, a.WZ-z) < 17 // so late it comes to nine metres; the light reaches 18
		}
		x, z := a.WX, a.WZ
		for k := 0; k < 400 && !open(x, z); k++ {
			x, z = beside(g, 16+float32(k%10), float32(k/10)-20)
		}
		e := r.appear(modeWatch, x, z)
		hero(a).Off, hero(b).Off = !c.light, true
		r.s.T = 900
		if !open(x, z) {
			t.Fatal("the test needs an open place")
		}
		d := between(e, a.Entity)
		for range 25 * game.Rate {
			r.s.T = 900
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

// Rested and in the dark, two steps from a hero, it strikes. It used to stop a hand's breadth out of
// reach and stare for as long as nobody moved.
func TestNearAndRestedItStrikes(t *testing.T) {
	for k := range 8 {
		g, r, a, b := field(t, int64(k+1))
		hero(a).Off, hero(b).Off = true, true
		s, c := math.Sincos(float64(k) * math.Pi / 4)
		e := r.appear(modeCome, a.WX+1.8*float32(s), a.WZ+1.8*float32(c))
		up := false
		for i := 0; i < 2*game.Rate && !up; i++ {
			hero(a).HP, hero(b).HP = 100, 100
			tick(t, g, 0.05)
			up = mon(e).Wind > 0
		}
		if !up {
			t.Errorf("side %d: it stands %.2f m away and does nothing: %+v", k, between(e, a.Entity), mon(e))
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

// car: one of them inside the living car that goes at v, a hero with a light by the other end.
func car(t testing.TB, seed int64, v float32) (g *game.Game, r *Rules, a *game.Player, e *game.Entity, run func(lit bool, sec float32) bool) {
	g, r = newGame(t, seed)
	a = g.Enter("a", 0)
	b := g.Enter("b", 1)
	quiet(r)
	tick(t, g, 0.2)
	r.s.Jumper = 99
	if v > 0 {
		rideAt(r, v)
	}
	g.Put(a, 2, 0, 1.05, -2)
	g.Put(b, 3, 0, 1.05, 0)
	hero(a).Off, hero(b).Off = false, true
	x, z := beside(g, 9, 0)
	e = r.appear(modeCome, x, z)
	g.SetFrame(e, 2, 0, 1.05, 1.5)
	r.become(e, modeIn)
	run = func(lit bool, sec float32) bool { // false: it is out
		for range int(sec * game.Rate) {
			hero(a).HP, hero(b).HP = 100, 100
			quiet(r)
			if v > 0 {
				rideAt(r, v)
			}
			if !e.Alive() || e.Frame == 0 {
				return false
			}
			if lit {
				r.look(a.Entity, e.WX, e.WZ)
			} else {
				away(r, a, e)
			}
			tick(t, g, 0.05)
		}
		return e.Alive() && e.Frame != 0
	}
	return
}

// On the way five seconds of light drive one out of the car. The beam gone, the count goes back,
// not to nothing. With a door opened by the other it flies out at once. At a stop it only holds.
func TestLightDrivesOut(t *testing.T) {
	_, r, _, _, run := car(t, 1, 10)
	hold := r.d.Passenger.Eject.Hold
	if !run(true, hold-0.5) {
		t.Error("alone: out before the time")
	}
	if run(true, 1.5) {
		t.Error("alone: it stays in the light")
	}

	_, _, _, e, run := car(t, 1, 10)
	run(true, 3)
	was := mon(e).Out
	run(false, 1)
	if m := mon(e); m.Out >= was-0.2 || m.Out < was-1 {
		t.Errorf("the beam was away for a second: %.1f after %.1f", m.Out, was)
	}
	if run(true, hold-mon(e).Out+1.2) {
		t.Error("the beam came back, and the count did not go on")
	}

	_, r, _, e, run = car(t, 1, 10)
	run(true, 1)
	for _, o := range r.doors {
		if o.Frame == 2 && o.Z > 0 {
			o.State |= buildOpen
			r.opened(o) // the other one throws it open
		}
	}
	if run(true, 1.2) {
		t.Errorf("two with a door: still inside, %+v", mon(e))
	}

	_, _, _, e, run = car(t, 1, 0)
	if !run(true, 12) {
		t.Errorf("at a stop the light drove it out: %+v", mon(e))
	}
}

// Where to: a door within reach before whole glass; boards are no way out.
func TestWayOut(t *testing.T) {
	for _, c := range []struct {
		z      float32
		boards bool
		glass  int
	}{{1.5, false, 0}, {0.1, false, 1}, {0.1, true, 0}} {
		g, r, _, e, run := car(t, 1, 10)
		g.SetFrame(e, 2, 0, 1.05, c.z)
		for _, w := range r.wins {
			if c.boards {
				w.State |= buildBoarded
				fixed(w).Boards = 100
			}
		}
		if run(true, 9) {
			t.Fatalf("%+v: still inside: %+v", c, mon(e))
		}
		if n := r.s.Stats.Broken; n != c.glass {
			t.Errorf("%+v: %d windows broken", c, n)
		}
	}
}

// Which way out there is: from the cab and from the end of a car over the steps, not through the
// glass and not through a shut door.
func TestWayOutOverTheSteps(t *testing.T) {
	for _, c := range []struct {
		frame uint8
		z     float32
	}{{1, -1.5}, {1, -2.2}, {2, 4.65}, {2, -4.65}} {
		g, r, a, e, run := car(t, 1, 10)
		if c.frame == 1 {
			g.Put(a, 1, 0, r.d.train.Frames[0].Floor, -2.9)
		} else {
			g.Put(a, c.frame, 0, 1.05, c.z*0.98)
			g.SetFrame(e, 2, 0, 1.05, c.z)
		}
		g.SetFrame(e, c.frame, 0.2, r.d.train.Frames[c.frame-1].Floor, c.z)
		z := c.z
		for i := 0; i < 9*game.Rate && run(true, 0.05); i++ {
			if c.frame == 2 && abs32(e.Z) < 4.3 {
				t.Fatalf("%+v: through the shut door to %.2f", c, e.Z)
			}
			z = e.Z
		}
		if e.Frame != 0 || r.s.Stats.Broken > 0 {
			t.Fatalf("%+v: frame %d, %d windows broken, %+v", c, e.Frame, r.s.Stats.Broken, mon(e))
		}
		if to := map[uint8]float32{1: 2, 2: 4.75}[c.frame]; abs32(abs32(z)-to) > 0.35 {
			t.Errorf("%+v: it left at %.2f", c, z)
		}
		for _, o := range r.doors {
			if o.State&buildOpen != 0 {
				t.Errorf("%+v: a door is open at %.1f", c, o.Z)
			}
		}
	}
}

// Two in the light: the door one of them goes out by does not throw out the other, and a door
// behind another shut door throws out nobody.
func TestTheDoorOfAnother(t *testing.T) {
	g, r, _, e, run := car(t, 1, 10)
	x, z := beside(g, 9, 0)
	o := r.appear(modeCome, x, z)
	g.SetFrame(o, 2, 0, 1.05, 0.2)
	r.become(o, modeIn)
	mon(e).Out = 4
	run(true, 3.5)
	if e.Frame != 0 || o.Frame != 2 || mon(o).Fling {
		t.Fatalf("the first in frame %d, the second in frame %d %+v", e.Frame, o.Frame, mon(o))
	}

	_, r, _, e, run = car(t, 1, 10)
	g = r.g
	g.Put(g.Players[0], 3, 0, 1.05, 4.8) // from the next car, through the end of the first
	g.SetFrame(e, 2, 0, 1.05, -4.65)
	if run(true, 0.2); !r.watched(e).lit || mon(e).Out == 0 {
		t.Fatal("no light on it")
	}
	for _, d := range r.doors {
		if d.Frame == 2 && d.Z > 0 {
			d.State |= buildOpen
			r.opened(d)
		}
	}
	if mon(e).Fling {
		t.Fatal("the front door throws out one behind the shut back door")
	}
}

// What it was about to do is saved: it does not forget the door behind it or the way round.
func TestMonSaved(t *testing.T) {
	a := Mon{Around: 3, Fling: true, Back: true, Fx: 5, Fz: 6, Out: 2, Exit: 7}
	raw, err := json.Marshal(a)
	var b Mon
	if err == nil {
		err = json.Unmarshal(raw, &b)
	}
	if err != nil || a != b {
		t.Fatalf("%v: %+v, was %+v", err, b, a)
	}
}

// Light without an end at a stop: two games of sixty stood for forty minutes, with a monster in
// the corner of the car (alone, seeds 5 and 38) or two steps away on the ground (seed 32). It has
// to go round and come from another side, and it stays among the attackers.
func TestEndlessLight(t *testing.T) {
	for seed := range 6 {
		g, r, a, e, run := car(t, int64(seed+1), 0)
		g.Put(a, 2, 0, 1.05, 0)
		g.SetFrame(e, 2, 0, 1.05, -4)
		if run(true, 40) || !e.Alive() || mon(e).Mode == modeFlee {
			t.Fatalf("seed %d: after 40 s of light in the corner: alive %v, %+v", seed, e.Alive(), mon(e))
		}
		back := false
		for range 60 * game.Rate {
			hero(a).HP = 100
			away(r, a, e)
			quiet(r)
			if tick(t, g, 0.05); e.Frame != 0 {
				back = true
				break
			}
		}
		if !back {
			t.Fatalf("seed %d: it did not come from another side: alive %v %+v", seed, e.Alive(), mon(e))
		}

		g, r, a, b := field(t, int64(seed+1))
		g.Put(b, 3, 0, 1.05, 0)
		hero(a).Off = false
		x, z := beside(g, 10, 0)
		e = r.appear(modeCome, x, z)
		x0, z0, still, most := e.X, e.Z, 0, 0
		for range 60 * game.Rate {
			hero(a).HP = 100
			r.look(a.Entity, e.WX, e.WZ)
			quiet(r)
			if tick(t, g, 0.05); hyp(e.X-x0, e.Z-z0) > 1 {
				x0, z0, still = e.X, e.Z, 0
			}
			still++
			most = max(most, still)
		}
		if most > 12*game.Rate || !e.Alive() {
			t.Fatalf("seed %d: %d s in one place under the light, alive %v %+v", seed, most/game.Rate, e.Alive(), mon(e))
		}
	}
}

// The light drives one out of a standing car: by the door and down the steps, step by step. It
// went to the door and was beside the car in one tick, behind the wall: gone before their eyes.
func TestOutByTheDoor(t *testing.T) {
	for seed := range 6 {
		g, r, a, e, _ := car(t, int64(seed+1), 0)
		g.Put(a, 2, 0, 1.05, 3.5)
		g.SetFrame(e, 2, 0, 1.05, -2)
		m := mon(e)
		m.Around, m.Fx, m.Fz = 8, a.WX, a.WZ
		x, z := e.X, e.Z
		for i := 0; e.Frame != 0; i++ {
			if i > 8*game.Rate {
				t.Fatalf("seed %d: still inside at %.2f %.2f, %+v", seed, e.X, e.Z, m)
			}
			x, z = e.X, e.Z
			m.Stun, hero(a).HP = 0, 100
			quiet(r)
			tick(t, g, 0.05)
			if e.Frame != 0 && hyp(e.X-x, e.Z-z) > 0.35 {
				t.Fatalf("seed %d: a jump from %.2f %.2f to %.2f %.2f", seed, x, z, e.X, e.Z)
			}
		}
		if abs32(z) < 4.5 || abs32(x) < 0.55 {
			t.Errorf("seed %d: it left the car at %.2f %.2f, not from the steps", seed, x, z)
		}
	}
}

// A hero walks round a standing train with sixty after them: nobody stands for three seconds
// without a reason, even though the way is found to where the hero was some steps ago.
func TestRoundTheTrain(t *testing.T) {
	g, r, a, b := field(t, 4)
	r.d.World.MaxMonsters = 60
	r.d.Passenger.Grabbers, r.d.Passenger.GrabbersFar = 60, 60 // all of them after the two
	hero(a).Off, hero(b).Off = true, true
	for i := 0; len(r.mons) < 60 && i < 400; i++ {
		if x, z, ok := r.place(0, 20, 45); ok {
			r.appear(modeCome, x, z)
		}
	}
	type was struct {
		x, z float32
		n    int
	}
	at := map[uint16]*was{}
	bad := 0
	s := float32(0)
	for range 90 * game.Rate {
		s += 3.2 / game.Rate // along a frame of 38 by 9 m around the train
		k := float32(math.Mod(float64(s), 94))
		var x, z float32
		switch {
		case k < 38:
			x, z = 4.5, k-26
		case k < 47:
			x, z = 4.5-(k-38), 12
		case k < 85:
			x, z = -4.5, 12-(k-47)
		default:
			x, z = -4.5+(k-85), -26
		}
		wx, _, wz := g.WorldOf(2, x, 0, z)
		g.SetFrame(a.Entity, 0, wx, 0, wz)
		wx, _, wz = g.WorldOf(2, -x, 0, z)
		g.SetFrame(b.Entity, 0, wx, 0, wz)
		hero(a).HP, hero(b).HP = 1e6, 1e6
		quiet(r)
		tick(t, g, 0.05)
		for _, e := range r.mons {
			m := mon(e)
			w := at[e.ID]
			if w == nil {
				w = &was{}
				at[e.ID] = w
			}
			p := r.g.Get(m.Prey)
			if m.Mode != modeCome || p == nil || hyp(e.X-w.x, e.Z-w.z) > 0.4 || between(e, p) < 5 || m.Stun > 0 {
				*w = was{e.X, e.Z, 0}
			} else if w.n++; w.n == 3*game.Rate {
				if bad++; bad < 4 {
					t.Errorf("stands at %.1f %.1f, %.1f m from the prey: %+v", e.X, e.Z, between(e, p), m)
				}
			}
		}
	}
	if len(r.mons) < 40 {
		t.Errorf("only %d of 60 are left", len(r.mons))
	}
}

// Steps on the roof: it goes to where somebody is and knocks. Now and then that is all, now and
// then it comes down to a window.
func TestRoof(t *testing.T) {
	gone, down := 0, 0
	for seed := range 16 {
		g, r, a, e, _ := car(t, int64(seed+1), 10)
		hero(a).Off = true
		g.SetFrame(e, 2, 0.5, r.d.train.Frames[1].Roof, -4)
		r.become(e, modeRoof)
		mon(e).Knocks = 3
		over := false
		for i := 0; i < 40*game.Rate && e.Alive() && mon(e).Mode == modeRoof; i++ {
			rideAt(r, 10)
			quiet(r)
			tick(t, g, 0.05)
			over = over || abs32(e.Z-a.Z) < 1
			if hero(a).HP < 100 {
				t.Fatal("a blow through the roof")
			}
		}
		switch {
		case !over:
			t.Fatalf("seed %d: it did not come over the head: %.1f, the hero %.1f", seed, e.Z, a.Z)
		case !e.Alive() || mon(e).Mode == modeFlee:
			gone++
		case mon(e).Mode == modeHang:
			down++
		default:
			t.Fatalf("seed %d: %+v", seed, mon(e))
		}
	}
	if gone < 2 || down < 2 {
		t.Fatalf("%d went away, %d came down: it has to be one or the other", gone, down)
	}
}

// Who has put the hands down is not touched: one of them takes a seat in the same car and waits.
// A move, and it gets up.
func TestTheOtherIsAway(t *testing.T) {
	g, r, a, e, _ := car(t, 1, 0)
	hero(a).Off = true
	g.Put(a, 2, 0, 1.05, 3.5)
	r.vanish(e)
	tick(t, g, float64(r.d.Passenger.Away)+1)
	g.Quit(g.Players[1])
	e = r.appear(modeCome, a.WX+9, a.WZ)
	g.SetFrame(e, 2, 0, 1.05, -3)
	r.become(e, modeIn)
	hp := hero(a).HP
	for range 30 * game.Rate {
		quiet(r)
		tick(t, g, 0.05)
	}
	if hero(a).HP < hp || e.Anim&127 != proto.AnimSit || e.Frame != 2 {
		t.Fatalf("hp %.0f, anim %d, frame %d", hero(a).HP, e.Anim&127, e.Frame)
	}
	for i := range 20 * game.Rate {
		quiet(r)
		a.Yaw = float32(i%7) * 0.1
		tick(t, g, 0.05)
	}
	if hero(a).HP == hp && hero(a).Down == 0 {
		t.Fatal("the hero is back, and it still sits")
	}
}

// The fallen in a car that stands is taken out to the ground and on into the dark; on the way
// nobody is thrown off the train.
func TestDragOutOfTheCar(t *testing.T) {
	for _, v := range []float32{0, 10} {
		g, r, a, e, _ := car(t, 1, v)
		hero(a).Off = true
		g.SetFrame(g.Players[1].Entity, 1, 0, 1.05, -2)
		hero(g.Players[1]).Off = true
		hero(a).HP = 1
		out := false
		for range 45 * game.Rate {
			quiet(r)
			hero(g.Players[1]).HP = 100
			if v > 0 {
				rideAt(r, v)
			}
			if hero(a).Down == 0 && out {
				break
			}
			tick(t, g, 0.05)
			out = out || a.Frame == 0
		}
		if hero(a).Down == 0 {
			t.Fatalf("at %.0f m/s: no blow in 45 s, %+v", v, mon(e))
		}
		if out != (v == 0) {
			t.Errorf("at %.0f m/s: out of the train: %v, frame %d z %.1f, %+v", v, out, a.Frame, a.Z, mon(e))
		}
	}
}

// One stands apart at a stop: no light and no step nearer moves it, and it never attacks.
func TestTheOneApart(t *testing.T) {
	g, r := newGame(t, 1)
	a := g.Enter("a", 0)
	quiet(r)
	still := func() (e *game.Entity) {
		for _, o := range r.mons {
			if mon(o).Still {
				e = o
			}
		}
		return
	}
	r.s.T = 300 // the hand brake may turn the clock on at once
	tick(t, g, 1)
	e := still()
	if e == nil {
		t.Fatal("nobody stands apart")
	}
	x, z := e.X, e.Z
	g.Put(a, 0, x+2, 0, z)
	for range 30 * game.Rate {
		quiet(r)
		r.look(a.Entity, e.WX, e.WZ)
		tick(t, g, 0.05)
	}
	if !e.Alive() || e.X != x || e.Z != z || hero(a).HP < 100 {
		t.Fatalf("alive %v, moved %.1f m, hp %.0f", e.Alive(), hyp(e.X-x, e.Z-z), hero(a).HP)
	}
	r.wound(e, 1, a)
	tick(t, g, 5)
	if still() != nil {
		t.Fatal("an axe finds nobody there, and yet it is back")
	}
}

// While the story asks for quiet nobody begins: those between the trees stay there, the queue
// stands and does not grow, those by the rails let the train go by. After it they come.
func TestHush(t *testing.T) {
	g, r, a, b := field(t, 1)
	r.ch.NightQuiet = []quietSpan{{"start:scene", "done:scene"}}
	r.s.Fired["start:scene"] = true
	r.s.T, r.s.Air.Siege = r.stopDef().Quiet+1, true
	var l []*game.Entity
	for k, mode := range []int{modeWatch, modeWatch, modeQueue, modeJump} {
		x, z := beside(g, 6+4.5+float32(k*8), 0)
		l = append(l, r.appear(mode, x, z))
	}
	r.ch.Queue.N, r.ch.Queue.From, r.ch.Queue.Till = 9, 0, 1
	type at struct{ x, z float32 }
	var was []at
	for _, e := range l {
		was = append(was, at{e.X, e.Z})
	}
	look := func() {
		away(r, a, l[0])
		away(r, b, l[0])
		r.s.Spawn, r.s.Watch = 1e9, 1e9
		tick(t, g, 0.05)
	}
	for range 40 * game.Rate {
		look()
	}
	if len(r.mons) != len(l) {
		t.Fatalf("%d of them, there were %d", len(r.mons), len(l))
	}
	for k, e := range l {
		if e.X != was[k].x || e.Z != was[k].z || r.count.attackers > 0 {
			t.Errorf("%d moved: mode %d", k, mon(e).Mode)
		}
	}
	r.s.Fired["done:scene"] = true
	most := 0
	for range 20 * game.Rate {
		look()
		most = max(most, r.count.attackers)
	}
	if most < 3 {
		t.Fatalf("the quiet is over, and only %d come", most)
	}
}

// Sixty of them after two who run around the train: the ways are found anew all the time.
//
//	go test ./internal/rules -run xxx -bench Sixty -benchtime 6000x
func BenchmarkSixty(b *testing.B) {
	for _, v := range []float32{0, 7} {
		b.Run(fmt.Sprintf("%.0fms", v), func(b *testing.B) {
			g, r, p, q := field(b, 1)
			r.d.World.MaxMonsters = 60
			hero(p).Off, hero(q).Off = false, false
			times := make([]float64, 0, 1<<14)
			b.ReportAllocs()
			for b.Loop() {
				for i := 0; len(r.mons) < 60 && i < 200; i++ {
					if x, z, ok := r.place(0, 20, 45); ok {
						r.appear([]int{modeWatch, modeCome, modeCome}[i%3], x, z)
					}
				}
				quiet(r)
				if v > 0 {
					rideAt(r, v)
					r.s.Engine.S = 300 + float32(g.Tick%4000)*v/game.Rate
				}
				for i, h := range g.Players {
					hero(h).HP = 1e6
					a := float64(g.Tick)/60 + float64(i)*3
					x, z := beside(g, 9*float32(math.Sin(a)), 14*float32(math.Cos(a)))
					if v == 0 {
						g.SetFrame(h.Entity, 0, x, 0, z)
					} else {
						g.SetFrame(h.Entity, uint8(2+i), 0, 1.05, float32(3*math.Sin(a)))
					}
					h.Yaw = float32(a)
				}
				from := time.Now()
				if err := g.Advance(); err != nil {
					b.Fatal(err)
				}
				if len(times) < cap(times) {
					times = append(times, float64(time.Since(from).Nanoseconds())/1000)
				}
			}
			b.ReportMetric(mid(times, 0.5), "p50-us")
			b.ReportMetric(mid(times, 0.99), "p99-us")
			b.ReportMetric(mid(times, 1), "max-us")
		})
	}
}
