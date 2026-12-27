package rules

import (
	"encoding/json"
	"math/rand"
	"os"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// walls is the game on the map with the hut and the platform of chapter 1.
func walls(t testing.TB, seed int64) (*game.Game, *Rules) {
	var m struct{ Walls []struct{ X, Z float32 } }
	raw, err := os.ReadFile("../../../assets/world/ch1.json")
	if err == nil {
		err = json.Unmarshal(raw, &m)
	}
	if err != nil {
		t.Fatal(err)
	}
	if len(m.Walls) == 0 {
		t.Skip("the map has no houses yet")
	}
	g, r := newGame(t, seed)
	r.s.T, r.s.Lone = r.stopDef().Quiet+60, 99
	quiet(r)
	return g, r
}

// A wall ten centimetres thick: no blow through it, no axe and no light.
func TestNothingThroughTheWall(t *testing.T) {
	for _, wall := range []bool{true, false} {
		g, r := walls(t, 1)
		a := g.Enter("a", 0)
		tick(t, g, 0.1)
		x := float32(32) // the hut's side is at z 89.8, both lean on it
		in, out := float32(90.4), float32(89.25)
		if !wall {
			x, in, out = 22, 92, 90.85
		}
		g.Put(a, 0, x, 0, in)
		hero(a).Off = false
		e := r.appear(modeCome, x, out)
		mon(e).Prey = a.ID
		r.look(a.Entity, e.WX, e.WZ)
		tick(t, g, 0.05)
		if r.touchable(a, e) == wall || r.watched(e).lit == wall {
			t.Errorf("wall %v: the axe %v, the light %v", wall, r.touchable(a, e), r.watched(e).lit)
		}
		by, _ := r.lit(e)
		if (by != nil) == wall {
			t.Errorf("wall %v: light.go sees it lit: %v", wall, by != nil)
		}
		hero(a).Off = true
		for range 5 * game.Rate { // it stays where it is
			hero(a).HP = max(hero(a).HP, 1)
			g.SetFrame(e, 0, x, 0, out)
			g.SetFrame(a.Entity, 0, x, 0, in)
			r.look(a.Entity, 2*x-e.WX, 2*in-e.WZ)
			quiet(r)
			tick(t, g, 0.05)
		}
		if hurt := hero(a).HP < 100; hurt == wall {
			t.Errorf("wall %v: hurt %v", wall, hurt)
		}
	}
}

// From every side they find the door of the hut and the stairs of the platform.
func TestTheyGetEverywhere(t *testing.T) {
	g, r := walls(t, 1)
	a := g.Enter("a", 0)
	for _, to := range [][2]float32{{2, 158.5}, {2, 153.6}, {3, 158.5}, {1.6, 155}, {3.8, 158}, {3.4, 151}, {32.2, 91.2}, {33, 91.6}} {
		g.Put(a, 0, to[0], 0.57, to[1])
		for _, from := range [][2]float32{{1.5, 160.4}, {4, 160.4}, {8, 155}, {2.9, 163}, {1.8, 162}, {5, 149}, {0.6, 155}, {28, 92}, {36, 92}} {
			if (to[0] > 20) != (from[0] > 20) {
				continue
			}
			e := r.appear(modeCome, from[0], from[1])
			n := 0
			for ; n < 500 && g.Go(e, to[0], to[1], 4, 0.05) != game.Arrived; n++ {
				g.Tick++
			}
			if n >= 500 {
				t.Errorf("%v from %v: stands at %.2f,%.2f y %.2f", to, from, e.X, e.Z, e.Y)
			}
			r.vanish(e)
		}
	}
}

type siegeCase struct {
	name  string
	pair  bool
	from  [2]float32   // the hero
	way   [][2]float32 // out, and then to the train
	foes  [][2]float32
	falls int // of 40 at most
}

var sieges = []siegeCase{
	{"alone in the hut, one in the door", false, [2]float32{32.2, 91.2}, [][2]float32{{31, 90.9}, {29.2, 90.9}, {25, 90.6}}, [][2]float32{{30.1, 90.9}}, 8},
	{"alone in the hut, three at the door", false, [2]float32{32.2, 91.2}, [][2]float32{{31, 90.9}, {29.2, 90.9}, {25, 90.6}}, [][2]float32{{30.1, 90.9}, {29, 89.7}, {28.6, 92}}, 16},
	{"two, one of them in the hut, four", true, [2]float32{32.2, 91.2}, [][2]float32{{31, 90.9}, {29.2, 90.9}, {25, 90.6}}, [][2]float32{{30.1, 90.9}, {29, 89.7}, {28.6, 92}, {24, 91}}, 20},
	{"on the platform, three", false, [2]float32{2, 153.6}, [][2]float32{{2, 158.5}, {2.9, 159.3}, {2.9, 161}}, [][2]float32{{2.9, 163}, {8, 158}, {8, 150}}, 16},
}

// besieged plays one of them: how long till the train, the falls, the blows.
func besieged(t testing.TB, c siegeCase, seed int64, skill float64, trace bool) (sec float64, downs, hits int) {
	g, r := walls(t, seed)
	a := g.Enter("a", 0)
	if c.pair {
		b := g.Enter("b", 1)
		g.Put(b, 2, 0, 1.05, 0)
	}
	put(a.Self.Slots, r.d.axe, 1, 10)
	tick(t, g, 0.1)
	hero(a).Off = false
	g.Put(a, 0, c.from[0], 0, c.from[1])
	a.Yaw = 0
	for _, f := range c.foes {
		r.appear(modeCome, f[0], f[1])
	}
	b := &bot{g: g, r: r, p: a, rnd: rand.New(rand.NewSource(seed)), skill: skill}
	at, hp := 0, hero(a).HP
	for start := g.Now; g.Now-start < 120; {
		quiet(r)
		if hero(a).Down > 0 {
			return g.Now - start, 1, hits
		}
		if a.Frame != 0 {
			return g.Now - start, 0, hits
		}
		if hero(a).HP < hp {
			hits++
		}
		hp = hero(a).HP
		ox, oy, oz := a.X, a.Y, a.Z
		if b.fight() {
			a.Y = oy                                                       // the bot walks as on the snow, a client says how high it is
			if dx, dz := a.X-ox, a.Z-oz; a.Frame == 0 && dx*dx+dz*dz > 0 { // the client stops at walls
				if k := 0.3 / hyp(dx, dz); g.Walled(ox, oz, a.X+dx*k, a.Z+dz*k) {
					g.SetFrame(a.Entity, 0, ox, oy, oz)
				}
			}
		} else if at < len(c.way) { // round the corners as they do
			if g.Go(a.Entity, c.way[at][0], c.way[at][1], r.d.Hero.Walk, 1.0/game.Rate) == game.Arrived {
				at++
			}
		} else {
			b.step(2, 0, 0, 0.5, true)
		}
		if trace && g.Tick%10 == 0 {
			s := ""
			for _, e := range r.mons {
				m := mon(e)
				s += " " + string(rune('0'+m.Mode)) + ftoa(e.X) + "," + ftoa(e.Z) + "/" + ftoa(m.Stun)
			}
			t.Logf("%.1f hp %.0f at %.1f,%.1f %d |%s", g.Now-start, hp, a.X, a.Z, at, s)
		}
		if err := g.Advance(); err != nil {
			t.Fatal(err)
		}
	}
	return 120, 0, hits
}

func ftoa(v float32) string { return string(json.RawMessage(mustJSON(float32(int(v*10)) / 10))) }

func mustJSON(v any) []byte { b, _ := json.Marshal(v); return b }

// The hut has one door. One of them in it must not be a sentence: the light holds it off, the axe
// makes way, and a hero of middle skill walks out more often than not.
func TestOneDoor(t *testing.T) {
	for _, c := range sieges {
		for _, skill := range []float64{0, 0.5, 1} {
			var down, hit, stuck int
			var sec, worst float64
			for seed := range int64(40) {
				s, d, h := besieged(t, c, seed+1, skill, false)
				down, hit, sec, worst = down+d, hit+h, sec+s, max(worst, s)
				if s >= 120 {
					stuck++
				}
			}
			t.Logf("%s, skill %.1f: %d of 40 fell, %.1f blows, %.0f s, the longest %.0f, stuck %d", c.name, skill, down, float64(hit)/40, sec/40, worst, stuck)
			if stuck > 0 || skill == 0.5 && down > c.falls {
				t.Errorf("%s: %d fell, %d never got out", c.name, down, stuck)
			}
		}
	}
}

// They lost with every door of the train smashed: whole again after it, and one gets through to
// the handbrake with no board in hand.
func TestTheWayAfterDefeat(t *testing.T) {
	g, r := newGame(t, 1)
	quiet(r)
	a := g.Enter("a", 0)
	tick(t, g, 0.1)
	for _, d := range r.doors {
		d.HP, d.State = 0, d.State|buildOpen|buildBroken
	}
	r.restart()
	clear(a.Self.Slots)
	for _, d := range r.doors {
		if d.State&(buildOpen|buildBroken) != 0 || d.HP < d.HPMax/2 {
			t.Errorf("the door of car %d at %.1f: state %d, hp %d", d.Frame, d.Z, d.State, d.HP)
		}
	}
	b := &bot{g: g, r: r, p: a, rnd: rand.New(rand.NewSource(1)), skill: 0.5}
	h := r.gauges.hand
	for start := g.Now; a.Frame != h.Frame || between(a.Entity, h) > 1.6; {
		if g.Now-start > 30 {
			t.Fatalf("stands in car %d at %.1f,%.1f, the handbrake is in %d at %.1f", a.Frame, a.X, a.Z, h.Frame, h.Z)
		}
		quiet(r)
		b.step(h.Frame, 0, h.Z, 0.4, false)
		if err := g.Advance(); err != nil {
			t.Fatal(err)
		}
	}
}

// What the body does and what the rules do is one thing: the face is at the middle of the glass,
// the palm meets it when it bangs, and an arm that goes up lands half a second later, from behind too.
func TestBodyAndRules(t *testing.T) {
	g, r := newGame(t, 1)
	quiet(r)
	a := g.Enter("a", 0)
	tick(t, g, 0.1)
	for i := range r.entries {
		if n := &r.entries[i]; n.win != nil && abs32(n.y+1.6-n.win.Y) > 0.05 {
			t.Errorf("car %d, %s: the face at %.2f, the glass at %.2f", n.frame, n.name, n.y+1.6, n.win.Y)
		}
	}
	var began, bangs float64
	r.Log = func(what string, _ *game.Player) {}
	e := r.appear(modeCome, 0, 0)
	for k := range r.entries {
		if r.entries[k].win != nil {
			r.grab(e, mon(e), k)
			break
		}
	}
	m := mon(e)
	m.Knocks = 0
	w := r.entries[m.Entry].win
	hp := w.HP
	for range 8 * game.Rate {
		quiet(r)
		tick(t, g, 0.05)
		if e.Anim&127 == proto.AnimBang && began == 0 {
			began = g.Now
		}
		if w.HP != hp {
			bangs = g.Now
			break
		}
	}
	if d := bangs - began; began == 0 || bangs == 0 || d < 0.3 || d > 0.5 {
		t.Errorf("the clip began at %.2f, the glass was hit at %.2f", began, bangs)
	}
	r.vanish(e)
	hero(a).Off = true
	for _, behind := range []bool{false, true} {
		x, z := beside(g, 9, 0)
		g.Put(a, 0, x, 0, z)
		hero(a).HP = 100
		e := r.appear(modeCome, x+1.6, z)
		mon(e).Prey = a.ID
		up, hit := 0.0, 0.0
		for range 6 * game.Rate {
			quiet(r)
			g.SetFrame(a.Entity, 0, x, 0, z)
			if behind {
				r.look(a.Entity, 2*x-e.WX, 2*z-e.WZ)
			} else {
				r.look(a.Entity, e.WX, e.WZ)
			}
			tick(t, g, 0.05)
			if e.Anim&127 == proto.AnimAttack && up == 0 {
				up = g.Now
			}
			if hero(a).HP < 100 {
				hit = g.Now
				break
			}
		}
		if d := hit - up; up == 0 || hit == 0 || d < 0.4 || d > 0.6 {
			t.Errorf("behind %v: the arm went up at %.2f, landed at %.2f", behind, up, hit)
		}
		r.vanish(e)
	}
}

// aboard puts a hero and one of them into the standing train; the doors are all open or all shut.
func aboard(t *testing.T, open bool, pf uint8, px, pz float32, ef uint8, ex, ez float32) (*game.Game, *Rules, *game.Player, *game.Entity) {
	g, r := newGame(t, 5)
	a := g.Enter("a", 0)
	tick(t, g, 0.1)
	quiet(r)
	for _, o := range r.doors {
		if o.State &^= buildOpen; open {
			o.State |= buildOpen
		}
	}
	g.Put(a, pf, px, r.d.train.Frames[pf-1].Floor, pz)
	hero(a).Off = true
	e := r.appear(modeIn, a.WX, a.WZ)
	g.SetFrame(e, ef, ex, r.d.train.Frames[ef-1].Floor, ez)
	mon(e).Known = 255
	r.look(a.Entity, e.WX, e.WZ)
	return g, r, a, e
}

// In the train too: no blow either way through the end wall of a car or its shut door. Over the
// rails of the platforms and through an open door there is.
func TestNoBlowThroughTheCar(t *testing.T) {
	for _, c := range []struct {
		name   string
		open   bool
		pf     uint8
		px, pz float32
		ef     uint8
		ex, ez float32
		wall   bool
	}{
		{"the end wall, hero on the platform", true, 2, 0.8, 4.7, 2, 0.8, 3.7, true},
		{"the end wall, hero inside", true, 2, 0.8, 3.7, 2, 0.8, 4.7, true},
		{"the end wall of the last car", true, 3, -0.8, -4.7, 3, -0.8, -3.7, true},
		{"the shut door", false, 2, 0, 4.8, 2, 0, 3.8, true},
		{"the shut door, hero inside", false, 2, 0, 3.8, 2, 0, 4.8, true},
		{"the open door", true, 2, 0, 4.8, 2, 0, 3.8, false},
		{"the open door, hero inside", true, 2, 0, 3.8, 2, 0, 4.8, false},
		{"the wall of the next car", true, 2, 0.8, -4.9, 3, 0.8, 4.05, true},
		{"over the rails to the next car", false, 2, 0.8, -4.8, 3, 0.8, 4.8, false},
		{"in the same room", false, 2, 0.5, 1, 2, 0.5, 2, false},
		{"over the locker in the cab", false, 1, 0.8, -2.2, 1, 0.2, -2.9, false},
	} {
		g, r, a, e := aboard(t, c.open, c.pf, c.px, c.pz, c.ef, c.ex, c.ez)
		hp := e.HP
		g.Do(a, &proto.Act{Do: proto.DoAttack, Has: proto.ActHasId, Id: e.ID})
		if (e.HP == hp) != c.wall {
			t.Errorf("%s: the hero's blow took %d", c.name, hp-e.HP)
		}
		m, d := mon(e), r.d.md(e.Type)
		for _, raised := range []bool{false, true} { // before it lifts the arm, and when the arm falls
			m.Cool, m.Wind, m.Stun, hero(a).HP, hero(a).grace = 0, 0, 0, 100, 0
			if raised {
				m.Wind, m.Prey = 0.01, a.ID
			}
			struck := r.blow(e, m, d, a, sight{}, 0.05)
			if raised {
				struck = hero(a).HP < 100
			}
			if far := between(e, a.Entity) - e.R - a.R; struck == c.wall && (raised || far < d.Reach*0.7) {
				t.Errorf("%s: its blow, arm up %v: %v", c.name, raised, struck)
			}
		}
	}
}

// Whom the wall keeps from a hero does not stand there: it goes round by the door, breaks it if
// it is shut, and never steps through the boards.
func TestRoundByTheDoor(t *testing.T) {
	for _, open := range []bool{true, false} {
		for _, out := range []bool{true, false} {
			pz, ez := float32(4.75), float32(3.9)
			if !out {
				pz, ez = ez, pz
			}
			g, r, a, e := aboard(t, open, 2, 0.9, pz, 2, 0.9, ez)
			walls := r.d.train.Frames[1].Walls
			sec, got := 0.0, false
			for ; sec < 40 && !got; sec += 1.0 / game.Rate {
				x, z := e.X, e.Z
				tick(t, g, 1.0/game.Rate)
				if e.Frame != 2 {
					t.Fatalf("open %v out %v: left the car", open, out)
				}
				for _, w := range walls {
					if meet(x, z, e.X, e.Z, w[0], w[1], w[2], w[3]) {
						t.Fatalf("open %v out %v: through the wall at %.2f %.2f", open, out, e.X, e.Z)
					}
				}
				got = hero(a).HP < 100
			}
			if t.Logf("open %v, hero outside %v: struck after %.1f s", open, out, sec); !got {
				t.Errorf("open %v out %v: stands at %.2f %.2f", open, out, e.X, e.Z)
			}
		}
	}
}

// The hand brake is on the last platform: it is let go from there or through the open door, not
// through the boards or the shut door. The chest inside is not opened from the platform either.
func TestNothingTakenThroughTheCar(t *testing.T) {
	for _, c := range []struct {
		what string
		open bool
		x, z float32
		far  bool
	}{
		{"handbrake", false, 0.7, -4.6, false},
		{"handbrake", true, 0.8, -3.9, true},
		{"handbrake", false, 0, -3.8, true},
		{"handbrake", true, 0.1, -4.1, false},
		{"chest", true, -0.75, -4.7, true},
		{"chest", true, -0.4, -3.2, false},
	} {
		_, r, a, _ := aboard(t, c.open, 3, c.x, c.z, 2, 0, 3)
		for _, o := range r.fix[3] {
			if o.Type == r.d.handbrake && c.what == "handbrake" || o.Type != r.d.handbrake && c.what == "chest" && o.X == -0.75 && o.Z == -3.8 {
				if near := between(a.Entity, o)-o.R <= r.d.Hero.UseReach; !near {
					t.Errorf("%s from %.1f %.1f: too far for the test", c.what, c.x, c.z)
				}
				if r.reach(a, o) == c.far {
					t.Errorf("%s from %.1f %.1f, doors open %v: in reach %v", c.what, c.x, c.z, c.open, !c.far)
				}
				c.what = ""
				break
			}
		}
		if c.what != "" {
			t.Errorf("no %s", c.what)
		}
	}
}
