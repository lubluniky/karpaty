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

// secrets are made up, one for every field.
var secrets = map[string]string{"name": madeUp + "-ІМʼЯ", "letter": madeUp + "-СЛОВА", "caption": madeUp + "-ПІДПИС", "place": madeUp + "-МІСЦЕ", "early": madeUp + "-ЧУЖЕ", "radio": madeUp + "-ЕФІР", "file": "vygadane-7f3a.jpg", "picture": madeUp + "-ЗНІМОК"}

// evening is a game from a save with a filled personal file, a real host and two on the wire.
type evening struct {
	t     *testing.T
	r     *Rules
	own   *personal.File
	said  *ears
	wire  [2]*ears
	b     [2]*wsc.Bot
	addrs []string
	host  string
	dir   string
	stop  func()
}

func newEvening(t *testing.T, raw []byte) *evening {
	e := &evening{t: t, said: &ears{}, wire: [2]*ears{{}, {}}, dir: t.TempDir()}
	private := t.TempDir()
	write := func(p string, b []byte) {
		if err := os.WriteFile(p, b, 0o600); err != nil {
			t.Fatal(err)
		}
	}
	x := secrets
	write(filepath.Join(private, "personal.json"), []byte(`{"names":{"mustard":"`+x["name"]+`","blue":""},"letter":{"text":["`+x["letter"]+`"],"sign":""},
		"photos":[{"file":"`+x["file"]+`","caption":"`+x["caption"]+`"},{"file":"../personal.json","caption":"no"}],
		"places":{"ch1":{"text":"`+x["early"]+`"},"ch5":{"text":"`+x["place"]+`","photo":"`+x["file"]+`"}},"radio":["`+x["radio"]+`"]}`))
	if err := os.Mkdir(filepath.Join(private, "photos"), 0o700); err != nil {
		t.Fatal(err)
	}
	write(filepath.Join(private, "photos", x["file"]), []byte(x["picture"]))
	save := filepath.Join(e.dir, "save.json")
	write(save, raw)
	log.SetOutput(e.said)
	t.Cleanup(func() { log.SetOutput(os.Stderr) })
	files := os.DirFS("../../..")
	e.r, e.own = New(), &personal.File{Path: filepath.Join(private, "personal.json"), Stub: files}
	e.r.Personal = e.own
	e.r.Log = func(what string, p *game.Player) { log.Print(what) }
	g, err := game.New(files, e.r, 1, save)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- g.Run(ctx) }()
	l, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	srv := &http.Server{Handler: &host.Server{Game: g, Files: files, Personal: e.own}, ErrorLog: log.Default()}
	go func() { _ = srv.Serve(l) }()
	e.host = "http://" + l.Addr().String()
	e.stop = sync.OnceFunc(func() {
		for _, b := range e.b {
			b.Close()
		}
		cancel()
		if err := <-done; err != nil {
			t.Error(err)
		}
		srv.Close()
	})
	t.Cleanup(e.stop)
	for i := range e.b {
		e.addrs = append(e.addrs, tap(t, l.Addr().String(), e.wire[i]))
		e.enter(i)
	}
	return e
}

func (e *evening) enter(i int) {
	b, err := wsc.Dial(e.addrs[i], "", "ab"[i:i+1], uint8(i))
	if err != nil {
		e.t.Fatal(err)
	}
	b.Send(&proto.Act{Do: proto.DoReady})
	e.b[i] = b
}

func (e *evening) notes(i int, topic string) (l []string) {
	b := e.b[i]
	b.Mu.Lock()
	defer b.Mu.Unlock()
	for _, x := range b.Notes {
		if x.Topic == topic {
			l = append(l, x.Json)
		}
	}
	return
}

func (e *evening) wait(i int, topic string, sec float64) string {
	e.t.Helper()
	for range int(sec * 50) {
		if l := e.notes(i, topic); len(l) > 0 {
			return l[len(l)-1]
		}
		time.Sleep(20 * time.Millisecond)
	}
	e.t.Fatalf("%s did not come to %d", topic, i)
	return ""
}

