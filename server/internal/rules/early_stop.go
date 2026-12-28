package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The ground props have anchors inside the model. Trace to the same face
// as eventLight does, with range still measured to the actual anchor.
func (r *Rules) earlyNear(p *game.Player, e *game.Entity, reach float32) bool {
	if p.Frame != 0 || e.Frame != 0 {
		return false
	}
	dist := between(p.Entity, e)
	if dist > reach {
		return false
	}
	sy, cy := math.Sincos(float64(e.Yaw))
	face := game.Entity{WX: e.WX + r.d.events.Cache.Face*float32(sy), WZ: e.WZ + r.d.events.Cache.Face*float32(cy)}
	return r.sees(p, &face, dist)
}

func (r *Rules) earlyGround(id uint8, dt float64) {
	s, d := &r.s.Deck.Scene[id], &r.d.deck.Scene[id]
	e := r.g.Get(s.A)
	if e == nil && !s.Seen {
		e = r.prop([2]string{"lift_scheme", "plate1"}[id-5])
		if e == nil {
			return
		}
		s.A = e.ID
	}
	if e == nil {
		r.earlyEnd(id, false)
		return
	}
	p, q := r.g.Players[0], r.g.Players[1]
	a, b := r.earlyNear(p, e, d.Range), r.earlyNear(q, e, d.Range)
	if !s.Seen {
		// Let the noise lead them off the platform. Waiting for line
		// of sight here would hide the canteen from the normal route.
		if p.Frame != 0 && q.Frame != 0 {
			return
		}
		r.earlyStart(id)
	}
	r.earlyMark(id, true)
	if id == 5 {
		// Both players can aim at once. Keep separate timers by seat so one
		// can't finish the other's two seconds or answer their own beam.
		for i, player := range r.g.Players {
			held := &s.Held
			if player.Hero == 1 {
				held = &s.Left
			}
			if !player.Bot && r.eventLight(i, e, d.Range) {
				*held = min(*held+dt, d.Hold)
				if *held >= d.Hold && !s.Witness && !s.Pending && r.earlyReady() {
					other := r.g.Players[1-i]
					if count(other.Self.Slots, r.d.events.coal) > 0 {
						r.emitTo(other, ev{what: proto.WhatToast, key: "hint.night_trade", at: e})
						s.Witness = true
					}
				}
			} else {
				*held = 0
			}
		}
		return
	}
	quiet := func(p *game.Player) bool {
		h := hero(p)
		return h.speed <= (r.d.Hero.Walk+r.d.Hero.Run)/2 && !h.hands.on && h.cool <= 0 && h.dodging <= 0 &&
			r.g.Now-max(h.acted, h.did) > dt
	}
	if !a || !b || !quiet(p) || !quiet(q) {
		s.Held = 0
		return
	}
	s.Held += dt
	if s.Held >= d.Hold {
		if between(q.Entity, e) < between(p.Entity, e) {
			p = q
		}
		r.gain(p, r.d.events.bandage, uint16(d.Reward))
		r.earlyEnd(id, true)
	}
}

// Only DoUse on this prop can spend coal. The previous tick's beam is
// insufficient: input can switch a light off or move either player first.
func (r *Rules) earlyAnswer(p *game.Player) bool {
	const id = 5
	s, d := &r.s.Deck.Scene[id], &r.d.deck.Scene[id]
	if !s.Seen || s.Pending || s.Done || r.s.Deck.Legacy || !r.dealt(id) || !r.atStopReady() || !r.cacheOpen() {
		return false
	}
	e := r.g.Get(s.A)
	act := hero(p).now
	if e == nil || act.Do != proto.DoUse || act.Id != s.A || !r.reach(p, e) || !r.earlyNear(p, e, d.Near) || r.turn(p.Entity, e.WX, e.WZ) > r.d.it(r.d.flashlight).Cone {
		return false
	}
	for i, other := range r.g.Players {
		if other == p {
			continue
		}
		held := s.Held
		if other.Hero == 1 {
			held = s.Left
		}
		if held < d.Hold || other.Bot || p.Bot {
			return false
		}
		r.light()
		if !r.eventLight(i, e, d.Range) || !take(p.Self.Slots, r.d.events.coal, 1) {
			return false
		}
		p.Touch()
		r.gain(p, r.d.events.bandage, uint16(d.Reward))
		r.earlyEnd(id, true)
		return true
	}
	return false
}
