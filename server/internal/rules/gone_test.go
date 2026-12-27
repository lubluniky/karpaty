package rules

import (
	"math/rand"
	"os"
	"path/filepath"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// two are out by the train with nobody around; b has a page that can fall silent.
func two(t testing.TB) (*game.Game, *Rules, *game.Player, *game.Player) {
	g, r := newGame(t, 1)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	tick(t, g, 1)
	x, z, _ := r.place(0, 12, 16)
	g.Put(a, 0, x, 0, z)
	g.Put(b, 0, x+1, 0, z)
	for _, p := range g.Players {
		hero(p).Wind, hero(p).grace = 0, 0
	}
	return g, r, a, b
}

// cut is every way to be away: the connection is closed, or open and silent.
var cut = []struct {
	name     string
	off, on  func(g *game.Game, p *game.Player)
	speaking bool
}{
	{"closed", func(g *game.Game, p *game.Player) { g.Quit(p) }, func(g *game.Game, p *game.Player) { g.Enter("b", 1) }, false},
	{"silent", func(g *game.Game, p *game.Player) { p.Heard = max(1, g.Tick-3*game.Rate) }, func(g *game.Game, p *game.Player) { p.Heard = 0 }, true},
}

func fall(t testing.TB, r *Rules, p *game.Player) {
	t.Helper()
	e := r.appear(modeCome, p.WX+1, p.WZ)
	hero(p).grace, hero(p).back, hero(p).HP = 0, 0, 50
	r.hurt(p, 1e6, e)
	r.vanish(e)
	if hero(p).Down == 0 {
		t.Fatal("still on their feet")
	}
}

// Those without a ticket stand all around: who is away keeps every wound they have and stays put.
func TestGoneIsNotTouched(t *testing.T) {
	for _, c := range cut {
		for _, down := range []bool{false, true} {
			g, r, a, b := two(t)
			r.seat(a)
			if down {
				fall(t, r, b)
			}
			tick(t, g, 1)
			c.off(g, b)
			tick(t, g, 0.2)
			x, z, hp, on := b.X, b.Z, hero(b).HP, hero(b).Down
			for i := range 6 {
				r.appear(modeCome, b.WX+float32(i%3)-1, b.WZ+float32(i/3)*2-1)
			}
			for range 40 {
				hero(a).HP = 1e6
				tick(t, g, 1)
				if h := hero(b); h.HP < hp || h.Down != on || h.Held || b.X != x || b.Z != z {
					t.Fatalf("%s, down %v: HP %.0f of %.0f, down %.2f of %.2f, held %v, moved %.1f", c.name, down, h.HP, hp, h.Down, on, h.Held, hyp(b.X-x, b.Z-z))
				}
			}
			if r.s.Stats.Wipes != 0 {
				t.Fatal("a defeat")
			}
		}
	}
}

// The minute on the ground stands still, and a friend raises them all the same.
func TestGoneIsRaised(t *testing.T) {
	for _, c := range cut {
		g, r, a, b := two(t)
		fall(t, r, b)
		tick(t, g, 2)
		c.off(g, b)
		tick(t, g, 100)
		if d := hero(b).Down; d == 0 || d > 5 {
			t.Fatalf("%s: down for %.1f s", c.name, d)
		}
		g.Do(a, &proto.Act{Do: proto.DoRevive, Has: proto.ActHasId, Id: b.ID})
		tick(t, g, float64(r.d.Down.Revive)+0.5)
		if hero(b).Down != 0 || r.s.Stats.Revives != 1 || b.Frame != 0 {
			t.Fatalf("%s: not raised", c.name)
		}
	}
}

// The one who is left falls too: no defeat, they come round in the car. The other is still there.
func TestNoDefeatWithoutOne(t *testing.T) {
	for _, c := range cut {
		for _, first := range []bool{true, false} { // who falls first
			g, r, a, b := two(t)
			fall(t, r, b)
			if first {
				fall(t, r, a)
			}
			tick(t, g, 1)
			c.off(g, b)
			tick(t, g, 1)
			if !first {
				fall(t, r, a)
			}
			tick(t, g, float64(max(r.d.Down.SecondWindWait, r.d.Down.RestartWait))+3)
			if hero(a).Down != 0 || a.Frame != 2 || r.s.Stats.Wipes != 0 || r.s.Ease != 1 {
				t.Fatalf("%s: down %.1f, frame %d, %d defeats", c.name, hero(a).Down, a.Frame, r.s.Stats.Wipes)
			}
			c.on(g, b)
			tick(t, g, 1)
			if hero(b).Down == 0 || b.Frame != 0 {
				t.Fatalf("%s: b was moved", c.name)
			}
			tick(t, g, float64(r.d.Down.WakeAt)+1)
			if hero(b).Down != 0 {
				t.Fatalf("%s: b lies for ever", c.name)
			}
		}
	}
}

// Back to the same place, or into the car if the train has gone; nobody hits them for three seconds.
func TestComesBack(t *testing.T) {
	for _, c := range cut {
		for _, left := range []bool{false, true} {
			g, r, a, b := two(t)
			x, z, _ := r.place(0, 55, 60) // deep in the wood
			g.Put(b, 0, x, 0, z)
			r.seat(a)
			tick(t, g, 1)
			c.off(g, b)
			tick(t, g, 1)
			if left {
				r.s.Engine.S += 50
			}
			tick(t, g, 30)
			c.on(g, b)
			tick(t, g, 0.1)
			if left && b.Frame != 2 || !left && (b.Frame != 0 || b.X != x || b.Z != z) {
				t.Fatalf("%s, the train left %v: frame %d, %.1f m away", c.name, left, b.Frame, hyp(b.X-x, b.Z-z))
			}
			e := r.appear(modeCome, x+20, z)
			tick(t, g, float64(r.d.Down.Back)-0.5)
			hero(b).grace = 0
			if r.hurt(b, 1, e) {
				t.Fatalf("%s: hit too early", c.name)
			}
			tick(t, g, 1)
			hero(b).grace = 0
			if !r.hurt(b, 1, e) {
				t.Fatalf("%s: never hit again", c.name)
			}
		}
	}
}

// Away for eleven minutes: the hero is as they were left. For ten of them there is no defeat, then
// the other one plays by the rules for one, and a defeat takes both to the car.
func TestAwayForLong(t *testing.T) {
	for _, c := range cut {
		for _, down := range []bool{false, true} {
			g, r, a, b := two(t)
			r.seat(a)
			if down {
				fall(t, r, b)
			}
			tick(t, g, 1)
			c.off(g, b)
			tick(t, g, 0.2)
			x, z, hp, on, away := b.X, b.Z, hero(b).HP, hero(b).Down, g.Now
			stay := func(until float64) {
				for g.Now-away < until {
					hero(a).HP = 1e6
					tick(t, g, 1)
					if h := hero(b); h.HP < hp || h.Down != on || h.Held || b.X != x || b.Z != z {
						t.Fatalf("%s, down %v, after %.0f s: HP %.0f of %.0f, down %.2f of %.2f, moved %.1f", c.name, down, g.Now-away, h.HP, hp, h.Down, on, hyp(b.X-x, b.Z-z))
					}
				}
			}
			stay(r.d.Down.Missing - 30)
			fall(t, r, a)
			tick(t, g, float64(r.d.Down.SecondWindWait)+2)
			if hero(a).Down != 0 || r.s.Stats.Wipes != 0 {
				t.Fatalf("%s: %d defeats in the tenth minute", c.name, r.s.Stats.Wipes)
			}
			stay(r.d.Down.Missing + 60)
			hero(a).Wind = 0
			fall(t, r, a)
			tick(t, g, float64(r.d.Down.RestartWait)+2)
			if r.s.Stats.Wipes != 1 || hero(a).Down != 0 {
				t.Fatalf("%s: %d defeats after the tenth minute, down %.1f", c.name, r.s.Stats.Wipes, hero(a).Down)
			}
			c.on(g, b)
			tick(t, g, 1)
			if h := hero(b); h.Down != 0 || h.HP <= 0 || b.Frame != 2 {
				t.Fatalf("%s: b came back to frame %d, down %.1f", c.name, b.Frame, h.Down)
			}
		}
	}
}

// The three seconds are counted from when they see the game.
func TestComesBackAndLoads(t *testing.T) {
	g, r, _, b := two(t)
	fall(t, r, b)
	tick(t, g, 1)
	g.Quit(b)
	g.Enter("b", 1)
	b.Loading = true
	tick(t, g, 1)
	down := hero(b).Down
	tick(t, g, 20)
	if hero(b).Down != down {
		t.Fatal("the time on the ground runs while the page loads")
	}
	b.Loading = false
	tick(t, g, 2)
	if r.prey(b) {
		t.Fatal("dragged away before they looked around")
	}
	if tick(t, g, 2); !r.prey(b) || hero(b).Down <= down {
		t.Fatal("safe for ever")
	}
}

// Nobody hears both: the world stands. The first word sets it going, and nobody strikes at once.
func TestBothAreSilent(t *testing.T) {
	g, r, a, b := two(t)
	a.Heard, b.Heard = g.Tick, g.Tick
	advance(t, g, 3*game.Rate)
	now := g.Now
	if advance(t, g, 200); !g.World.Paused || g.Now != now {
		t.Fatal("it goes on without them")
	}
	a.Heard = g.Tick
	advance(t, g, 2)
	if g.World.Paused || hero(a).back <= 0 {
		t.Fatalf("paused %v, %.1f s to look around", g.World.Paused, hero(a).back)
	}
	if hero(b).Gone != true || r.here(b) {
		t.Fatal("b is not away")
	}
}

// The tree is sawn by the one who is left, slower; tickets, the radio and boarding do not wait.
func TestOneFinishesForTwo(t *testing.T) {
	for _, c := range cut {
		g, r, a, b := two(t)
		put(b.Self.Slots, r.d.saw, 1, 1)
		put(a.Self.Slots, r.d.axe, 1, 1)
		e := r.tree
		for i, st := range r.ch.Track.Stops { // the train stands before it
			if st.ID == "fallen" {
				r.s.Stop, r.s.Engine.S = i, st.S
			}
		}
		tick(t, g, 0.1)
		g.Put(a, 0, e.X+1.4, 0, e.Z)
		g.Put(b, 0, e.X-1.4, 0, e.Z)
		for _, p := range g.Players {
			g.Do(p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
		}
		tick(t, g, 5)
		both := r.s.Saw
		c.off(g, b)
		tick(t, g, 5)
		alone := r.s.Saw - both
		if !hero(a).hands.on || alone <= 0 || alone >= both {
			t.Fatalf("%s: %.2f by two, %.2f alone", c.name, both, alone)
		}
		for i := 0; i < 80 && r.tree != nil; i++ {
			hero(a).HP = 1e6
			g.Do(a, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID}) // a blow stops the hands
			tick(t, g, 1)
		}
		if r.tree != nil {
			t.Fatalf("%s: the tree still lies there, %.2f", c.name, r.s.Saw)
		}
		r.seat(a)
		tick(t, g, gone)
		if q := r.crew(); q != 1 || !r.aboard() {
			t.Fatalf("%s: a crew of %d, aboard %v", c.name, q, r.aboard())
		}
	}
}

// The server starts anew in the middle of trouble; one is back at once, the other a minute later.
func TestServerStartsAnew(t *testing.T) {
	g, r, _, b := two(t)
	fall(t, r, b)
	tick(t, g, 2)
	down, x, z := hero(b).Down, b.X, b.Z
	raw, err := g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "save.json")
	if err := os.WriteFile(path, raw, 0o644); err != nil {
		t.Fatal(err)
	}
	r = New()
	if g, err = game.New(os.DirFS("../../.."), r, 1, path); err != nil {
		t.Fatal(err)
	}
	a := g.Enter("a", 0)
	tick(t, g, 0.1)
	if hero(a).back < 2 {
		t.Fatal("no time to look around")
	}
	tick(t, g, 60)
	b = g.Players[1]
	if hero(b).Down != down || r.s.Stats.Wipes != 0 {
		t.Fatalf("down for %.1f s, was %.1f", hero(b).Down, down)
	}
	g.Enter("b", 1)
	tick(t, g, 1)
	if b.X != x || b.Z != z || hero(b).Down <= down {
		t.Fatal("not where they were")
	}
}

