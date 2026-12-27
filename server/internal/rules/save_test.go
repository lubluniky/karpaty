package rules

import (
	"encoding/json"
	"math/rand"
	"os"
	"path/filepath"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// A save in the middle of a chapter comes back as it was, and the game can be won from there.
func TestSaveInTheMiddle(t *testing.T) {
	g, r := newGame(t, 3)
	bots := make([]*bot, 2)
	play := func(g *game.Game, r *Rules, until func() bool) {
		for i, p := range g.Players {
			bots[i] = &bot{g: g, r: r, p: p, skill: 1, target: -1, rnd: rand.New(rand.NewSource(int64(i)))}
		}
		for end := g.Now + 1500; !until() && g.Now < end; {
			for _, b := range bots {
				b.tick()
			}
			if err := g.Advance(); err != nil {
				t.Fatal(err)
			}
		}
		if !until() {
			t.Fatalf("not reached, %.0f s, quests %+v", g.Now, r.s.Quests)
		}
	}
	g.Enter("a", 0)
	g.Enter("b", 1)
	play(g, r, func() bool { return g.Train.V > 9 })
	raw, err := g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	t.Logf("a save is %d KB", len(raw)/1024)
	path := filepath.Join(t.TempDir(), "save.json")
	if err := os.WriteFile(path, raw, 0o644); err != nil {
		t.Fatal(err)
	}
	r2 := New()
	g2, err := game.New(os.DirFS("../../.."), r2, 3, path)
	if err != nil {
		t.Fatal(err)
	}
	a, _ := json.Marshal(r.s)
	b, _ := json.Marshal(r2.s)
	if string(a) != string(b) {
		t.Fatalf("the state differs:\n%s\n%s", a, b)
	}
	if len(r2.wins) != len(r.wins) || len(r2.doors) != len(r.doors) || r2.gauges.fire == nil || r2.tree == nil || len(r2.mons) != len(r.mons) || len(r2.items) != len(r.items) {
		t.Fatalf("the train came back in pieces: %d windows, %d doors", len(r2.wins), len(r2.doors))
	}
	for _, p := range g2.Players { // the network does this when somebody comes back
		p.Online = true
		r2.Join(p, false)
	}
	play(g2, r2, func() bool { return r2.s.Done })
}

// The sawn tree lies on both sides of the rails, also after a save, and nobody saws it again.
func TestSawnTreeStays(t *testing.T) {
	g, r := newGame(t, 1)
	a := g.Enter("a", 0)
	put(a.Self.Slots, r.d.saw, 1, 1)
	e := r.tree
	g.Put(a, 0, e.X+1.4, 0, e.Z)
	r.s.Saw = 0.99
	g.Do(a, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
	tick(t, g, 2)
	if r.tree != nil || g.Get(e.ID) != e || e.HP != 0 || e.R != 0 {
		t.Fatalf("tree %v, HP %d", r.tree != nil, e.HP)
	}
	raw, err := g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "save.json")
	if err := os.WriteFile(path, raw, 0o644); err != nil {
		t.Fatal(err)
	}
	r2 := New()
	g2, err := game.New(os.DirFS("../../.."), r2, 1, path)
	if err != nil {
		t.Fatal(err)
	}
	if o := g2.Get(e.ID); o == nil || o.HP != 0 || r2.tree != nil {
		t.Fatal("whole again after a save")
	}
	a = g2.Enter("a", 0)
	g2.Do(a, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
	tick(t, g2, 1)
	if hero(a).hands.on {
		t.Fatal("sawn a second time")
	}
}

// A door broken before the defeat is a door again: it opens, and they are not locked in.
func TestDefeatMendsDoors(t *testing.T) {
	g, r := newGame(t, 1)
	a := g.Enter("a", 0)
	tick(t, g, 1)
	e := r.appear(modeCome, 20, 130)
	for _, d := range r.doors {
		r.smash(d, 1e6, e)
		if d.X == 0 && !r.doorsOpen(d.Frame, d.Z-1, d.Z+1) {
			t.Errorf("the broken door %s lets nobody through", fixed(d).Place)
		}
	}
	r.restart()
	for _, d := range r.doors {
		if d.State&buildBroken != 0 || d.HP == 0 {
			t.Fatalf("door %s: state %d, HP %d", fixed(d).Place, d.State, d.HP)
		}
		g.Put(a, d.Frame, d.X*0.5, 1.05, d.Z+0.5)
		g.Do(a, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: d.ID})
		tick(t, g, 1)
		if d.State&buildOpen == 0 {
			t.Errorf("door %s does not open", fixed(d).Place)
		}
	}
}

// One fell and lost the connection, then the other fell: who comes back is not left lying there.
func TestDefeatOfOneAway(t *testing.T) {
	g, r := newGame(t, 1)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	x, z, _ := r.place(0, 20, 30)
	for _, p := range []*game.Player{a, b} {
		g.Put(p, 0, x, 0, z)
		hero(p).Wind, hero(p).grace = 0, 0
	}
	e := r.appear(modeCome, x+1, z)
	r.hurt(b, 1e6, e)
	g.Quit(b)
	r.hurt(a, 1e6, e)
	if hero(a).Down == 0 || hero(b).Down == 0 {
		t.Fatal("still on their feet")
	}
	tick(t, g, float64(r.d.Down.RestartWait)+90)
	if r.s.Stats.Wipes == 0 {
		t.Fatal("no defeat")
	}
	g.Enter("b", 1)
	tick(t, g, 1)
	if h := hero(b); h.Down > 0 || h.HP <= 0 || b.Frame != 2 {
		t.Fatalf("down %.2f, HP %.0f, frame %d", h.Down, h.HP, b.Frame)
	}
}

// Both down: they wake in the car, keep what they had, and the night is weaker.
func TestDefeat(t *testing.T) {
	g, r := newGame(t, 1)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	put(a.Self.Slots, r.d.wood, 7, 10)
	x, z, _ := r.place(0, 20, 30)
	m := r.appear(modeWatch, x, z)
	g.Put(a, 0, x, 0, z)
	g.Put(b, 0, x+3, 0, z)
	tick(t, g, 0.2)
	r.hurt(a, 500, m)
	if tick(t, g, 1); hero(a).Down == 0 || !a.Rooted {
		t.Fatal("a stands")
	}
	r.help(b, a.Entity)
	g.Put(b, 0, a.X+1, 0, a.Z)
	r.help(b, a.Entity)
	if tick(t, g, 4); hero(a).Down != 0 || r.s.Stats.Revives != 1 {
		t.Fatalf("a was not raised: %+v", hero(b).hands)
	}
	hero(a).grace = 0
	r.hurt(a, 500, m)
	r.hurt(b, 500, m)
	if tick(t, g, 6); a.Frame != 2 || b.Frame != 2 || hero(a).Down+hero(b).Down != 0 || r.s.Ease >= 1 {
		t.Fatalf("no new beginning: %+v %+v", hero(a), r.s.Ease)
	}
	if count(a.Self.Slots, r.d.wood) != 7 {
		t.Fatal("the wood is lost")
	}
}
