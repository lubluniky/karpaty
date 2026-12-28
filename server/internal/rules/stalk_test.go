package rules

import (
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func stalkField(t *testing.T) (*game.Game, *Rules, *game.Player, *game.Player) {
	t.Helper()
	g, r, a, b := field(t, 3)
	g.World.Mode, a.Who, b.Who = 2, ranger, medic
	r.s.T = 650
	r.d.night.Hard.CoverChance = 0
	hero(a).Off, hero(b).Off = false, true
	return g, r, a, b
}

func TestStalkFlank(t *testing.T) {
	for _, tc := range []string{"alone", "both", "rescue", "quiet", "scene", "old", "calm"} {
		t.Run(tc, func(t *testing.T) {
			g, r, a, b := stalkField(t)
			g.Put(b, 0, a.WX, 0, a.WZ)
			x, z := beside(g, 11, 0)
			e := r.appear(modeCome, x, z)
			r.look(a.Entity, x, z)
			r.look(b.Entity, x, z)
			switch tc {
			case "both":
				hero(b).Off = false
			case "rescue":
				r.s.Night.Rescue = 10
			case "quiet":
				r.s.T = 100
			case "scene":
				r.ch.NightQuiet = []quietSpan{{From: "test"}}
				r.s.Fired["test"] = true
			case "old":
				a.Who, b.Who = 0, 0
			case "calm":
				g.World.Mode = 1
			}
			r.light()
			if !r.watched(e).lit {
				t.Fatal("need a clear beam")
			}
			for range 14 {
				r.monsters(.05)
				g.Now += .05
			}
			_, _, sideways := g.Pose[2].In(e.WX, e.WY, e.WZ)
			if tc == "alone" {
				if abs32(sideways) < .8 || hero(a).signBy != e.ID {
					t.Fatalf("no audible sidestep: %.2f, sign %d", sideways, hero(a).signBy)
				}
			} else if abs32(sideways) > .1 || hero(a).signBy == e.ID {
				t.Fatalf("unexpected sidestep %.2f", sideways)
			}
		})
	}
}

func TestStalkApproach(t *testing.T) {
	g, r, a, b := stalkField(t)
	g.Put(b, 0, a.WX, 0, a.WZ)
	x, z := beside(g, 15, 0)
	near := r.appear(modeWatch, x, z)
	for i := range 5 {
		x, z = beside(g, 30+float32(i), 0)
		r.appear(modeWatch, x, z)
	}
	if !r.callFromWood(near.Type) || mon(near).Mode != modeCome || len(r.mons) != 6 {
		t.Fatal("did not call the closer watcher")
	}
}

func TestStalkThreshold(t *testing.T) {
	g, r, a, b := stalkField(t)
	g.Put(a, 2, 0, 1.05, 2)
	g.Put(b, 3, 0, 1.05, -2)
	e := r.appear(modeIn, 0, 0)
	g.SetFrame(e, 2, 0, 1.05, 4.75)
	for _, o := range r.doors {
		o.State |= buildOpen
	}
	r.monsters(.05)
	if hero(a).signBy != e.ID || e.Z != 4.75 {
		t.Fatalf("no warning at open door, target %d, sign %d, z %f", mon(e).Prey, hero(a).signBy, e.Z)
	}
	for range 30 {
		g.Now += .05
		r.monsters(.05)
		if mon(e).Wind > 0 {
			break
		}
	}
	if mon(e).Wind < .5 || e.State&monWindup == 0 || g.Now < .35 || hero(a).HP != 100 {
		t.Fatalf("missing warning or early hit at %.2f: %+v", g.Now, mon(e))
	}
	g.Put(a, 2, 0, 1.05, -1)
	g.Put(b, 2, e.X, 1.05, e.Z)
	for range 17 {
		g.Now += .05
		r.monsters(.05)
	}
	if hero(b).HP != 100 || hero(a).HP != 100 {
		t.Fatal("hand followed a different player or reached after retreat")
	}
}

func TestStalkNoSwap(t *testing.T) {
	g, r, a, b := stalkField(t)
	g.Put(a, 2, 0, 1.05, 0)
	g.Put(b, 2, 0, 1.05, 3)
	e := r.appear(modeIn, 0, 0)
	g.SetFrame(e, 2, 0, 1.05, 1)
	m := mon(e)
	m.Known = 3
	r.monsters(.05)
	if m.Wind == 0 || m.Prey != a.ID {
		t.Fatal("need windup")
	}
	g.Put(b, 2, 0, 1.05, 1)
	for range 16 {
		g.Now += .05
		r.monsters(.05)
	}
	if hero(b).HP != 100 || hero(a).HP == 100 {
		t.Fatalf("swing changed target, HP %.0f/%.0f", hero(a).HP, hero(b).HP)
	}
}

func TestStalkWall(t *testing.T) {
	g, r, a, b := stalkField(t)
	g.Put(a, 2, 0, 1.05, 3.8)
	g.Put(b, 3, 0, 1.05, -2)
	e := r.appear(modeIn, 0, 0)
	g.SetFrame(e, 2, 0, 1.05, 4.75)
	for _, o := range r.doors {
		o.State &^= buildOpen | buildBroken
	}
	for range 32 {
		r.monsters(.05)
		g.Now += .05
		if mon(e).Wind != 0 || hero(a).HP != 100 || e.Z < 4.3 {
			t.Fatalf("through closed door at %.2f s", g.Now)
		}
	}
}

// A pair can close together, but quiet, wave length and the cap still belong to siege.
func TestStalkTandem(t *testing.T) {
	g, r, _, _ := stalkField(t)
	r.s.Stop, r.s.T, r.s.Spawn = 1, 37, 0
	r.siege(.05)
	if len(r.mons) != 0 {
		t.Fatal("during quiet")
	}
	r.s.T = 39
	for i := range 4 {
		x, z := beside(g, 16+float32(i), 0)
		r.appear(modeWatch, x, z)
	}
	r.siege(.05)
	if r.s.Spawn > 1 || r.s.Night.Until == 0 {
		t.Fatalf("no second approach in time: %v", r.s.Spawn)
	}
	until := r.s.Night.Until
	for range 100 {
		r.recountNight()
		if r.count.attackers > 3 || r.s.Night.Until != until {
			t.Fatal("increased cap or extended wave")
		}
		g.Now += .05
		r.siege(.05)
	}
}

func TestStalkNoise(t *testing.T) {
	g, r, a, b := stalkField(t)
	x, z := beside(g, 6, 6)
	g.Put(b, 0, x, 0, z)
	x, z = beside(g, 10, 1)
	e := r.appear(modeCome, x, z)
	r.hold(b, proto.DoWork, e.ID)
	r.choose(e, mon(e))
	if mon(e).Prey != b.ID {
		t.Fatal("ignored the sound of work")
	}
	r.hold(b, proto.DoRevive, a.ID)
	mon(e).Prey = 0
	r.choose(e, mon(e))
	if mon(e).Prey != a.ID {
		t.Fatal("favoured rescue over other targets")
	}
}

func TestStalkStation(t *testing.T) {
	c, _ := newTunnel(t, 3, 2, 0, "")
	g, r := c.g, c.r
	g.World.Mode, g.Players[0].Who, g.Players[1].Who = 2, ranger, medic
	r.s.Stop, r.s.Phase = 1, proto.PhaseStop
	if r.stalking() {
		t.Fatal("before scripted encounter")
	}
	r.s.Ch3.Taken = true
	if !r.stalking() {
		t.Fatal("scripted pursuit disabled after taking lamp")
	}
	r.s.Night.Rest = g.Now + 10
	if r.stalking() {
		t.Fatal("during rest")
	}
	r.s.Night.Rest = 0
	r.s.Ch3.Lit = true
	if r.stalking() {
		t.Fatal("during scene")
	}
}

func TestStalkTrail(t *testing.T) {
	g, r, a, b := stalkField(t)
	x, z := beside(g, 6, 6)
	g.Put(b, 0, x, 0, z)
	x, z = beside(g, 10, 1)
	e := r.appear(modeCome, x, z)
	hero(b).HP, hero(b).calm = 74, 1
	r.choose(e, mon(e))
	if mon(e).Prey != b.ID {
		t.Fatal("did not follow a recent wound")
	}
	g.Put(b, 0, b.WX+25, 0, b.WZ)
	r.choose(e, mon(e))
	if mon(e).Prey != a.ID {
		t.Fatal("did not break off")
	}
}

func TestStalkRecoil(t *testing.T) {
	g, r, a, b := stalkField(t)
	g.Put(b, 3, 0, 1.05, 0)
	hero(a).Off = true
	x, z := beside(g, 7, 0)
	e := r.appear(modeCome, x, z)
	m := mon(e)
	m.Known = 3
	advance := func(n int) {
		for range n {
			r.heroes(.05)
			r.monsters(.05)
			g.Now += .05
		}
	}
	advance(28)
	if hero(a).HP >= 100 || m.Cool <= 0 || between(e, a.Entity) < 2.6 {
		t.Fatalf("no recoil after hit, hp %.1f, cool %.2f, dist %.2f", hero(a).HP, m.Cool, between(e, a.Entity))
	}
	advance(66)
	if hero(a).HP > 50 {
		t.Fatalf("failed to return after recoil: %.2f m, %+v", between(e, a.Entity), m)
	}
}

func TestStalkBoarding(t *testing.T) {
	g, r, a, b := stalkField(t)
	rideAt(r, 10)
	r.ways()
	g.Put(a, 2, 0, 1.05, 0)
	g.Put(b, 1, 0, 1.05, -2)
	for i := range 2 {
		x, z := beside(g, 3, 20+float32(i)*4)
		e := r.appear(modeJump, x, z)
		r.leap(e, mon(e), sight{}, .05)
		k := mon(e).Entry
		if k < 0 || k >= len(r.entries) || r.entries[k].win != nil || r.entries[k].frame != 2 || r.entries[k].x <= 0 {
			t.Fatalf("no matching platform %d", k)
		}
		if i == 1 && r.entries[mon(r.mons[0]).Entry].z == r.entries[k].z {
			t.Fatal("both on one platform")
		}
		for range 5 {
			r.leap(e, mon(e), sight{}, .05)
		}
		if mon(e).Entry != k {
			t.Fatal("destination changed")
		}
		w := r.entries[k]
		x, z = beside(g, 3, w.z)
		g.SetFrame(e, 0, x, 0, z)
		r.leap(e, mon(e), sight{}, .05)
		if mon(e).Mode != modeHang || e.Frame != 2 {
			t.Fatal("missed the chosen step")
		}
	}
}

func TestStalkOneWarning(t *testing.T) {
	g, r, a, b := stalkField(t)
	g.Put(a, 2, 0, 1.05, 2)
	g.Put(b, 3, 0, 1.05, 0)
	e := r.appear(modeIn, 0, 0)
	g.SetFrame(e, 2, 0, 1.05, 1)
	mon(e).Known = 3
	r.monsters(.05)
	if mon(e).Wind <= 0 || hero(a).signBy != e.ID {
		t.Fatal("need an active warning")
	}
	o := r.appear(modeIn, 0, 0)
	g.SetFrame(o, 2, 0, 1.05, 4.75)
	g.Now += .05
	r.monsters(.05)
	if hero(a).signBy != e.ID {
		t.Fatal("whisper covered imminent attack")
	}
}

func TestStalkLunge(t *testing.T) {
	for _, step := range []bool{false, true} {
		g, r, a, b := stalkField(t)
		g.Put(b, 3, 0, 1.05, 0)
		hero(a).Off = true
		x, z := beside(g, 9.5, 0)
		e := r.appear(modeCome, x, z)
		r.look(a.Entity, e.WX, e.WZ)
		mon(e).Known = 3
		r.monsters(.05)
		if mon(e).Wind < .5 || hero(a).signBy != e.ID || between(e, a.Entity) < 3.4 {
			t.Fatal("no advance warning of the lunge")
		}
		for i := range 16 {
			if step && i >= 2 {
				g.Put(a, 0, a.WX-.16, 0, a.WZ)
			}
			g.Now += .05
			r.monsters(.05)
		}
		if hit := hero(a).HP < 100; hit == step {
			t.Fatalf("step %t, hp %.1f, reach %.1f", step, hero(a).HP, between(e, a.Entity))
		}
	}
}

func TestStalkRoof(t *testing.T) {
	g, r, a, b := stalkField(t)
	y := r.d.train.Frames[1].Roof
	g.Put(a, 2, 0, y, 1)
	g.Put(b, 2, 0, y, 3)
	e := r.appear(modeRoof, 0, 0)
	g.SetFrame(e, 2, 0, y, 0)
	mon(e).Known = 3
	r.monsters(.05)
	if mon(e).Wind == 0 || mon(e).Prey != a.ID {
		t.Fatal("need a roof windup")
	}
	g.Put(b, 2, 0, y, 0)
	r.monsters(.05)
	if e.Target != a.ID {
		t.Fatal("roof swing switched players")
	}
	g.Put(a, 2, 0, 1.05, 1)
	r.monsters(.05)
	if mon(e).Wind != 0 || hero(b).HP != 100 {
		t.Fatal("swing survived leaving the roof")
	}
}

func TestStalkYardCadence(t *testing.T) {
	c := newCh2(t, 3, 2, "")
	g, r := c.g, c.r
	g.World.Mode, g.Players[0].Who, g.Players[1].Who = 2, ranger, medic
	r.s.T, r.s.Watch, r.s.Spawn = r.stopDef().Quiet+1, 100, 0
	for i := range 3 {
		x, z := beside(g, 20+float32(i), 0)
		r.appear(modeWatch, x, z)
	}
	r.siege(.05)
	if r.s.Night.Until == 0 || !r.stalking() {
		t.Fatal("need an active wave")
	}
	if r.s.Spawn <= r.d.night.Stop.Call {
		t.Fatalf("yard compressed two approaches to %.2f s", r.s.Spawn)
	}
}

func TestStalkYardBreakOff(t *testing.T) {
	g, r, a, b := stalkField(t)
	g.World.Chapter = 2
	g.Put(b, 3, 0, 1.05, 0)
	hero(a).Off = true
	x, z := beside(g, 7, 0)
	e := r.appear(modeCome, x, z)
	m, d := mon(e), r.d.md(e.Type)
	m.Known, m.Prey = 3, a.ID
	if !r.stalking() || r.s.Phase != proto.PhaseStop {
		t.Fatal("need active pursuit")
	}
	swing := func() {
		t.Helper()
		m.Cool = 0
		if !r.blow(e, m, d, a, sight{}, .05) || m.Wind == 0 {
			t.Fatal("no windup")
		}
		for m.Wind > 0 {
			g.Now += .05
			r.blow(e, m, d, a, sight{}, .05)
		}
	}
	hero(a).dodging = 1
	swing()
	if hero(a).HP != 100 || m.Mode != modeCome {
		t.Fatal("miss counted as a hit")
	}
	hero(a).dodging = 0
	swing()
	if hero(a).HP >= 100 || m.Mode != modeCome {
		t.Fatal("first contact")
	}
	r.s.Night.Rest = g.Now + 10 // no new rush, do not prolong the old one either
	hero(a).grace = 0
	swing()
	if m.Mode != modeCome || m.YardContacts != 2 {
		t.Fatal("an isolated unlit target still has to get away")
	}
	hero(a).grace = 0
	swing()
	if m.Mode != modeFlee {
		t.Fatal("stayed for another swing instead of breaking off")
	}
}

func TestStalkYardScatter(t *testing.T) {
	g, r, _, _ := castForTest(t, ranger, medic)
	g.World.Mode, g.World.Chapter = 2, 2
	r.s.Phase, r.s.T = proto.PhaseStop, 650
	source := r.appear(modeCome, 32, 90.4)
	near := r.appear(modeCome, 31, 90.4)
	hidden := r.appear(modeCome, 32, 89.25)
	far := r.appear(modeCome, 18, 90.4)
	still := r.appear(modeWatch, 33, 90.4)
	if !r.hardNight() || !g.Walled(source.WX, source.WZ, hidden.WX, hidden.WZ) || g.Walled(source.WX, source.WZ, near.WX, near.WZ) {
		t.Fatal("need a clear path and a wall")
	}
	r.loseTrail(source)
	if r.s.Night.Rest < g.Now+float64(r.d.night.Pair.Recovery) {
		t.Fatal("rescue allowed a new wave before the pair recovered")
	}
	if mon(near).Mode != modeFlee {
		t.Fatal("the nearby witness waited for another swing")
	}
	if mon(hidden).Mode != modeCome || mon(far).Mode != modeCome || mon(still).Mode != modeWatch {
		t.Fatal("reaction crossed a wall or reached a bystander")
	}
	if mon(source).Mode != modeFlee || mon(source).Cool < r.d.deck.LostTrail {
		t.Fatal("a timely save should end this chase")
	}
}

func TestStalkYardLight(t *testing.T) {
	g, r, a, _ := stalkField(t)
	g.World.Chapter = 2
	x, z := beside(g, 7, 0)
	e := r.appear(modeCome, x, z)
	m, d := mon(e), r.d.md(e.Type)
	m.Known, m.Prey = 3, a.ID
	r.blow(e, m, d, a, sight{}, .05)
	if m.Wind == 0 {
		t.Fatal("no swing")
	}
	r.look(a.Entity, e.WX, e.WZ)
	r.light()
	s := r.watched(e)
	if !s.lit || m.Light.direct == 0 {
		t.Fatal("need a beam on the approaching pursuer")
	}
	for m.Wind > 0 {
		g.Now += .05
		r.blow(e, m, d, a, s, .05)
	}
	if hero(a).HP >= 100 || m.Mode != modeFlee {
		t.Fatal("stayed in the light after the hit")
	}
}

func TestStalkYardHandOff(t *testing.T) {
	g, r, a, _ := stalkField(t)
	g.World.Chapter = 2
	x, z := beside(g, 7, 0)
	e := r.appear(modeCome, x, z)
	m, d := mon(e), r.d.md(e.Type)
	x, z = beside(g, 8, 1)
	o := r.appear(modeCome, x, z)
	m.Known, m.Prey, mon(o).Prey = 3, a.ID, a.ID
	r.blow(e, m, d, a, sight{}, .05)
	if m.Wind == 0 {
		t.Fatal("no swing")
	}
	for m.Wind > 0 {
		g.Now += .05
		r.blow(e, m, d, a, sight{}, .05)
	}
	if hero(a).HP >= 100 || m.Mode != modeFlee || mon(o).Mode != modeCome {
		t.Fatal("did not yield to the other pursuer")
	}
}

func TestStalkCry(t *testing.T) {
	for _, tc := range []struct {
		ch, mode int
		lead     float32
	}{{1, 2, .3}, {1, 1, 0}, {2, 2, .3}, {2, 1, 0}, {3, 2, 0}} {
		g, r, a, _ := stalkField(t)
		g.World.Chapter, g.World.Mode = uint8(tc.ch), uint8(tc.mode)
		x, z := beside(g, 7, 0)
		e := r.appear(modeCome, x, z)
		r.look(a.Entity, x, z)
		m, d := mon(e), r.d.md(e.Type)
		m.Known = 3
		if !r.blow(e, m, d, a, sight{}, .05) || m.Wind != d.Windup+tc.lead || (e.State&monWindup) == 0 {
			t.Errorf("chapter %d mode %d warning %.2f want %.2f", tc.ch, tc.mode, m.Wind, d.Windup+tc.lead)
		}
	}
}
