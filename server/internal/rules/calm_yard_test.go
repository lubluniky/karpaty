package rules

import (
	"testing"

	"karpaty/internal/proto"
)

func TestCalmYard(t *testing.T) {
	for _, tc := range []string{"save", "contact", "legacy", "first", "third", "ride", "script", "watcher"} {
		t.Run(tc, func(t *testing.T) {
			g, r, a, b := stalkField(t)
			g.World.Mode, g.World.Chapter = 1, 2
			r.s.Phase = proto.PhaseStop
			e := r.appear(modeCome, 32, 90.4)
			near := r.appear(modeCome, 31, 90.4)
			busy := r.appear(modeCome, 33, 90.4)
			mon(busy).Wind = .4
			m := mon(e)
			switch tc {
			case "contact", "legacy":
				if tc == "legacy" {
					g.World.Mode, a.Who, b.Who = 0, 0, 0
				}
				m.Prey = a.ID
				r.yardContact(e, m, sight{})
				if m.Mode != modeCome {
					t.Fatal("gave up after only one contact in the dark")
				}
				r.yardContact(e, m, sight{})
				if m.Mode != modeFlee {
					t.Fatal("unlimited pursuit")
				}
				return
			case "first":
				g.World.Chapter = 1
			case "third":
				g.World.Chapter = 3
			case "ride":
				r.s.Phase = proto.PhaseRide
			case "script":
				m.Still = true
			case "watcher":
				m.Mode = modeWatch
			}
			if r.stalking() || r.hardNight() {
				t.Fatal("calm inherited pursuit")
			}
			r.loseTrail(e)
			if tc == "save" {
				if m.Mode != modeFlee || mon(near).Mode != modeFlee || r.s.Night.Rest < g.Now+float64(r.d.night.Pair.Recovery) {
					t.Fatal("rescue did not give breathing room")
				}
				if mon(busy).Wind <= 0 || mon(busy).Mode != modeCome {
					t.Fatal("cancelled an independent swing")
				}
			} else if m.Mode == modeFlee || mon(near).Mode == modeFlee || r.s.Night.Rest > 0 || m.Cool > 0 {
				t.Fatal("outside ordinary yard pursuit")
			}
		})
	}
}
