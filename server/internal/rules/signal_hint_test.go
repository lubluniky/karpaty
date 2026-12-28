package rules

import (
	"fmt"
	"testing"
	"karpaty/internal/game"
)

func TestHintEachContact(t *testing.T) {
	for id := uint8(14); id <= 16; id++ {
		t.Run(fmt.Sprint(id), func(t *testing.T) {
			x := relayVariant(t, id)
			x.c.chooseRelay()
			for i := 0; i < 2; i++ {
				before := x.r.sent
				x.c.startRelay()
				if x.r.sent != before+1 {
					t.Errorf("signal %d missing location", i+1)
				}
				x.c.s.Relay.Left = 0
			}
		})
	}
}

func TestHintCoal(t *testing.T) {
	r, a, b := earlyPair(t, 5)
	e := r.prop("lift_scheme")
	earlyStand(t, r, a, e, 12, 170)
	earlyStand(t, r, b, e, 13.5, 169)
	hero(a).Off, hero(b).Off = false, true
	put(b.Self.Slots, r.d.events.coal, 1, 10)
	earlySteps(r, 2*game.Rate-1)
	before := r.sent
	earlySteps(r, 1)
	if r.sent != before+1 {
		t.Fatal("no cue when ready")
	}
	hero(a).Off = true
	earlySteps(r, 1)
	hero(a).Off = false
	earlySteps(r, 3*game.Rate)
	if r.sent != before+1 {
		t.Fatal("repeated trade cue")
	}
}

func TestStopDuringRadio(t *testing.T) {
	r, a, b := earlyPair(t, 2)
	r.s.Quests[r.ch.quest("wood")].Done = true
	r.s.Air.Free = r.g.Now + 60
	start := r.sent
	earlySteps(r, 1)
	if r.sent != start {
		t.Fatal("interrupted speech")
	}
	cab, shop := earlyMarked(t, r, 30, 1), earlyMarked(t, r, 30, 3)
	nightAim(r, a, cab)
	nightAim(r, b, shop)
	earlySteps(r, 2*game.Rate)
	if !r.s.Deck.Scene[2].Won {
		t.Fatal("stood under the lamps during speech")
	}
	r.s.Air.Free = 0
	before := r.sent
	earlySteps(r, 1)
	if r.sent != before {
		t.Fatal("stale prompt after both lamps answered")
	}
}

func TestStopAfterRadio(t *testing.T) {
	r, a, _ := earlyPair(t, 5)
	earlyStand(t, r, a, r.prop("lift_scheme"), 12, 170)
	hero(a).Off = true
	r.s.Air.Free = r.g.Now + 60
	start := r.sent
	earlySteps(r, 1)
	if !r.s.Deck.Scene[5].Seen || r.sent != start {
		t.Fatal("need the mark while the voice is heard")
	}
	r = earlyResume(t, r)
	r.s.Air.Free = 0
	start = r.sent
	earlySteps(r, 60)
	if r.sent != start+1 {
		t.Fatal("need exactly one delayed hint")
	}
}

func TestDraftClosedAfterOpening(t *testing.T) {
	r, a, _ := earlyPair(t, 7)
	door := earlyRun(t, r, 7)
	if door.State&buildOpen != 0 {
		t.Fatal("need a closed door")
	}
	hero(a).Off = true
	use(r.g, a, door)
	earlySteps(r, 1)
	if door.State&buildOpen == 0 || r.s.Deck.Scene[7].Done {
		t.Fatal("opening is not enough")
	}
	use(r.g, a, door)
	earlySteps(r, 1)
	if !r.s.Deck.Scene[7].Won {
		t.Fatal("a real close must stop the draft")
	}
}
