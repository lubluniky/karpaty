package rules

import (
	"slices"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// A draft can use a door the crew left open. Never change a real door
// for the encounter: a closed train stays protected, even during a fight.
func (r *Rules) earlyDoor() uint16 {
	var open, closed []uint16
	for _, e := range r.doors {
		if e.HP == 0 || e.State&buildBroken != 0 {
			continue
		}
		if e.State&buildOpen != 0 {
			open = append(open, e.ID)
		} else {
			closed = append(closed, e.ID)
		}
	}
	if len(open) == 0 {
		open = closed
	}
	if len(open) == 0 {
		return 0
	}
	slices.Sort(open)
	return open[r.drawNight(70).Intn(len(open))]
}

func (r *Rules) earlyTargets(id uint8) bool {
	s := &r.s.Deck.Scene[id]
	switch id {
	case 4:
		s.A = r.earlyWindow(id, 0)
	case 7:
		s.A = r.earlyDoor()
		if door := r.g.Get(s.A); door != nil && door.State&buildOpen != 0 {
			s.B = door.ID // initially open: wait for a close instead of light
		}
	case 8:
		s.A, s.B = r.earlyWindow(id, 2), r.earlyWindow(id, 3)
		if s.B == 0 {
			return false
		}
	}
	return s.A != 0
}

func (r *Rules) earlyRespond(id uint8, dt float64) {
	s, d := &r.s.Deck.Scene[id], &r.d.deck.Scene[id]
	a, b := r.g.Get(s.A), r.g.Get(s.B)
	intact := func(e *game.Entity) bool { return e != nil && e.HP > 0 && e.State&buildBroken == 0 }
	if !intact(a) || id == 8 && !intact(b) {
		r.earlyEnd(id, false)
		return
	}
	r.earlyMark(id, true)
	lit := func(i int, e *game.Entity) bool {
		return !r.onRoof(r.g.Players[i].Entity) && r.eventLight(i, e, d.Range)
	}
	holding := false
	switch id {
	case 4:
		// Turning away is a choice only once someone has seen the hand.
		// Remember the witness even if both then leave the car.
		if !s.Witness {
			for _, p := range r.g.Players {
				if p.Frame == a.Frame && !r.onRoof(p.Entity) && between(p.Entity, a) <= d.Range && r.doorsOpen(a.Frame, p.Z, a.Z) && r.turn(p.Entity, a.WX, a.WZ) <= r.d.it(r.d.flashlight).Cone {
					s.Witness = true
					break
				}
			}
		}
		holding = s.Witness && !lit(0, a) && !lit(1, a)
	case 7:
		if a.State&buildOpen == 0 {
			if s.B != 0 {
				// An open door can only be closed by hand, or by a restart
				// (which leaves the ride and cancels this encounter).
				for _, p := range r.g.Players {
					if p.Frame == a.Frame && !r.onRoof(p.Entity) && r.reach(p, a) && r.doorsOpen(p.Frame, p.Z, a.Z) {
						s.Held = d.Hold
						holding = true
					}
				}
			} else {
				holding = lit(0, a) || lit(1, a)
			}
		}
	case 8:
		holding = lit(0, a) && lit(1, b) || lit(1, a) && lit(0, b)
	}
	if holding {
		s.Held += dt
	} else {
		s.Held = 0
	}
	if s.Held >= d.Hold {
		if id == 7 {
			for _, p := range r.g.Players {
				h := hero(p)
				h.Warmth = min(r.d.Hero.Warmth, h.Warmth+d.Reward)
			}
		} else {
			r.s.Night.Rest = max(r.s.Night.Rest, r.g.Now+d.Rest)
		}
		r.earlyEnd(id, true)
		return
	}
	s.Left -= dt
	if s.Left > 1e-6 {
		return
	}
	r.earlyEnd(id, false)
	switch id {
	case 4:
		r.emit(ev{what: proto.WhatBang, dst: a.ID, at: a})
	case 8:
		if r.hardNight() {
			if r.drawNight(80).Intn(2) == 1 {
				a = b
			}
			r.smash(a, r.glassMode().Damage, &game.Entity{})
		}
	}
}
