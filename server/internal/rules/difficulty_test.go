package rules

import (
	"os"
	"path/filepath"
	"testing"

	"karpaty/internal/game"
)

func TestDifficultyCadence(t *testing.T) {
	wave := func(mode uint8, solo bool) (float32, float32) {
		g, r := newGame(t, 47)
		a, b := g.Enter("a", 0), g.Enter("b", 1)
		if mode != 0 {
			a.Who, b.Who = ranger, medic
		}
		g.World.Mode, b.Online = mode, !solo
		r.s.Stop, r.s.T, r.s.Watch = 1, 70, 1e6
		r.d.night.Hard.Cadence = 0.8
		r.siege(1.0 / game.Rate)
		if len(r.mons) != 1 {
			t.Fatal("missing approach")
		}
		return r.s.Spawn, g.Rand.Float32()
	}
	old, next := wave(0, false)
	if calm, v := wave(1, false); calm != old || v != next {
		t.Fatal("changed normal cadence or random stream")
	}
	if hard, v := wave(2, false); hard != old*0.8 || v != next {
		t.Fatalf("ordinary %v, hard %v, next random %v vs %v", old, hard, next, v)
	}
	lone, _ := wave(0, true)
	if solo, _ := wave(2, true); solo != lone {
		t.Fatalf("alone %v vs %v", solo, lone)
	}
}

func TestDifficultyRide(t *testing.T) {
	for _, mode := range []uint8{0, 1, 2} {
		g, r := newGame(t, 4)
		g.Enter("a", 0)
		g.Enter("b", 1)
		g.World.Mode = mode
		rideAt(r, 10)
		r.d.night.Ride.Skip = 1
		r.d.night.Hard.Skip = 0
		r.s.Engine.S = r.ch.Ride.Jumpers[0].S - r.d.night.Space.Ahead
		r.passing()
		if r.s.Night.Encounter != (mode == 2) {
			t.Errorf("mode %d, encounter %t", mode, r.s.Night.Encounter)
		}
	}
}

func TestDifficultyDamage(t *testing.T) {
	g, r, _, b := field(t, 3)
	r.d.night.Hard.Damage = 1.2
	if r.nightDamage() != 1 {
		t.Fatal("legacy damage")
	}
	g.World.Mode = 2
	if r.nightDamage() != 1.2 {
		t.Fatal("missing damage multiplier")
	}
	hero(b).Down = 1
	if r.nightDamage() != 1 {
		t.Fatal("extra damage during rescue")
	}
	hero(b).Down, b.Online = 0, false
	if r.nightDamage() != 1 {
		t.Fatal("extra damage after disconnect")
	}
}

func difficultyField(t *testing.T) (*Rules, *game.Entity, *game.Player, *game.Player) {
	g, r, a, b := field(t, 3)
	g.World.Mode, a.Who, b.Who = 2, ranger, medic
	r.d.night.Hard.CoverChance = 1
	hero(a).Off, hero(b).Off = false, true
	g.Put(b, 0, a.WX, 0, a.WZ)
	e := r.appear(modeCome, a.WX+2, a.WZ)
	r.look(a.Entity, e.WX, e.WZ)
	r.look(b.Entity, e.WX, e.WZ)
	r.light()
	return r, e, a, b
}

func TestDifficultyCover(t *testing.T) {
	r, e, a, b := difficultyField(t)
	const dt = 1.0 / game.Rate
	x, z := e.WX, e.WZ
	r.monsters(dt)
	if e.Fx != 28 || !r.s.Fired["hint.night_cover"] || e.WX != x || e.WZ != z {
		t.Fatalf("no pause under a single beam, Fx %d", e.Fx)
	}
	hero(b).Off = false
	r.light()
	r.monsters(dt)
	if e.Fx == 28 {
		t.Fatal("two beams did not break cover")
	}
	hero(a).Off = true
	r.light()
	r.monsters(dt)
	if e.Fx == 28 {
		t.Fatal("second use")
	}
}

