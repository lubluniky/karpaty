package game

import (
	"strings"
	"testing"

	"karpaty/internal/proto"
)

// ground puts a hero on level ground by the rails and leaves the train 14 m/s fast.
func ground(t *testing.T) (*Game, *Player) {
	g, _ := fight(t, 0)
	p := g.Players[0]
	x, _, z := g.Pose[2].Out(3, 0, 0)
	g.Put(p, 0, x, 0, z)
	p.moved = g.Tick
	return g, p
}
func step(g *Game, p *Player, frame uint8, x, y, z float32) bool {
	was := p.strikes
	g.move(p, &proto.Move{Frame: frame, X: x, Y: y, Z: z, Epoch: p.epoch})
	return p.strikes == was
}

// The Wi-Fi holds the moves of some seconds and gives them all at once.
func TestStallIsForgiven(t *testing.T) {
	t.Parallel()
	for _, secs := range []float32{0.5, 1.5, 3, 4.5} {
		g, p := ground(t)
		for range 40 {
			_ = g.Advance()
		}
		p.moved = g.Tick
		for range int(secs * Rate) {
			_ = g.Advance()
		}
		z := p.Z
		for i := range int(secs * Rate) {
			z += RunSpeed / Rate
			if !step(g, p, 0, p.X, 0, z) {
				t.Fatalf("%v s: an honest runner was put back at step %d", secs, i)
			}
		}
		// But not further than one can run in that time.
		for range 2 * int(secs*Rate) {
			z += 1
			if !step(g, p, 0, p.X, 0, z) {
				z = 0
				break
			}
		}
		if z != 0 {
			t.Errorf("%v s: too far", secs)
		}
	}
	g, p := ground(t)
	for range 200 {
		_ = g.Advance()
	}
	if step(g, p, 0, p.X, 0, p.Z+9) {
		t.Error("a jump over nine metres after a rest")
	}
}

// A jump on and off a train at full speed, for one who sees it lag seconds ago.
func TestHopWithLag(t *testing.T) {
	t.Parallel()
	for _, c := range []struct {
		lag, quiet float32
		ok         bool
	}{{0, 0, true}, {0.3, 0, true}, {0.6, 0, true}, {1.5, 1.2, true}, {4, 4, true}, {3, 0, false}} {
		for _, on := range []bool{true, false} {
			g, _ := fight(t, 0)
			p := g.Players[0]
			d := g.rules.(*Demo)
			d.Go = true
			g.Train.V = 14
			for range 120 {
				_ = g.Advance()
			}
			pose := g.CarPose(1, g.Train.S-14*c.lag)
			x, _, z := pose.Out(1.9, 0, 0)
			frame, tx, ty, tz := uint8(2), float32(1), g.Cars[1].Floor, float32(0)
			if on {
				g.Put(p, 0, x, 0, z)
			} else {
				g.Put(p, 2, 1, g.Cars[1].Floor, 0)
				frame, tx, ty, tz = 0, x, 0, z
			}
			p.moved = g.Tick - uint32(c.quiet*Rate)
			if step(g, p, frame, tx, ty, tz) != c.ok {
				t.Errorf("lag %v after %v s of silence, on %v: want %v", c.lag, c.quiet, on, c.ok)
			}
		}
	}
	// From the other end of the map, after any silence.
	g, p := ground(t)
	x, z := g.Map.Rail.P[400][0]+3, g.Map.Rail.P[400][2]
	g.Put(p, 0, x, 0, z)
	for range 200 {
		_ = g.Advance()
	}
	if step(g, p, 2, 0, 1, 0) {
		t.Error("into the car from a kilometre away")
	}
}

func TestNewLookIsSent(t *testing.T) {
	g, cs := fight(t, 1)
	turn(g, cs)
	var m *Entity
	g.Each(proto.KindMonster, func(e *Entity) { m = e })
	m.Type = 0
	g.send()
	for _, c := range cs {
		c.Done(<-c.Out())
		ok := false
		for _, e := range c.snap.Ents {
			ok = ok || e.Id == m.ID && e.Has&proto.EntHasBorn != 0 && e.Has&proto.EntHasAt != 0 && e.Born.Type == 0
		}
		if !ok {
			t.Error("nobody heard of the new look")
		}
	}
}

func TestBadHello(t *testing.T) {
	g := fresh(t, 0)
	c := NewClient(func(string) {})
	for range 10 {
		g.handle(&input{c: c, what: proto.TagHello, hello: proto.Hello{Version: 0}})
	}
	g.handle(&input{c: c, what: proto.TagHello, hello: proto.Hello{Version: proto.Version}}) // stood still for ever once
	if len(g.clients) != 0 {
		t.Error("in after a refusal")
	}
	hello := func(hero uint8, token, name string) *Client {
		c := NewClient(func(string) {})
		g.handle(&input{c: c, what: proto.TagHello, hello: proto.Hello{Version: proto.Version, Hero: hero, Token: token, Name: name}})
		return c
	}
	a := hello(0, "", strings.Repeat("ї", 19)+"аїї")
	if a.p == nil || strings.ContainsRune(a.p.Name, 0xFFFD) || len(a.p.Name) > 40 {
		t.Fatalf("%+v", a.p)
	}
	if b := hello(2, "", ""); b.p != nil {
		t.Error("hero 2 took the place of hero 0")
	}
	// The device is gone, the proxy holds its connection: the place is free soon.
	for range 3 * Rate {
		_ = g.Advance()
	}
	if b := hello(0, "", ""); b.p != a.p || len(g.clients) != 1 {
		t.Error("a dead connection keeps the place")
	}
}