// press uses a thing of the living car until the note comes.
func (e *evening) press(i int, id uint16, topic string) {
	e.t.Helper()
	b, was := e.b[i], len(e.notes(i, topic))
	for range 60 {
		b.Mu.Lock()
		frame, x, y, z := b.Frame, b.X, b.Y, b.Z
		b.Mu.Unlock()
		if frame == 2 {
			b.Walk(frame, x*0.8, y, z+min(max(1.8-z, -0.2), 0.2), 0, proto.AnimWalk)
		}
		b.Send(&proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: id})
		if time.Sleep(50 * time.Millisecond); len(e.notes(i, topic)) > was {
			return
		}
	}
	e.t.Fatalf("%s does not open", topic)
}

// knows: exactly these secrets have come over the wire to this one.
func (e *evening) knows(i int, want ...string) {
	e.t.Helper()
	for n, s := range secrets {
		if has := e.wire[i].hears(s); has != slices.Contains(want, n) {
			e.t.Errorf("%d has %q: %v", i, n, has)
		}
	}
}

// picture is what the page gets for an address in a note.
func (e *evening) picture(json string) {
	e.t.Helper()
	k := strings.Index(json, personal.Prefix)
	if k < 0 {
		e.t.Fatalf("no address")
	}
	res, err := http.Get(e.host + json[k:k+len(personal.Prefix)+32])
	if err != nil {
		e.t.Fatal(err)
	}
	defer res.Body.Close()
	if b, _ := io.ReadAll(res.Body); string(b) != secrets["picture"] {
		e.t.Errorf("the picture does not come: %d", res.StatusCode)
	}
}

// clean: nothing of it is in the log, the saves, what the host gives by a name, or the built page.
func (e *evening) clean() {
	e.t.Helper()
	for _, n := range []string{"data/personal.json", "data/personal.local.json", "personal.json", "personal/personal.json", "personal/" + secrets["file"], "photos/" + secrets["file"], "assets/personal/" + secrets["file"], "personal/"} {
		res, err := http.Get(e.host + "/" + n)
		if err != nil {
			e.t.Fatal(err)
		}
		if b, _ := io.ReadAll(res.Body); bytes.Contains(b, []byte(madeUp)) {
			e.t.Errorf("%s gives it away", n)
		}
		res.Body.Close()
	}
	e.stop()
	if e.said.size() == 0 {
		e.t.Fatal("nothing was listened to")
	}
	for n, s := range secrets {
		if e.said.hears(s) {
			e.t.Errorf("%s is in the log", n)
		}
	}
	if e.said.hears(personal.Prefix) {
		e.t.Error("an address of a picture is in the log")
	}
	look := func(p string) {
		b, _ := os.ReadFile(p)
		for n, s := range secrets {
			if bytes.Contains(b, []byte(s)) {
				e.t.Errorf("%s is in %s", n, p)
			}
		}
	}
	saves, _ := os.ReadDir(e.dir)
	for _, s := range saves {
		look(filepath.Join(e.dir, s.Name()))
	}
	if !slices.ContainsFunc(saves, func(s fs.DirEntry) bool { return s.Name() == "save.json.bak" }) {
		e.t.Error("the game was not saved after it")
	}
	_ = filepath.WalkDir("../../../dist", func(p string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			look(p)
		}
		return nil
	})
}

func (f *five) snapshot() []byte {
	raw, err := f.g.Snapshot()
	if err != nil {
		f.t.Fatal(err)
	}
	return raw
}

