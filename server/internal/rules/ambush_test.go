package rules

import (
	"os"
	"path/filepath"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func lampParty(t *testing.T, mode uint8) *ch3 {
	t.Helper()
	x, _ := newTunnel(t, 17, 2, 0, "")
	c := x.r.play.(*ch3)
	x.g.World.Mode = mode
	x.r.s.Stop, x.r.s.Phase = 1, proto.PhaseStop
	x.r.s.Engine.S = x.r.ch.Track.Stops[1].S
	a, b := x.g.Players[0], x.g.Players[1]
	a.Who, b.Who = ranger, medic
	px, pz, _, _ := x.r.spotOf(c.d.Lamp.Point)
	for i, p := range x.g.Players {
		x.g.Put(p, 0, px+float32(i+1), 0, pz)
		p.Yaw = -1.5
	}
	put(a.Self.Slots, c.item, 1, 1)
	return c
}

func TestAmbushGallery(t *testing.T) {
	c := lampParty(t, 2)
	r := c.r
	c.lamp()
	r.g.Now += 2
	c.lamp()
	if len(r.mons) != 2 {
		t.Fatalf("expected both approaches before the return, got %d", len(r.mons))
	}
	a, b := r.mons[0], r.mons[1]
	_, z, _, _ := r.spotOf(c.d.Lamp.Point)
	if (a.WZ-z)*(b.WZ-z) >= 0 {
		t.Fatal("both came down the same gallery")
	}
	for _, e := range r.mons {
		if mon(e).Mode != modeCome || !r.g.Walkable(e.WX, e.WZ) || !r.unseen(e.WX, e.WZ) || between(e, r.nearest(e, false).Entity) < r.d.Passenger.Shy {
			t.Fatal("unsafe entrance")
		}
	}
	r.g.Now += 20
	c.lamp()
	if len(r.mons) != 2 {
		t.Fatal("duplicated group")
	}
}

func TestAmbushRespite(t *testing.T) {
	for _, protect := range []func(*Rules){
		func(r *Rules) { r.s.Night.Rest = r.g.Now + 10 },
		func(r *Rules) { r.s.Night.Rescue = r.g.Now + 10 },
		func(r *Rules) { hero(r.g.Players[1]).Down = 1 },
		func(r *Rules) { r.g.Players[0].Paused = true },
	} {
		c := lampParty(t, 2)
		protect(c.r)
		c.lamp()
		if len(c.r.mons) != 0 {
			t.Error("approach during respite")
		}
	}
}

func TestAmbushOldTiming(t *testing.T) {
	var next float32
	for i, mode := range []uint8{0, 1, 2} {
		c := lampParty(t, mode)
		if i == 2 {
			c.r.g.Players[1].Who = 0
		}
		c.lamp()
		c.r.g.Now += c.d.Lamp.After - 0.1
		c.lamp()
		if len(c.r.mons) != 1 {
			t.Fatal("changed the original interval")
		}
		c.r.g.Now += 0.2
		c.lamp()
		if len(c.r.mons) != 2 {
			t.Fatal("lost original second approach")
		}
		v := c.r.g.Rand.Float32()
		if i != 0 && v != next {
			t.Fatal("changed random stream")
		}
		next = v
	}
}

func TestAmbushBooth(t *testing.T) {
	for _, mode := range []uint8{1, 2} {
		x := newTrip(t, 1, 2, "")
		r, g := x.r, x.g
		g.World.Mode = mode
		g.Players[0].Who, g.Players[1].Who = ranger, medic
		x.c.stand("booth")
		x.c.s.Stage, x.c.s.Wait = stageBooth, false
		r.s.T = 20
		r.s.Watch = 100
		g.Put(g.Players[0], 0, x.c.stoveX, 0, x.c.stoveZ)
		e := r.appear(modeWatch, x.c.stoveX-r.d.Passenger.Shy-1, x.c.stoveZ)
		const dt = 1.0 / game.Rate
		r.siege(dt)
		if mon(e).Mode != modeWatch {
			t.Fatal("before fuel")
		}
		x.c.s.Fed = true
		r.siege(dt)
		if mon(e).Mode != modeWatch || r.s.T != 20 {
			t.Fatal("rushed before the introductory scene finished")
		}
		r.s.Fired["after:booth"] = true
		r.s.Night.Rest = g.Now + 3
		r.siege(dt)
		if mon(e).Mode != modeWatch || r.s.T != 20 {
			t.Fatal("during rest")
		}
		g.Now += 4
		r.siege(dt)
		if (mon(e).Mode == modeCome) != (mode == 2) {
			t.Fatalf("mode %d after fuel, watcher state %d", mode, mon(e).Mode)
		}
		x.c.s.Stage = stageLeft
		r.s.Spawn = 0
		r.siege(dt)
		if len(r.mons) != 1 {
			t.Fatal("another visit after departure")
		}
	}
}

func TestAmbushTunnel(t *testing.T) {
	for _, tc := range []struct {
		name string
		mode uint8
		want bool
	}{
		{"clear", 2, true}, {"calm", 1, false}, {"missing", 2, false}, {"rest", 2, false}, {"radio", 2, false}, {"returned", 2, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			x, _ := newTunnel(t, 17, 2, 0, "")
			g, r := x.g, x.r
			g.World.Mode = tc.mode
			a, b := g.Players[0], g.Players[1]
			a.Who, b.Who = ranger, medic
			rideAt(r, 10)
			r.s.Night.Riding = true
			switch tc.name {
			case "missing":
				b.Who = 0
			case "rest":
				r.s.Night.Rest = g.Now + 10
			case "radio":
				r.s.Air.Free = g.Now + 10
			case "returned":
				hero(b).back = 2
			}
			for r.s.Engine.S = 300; r.s.Engine.S < r.wall(); r.s.Engine.S++ {
				r.passing()
			}
			if r.s.Night.Encounter != tc.want || len(r.mons) > 2 || !tc.want && len(r.mons) > 0 {
				t.Fatalf("encounter=%v crowd=%d", r.s.Night.Encounter, len(r.mons))
			}
		})
	}
}

