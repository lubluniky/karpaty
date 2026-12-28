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
