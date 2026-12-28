package rules

import (
	"testing"

	"karpaty/internal/proto"
)

func TestNightPalmNeedsWitness(t *testing.T) {
	r, p, _ := earlyPair(t, 4)
	w := earlyRun(t, r, 4)
	for _, a := range r.g.Players {
		r.g.Put(a, 1, 0, 1.05, -2)
	}
	earlySteps(r, 90)
	if s := r.s.Deck.Scene[4]; s.Won || s.Held > 0 {
		t.Fatal("unattended window gave a reward")
	}
	nightAim(r, p, w)
	earlySteps(r, 1)
	r.g.Put(p, 1, 0, 1.05, -2)
	earlySteps(r, 80)
	if !r.s.Deck.Scene[4].Won {
		t.Fatal("walking away after seeing the palm did not work")
	}
}

func TestNightTradeSingleCoal(t *testing.T) {
	r, a, b := earlyPair(t, 5)
	e := r.prop("lift_scheme")
	coal, band := r.d.events.coal, r.d.events.bandage
	earlyStand(t, r, a, e, 12, 170)
	earlyStand(t, r, b, e, 13.5, 169)
	hero(a).Off = false
	put(b.Self.Slots, coal, 1, 10)
	earlySteps(r, 41)
	r.g.Do(b, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
	if !r.s.Deck.Scene[5].Won || count(b.Self.Slots, band) != 2 || count(b.Self.Slots, coal) != 0 || count(a.Self.Slots, coal) != 0 {
		t.Fatal("the person holding the light also needed coal")
	}
}

func TestNightTradeRequiresSecondHuman(t *testing.T) {
	r, a, b := earlyPair(t, 5)
	e := r.prop("lift_scheme")
	coal := r.d.events.coal
	earlyStand(t, r, a, e, 12, 170)
	earlyStand(t, r, b, e, 13.5, 169)
	hero(a).Off = false
	for _, p := range r.g.Players {
		put(p.Self.Slots, coal, 1, 10)
	}
	earlySteps(r, 41)
	a.Bot = true
	r.g.Do(b, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
	if r.s.Deck.Scene[5].Won || count(b.Self.Slots, coal) != 1 {
		t.Fatal("the automatic helper spent its partner's coal")
	}
}