func TestDifficultyCoverSave(t *testing.T) {
	r, e, _, _ := difficultyField(t)
	const dt = 1.0 / game.Rate
	r.monsters(dt)
	until := mon(e).Cover.Until
	if until <= r.g.Now {
		t.Fatal("no active cover")
	}
	raw, err := r.g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "save.json")
	if err = os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	r = New()
	g, err := game.New(os.DirFS("../../.."), r, 3, path)
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range g.Players {
		p.Online = true
		r.Join(p, false)
	}
	e = g.Get(e.ID)
	if e == nil || g.World.Mode != 2 || !r.s.Fired["hint.night_cover"] {
		t.Fatal("missing saved state")
	}
	r.light()
	r.g.Now = until - 0.1
	before := r.sent
	r.monsters(dt)
	if e.Fx != 28 || mon(e).Cover.Until != until || r.sent != before {
		t.Fatal("lost, renewed or announced cover on reload")
	}
	r.g.Now = until
	r.monsters(dt)
	if e.Fx != 0 {
		t.Fatal("expired cover")
	}
	r.monsters(dt)
	if e.Fx != 0 {
		t.Fatal("renewed cover")
	}
}

func TestDifficultyCoverCounters(t *testing.T) {
	for _, counter := range []string{"dynamo", "effect", "cleared", "down", "rescue", "wind", "stun", "leave"} {
		t.Run(counter, func(t *testing.T) {
			r, e, a, b := difficultyField(t)
			const dt = 1.0 / game.Rate
			r.monsters(dt)
			if e.Fx != 28 {
				t.Fatal("no active cover")
			}
			var want uint8
			switch counter {
			case "dynamo":
				a.Who = signal
				r.skill(a).Active = r.g.Now + 1
			case "effect":
				e.Fx, want = 108, 108
			case "cleared":
				e.Fx = 0
			case "down":
				hero(b).Down = 1
			case "rescue":
				r.s.Night.Rescue = r.g.Now + 1
			case "wind":
				mon(e).Wind = 1
			case "stun":
				mon(e).Stun = 1
			case "leave":
				b.Online = false
			}
			r.cover(e, mon(e), r.watched(e), dt)
			if e.Fx != want || mon(e).Cover.Until != 0 {
				t.Fatalf("counter failed, Fx %d", e.Fx)
			}
		})
	}
}

func TestDifficultyNoCover(t *testing.T) {
	r, e, _, b := difficultyField(t)
	const dt = 1.0 / game.Rate
	m := mon(e)
	check := func() {
		t.Helper()
		r.cover(e, m, r.watched(e), dt)
		if e.Fx != 0 || m.Cover.Tried {
			t.Fatal("ineligible cover or extra random draw")
		}
	}
	for _, mode := range []uint8{0, 1} {
		r.g.World.Mode = mode
		check()
	}
	r.g.World.Mode = 2
	for _, mode := range []int{modeWatch, modeQueue, modeDrag, modeHang, modeJump, modeIn, modeRoof, modeFlee} {
		m.Mode = mode
		check()
	}
	m.Mode, m.Wind = modeCome, 1
	check()
	m.Wind, hero(b).Down = 0, 1
	check()
	hero(b).Down = 0
	r.d.night.Hard.CoverChance = 0
	r.cover(e, m, r.watched(e), dt)
	r.d.night.Hard.CoverChance = 1
	r.cover(e, m, r.watched(e), dt)
	if !m.Cover.Tried || e.Fx != 0 {
		t.Fatal("rerolled cover")
	}
}

// At arm's length both can look at it, but a boarded window still blocks the beam.
func TestDifficultyBlockedBeam(t *testing.T) {
	r, e, a, b := difficultyField(t)
	for _, w := range r.wins {
		if w.Frame != 2 {
			continue
		}
		g := r.g
		x, _, z := g.WorldOf(w.Frame, w.X*1.5, 0, w.Z)
		g.SetFrame(e, 0, x, 0, z)
		x, _, z = g.WorldOf(w.Frame, w.X*3, 0, w.Z)
		g.Put(a, 0, x, 0, z)
		g.Put(b, w.Frame, w.X*0.75, 1.05, w.Z)
		hero(b).Off = false
		r.look(a.Entity, e.WX, e.WZ)
		r.look(b.Entity, e.WX, e.WZ)
		r.light()
		w.State |= buildBoarded
		r.monsters(1.0 / game.Rate)
		if mon(e).Light.direct != 1 || e.Fx != 28 {
			t.Fatalf("boards: direct %b, Fx %d", mon(e).Light.direct, e.Fx)
		}
		w.State &^= buildBoarded
		r.monsters(1.0 / game.Rate)
		if mon(e).Light.direct != 3 || e.Fx == 28 {
			t.Fatal("second beam failed to break cover through a clear window")
		}
		return
	}
	t.Fatal("missing window")
}
