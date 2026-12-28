package rules

import (
	"fmt"
	"testing"
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func TestHintEachContact(t *testing.T) {
	for id := uint8(13); id <= 16; id++ {
		t.Run(fmt.Sprint(id), func(t *testing.T) {
			x := relayVariant(t, id)
			x.c.chooseRelay()
			for i := 0; i < 2; i++ {
				before := x.r.sent
				x.c.startRelay()
				if x.r.sent != before+1 {
					t.Errorf("signal %d missing location", i+1)
				}
				l := x.g.Get(x.c.s.Relay.Lamp)
				want := fmt.Sprintf("hint.night_%d", id)
				if id == 13 {
					want = "hint.night_relay_home"
					if l.Frame == 3 {
						want = "hint.night_relay_shop"
					}
				} else if l.Frame == 3 {
					want += "_shop"
				}
				if got := relayKey(id, l.Frame); got != want {
					t.Errorf("car %d: got %q, want %q", l.Frame, got, want)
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
	if r.sent != before+2 {
		t.Fatal("need a cue for each player when ready")
	}
	hero(a).Off = true
	earlySteps(r, 1)
	hero(a).Off = false
	earlySteps(r, 3*game.Rate)
	if r.sent != before+4 {
		t.Fatal("want one new cue per player after reacquiring the beam")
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

func TestTradeNeedsPrice(t *testing.T) {
	r, a, b := earlyPair(t, 5)
	e := r.prop("lift_scheme")
	earlyStand(t, r, a, e, 12, 170)
	earlyStand(t, r, b, e, 13.5, 169)
	hero(a).Off, hero(b).Off = false, true
	coal := r.d.events.coal
	put(b.Self.Slots, coal, 1, 10)
	r.s.Air.Free = r.g.Now + 60
	earlySteps(r, 2*game.Rate)
	press := func() { r.g.Do(b, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID}) }
	press()
	if count(b.Self.Slots, coal) != 1 || r.s.Deck.Scene[5].Done {
		t.Fatal("charged before seeing price")
	}
	r.s.Air.Free = 0
	r.s.Air.Queue = nil
	earlySteps(r, 2*game.Rate)
	press()
	if !r.s.Deck.Scene[5].Won || count(b.Self.Slots, coal) != 0 {
		t.Fatal("declined a confirmed trade")
	}
}

func TestDraftTwoHands(t *testing.T) {
	r, a, b := earlyPair(t, 7)
	door := earlyRun(t, r, 7)
	use(r.g, a, door)
	if door.State&buildOpen == 0 {
		t.Fatal("need the first player to open")
	}
	use(r.g, b, door)
	if door.State&buildOpen != 0 {
		t.Fatal("need the second to close")
	}
	earlySteps(r, 1)
	if !r.s.Deck.Scene[7].Won {
		t.Fatal("missed the close between ticks")
	}
}

func TestRelayLastSecond(t *testing.T) {
	for _, swap := range []bool{false, true} {
		x := relayVariant(t, 15)
		w := relayTarget(t, x, 15)
		s := &x.c.s.Relay
		s.Left, s.Wait = 1, 13
		for _, e := range x.r.wins {
			if e == w || swap && e.Frame == w.Frame {
				e.State |= buildBroken
				e.HP = 0
			}
		}
		relaySteps(x, 1)
		next := x.g.Get(s.Lamp)
		if next == nil || (next.Frame != w.Frame) != swap {
			t.Fatal("bad replacement")
		}
		if s.Left < 3 || swap && s.Left < x.c.def.Relay.Window-0.1 || s.Wait < s.Left+x.c.def.Relay.Glow {
			t.Errorf("impossible replacement: time %.1f next %.1f", s.Left, s.Wait)
		}
		nightAim(x.r, x.bots[1].p, next)
		relaySteps(x, 2*game.Rate)
		if s.Solved != 1 {
			t.Error("could not finish after retarget")
		}
	}
}

func TestTradeLamp(t *testing.T) {
	r, a, b := earlyPair(t, 5)
	e := r.prop("lift_scheme")
	earlyStand(t, r, a, e, 12, 170)
	earlyStand(t, r, b, e, 13.5, 169)
	hero(a).Off, hero(b).Off = false, true
	coal := r.d.events.coal
	put(b.Self.Slots, coal, 1, 10)
	r.s.Air.Free = r.g.Now + 10
	earlySteps(r, 2*game.Rate)
	if e.Fx != 32 {
		t.Fatal("offered before price")
	}
	r.s.Air.Free = 0
	earlySteps(r, 2)
	if e.Fx != 78 {
		t.Errorf("trade not visible after price: %d", e.Fx)
	}
	hero(a).Off = true
	earlySteps(r, 1)
	if e.Fx != 32 {
		t.Fatal("stale trade")
	}
	hero(a).Off = false
	earlySteps(r, 2*game.Rate)
	if e.Fx != 78 {
		t.Errorf("trade did not return: %d", e.Fx)
	}
	r.g.Look(b, b.Yaw+.35, b.Pitch)
	r.g.Do(b, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
	if !r.s.Deck.Scene[5].Won || e.Fx != 0 || count(b.Self.Slots, coal) != 0 || r.s.Air.Turn["look:lift_scheme"] != 0 {
		t.Fatal("button lit but trade missed or overwritten by inspection")
	}
}

func TestDraftHint(t *testing.T) {
	for _, tc := range []struct {
		frame uint8
		open  bool
		want  string
	}{{2, false, "hint.night_7"}, {2, true, "hint.night_7_open"}, {3, false, "hint.night_7_shop"}, {3, true, "hint.night_7_open_shop"}} {
		if got := draftHint(tc.frame, tc.open); got != tc.want {
			t.Errorf("car %d open=%t: got %q, want %q", tc.frame, tc.open, got, tc.want)
		}
	}
}

// A click or a bang alone doesn't tell the pair whether they earned a rest.
// The warm hands result already carries its own toast.
func TestRideResultHints(t *testing.T) {
	for _, tc := range []struct {
		name   string
		id     uint8
		win    bool
		events int
	}{{"hand-away", 4, true, 2}, {"hand-late", 4, false, 2}, {"draft-lit", 7, true, 2}, {"draft-late", 7, false, 1}} {
		t.Run(tc.name, func(t *testing.T) {
			r, a, b := earlyPair(t, tc.id)
			e := earlyRun(t, r, tc.id)
			hero(a).Off, hero(b).Off = true, true
			switch tc.id {
			case 4:
				nightAim(r, b, e)
				earlySteps(r, 1)
				hero(b).Off = tc.win
			case 7:
				// From two metres back, aim down at the gap under the door.
				r.g.Put(a, e.Frame, 0, 1.05, e.Z-2*side(e.Z))
				r.look(a.Entity, e.WX, e.WZ)
				r.g.Look(a, a.Yaw, -.7)
				hero(a).Off = !tc.win
			}
			start := r.sent
			earlySteps(r, 21*game.Rate)
			earlyResult(t, r, tc.id, tc.win)
			if got := r.sent - start; got != tc.events {
				t.Fatalf("sent %d events, want %d including a result", got, tc.events)
			}
			earlySteps(r, 2*game.Rate)
			if r.sent-start != tc.events {
				t.Fatal("result replayed")
			}
		})
	}
}
