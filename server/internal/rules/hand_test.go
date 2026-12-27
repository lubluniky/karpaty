package rules

import (
	"os"
	"path/filepath"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// What is in the hand after a thing is got: every thing of the chapter by every way it comes.
// A tool is in the hand at once instead of the lamp or of nothing, and never instead of another
// tool; what is not for the hand stays in the bag. The lamp shines all the same.
func TestWhatIsInTheHand(t *testing.T) {
	ways := map[string]func(t *testing.T, g *game.Game, r *Rules, a, b *game.Player, item uint16){
		"picks up": func(t *testing.T, g *game.Game, r *Rules, a, _ *game.Player, item uint16) {
			r.take(a, r.lay(item, 1, a.Frame, a.X, a.Y, a.Z, 0))
		},
		"is given": func(t *testing.T, g *game.Game, r *Rules, a, b *game.Player, item uint16) {
			put(b.Self.Slots, item, 1, 1)
			g.Put(b, a.Frame, a.X+0.5, a.Y, a.Z)
			g.Do(b, &proto.Act{Do: proto.DoGive, Has: proto.ActHasId | proto.ActHasItem | proto.ActHasN, Id: a.ID, Item: item, N: 1})
		},
		"from a crate": func(t *testing.T, g *game.Game, r *Rules, a, _ *game.Player, item uint16) { r.gain(a, item, 1) },
		"from a box": func(t *testing.T, g *game.Game, r *Rules, a, _ *game.Player, item uint16) {
			for _, e := range r.fix[1] {
				if len(fixed(e).Slots) > 0 {
					g.Put(a, 1, e.X*0.5, a.Y, e.Z)
					fixed(e).Slots[0] = proto.Slot{Item: item, N: 1}
					free := 0
					for a.Self.Slots[free].Item != 0 {
						free++
					}
					r.moveItem(a, e, 128, free)
					return
				}
			}
			t.Fatal("no box")
		},
	}
	names := []string{"axe", "saw", "plank", "wood", "coal", "nails", "flare", "bandage", "lantern", "crowbar", "nailgun"}
	for way, get := range ways {
		for _, name := range names {
			for _, had := range []string{"", "flashlight", "lantern", "axe", "saw"} {
				if had == name {
					continue
				}
				g, r, a, b := two(t)
				id := func(s string) (n uint16) {
					if s != "" {
						n, _ = r.d.item(s)
					}
					return
				}
				item, held := id(name), id(had)
				if held != 0 && count(a.Self.Slots, held) == 0 {
					put(a.Self.Slots, held, 1, 1)
				}
				a.Self.Held, hero(a).Off = held, false
				get(t, g, r, a, b, item)
				tick(t, g, 0.2)
				want := held
				if r.d.it(item).Slot == "hand" && (had == "" || r.d.it(held).Light > 0) {
					want = item
				}
				if count(a.Self.Slots, item) != 1 {
					t.Fatalf("%s %s: it is not in the bag", way, name)
				}
				if a.Self.Held != want || a.State>>8 != want {
					t.Errorf("%s %s, had %q: item %d in the hand, want %d", way, name, had, a.Self.Held, want)
				}
				if r.light(); !r.beams[0].on {
					t.Errorf("%s %s, had %q: the lamp is out", way, name, had)
				}
			}
		}
	}
}

// The hand is the same after a fall and after the game is loaded, and a dead lamp is no reason to lose the axe.
func TestHandStays(t *testing.T) {
	for _, name := range []string{"axe", "saw", "flashlight", ""} {
		save := filepath.Join(t.TempDir(), "save.json")
		c := newPair(t, 5, 2, 0.5, "")
		r, a, b := c.r, c.g.Players[0], c.g.Players[1]
		idle := func(int, *bot) {}
		for range game.Rate {
			c.tick(t, idle)
		}
		item := uint16(0)
		if name != "" {
			item, _ = r.d.item(name)
		}
		if item != 0 && count(a.Self.Slots, item) == 0 {
			put(a.Self.Slots, item, 1, 1)
		}
		a.Self.Held = item
		fall(t, r, a)
		r.raiseHero(a, 50, b)
		c.tick(t, idle)
		if a.Self.Held != item {
			t.Errorf("%q: %d in the hand after a fall", name, a.Self.Held)
		}
		r.restart()
		c.tick(t, idle)
		if a.Self.Held != item {
			t.Errorf("%q: %d in the hand after both fell", name, a.Self.Held)
		}
		raw, err := c.g.Snapshot()
		if err != nil {
			t.Fatal(err)
		}
		if err = os.WriteFile(save, raw, 0o644); err != nil {
			t.Fatal(err)
		}
		n := newPair(t, 5, 2, 0.5, save)
		n.tick(t, idle)
		if h := n.g.Players[0].Self.Held; h != item {
			t.Errorf("%q: %d in the hand after loading", name, h)
		}
	}
}

// The way of the chapter itself: the ticket is put away, the lamp is in the hand, the axe is taken.
func TestAxeAfterTheTicket(t *testing.T) {
	c := newPair(t, 5, 2, 0.5, "")
	for c.g.Now < 120 && !c.r.questDone("wake") {
		c.tick(t, nil)
	}
	r, a := c.r, c.g.Players[0]
	if a.Self.Held != r.d.flashlight {
		t.Fatalf("after the ticket %d is in the hand", a.Self.Held)
	}
	for _, e := range r.items {
		if e.Type == r.d.axe {
			c.g.Put(a, e.Frame, e.X, a.Y, e.Z+0.3)
			r.take(a, e)
			break
		}
	}
	if a.Self.Held != r.d.axe {
		t.Fatalf("the axe is taken and %d is in the hand", a.Self.Held)
	}
}
