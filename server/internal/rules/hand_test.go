package rules

import (
	"os"
	"path/filepath"
	"strings"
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

// The world answers when the hand is there: the radio counts as pressed half a second after the
// push, however often it is pushed, and the planks are there when they are sawn, not before.
func TestHandComesFirst(t *testing.T) {
	g, r, a, _ := two(t)
	use(g, a, r.gauges.radio)
	for range 4 {
		tick(t, g, 0.1)
		if r.s.Used["radio"] != 0 {
			t.Fatal("pressed before the hand is there")
		}
		g.Do(a, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: r.gauges.radio.ID})
	}
	if tick(t, g, 0.4); r.s.Used["radio"] == 0 {
		t.Error("never pressed")
	}
	n := r.d.recipes.find("plank") + 1
	for _, falls := range []bool{false, true} {
		var bench *game.Entity
		for _, e := range r.fix[3] {
			if r.d.types[e.Type] == "workbench" {
				bench = e
			}
		}
		g.Put(a, 3, bench.X*0.5, 1.05, bench.Z)
		take(a.Self.Slots, r.plank(), count(a.Self.Slots, r.plank()))
		take(a.Self.Slots, r.d.wood, count(a.Self.Slots, r.d.wood))
		put(a.Self.Slots, r.d.wood, 1, 10)
		tick(t, g, 1)
		g.Do(a, &proto.Act{Do: proto.DoCraft, Has: proto.ActHasN, N: uint16(n)})
		tick(t, g, 0.4)
		if count(a.Self.Slots, r.plank()) != 0 || hero(a).making == 0 {
			t.Fatalf("falls %v: planks before they are sawn: %d", falls, count(a.Self.Slots, r.plank()))
		}
		planks, wood := 2, 0
		if falls {
			fall(t, r, a)
			planks, wood = 0, 1
		}
		tick(t, g, 0.8)
		if p, w := count(a.Self.Slots, r.plank()), count(a.Self.Slots, r.d.wood); p != planks || w != wood {
			t.Errorf("falls %v: %d planks and %d logs", falls, p, w)
		}
	}
}

// While one works the other hears what they could do: once, and only who does nothing.
func TestIdleOneIsGivenWork(t *testing.T) {
	for _, both := range []bool{false, true} {
		c := newPair(t, 4, 2, 0.5, "")
		for c.g.Now < 300 && !c.r.s.Quests[c.r.ch.quest("wood")].On {
			c.tick(t, nil)
		}
		from, r := c.g.Now, c.r
		for c.g.Now < from+40 {
			for i, p := range c.g.Players { // the first one cuts, the second one looks on or gathers
				if i == 0 || both {
					r.emit(ev{what: proto.WhatChop, src: p.ID})
				}
			}
			c.tick(t, func(int, *bot) {})
		}
		a, b := 0, 0
		for _, l := range c.log {
			if strings.HasSuffix(l, "idle:hint.idle.light a") {
				a++
			} else if strings.HasSuffix(l, "idle:hint.idle.light b") {
				b++
			}
		}
		if want := map[bool]int{false: 1, true: 0}[both]; a != 0 || b != want {
			t.Errorf("both work %v: told %d and %d times", both, a, b)
		}
		// By the fire both wait: one is sent to the windows, the other one to the tail.
		i := r.ch.quest("steam")
		for j := range r.s.Quests {
			r.s.Quests[j] = questState{On: j <= i || r.ch.Quests[j].ID == "windows", Done: j < i}
		}
		r.s.Quests[i].Step, r.s.Engine.Pressure, r.s.Engine.Fire = 1, 0, 0
		from = c.g.Now
		for c.g.Now < from+40 {
			c.tick(t, func(int, *bot) {})
		}
		log := strings.Join(c.log, "\n") + "\n"
		if n, m := strings.Count(log, "idle:hint.idle.window"), strings.Count(log, "idle:hint.idle.tail"); n != 1 || m != 1 {
			t.Errorf("both work %v: the windows %d times, the tail %d times", both, n, m)
		}
	}
}

// Vira cries of a window, and the words say in which car it is.
func TestBrokenWindowIsNamed(t *testing.T) {
	for frame := uint8(2); frame < 4; frame++ {
		c := newPair(t, 4, 2, 0.5, "")
		r := c.r
		for c.g.Now < 120 && !r.questDone("radio") { // there is nobody to cry before that
			c.tick(t, nil)
		}
		e := r.appear(modeCome, 20, 130)
		for _, w := range r.wins {
			if w.Frame == frame {
				r.smash(w, 1e6, e)
				break
			}
		}
		if r.pane != frame {
			t.Fatalf("car %d broken, %d told", frame, r.pane)
		}
		r.vanish(e)
		for range game.Rate {
			c.tick(t, func(int, *bot) {})
		}
		if r.paneAt == 0 {
			t.Error("nobody is told where")
		}
	}
	for _, l := range []string{"uk", "ru"} {
		raw, _ := os.ReadFile("../../../data/i18n/" + l + "/names.json")
		for _, k := range []string{"hint.window.1", "hint.window.2", "hint.idle.light", "hint.idle.window", "hint.idle.tail"} {
			if !strings.Contains(string(raw), `"`+k+`"`) {
				t.Errorf("%s: no %s", l, k)
			}
		}
	}
}

// The train stops at the tree: the goal says why before it sends them for the saw.
func TestWhyTheyStand(t *testing.T) {
	for l, why := range map[string]string{"uk": "Колію перекрила", "ru": "Путь перекрыла"} {
		raw, _ := os.ReadFile("../../../data/i18n/" + l + "/story.json")
		if !strings.Contains(string(raw), `"quest.ch1.tree.0": "`+why) {
			t.Errorf("%s: the goal does not begin with the reason", l)
		}
	}
}
