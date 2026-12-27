package personal

import (
	"bytes"
	"log"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"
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
		{"not an object", `["` + madeUp + `"]`, 0o600, "stub", 1},
		{"null", `null`, 0o600, "stub", 1},
		{"another shape", `{"letter":"` + madeUp + `"}`, 0o600, "", 1},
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
				if l := f.Book().Letter; strings.Join(l.Text[:min(len(l.Text), 1)], "") != c.want {
					t.Error("not the right letter")
				}
			}
			if n := strings.Count(said.String(), "\n"); n != c.lines || strings.Contains(said.String(), "ВИГ") {
				t.Errorf("%d lines in the log: %s", n, said.String())
			}
		})
	}
	if l := (&File{}).Book().Letter; len(l.Text) != 0 || l.Sign != "" {
		t.Error("something out of nothing")
	}
}

// One broken field does not cost the others.
func TestFields(t *testing.T) {
	var said bytes.Buffer
	log.SetOutput(&said)
	defer log.SetOutput(os.Stderr)
	p := filepath.Join(t.TempDir(), "personal.json")
	if err := os.WriteFile(p, []byte(`{"_":"x","names":{"mustard":" A ","blue":7},"letter":{"text":["1"," ","2"]},"photos":"`+madeUp+`",
		"places":{"_":"words","ch1":{"where":"w","text":" T ","photo":"1.jpg"},"ch2":["`+madeUp+`"],"ch9":5},"radio":["","R"]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	f := &File{Path: p}
	k := f.Book()
	if k.Names != (Names{}) || len(k.Photos) != 0 || k.Places["ch2"] != (Place{}) {
		t.Errorf("something of a broken field: %+v", k)
	}
	if k.Places["ch1"] != (Place{"T", "1.jpg"}) || len(k.Letter.Text) != 2 || len(k.Radio) != 1 || k.Radio[0] != "R" {
		t.Errorf("a good field is lost: %+v", k)
	}
	f.Book()
	if s := said.String(); strings.Count(s, "\n") != 1 || !strings.Contains(s, "names, photos, places.ch2") || strings.Contains(s, "ВИГ") {
		t.Errorf("the log: %s", s)
	}
}

func TestPhotos(t *testing.T) {
	var said bytes.Buffer
	log.SetOutput(&said)
	defer log.SetOutput(os.Stderr)
	dir := t.TempDir()
	put := func(n, body string) {
		if err := os.WriteFile(filepath.Join(dir, n), []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	for _, d := range []string{"photos", "photos/more", "photos/dir.jpg"} {
		if err := os.Mkdir(filepath.Join(dir, d), 0o700); err != nil {
			t.Fatal(err)
		}
	}
	put("personal.json", madeUp)
	put("secret.jpg", madeUp)
	put("photos/1.JPG", "picture")
	put("photos/notes.txt", madeUp)
	put("photos/.hidden.jpg", madeUp)
	put("photos/more/2.jpg", madeUp)
	if err := os.Symlink("../secret.jpg", filepath.Join(dir, "photos/link.jpg")); err != nil {
		t.Fatal(err)
	}
	f := &File{Path: filepath.Join(dir, "personal.json")}
	for _, n := range []string{"", ".", "..", "../secret.jpg", "..\\secret.jpg", filepath.Join(dir, "secret.jpg"), "more/2.jpg", "./1.JPG", "link.jpg", "notes.txt", ".hidden.jpg", "dir.jpg", "none.jpg", "1.JPG\x00", "../personal.json"} {
		if u := f.Show(n); u != "" {
			t.Errorf("%q is shown", n)
		}
	}
	if s := said.String(); strings.Count(s, "\n") != 1 || strings.Contains(s, ".jpg") {
		t.Errorf("the log: %s", s)
	}
	get := func(u string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		f.ServeHTTP(w, httptest.NewRequest("GET", u, nil))
		return w
	}
	if w := get(Prefix + "1.JPG"); w.Code != 404 {
		t.Error("by its name")
	}
	u, u2 := f.Show("1.JPG"), f.Show("1.JPG")
	if u == u2 || len(u) != len(Prefix)+32 {
		t.Error("the address can be guessed")
	}
	if w := get(u); w.Code != 200 || w.Body.String() != "picture" || w.Header().Get("Content-Type") != "image/jpeg" || w.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("%d %v", w.Code, w.Header())
	}
	f.mu.Lock()
	f.open[strings.TrimPrefix(u, Prefix)] = picture{"1.JPG", time.Now().Add(-time.Second)}
	f.mu.Unlock()
	if w := get(u); w.Code != 404 {
		t.Error("the address does not end")
	}
	if (*File)(nil).Show("1.JPG") != "" || (&File{}).Show("1.JPG") != "" {
		t.Error("a picture out of nothing")
	}
	f.Path = "" // -personal "": the open link on the Mini runs like this
	for _, u := range []string{u, u2, Prefix, Prefix + "1.JPG"} {
		if w := get(u); w.Code != 404 || f.Show("1.JPG") != "" {
			t.Errorf("switched off, and %s answers %d", u, w.Code)
		}
	}
	w := httptest.NewRecorder()
	(&File{}).ServeHTTP(w, httptest.NewRequest("GET", Prefix+"0123456789abcdef0123456789abcdef", nil))
	if w.Code != 404 {
		t.Errorf("switched off from the start: %d", w.Code)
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
