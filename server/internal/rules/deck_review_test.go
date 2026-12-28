package rules

import (
	"math"
	"testing"

	"karpaty/internal/game"
)

func TestNightReviewGlass(t *testing.T) {
	for _, why := range []string{"offline", "loading", "pause", "radio", "scene"} {
		t.Run(why, func(t *testing.T) {
			r, a, b := cacheAndGlass(t, 31, 2)
			w := nightGlass(t, r, 1150)
			nightAim(r, a, w)
			nightTicks(r, 16)
			s := &r.s.Events.Glass
			remaining := s.Until - r.g.Now
			switch why {
			case "offline":
				b.Online = false
			case "loading":
				b.Loading = true
			case "pause":
				b.Paused = true
			case "radio":
				r.s.Air.Free = r.g.Now + 30
			case "scene":
				r.s.Air.Queue = []talk{{Scene: "word"}}
			}
			want := uint8(0)
			if why == "radio" || why == "scene" {
				hero(a).Off = true
				want = 23 // mark stays visible, deadline stays frozen
			}
			nightTicks(r, game.Rate*20)
			hero(a).Off = false
			if s.Window != w.ID || s.Done || w.Fx != want || s.Held != 0 || math.Abs(s.Until-r.g.Now-remaining) > 1e-4 {
				t.Fatalf("interrupted window: %+v fx=%d", s, w.Fx)
			}
			b.Online, b.Loading, b.Paused = true, false, false
			r.s.Air.Free, r.s.Air.Queue = 0, nil
			nightTicks(r, 31)
			if s.Done || w.Fx != 24 {
				t.Fatal("old light counted or signal did not return")
			}
			nightTicks(r, 1)
			if !r.s.Deck.Scene[3].Won {
				t.Fatal("no reward after returning")
			}
		})
	}
}

func TestNightReviewDoor(t *testing.T) {
	r, p, q := earlyPair(t, 7)
	r.doors[0].State |= buildOpen
	e := earlyRun(t, r, 7)
	r.s.Air.Free = r.g.Now + 1
	use(r.g, p, e)
	if e.State&buildOpen != 0 {
		t.Fatal("could not shut door")
	}
	for _, u := range []*game.Player{p, q} {
		r.g.Put(u, 2, 0, 1.05, 0)
	}
	earlySteps(r, 22)
	if !r.s.Deck.Scene[7].Won {
		t.Fatal("walked away after closing and lost credit")
	}
}

func TestNightReviewRest(t *testing.T) {
	r := lateStation(t, 9)
	r.g.World.Mode = 1
	a := r.g.Players[0]
	lateApproach(t, r, a, r.prop("guard_keys"), 4, 6)
	lateSteps(r, 1)
	r.g.Put(a, 2, 0, 1.05, 0)
	lateSteps(r, 61)
	if !r.s.Deck.Scene[9].Won {
		t.Fatal("no rest")
	}
	c := r.play.(*ch3)
	put(a.Self.Slots, c.item, 1, 1)
	c.lamp()
	n := len(c.d.Lamp.Guests)
	if !c.s.Taken || len(c.guests) != n {
		t.Fatalf("expected %d waiting, got %d", n, len(c.guests))
	}
	r.g.Now = r.s.Night.Rest
	c.lamp()
	if len(c.guests) != n-1 {
		t.Fatal("guest never arrived")
	}
}

