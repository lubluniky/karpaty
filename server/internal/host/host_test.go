package host

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"karpaty/internal/game"
	"karpaty/internal/proto"
	"karpaty/internal/wsc"
)

var theDoor *Server // of the last start

func start(t *testing.T, save string, monsters int) (addr string, stop func()) {
	t.Helper()
	g, err := game.New(fstest.MapFS{}, &game.Demo{Monsters: monsters}, 1, save)
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- g.Run(ctx) }()
	theDoor = &Server{Game: g, Files: fstest.MapFS{"index.html": {Data: []byte("жар")}}}
	s := httptest.NewServer(theDoor)
	return s.Listener.Addr().String(), func() {
		cancel()
		if err := <-done; err != nil {
			t.Error(err)
		}
		s.CloseClientConnections()
	}
}
func dial(t *testing.T, addr, token, name string, hero uint8) *wsc.Bot {
	t.Helper()
	b, err := wsc.Dial(addr, token, name, hero)
	if err != nil {
		t.Fatal(err)
	}
	return b
}
func until(t *testing.T, what string, b *wsc.Bot, f func() bool) {
	t.Helper()
	// Generous: a busy machine is not a broken game, and what has come ends the wait at once.
	for end := time.Now().Add(40 * time.Second); time.Now().Before(end); {
		b.Mu.Lock()
		ok := f()
		b.Mu.Unlock()
		if ok {
			return
		}
		time.Sleep(10 * time.Millisecond)
	}
	t.Fatalf("%s: did not come (%v, refused %q)", what, b.Err, b.Refused)
}

func TestTwoSeeEachOther(t *testing.T) {
	addr, stop := start(t, "", 3)
	defer stop()
	a, b := dial(t, addr, "", "Один", 0), dial(t, addr, "", "Дві", 1)
	until(t, "both in", b, func() bool { return b.Me != 0 && len(b.Ents) == 5 && len(b.Mates) == 2 })
	until(t, "place", a, func() bool { return a.Places == 1 })
	x, y, z := a.X, a.Y, a.Z
	for i := 1; i <= 10; i++ {
		a.Walk(2, x, y, z-float32(i)*0.2, 1.5, proto.AnimWalk)
		time.Sleep(50 * time.Millisecond)
	}
	until(t, "the step", b, func() bool {
		e := b.Ents[a.Me]
		return e != nil && e.Frame == 2 && e.Y == y && e.Z < z-1.95 && e.Anim == proto.AnimWalk && e.Yaw > 1.4 && e.Yaw < 1.6
	})
	// A jump across the map is not a step.
	a.Walk(2, x, y, z+4.5, 0, 0)
	a.Walk(0, x, y, z+100, 0, 0)
	until(t, "the correction", a, func() bool { return a.Places >= 2 && a.Frame == 2 && a.Z < z })
}

func TestComesBack(t *testing.T) {
	save := filepath.Join(t.TempDir(), "save.json")
	addr, stop := start(t, save, 5)
	a, b := dial(t, addr, "", "Один", 0), dial(t, addr, "", "Дві", 1)
	until(t, "in", a, func() bool { return a.Me != 0 && a.Places == 1 })
	until(t, "in", b, func() bool { return b.Me != 0 && len(b.Ents) > 0 })
	for i := 1; i <= 5; i++ {
		a.Walk(2, a.X, a.Y, a.Z-0.25, 0, 1)
		time.Sleep(50 * time.Millisecond)
	}
	at, me, token := a.Z, a.Me, a.Token
	a.Close()
	until(t, "the friend is away", b, func() bool { // who of the two came in first is a matter of luck
		return slices.ContainsFunc(b.Mates, func(m proto.Mate) bool { return m.Id == me && !m.Online })
	})
	// The same hero without the key, as from the home screen.
	c := dial(t, addr, "", "Один", 0)
	until(t, "back", c, func() bool { return c.Me == me && c.Places == 1 && c.Z == at })
	// Somebody else for a hero that plays.
	d := dial(t, addr, "wrong", "Чужий", 1)
	until(t, "refusal", d, func() bool { return d.Refused == "hero_taken" })
	// The same page twice: the new one stays.
	e := dial(t, addr, c.Token, "Один", 0)
	until(t, "again", e, func() bool { return e.Me == me })
	until(t, "the old one ends", c, func() bool { return c.Err != nil })
	_ = token
	stop()

	addr, stop = start(t, save, 5)
	defer stop()
	f := dial(t, addr, e.Token, "", 0)
	until(t, "after a restart", f, func() bool {
		return f.Me == me && f.Z == at && f.Token == e.Token && len(f.Ents) == 7 && f.Self.HpMax == 100
	})
}

