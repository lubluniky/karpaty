package host

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"sort"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
	"karpaty/internal/rules"
)

// The real rules after some minutes of play: what is saved, read and saved again is the same game.
func TestRulesSurviveSaving(t *testing.T) {
	files := os.DirFS("../../..")
	path := filepath.Join(t.TempDir(), "save.json")
	g, err := game.New(files, rules.New(), 5, "")
	if err != nil {
		t.Fatal(err)
	}
	ps := []*game.Player{g.Enter("Один", 0), g.Enter("Дві", 1)}
	for n := range 20 * 60 * game.Rate {
		for i, p := range ps {
			p.Loading = false
			// Somebody with no plan: tries everything, near and far.
			switch n % 37 {
			case i * 3:
				g.NearObjects(p.WX, p.WZ, 3, func(o int, _ *game.Object) bool {
					g.Do(p, &proto.Act{Do: proto.DoWork, Has: proto.ActHasObj, Obj: uint16(o)})
					return true
				})
			case 7 + i:
				g.Near(p.WX, p.WZ, 3, func(e *game.Entity) bool {
					g.Do(p, &proto.Act{Do: []uint8{proto.DoUse, proto.DoPick, proto.DoAttack}[n%3], Has: proto.ActHasId, Id: e.ID})
					return true
				})
			case 20:
				if do := uint8(n / 37 % len(proto.DoNames)); do != proto.DoChoose { // the world would stand and nothing would happen any more
					g.Do(p, &proto.Act{Do: do, Has: proto.ActHasN, N: uint16(n % 100)})
				}
			}
			g.Walk(p, p.Frame, p.X, p.Y, p.Z+0.1*float32(1-2*(n/80%2)), 0)
		}
		if err := g.Advance(); err != nil {
			t.Fatal(err)
		}
		if n%1200 != 1199 {
			continue
		}
		a, err := g.Snapshot()
		if err != nil {
			t.Fatal(err)
		}
		_ = os.WriteFile(path, a, 0o644)
		h, err := game.New(files, rules.New(), 5, path)
		if err != nil {
			t.Fatal(err)
		}
		b, err := h.Snapshot()
		if err != nil {
			t.Fatal(err)
		}
		// These two are counted anew every tick.
		for _, p := range h.Players {
			p.Online = true
		}
		_, _ = g.Advance(), h.Advance()
		if x, y := g.World, h.World; x.Flags != y.Flags || x.Power != y.Power || x.Phase != y.Phase {
			t.Fatalf("minute %d: the world %+v became %+v", n/1200+1, x, y)
		}
		if x, y := plain(t, a), plain(t, b); !bytes.Equal(x, y) {
			l, r := bytes.Split(x, []byte("\n")), bytes.Split(y, []byte("\n"))
			for i := range min(len(l), len(r)) {
				if !bytes.Equal(l[i], r[i]) {
					t.Fatalf("minute %d, line %d of %d and %d: saved\n%s\nread\n%s", n/1200+1, i, len(l), len(r), bytes.Join(l[max(0, i-25):min(len(l), i+4)], []byte("\n")), bytes.Join(r[max(0, i-3):min(len(r), i+4)], []byte("\n")))
				}
			}
			t.Fatal("one is longer")
		}
		if n/1200%5 == 4 {
			t.Logf("minute %d: %d KB, danger %d, bag %v", n/1200+1, len(a)>>10, g.World.Danger, ps[0].Self.Slots[:4])
		}
	}
}

// plain is a save with its entities in order.
func plain(t *testing.T, b []byte) []byte {
	var v map[string]any
	if err := json.Unmarshal(b, &v); err != nil {
		t.Fatal(err)
	}
	if l, ok := v["entities"].([]any); ok {
		sort.Slice(l, func(i, j int) bool {
			return l[i].(map[string]any)["ID"].(float64) < l[j].(map[string]any)["ID"].(float64)
		})
	}
	if reflect.ValueOf(v["entities"]).IsZero() {
		delete(v, "entities")
	}
	w := v["world"].(map[string]any)
	delete(w, "Flags")
	delete(w, "Power")
	delete(w, "Danger") // counted in the tick
	delete(w, "T")      // the rules count it, a tick more or less
	b, _ = json.MarshalIndent(v, "", " ")
	return b
}
