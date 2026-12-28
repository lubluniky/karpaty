package rules

import (
	"fmt"
	"testing"

	"karpaty/internal/game"
)

func TestNightLostTrail(t *testing.T) {
	for who := stoker; who <= traveller; who++ {
		for _, mode := range []uint8{1, 2} {
			t.Run(fmt.Sprintf("%d/%d", who, mode), func(t *testing.T) {
				s := rescueScene(t, 1, who)
				s.g.World.Mode = mode
				m := mon(s.foe)
				m.Stalk.Target = s.victim.ID
				m.Stalk.Until = s.g.Now + 10
				s.press()
				s.advance(t, game.Rate/2)
				if s.saves != 1 {
					t.Fatal("no rescue")
				}
				if mode == 1 {
					if m.Cool >= 5 {
						t.Fatal("extra pause in quiet mode")
					}
					return
				}
				if m.Cool < 5 || m.Stalk.Target != 0 {
					t.Fatalf("ready to attack too soon: cool %.2f target %d", m.Cool, m.Stalk.Target)
				}
				s.advance(t, 4*game.Rate)
				if s.hits != 0 {
					t.Fatal("attacker came back during the opening")
				}
			})
		}
	}
}

func TestNightWitness(t *testing.T) {
	for _, ch := range []uint8{1, 3} {
		s := rescueScene(t, ch, stoker)
		for _, tc := range []struct {
			name       string
			dist, wind float32
			wait       bool
		}{{"near", 2, 0, true}, {"committed", 2, .2, false}, {"distant", 8, 0, false}} {
			t.Run(fmt.Sprintf("%d/%s", ch, tc.name), func(t *testing.T) {
				e := s.appear(modeCome, s.foe.WX+tc.dist, s.foe.WZ)
				if ch == 3 {
					s.g.SetFrame(e, 2, 0, s.foe.Y, s.foe.Z-tc.dist)
					s.become(e, modeIn)
				}
				m := mon(e)
				m.Cool, m.Wind = 0, tc.wind
				s.loseTrail(s.foe)
				if (m.Cool >= 6) != tc.wait || m.Wind != tc.wind {
					t.Fatalf("witness recovery %.2f wind %.2f", m.Cool, m.Wind)
				}
			})
		}
	}
}
