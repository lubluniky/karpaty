package personal

import (
	"bytes"
	"log"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
)

const madeUp = "ВИГАДАНИЙ-ЛИСТ-7f3a"

func TestLetter(t *testing.T) {
	var said bytes.Buffer
	log.SetOutput(&said)
	defer log.SetOutput(os.Stderr)
	stub := fstest.MapFS{"data/personal.json": {Data: []byte(`{"letter":{"text":["stub"],"sign":""}}`)}}
	good := `{"letter":{"text":["` + madeUp + `","2"],"sign":"` + madeUp + `"}}`
	for _, c := range []struct {
		name, body string
		mode       os.FileMode
		want       string
		lines      int
	}{
		{"good", good, 0o600, madeUp, 0},
		{"absent", "", 0, "stub", 0},
		{"broken", `{"letter":{"text":["` + madeUp + `"],` + madeUp, 0o600, "stub", 1},
		{"another shape", `{"letter":"` + madeUp + `"}`, 0o600, "stub", 1},
		{"empty", "", 0o600, "stub", 1},
		{"open to the group", good, 0o640, "stub", 1},
		{"open to all", good, 0o604, "stub", 1},
		{"closed to us", good, 0o200, "stub", 1},
		{"too long", good + strings.Repeat(" ", most), 0o600, "stub", 1},
	} {
		t.Run(c.name, func(t *testing.T) {
			if c.name == "closed to us" && os.Getuid() == 0 {
				t.Skip("root reads everything")
			}
			said.Reset()
			p := filepath.Join(t.TempDir(), "personal.json")
			if c.mode != 0 {
				if err := os.WriteFile(p, []byte(c.body), 0o600); err != nil {
					t.Fatal(err)
				}
				if err := os.Chmod(p, c.mode); err != nil {
					t.Fatal(err)
				}
			}
			f := &File{Path: p, Stub: stub}
			for range 3 {
				if l := f.Letter(); len(l.Text) == 0 || l.Text[0] != c.want {
					t.Error("not the right letter")
				}
			}
			if n := strings.Count(said.String(), "\n"); n != c.lines || strings.Contains(said.String(), "ВИГ") {
				t.Errorf("%d lines in the log: %s", n, said.String())
			}
		})
	}
	if l := (&File{}).Letter(); len(l.Text) != 0 || l.Sign != "" {
		t.Error("something out of nothing")
	}
}

func TestPath(t *testing.T) {
	t.Setenv(Env, "/tmp/elsewhere.json")
	if Path() != "/tmp/elsewhere.json" {
		t.Error(Path())
	}
	t.Setenv(Env, "")
	t.Setenv("HOME", "/nobody")
	t.Setenv("XDG_CONFIG_HOME", "")
	if p := Path(); !strings.HasPrefix(p, "/nobody/") || !strings.HasSuffix(p, "/Kintseva/personal.json") {
		t.Error(p)
	}
}
