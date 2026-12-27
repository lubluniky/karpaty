package rules

import (
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The switchman stands by the rails with a red lantern and turns the points into a dead end.
// He is seen in time: one brakes, the other goes to the lever. When the lever is over, a latch
// falls and holds it. Nobody has to stay, whatever they are told.
//
// There is one line of rails in the world. The dead end is a branch beside it that no train
// takes: with the points wrong the head stops right before them, sees the buffer, and the
// night takes the two back to the signal.

// Bits of State of the lever, the big pointer beside it and the small one in the cab.
const (
	pointsWrong  = 1 << iota // the way goes to the dead end
	pointsLocked             // the latch is down, it stays as it is
)

type switchDef struct {
	At    float32 // the points, metres of the way
	Warn  float32 // so far before them he turns them, 180 at least
	Late  float32 // whoever comes nearer than this has missed it
	Work  float32 // seconds at the lever for one
	Dark  float32 // seconds from the stand at the points until they are back at the signal
	Alone float32 // seconds alone in the cab until somebody speaks to them
}

// points runs from the first sight of the lantern until the latch is down.
func (c *pass) points(dt float32) {
	r, s, d, e := c.r, c.s, &c.def.Switch, &c.r.s.Engine
	switch s.Stage {
	case stageRun:
		if e.S >= d.At-d.Warn {
			c.enter(stageWarned)
			r.happen("ev:warned")
		}
	case stageWarned:
		if e.S > d.At-d.Late {
			c.enter(stageMissed)
			return
		}
		if e.V == 0 && !r.s.Fired["ev:stopped"] {
			r.happen("ev:stopped")
		}
		c.whisper(dt)
		c.onTheWay()
	case stageMissed:
		e.Throttle = 0
		if e.V > 0 {
			s.T = 0
		} else if s.T > d.Dark {
			c.back()
		}
	}
}

// onTheWay: who brakes at once stands further from the lever than one should go from a train.
// They walk there and back; once the train is over the points, whoever was left is lost again.
func (c *pass) onTheWay() {
	if d := &c.def.Switch; c.lever4 != nil && c.r.s.Engine.S < d.At {
		for _, p := range c.r.g.Players {
			if p.Online && p.Frame == 0 && between(p.Entity, c.lever4) < d.Warn {
				hero(p).lost = 0
			}
		}
	}
}

// back: they were too late. All they had is still there, and so is he.
func (c *pass) back() {
	r, s := c.r, c.s
	s.Miss++
	c.stand("signal")
	r.blame("missed")
	c.enter(stageWarned)
	c.tell("ch4.missed", "scene.ch4.missed.1", 4)
	r.happen("ev:missed")
	if !r.s.Fired["ev:stopped"] {
		r.happen("ev:stopped")
	}
}

// pull is one tick of hands on the lever. What is done stays done.
func (c *pass) pull(p *game.Player, dt float32) {
	r, s := c.r, c.s
	if s.Stage != stageWarned {
		hero(p).hands = hands{}
		return
	}
	s.Lever += dt / c.def.Switch.Work
	if r.g.Tick%22 == 0 {
		r.emit(ev{what: proto.WhatSound, src: p.ID, dst: c.lever4.ID, at: c.lever4, key: "lever", n: int(s.Lever * 100)})
	}
	if s.Lever < 1 {
		return
	}
	s.Lever = 1
	for _, o := range r.g.Players {
		if hero(o).hands.id == c.lever4.ID {
			hero(o).hands = hands{}
		}
	}
	c.enter(stageLocked)
	r.emit(ev{what: proto.WhatSound, src: c.lever4.ID, at: c.lever4, key: "latch"})
	r.emit(ev{what: proto.WhatClick, src: c.lever4.ID, at: c.lever4})
	r.happen("ev:switched")
}

// whisper: a clean voice speaks to the one who sits alone in the cab.
func (c *pass) whisper(dt float32) {
	r, s := c.r, c.s
	if r.s.Fired["ev:alone"] || r.s.Engine.V > 0 || len(r.g.Players) < 2 {
		return
	}
	a, b := r.g.Players[0], r.g.Players[1]
	if a.Frame != 1 {
		a, b = b, a
	}
	if !r.up(a) || !r.up(b) || a.Frame != 1 || b.Frame != 0 || between(a.Entity, b.Entity) < 10 {
		s.Alone = 0
		return
	}
	if s.Alone += dt; s.Alone > c.def.Switch.Alone {
		r.happenTo("ev:alone", a)
	}
}

// showPoints puts on the lever, the pointer and the repeater in the cab how the points lie,
// and moves the man.
func (c *pass) showPoints(dt float32) {
	s := c.s
	st := uint16(0)
	switch {
	case s.Stage == stageWarned || s.Stage == stageMissed:
		st = pointsWrong
	case s.Stage >= stageLocked:
		st = pointsLocked
	}
	for _, e := range []*game.Entity{c.lever4, c.pointer, c.repeater} {
		if e != nil {
			e.State = st
		}
	}
	if st == pointsWrong && c.lever4 != nil {
		c.lever4.State |= uint16(s.Lever*100) << 8 // Value of a prop is its name
	}
	m := c.man
	if m == nil {
		return
	}
	m.State = 0
	if st == pointsWrong {
		m.State = 1 // the lantern is up
	}
	if s.Stage < stageLocked {
		anim(m, proto.AnimStare)
		return
	}
	anim(m, proto.AnimWalk) // behind the pole, and he is not there any more
	if x, z, _, ok := c.r.spotOf("switchman_off"); ok {
		c.r.g.Go(m, x, z, 1.2, dt)
	}
	if s.Stage > stageLocked || s.T > 9 {
		c.r.g.Remove(m)
		c.man = nil
	}
}
