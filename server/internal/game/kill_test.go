package game

import (
	"math/rand"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"
)

// The process dies without a word at any moment: the last save or the one before is whole.
func TestKill(t *testing.T) {
	if path := os.Getenv("KARPATY_SAVES"); path != "" { // the victim: saves as fast as the disk can
		g, err := New(os.DirFS(t.TempDir()), &Demo{Monsters: 60}, 1, path)
		if err != nil {
			t.Fatal(err)
		}
		_ = os.WriteFile(path+".up", nil, 0o644)
		g.saving = make(chan []byte)
		go g.writer()
		if len(g.Players) == 0 {
			g.Enter("Один", 0)
			g.Enter("Дві", 1)
		}
		for {
			_ = g.Advance()
			// Three marks of one moment: a save made of two would show.
			g.Players[0].Self.Food = uint16(g.World.T * Rate)
			g.SetObject(3, 1, uint8(uint16(g.World.T*Rate)))
			g.save(true)
		}
	}
	t.Parallel()
	path := filepath.Join(t.TempDir(), "save.json")
	var last float32
	for i := range 15 {
		c := exec.Command(os.Args[0], "-test.run=^TestKill$")
		c.Env = append(os.Environ(), "KARPATY_SAVES="+path)
		if err := c.Start(); err != nil {
			t.Fatal(err)
		}
		for want := path + ".up"; ; time.Sleep(time.Millisecond) { // it is at work; the very first save must be there
			if _, err := os.Stat(want); err == nil {
				if i > 0 || want == path {
					break
				}
				want = path
			}
		}
		time.Sleep(time.Duration(rand.Intn(60)) * time.Millisecond)
		_ = c.Process.Kill()
		_ = os.Remove(path + ".up")
		_ = c.Wait()
		g, err := New(os.DirFS(t.TempDir()), &Demo{}, 1, path)
		if err != nil {
			t.Fatal(err)
		}
		n := uint16(g.World.T * Rate)
		if len(g.Players) != 2 || len(g.ents) != 62 || g.Players[0].Self.Food != n || g.Objects[3].HP != uint8(n) || g.World.T < last {
			t.Fatalf("death %d: %d players, %d entities, food %d and object %d at %d, before it was %v", i, len(g.Players), len(g.ents), g.Players[0].Self.Food, g.Objects[3].HP, n, last)
		}
		last = g.World.T
	}
	if l, _ := filepath.Glob(filepath.Join(filepath.Dir(path), ".save-*")); len(l) > 1 {
		t.Errorf("%d halves lie around", len(l))
	}
	t.Logf("15 deaths, %.2f s of the game are there", last)
}

// A file that reads but does not load is no better than a broken one.
func TestBadSaveFallsBack(t *testing.T) {
	path := filepath.Join(t.TempDir(), "save.json")
	g := fresh(t, 3)
	g.Enter("Один", 0)
	b, err := g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	for name, bad := range map[string]string{
		"cut":         string(b[:len(b)/2]),
		"empty":       "",
		"no such car": `{"version":2,"world":{"Chapter":1},"entities":[{"ID":5,"Kind":2,"Frame":9}]}`,
		"no number":   `{"version":2,"world":{"Chapter":1},"objects":[{"I":-4}]}`,
	} {
		_ = os.WriteFile(path, []byte(bad), 0o644)
		_ = os.WriteFile(path+".bak", b, 0o644)
		h, err := New(os.DirFS(t.TempDir()), &Demo{}, 1, path)
		if err != nil || len(h.Players) != 1 || len(h.ents) != 4 {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func BenchmarkSnapshot(b *testing.B) {
	g, _ := fight(b, 60)
	for i := range 400 {
		g.SetObject(i, 1, 0)
	}
	n := 0
	for b.Loop() {
		s, _ := g.Snapshot()
		n = len(s)
	}
	b.ReportMetric(float64(n)/1024, "KB")
}
