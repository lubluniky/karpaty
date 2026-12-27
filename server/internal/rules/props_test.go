package rules

import (
	"os"
	"path/filepath"
	"slices"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// What lies on the table of a hut is on the table, not under the floor, where nobody can aim at
// it; the rest stays where the chapter puts it. Also in a save from before that was so.
func TestThingsInTheHut(t *testing.T) {
	look := func(g *game.Game, r *Rules) {
		t.Helper()
		huts := 0
		for i := range r.ch.Props {
			p := &r.ch.Props[i]
			if p.Frame != 0 {
				continue
			}
			e, q := r.prop(p.ID), game.Point{}
			if e == nil {
				continue
			}
			if q, _ = g.Point(p.Point); q.Y == 0 {
				if e.Y != p.At[1] {
					t.Errorf("ch%d %s: %.2f m over the ground, want %.2f", g.World.Chapter, p.ID, e.Y, p.At[1])
				}
				continue
			}
			huts++
			if d := e.WY - q.Y - p.At[1]; abs32(d) > 0.01 || e.Y < g.Floor(e.X, e.Z) {
				t.Errorf("ch%d %s: %.2f m off, %.2f over the ground, the floor is at %.2f", g.World.Chapter, p.ID, d, e.Y, g.Floor(e.X, e.Z))
			}
		}
		if huts == 0 && (g.World.Chapter == 1 || g.World.Chapter == 4) {
			t.Errorf("ch%d: nothing in the hut", g.World.Chapter)
		}
	}
	g, r := newGame(t, 1)
	look(g, r)
	g.Each(proto.KindProp, func(e *game.Entity) {
		if e.Frame == 0 && r.nameOf(e) == "guard_book" {
			g.SetFrame(e, 0, e.X, 0, e.Z) // as it was saved before
		}
	})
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
	look(g, r)
	for ch := uint8(2); ch <= 5; ch++ {
		g, r := newGame(t, 1)
		g.Enter("a", 0)
		g.Travel(ch)
		advance(t, g, 1)
		if g.World.Chapter != ch {
			t.Fatalf("not in chapter %d", ch)
		}
		look(g, r)
	}
}

// In saves from before the suitcase with a tag place1 was a bare look beside the train. The one who
// opens such a save finds it where it is today, and a hand on it is answered.
func TestPlaceOfOldSave(t *testing.T) {
	g, r := newGame(t, 1)
	e := r.prop("place1")
	if e == nil {
		t.Fatal("no place1 in chapter 1")
	}
	id, x, z, typ := e.ID, e.X, e.Z, e.Type
	e.Type = uint16(slices.Index(r.d.types, "look"))
	g.SetFrame(e, 0, 4.9, 0, 71)
	raw, err := g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "save.json")
	if err := os.WriteFile(path, raw, 0o600); err != nil {
		t.Fatal(err)
	}
	r = New()
	if g, err = game.New(os.DirFS("../../.."), r, 1, path); err != nil {
		t.Fatal(err)
	}
	if e = g.Get(id); e == nil || e.Type != typ || e.X != x || e.Z != z || r.nameOf(e) != "place1" {
		t.Fatalf("place1 of the old save: %+v, want type %d at %.1f %.1f", e, typ, x, z)
	}
	if n := r.prop("hut_bed"); n == nil || r.d.types[n.Type] != "look" {
		t.Error("the bed in the hut is no longer a look")
	}
}
