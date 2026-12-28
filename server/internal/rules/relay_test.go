package rules

import (
	"os"
	"path/filepath"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Drive the chapter clock, keeping the boiler and the speed fixed so we can
// measure the contribution of the relay alone.
func relaySteps(x *trip, ticks int) {
	for range ticks {
		x.g.Now += 1.0 / game.Rate
		x.r.light()
		x.c.tick(1.0 / game.Rate)
		x.r.speak(false) // an unplayed scene would hold the contact forever
	}
}

func relayTrip(t *testing.T, seed int64, mode uint8) *trip {
	t.Helper()
	x := newTrip(t, seed, 2, "")
	if mode != 0 {
		x.g.World.Mode = mode
		for i, b := range x.bots {
			b.p.Who = uint8(i + 1)
		}
		x.g.Do(x.bots[0].p, &proto.Act{Do: proto.DoChoose, Item: 3})
		x.r.dealNight()
		x.r.s.Deck.Plan[3] = [2]uint8{13}
	}
	x.c.s.Wait = false
	x.c.enter(stageLeft)
	x.r.s.Phase = proto.PhaseRide
	e := &x.r.s.Engine
	e.S, e.V, e.Pressure = 1600, 9, 75
	return x
}

func relayLamp(t *testing.T, x *trip) *game.Entity {
	t.Helper()
	var lamp *game.Entity
	for _, car := range x.r.fix {
		for _, e := range car {
			if e.Fx == 26 || e.Fx == 27 {
				if lamp != nil || e.Type != x.r.d.lamp || e.Frame < 2 {
					t.Fatalf("unexpected effect on %d, frame %d", e.ID, e.Frame)
				}
				lamp = e
			}
		}
	}
	return lamp
}

func firstRelay(t *testing.T, x *trip) *game.Entity {
	t.Helper()
	for range 75 * game.Rate {
		relaySteps(x, 1)
		if l := relayLamp(t, x); l != nil {
			if x.c.s.T < 45 || !x.c.s.Seen || l.Fx != 26 {
				t.Fatalf("contact during quiet time or already solved at %g", x.c.s.T)
			}
			return l
		}
	}
	t.Fatal("no contact on the climb")
	return nil
}

func TestRelayBothWays(t *testing.T) {
	var frames [4]bool
	for seed := int64(1); seed <= 8 && !(frames[2] && frames[3]); seed++ {
		x := relayTrip(t, seed, 1)
		l := firstRelay(t, x)
		frames[l.Frame] = true
		p, e := x.bots[1].p, &x.r.s.Engine
		state, value := l.State, l.Value
		x.g.Put(p, l.Frame, l.X, 1.05, l.Z)
		hero(p).Off = false
		relaySteps(x, game.Rate)
		hero(p).Off = true
		relaySteps(x, 1)
		hero(p).Off = false
		relaySteps(x, 2*game.Rate-1)
		if l.Fx != 26 || e.Pressure != 75 {
			t.Fatal("counted interrupted light")
		}
		relaySteps(x, 1)
		if l.Fx != 27 || e.Pressure != 81 || l.State != state || l.Value != value {
			t.Fatalf("light: fx %d, pressure %g, state %d, value %d", l.Fx, e.Pressure, l.State, l.Value)
		}
		relaySteps(x, 27*game.Rate-2)
		if relayLamp(t, x) != nil {
			t.Fatal("old effect lingered or second contact came early")
		}
		relaySteps(x, 1)
		m := relayLamp(t, x)
		if m == nil || m.Frame == l.Frame || m.Fx != 26 {
			t.Fatal("no second contact in the other car after 30 seconds")
		}
		x.r.relayAbility(p)
		x.g.Put(p, m.Frame, m.X, 1.05, m.Z-2.6)
		x.r.relayAbility(p)
		x.g.Put(p, m.Frame, m.X, 3.55, m.Z)
		x.r.relayAbility(p)
		if e.Pressure != 81 {
			t.Fatal("answered across cars, from afar or through the roof")
		}
		x.g.Put(p, m.Frame, m.X, 1.05, m.Z-2.5)
		x.r.relayAbility(p)
		x.r.relayAbility(p)
		if m.Fx != 27 || e.Pressure != 87 || e.V != 9 || x.c.s.Stage != stageLeft {
			t.Fatalf("ability: fx %d, %s", m.Fx, x.state())
		}
		relaySteps(x, 45*game.Rate)
		if e.Pressure != 87 || relayLamp(t, x) != nil {
			t.Fatal("more than two contacts")
		}
	}
	if !frames[2] || !frames[3] {
		t.Fatalf("only one order across seeds: %v", frames)
	}
}

func TestRelaySkip(t *testing.T) {
	for _, tt := range []struct {
		mode       uint8
		from, want float32
	}{{1, 75, 75}, {2, 75, 70}, {2, 61, 60}, {2, 52, 52}} {
		x := relayTrip(t, 3, tt.mode)
		e := &x.r.s.Engine
		l := firstRelay(t, x)
		e.Pressure = tt.from
		relaySteps(x, 18*game.Rate-1)
		if e.Pressure != tt.from || l.Fx != 26 {
			t.Fatal("contact expired early")
		}
		relaySteps(x, 1)
		if e.Pressure != tt.want || l.Fx != 0 {
			t.Fatalf("mode %d, from %g: %g, fx %d", tt.mode, tt.from, e.Pressure, l.Fx)
		}
		relaySteps(x, 12*game.Rate)
		if m := relayLamp(t, x); m == nil || m.Frame == l.Frame {
			t.Fatal("miss blocked the other car")
		}
		e.S = x.c.def.Chase.Away
		relaySteps(x, 1)
		if x.c.s.Stage != stageAway || relayLamp(t, x) != nil || e.Pressure != tt.want {
			t.Fatal("contact blocked departure or survived it")
		}
	}
}

func TestRelayReconnect(t *testing.T) {
	x := relayTrip(t, 2, 2)
	l := firstRelay(t, x)
	relaySteps(x, 17*game.Rate)
	p := x.bots[1].p
	x.g.Put(p, l.Frame, l.X, 1.05, l.Z)
	x.g.Quit(x.bots[0].p)
	hero(p).Off = false
	relaySteps(x, 40*game.Rate)
	x.r.relayAbility(p)
	x.g.Enter("a", 0)
	lateResume(x.r)
	relaySteps(x, 5*game.Rate)
	x.r.relayAbility(p)
	if x.r.s.Engine.Pressure != 75 || l.Fx != 26 {
		t.Fatal("answered or expired while disconnected or in grace")
	}
	hero(p).Off = true
	relaySteps(x, game.Rate+5)
	x.r.s.Engine.Pressure = 98
	x.r.relayAbility(p)
	if l.Fx != 27 || x.r.s.Engine.Pressure != 100 {
		t.Fatal("could not resume contact or overfilled the boiler")
	}
}

func reloadRelay(t *testing.T, x *trip) *trip {
	t.Helper()
	raw, err := x.g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "save.json")
	if err := os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	y := newTrip(t, 99, 2, path)
	lateResume(y.r)
	return y
}

