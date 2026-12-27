package rules

import (
	"math"
	"math/rand"
	"os"
	"path/filepath"
	"testing"
	"time"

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
	if r.d.Mate.Back < r.d.Down.Missing {
		t.Error("the helper takes a hero nobody may touch yet")
	}
	g.Quit(b)
	x, z = b.X, b.Z
	tick(t, g, r.d.Mate.Back-5)
	if helperOf(g) != nil || b.X != x || b.Z != z || hero(b).Down != 0 {
		t.Fatal("took the hero of somebody who was just cut off")
	}
	tick(t, g, 12)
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
	if d > game.RunSpeed*1.7/game.Rate {
		t.Errorf("%.1f: %.2f m in a tick, frame %d [%.2f %.2f] to [%.2f %.2f], train %.1f m/s, dodging %.2f, SpeedK %.2f", g.Now, d, m.Frame, w.x, w.z, m.X, m.Z, r.s.Engine.V, hero(m).dodging, m.SpeedK)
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
	}{{"plays", false, 0.4, 25}, {"went for tea", true, 0, 60}} {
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

// A chapter with other quests: the helper does not know the way there and does not fall over it.
func TestMateInAnotherChapter(t *testing.T) {
	for _, script := range []bool{false, true} {
		l := &lab{}
		g, r, _ := newAlone(t, 1)
		for i := range r.ch.Quests {
			q := &r.ch.Quests[i]
			q.ID = "other_" + q.ID
			if q.After != "" {
				q.After = "other_" + q.After
			}
			if q.Back != "" {
				q.Back = "other_" + q.Back
			}
		}
		if script {
			r.play = l
		}
		tick(t, g, float64(r.d.Mate.Stuck)+60)
		if helperOf(g) == nil {
			t.Fatal("no helper")
		}
		if script && (l.helps == 0 || l.leads == 0) {
			t.Errorf("the script was asked %d times, %d of them to lead", l.helps, l.leads)
		}
		if r.moving() || r.s.Engine.Throttle > 0 {
			t.Error("it went off by itself")
		}
	}
}

// The friend sits in the train and wants to go. The helper does not keep it standing for a fight.
func TestMateComesHome(t *testing.T) {
	for seed := int64(1); seed <= 8; seed++ {
		g, r, a := newAlone(t, seed)
		tick(t, g, 8)
		m := helperOf(g)
		x, z, _ := r.place(0, 8, 14)
		g.Put(m, 0, x, 0, z)
		for range 10 {
			if x, z, ok := r.place(0, 10, 25); ok {
				r.appear(modeCome, x, z)
			}
		}
		r.seat(a)
		hero(a).HP, hero(m).HP = 1e6, 1e6
		sec := 0
		for ; sec < 30 && m.Frame == 0; sec++ {
			tick(t, g, 1)
		}
		if m.Frame == 0 {
			t.Errorf("seed %d: still out there after %d s", seed, sec)
		}
	}
}

// The save of a game without a helper is read by one with it, and the other way round.
func TestMateAndSaves(t *testing.T) {
	for _, now := range []bool{true, false} {
		g, r := newGame(t, 1)
		r.Mate = !now
		g.Enter("a", 0)
		tick(t, g, 20)
		raw, err := g.Snapshot()
		if err != nil {
			t.Fatal(err)
		}
		path := filepath.Join(t.TempDir(), "save.json")
		if err := os.WriteFile(path, raw, 0o644); err != nil {
			t.Fatal(err)
		}
		r = New()
		r.Mate = now
		if g, err = game.New(os.DirFS("../../.."), r, 1, path); err != nil {
			t.Fatal(err)
		}
		g.Enter("a", 0)
		tick(t, g, 20)
		if (helperOf(g) != nil) != now {
			t.Errorf("helper: want %v after a save with %v", now, !now)
		}
		if b := g.Enter("b", 1); b.Bot || r.online() != 2 {
			t.Error("the second one is not let in")
		}
	}
}

// The helper with sixty of them around, half of the time on the ground.
func BenchmarkMate(b *testing.B) {
	g, r, a := newAlone(b, 1)
	tick(b, g, 8)
	r.d.World.MaxMonsters = 60
	slow := 0 // ticks over the budget of 0.3 ms
	b.ReportAllocs()
	for i := 0; b.Loop(); i++ {
		for k := 0; len(r.mons) < 60 && k < 200; k++ {
			if x, z, ok := r.place(0, 20, 45); ok {
				r.appear([]int{modeWatch, modeCome}[k%2], x, z)
			}
		}
		if i%1200 == 0 {
			if x, z, ok := r.place(0, 5, 15); ok {
				g.Put(a, 0, x, 0, z)
			}
		} else if i%1200 == 600 {
			r.seat(a)
		}
		for _, p := range g.Players {
			hero(p).HP = 1e6
		}
		from := time.Now()
		if err := g.Advance(); err != nil {
			b.Fatal(err)
		}
		if time.Since(from) > 300*time.Microsecond {
			slow++
		}
	}
	b.ReportMetric(100*float64(slow)/float64(b.N), "%slow")
}
