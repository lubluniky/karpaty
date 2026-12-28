package rules

import (
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Keep an independent point per listener. A second whistle during the
// first practice echo cannot move it to the new location. Freeze may
// outlast the whistle. A past, nonzero Freeze also records a spent beam.
type callMark struct {
	Until, Freeze float64
	Seat, Frame   uint8
	X, Z          float32
	Line          bool
}

func (r *Rules) hearsCall(e *game.Entity) bool {
	if e.Type != r.d.tMonster {
		return false
	}
	m := mon(e)
	switch m.Mode {
	case modeCome, modeDrag, modeIn, modeRoof, modeHang:
		return !m.Still
	}
	return false
}

func (r *Rules) breakGrip(e *game.Entity) {
	m := mon(e)
	if m.Mode == modeDrag {
		r.release(e)
		mode := modeCome
		if e.Frame != 0 {
			mode = modeIn
		}
		r.become(e, mode)
	}
	m.Wind, m.Prey, e.Target = 0, 0, 0
	e.State &^= monWindup
	if e.Fx == 28 {
		e.Fx = 0
	}
}

// Use the same retreat as fear, but never activate observers or the queue.
func (r *Rules) repel(e, from *game.Entity, sec float32) {
	m := mon(e)
	r.breakGrip(e)
	if m.Mode == modeRoof || m.Mode == modeHang {
		r.fall(e)
	}
	m.Stun, m.Back, m.Fx, m.Fz, m.Aboard = max(m.Stun, sec), true, from.WX, from.WZ, from.Frame != 0
	if m.Aboard {
		m.Fs = r.along(from.Frame, from.Z)
	}
}

func (r *Rules) startCall(p *game.Player) {
	h := r.d.roster.person(p.Who)
	switch p.Who {
	case stoker:
		for _, e := range r.mons {
			if r.hearsCall(e) && between(e, p.Entity) <= h.Radius {
				r.repel(e, p.Entity, h.Duration)
			}
		}
	case ranger:
		r.lure(p, h.Radius, h.Limit, r.skill(p).Active, false)
	case attendant:
		for _, e := range r.mons {
			m := mon(e)
			// Aboard, ring the key only at a raised hand in the same room.
			if e.Frame != p.Frame || p.Frame != 0 && (m.Mode != modeIn || m.Wind <= 0 || r.onRoof(p.Entity) || r.apart(e, p.Entity)) {
				continue
			}
			if r.hearsCall(e) && between(e, p.Entity) <= h.StunRadius {
				r.breakGrip(e)
				if m.Stun < h.Stun {
					m.Stun, m.Back = h.Stun, false
				}
			}
		}
	}
}

func (r *Rules) pairCall(a, b *game.Player, d *pairDef) {
	if b.Who == ranger {
		a, b = b, a
	}
	until := r.s.Skills.Until
	switch d.ID {
	case 1, 6, 7:
		// Keep the first group listening even for a reply on the last tick.
		if d.ID != 7 {
			until = r.g.Now + float64(d.Delay)
			if d.ID == 6 {
				until = max(until, r.skill(a).Active)
			}
		}
		r.skill(a).Active = until
		for _, e := range r.mons {
			if m := mon(e); m.Call.Until > r.g.Now {
				m.Call.Until = until
			}
		}
	case 4:
		for _, e := range r.mons {
			m := mon(e)
			if !r.hearsCall(e) {
				continue
			}
			if e.Frame == 0 {
				from := a.Entity
				if between(b.Entity, e) < between(from, e) {
					from = b.Entity
				}
				if between(from, e) <= d.Radius {
					r.repel(e, from, d.Duration)
				}
			} else if (e.Frame == a.Frame || e.Frame == b.Frame) && (m.Mode == modeHang || m.Mode == modeRoof) {
				r.breakGrip(e)
				r.fall(e)
			}
		}
	case 8:
		// The ring replaces the ordinary whistle. A listener just outside
		// the shorter range must not keep running to the old point.
		for _, e := range r.mons {
			m := mon(e)
			if m.Call.Until > r.g.Now && m.Call.Seat == a.Hero {
				m.Call = callMark{}
				m.think = 0
				e.Fx = 0
			}
		}
		r.lure(a, d.Radius, d.Limit, until, true)
	case 11:
		for _, e := range r.mons {
			if m := mon(e); m.Mode == modeDrag && r.hearsCall(e) {
				r.breakGrip(e)
			}
		}
	}
}

func (r *Rules) callTick(_ float32) {
	// Fading actors skip watched and the movement dispatch altogether.
	for _, e := range r.mons {
		if e.Fx == ranger || e.Fx == 107 || e.Fx == 108 {
			if m := mon(e); m.Mode == modeFade {
				m.Call = callMark{}
				e.Fx = 0
			}
		}
	}
	s := &r.s.Skills
	if s.Delayed || (s.Pair != 1 && s.Pair != 6) || !r.linked(s.Pair) {
		return
	}
	d := r.duo(s.Pair)
	if r.g.Now < s.Until-float64(d.Duration-d.Delay) {
		return
	}
	for _, p := range r.g.Players {
		if p.Who != ranger {
			continue
		}
		s.Delayed = true
		point := r.skill(p)
		at := game.Entity{Frame: point.Frame, X: point.X, Y: point.Y, Z: point.Z}
		key := "echo"
		if d.ID == 1 {
			key = "burst"
			at.WX, at.WY, at.WZ = r.g.WorldOf(at.Frame, at.X, at.Y, at.Z)
			for _, e := range r.mons {
				if r.hearsCall(e) && between(e, &at) <= d.Radius {
					r.repel(e, &at, d.Stun)
				}
			}
		} else {
			point.Active = s.Until
			r.lure(p, d.Radius, d.Limit, s.Until, false)
		}
		r.emit(ev{what: proto.WhatCombo, src: p.ID, n: int(d.ID), at: &at, key: key})
		return
	}
}

// Pick the nearest by distance and ID, without sorting the shared list.
// Echo favours new arrivals over refreshing the original group.
func (r *Rules) lure(p *game.Player, radius float32, limit int, until float64, line bool) {
	point := r.skill(p)
	x, _, z := r.g.WorldOf(point.Frame, point.X, point.Y, point.Z)
	for range limit {
		var best *game.Entity
		dist := radius
		for _, e := range r.mons {
			m := mon(e)
			if !r.hearsCall(e) || m.Call.Until == until && m.Call.Line == line {
				continue
			}
			d := hyp(e.WX-x, e.WZ-z)
			if d > radius {
				continue
			}
			if !line && m.Call.Until != 0 {
				d += radius
			}
			if best == nil || d < dist || d == dist && e.ID < best.ID {
				best, dist = e, d
			}
		}
		if best == nil {
			break
		}
		m := mon(best)
		// Finishing an interrupted swing takes the usual recovery. A
		// listener already at the whistle cannot immediately hit again.
		if m.Wind > 0 && m.Mode != modeHang {
			m.Cool = max(m.Cool, r.d.md(best.Type).Cooldown)
		}
		r.breakGrip(best)
		m.Call = callMark{Until: until, Seat: p.Hero, Frame: point.Frame, X: point.X, Z: point.Z, Line: line}
		best.Fx = ranger
		if line {
			m.Call.Freeze = until
			best.Fx = 108
			r.look(best, x, z)
		}
	}
}

// called takes over only while a mark is live. Keep the usual tally and
// visibility, even for an attacker that stands still for the whole tick.
func (r *Rules) called(e *game.Entity, m *Mon, d *monsterDef, s sight, dt float32) bool {
	c := &m.Call
	if c.Until == 0 {
		return false
	}
	if !r.hearsCall(e) || (c.Until <= r.g.Now && c.Freeze <= r.g.Now) {
		*c = callMark{}
		if e.Fx == ranger || e.Fx == 107 || e.Fx == 108 {
			e.Fx = 0
		}
		m.think = 0
		return false
	}
	x, _, z := r.g.WorldOf(c.Frame, c.X, 0, c.Z)
	if r.freezeCall(e, c, s, r.g.Now) {
		c.Freeze = r.g.Now + float64(r.duo(7).Stun)
	}
	e.Fx = ranger
	if c.Freeze <= r.g.Now && m.Stun > 0 {
		return false
	}
	m.Known |= s.who
	r.count.attackers++
	if m.Mode == modeCome && e.Frame != 0 {
		m.Mode = modeIn
	}
	switch m.Mode {
	case modeCome:
		r.count.onGround++
	case modeRoof:
		r.count.roof++
	case modeIn:
		r.count.inside++
	}
	if s.lit {
		e.State |= monLit
	}
	if c.Freeze > r.g.Now {
		m.Stun = max(0, m.Stun-dt)
		m.Wind, m.Prey, e.Target = 0, 0, 0
		e.Fx = 107
		if c.Line {
			e.Fx = 108
			r.look(e, x, z)
			anim(e, proto.AnimStare)
		} else {
			anim(e, proto.AnimStunned)
		}
		return true
	}
	r.followCall(e, m, d, s, dt, c, x, z)
	return true
}

func (r *Rules) freezeCall(e *game.Entity, c *callMark, s sight, at float64) bool {
	if c.Freeze != 0 || r.s.Skills.Pair != 7 || r.s.Skills.Until <= at || !s.lit || s.by == nil {
		return false
	}
	by, _ := r.lit(e)
	return by != nil
}

// Both the listener and its prey must remain at the sound for every
// tick of a swing. Check the same boundary when assessing a rescue.
func (r *Rules) atCall(e *game.Entity, x, z float32) bool {
	return hyp(e.WX-x, e.WZ-z) < r.d.roster.person(ranger).DangerRadius
}

func (r *Rules) followCall(e *game.Entity, m *Mon, d *monsterDef, s sight, dt float32, point *callMark, x, z float32) {
	if m.Mode == modeIn && r.driven(e, m, d, s, dt) {
		return
	}
	if m.Mode != modeRoof && r.fear(e, m, s, dt) {
		if m.Mode == modeHang {
			r.fall(e)
		}
		return
	}
	if m.Mode == modeHang {
		anim(e, proto.AnimHang)
		r.look(e, x, z)
		return
	}
	// No attacks en route. Only someone still at the source risks a blow.
	if r.atCall(e, x, z) {
		for _, p := range r.g.Players {
			if p.Frame != e.Frame || !r.up(p) || !r.atCall(p.Entity, x, z) || m.Wind > 0 && m.Prey != p.ID {
				continue
			}
			e.Target = p.ID
			if r.blow(e, m, d, p, s, dt) {
				return
			}
		}
	}
	m.Wind, m.Prey, e.Target = 0, 0, 0
	r.look(e, x, z)
	if hyp(e.WX-x, e.WZ-z) <= e.R {
		anim(e, proto.AnimStare)
		return
	}
	switch m.Mode {
	case modeCome:
		anim(e, proto.AnimGallop)
		r.g.Go(e, x, z, d.Speed.Run, dt)
	case modeIn:
		// A sound outside the train leads to the near wall, never a jump off.
		f, tx, tz := point.Frame, point.X, point.Z
		if f == 0 {
			f = e.Frame
			tx, _, tz = r.g.LocalOf(f, x, e.WY, z)
			car := &r.d.train.Frames[f-1]
			tx = clamp(tx, e.R-car.Half, car.Half-e.R)
			tz = clamp(tz, e.R-car.Len/2, car.Len/2-e.R)
		}
		r.pass(e, m, d, tx, r.along(f, tz), d.Speed.Walk, dt)
	case modeRoof:
		car := &r.d.train.Frames[e.Frame-1]
		tx, _, tz := r.g.LocalOf(e.Frame, x, e.WY, z)
		tx = clamp(tx, e.R-car.Half, car.Half-e.R)
		tz = clamp(tz, e.R-car.Len/2, car.Len/2-e.R)
		if e.Frame == 1 {
			cab := car.Rooms[0]
			tz = clamp(tz, cab.Z[0]+e.R, cab.Z[1]-e.R)
		}
		dx, dz := tx-e.X, tz-e.Z
		k := min(1, d.Speed.Roof*dt/max(e.R, hyp(dx, dz)))
		anim(e, proto.AnimCrawl)
		r.g.Step(e, dx*k, dz*k)
	}
}
