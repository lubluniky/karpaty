package rules

import (
	"math"
	"testing"

	"karpaty/internal/game"
)

func TestRosterReactMeter(t *testing.T) {
	g, _, a, b := castForTest(t, traveller, stoker)
	m := rosterMeter{Night: map[string]int{}}
	m.record("ability", b)
	m.record("ability", a)
	m.record("saved", a)
	m.record("saved:near", b)
	m.record("hurt", a)
	m.record("ordinary", a)
	m.record("hurt", b)
	m.record("night:seen:7", nil)
	m.record("night:lost:7", nil)
	if m.Uses != 2 || m.Saved != 1 || m.Ordinary != 1 || m.UsesBy != [6]int{1, 0, 0, 0, 0, 1} || m.SavedBy != [6]int{0, 0, 0, 0, 0, 1} ||
		m.Night["night:seen:7"] != 1 || m.Night["night:lost:7"] != 1 || m.Events != 2 {
		t.Fatalf("journal for seats %d,%d: %+v", g.Players[0].Who, g.Players[1].Who, m)
	}
}

// Hold one snapshot still to vary just the visible cue and the elapsed time.
func observeRoster(o *rosterRow, g *game.Game, r *Rules, ticks int) {
	for range ticks {
		o.press(g, r)
		g.Tick++
		g.Now += 1.0 / game.Rate
	}
}

func TestRosterReactSight(t *testing.T) {
	for _, scene := range []string{"approach", "behind", "wall", "door", "interrupted", "changed target", "out of reach", "busy", "quiet"} {
		t.Run(scene, func(t *testing.T) {
			g, r, p, q := castForTest(t, stoker, ranger)
			g.Tick = game.Rate
			g.Put(p, 0, 22, 0, 92)
			g.Put(q, 0, 22, 0, 100)
			g.Look(q, 0, 0) // looks away; assistance is tested separately
			e := r.appear(modeCome, 22, 90.85)
			e.State, e.Target = monWindup, p.ID
			mon(e).Wind = 0.4
			switch scene {
			case "approach":
				e.State = 0
			case "wall":
				g.Put(p, 0, 32, 0, 90.4)
				g.SetFrame(e, 0, 32, 0, 89.25)
			case "door":
				g.Put(p, 2, 0, 1.05, 3.8)
				g.SetFrame(e, 2, 0, 1.05, 4.8)
				mon(e).Mode = modeIn
				for _, door := range r.doors {
					if door.Frame == 2 {
						door.State &^= buildOpen | buildBroken
					}
				}
			case "out of reach":
				g.Put(p, 0, 22, 0, 94)
			case "busy":
				hero(p).hands.on = true
			case "quiet":
				r.s.Done = true
			}
			r.look(p.Entity, e.WX, e.WZ)
			if scene == "behind" {
				p.Yaw += math.Pi
			}
			o := rosterRow{Ch: 1, Ability: true, React: true}
			if scene == "interrupted" || scene == "changed target" {
				observeRoster(&o, g, r, 4)
				if scene == "interrupted" {
					e.State = 0
				} else {
					e.Target = q.ID
				}
				observeRoster(&o, g, r, 10)
				e.State, e.Target = monWindup, p.ID
				observeRoster(&o, g, r, 4)
			} else {
				observeRoster(&o, g, r, game.Rate)
			}
			if o.Buttons != [2]int{} {
				t.Fatalf("spent on %s: %v", scene, o.Buttons)
			}
		})
	}
}

func TestRosterReactDelay(t *testing.T) {
	var elapsed [3]int
	for i, level := range []float64{0, 0.5, 1} {
		g, r, p, q := castForTest(t, traveller, stoker)
		g.Put(p, 0, 22, 0, 92)
		g.Put(q, 0, 22, 0, 93)
		e := r.appear(modeCome, 22, 90.85)
		e.State, e.Target = monWindup, p.ID
		r.look(p.Entity, e.WX, e.WZ)
		r.look(q.Entity, e.WX, e.WZ)
		o := rosterRow{Ch: 1, Ability: true, React: true, Skill: [2]float64{level, level}}
		for n := 0; n < game.Rate; n++ {
			observeRoster(&o, g, r, 1)
			if o.Buttons != [2]int{} && elapsed[i] == 0 {
				elapsed[i] = n + 1
			}
		}
		if o.Buttons != [2]int{1, 0} || p.Self.Cool == 0 || q.Self.Cool != 0 {
			t.Fatalf("both spent or no reaction at level %v: %v", level, o.Buttons)
		}
	}
	if elapsed[0] <= elapsed[1] || elapsed[1] <= elapsed[2] || elapsed[2] < 4 {
		t.Fatalf("first press by skill: %v", elapsed)
	}
}

func TestRosterReactHelp(t *testing.T) {
	for _, busy := range []bool{false, true} {
		g, r, p, q := castForTest(t, traveller, stoker)
		g.Put(p, 0, 22, 0, 92)
		g.Put(q, 0, 22, 0, 93)
		e := r.appear(modeCome, 22, 90.85)
		e.State, e.Target = monWindup, p.ID
		r.look(p.Entity, e.WX, e.WZ)
		r.look(q.Entity, e.WX, e.WZ)
		if busy {
			hero(p).hands.on = true
		} else {
			p.Self.Cool = 100
		}
		o := rosterRow{Ch: 1, Ability: true, React: true}
		observeRoster(&o, g, r, game.Rate)
		if o.Buttons != [2]int{0, 1} || q.Self.Cool == 0 || e.State&monWindup != 0 {
			t.Fatalf("free partner did not help (busy=%v): %v", busy, o.Buttons)
		}
	}
}

