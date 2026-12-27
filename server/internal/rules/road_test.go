package rules

import (
	"bytes"
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"karpaty/internal/game"
)

// drafts is the repository with every chapter after the first a draft, or none of them.
type drafts struct {
	fs.FS
	on bool
}

func (f drafts) Open(name string) (fs.File, error) {
	if !strings.HasPrefix(name, "data/chapters/ch") || name == "data/chapters/ch1.json" {
		return f.FS.Open(name)
	}
	raw, err := fs.ReadFile(f.FS, name)
	if err != nil {
		return nil, err
	}
	var m map[string]json.RawMessage
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, err
	}
	m["draft"] = json.RawMessage("false")
	if f.on {
		m["draft"] = json.RawMessage("true")
	}
	b, err := json.Marshal(m)
	return fstest.MapFS{name: {Data: bytes.TrimSpace(b)}}.Open(name)
}

func roadGame(t testing.TB, draft bool, save string) (*game.Game, *Rules) {
	r := New()
	g, err := game.New(drafts{os.DirFS("../../.."), draft}, r, 1, save)
	if err != nil {
		t.Fatal(err)
	}
	return g, r
}

func keepSave(t testing.TB, g *game.Game) string {
	raw, err := g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "save.json")
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

// They finish chapter 1 while there is no other, and go on the day the next ones are there.
func TestSaveFromBeforeTheNextChapter(t *testing.T) {
	for _, sec := range []float64{0, 3, 20, 45, 300} { // when the server stops, after the end
		g, r := roadGame(t, true, "")
		a, b := g.Enter("a", 0), g.Enter("b", 1)
		put(a.Self.Slots, r.d.axe, 1, 1)
		put(b.Self.Slots, r.d.wood, 5, 9)
		r.s.Done = true
		tick(t, g, sec)
		if g.World.Chapter != 1 {
			t.Fatal("a draft was opened")
		}
		g, r = roadGame(t, false, keepSave(t, g))
		a, b = g.Enter("a", 0), g.Enter("b", 1)
		a.Loading, b.Loading = false, false
		tick(t, g, 90)
		if g.World.Chapter != 2 {
			t.Errorf("stopped %.0f s after the end: still in chapter %d, over %.0f, next %d", sec, g.World.Chapter, r.s.Over, r.s.Next)
			continue
		}
		if count(a.Self.Slots, r.d.axe) != 1 || count(b.Self.Slots, r.d.wood) != 5 {
			t.Errorf("stopped %.0f s after the end: the bags are %v %v", sec, a.Self.Slots, b.Self.Slots)
		}
	}
}

// A chapter does not begin on an empty stomach, and who has eaten keeps it.
func TestFoodAtTheDoor(t *testing.T) {
	g, r := roadGame(t, false, "")
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	tick(t, g, 1)
	full := r.d.Hero.Food
	if f := hero(a).Food; f > full*0.81 {
		t.Errorf("chapter 1 begins with %.0f of %.0f", f, full)
	}
	hero(a).Food, hero(b).Food = 5, full*0.9
	r.s.Done = true
	for i := 0; i < 200*game.Rate && g.World.Chapter == 1; i++ {
		tick(t, g, 1.0/game.Rate)
	}
	if g.World.Chapter != 2 || hero(a).Food < full*0.59 || hero(a).Food > full*0.6 || hero(b).Food < full*0.7 {
		t.Errorf("chapter %d begins with %.0f and %.0f of %.0f", g.World.Chapter, hero(a).Food, hero(b).Food, full)
	}
}

// The boards of one chapter are on the same windows of the next, as worn as they were, also when the server
// stops on the last page; there is not one more, and an older save goes on without any.
func TestBoardsGoAlong(t *testing.T) {
	win := func(r *Rules, key string) *game.Entity {
		for _, w := range r.wins {
			if boardKey(w) == key {
				return w
			}
		}
		t.Fatalf("no window %s", key)
		return nil
	}
	for _, c := range []struct {
		name string
		have map[string]uint16
		stop bool // the server is started again on the last page
		old  bool // and the save has no word of the boards
	}{
		{"none", nil, false, false},
		{"three", map[string]uint16{"2l2": 130, "2r5": 41, "3l2": 7}, false, false},
		{"stopped", map[string]uint16{"2l2": 130, "2r5": 41, "3l2": 7}, true, false},
		{"older", map[string]uint16{"2l2": 130}, true, true},
	} {
		g, r := roadGame(t, false, "")
		g.Enter("a", 0)
		g.Enter("b", 1)
		tick(t, g, 1)
		for key, n := range c.have {
			w := win(r, key)
			fixed(w).Boards = n
			w.State |= buildBoarded | buildBroken
			r.showWindow(w)
		}
		r.s.Done = true
		for i := 0; i < 200*game.Rate && g.World.Chapter == 1; i++ {
			tick(t, g, 1.0/game.Rate)
			if c.stop && r.s.Over > 60 {
				c.stop = false
				g, r = roadGame(t, false, keepSave(t, g))
				for _, p := range []*game.Player{g.Enter("a", 0), g.Enter("b", 1)} {
					p.Loading = false
				}
				if c.old {
					for _, w := range r.wins {
						fixed(w).Boards = 0
						r.showWindow(w)
					}
					c.have = nil
				}
			}
		}
		if g.World.Chapter != 2 {
			t.Fatalf("%s: still in chapter %d", c.name, g.World.Chapter)
		}
		n := 0
		for _, w := range r.wins {
			f := fixed(w)
			if want := c.have[boardKey(w)]; f.Boards != want || (w.State&buildBoarded != 0) != (want > 0) || w.Value != want*100/130 {
				t.Errorf("%s: window %s has %d of %d, state %d, shows %d", c.name, boardKey(w), f.Boards, want, w.State, w.Value)
			}
			if f.Boards > 0 {
				n++
			}
		}
		if n != len(c.have) {
			t.Errorf("%s: %d windows with boards, not %d", c.name, n, len(c.have))
		}
	}
}

// The dawn is seen through the windows of the living car: there the boards of chapter 4 are off, elsewhere they stay.
func TestNoBoardsBeforeTheDawn(t *testing.T) {
	g, r := roadGame(t, false, "")
	g.Enter("a", 0)
	g.Enter("b", 1)
	tick(t, g, 1)
	for _, w := range r.wins {
		fixed(w).Boards = 130
	}
	r.pack()
	g.Travel(5)
	tick(t, g, 1)
	if g.World.Chapter != 5 || len(r.wins) != 20 {
		t.Fatalf("chapter %d, %d windows", g.World.Chapter, len(r.wins))
	}
	for _, w := range r.wins {
		if on := w.State&buildBoarded != 0; on != (w.Frame != 2) || on != (fixed(w).Boards > 0) {
			t.Errorf("window %s: boards %v", boardKey(w), on)
		}
	}
}
