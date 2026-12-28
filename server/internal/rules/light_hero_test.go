package rules

import (
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Confirm the choice so an actual save keeps both identities.
func chooseLightPair(g *game.Game, a, b *game.Player, other uint8) {
	a.Who, b.Who = signal, other
	g.Do(a, &proto.Act{Do: proto.DoChoose, Item: 3})
}

func lightPair(t *testing.T, other uint8, reverse bool) (*Rules, *game.Player, *game.Player, *game.Entity) {
	t.Helper()
	g, r, a, e, _ := car(t, 1, 0)
	b := g.Players[1]
	if reverse {
		a, b = b, a
	}
	chooseLightPair(g, a, b, other)
	g.Put(a, 2, 0, e.Y, -2)
	g.Put(b, 2, 0, e.Y, 0)
	hero(a).Off, hero(b).Off = false, true
	r.look(a.Entity, e.WX, e.WZ)
	r.look(b.Entity, e.WX, e.WZ)
	d := r.d.roster.pair(a.Who, b.Who)
	r.s.Skills.Pair, r.s.Skills.Until = d.ID, g.Now+float64(d.Duration)
	r.skill(a).Active = g.Now + float64(r.d.roster.person(signal).Duration)
	r.light()
	return r, a, b, e
}

func reloadLight(t *testing.T, r *Rules, e *game.Entity) (*Rules, *game.Entity) {
	t.Helper()
	g, loaded := roadGame(t, false, keepSave(t, r.g))
	g.Enter("a", 0)
	g.Enter("b", 1)
	loaded.light()
	if g.Get(e.ID) == nil {
		t.Fatal("missing attacker")
	}
	return loaded, g.Get(e.ID)
}

// Both ways of giving ground take the same amount of light per tick.
func checkLightRate(t *testing.T, r *Rules, e *game.Entity, want float32) {
	t.Helper()
	m, d := mon(e), r.d.md(e.Type)
	s := r.watched(e)
	r.s.Engine.V, m.Out = 10, 0
	r.driven(e, m, d, s, 0.1)
	if abs32(m.Out-0.1*want) > 0.0001 {
		t.Errorf("on the way got %g, want rate %g", m.Out, want)
	}
	r.s.Engine.V, m.Beam = 0, 0
	r.fear(e, m, s, 0.1)
	if abs32(m.Beam-0.1*want*d.Fear) > 0.0001 {
		t.Errorf("at rest got %g, want rate %g", m.Beam, want)
	}
}

func TestHeroLightDynamo(t *testing.T) {
	for _, reverse := range []bool{false, true} {
		r, a, b, e := lightPair(t, ranger, reverse)
		a.Yaw += 0.42
		r.light()
		if !r.watched(e).lit {
			t.Error("outside normal cone, inside dynamo")
		}
		r.look(a.Entity, e.WX, e.WZ)
		hero(b).Off = false // closer, but does not hide or multiply the stronger beam
		r.light()
		checkLightRate(t, r, e, 2)
		r.g.Now = r.skill(a).Active
		r.light()
		checkLightRate(t, r, e, 1.25)
		a.Yaw += 0.42
		r.light()
		checkLightRate(t, r, e, 1)
		hero(b).Off = true
		r.light()
		if r.watched(e).lit {
			t.Error("wide cone after expiry")
		}
	}
}

func TestHeroLightSaloon(t *testing.T) {
	for _, reverse := range []bool{false, true} {
		r, a, b, e := lightPair(t, attendant, reverse)
		hero(a).Off = true
		r.g.Put(a, 3, 0, e.Y, 0)
		for _, o := range r.fix[2] {
			if o.Type == r.d.lamp {
				o.State |= buildOn
			}
		}
		r.light()
		if !r.watched(e).lit || e.Fx != 113 {
			t.Error("the friend's car is dark")
		}
		checkLightRate(t, r, e, 1)
		r, e = reloadLight(t, r, e)
		if !r.watched(e).lit || e.Fx != 113 {
			t.Error("the lit car did not come back")
		}
		b = r.playerOf(r.g.Get(b.ID))
		r.g.Put(b, 3, 0, e.Y, 0)
		r.light()
		if r.watched(e).lit || e.Fx != 0 {
			t.Error("empty car still lit")
		}
		r.g.Put(b, 2, 0, e.Y, 0)
		for _, o := range r.fix[2] {
			if o.Type == r.d.lamp {
				o.State &^= buildOn
			}
		}
		r.light()
		if r.watched(e).lit {
			t.Error("lamps off")
		}
	}
}

func TestHeroLightNear(t *testing.T) {
	for _, reverse := range []bool{false, true} {
		r, a, b, e := lightPair(t, attendant, reverse)
		p := b
		if reverse {
			p = a
		}
		hero(a).Off = true
		hero(p).Off = false
		g := r.g
		g.Put(p, 0, 22, 0, 92)
		g.SetFrame(e, 0, 22, 0, 90)
		r.become(e, modeCome)
		away(r, p, e)
		r.light()
		if !r.watched(e).lit || e.Fx != 113 {
			t.Error("no light behind the holder")
		}
		g.SetFrame(e, 0, 22, 0, 87.9)
		if r.watched(e).lit || e.Fx != 0 {
			t.Error("past the radius")
		}
		g.SetFrame(e, 0, 22, 0, 90)
		hero(p).Off = true
		r.light()
		if r.watched(e).lit {
			t.Error("flashlight off")
		}
		g.Put(p, 0, 32, 0, 90.4)
		g.SetFrame(e, 0, 32, 0, 89.25)
		hero(p).Off = false
		r.look(p.Entity, e.WX, e.WZ)
		r.light()
		if r.watched(e).lit {
			t.Error("through the hut")
		}
	}
}

func TestHeroLightLinger(t *testing.T) {
	for _, reverse := range []bool{false, true} {
		r, a, b, e := lightPair(t, traveller, reverse)
		if reverse {
			hero(a).Off, hero(b).Off = true, false
			r.light()
		}
		if !r.watched(e).lit || e.Fx == 114 {
			t.Fatal("expected a direct beam")
		}
		away(r, a, e)
		away(r, b, e)
		r.g.Now += 0.5
		r, e = reloadLight(t, r, e)
		if s := r.watched(e); !s.lit || s.eyes != 0 || e.Fx != 114 {
			t.Errorf("after loading: light %v, eyes %d, fx %d", s.lit, s.eyes, e.Fx)
		}
		checkLightRate(t, r, e, 1)
		e.Fx = 108
		r.g.Now += 0.71
		if r.watched(e).lit || e.Fx != 108 {
			t.Error("renewed itself or cleared another effect")
		}
	}
}

func TestHeroLightFlash(t *testing.T) {
	for _, reverse := range []bool{false, true} {
		r, a, b, e := lightPair(t, stoker, reverse)
		if reverse {
			hero(a).Off, hero(b).Off = true, false
			r.light()
			a, b = b, a
		}
		m := mon(e)
		m.Wind, m.Back, e.Fx = 0.3, true, 28
		r.flashPair(a, b)
		if m.Stun != r.duo(3).Duration || m.Wind != 0 || m.Back || e.Fx == 28 {
			t.Errorf("flash: stun %g, wind %g, back %v, fx %d", m.Stun, m.Wind, m.Back, e.Fx)
		}
		r, e = reloadLight(t, r, e)
		x, z := e.X, e.Z
		for range game.Rate * 2 {
			r.g.Now += 0.05
			r.light()
			r.monsters(0.05)
		}
		if mon(e).Stun <= 0 || mon(e).Back || x != e.X || z != e.Z {
			t.Error("continuous light interrupted the flash")
		}
	}
}

func TestHeroLightFlashLimits(t *testing.T) {
	r, a, b, e := lightPair(t, stoker, false)
	g := r.g
	try := func(hit bool) {
		t.Helper()
		r.look(a.Entity, e.WX, e.WZ)
		r.light()
		r.flashPair(b, a)
		if (mon(e).Stun > 0) != hit {
			t.Errorf("mode %d at %.2f m: stun %g", mon(e).Mode, between(a.Entity, e), mon(e).Stun)
		}
	}
	g.Put(a, 2, 0, e.Y, -4.7)
	g.SetFrame(e, 2, 0, e.Y, 4.7)
	for _, o := range r.doors {
		o.State |= buildOpen
	}
	try(false)
	g.SetFrame(e, 2, 0, e.Y, 4.2)
	try(true)
	mon(e).Stun = 0
	for _, o := range r.doors {
		o.State &^= buildOpen | buildBroken
	}
	g.SetFrame(e, 2, 0, e.Y, -4.1)
	try(false)
	g.Put(a, 0, 32, 0, 90.4)
	g.SetFrame(e, 0, 32, 0, 89.25)
	r.become(e, modeCome)
	try(false)
	g.Put(a, 0, 22, 0, 92)
	g.SetFrame(e, 0, 22, 0, 90)
	for _, mode := range []int{modeWatch, modeQueue, modeJump, modeFlee, modeFade} {
		r.become(e, mode)
		try(false)
	}
	r.become(e, modeDrag)
	mon(e).Prey, hero(b).Held = b.ID, true
	try(true)
	if hero(b).Held || mon(e).Mode != modeCome {
		t.Error("still dragging")
	}
	k := lightWindow(t, r)
	w := &r.entries[k]
	g.Put(a, w.frame, 0, 1.05, w.z)
	r.grab(e, mon(e), k)
	mon(e).Stun = 0
	w.win.State |= buildBoarded
	try(false)
	w.win.State &^= buildBoarded
	try(true)
	if e.Frame != 0 {
		t.Error("still hanging")
	}
}

func TestHeroLightSavedCone(t *testing.T) {
	r, a, _, e := lightPair(t, ranger, false)
	a.Yaw += 0.42
	r, e = reloadLight(t, r, e)
	if !r.watched(e).lit {
		t.Error("active cone did not survive load")
	}
	checkLightRate(t, r, e, 2)
}

func TestHeroLightLingerEndsWithPair(t *testing.T) {
	r, a, _, e := lightPair(t, traveller, false)
	r.g.Now = r.s.Skills.Until - 0.1
	r.light()
	if !r.watched(e).lit {
		t.Fatal("no direct light")
	}
	away(r, a, e)
	r.light()
	if !r.watched(e).lit || e.Fx != 114 {
		t.Error("no afterglow")
	}
	r.g.Now = r.s.Skills.Until
	if r.watched(e).lit || e.Fx != 0 {
		t.Error("still glowing after the pair ended")
	}
}

func TestHeroLightMoving(t *testing.T) {
	for _, active := range []bool{false, true} {
		g, r, a, e, run := car(t, 1, 10)
		b := g.Players[1]
		chooseLightPair(g, a, b, ranger)
		h := r.d.roster.person(signal)
		scale := h.BeamScale
		if active {
			scale = h.BoostScale
			r.skill(a).Active = g.Now + float64(h.Duration)
		}
		if !run(true, r.d.Passenger.Eject.Hold/scale-0.2) || run(true, 0.9) {
			t.Errorf("rate %g, still in frame %d, exposure %g", scale, e.Frame, mon(e).Out)
		}
	}
}

func lightWindow(t *testing.T, r *Rules) int {
	t.Helper()
	r.ways()
	for k, entry := range r.entries {
		if entry.win != nil {
			return k
		}
	}
	t.Fatal("no windows")
	return -1
}

func TestHeroLightBoardedFromOutside(t *testing.T) {
	r, a, _, e := lightPair(t, ranger, false)
	k := lightWindow(t, r)
	w := r.entries[k].win
	r.g.SetFrame(e, w.Frame, 0, 1.05, w.Z)
	x, _, z := r.g.WorldOf(w.Frame, w.X*2, 0, w.Z)
	r.g.Put(a, 0, x, 0, z)
	r.look(a.Entity, e.WX, e.WZ)
	r.light()
	if !r.watched(e).lit {
		t.Error("clear window stopped light")
	}
	w.State |= buildBoarded
	if r.watched(e).lit {
		t.Error("light came in through boards")
	}
}
