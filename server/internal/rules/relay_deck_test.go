package rules

import (
	"fmt"
	"testing"

	"karpaty/internal/game"
)

func relayVariant(t *testing.T, id uint8) *trip {
	t.Helper()
	x := relayTrip(t, 5, 2)
	x.r.s.Deck.Plan[3] = [2]uint8{id}
	x.g.Put(x.bots[0].p, 1, 0, 1.05, -2)
	x.g.Put(x.bots[1].p, 1, 0, 1.05, -2)
	return x
}

func relayTarget(t *testing.T, x *trip, id uint8) *game.Entity {
	t.Helper()
	for range 75 * game.Rate {
		relaySteps(x, 1)
		s := x.c.s.Relay
		if s.Left <= 0 {
			continue
		}
		target := x.g.Get(s.Lamp)
		name := map[uint8]string{13: "lamp", 14: "lamp", 15: "window", 16: "workbench"}[id]
		if id == 16 && s.Count == 2 {
			name = "bench"
		}
		want := map[uint8]uint8{13: 26, 14: 60, 15: 61, 16: 62}[id]
		if target == nil || target.Fx != want || x.r.d.types[target.Type] != name || !x.r.s.Deck.Scene[id].Seen {
			t.Fatalf("wrong signal for %d: %+v", id, s)
		}
		return target
	}
	t.Fatal("no signal")
	return nil
}

func TestRelayVariants(t *testing.T) {
	for id := uint8(13); id <= 16; id++ {
		for _, won := range []bool{false, true} {
			t.Run(fmt.Sprintf("%d/win=%v", id, won), func(t *testing.T) {
				x := relayVariant(t, id)
				logs := map[string]int{}
				log := func(key string, _ *game.Player) { logs[key]++ }
				x.r.Log = log
				want := float32(75)
				for i := range 2 {
					e := relayTarget(t, x, id)
					if won {
						p := x.bots[1].p
						nightAim(x.r, p, e)
						if id == 14 {
							hero(p).Off = true
						}
						if id != 13 {
							x.r.relayAbility(p)
							if x.r.s.Engine.Pressure != want {
								t.Fatal("ability bypassed task")
							}
						}
						relaySteps(x, game.Rate)
						x = reloadRelay(t, x)
						x.r.Log = log
						if x.g.Get(e.ID).Fx != e.Fx || x.c.s.Relay.Lamp != e.ID {
							t.Fatal("target changed on load")
						}
						relaySteps(x, game.Rate-1)
						if x.r.s.Engine.Pressure != want {
							t.Fatal("early reward")
						}
						sent := x.r.sent
						relaySteps(x, 1)
						events := 1 // confirmation
						if id != 13 {
							events++ // click on the fitting
						}
						if x.r.sent-sent != events {
							t.Fatalf("response: %d events, want %d", x.r.sent-sent, events)
						}
						want += 6
						if i == 1 && (id == 14 || id == 16) {
							want += 3
						}
					} else {
						relaySteps(x, 18*game.Rate)
						want -= 5
					}
					if x.r.s.Engine.Pressure != want || x.c.s.Relay.Left > 0 {
						t.Fatalf("signal %d: %g want %g, %+v", i, x.r.s.Engine.Pressure, want, x.c.s.Relay)
					}
				}
				x = reloadRelay(t, x)
				x.r.Log = log
				relaySteps(x, 40*game.Rate)
				x.c.restart()
				x.c.enter(stageLeft)
				x.r.s.Engine.V = 9
				relaySteps(x, 120*game.Rate)
				outcome := "lost"
				if won {
					outcome = "won"
				}
				s := x.r.s.Deck.Scene[id]
				if !s.Done || s.Won != won || logs[fmt.Sprintf("night:seen:%d", id)] != 1 || logs[fmt.Sprintf("night:%s:%d", outcome, id)] != 1 || logs["night:relay"] != 2 || (logs["night:driver"] == 1) != (won && (id == 14 || id == 16)) || x.r.s.Engine.Pressure != want {
					t.Fatalf("duplicate/missing outcome %+v %v %g", s, logs, x.r.s.Engine.Pressure)
				}
			})
		}
	}
}

func TestRelayRetarget(t *testing.T) {
	x := relayVariant(t, 15)
	w := relayTarget(t, x, 15)
	nightAim(x.r, x.bots[1].p, w)
	relaySteps(x, game.Rate)
	w.State |= buildBroken
	w.HP = 0
	relaySteps(x, 1)
	next := x.g.Get(x.c.s.Relay.Lamp)
	if w.Fx != 0 || w.HP != 0 || w.State&buildBroken == 0 || next == nil || next == w || next.Fx != 61 || x.c.s.Relay.Lit != [2]float64{} || x.c.s.Relay.Left >= 17 {
		t.Fatal("did not move to sound window keeping time")
	}
}

// A pre-deck save does not know which of the new tasks would be drawn.
func TestRelayOldContact(t *testing.T) {
	x := relayTrip(t, 7, 2)
	e := firstRelay(t, x)
	nightAim(x.r, x.bots[1].p, e)
	relaySteps(x, game.Rate)
	x.c.s.Relay.Kind = 0
	x.r.s.Deck = nightDeck{}
	y := reloadRelay(t, x)
	if y.c.s.Relay.Kind != 13 || y.c.s.Relay.Order != x.c.s.Relay.Order || y.g.Get(e.ID).Fx != 26 || !y.r.dealt(13) {
		t.Fatalf("old relay replaced: %+v", y.c.s.Relay)
	}
	relaySteps(y, game.Rate)
	if y.r.s.Engine.Pressure != 81 || y.g.Get(e.ID).Fx != 27 {
		t.Fatal("old light progress lost")
	}
}

func TestRelayNoDriver(t *testing.T) {
	for _, id := range []uint8{14, 16} {
		x := relayVariant(t, id)
		x.g.Put(x.bots[0].p, 1, 0, 3.45, -2)
		relayTarget(t, x, id)
		relaySteps(x, game.Rate*18)
		e := relayTarget(t, x, id)
		p := x.bots[1].p
		nightAim(x.r, p, e)
		hero(p).speed = 1
		relaySteps(x, game.Rate*2)
		if e.Fx == 0 || x.r.s.Engine.Pressure != 70 {
			t.Fatal("wrong action accepted")
		}
		hero(p).Off, hero(p).speed = true, 0
		relaySteps(x, game.Rate*2)
		if x.r.s.Engine.Pressure != 76 || x.r.s.Deck.Scene[id].Won || !x.r.s.Deck.Scene[id].Done || x.at["night:driver"] != 0 {
			t.Fatal("credited an absent driver or skipped signal")
		}
	}
}
