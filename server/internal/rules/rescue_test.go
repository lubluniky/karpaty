package rules

import (
	"sort"
	"strings"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// One is in the wood and does not fight back, the other one feeds the fire. The first blow is a
// cry to the fire; the friend who runs at once has to be there in time: before the end of the
// minute the fallen lies, 95 times of 100. One who missed the cry and runs
// at the fall has it harder: 90 of 100.
func TestRescue(t *testing.T) {
	t.Run("at the cry", func(t *testing.T) { rescue(t, false) })
	t.Run("at the fall", func(t *testing.T) { rescue(t, true) })
}

func rescue(t *testing.T, deaf bool) {
	const games = 100
	var fall, call, word, away, help []float64
	fell, late := 0, 0
	for seed := range int64(games) {
		c := newPair(t, seed+1, 2, 0.5, "")
		g, r := c.g, c.r
		a, b := c.bots[0].p, c.bots[1].p
		c.tick(t, func(int, *bot) {})
		for i := range r.ch.quest("steam") {
			r.s.Quests[i].On, r.s.Quests[i].Done = true, true
		}
		r.s.T, r.s.Spawn = r.stopDef().Quiet+20, 1
		r.s.Fired["after:queue"] = true
		x, _, z := g.WorldOf(2, 22+float32(seed%3)*6, 0, 2)
		g.Put(a, 0, x, 0, z)
		g.Put(b, 1, 0, 1.05, -1.7)
		put(b.Self.Slots, r.d.wood, 20, 99)
		put(b.Self.Slots, r.d.axe, 1, 1)
		hurt, called, down, up, woke := 0.0, 0.0, 0.0, 0.0, false
		var x0, z0 float32
		r.Log = func(what string, p *game.Player) {
			switch {
			case p == a && what == "hurt" && hurt == 0:
				hurt = g.Now
			case p == b && what == "called" && called == 0:
				called = g.Now
			case p == a && what == "down" && down == 0:
				down, x0, z0 = g.Now, a.WX, a.WZ
			case what == "restart":
				woke = true
			}
		}
		far := 0.0
		for end := g.Now + 240; g.Now < end && up == 0 && !woke; {
			c.tick(t, func(i int, k *bot) {
				switch {
				case i == 0: // stands there
				case called == 0 || deaf && down == 0:
					k.stoke(60)
				case hero(a).Down == 0:
					if !k.fight() {
						k.step(0, a.WX, a.WZ, 2, true)
					}
				case hero(b).hands.on: // hold still
				case k.step(0, a.WX, a.WZ, 1.3, true):
					k.do(proto.Act{Do: proto.DoRevive, Has: proto.ActHasId, Id: a.ID})
				}
			})
			if down > 0 && hero(a).Down > 0 {
				far = max(far, float64(hyp(a.WX-x0, a.WZ-z0)))
			}
			if down > 0 && hero(a).Down == 0 {
				up = g.Now
			}
		}
		if hurt == 0 {
			t.Errorf("seed %d: nobody came", seed+1)
			continue
		}
		if call = append(call, called-hurt); called == 0 {
			t.Errorf("seed %d: no cry", seed+1)
		}
		if down == 0 {
			continue // the friend was there before the fall
		}
		fell++
		fall, away = append(fall, down-hurt), append(away, far)
		for _, l := range r.talker.last {
			if l.name == "down" && l.at >= down {
				word = append(word, l.at-down)
				break
			}
		}
		if woke || up == 0 || up-down >= float64(r.d.Down.WakeAt) {
			late++
			t.Logf("seed %d: too late, %s", seed+1, c.where())
			continue
		}
		help = append(help, up-down)
	}
	show := func(n string, v []float64) float64 {
		if len(v) == 0 { // at the cry the friend may be there before every fall
			if deaf {
				t.Fatal("no numbers: ", n)
			}
			t.Logf("%s nobody", n)
			return 0
		}
		sort.Float64s(v)
		t.Logf("%s n %d  min %.1f  median %.1f  max %.1f", n+strings.Repeat(" ", 28-len(n)), len(v), v[0], v[len(v)/2], v[len(v)-1])
		return v[len(v)-1]
	}
	show("first blow to the fall, s", fall)
	show("fall to the help, s", help)
	t.Logf("%d of %d fell, for %d the help came too late", fell, games, late)
	if m := show("first blow to the cry, s", call); m > 1 {
		t.Errorf("the cry comes after %.1f s", m)
	}
	if m := show("fall to Vira's word, s", word); m > 6 || len(word) < fell {
		t.Errorf("Vira: %.1f s, %d of %d", m, len(word), fell)
	}
	if m := show("dragged away, m", away); m > 30 {
		t.Errorf("dragged %.0f m away", m)
	}
	of, part := games, 20
	if deaf { // here they come late when both of them fall, not because the minute is short
		of, part = fell, 10
	}
	if late*part > of {
		t.Errorf("the friend is late %d times of %d", late, of)
	}
}
