package rules

import (
	"fmt"
	"strings"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// atTree puts two at the ends of the saw, the train stands before the tree.
func atTree(t testing.TB) (*game.Game, *Rules, *game.Player, *game.Player) {
	g, r, a, b := two(t)
	for i, s := range r.ch.Track.Stops {
		if s.ID == "fallen" {
			r.s.Stop, r.s.Engine.S = i, s.S
		}
	}
	put(a.Self.Slots, r.d.saw, 1, 1)
	tick(t, g, 0.1)
	for i, p := range g.Players {
		g.Put(p, 0, r.tree.X+1.4*float32(1-2*i), 0, r.tree.Z)
		r.look(p.Entity, r.tree.WX, r.tree.WZ)
	}
	return g, r, a, b
}

func saw(g *game.Game, r *Rules, p *game.Player) {
	g.Do(p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: r.tree.ID})
}

// A fall, or a defeat of both, costs time but not what is sawn already.
func TestFallKeepsTheSaw(t *testing.T) {
	g, r, a, b := atTree(t)
	saw(g, r, a)
	saw(g, r, b)
	tick(t, g, 6)
	was, shown := r.s.Saw, r.tree.Value
	if was < 0.2 || shown == 0 {
		t.Fatalf("sawn %.2f, shown %d", was, shown)
	}
	fall(t, r, a)
	tick(t, g, 0.1)
	if r.s.Saw < was {
		t.Fatalf("one fell: %.2f of %.2f", r.s.Saw, was)
	}
	fall(t, r, b)
	was, shown = r.s.Saw, r.tree.Value
	tick(t, g, float64(r.d.Down.RestartWait)+1)
	if r.s.Stats.Wipes != 1 || r.s.Stats.Woke != 1 || r.s.Saw != was || r.tree == nil || r.tree.Value != shown {
		t.Fatalf("%d defeats, sawn %.2f of %.2f", r.s.Stats.Wipes, r.s.Saw, was)
	}
	tick(t, g, 1)
	g.Put(a, 0, r.tree.X+1.4, 0, r.tree.Z)
	saw(g, r, a)
	tick(t, g, 1)
	if r.s.Saw <= was {
		t.Fatal("it does not go on from there")
	}
}

// Every blow is preceded by a sign to the one it goes for, half a second at the least, and the
// journal says who hit whom, from where and what warned them.
func TestSignBeforeBlow(t *testing.T) {
	g, r, a, b := atTree(t)
	var blows []string
	r.Log = func(what string, _ *game.Player) {
		if strings.HasPrefix(what, "blow: ") {
			blows = append(blows, what)
		}
	}
	for i := range 3 {
		r.appear(modeCome, a.WX+float32(i-1)*3, a.WZ-9)
	}
	for range 40 {
		for _, p := range []*game.Player{a, b} {
			hero(p).HP = 100
			if r.tree != nil && !hero(p).hands.on {
				saw(g, r, p)
			}
		}
		tick(t, g, 1)
	}
	if len(blows) < 5 {
		t.Fatalf("%d blows in 40 s", len(blows))
	}
	for _, l := range blows {
		if strings.Contains(l, "no sign") || strings.Contains(l, "sign 0.0") || strings.Contains(l, "sign 0.1") || strings.Contains(l, "sign 0.2") || strings.Contains(l, "sign 0.3") {
			t.Error(l)
		}
	}
	t.Logf("%d blows, the first: %s", len(blows), blows[0])
}

// After the second fall of both one of them hears a knock, after the third each hears a thing of
// their own; the first and the fourth are quiet, and nobody hears it twice.
func TestEchoOfFalls(t *testing.T) {
	c := newPair(t, 4, 2, 0.5, "")
	idle := func(int, *bot) {}
	for c.g.Now < 300 && !c.r.questDone("axe") {
		c.tick(t, nil)
	}
	for n, want := range []string{"", "hear.knock a", "hear.knock_in a, hear.seat b", ""} {
		from := len(c.log)
		c.r.restart()
		at := c.g.Now
		for c.g.Now < at+45 {
			for len(c.r.mons) > 0 {
				c.r.vanish(c.r.mons[0])
			}
			for k := range c.r.s.Air.Hear { // the usual sounds are not what is looked at
				c.r.s.Air.Hear[k] = c.g.Now + 99
			}
			c.tick(t, idle)
		}
		var got []string
		for _, l := range c.log[from:] {
			var now float64
			var key, who string
			if fmt.Sscanf(strings.TrimSpace(l), "%f %s %s", &now, &key, &who); strings.HasPrefix(key, "hear.") {
				got = append(got, key+" "+who)
				if now < at+4 {
					t.Errorf("fall %d: %s after %.1f s", n+1, key, now-at)
				}
			}
		}
		if s := strings.Join(got, ", "); s != want {
			t.Errorf("fall %d: heard %q, want %q", n+1, s, want)
		}
	}
}

