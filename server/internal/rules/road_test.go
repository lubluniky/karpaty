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
