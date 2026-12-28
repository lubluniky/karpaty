package rules

import (
	"fmt"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func careGame(t *testing.T, a, b uint8) (*Rules, *game.Player, *game.Player) {
	t.Helper()
	g, r := newGame(t, 31)
	p, q := g.Enter("a", 0), g.Enter("b", 1)
	p.Who, q.Who = a, b
	g.Put(p, 2, 0, r.d.train.Frames[1].Floor, 0)
	g.Put(q, 2, 0, p.Y, 1)
	return r, p, q
}

func careLink(r *Rules, a, b *game.Player) {
	d := r.d.roster.pair(a.Who, b.Who)
	r.s.Skills.Pair, r.s.Skills.Until = d.ID, r.g.Now+float64(d.Duration)
	r.pairCare(a, b, d)
}

func careWant(t *testing.T, got, want float32) {
	t.Helper()
	if abs32(got-want) > 0.001 {
		t.Errorf("got %g, want %g", got, want)
	}
}

func TestCareBody(t *testing.T) {
	r, p, _ := careGame(t, 0, 0)
	b, h := &r.d.Hero, hero(p)
	for _, c := range []struct {
		who, frame         uint8
		sprint, rest, heal float32
	}{
		{0, 2, 1, 1, 1}, {stoker, 0, 1.25, 1, 1}, {ranger, 2, 1, .7, 1}, {ranger, 0, 1, 1, 1},
		{medic, 0, 1, 1, .5}, {medic, 2, 1, 1, .5}, {attendant, 0, 1, .7, 1}, {attendant, 2, 1, 1, 1.5},
	} {
		p.Who = c.who
		r.g.Put(p, c.frame, 0, 0, 0)
		h.speed, h.Stamina = b.Run, 50
		r.body(p, h, 1)
		careWant(t, h.Stamina, 50-b.SprintCost*c.sprint)
		h.speed, h.rest, h.Stamina, h.HP = 0, 1, 50, 50
		r.body(p, h, 1)
		heal := b.Regen
		if p.Frame != 0 {
			heal = b.RegenAboard
		}
		careWant(t, h.HP, 50+heal*c.heal)
		careWant(t, h.Stamina, 50+b.StaminaRegen*c.rest)
	}
	p.Who, h.rest, h.Stamina = traveller, .5, 20
	r.body(p, h, 1)
	careWant(t, h.Stamina, 20+b.StaminaRegen)
}

func TestCareWarmth(t *testing.T) {
	r, p, q := careGame(t, stoker, ranger)
	hero(p).Warmth, hero(q).Warmth = 90, 20
	r.startCare(p)
	careWant(t, hero(p).Warmth, 100)
	careWant(t, hero(q).Warmth, 45)
	r.g.Put(q, 3, 0, q.Y, 0)
	r.startCare(p)
	careWant(t, hero(q).Warmth, 45)
}

func TestCareBandage(t *testing.T) {
	r, p, q := careGame(t, medic, ranger)
	h, k := hero(p), hero(q)
	h.HP, k.HP, k.Stamina = 85, 85, 40
	r.startCare(p)
	careWant(t, k.HP, 100)
	careWant(t, k.Stamina, 65)
	if r.skill(p).Target != q.ID || r.skill(q).Bandage != r.g.Now+20 {
		t.Fatal("tie did not protect friend")
	}
	e := r.appear(modeCome, 0, 0)
	k.grace = 1
	if r.hurt(q, 20, e) || r.skill(q).Bandage == 0 {
		t.Fatal("miss consumed protection")
	}
	k.grace = 0
	r.hurt(q, 20, e)
	careWant(t, k.HP, 90)
	k.grace = 0
	r.hurt(q, 20, e)
	careWant(t, k.HP, 70)
	h.HP, h.Stamina = 60, 10
	r.startCare(p)
	careWant(t, h.HP, 88)
	careWant(t, h.Stamina, 10)
	r.g.Now += 20
	r.hurt(p, 20, e)
	careWant(t, h.HP, 68)
	k.HP, k.Down = 0, 1
	r.startCare(p)
	if r.skill(p).Target != p.ID || k.Down == 0 || k.HP != 0 {
		t.Fatal("automatic revive")
	}
	k.HP, k.Down = 10, 0
	r.g.Put(q, 3, 0, q.Y, 0)
	r.startCare(p)
	if r.skill(p).Target != p.ID || k.HP != 10 {
		t.Fatal("healed out of range")
	}
}

func TestCareAvoidance(t *testing.T) {
	r, p, q := careGame(t, traveller, medic)
	h, s := hero(p), r.skill(p)
	h.Stamina = 20
	s.Active = r.g.Now + 6
	r.startCare(p)
	careWant(t, h.Stamina, 44)
	r.hold(p, proto.DoWork, q.ID)
	e := r.appear(modeIn, 0, 0)
	h.dodging = 1
	if r.hurt(p, 10, e) || !r.using(p) {
		t.Fatal("dodge spent the watch")
	}
	h.dodging = 0
	if r.hurt(p, 10, e) || r.using(p) || !h.hands.on {
		t.Fatal("first blow not avoided cleanly")
	}
	r.hurt(p, 10, e)
	careWant(t, h.HP, 90)
	if h.hands.on {
		t.Fatal("second blow failed to interrupt")
	}
	h.grace = 0
	r.g.Put(q, 3, 0, q.Y, 0)
	r.hurt(p, 10, e)
	careWant(t, h.HP, 78)
}

func TestCareScriptedDamage(t *testing.T) {
	r, p, q := careGame(t, traveller, medic)
	careLink(r, p, q)
	r.g.Put(q, 3, 0, q.Y, 0)
	h, s := hero(p), r.skill(p)
	s.Active, s.Bandage = r.g.Now+6, r.g.Now+20
	other := r.g.Spawn(proto.KindMonster, r.d.tMonster+1, 0, 0)
	r.hurt(p, 10, other)
	careWant(t, h.HP, 90)
	h.grace, h.HP = 0, 10
	r.hurt(p, 10, other)
	if h.Down == 0 || s.PulseUsed || !r.using(p) || s.Bandage == 0 {
		t.Fatal("scripted hit used a skill")
	}
}

func TestCarePairs(t *testing.T) {
	for _, id := range []uint8{2, 5, 10, 11, 12, 15} {
		for _, reverse := range []bool{false, true} {
			t.Run(fmt.Sprintf("%d/reverse=%t", id, reverse), func(t *testing.T) {
				r, p, q := careGame(t, 0, 0)
				d := r.duo(id)
				p.Who, q.Who = d.A, d.B
				a, b := p, q
				if reverse {
					a, b = b, a
				}
				h, k := hero(p), hero(q)
				h.Stamina, k.Stamina, h.Tired = 5, 50, true
				h.HP, k.HP = 30, 30
				r.skill(p).Bandage = r.g.Now + 20
				careLink(r, a, b)
				switch id {
				case 2:
					h.calm, k.calm = 0, 0
					r.careTick(1)
					careWant(t, h.HP, 33)
					careWant(t, k.HP, 33)
					k.HP, k.Down = 0, 1
					r.careTick(1)
					careWant(t, k.HP, 0)
					r.g.Now = r.s.Skills.Until + 1
					r.careTick(1)
					careWant(t, h.HP, 36)
				case 5:
					if h.Tired {
						t.Error("still tired")
					}
					h.speed, k.speed = r.d.Hero.Run, r.d.Hero.Run
					r.body(p, h, 1)
					r.body(q, k, 1)
					careWant(t, h.Stamina, 35)
					careWant(t, k.Stamina, 50)
				case 10:
					r.skill(p).Target = q.ID
					h.Off = false
					p.Yaw = 0
					r.light()
					r.careTick(1)
					careWant(t, k.HP, 35)
					careWant(t, h.HP, 30)
				case 11:
					if r.skill(p).Bandage != r.g.Now+20 || r.skill(q).Bandage != r.g.Now+15 {
						t.Error("wrong deadlines")
					}
					hero(b).Down, hero(b).HP = 1, 0
					r.help(a, b.Entity)
					r.busy(a, hero(a), 1)
					careWant(t, hero(b).HP, 70)
				case 12:
					e := r.appear(modeCome, 0, 0)
					for _, u := range []*game.Player{a, b} {
						r.hurt(u, 60, e)
						careWant(t, hero(u).HP, 1)
						if !r.skill(u).PulseUsed || hero(u).grace < 2 || hero(u).Down > 0 {
							t.Fatal("no pulse")
						}
					}
					h.grace = 0
					r.hurt(p, 60, e)
					if h.Down == 0 {
						t.Fatal("second pulse")
					}
				case 15:
					r.skill(p).Bandage = 0
					e := r.appear(modeIn, 0, 0)
					for _, action := range []uint8{proto.DoWork, proto.DoRevive} {
						r.hold(p, action, q.ID).t = .4
						r.hurt(p, 10, e)
						if !h.hands.on || h.hands.t != .4 || h.grace != r.d.Hero.HurtBusy {
							t.Fatal("work interrupted")
						}
						h.grace = 0
					}
					careWant(t, h.HP, 10)
					r.hurt(p, 10, e)
					if h.Down == 0 || h.hands.on {
						t.Fatal("work continued after fall")
					}
				}
			})
		}
	}
}

func TestCareRevive(t *testing.T) {
	r, p, q := careGame(t, medic, ranger)
	hero(q).HP, hero(q).Down = 0, 1
	r.help(p, q.Entity)
	for i := 1; i <= 36; i++ {
		r.busy(p, hero(p), 1.0/game.Rate)
		if (hero(q).Down == 0) != (i == 36) {
			t.Fatalf("revive on tick %d, down %v", i, hero(q).Down)
		}
	}
	careWant(t, hero(q).HP, r.d.Down.HP)
}

func TestCareLamp(t *testing.T) {
	r, p, q := careGame(t, medic, signal)
	h, k := hero(p), hero(q)
	h.HP, k.HP = 20, 50
	r.startCare(p)
	careLink(r, p, q)
	check := func(want float32) {
		t.Helper()
		r.light()
		r.careTick(1)
		careWant(t, h.HP, want)
		careWant(t, k.HP, 50)
	}
	k.Off = true
	check(48)
	k.Off = false
	q.Yaw = 0 // facing away
	check(53)
	r.g.World.Mode = 2
	check(53)
	q.Yaw = 3.14159
	check(58)
	h.Off = false // self light must not count
	k.Off = true
	check(58)
	k.Off = false
	r.g.World.Mode = 1
	r.g.Put(q, 2, 0, q.Y, 4.7)
	r.g.Put(p, 2, 0, p.Y, 4)
	for _, o := range r.doors {
		if o.Frame == 2 {
			o.State &^= buildOpen | buildBroken
		}
	}
	check(58)
	r.g.World.Mode = 2
	check(58)
	for _, o := range r.doors {
		if o.Frame == 2 {
			o.State |= buildOpen
		}
	}
	check(63)
	r.g.Put(q, 3, 0, q.Y, 0)
	check(63)
}

func TestCareLastTick(t *testing.T) {
	const dt = float32(1) / game.Rate
	r, p, q := careGame(t, stoker, medic)
	careLink(r, p, q)
	hero(p).HP = 40
	for range 7 * game.Rate {
		r.g.Now += float64(dt)
		r.careTick(dt)
	}
	careWant(t, hero(p).HP, 58)
	q.Who = traveller
	careLink(r, p, q)
	h := hero(p)
	h.speed, h.Stamina = r.d.Hero.Run, 50
	for range 9 * game.Rate {
		r.g.Now += float64(dt)
		r.body(p, h, dt)
	}
	careWant(t, h.Stamina, 50)
	r.g.Now += float64(dt)
	r.body(p, h, dt)
	careWant(t, h.Stamina, 50-r.d.Hero.SprintCost*1.25*dt)
}

func TestCareProtectionOrder(t *testing.T) {
	r, p, q := careGame(t, medic, traveller)
	k, s := hero(q), r.skill(q)
	k.HP = 10
	r.startCare(p)
	careLink(r, p, q)
	s.Active = r.g.Now + 6
	e := r.appear(modeIn, 0, 0)
	if r.hurt(q, 60, e) || s.Bandage == 0 || s.PulseUsed {
		t.Fatal("miss consumed another defence")
	}
	r.hurt(q, 60, e)
	careWant(t, k.HP, 8)
	if s.Bandage != 0 || s.PulseUsed {
		t.Fatal("pulse before damage reduction")
	}
	k.grace = 0
	r.hurt(q, 60, e)
	careWant(t, k.HP, 1)
	if r.hurt(q, 60, e) || k.Down != 0 {
		t.Fatal("no grace after pulse")
	}
}

func TestCareFallClosesAnswer(t *testing.T) {
	r, p, q := careGame(t, medic, ranger)
	r.skill(p).Answer = r.g.Now + 5
	r.hurt(p, 200, r.appear(modeCome, 0, 0))
	if hero(p).Down == 0 {
		t.Fatal("not down")
	}
	r.raiseHero(p, r.d.Down.HP, q)
	if r.skill(p).Answer != 0 {
		t.Fatal("revive reopened the answer window")
	}
}