// A whole evening on bad Wi-Fi: now one, now the other is away for seconds or minutes, by turns
// in both ways. The train arrives, nobody is touched while away, and no defeat comes of it.
func TestBadWifi(t *testing.T) {
	for seed := int64(1); seed <= 40; seed++ {
		g, r := newGame(t, seed)
		rnd := rand.New(rand.NewSource(seed))
		var bots [2]*bot
		var till, next [2]float64
		var hp [2]float32
		for i := range bots {
			bots[i] = &bot{g: g, r: r, p: g.Enter("ab"[i:i+1], uint8(i)), skill: 0.05 * float64(seed%8), target: -1, rnd: rand.New(rand.NewSource(seed*2 + int64(i)))}
			next[i] = 20 + rnd.Float64()*60
		}
		cuts, near := 0, 0.0 // when somebody was away last
		for g.Now < 40*60 && !r.s.Done {
			for i, b := range bots {
				p, o := b.p, bots[1-i].p
				switch {
				case till[i] == 0 && g.Now > next[i] && r.here(o):
					cuts++
					till[i] = g.Now + []float64{3, 15, 60, 150}[rnd.Intn(4)]
					if cuts%2 == 0 {
						g.Quit(p)
					} else {
						p.Heard = max(1, g.Tick-3*game.Rate)
					}
					hp[i] = hero(p).HP
				case till[i] != 0 && g.Now > till[i]:
					till[i], next[i] = 0, g.Now+30+rnd.Float64()*90
					if p.Heard = 0; !p.Online {
						g.Enter("", p.Hero)
					}
				}
				if till[i] == 0 {
					b.tick()
				} else if near = g.Now; hero(p).HP < hp[i]-3 { // hunger and cold take their share
					t.Fatalf("seed %d, %.0f s: hurt while away, %.0f of %.0f", seed, g.Now, hero(p).HP, hp[i])
				}
			}
			was := r.s.Stats.Wipes
			if err := g.Advance(); err != nil {
				t.Fatal(err)
			}
			if r.s.Stats.Wipes > was && g.Now-near < 1 {
				t.Fatalf("seed %d, %.0f s: a defeat with one of them away", seed, g.Now)
			}
		}
		if !r.s.Done {
			q, s := r.current()
			t.Fatalf("seed %d: not there, now %s.%d for %.0f s", seed, q.ID, s.Step, s.T)
		}
		t.Logf("seed %d: %.1f min, away %d times, %d falls, %d defeats", seed, g.Now/60, cuts, r.s.Stats.Downs, r.s.Stats.Wipes)
	}
}

