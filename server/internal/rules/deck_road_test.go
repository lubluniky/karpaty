package rules

import (
	"flag"
	"fmt"
	"testing"

	"karpaty/internal/game"
)

var nightRoads = flag.Int("nightroads", 0, "continuous journeys per pair and difficulty, including saves and disconnections")

// The matrix plays independent chapters. Here the same two passengers,
// inventory, choices, and saved plan must actually cross all four boundaries.
func TestNightRoad(t *testing.T) {
	if *nightRoads == 0 {
		t.Skip("no -nightroads")
	}
	for mode := 1; mode <= 2; mode++ {
		for pair := 1; pair <= 15; pair++ {
			for i := range *nightRoads {
				seed := *runsBy + 15*i + pair - 1
				t.Run(fmt.Sprintf("%d/%d/%d", mode, pair, seed), func(t *testing.T) {
					t.Parallel()
					x := &road{t: t, seed: int64(seed), heroes: 2}
					x.open("")
					o := rosterRow{Ch: 1, Pair: pair, Seed: seed, Mode: mode, Ability: true, React: true, Skill: [2]float64{.6, .6}}
					o.choose(t, x.g, x.r)
					x.roster = &o
					expected := planNight(int64(seed))
					var seen []uint8
					for ch := uint8(1); ch <= 5; ch++ {
						x.crew()

						for ticks := 0; !x.r.s.Done && !(ch == 5 && x.r.s.Fired["ev:out"]); ticks++ {
							if ticks >= 40*60*game.Rate {
								t.Fatalf("timeout ch %d: %s", ch, x.state())
							}
							o.beforeStep(x.g, x.r, x.bots)
							x.drive()
							x.tick()
						}
						before := x.r.s.Deck
						if before.Plan != expected || before.Seed != x.seed || int(x.g.World.Mode) != mode || x.ps[0].Who != o.Who[0] || x.ps[1].Who != o.Who[1] {
							t.Fatalf("changed night at chapter %d: %v vs %v", ch, before.Plan, expected)
						}
						if ch == 5 {
							break
						}
						for j, s := range before.Scene {
							if s.Seen {
								if !x.r.dealt(uint8(j)) {
									t.Fatalf("unplanned scene %d", j)
								}
								seen = append(seen, uint8(j))
							}
						}
						x.over((seed + int(ch)) % 4)
						if next := x.r.s.Deck; next.Parts != before.Parts || next.Mounted != before.Mounted || next.Plan != before.Plan {
							t.Fatal("crossing lost the choice")
						}
					}
					for _, issue := range x.bad {
						t.Error(issue)
					}
					t.Logf("journey %d/%d/%d plan=%v seen=%v falls=%d restarts=%d", mode, pair, seed, expected, seen, x.r.s.Stats.Downs, x.r.s.Stats.Wipes)
					if len(seen) < 5 || len(seen) > 6 {
						t.Errorf("expected 5–6 encounters, saw %d", len(seen))
					}
				})
			}
		}
	}
}

func TestNightEventGlassReturn(t *testing.T) {
	r, p, _ := cacheAndGlass(t, 31, 2)
	w := nightGlass(t, r, 1150)
	hp := w.HP
	nightTicks(r, game.Rate*15-1)
	r.Leave(p)
	r.Join(p, false)
	nightTicks(r, 1)
	if w.HP != hp {
		t.Fatal("glass broke on reconnect before the player saw it")
	}
	r.comeBack(p, hero(p))
	nightTicks(r, 1)
	if w.HP != hp {
		t.Fatal("glass broke during return grace")
	}
}

// Both road drivers must limit ordinary combat as well as button presses.
func TestNightCrew(t *testing.T) {
	x := &road{t: t, seed: 71, heroes: 2}
	x.open("")
	o := rosterRow{Ch: 1, Pair: 1, Seed: 71, Mode: 2, Ability: true, React: true}
	o.choose(t, x.g, x.r)
	x.roster = &o
	x.crew()
	for _, p := range x.ps {
		if x.r.warning[p.Hero] == nil {
			t.Fatalf("seat %d still has unrestricted perception", p.Hero)
		}
	}
}

func (o *rosterRow) beforeStep(g *game.Game, r *Rules, crew []*bot) {
	// The chapter drivers consult the last foe before deciding
	// whether to approach a fallen friend.
	if o.React {
		for _, b := range crew {
			if b.foe != nil && !rosterFoe(b, b.foe) {
				b.foe = nil
			}
		}
	}
	o.press(g, r)
}
