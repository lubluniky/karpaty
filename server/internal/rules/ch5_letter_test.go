package rules

import (
	"bytes"
	"context"
	"io"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"karpaty/internal/game"
	"karpaty/internal/host"
	"karpaty/internal/personal"
	"karpaty/internal/proto"
	"karpaty/internal/wsc"
)

// The words are made up: nobody real has written them.
const madeUp = "ВИГАДАНИЙ-ЛИСТ-7f3a"

// ears keeps all that was written to it.
type ears struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (e *ears) Write(b []byte) (int, error) {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.b.Write(b)
}
func (e *ears) hears(s string) bool {
	e.mu.Lock()
	defer e.mu.Unlock()
	return bytes.Contains(e.b.Bytes(), []byte(s))
}

func (e *ears) size() int {
	e.mu.Lock()
	defer e.mu.Unlock()
	return e.b.Len()
}

// between two ends of a wire: every byte both ways.
func tap(t *testing.T, to string, e *ears) string {
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.Close() })
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				return
			}
			d, err := net.Dial("tcp4", to)
			if err != nil {
				c.Close()
				return
			}
			pipe := func(a, b net.Conn) { _, _ = io.Copy(io.MultiWriter(a, e), b); a.Close(); b.Close() }
			go pipe(c, d)
			go pipe(d, c)
		}
	}()
	return l.Addr().String()
}

