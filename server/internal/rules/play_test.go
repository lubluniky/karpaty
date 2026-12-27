package rules

import (
	"os"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func newGame(t testing.TB, seed int64) (*game.Game, *Rules) {
	r := New()
	g, err := game.New(os.DirFS("../../.."), r, seed, "")
	if err != nil {
		t.Fatal(err)
	}
	return g, r
}

func tick(t testing.TB, g *game.Game, sec float64) {
	for end := g.Now + sec; g.Now < end; {
		if err := g.Advance(); err != nil {
			t.Fatal(err)
		}
	}
}

// use puts a hero next to a thing of the train and lets them use it.
func use(g *game.Game, p *game.Player, e *game.Entity) {
	g.Put(p, e.Frame, e.X*0.4, 1.05, e.Z)
	g.Do(p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
}

// The heart of the game: wood, steam, away, and stop at the tree.
func TestStandGoRide(t *testing.T) {
	g, r := newGame(t, 1)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	tick(t, g, 1)
	if a.Frame != 2 || b.Frame != 2 {
		t.Fatalf("they woke up in frames %d and %d", a.Frame, b.Frame)
	}
	put(a.Self.Slots, r.d.wood, 10, 10)
	put(a.Self.Slots, r.d.wood, 10, 10)
	use(g, b, r.gauges.throttle)
	if tick(t, g, 1); r.s.Engine.V != 0 {
		t.Fatal("it went without steam")
	}
	g.Put(a, 1, 0, 1.05, -1.7)
	for i := 0; i < 90 && r.s.Engine.Pressure < 50; i++ {
		if r.s.Engine.Fire < 60 {
			g.Do(a, &proto.Act{Do: proto.DoStoke})
		}
		tick(t, g, 1.2)
	}
	t.Logf("%.0f s: pressure %.0f, fire %.0f, stoked %d", g.Now, r.s.Engine.Pressure, r.s.Engine.Fire, r.s.Stoked)
	use(g, b, r.gauges.hand)
	tick(t, g, 1)
	if r.s.Engine.Hand {
		t.Fatal("the hand brake holds")
	}
	use(g, a, r.gauges.throttle)
	tick(t, g, 10)
	if g.World.Phase == proto.PhaseStop || g.Train.V < 3 {
		t.Fatalf("it stands: %+v", r.s.Engine)
	}
	for i := 0; i < 300 && g.World.Phase != proto.PhaseStop; i++ {
		r.s.Engine.Fire = max(r.s.Engine.Fire, 60)
		for _, p := range g.Players { // this one is about the train, not about the fight
			hero(p).HP = 1e6
		}
		tick(t, g, 1)
	}
	if s := r.ch.Track.Stops[1]; r.s.Stop != 1 || g.Train.S < s.S-3 || g.Train.S > s.S+1 {
		t.Fatalf("stopped at %.0f, stop %d", g.Train.S, r.s.Stop)
	}
	t.Logf("%.0f s: at the tree", g.Now)

	// Two with one saw.
	x := r.tree
	for _, p := range g.Players {
		hero(p).HP = 1e6
	}
	put(a.Self.Slots, r.d.saw, 1, 1)
	from := g.Now
	for i, p := range g.Players {
		g.Put(p, 0, x.X+1.2-2.4*float32(i), 0, x.Z)
		p.HP = 60000
	}
	for r.tree != nil && g.Now < from+60 {
		for len(r.mons) > 0 { // a blow stops the hands
			r.vanish(r.mons[0])
		}
		for _, p := range g.Players {
			hero(p).HP = 1e6
			g.Do(p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: x.ID})
		}
		tick(t, g, 0.2)
	}
	if d := g.Now - from; r.tree != nil || d < 12 || d > 30 {
		t.Fatalf("the tree took %.0f s", d)
	}
	n := 0
	g.NearObjects(x.WX, x.WZ, 8, func(_ int, o *game.Object) bool {
		if g.Map.ObjectTypes[o.Type] == "fallen" {
			n++
			if o.State != 1 {
				t.Error("the tree is sawn, its trunk is still on the rails")
			}
		}
		return true
	})
	if n != 1 {
		t.Errorf("%d trunks at the stop", n)
	}
}

// A window bears so much, boards bear more, and a broken door is mended with a plank.
func TestSmash(t *testing.T) {
	g, r := newGame(t, 1)
	p := g.Enter("a", 0)
	w := r.wins[3]
	m := r.appear(modeWatch, p.WX+30, p.WZ)
	blows := func(e *game.Entity) (n int) {
		for n = 1; !r.smash(e, 12, m) && n < 100; n++ {
		}
		return
	}
	put(p.Self.Slots, r.plank(), 6, 10)
	nails, _ := r.d.item("nails")
	put(p.Self.Slots, nails, 20, 40)
	g.Put(p, w.Frame, 0, 1.05, w.Z)
	use(g, p, w)
	if w.State&buildBoarded == 0 || count(p.Self.Slots, r.plank()) != 4 {
		t.Fatalf("no boards: %+v", p.Self.Slots)
	}
	if n := blows(w); n < 10 || n > 20 {
		t.Fatalf("a boarded window took %d blows", n)
	}
	if n := blows(r.wins[4]); n < 2 || n > 4 {
		t.Fatalf("glass took %d blows", n)
	}
	d := r.doors[0]
	blows(d)
	if d.State&buildBroken == 0 {
		t.Fatal("the door stands")
	}
	tick(t, g, 3)
	use(g, p, d)
	if d.State != 0 {
		t.Fatalf("the door is still broken: %d, %+v", d.State, p.Self.Slots)
	}
}

func BenchmarkTick(b *testing.B) {
	g, r := newGame(b, 1)
	g.Enter("a", 0)
	g.Enter("b", 1)
	r.d.World.MaxMonsters = 60
	fill := func() {
		for i := 0; len(r.mons) < 60 && i < 200; i++ {
			if x, z, ok := r.place(0, 20, 45); ok {
				r.appear([]int{modeWatch, modeCome}[i%2], x, z)
			}
		}
	}
	b.ReportAllocs()
	for b.Loop() {
		fill()
		for _, p := range g.Players {
			hero(p).HP = 1e6
		}
		if err := g.Advance(); err != nil {
			b.Fatal(err)
		}
	}
}

// What a quest cannot do without comes back when it is lost, and never more than there was.
func TestSupply(t *testing.T) {
	g, r := newGame(t, 2)
	p := g.Enter("a", 0)
	nails, _ := r.d.item("nails")
	all := func() (n int) {
		n = r.owned(nails) + r.spent(nails)
		for _, e := range r.items {
			if e.Type == nails && (e.Frame != 0 || r.close(e)) {
				n += int(e.Value)
			}
		}
		return
	}
	want := all()
	if want != 8 {
		t.Fatalf("%d nails at first", want)
	}
	shelf := func() *game.Entity {
		for _, e := range r.items {
			if e.Type == nails && loot(e).Still {
				return e
			}
		}
		return nil
	}
	if e := shelf(); e == nil || e.Frame != 3 {
		t.Fatal("no nails in the shop")
	}
	// Taken and thrown away in the wood, far from the train.
	x := shelf()
	g.Put(p, 3, 0.2, 1.05, x.Z)
	r.take(p, x)
	tick(t, g, 1)
	if shelf() != nil || r.owned(nails) != 8 {
		t.Fatalf("taken: %d in the bag, on the shelf %v", r.owned(nails), shelf())
	}
	g.Put(p, 0, 30, 0, 200)
	for i, s := range p.Self.Slots {
		if s.Item == nails {
			r.drop(p, i, 0)
		}
	}
	g.Put(p, 3, 0, 1.05, 0)
	tick(t, g, 1)
	if e := shelf(); e == nil || e.Value != 8 {
		t.Fatalf("lost in the wood, on the shelf %v", e)
	}
	// Boards take four, and they come back when the boards are torn off.
	w := r.wins[0]
	r.take(p, shelf())
	take(p.Self.Slots, nails, 8)
	put(p.Self.Slots, nails, 4, 40)
	fixed(w).Boards = 130
	w.State |= buildBoarded
	tick(t, g, 1)
	if shelf() != nil || all() != want {
		t.Fatalf("%d nails with boards up", all())
	}
	fixed(w).Boards = 0
	r.showWindow(w)
	tick(t, g, 1)
	if e := shelf(); e == nil || e.Value != 4 || all() != want {
		t.Fatalf("boards torn off: %d nails, on the shelf %v", all(), e)
	}
}