func TestNightReviewWarmth(t *testing.T) {
	for _, id := range []uint8{7, 11} {
		var r *Rules
		if id == 7 {
			r, _, _ = earlyPair(t, 7)
			e := earlyRun(t, r, 7)
			nightAim(r, r.g.Players[0], e)
			earlySteps(r, 41)
		} else {
			r = lateStation(t, 11)
			lateSteps(r, 1)
			e := r.g.Get(r.s.Deck.Scene[11].A)
			for _, p := range r.g.Players {
				hero(p).Warmth = r.d.Hero.Warmth
				r.g.Put(p, 2, 0, 1.05, e.Z)
			}
			lateSteps(r, 81)
		}
		if !r.s.Deck.Scene[id].Won {
			t.Fatalf("no win for %d", id)
		}
		r = earlyResume(t, r)
		for _, p := range r.g.Players {
			base := float64(r.d.roster.person(p.Who).Cooldown)
			r.useAbility(p)
			want := base * (1 - float64(r.d.deck.Scene[id].Reward)/100)
			if got := r.skill(p).Ready - r.g.Now; math.Abs(got-want) > 1e-4 {
				t.Errorf("scene %d seat %d recovery %.2f want %.2f", id, p.Hero, got, want)
			}
			r.g.Now += base + 1
			r.useAbility(p)
			if math.Abs(r.skill(p).Ready-r.g.Now-base) > 1e-4 {
				t.Fatal("repeat benefit")
			}
			r.g.Now += base + 1
		}
	}
}

// A line of dialogue can cover the entire end of the draw interval.
// Delay the cue until the following quiet tick of this ride only.
func TestNightDeferredSignal(t *testing.T) {
	for _, id := range []uint8{3, 4, 7, 8} {
		for _, next := range []bool{false, true} {
			r, _, _ := earlyPair(t, id)
			rideAt(r, 10)
			r.s.Engine.S = r.d.events.Glass.Track[r.g.World.Chapter-1][1]
			r.s.Air.Free = r.g.Now + .5
			nightTicks(r, 1)
			r.earlyTick(1.0 / game.Rate)
			if r.s.Deck.Scene[id].Seen {
				t.Fatalf("scene %d interrupted speech", id)
			}
			if next {
				r.s.Stop = 1
			}
			r.s.Engine.S += 5
			r.g.Now = r.s.Air.Free
			nightTicks(r, 1)
			r.earlyTick(1.0 / game.Rate)
			if r.s.Deck.Scene[id].Seen == next {
				t.Errorf("scene %d: seen=%v on next stretch=%v", id, next, next)
			}
		}
	}
}

// A journey can end on this very tick. There may be no next eventTick.
func TestNightSignalAtArrival(t *testing.T) {
	for _, id := range []uint8{3, 4, 7, 8} {
		r, _, _ := earlyPair(t, id)
		var e *game.Entity
		if id == 3 {
			e = nightGlass(t, r, 1150)
		} else {
			e = earlyRun(t, r, id)
		}
		r.s.Engine.S = r.ch.Track.Stops[len(r.ch.Track.Stops)-1].S
		r.halt()
		s := r.s.Deck.Scene[id]
		if !s.Done || s.Won || e.Fx != 0 {
			t.Errorf("scene %d not closed at arrival, state %+v fx=%d", id, s, e.Fx)
		}
	}
}

// A minute into the ride, a continuing pursuit no longer postpones
// the cue. Speech still blocks it, without restarting the first minute.
func TestNightDepartureClock(t *testing.T) {
	for _, id := range []uint8{3, 4, 7, 8} {
		r, _, _ := earlyPair(t, id)
		rideAt(r, 10)
		r.s.Engine.S = r.d.events.Glass.Track[r.g.World.Chapter-1][1]
		r.count.attackers = 1
		tickRide := func() {
			if id == 3 {
				nightTicks(r, 1)
			} else {
				earlySteps(r, 1)
			}
		}
		tickRide()
		if r.s.Deck.Scene[id].Seen {
			t.Fatalf("scene %d opened during the first attack", id)
		}
		r.s.Air.Free = r.g.Now + r.d.events.Glass.Quiet + 1
		for range int(r.d.events.Glass.Quiet * game.Rate) {
			tickRide()
		}
		if r.s.Deck.Scene[id].Seen {
			t.Fatalf("scene %d interrupted speech", id)
		}
		r.s.Air.Free = 0
		tickRide()
		if !r.s.Deck.Scene[id].Seen {
			t.Errorf("scene %d ignored the time in motion", id)
		}
	}
}