// What they wrote to one another goes from its file to the page of the one who opens it at the end
// and nowhere else: not to the other one, not into the log, the save, what is repeated after a lost
// connection, what the host gives as a file, or the built page.
func TestCh5Letter(t *testing.T) {
	own := filepath.Join(t.TempDir(), "personal.json")
	if err := os.WriteFile(own, []byte(`{"names":{"mustard":"`+madeUp+`"},"letter":{"text":["`+madeUp+`"],"sign":"`+madeUp+`"},"radio":["`+madeUp+`"]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	files := os.DirFS("../../..")
	said, wireA, wireB := &ears{}, &ears{}, &ears{}
	log.SetOutput(said)
	defer log.SetOutput(os.Stderr)

	// To the open door at the end, quickly.
	f := newFive(t, 1, 0)
	f.door()
	f.meet()
	f.act(actHome, 200)
	f.ride()
	f.act(actDawn, 200)
	raw, err := f.g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	save := filepath.Join(dir, "save.json")
	if err := os.WriteFile(save, raw, 0o600); err != nil {
		t.Fatal(err)
	}

	r := New()
	r.Log = func(what string, p *game.Player) { log.Print(what) }
	r.Letter = (&personal.File{Path: own, Stub: files}).Letter
	g, err := game.New(files, r, 1, save)
	if err != nil {
		t.Fatal(err)
	}
	table := r.prop("table").ID
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	done := make(chan error, 1)
	go func() { done <- g.Run(ctx) }()
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	srv := &http.Server{Handler: &host.Server{Game: g, Files: files}}
	go func() { _ = srv.Serve(l) }()
	defer srv.Close()
	addrs := []string{tap(t, l.Addr().String(), wireA), tap(t, l.Addr().String(), wireB)}
	dial := func(name string, hero uint8) *wsc.Bot {
		b, err := wsc.Dial(addrs[hero], "", name, hero)
		if err != nil {
			t.Fatal(err)
		}
		b.Send(&proto.Act{Do: proto.DoReady})
		return b
	}
	notes := func(b *wsc.Bot) (n int) {
		b.Mu.Lock()
		defer b.Mu.Unlock()
		for _, x := range b.Notes {
			if x.Topic == "letter" && x.Json == `{"text":["`+madeUp+`"],"sign":"`+madeUp+`"}` {
				n++
			}
		}
		return
	}
	read := func(b *wsc.Bot) {
		t.Helper()
		was := notes(b)
		for range 60 {
			b.Mu.Lock()
			frame, x, y, z := b.Frame, b.X, b.Y, b.Z
			b.Mu.Unlock()
			if frame != 0 {
				b.Walk(frame, x*0.8, y, z+min(max(1.8-z, -0.2), 0.2), 0, proto.AnimWalk)
			}
			b.Send(&proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: table})
			if time.Sleep(50 * time.Millisecond); notes(b) > was {
				return
			}
		}
		t.Fatal("the letter does not open")
	}
	a, b := dial("a", 0), dial("b", 1)
	read(a)
	b.Close()
	time.Sleep(200 * time.Millisecond)
	b = dial("b", 1)
	time.Sleep(2500 * time.Millisecond) // whatever is repeated to them has come by now
	if !wireA.hears(madeUp) || wireB.hears(madeUp) {
		t.Error("it did not go to the one who opened it, or went to the other one too")
	}
	read(b)
	a.Close()
	b.Close()
	cancel()
	if err := <-done; err != nil {
		t.Fatal(err)
	}

	if said.size() == 0 || !said.hears("letter") {
		t.Fatal("nothing was listened to")
	}
	if said.hears(madeUp) {
		t.Error("it is in the log")
	}
	saves, _ := os.ReadDir(dir)
	for _, s := range saves {
		if b, _ := os.ReadFile(filepath.Join(dir, s.Name())); bytes.Contains(b, []byte(madeUp)) {
			t.Errorf("it is in %s", s.Name())
		}
	}
	if !slices.ContainsFunc(saves, func(s fs.DirEntry) bool { return s.Name() == "save.json.bak" }) {
		t.Error("the game was not saved after the letter")
	}
	// Nobody gets it by asking for a file.
	for _, n := range []string{"data/personal.json", "data/personal.local.json", "personal.json", "assets/personal/", "../personal.json"} {
		res, err := http.Get("http://" + l.Addr().String() + "/" + n)
		if err != nil {
			t.Fatal(err)
		}
		if body, _ := io.ReadAll(res.Body); bytes.Contains(body, []byte(madeUp)) {
			t.Errorf("%s gives it away", n)
		}
		res.Body.Close()
	}
	// The built page, where there is one.
	_ = filepath.WalkDir("../../../dist", func(p string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() && d.Name() != ".gitkeep" {
			if b, _ := os.ReadFile(p); bytes.Contains(b, []byte(madeUp)) || strings.HasPrefix(d.Name(), "personal") {
				t.Errorf("it is in the built page: %s", p)
			}
		}
		return nil
	})
}

// Before the sun nobody can open it, whatever they press.
func TestCh5LetterWaits(t *testing.T) {
	f := newFive(t, 1, 0)
	read := 0
	f.r.Letter = func() personal.Letter { read++; return personal.Letter{} }
	f.run(1.5)
	try := func(p *game.Player) {
		e := f.r.prop("table")
		f.g.Put(p, 2, e.X*0.3, f.g.Cars[1].Floor, e.Z)
		f.hold(p, f.r.d.tickets[p.Hero])
		f.g.Do(p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
		f.g.Do(p, &proto.Act{Do: proto.DoUse})
		f.g.Do(p, &proto.Act{Do: proto.DoPick, Has: proto.ActHasId, Id: e.ID})
	}
	try(f.a)
	f.door()
	try(f.a)
	f.meet()
	f.act(actHome, 200)
	try(f.a)
	try(f.b)
	f.ride()
	f.act(actMinute, 200)
	if try(f.b); read != 0 {
		t.Fatalf("read %d times before the end", read)
	}
	f.act(actDawn, 60)
	if try(f.a); read == 0 {
		t.Error("it does not open at the end")
	}
}

// The file in the repository stays empty, the voices do not know of it, and there is a word for an empty letter.
func TestCh5Empty(t *testing.T) {
	read := func(n string) string {
		b, err := os.ReadFile("../../../data/" + n)
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	if l := (&personal.File{Stub: os.DirFS("../../..")}).Letter(); len(l.Text) != 0 || l.Sign != "" {
		t.Error("somebody has written into the file that is in git; the real one lives outside, see internal/personal")
	}
	if v := read("voice.json"); strings.Contains(v, "personal") || strings.Contains(v, `"letter`) {
		t.Error("the letter is on the list of the voices")
	}
	for _, l := range []string{"uk", "ru"} {
		if !strings.Contains(read("i18n/"+l+"/story.json"), `"letter.default": "`) {
			t.Errorf("no words for an empty letter in %s", l)
		}
	}
}
