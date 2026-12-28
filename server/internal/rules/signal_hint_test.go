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
