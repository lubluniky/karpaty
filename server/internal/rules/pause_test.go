package rules

import (
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// advance goes on by ticks: on a pause the clock of the game does not move.
func advance(t testing.TB, g *game.Game, n int) {
	for range n {
		if err := g.Advance(); err != nil {
			t.Fatal(err)
		}
	}
}

func pause(g *game.Game, p *game.Player, on uint16) {
	g.Do(p, &proto.Act{Do: proto.DoPause, Has: proto.ActHasN, N: on})
}

// The world stands when both have it on pause, and goes on when one comes back.
func TestPause(t *testing.T) {
	g, r := newGame(t, 1)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	tick(t, g, 1)
	e := &r.s.Engine
	e.Hand, e.Brake, e.Throttle, e.Fire, e.Pressure, e.V = false, 0, 100, 80, 100, 8
	tick(t, g, 1)
	x, z, _ := r.place(0, 20, 30)
	foe := r.appear(modeCome, x, z)

	pause(g, a, 1)
	now, s := g.Now, e.S
	advance(t, g, 20)
	if g.World.Paused || g.Now == now || e.S == s {
		t.Fatal("one of two stopped the world")
	}

	pause(g, b, 1)
	now, s = g.Now, e.S
	fx, fz, spawn, clock := foe.X, foe.Z, r.s.Spawn, r.s.T
	advance(t, g, 200) // ten seconds
	if !g.World.Paused || g.Now != now || e.S != s || g.Train.S != s || foe.X != fx || foe.Z != fz || r.s.Spawn != spawn || r.s.T != clock {
		t.Fatalf("it goes on: %.2f s, %.2f m", g.Now-now, e.S-s)
	}
	pause(g, a, 0)
	advance(t, g, 20)
	if g.World.Paused || g.Now <= now || e.S <= s {
		t.Fatal("it did not go on")
	}
}

func TestPauseAndWhoIsHere(t *testing.T) {
	g, r := newGame(t, 1)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	tick(t, g, 1)
	pause(g, a, 1)
	pause(g, b, 1)
	advance(t, g, 5)

	// The connection is lost while they stood: only who is left counts, and no term runs.
	g.Quit(b)
	advance(t, g, 200*gone)
	if !g.World.Paused || r.crew() != 2 {
		t.Fatalf("paused %v, a crew of %d", g.World.Paused, r.crew())
	}
	// Whoever opens the page again is not in the menu.
	g.Enter("b", 1)
	advance(t, g, 5)
	if g.World.Paused {
		t.Fatal("it stands for somebody who came back")
	}
	// One is still in the menu, the other leaves: the world stands again.
	g.Quit(b)
	advance(t, g, 5)
	if !g.World.Paused {
		t.Fatal("it goes on without anybody")
	}
	// Any other act means they are back.
	g.Do(a, &proto.Act{Do: proto.DoLight})
	advance(t, g, 5)
	if g.World.Paused {
		t.Fatal("somebody plays and it stands")
	}
	// All left and one returned.
	pause(g, a, 1)
	g.Quit(a)
	g.Enter("a", 0)
	advance(t, g, 5)
	if g.World.Paused {
		t.Fatal("it stands after everybody was away")
	}
}

// One person with the helper: their pause alone is enough. Also with somebody on the ground.
func TestPauseAlone(t *testing.T) {
	g, _, a := newAlone(t, 1)
	tick(t, g, 8)
	m := helperOf(g)
	hero(a).Down = 20
	pause(g, a, 1)
	x, z, now, down := m.X, m.Z, g.Now, hero(a).Down
	advance(t, g, 200)
	if !g.World.Paused || g.Now != now || m.X != x || m.Z != z || hero(a).Down != down || helperOf(g) != m {
		t.Fatal("it goes on")
	}
	pause(g, a, 0)
	advance(t, g, 5)
	if g.World.Paused || g.Now == now {
		t.Fatal("it did not go on")
	}
}
