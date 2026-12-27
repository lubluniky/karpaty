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
	"testing/fstest"
	"time"

	"karpaty/internal/game"
	"karpaty/internal/host"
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

// letters is the repository with a letter in it; it remembers what was asked for.
type letters struct {
	root, own fs.FS
	mu        sync.Mutex
	asked     []string
}

func (l *letters) Open(n string) (fs.File, error) {
	l.mu.Lock()
	l.asked = append(l.asked, n)
	l.mu.Unlock()
	if f, err := l.own.Open(n); err == nil {
		return f, nil
	}
	return l.root.Open(n)
}

func (l *letters) private() (n int) {
	l.mu.Lock()
	defer l.mu.Unlock()
	for _, a := range l.asked {
		if strings.Contains(a, "personal") {
			n++
		}
	}
	return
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

// What they wrote to one another goes from the file to the page that asks for it and nowhere else:
// not into the log, the save, the messages of the game, their repetition or the list of the voices.
func TestCh5Letter(t *testing.T) {
	private := []byte(`{"names":{"mustard":"` + madeUp + `"},"letter":{"text":["` + madeUp + `"],"sign":"` + madeUp + `"},"places":{"ch5":{"text":"` + madeUp + `"}},"radio":["` + madeUp + `"]}`)
	files := &letters{root: os.DirFS("../../.."), own: fstest.MapFS{"data/personal.json": {Data: private}, "data/personal.local.json": {Data: private}}}
	said, wire := &ears{}, &ears{}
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
	addr := tap(t, l.Addr().String(), wire)
	dial := func(name string, hero uint8) *wsc.Bot {
		b, err := wsc.Dial(addr, "", name, hero)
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
			if x.Topic == "letter" && x.Json == `{"personal":"letter"}` {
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
	if notes(b) != 0 {
		t.Error("the other one was made to read it too")
	}
	b.Close()
	time.Sleep(200 * time.Millisecond)
	b = dial("b", 1)
	read(b)
	a.Close()
	b.Close()
	cancel()
	if err := <-done; err != nil {
		t.Fatal(err)
	}

	if n := files.private(); n != 0 {
		t.Errorf("the server itself looked into the private file %d times", n)
	}
	if said.size() == 0 || wire.size() < 1000 || !wire.hears("personal") {
		t.Fatalf("nothing was listened to: %d, %d", said.size(), wire.size())
	}
	if said.hears(madeUp) {
		t.Error("it is in the log")
	}
	if wire.hears(madeUp) {
		t.Error("it is in the messages")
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
	// The one way there is: the page asks for the file.
	res, err := http.Get("http://" + l.Addr().String() + "/data/personal.json")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if body, _ := io.ReadAll(res.Body); !bytes.Contains(body, []byte(madeUp)) {
		t.Error("the page does not get it")
	}
	if said.hears(madeUp) {
		t.Error("the host wrote it down")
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
	if p := read("personal.json"); !strings.Contains(p, `"letter": { "text": [], "sign": "" }`) {
		t.Error("somebody has written into the file that is in git; it belongs into personal.local.json")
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