// Who opens the page again after the end of a chapter sees its last page and not an idle train.
func TestLastPageAgain(t *testing.T) {
	g, r, _, b := two(t)
	pages := map[*game.Player]int{}
	r.Log = func(what string, p *game.Player) {
		if what == "last page" {
			pages[p]++
		}
	}
	r.Join(b, false)
	if len(pages) != 0 {
		t.Fatal("the last page in the middle of the chapter")
	}
	r.ch.Next = 0 // or they are in the next chapter before the page is asked for again
	r.s.Done = true
	tick(t, g, 45)
	if len(pages) != 2 || pages[b] != 1 {
		t.Fatalf("pages at the end: %v", pages)
	}
	r.Join(b, false)
	if pages[b] != 2 {
		t.Fatal("no last page after coming back")
	}
	g.World.Chapter = 5
	if r.Join(b, false); pages[b] != 2 {
		t.Fatal("a last page over the letter")
	}
}

// The video card took the picture away from b: the world waits for both, but not for ever, and b is
// not touched even when it goes on. A page that opens itself anew sees again once it is ready.
func TestBlind(t *testing.T) {
	act := func(g *game.Game, p *game.Player, do uint8, n uint16) {
		g.Do(p, &proto.Act{Do: do, Has: proto.ActHasN, N: n})
	}
	g, r, a, b := two(t)
	for i := range 4 {
		r.appear(modeCome, b.WX+1+float32(i)*0.2, b.WZ)
	}
	act(g, b, proto.DoPause, 2)
	now, hp, x, z := g.Now, hero(b).HP, b.X, b.Z
	advance(t, g, 20*game.Rate)
	if g.Now > now+0.1 || !g.World.Paused {
		t.Fatalf("the world went on for %.1f s", g.Now-now)
	}
	act(g, b, proto.DoPause, 2) // the link hiccuped, the page says it again: the wait is no longer for that
	act(g, a, proto.DoPause, 0)
	if g.Quit(b); b.Blind == 0 {
		t.Error("the page closed to open itself anew, and nobody waits for it")
	}
	g.Enter("b", 1)
	advance(t, g, (blind-20+1)*game.Rate)
	if g.World.Paused || g.Now < now+0.5 {
		t.Fatal("the friend waits for ever")
	}
	if r.plays(b) || r.prey(b) {
		t.Fatal("b sees nothing and is prey")
	}
	hero(a).grace = 1e6
	tick(t, g, 10)
	if hero(b).HP < hp || abs32(b.X-x) > 0.1 && b.Frame == 0 || abs32(b.Z-z) > 0.1 && b.Frame == 0 {
		t.Errorf("b was touched: %v → %v", hp, hero(b).HP)
	}
	act(g, b, proto.DoReady, 0)
	if b.Blind != 0 || !r.plays(b) {
		t.Error("b sees again, and nobody believes it")
	}
	act(g, b, proto.DoPause, 2)
	advance(t, g, game.Rate)
	act(g, b, proto.DoPause, 3)
	if advance(t, g, 2); g.World.Paused || !r.plays(b) {
		t.Error("the picture is back and the world stands")
	}
}

// It does not matter which of the two has lost the picture, nor when both have.
func TestBlindEither(t *testing.T) {
	for _, who := range [][]int{{0}, {1}, {0, 1}} {
		g, _, _, _ := two(t)
		for _, i := range who {
			pause(g, g.Players[i], 2)
		}
		now := g.Now
		for k, i := range who {
			if advance(t, g, 5*game.Rate); !g.World.Paused || g.Now != now {
				t.Errorf("%v: the world goes on after %d are back", who, k)
			}
			pause(g, g.Players[i], 3)
		}
		if advance(t, g, 5); g.World.Paused {
			t.Errorf("%v: everybody sees and the world stands", who)
		}
	}
}
