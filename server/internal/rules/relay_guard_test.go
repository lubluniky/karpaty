package rules

import (
	"testing"

	"karpaty/internal/game"
)

func TestRelayProtected(t *testing.T) {
	for _, block := range []string{"pause", "down", "rescue", "radio", "back"} {
		t.Run(block, func(t *testing.T) {
			x := relayTrip(t, 3, 2)
			l := firstRelay(t, x)
			p, q := x.bots[0].p, x.bots[1].p
			x.g.Put(q, l.Frame, l.X, 1.05, l.Z)
			before := x.c.s.Relay
			switch block {
			case "pause":
				p.Paused = true
			case "down":
				hero(p).Down = 5
			case "rescue":
				x.r.s.Night.Rescue = x.g.Now + 10
			case "radio":
				x.r.s.Air.Free = x.g.Now + 10
			case "back":
				hero(p).back = 5
			}
			if block == "radio" {
				// No response: the contact must wait. TestSpeechOnRelay
				// covers a player choosing to answer during the same line.
				hero(q).Off = true
			} else {
				x.r.relayAbility(q)
			}
			relaySteps(x, 3*game.Rate)
			if x.r.s.Engine.Pressure != 75 || x.c.s.Relay != before {
				t.Fatalf("contact changed during %s, pressure %g, state %+v", block, x.r.s.Engine.Pressure, x.c.s.Relay)
			}
		})
	}
}
