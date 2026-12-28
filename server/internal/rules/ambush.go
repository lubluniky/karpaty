package rules

import (
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// A mode flag alone can also belong to a game without a cast.
func (r *Rules) chosenNight() bool {
	p := r.g.Players
	return r.g.World.Mode == 2 && len(p) == 2 && r.d.roster.pair(p[0].Who, p[1].Who) != nil
}

func (r *Rules) canAmbush() bool {
	return r.chosenNight() && r.hardNight() && r.eventPair() &&
		hero(r.g.Players[0]).back <= 0 && hero(r.g.Players[1]).back <= 0 &&
		r.g.Now >= r.s.Night.Rest && r.g.Now >= r.s.Air.Free
}

func (r *Rules) warnApproach(e *game.Entity) {
	p := r.nearest(e, false)
	if p == nil {
		return
	}
	// Both hear the sound. Give nearby partners a direction each so
	// either screen can warn of an approach from outside the view.
	if c, ok := r.play.(*ch3); ok {
		if q := r.mate(p); c.warned == p.ID && q != nil && q.Frame == p.Frame && r.closeEnough(p, q) {
			p = q
		}
		c.warned = p.ID
	}
	r.emit(ev{what: proto.WhatWhisper, src: e.ID, dst: p.ID, at: e})
}

// At the fork, the same two guests approach from opposite bends. Wait for
// a hidden opening. Installing the lamp ends the entire opportunity.
func (c *ch3) gallery() {
	r, d := c.r, &c.d.Lamp
	if r.s.Phase != proto.PhaseStop || !r.canAmbush() || r.crowded() || r.aboard() {
		return
	}
	x, z, _, ok := r.spotOf(c.guests[0])
	if len(c.guests) == 1 {
		x, z, _, ok = r.spotOf(d.Point)
		x += d.Ambush.Offset[0]
		z += d.Ambush.Offset[1]
	}
	c.guestAt = r.g.Now + d.Ambush.Gap
	if !ok || !r.g.Walkable(x, z) || !r.unseen(x, z) {
		return
	}
	for _, p := range r.g.Players {
		if hyp(p.WX-x, p.WZ-z) < r.d.Passenger.Shy {
			return
		}
	}
	if e := r.appear(modeCome, x, z); e != nil {
		c.s.Gallery = append(c.s.Gallery, e.ID)
		c.guests = c.guests[1:]
		r.warnApproach(e)
	}
}

// A short pursuit leaves a way back. Finish a committed swing, and
// leave anyone who has entered a carriage or taken hold to the normal AI.
func (c *ch3) endPursuit() {
	r := c.r
	active := c.s.Gallery[:0]
	for _, id := range c.s.Gallery {
		e := r.g.Get(id)
		if e == nil || !r.ordinaryBlow(e) || mon(e).Mode != modeCome {
			continue
		}
		if m := mon(e); m.Wind <= 0 && m.T >= c.d.Lamp.Ambush.Chase {
			r.become(e, modeFlee)
			continue
		}
		active = append(active, id)
	}
	c.s.Gallery = active
}

// Place the ordinary watchers on the side of the fuel yard while the
// players are still aboard. They can be spotted on the way out.
func (r *Rules) boothPost() (float32, float32, bool) {
	c, ok := r.play.(*pass)
	if !ok || r.s.Stop != c.stop("booth") || c.s.Stage > stageBooth || c.s.Fed || !r.chosenNight() || !r.eventPair() || !r.aboard() {
		return 0, 0, false
	}
	a := &c.def.Booth.Ambush
	for range r.d.night.Space.Tries {
		x, z := r.beside(r.s.Engine.S+r.pick(a.Along), r.pick(a.Side))
		if !r.g.Walkable(x, z) || !r.unseen(x, z) {
			continue
		}
		clear := true
		for _, e := range r.mons {
			if hyp(e.WX-x, e.WZ-z) < r.d.night.Space.Spacing {
				clear = false
			}
		}
		for _, p := range r.g.Players {
			if hyp(p.WX-x, p.WZ-z) < r.d.night.Space.Clear {
				clear = false
			}
		}
		if clear {
			return x, z, true
		}
	}
	return 0, 0, false
}

// As with a quest rush, advance to the existing wave, never add one.
// The call is only possible after the introduction and the first load.
func (r *Rules) boothRush() bool {
	c, ok := r.play.(*pass)
	if !ok || c.s.Stage != stageBooth || !c.s.Fed || !r.s.Fired["after:booth"] || r.s.T < c.def.Booth.Ambush.Quiet ||
		r.s.T >= r.stopDef().Quiet || r.s.Spawn > 0 || r.aboard() || !r.canAmbush() {
		return false
	}
	r.s.T = r.stopDef().Quiet
	return true
}

func (r *Rules) callByBooth(typ uint16, slots int) bool {
	called := false
	for _, e := range r.mons {
		if slots <= 0 {
			break
		}
		if !r.canCall(e, typ) {
			continue
		}
		r.become(e, modeCome)
		r.warnApproach(e)
		called = true
		slots--
	}
	return called
}