// Who saws does not look around: the first blow never fells and leaves time to turn before the next,
// even if three come from behind at once.
func TestTimeToTurn(t *testing.T) {
	g, r, a, b := atTree(t)
	last, blows := map[*game.Player]float64{}, 0
	r.Log = func(what string, p *game.Player) {
		if what != "hurt" {
			return
		}
		if was, ok := last[p]; !ok && hero(p).HP <= 50 {
			t.Errorf("the first blow leaves %.0f", hero(p).HP)
		} else if ok && g.Now-was < 1.9 {
			t.Errorf("the next blow after %.1f s", g.Now-was)
		}
		last[p] = g.Now
		blows++
	}
	for i := range 3 {
		r.appear(modeCome, a.WX+float32(i-1), a.WZ-9)
	}
	for range 40 * game.Rate {
		for _, p := range []*game.Player{a, b} {
			if last[p] > 0 {
				hero(p).HP = 100
			}
			if r.tree != nil && !hero(p).hands.on {
				r.s.Saw = min(r.s.Saw, 0.3)
				saw(g, r, p)
			}
		}
		tick(t, g, 1.0/game.Rate)
	}
	if blows < 8 {
		t.Fatalf("%d blows in 40 s", blows)
	}
}

// In this very game a bot stood at the wall of the engine, a metre from the step, to the end of
// the night. The friend of who plays alone is the same bot.
func TestBotGetsIn(t *testing.T) {
	if x := playChapter(30, crewProfile{heroes: 2, skill: 0.5, bare: true, eyes: true}); !x.won {
		t.Fatalf("stuck at %s after %.0f s", x.stuck, x.sec)
	}
}

// Who is attacked learns of it before the friend in the next car is told: a whisper from who was
// not seen comes well before the blow, and the friend is called by the blow.
func TestVictimKnowsFirst(t *testing.T) {
	for _, at := range []struct {
		car     uint8
		z, from float32
	}{{2, 0.5, -3.5}, {1, -1.2, -3}} {
		for seed := range 5 {
			g, r := newGame(t, int64(100+seed))
			p, m := g.Enter("a", 0), g.Enter("b", 1)
			tick(t, g, 1)
			rideAt(r, 8)
			floor := func(car uint8) float32 { return r.d.train.Frames[car-1].Floor }
			g.Put(p, at.car, 0, floor(at.car), at.z)
			g.Put(m, 3-at.car, 0, floor(3-at.car), 0)
			p.Yaw = 0 // they come from behind
			e := r.appear(modeIn, p.WX, p.WZ)
			g.SetFrame(e, at.car, 0, floor(at.car), at.from)
			called := 0.0
			r.Log = func(what string, _ *game.Player) {
				if what == "called" && called == 0 {
					called = g.Now
				}
			}
			sign := 0.0
			for i := 0; i < 20*game.Rate && called == 0; i++ {
				tick(t, g, 1.0/game.Rate)
				if h := hero(p); h.signBy != 0 && sign == 0 {
					sign = h.signAt
				}
			}
			if called == 0 || sign == 0 || called-sign < 1.5 {
				t.Errorf("car %d seed %d: the sign at %.2f, the friend is told at %.2f", at.car, seed, sign, called)
			}
		}
	}
}

// Who is struck in the cab starts back at every blow, standing or on the way, even from a lamp or a
// bare hand; the first weak blow says that an axe does it better.
func TestBlowInTheCab(t *testing.T) {
	for _, ride := range []bool{false, true} {
		g, r := newGame(t, 5)
		a, b := g.Enter("a", 0), g.Enter("b", 1)
		tick(t, g, 1)
		if quiet(r); ride {
			rideAt(r, 8)
		}
		floor := r.d.train.Frames[0].Floor
		g.Put(b, 1, 0, floor, -1.75)
		g.Put(a, 2, 0, r.d.train.Frames[1].Floor, 2)
		e := r.appear(modeIn, b.WX, b.WZ)
		g.SetFrame(e, 1, 0.4, floor, -2.2)
		told := 0
		r.Log = func(what string, _ *game.Player) {
			if what == "weak blow" {
				told++
			}
		}
		for i := range 5 {
			r.look(b.Entity, e.WX, e.WZ)
			hp, z := e.HP, e.Z
			g.Do(b, &proto.Act{Do: proto.DoAttack, Has: proto.ActHasId, Id: e.ID})
			if e.HP >= hp {
				t.Fatalf("ride %t: blow %d missed", ride, i)
			}
			back := float32(0)
			for range 24 {
				tick(t, g, 1.0/game.Rate)
				back = max(back, z-e.Z)
			}
			if back < 0.15 {
				t.Errorf("ride %t: blow %d moved it by %.2f", ride, i, back)
			}
		}
		if told != 1 {
			t.Errorf("ride %t: told %d times", ride, told)
		}
	}
}

