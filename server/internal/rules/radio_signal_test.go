package rules

import (
	"fmt"
	"testing"

	"karpaty/internal/game"
)

func TestPalmOffCentre(t *testing.T) {
	r, a, b := earlyPair(t, 4)
	w := earlyRun(t, r, 4)
	nightAim(r, a, w)
	hero(a).Off, hero(b).Off = true, true
	r.g.Look(a, a.Yaw+.4, 0)
	earlySteps(r, 4*game.Rate)
	if !r.s.Deck.Scene[4].Won {
		t.Fatal("palm in view ignored")
	}
}

func TestSpeechOnRoad(t *testing.T) {
	for _, id := range []uint8{3, 4, 7, 8} {
		t.Run(fmt.Sprint(id), func(t *testing.T) {
			r, a, b := earlyPair(t, id)
			var target *game.Entity
			tick := earlySteps
			if id == 3 {
				tick = nightTicks
				target = nightGlass(t, r, 1150)
			} else {
				target = earlyRun(t, r, id)
			}
			before := target.Fx
			s := &r.s.Deck.Scene[id]
			left := s.Left
			r.s.Air.Free = r.g.Now + 45
			tick(r, game.Rate)
			if target.Fx != before || s.Left != left {
				t.Errorf("speech erased mark or spent time: %d to %d", before, target.Fx)
			}
			nightAim(r, a, target)
			hero(b).Off = true
			if id == 4 {
				hero(a).Off = true
			}
			if id == 8 {
				nightAim(r, b, r.g.Get(s.B))
			}
			tick(r, 4*game.Rate)
			if !s.Won {
				t.Fatal("visible task could not be completed")
			}
		})
	}
}

func TestSpeechAtStation(t *testing.T) {
	for id := uint8(9); id <= 12; id++ {
		t.Run(fmt.Sprint(id), func(t *testing.T) {
			r := lateStation(t, id)
			r.s.Air.Queue = nil
			r.s.Air.Free = 0
			r.play.(*ch3).happen("mirror")
			a, b := r.g.Players[0], r.g.Players[1]
			for range 2 * game.Rate {
				lateSteps(r, 1)
				r.speak(false)
			}
			if r.s.Air.Free <= r.g.Now {
				t.Fatal("expected actual station dialogue")
			}
			if id == 9 {
				lateApproach(t, r, a, r.prop("guard_keys"), 4, 6)
			}
			lateSteps(r, 1)
			s := &r.s.Deck.Scene[id]
			e := r.g.Get(s.A)
			if e == nil || e.Fx != id+27 {
				t.Fatal("station cue missing during dialogue")
			}
			if id == 11 {
				for _, p := range []*game.Player{a, b} {
					r.g.Put(p, 2, 0, 1.05, e.Z)
					hero(p).speed = .1
				}
				lateSteps(r, 4*game.Rate)
				if !s.Won {
					t.Fatal("small stick drift broke answer")
				}
			}
		})
	}
}

func TestSpeechOnRelay(t *testing.T) {
	for id := uint8(13); id <= 16; id++ {
		t.Run(fmt.Sprint(id), func(t *testing.T) {
			x := relayVariant(t, id)
			e := relayTarget(t, x, id)
			p := x.bots[1].p
			x.r.s.Air.Free = x.g.Now + 45
			before := x.c.s.Relay
			relaySteps(x, game.Rate)
			if before.Left != x.c.s.Relay.Left || before.Wait != x.c.s.Relay.Wait {
				t.Fatal("countdown during speech")
			}
			nightAim(x.r, p, e)
			if id == 13 {
				x.r.relayAbility(p)
			} else {
				if id == 14 {
					hero(p).Off = true
				}
				relaySteps(x, 2*game.Rate)
			}
			if x.c.s.Relay.Solved != 1 {
				t.Fatal("ignored visible signal")
			}
		})
	}
}