func TestRelaySaveRetry(t *testing.T) {
	x := relayTrip(t, 1, 2)
	l := firstRelay(t, x)
	p := x.bots[1].p
	x.g.Put(p, l.Frame, l.X, 1.05, l.Z)
	hero(p).Off = false
	relaySteps(x, game.Rate)
	y := reloadRelay(t, x)
	if m := relayLamp(t, y); m == nil || m.ID != l.ID || m.Fx != 26 {
		t.Fatal("lost the active contact on load")
	}
	relaySteps(y, game.Rate)
	if y.r.s.Engine.Pressure != 81 {
		t.Fatal("lost progress on load")
	}
	z := reloadRelay(t, y)
	z.r.relayAbility(z.bots[1].p)
	relaySteps(z, 3*game.Rate)
	if relayLamp(t, z) != nil || z.r.s.Engine.Pressure != 81 {
		t.Fatal("reward repeated on load")
	}
	z.c.restart()
	z.c.enter(stageLeft)
	z.r.s.Engine.V = 9
	m := firstRelay(t, z)
	if m.Frame == l.Frame || z.c.s.Relay.Count != 2 {
		t.Fatal("retry offered a paid contact again")
	}
	z.c.s.Gap, z.r.s.Engine.V = 0.001, 0
	relaySteps(z, 1)
	if z.c.s.Stage != stageCaught || relayLamp(t, z) != nil {
		t.Fatal("contact survived blackout")
	}
}

func TestRelayLegacy(t *testing.T) {
	x, y := relayTrip(t, 4, 0), relayTrip(t, 4, 0)
	for range 120 * game.Rate {
		relaySteps(x, 1)
		if relayLamp(t, x) != nil {
			t.Fatal("legacy game got an event")
		}
	}
	if x.g.Rand.Int63() != y.g.Rand.Int63() {
		t.Fatal("legacy game spent a random draw")
	}
}

// No special errands in the chapter bots. They must be able to ignore both
// contacts and finish on the ordinary route in the harder mode.
func TestRelayRide(t *testing.T) {
	x := newTrip(t, 6, 2, "")
	x.g.World.Mode = 2
	x.bots[0].p.Who, x.bots[1].p.Who = 1, 2
	x.g.Do(x.bots[0].p, &proto.Act{Do: proto.DoChoose, Item: 3})
	x.r.dealNight()
	x.r.s.Deck.Plan[3] = [2]uint8{13}
	var starts []float64
	log := x.r.Log
	x.r.Log = func(what string, p *game.Player) {
		log(what, p)
		if what == "night:relay" {
			starts = append(starts, x.g.Now)
		}
	}
	x.until(t, "the end without errands", 20*60, x.done)
	if len(starts) != 2 || starts[0] < x.at["ev:behind"] || starts[1] > x.at["away"] || relayLamp(t, x) != nil {
		t.Fatalf("unexpected contacts %v, %s", starts, x.state())
	}
	t.Logf("contacts %.1f and %.1f s after departure, finished in %.1f s", starts[0]-x.at["left"], starts[1]-x.at["left"], x.g.Now)
}