// The button calls from 1.88 m by the reckoning of the client, a step off from ours: we never refuse it.
func TestHelpFromWhereTheButtonIs(t *testing.T) {
	g, r, a, b := two(t)
	quiet(r)
	fall(t, r, a)
	g.Put(b, 0, a.X+2.1, 0, a.Z)
	g.Do(b, &proto.Act{Do: proto.DoRevive, Has: proto.ActHasId, Id: a.ID})
	if hero(b).hands.what != proto.DoRevive {
		t.Fatal("refused from 2.1 m")
	}
}

// The seconds a fallen one sees are those of the server: they stand while the friend helps, and at
// the end one comes round in the car.
func TestSecondsOfTheFallen(t *testing.T) {
	g, r, a, b := two(t)
	quiet(r)
	fall(t, r, a)
	tick(t, g, 10)
	if want := uint16(r.d.Down.WakeAt) - 10; a.Value < want-1 || a.Value > want+1 {
		t.Fatalf("%d s after ten", a.Value)
	}
	g.Put(b, 0, a.X+0.8, 0, a.Z)
	was := a.Value
	g.Do(b, &proto.Act{Do: proto.DoRevive, Has: proto.ActHasId, Id: a.ID})
	tick(t, g, float64(r.d.Down.Revive)-0.5)
	if hero(b).hands.what != proto.DoRevive || a.Value+1 < was {
		t.Fatalf("%d s of %d while somebody helps", a.Value, was)
	}
	g.Put(b, 0, a.X+20, 0, a.Z)
	for i := 0; i < 70*game.Rate && hero(a).Down > 0; i++ {
		hero(b).HP = 100
		tick(t, g, 1.0/game.Rate)
		if hero(a).Down > 0 && a.Value == 0 && r.d.Down.WakeAt-hero(a).Down > 0 {
			t.Fatal("nought before the time")
		}
	}
	if hero(a).Down > 0 || a.Frame == 0 || a.Value != 0 {
		t.Fatalf("not in the car: frame %d, %d s", a.Frame, a.Value)
	}
}

// Nobody came in time, and one of them is in the car already, a step from the place where the fallen
// one wakes: it goes back along the car, and there are four seconds to look round.
func TestWakeBesideOne(t *testing.T) {
	for _, ride := range []bool{false, true} {
		for hero2 := range 2 {
			g, r, a, b := two(t)
			quiet(r)
			if hero2 == 1 {
				a, b = b, a
			}
			if ride {
				rideAt(r, 8)
			}
			g.Put(b, 1, 0, r.d.train.Frames[0].Floor, -1.75)
			r.seat(a) // where it will be
			x, z := a.X, a.Z
			fall(t, r, a)
			hero(a).Down = r.d.Down.WakeAt - 0.01
			e := r.appear(modeIn, b.WX, b.WZ)
			g.SetFrame(e, 2, x*0.5, a.Y, z-side(z)) // from the middle of the car, where there is room to go
			for i := 0; i < game.Rate && hero(a).Down > 0; i++ {
				tick(t, g, 1.0/game.Rate)
			}
			if hero(a).Down > 0 || a.Frame != 2 || hyp(a.X-x, a.Z-z) > 0.1 {
				t.Fatalf("ride %t: awake in car %d at %.1f, not at %.1f", ride, a.Frame, a.Z, z)
			}
			if r.s.Stats.Woke != 1 || r.s.Stats.Wipes != 0 {
				t.Fatalf("%d times awake, %d defeats", r.s.Stats.Woke, r.s.Stats.Wipes)
			}
			if d := between(a.Entity, e); d > 1.4 {
				t.Fatalf("ride %t: it was %.1f m away", ride, d)
			}
			hp, far := hero(a).HP, float32(0)
			for i := range 4*game.Rate - 2 {
				hero(b).HP = 100
				tick(t, g, 1.0/game.Rate)
				far = max(far, between(a.Entity, e))
				if hero(a).HP < hp {
					t.Fatalf("ride %t, hero %d: struck %.1f s after waking", ride, a.Hero, float32(i)/game.Rate)
				}
			}
			if far < 2.4 {
				t.Errorf("ride %t, hero %d: it went only %.1f m away", ride, a.Hero, far)
			}
		}
	}
}