func TestAmbushGalleryWaitsForCover(t *testing.T) {
	c := lampParty(t, 2)
	r := c.r
	x, z, _, _ := r.spotOf(c.d.Lamp.Guests[0])
	p := r.g.Players[0]
	r.look(p.Entity, x, z)
	c.lamp()
	if len(r.mons) != 0 || len(c.guests) != 2 {
		t.Fatalf("watched entrance: %d present, %d still waiting", len(r.mons), len(c.guests))
	}
	p.Yaw = -1.5
	r.g.Now += c.d.Lamp.Ambush.Gap
	c.lamp()
	if len(r.mons) != 1 || len(c.guests) != 1 {
		t.Fatal("missed the next opening")
	}
	c.s.Lit = true
	r.g.Now += 5
	c.lamp()
	if len(r.mons) != 1 {
		t.Fatal("late approach during the scene")
	}
}

func TestAmbushGalleryDirection(t *testing.T) {
	c := lampParty(t, 2)
	r := c.r
	a, b := r.g.Players[0], r.g.Players[1]
	c.lamp()
	r.g.Now += c.d.Lamp.Ambush.Gap
	c.lamp()
	if len(r.mons) != 2 {
		t.Fatalf("want two approaches, got %d", len(r.mons))
	}
	first, second := r.mons[0].ID, r.mons[1].ID
	if hero(b).signBy != first || hero(a).signBy != second {
		t.Fatalf("both entrances need a directional cue: got %d and %d, want %d and %d", hero(b).signBy, hero(a).signBy, first, second)
	}
}

func TestAmbushGalleryApart(t *testing.T) {
	c := lampParty(t, 2)
	r := c.r
	a, b := r.g.Players[0], r.g.Players[1]
	c.lamp()
	r.g.Put(a, 0, a.WX-r.d.roster.ComboRadius-1, 0, a.WZ)
	a.Yaw = -1.5
	r.g.Now += c.d.Lamp.Ambush.Gap
	c.lamp()
	if len(r.mons) != 2 || hero(a).signBy != 0 || hero(b).signBy != r.mons[1].ID {
		t.Fatalf("send directions to the nearby player when apart: %d and %d", hero(a).signBy, hero(b).signBy)
	}
}

func TestAmbushGalleryBreaksOff(t *testing.T) {
	c := lampParty(t, 2)
	r := c.r
	c.lamp()
	e := r.mons[0]
	other := r.appear(modeCome, e.WX+3, e.WZ)
	mon(e).T, mon(other).T = 30, 30
	mon(e).Wind = 0.3
	c.lamp()
	if mon(e).Mode != modeCome {
		t.Fatal("canceled a swing in progress")
	}
	mon(e).Wind = 0
	c.lamp()
	if mon(e).Mode != modeFlee || mon(other).Mode != modeCome {
		t.Fatalf("the gallery chase must end independently: %d and %d", mon(e).Mode, mon(other).Mode)
	}
}

func TestAmbushGalleryChaseSave(t *testing.T) {
	c := lampParty(t, 2)
	c.lamp()
	c.r.g.Now += c.d.Lamp.Ambush.Gap
	c.lamp()
	b, err := c.r.g.Snapshot()
	if err != nil {
		t.Fatal(err)
	}
	file := filepath.Join(t.TempDir(), "save.json")
	if err := os.WriteFile(file, b, 0o600); err != nil {
		t.Fatal(err)
	}
	x, _ := newTunnel(t, 17, 2, 0, file)
	if len(x.r.mons) != 2 {
		t.Fatalf("loaded %d guests", len(x.r.mons))
	}
	for _, e := range x.r.mons {
		mon(e).T = c.d.Lamp.Ambush.Chase
	}
	x.r.play.(*ch3).lamp()
	for _, e := range x.r.mons {
		if mon(e).Mode != modeFlee {
			t.Fatal("lost the end of the chase across a save")
		}
	}
}
