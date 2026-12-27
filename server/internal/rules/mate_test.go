package rules

import (
	"math"
	"math/rand"
	"testing"

	"karpaty/internal/game"
)

func newAlone(t testing.TB, seed int64) (*game.Game, *Rules, *game.Player) {
	g, r := newGame(t, seed)
	r.Mate = true
	return g, r, g.Enter("a", 0)
}

func helperOf(g *game.Game) *game.Player {
	for _, p := range g.Players {
		if p.Bot && p.Online {
			return p
		}
	}
	return nil
}

// The helper comes to somebody alone, gives the place up at once, and never plays by itself.
func TestMateComesAndGoes(t *testing.T) {
	g, r, a := newAlone(t, 1)
	tick(t, g, 3)
	if helperOf(g) != nil {
		t.Fatal("too early")
	}
	tick(t, g, 4)
	m := helperOf(g)
	if m == nil || m.Hero != 1 || r.online() != 2 {
		t.Fatalf("no helper, online %d", r.online())
	}
	tick(t, g, 30)
	put(m.Self.Slots, r.d.wood, 7, 10)
	x, z := m.X, m.Z
	b := g.Enter("b", 1) // the second one opens the page
	if b != m || b.Bot || count(b.Self.Slots, r.d.wood) != 7 || b.X != x || b.Z != z {
		t.Fatalf("the hero was not handed over: bot %v, %d wood", b.Bot, count(b.Self.Slots, r.d.wood))
	}
	tick(t, g, 10)
	if r.helper != nil || b.X != x || b.Z != z {
		t.Fatal("somebody else still moves the hero")
	}
	g.Quit(b)
	tick(t, g, 7)
	if helperOf(g) != b {
		t.Fatal("did not come back")
	}
	g.Quit(a)
	if r.online() != 0 {
		t.Fatal("plays alone")
	}
	g.Enter("a", 0)
	tick(t, g, 7)
	if helperOf(g) == nil {
		t.Fatal("did not come back after a pause")
	}
}

// Without the switch nobody comes.
func TestMateIsOff(t *testing.T) {
	g, r := newGame(t, 1)
	g.Enter("a", 0)
	tick(t, g, 20)
	if r.online() != 1 {
		t.Fatal("somebody came")
	}
}

// watch looks after one tick of the helper: no walls, no jumps, no spinning head.
type watch struct {
	frame          uint8
	x, z, yaw      float32
	seen, near, on int
}

func (w *watch) look(t *testing.T, g *game.Game, r *Rules, m, you *game.Player) {
	defer func() { w.frame, w.x, w.z, w.yaw = m.Frame, m.X, m.Z, m.Yaw }()
	w.seen++
	if between(m.Entity, you.Entity) < 12 {
		w.near++
	}
	if w.seen == 1 || hero(m).grace > 1 /* just got up, maybe in the car */ || hero(m).Down > 0 || hero(you).Down > 0 || w.frame != m.Frame {
		return
	}
	d := hyp(m.X-w.x, m.Z-w.z)
	if d > 2 {
		return // put somewhere by the rules: woke up in the car
	}
	if d > game.RunSpeed*1.8/game.Rate {
		t.Errorf("%.1f: %.2f m in a tick", g.Now, d)
	}
	if turn := math.Abs(math.Remainder(float64(m.Yaw-w.yaw), 2*math.Pi)); turn > botTurn/game.Rate+0.01 {
		t.Errorf("%.1f: turned by %.2f in a tick", g.Now, turn)
	}
	if m.Frame == 0 {
		return
	}
	for _, q := range r.d.train.Frames[m.Frame-1].Walls {
		if cross(w.x, w.z, m.X, m.Z, q[0], q[1], q[2], q[3]) {
			t.Errorf("%.1f: through a wall of frame %d, [%.2f %.2f] to [%.2f %.2f]", g.Now, m.Frame, w.x, w.z, m.X, m.Z)
		}
	}
}

// Somebody plays the chapter with a helper, and somebody sits down and does nothing: the train
// arrives in both cases.
func TestMatePlays(t *testing.T) {
	for _, kind := range []struct {
		name  string
		idle  bool
		skill float64
		most  float64 // minutes
	}{{"plays", false, 0.4, 25}, {"went for tea", true, 0, 40}} {
		t.Run(kind.name, func(t *testing.T) {
			for seed := int64(1); seed <= 5; seed++ {
				g, r, a := newAlone(t, seed)
				you := &bot{g: g, r: r, p: a, skill: kind.skill, target: -1, rnd: rand.New(rand.NewSource(seed))}
				downs, last := 0, ""
				r.Log = func(what string, p *game.Player) {
					if what == "down" {
						downs++
					}
					if len(what) > 6 && what[:6] == "quest " {
						last = what
						t.Logf("%d: %5.1f min %s", seed, g.Now/60, what)
					}
				}
				var w watch
				for g.Now < kind.most*60 && !r.s.Done && !t.Failed() {
					if !kind.idle {
						you.tick()
					}
					if err := g.Advance(); err != nil {
						t.Fatal(err)
					}
					if m := helperOf(g); m != nil {
						w.look(t, g, r, m, a)
					}
				}
				if !r.s.Done {
					q, s := r.current()
					m := helperOf(g)
					t.Fatalf("seed %d: not there in %.0f min, last %s, now %s.%d for %.0f s; helper in frame %d [%.1f %.1f], friend in %d [%.1f %.1f]", seed, g.Now/60, last, q.ID, s.Step, s.T, m.Frame, m.X, m.Z, a.Frame, a.X, a.Z)
				}
				t.Logf("seed %d: %.1f min, %d falls, near for %d%% of the time", seed, g.Now/60, downs, 100*w.near/max(1, w.seen))
			}
		})
	}
}