// The letter goes to the one who opens it, the pictures after it when the train stands in the sun.
func TestCh5Letter(t *testing.T) {
	f := newFive(t, 1, 0)
	f.door()
	f.meet()
	f.act(actHome, 200)
	f.ride()
	f.act(actOpen, 300)
	f.until("the train stands", 300, func() bool { return f.r.s.Done && !f.r.moving() })
	e := newEvening(t, f.snapshot())
	table := e.r.prop("table").ID
	e.wait(1, "names", 3)
	time.Sleep(300 * time.Millisecond)
	e.knows(0, "name")
	e.press(0, table, "letter")
	e.picture(e.wait(0, "photos", 3))
	if n := strings.Count(e.wait(0, "photos", 1), "url"); n != 1 {
		t.Errorf("%d pictures of the one that is there", n)
	}
	e.knows(0, "name", "letter", "caption")
	e.b[1].Close()
	time.Sleep(200 * time.Millisecond)
	e.enter(1)
	time.Sleep(2500 * time.Millisecond) // whatever is repeated to them has come by now
	e.knows(1, "name")
	e.press(1, table, "letter")
	e.wait(1, "photos", 3)
	e.clean()
}

// The place of a chapter tells its words when it is found, and only its own.
func TestOwnPlace(t *testing.T) {
	f := newFive(t, 1, 0)
	f.door()
	f.put(f.a, 154.5, 13.8)
	e := newEvening(t, f.snapshot())
	e.wait(0, "names", 3)
	time.Sleep(300 * time.Millisecond)
	e.knows(0, "name")
	e.press(0, e.r.prop("place5").ID, "place")
	e.picture(e.wait(1, "place", 3))
	e.knows(0, "name", "place")
	e.knows(1, "name", "place")
	e.clean()
}

// A word on the radio comes on a quiet ride of any chapter but the last.
func TestOwnRadio(t *testing.T) {
	c := newPair(t, 3, 2, 1, "")
	for c.g.Train.V < 9 && c.g.Now < 1500 {
		c.tick(t, nil)
	}
	s := &c.r.s
	s.Own.At, s.Air.Free, s.Air.Queue, s.Air.Calm = -1000, 0, nil, 0
	for n := range c.r.talker.often {
		s.Air.Said[n] = c.g.Now + 1000
	}
	for i := range c.r.talker.scenes {
		s.Fired["scene:"+c.r.talker.scenes[i].id] = true
	}
	for len(c.r.mons) > 0 {
		c.r.vanish(c.r.mons[0])
	}
	raw, err := c.g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	e := newEvening(t, raw)
	if j := e.wait(1, "radio", 20); !strings.Contains(j, `"n":`) {
		t.Error(j)
	}
	e.wait(0, "radio", 1)
	e.knows(0, "name", "radio")
	e.knows(1, "name", "radio")
	e.clean()
}

// Each phrase once a game, far from one another, and an empty list is an ordinary ride.
func TestOwnRadioPace(t *testing.T) {
	p := filepath.Join(t.TempDir(), "personal.json")
	if err := os.WriteFile(p, []byte(`{"radio":["1","2"]}`), 0o600); err != nil {
		t.Fatal(err)
	}
	g, r := newGame(t, 1)
	g.Enter("a", 0)
	r.Personal = &personal.File{Path: p}
	var at []float64
	r.Log = func(what string, _ *game.Player) {
		if what == "own radio" {
			at = append(at, g.Now)
		}
	}
	for i := range r.s.Quests {
		r.s.Quests[i].On, r.s.Quests[i].Done = true, true
	}
	for g.Now < 1200 {
		if err := g.Advance(); err != nil {
			t.Fatal(err)
		}
		r.s.Phase, r.s.Engine.V, r.s.Air.Queue = proto.PhaseRide, 10, nil
		r.murmur(false)
	}
	if len(at) != 2 || at[0] < ownEvery || at[1]-at[0] < ownEvery {
		t.Errorf("said at %v", at)
	}
}

// Before the sun nobody can open it, whatever they press.
func TestCh5LetterWaits(t *testing.T) {
	f := newFive(t, 1, 0)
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
	if try(f.b); f.times("letter a")+f.times("letter b") != 0 {
		t.Fatal("it opened before the end")
	}
	f.act(actDawn, 60)
	if try(f.a); f.times("letter a") == 0 {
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
	if l := (&personal.File{Stub: os.DirFS("../../..")}).Book(); len(l.Letter.Text)+len(l.Radio)+len(l.Photos) != 0 || l.Letter.Sign != "" || l.Names != (personal.Names{}) || l.Places["ch1"] != (personal.Place{}) {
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
