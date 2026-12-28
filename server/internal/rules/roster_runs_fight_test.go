package rules

import (
	"math"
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
	v := &rosterView{bot: b, health: b.p.HP}
	b.combat = v.fightVisible
	b.r.warning[b.p.Hero] = func(sound proto.Event) {
		if sound.Has&proto.EventHasAt != 0 {
			v.sound, v.heard, v.scan = sound, b.g.Now, 0
		}
	}
}

func rosterFoe(b *bot, e *game.Entity) bool {
	return e.Alive() && e.Type == b.r.d.tMonster && e.State&(monStares|monCase|monHangs) == 0 &&
		e.Anim&127 != proto.AnimDie && e.Anim&127 != proto.AnimFlee && rosterVisible(b.r, b.p, e)
}

type rosterView struct {
	*bot
	wind   rosterReaction
	sound  proto.Event
	heard  float64
	health uint16
	scan   float64
}

func rosterDelay(skill float64) float64 { return 0.45 - 0.25*skill }

func (v *rosterView) fightVisible() bool {
	b, p, now := v.bot, v.p, v.g.Now
	lost := p.HP < v.health
	v.health = p.HP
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
		// A noise gives us the point of emission in the car or on the
		// ground. Never follow the source, even on the first tick.
		speed := min(float64(botTurn), 2.5+5*b.skill)
		if sound := v.sound; sound.What != 0 {
			age := now - v.heard
			x, _, z := b.g.WorldOf(sound.Frame, sound.At.X, sound.Y, sound.At.Z)
			delay := rosterDelay(b.skill)
			if age < delay+math.Pi/speed && b.r.turn(p.Entity, x, z) > .3 {
				if age >= delay {
					b.aim(&game.Entity{WX: x, WZ: z})
				}
				return true
			}
			v.sound = proto.Event{}
		}
		// The hit event is at the victim. Without a directional cue,
		// check behind at normal turn speed irrespective of who hit us.
		if lost && v.scan == 0 {
			v.scan = now + rosterDelay(b.skill)
		}
		if v.scan > 0 {

			if now < v.scan {
				return true
			}
			if (now-v.scan)*speed < math.Pi {
				p.Yaw += float32(speed / game.Rate)
				return true
			}
			v.scan = 0
		}
		return false
	}
	v.sound, v.scan = proto.Event{}, 0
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
	g.SetFrame(e, 0, 21, 0, 91)
	b.tick()
	if b.foe != nil || p.Yaw != 0 {
		t.Error("sound instantly revealed a target")
	}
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

// A hit without a sound gives no bearing. Look around only after losing
// visible health, and acquire a target only if it comes into view.
func TestRosterReactFightHit(t *testing.T) {
	for _, hit := range []bool{false, true} {
		g, r, p, _ := castForTest(t, stoker, traveller)
		g.Put(p, 0, 22, 0, 92)
		e := r.appear(modeCome, 22, 90.85)
		g.Look(p, 0, 0)
		r.show(p)
		b := &bot{g: g, r: r, p: p, skill: .5, rnd: rand.New(rand.NewSource(1)), target: -1}
		o := rosterRow{Ch: 1, React: true}
		o.combat(b)
		g.Now = 1
		b.fight()
		if hit && !r.hurt(p, 22, e) {
			t.Fatal("expected a hit")
		}
		r.show(p)
		for i := range 24 {
			g.Tick++
			g.Now += 1.0 / game.Rate
			b.from()
			b.fight()
			b.settle()
			if (!hit || i < 6) && (p.Yaw != 0 || b.foe != nil) {
				t.Fatal("turned without delayed evidence")
			}
			if b.foe != nil && !rosterVisible(r, p, e) {
				t.Fatal("acquired hidden attacker")
			}
		}
		if hit && b.foe != e {
			t.Fatal("did not look around after damage")
		}
	}
}

// An event aboard is sent in car coordinates. The listener and the
// source of the noise travel with the car during the reaction delay.
func TestRosterReactFightMoving(t *testing.T) {
	g, r, p, _ := castForTest(t, stoker, traveller)
	g.Put(p, 2, 0, 1.05, 0)
	e := r.appear(modeIn, 0, 0)
	g.SetFrame(e, 2, 0, 1.05, 1)
	g.Look(p, math.Pi, 0)
	b := &bot{g: g, r: r, p: p, skill: .5, rnd: rand.New(rand.NewSource(1)), target: -1}
	o := rosterRow{Ch: 1, React: true}
	o.combat(b)
	g.Now = 1
	r.emit(ev{what: proto.WhatWhisper, src: e.ID, dst: p.ID, at: e})
	for i := range 20 {
		b.tick()
		if i < 6 && (b.foe != nil || r.turn(p.Entity, e.WX, e.WZ) < 3) {
			t.Fatal("turned too early")
		}
		pose := &g.Pose[2]
		pose.X += .4 * float32(math.Sin(float64(pose.Yaw)))
		pose.Z += .4 * float32(math.Cos(float64(pose.Yaw)))
		g.SetFrame(p.Entity, 2, 0, 1.05, 0)
		g.SetFrame(e, 2, 0, 1.05, 1)
		g.Tick++
		g.Now += 1.0 / game.Rate
	}
	if b.foe != e {
		t.Fatalf("missed sound in moving car, angle %.2f", r.turn(p.Entity, e.WX, e.WZ))
	}
}

// A fight may leave the player next to the step, in the last cell
// of the yard. Reproduce the actual approach with its navigation cache.
func TestRosterReactBoard(t *testing.T) {
	o := rosterRow{Ch: 2, Pair: 10, Seed: 73, Mode: 2, React: true, Ability: true, Skill: [2]float64{.5, .5}, Limit: 40 * 60}
	o.play(t)
	if !o.Done || o.Timeout {
		t.Fatalf("did not depart: %s after %.1f min, falls=%d", o.Stuck, o.Min, o.Falls)
	}
}

// One walker, no opponents and no ability presses. Like the approach
// during play, first route to a cell beside the train, then board.
func TestRosterReactLastStep(t *testing.T) {
	for _, goal := range [][2]float32{{2.50, 144.50}, {1.50, 144.50}, {1.50, 143.50}, {1.50, 145.50}, {2.50, 143.50}, {2.50, 145.50}} {
		c := newCh2(t, 73, 1, "")
		w := c.w[0]
		o := rosterRow{Ch: 2, React: true}
		o.combat(w.bot)
		if err := c.g.Advance(); err != nil {
			t.Fatal(err)
		}
		c.g.Put(w.p, 0, 7.50, 0, 144.50)
		c.g.Go(w.p.Entity, goal[0], goal[1], 1, 1.0/game.Rate)
		c.g.Put(w.p, 0, 2.50, 0, 144.50)
		for range game.Rate {
			if err := c.g.Advance(); err != nil {
				t.Fatal(err)
			}
			w.goTo(1, .3, -1.8, .4, true)
			if w.p.Frame == 1 {
				break
			}
		}
		if w.p.Frame != 1 {
			t.Errorf("from %v did not board: %.3f %.3f", goal, w.p.X, w.p.Z)
		}
	}
}