// The device slept, its connection stays open: `tailscale serve` holds it.
func TestSilence(t *testing.T) {
	defer func(d time.Duration) { idle = d }(idle)
	idle = 400 * time.Millisecond
	addr, stop := start(t, "", 0)
	defer stop()
	a, b := dial(t, addr, "", "Один", 0), dial(t, addr, "", "Дві", 1)
	defer a.Close()
	one := func() bool { // by name: who dialled first is not always first in the list
		for _, m := range b.Mates {
			if m.Name == "Один" {
				return m.Online
			}
		}
		return false
	}
	until(t, "both in", b, func() bool { return len(b.Mates) == 2 && one() })
	a.Send(&proto.Act{Do: proto.DoReady})
	b.Send(&proto.Act{Do: proto.DoReady})
	from := time.Now()
	for b.Mu.Lock(); one() && time.Since(from) < 3*time.Second; b.Mu.Lock() {
		b.Mu.Unlock()
		b.Send(&proto.Ping{})
		time.Sleep(50 * time.Millisecond)
	}
	defer b.Mu.Unlock()
	if one() || b.Err != nil || time.Since(from) < 300*time.Millisecond {
		t.Errorf("away after %v: %+v %v", time.Since(from), b.Mates, b.Err)
	}
}

func TestStrangers(t *testing.T) {
	d := &Server{Name: func() string { return "air.tail1.ts.net" }}
	for h, want := range map[string]bool{"air.tail1.ts.net:7777": true, "AIR.tail1.ts.net.": true, "other.tail1.ts.net": false, "air.tail1.ts.net.evil.example": false, "localhost:5188": true, "127.0.0.1:7777": true, "[::1]:7777": true,
		"192.168.1.5:7777": false, "air.local:7777": false, "100.64.1.2:7777": false, "evil.example": false, "": false} {
		if d.ours(h) != want {
			t.Errorf("ours(%s) is not %v", h, want)
		}
	}
	if (&Server{Name: func() string { return "" }}).ours("") {
		t.Error("no name let an empty one in")
	}
	addr, stop := start(t, "", 0)
	defer stop()
	q, _ := http.NewRequest("GET", "http://"+addr+"/ws", nil)
	for k, v := range map[string]string{"Origin": "https://evil.example", "Connection": "Upgrade", "Upgrade": "websocket", "Sec-WebSocket-Version": "13", "Sec-WebSocket-Key": "AAAAAAAAAAAAAAAAAAAAAA=="} {
		q.Header.Set(k, v)
	}
	if r, err := http.DefaultClient.Do(q); err != nil || r.StatusCode != 403 {
		t.Errorf("a foreign page got in: %v %v", r, err)
	}
	r, err := http.Get("http://" + addr + "/")
	if err != nil {
		t.Fatal(err)
	}
	if b, _ := io.ReadAll(r.Body); string(b) != "жар" || !strings.HasPrefix(r.Header.Get("Content-Type"), "text/html") {
		t.Errorf("%q %v", b, r.Header)
	}
	q, _ = http.NewRequest("GET", "http://"+addr+"/", nil)
	q.Header.Set("Tailscale-Funnel-Request", "?1")
	if r, err := http.DefaultClient.Do(q); err != nil || r.StatusCode != 403 {
		t.Errorf("the internet got in through a funnel: %v %v", r, err)
	}
	if r, _ := http.Get("http://" + addr + "/../../etc/passwd"); r.StatusCode != 404 {
		t.Errorf("a way out of the files: %d", r.StatusCode)
	}
}

// A page that loads is busy and says nothing: it is waited for. Who has seen the game is not.
func TestLoadingIsWaitedFor(t *testing.T) {
	defer func(a, b time.Duration) { idle, loads = a, b }(idle, loads)
	idle, loads = 700*time.Millisecond, 6*time.Second // a tenth of the real ones
	addr, stop := start(t, "", 0)
	defer stop()
	a, b := dial(t, addr, "", "Один", 0), dial(t, addr, "", "Дві", 1)
	defer a.Close()
	defer b.Close()
	until(t, "in", a, func() bool { return a.Me != 0 && len(a.Mates) == 2 })
	until(t, "in", b, func() bool { return b.Me != 0 })
	from := time.Now()
	time.Sleep(2 * time.Second)
	a.Mu.Lock()
	err, tick := a.Err, a.Tick
	a.Mu.Unlock()
	if err != nil {
		t.Fatalf("thrown out while loading: %v", err)
	}
	a.Send(&proto.Act{Do: proto.DoReady})
	until(t, "the game goes on", a, func() bool { return a.Err == nil && a.Tick > tick+10 })
	seen := time.Now()
	until(t, "silent after ready: gone", a, func() bool { return a.Err != nil })
	if d := time.Since(seen); d > 3*time.Second {
		t.Errorf("held for %v after ready", d)
	}
	until(t, "loads for ever: gone", b, func() bool { return b.Err != nil })
	if d := time.Since(from); d < loads-time.Second || d > loads+4*time.Second {
		t.Errorf("one who never loads was held for %v", d)
	}
}
