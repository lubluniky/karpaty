package rules

import (
	"math/rand"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The two roster policies share their chapter drivers. Install the same
// perception on both sides of the comparison, before the first tick.
func (o *rosterRow) combat(b *bot) {
	if !o.React {
		return
	}
	v := &rosterView{bot: b}
	b.combat = v.fightVisible
}

func rosterFoe(b *bot, e *game.Entity) bool {
	return e.Alive() && e.Type == b.r.d.tMonster && e.State&(monStares|monCase|monHangs) == 0 &&
		e.Anim&127 != proto.AnimDie && e.Anim&127 != proto.AnimFlee && rosterVisible(b.r, b.p, e)
}

type rosterView struct {
	*bot
	wind  rosterReaction
	sound game.Entity
	heard float64
}

func rosterDelay(skill float64) float64 { return 0.45 - 0.25*skill }

func (v *rosterView) fightVisible() bool {
	b, p, now := v.bot, v.p, v.g.Now
	var foe *game.Entity
	bd := float32(7)
	for _, e := range b.r.mons {
		if d := between(p.Entity, e); d < bd && rosterFoe(b, e) {
			foe, bd = e, d
		}
	}
	var cue rosterCue
	if foe != nil && foe.State&monWindup != 0 && foe.Target == p.ID {
		cue = rosterCue{foe.ID, p.ID}
	}
	if cue != v.wind.cue {
		v.wind = rosterReaction{cue: cue, since: now}
	}
	if hero(p).hands.on {
		// Swinging or dodging drops the job. The separate ability button
		// does not. Keep the current view until the hands are free.
		b.foe = nil
		return true
	}
	if foe == nil {
		b.engage(nil, bd, fightSigns{})
		// The addressed warning carries a position. Remember that single
		// point, never the moving entity. Hearing is enough to turn only.
		if h := hero(p); h.signBy != 0 && h.signAt == now {
			if source := v.g.Get(h.signBy); source != nil {
				v.sound = game.Entity{WX: source.WX, WZ: source.WZ}
				v.heard = now
			}
		}
		if age := now - v.heard; v.heard > 0 && age < 1 && b.r.turn(p.Entity, v.sound.WX, v.sound.WZ) > 0.3 {
			if age >= rosterDelay(b.skill) {
				b.aim(&v.sound)
			}
			return true
		}
		return false
	}
	v.heard = 0
	return b.engage(foe, bd, fightSigns{
		inside:  foe.State&monInside != 0,
		windup:  cue.attacker != 0 && now-v.wind.since >= rosterDelay(b.skill),
		lit:     foe.State&monLit != 0,
		stunned: foe.Anim&127 == proto.AnimStunned,
	})
}

func TestRosterReactFightDoor(t *testing.T) {
	for _, ability := range []bool{false, true} {
		g, r, p, _ := castForTest(t, stoker, traveller)
		g.Put(p, 2, 0, 1.05, 3.8)
		e := r.appear(modeIn, 0, 0)
		g.SetFrame(e, 2, 0, 1.05, 4.8)
		r.look(p.Entity, e.WX, e.WZ)
		var door *game.Entity
		for _, d := range r.doors {
			if d.Frame == 2 && d.X == 0 && d.Z > 0 {
				door = d
			}
		}
		if door == nil {
			t.Fatal("missing door")
		}
		door.State &^= buildOpen | buildBroken
		b := &bot{g: g, r: r, p: p, rnd: rand.New(rand.NewSource(1)), target: -1}
		o := rosterRow{Ch: 1, React: true, Ability: ability}
		o.combat(b)
		for range game.Rate {
			o.press(g, r)
			b.tick()
			if b.foe != nil || door.State&buildOpen != 0 || hero(p).dodge > 0 {
				t.Errorf("ability=%v reacted through a closed door", ability)
				break
			}
			if err := g.Advance(); err != nil {
				t.Fatal(err)
			}
		}
		door.State |= buildOpen
		b.tick()
		if b.foe != e {
			t.Fatal("did not see through open door")
		}
		door.State &^= buildOpen
		b.tick()
		if b.foe != nil {
			t.Error("tracked through a closed door")
		}
	}
}

func TestRosterReactFightWind(t *testing.T) {
	g, r, p, _ := castForTest(t, stoker, traveller)
	g.Put(p, 0, 22, 0, 92)
	e := r.appear(modeCome, 22, 90.85)
	r.look(p.Entity, e.WX, e.WZ)
	b := &bot{g: g, r: r, p: p, skill: 1, rnd: rand.New(rand.NewSource(1)), foe: e, seen: -1, target: -1}
	o := rosterRow{Ch: 1, React: true}
	o.combat(b)
	// Keep the images fixed. A hidden windup must not change a decision.
	mon(e).Wind = .5
	hero(p).cool = 1
	b.tick()
	if b.dodged || hero(p).dodge > 0 {
		t.Error("reacted to internal timer")
	}
	mon(e).Wind = 0
	e.State, e.Target = monWindup, p.ID
	for i := range 7 {
		g.Tick++
		g.Now += 1.0 / game.Rate
		b.tick()
		if i < 4 && b.dodged {
			t.Fatal("dodge without reaction delay")
		}
	}
	if !b.dodged || hero(p).dodge == 0 {
		t.Error("no dodge on visible windup")
	}
}

func TestRosterReactWorking(t *testing.T) {
	for who := stoker; who <= traveller; who++ {
		other := traveller
		if who == other {
			other = stoker
		}
		for _, what := range []uint8{proto.DoWork, proto.DoRevive} {
			g, r, p, q := castForTest(t, who, other)
			g.Put(p, 0, 22, 0, 92)
			g.Put(q, 0, 22, 0, 93)
			e := r.appear(modeCome, 22, 90.85)
			r.look(p.Entity, e.WX, e.WZ)
			e.State, e.Target = monWindup, p.ID
			hero(p).HP = 75
			r.show(p)
			hand := r.hold(p, what, q.ID)
			hand.t = .7
			before := *hand
			o := rosterRow{Ch: 1, React: true, Ability: true}
			b := &bot{g: g, r: r, p: p, skill: .5, rnd: rand.New(rand.NewSource(1)), target: -1}
			o.combat(b)
			for range game.Rate {
				observeRoster(&o, g, r, 1)
				b.tick()
			}
			if o.Buttons != [2]int{1, 0} || p.Self.Cool == 0 || *hand != before {
				t.Errorf("who %d action %d: buttons %v, hands %+v", who, what, o.Buttons, *hand)
			}
		}
	}

}
func TestRosterReactFightSound(t *testing.T) {
	g, r, p, _ := castForTest(t, stoker, traveller)
	g.Put(p, 0, 22, 0, 92)
	e := r.appear(modeCome, 23, 91)
	g.Look(p, 0, 0)
	b := &bot{g: g, r: r, p: p, skill: 1, rnd: rand.New(rand.NewSource(1)), target: -1}
	o := rosterRow{Ch: 1, React: true}
	o.combat(b)
	r.emit(ev{what: proto.WhatWhisper, src: e.ID, dst: p.ID, at: e})
	b.tick()
	if b.foe != nil || p.Yaw != 0 {
		t.Error("sound instantly revealed a target")
	}
	g.SetFrame(e, 0, 21, 0, 91)
	for i := range 7 {
		g.Tick++
		g.Now += 1.0 / game.Rate
		b.tick()
		if b.foe != nil || p.Yaw < 0 || i < 3 && p.Yaw != 0 {
			t.Fatal("followed the hidden actor or turned too early")
		}
	}
	if p.Yaw == 0 {
		t.Fatal("did not turn towards the last sound")
	}
}