func TestRosterReactPlan(t *testing.T) {
	var plan [4][2]uint8
	for _, enabled := range []bool{false, true} {
		o := rosterRow{Ch: 1, Pair: 6, Mode: 2, Seed: 17, Limit: 2, Ability: enabled, React: true}
		o.play(t)
		if !o.Timeout || o.Buttons != [2]int{} || o.Uses != 0 || o.Saved != 0 || o.Plan != planNight(int64(o.Seed)) || enabled && o.Plan != plan {
			t.Errorf("opening: %+v", o)
		}
		plan = o.Plan
	}
}

// Same initial positions, one real attack. Only the server can confirm a save.
func TestRosterReactBlow(t *testing.T) {
	for _, enabled := range []bool{false, true} {
		for who := stoker; who <= traveller; who++ {
			other := traveller
			if who == other {
				other = stoker
			}
			g, r, p, q := castForTest(t, who, other)
			quiet(r)
			g.Put(p, 0, 22, 0, 92)
			g.Put(q, 0, 22, 0, 98)
			victim := p
			if who == medic || who == ranger {
				victim = q
				g.Put(q, 0, 22, 0, 92)
				g.Put(p, 0, 22, 0, 94)
			}
			hero(p).Off, hero(q).Off = true, true
			e := r.appear(modeCome, 22, 90.85)
			r.look(p.Entity, e.WX, e.WZ)
			away(r, q, e)
			m := mon(e)
			m.Known = 3
			m.Prey, m.think = victim.ID, 2
			o := rosterRow{Ch: 1, React: true, Ability: enabled, Skill: [2]float64{0.5, 0.5}}
			o.Night = map[string]int{}
			r.Log = o.record
			before := hero(victim).HP
			for range game.Rate {
				o.press(g, r)
				if err := g.Advance(); err != nil {
					t.Fatal(err)
				}
			}
			t.Logf("who=%d on=%t hp=%.1f -> %.1f uses=%v saves=%v ordinary=%d", who, enabled, before, hero(victim).HP, o.UsesBy, o.SavedBy, o.Ordinary)
			if !enabled && (hero(victim).HP >= before || o.Uses != 0 || o.Saved != 0) ||
				enabled && (o.FirstAid != 0 || hero(victim).HP < before || o.Uses != 1 || o.Saved != 1 || o.SavedBy[who-1] != 1 || o.UsesBy[who-1] != 1) {
				t.Errorf("wrong result for who=%d enabled=%t: %+v", who, enabled, o)
			}
		}
	}
}

func TestRosterReactCare(t *testing.T) {
	g, r, p, q := castForTest(t, medic, stoker)
	g.Put(p, 0, 22, 0, 92)
	g.Put(q, 0, 22, 0, 93)
	hero(q).HP = 40
	r.show(q)
	away(r, p, q.Entity)
	g.Tick = game.Rate
	o := rosterRow{Ch: 1, React: true, Ability: true}
	r.Log = o.record
	observeRoster(&o, g, r, game.Rate)
	if o.Buttons != [2]int{} {
		t.Fatal("treated an unseen friend")
	}
	r.look(p.Entity, q.WX, q.WZ)
	observeRoster(&o, g, r, game.Rate)
	if o.Buttons != [2]int{1, 0} || hero(q).HP <= 40 || o.Uses != 1 || o.FirstAid != 1 || o.Saved != 0 {
		t.Fatal("did not treat the visible friend")
	}
}

// A step can bring the attacker into reach at the very end of a visible
// windup. A player can notice the warning before it gets close enough.
func TestRosterReactStep(t *testing.T) {
	g, r, p, q := castForTest(t, stoker, traveller)
	g.Put(p, 0, 22, 0, 92)
	g.Put(q, 0, 22, 0, 98)
	e := r.appear(modeCome, 22, 89.1)
	e.State, e.Target = monWindup, p.ID
	r.look(p.Entity, e.WX, e.WZ)
	o := rosterRow{Ch: 1, React: true, Ability: true, Skill: [2]float64{0.5, 0.5}}
	for i := range 8 {
		g.SetFrame(e, 0, 22, 0, 89.1+float32(i)*0.125)
		if !g.Sees(p.WX, p.WZ, e.WX, e.WZ) {
			t.Fatalf("test needs a clear path at step %d", i)
		}
		observeRoster(&o, g, r, 1)
	}
	if o.Buttons != [2]int{} {
		t.Fatal("spent before the attacker came within reach")
	}
	g.SetFrame(e, 0, 22, 0, 90.2)
	observeRoster(&o, g, r, 1)
	if o.Buttons != [2]int{1, 0} {
		t.Fatalf("started thinking only after the step: now=%v pending=%+v visible=%v", g.Now, o.pending, rosterVisible(r, p, e))
	}
}
