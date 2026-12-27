package rules

import (
	"os"
	"path/filepath"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func TestDirectorRecovery(t *testing.T) {
	g, r := newGame(t, 11)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	r.s.Stop = 1
	r.s.Watch = 1e6
	r.s.T = r.stopDef().Quiet - 1
	r.siege(1.0 / game.Rate)
	if len(r.mons) != 0 {
		t.Fatal("ignored quiet at the tree")
	}
	r.s.T += 2
	for _, p := range g.Players {
		r.hold(p, proto.DoWork, r.tree.ID)
	}
	r.siege(1.0 / game.Rate)
	for k := 0; k < 5*game.Rate && len(r.mons) == 0; k++ {
		g.Now += 1.0 / game.Rate
		r.siege(1.0 / game.Rate)
	}
	if len(r.mons) == 0 {
		t.Fatal("nobody comes while both saw")
	}
	r.vanish(r.mons[0])
	end := g.Now + 1
	hero(a).hands, hero(b).hands = hands{}, hands{}
	g.Now = end
	hero(b).Down = 1
	r.siege(1.0 / game.Rate)
	hero(b).Down = 0
	r.siege(1.0 / game.Rate)
	if len(r.mons) != 0 || r.s.Night.Rescue <= g.Now {
		t.Fatal("no time to help a friend")
	}
	g.Now, r.s.Spawn = r.s.Night.Rescue, 0
	for k := 0; k < 5*game.Rate && len(r.mons) == 0; k++ { // a place may not be found at once
		g.Now += 1.0 / game.Rate
		r.siege(1.0 / game.Rate)
	}
	if len(r.mons) != 1 {
		t.Fatal("nobody came after the pause")
	}
	r.count.attackers = 1
	r.siege(1.0 / game.Rate)
	r.vanish(r.mons[0])
	r.count.attackers = 0
	r.siege(1.0 / game.Rate)
	if r.s.Night.Rest < g.Now+float64(r.d.night.Stop.Rest[0]) {
		t.Fatal("no silence after combat")
	}
}

func TestDirectorLastAttacker(t *testing.T) {
	g, r := newGame(t, 11)
	g.Enter("a", 0)
	g.Enter("b", 1)
	r.s.Stop, r.s.Night.Stop, r.s.T = 1, 1, 80
	r.s.Watch = 1e6
	r.s.Night.Until = 1
	r.count.attackers = 1
	g.Now = r.s.Night.Until
	const dt = 1.0 / game.Rate
	r.siege(dt)
	g.Now += float64(r.d.night.Stop.Rest[1]) + 1
	for range 5 * game.Rate {
		r.siege(dt)
		g.Now += dt
	}
	if len(r.mons) != 0 {
		t.Fatal("sent another wave while the last attacker was still circling")
	}
	r.count.attackers = 0
	r.siege(dt)
	if r.s.Night.Until != 0 || r.s.Night.Rest < g.Now+float64(r.d.night.Stop.Rest[0]) {
		t.Fatalf("no pause after last attacker: %+v", r.s.Night)
	}
	g.Now = r.s.Night.Rest
	for range 5 * game.Rate {
		r.siege(dt)
		if len(r.mons) != 0 {
			return
		}
		g.Now += dt
	}
	t.Fatal("new wave never started")
}

func TestDirectorRide(t *testing.T) {
	g, r := newGame(t, 4)
	g.Enter("a", 0)
	g.Enter("b", 1)
	rideAt(r, 10)
	r.s.Engine.S += r.d.night.Ride.Clear
	r.siege(1.0 / game.Rate)
	if r.s.Night.Rest < g.Now+float64(r.d.night.Ride.Release[0]) {
		t.Fatal("no release at departure")
	}
	l := r.ch.Ride.Jumpers
	r.s.Engine.S = l[0].S - r.d.night.Space.Ahead
	r.siege(1.0 / game.Rate)
	if r.s.Jumper != 1 || len(r.mons) > 0 {
		t.Fatal("first marker must pass quietly")
	}
	g.Now = r.s.Night.Rest
	r.siege(1.0 / game.Rate)
	if len(r.mons) > 0 {
		t.Fatal("delivered a skipped encounter late")
	}
	r.d.night.Ride.Skip = 1
	for i := 1; i < len(l) && l[i].S < r.wall(); i++ {
		r.s.Engine.S = l[i].S - r.d.night.Space.Ahead
		r.siege(1.0 / game.Rate)
	}
	if !r.s.Night.Encounter {
		t.Fatal("empty ride despite a free last marker")
	}
}

func TestDirectorPair(t *testing.T) {
	g, r := newGame(t, 5)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	hero(a).Off = false
	r.light()
	r.s.Engine.Fire = 80
	full := r.strength()
	if full != 1 {
		t.Fatal(full)
	}
	hero(a).Off = true
	r.light()
	if r.strength() >= full {
		t.Fatal("dark")
	}
	hero(a).Off = false
	r.light()
	hero(b).HP = 1
	if r.strength() >= full {
		t.Fatal("hurt")
	}
	hero(b).HP = r.d.Hero.HP
	r.s.Engine.Fire = 0
	if r.strength() >= full {
		t.Fatal("cold")
	}
	r.s.Engine.Fire = 80
	g.Put(b, 0, a.WX+30, 0, a.WZ)
	if r.strength() >= full {
		t.Fatal("split")
	}
}

func TestDirectorRepeat(t *testing.T) {
	trace := func(seed int64) (res [12]float64) {
		g, r := newGame(t, seed)
		g.Enter("a", 0)
		g.Enter("b", 1)
		r.s.Stop = 1
		for i := 0; i < len(res); i += 3 {
			r.s.T = 70
			r.s.Watch, r.s.Spawn = 1e6, 0
			r.siege(1.0 / game.Rate)
			if len(r.mons) != 1 {
				t.Fatal("missing visitor")
			}
			e := r.mons[0]
			res[i], res[i+1], res[i+2] = float64(e.X), float64(e.Z), float64(r.s.Spawn)
			r.vanish(e)
		}
		return
	}
	if a := trace(47); a != trace(47) || a == trace(48) {
		t.Fatal("check seed reproducibility and variety")
	}
}

func TestDirectorCast(t *testing.T) {
	g, r := newGame(t, 7)
	first := r.d.tMonster
	// The second row is a stand-in. Only exercise selection, never its AI.
	r.d.night.Cast = []role{{typ: first, Watch: 1, blocked: []uint16{first + 1}}, {typ: first + 1, Stop: 1, Limit: 1}}
	if r.chooseRole(modeCome) != 0 {
		t.Fatal("chapter gate")
	}
	r.d.md(first + 1).Chapter = g.World.Chapter
	if r.chooseRole(modeCome) != first+1 {
		t.Fatal("wrong role")
	}
	e := r.appear(modeCome, 10, 10)
	e.Type = first + 1
	if r.chooseRole(modeWatch) != 0 || r.chooseRole(modeCome) != 0 {
		t.Fatal("exclusion or limit ignored")
	}
	r.become(e, modeFlee)
	if r.chooseRole(modeWatch) != first {
		t.Fatal("departed monster still blocks encounter")
	}
}

func TestDirectorTick(t *testing.T) {
	g, r := newGame(t, 4)
	g.Enter("a", 0)
	g.Enter("b", 1)
	r.s.Stop = 1
	r.s.Watch = 1e6
	if n := testing.AllocsPerRun(1000, func() { r.siege(1.0 / game.Rate); _ = r.danger() }); n != 0 {
		t.Fatalf("%.1f allocs/tick", n)
	}
}

func TestDirectorScene(t *testing.T) {
	g, r := newGame(t, 22)
	g.Enter("a", 0)
	r.ch.NightQuiet = []quietSpan{{"start:scene", "done:scene"}}
	r.s.Fired["start:scene"] = true
	r.s.Stop, r.s.T, r.s.Calls = 1, 300, 1
	r.siege(1.0 / game.Rate)
	if len(r.mons) != 0 || !r.hush() {
		t.Fatal("whistle overrode the scene")
	}
	rideAt(r, 10)
	r.s.Engine.S = r.ch.Ride.Jumpers[0].S
	r.siege(1.0 / game.Rate)
	if r.s.Jumper != 1 || len(r.mons) > 0 {
		t.Fatal("silent stretch left a queued encounter")
	}
	r.s.Fired["done:scene"] = true
	if r.hush() {
		t.Fatal("silence did not end")
	}
}

func TestDirectorScriptAndLimit(t *testing.T) {
	g, r := newGame(t, 1)
	p := g.Enter("a", 0)
	c := &r.d.night.Cast[0]
	c.Limit, c.blocked = 1, []uint16{c.typ + 1}
	guest := g.Spawn(proto.KindMonster, c.typ+1, 0, 0)
	guest.Data = "chapter"
	if r.chooseRole(modeCome) != 0 || guest.Data != "chapter" {
		t.Fatal("ignored or changed a guest owned by a chapter")
	}
	g.Remove(guest)
	e := r.appear(modeWatch, p.WX+30, p.WZ)
	if r.chooseRole(modeWatch) != 0 || r.chooseRole(modeCome) != c.typ {
		t.Fatal("watcher should be callable without adding another")
	}
	if !r.callFromWood(c.typ) || len(r.mons) != 1 || mon(e).Mode != modeCome {
		t.Fatal("watcher not called")
	}
	if n := testing.AllocsPerRun(100, func() { _ = r.chooseRole(modeCome) }); n != 0 {
		t.Fatalf("%.1f allocs/selection", n)
	}
}

func TestDirectorFalseStart(t *testing.T) {
	g, r := newGame(t, 12)
	g.Enter("a", 0)
	r.s.Calls, r.s.Spawn = 1, 5
	r.s.Night.Until = g.Now + 12
	r.siege(1.0 / game.Rate)
	end := r.s.Night.Until
	r.s.Phase = proto.PhaseDepart
	r.s.Engine.S += .1
	r.siege(1.0 / game.Rate)
	r.halt()
	r.siege(1.0 / game.Rate)
	if a := r.s.Night; a.Rest != 0 || a.Until != end || r.s.Calls != 1 {
		t.Fatalf("false start erased whistle or wave: %+v calls %d", a, r.s.Calls)
	}
	rideAt(r, 10)
	r.s.Engine.S += r.d.night.Ride.Clear + 1
	r.siege(1.0 / game.Rate)
	if r.s.Night.Rest <= g.Now || r.s.Calls != 0 {
		t.Fatalf("no release on real departure: %+v", r.s.Night)
	}
}

func TestDirectorLoadDuringWave(t *testing.T) {
	for _, ride := range []bool{false, true} {
		g, r := newGame(t, 11)
		g.Enter("a", 0)
		g.Enter("b", 1)
		// Align the cars with the chapter start even on the fallback track.
		if err := g.Advance(); err != nil {
			t.Fatal(err)
		}
		if ride {
			rideAt(r, 10)
			r.s.Night.Riding = true
		} else {
			r.s.Stop, r.s.Night.Stop, r.s.T = 1, 1, 65
		}
		r.s.Night.Contact, r.s.Night.Until = true, g.Now+16
		r.s.Spawn, r.s.Watch = 10, .01
		step, _, _ := r.siegeNow()
		x, z := r.beside(r.s.Engine.S, 25)
		for range step.Watchers {
			r.appear(modeWatch, x, z)
		}
		r.appear(modeCome, x, z)
		r.monsters(1.0 / game.Rate)
		if r.count.attackers != 1 {
			t.Fatalf("ride=%t: expected one attacker before saving, got %+v", ride, r.count)
		}
		raw, err := g.Snapshot()
		if err != nil {
			t.Fatal(err)
		}
		path := filepath.Join(t.TempDir(), "night.json")
		if err := os.WriteFile(path, raw, 0600); err != nil {
			t.Fatal(err)
		}
		r2 := New()
		g2, err := game.New(os.DirFS("../../.."), r2, 11, path)
		if err != nil {
			t.Fatal(err)
		}
		for _, p := range g2.Players {
			p.Online = true
			r2.Join(p, false)
		}
		for i := range 5 {
			if err := g.Advance(); err != nil {
				t.Fatal(err)
			}
			if err := g2.Advance(); err != nil {
				t.Fatal(err)
			}
			if r.s.Night != r2.s.Night || r.count != r2.count || !r2.s.Night.Contact {
				t.Fatalf("ride=%t tick=%d, original %+v %+v, loaded %+v %+v", ride, i, r.s.Night, r.count, r2.s.Night, r2.count)
			}
		}
	}
}
