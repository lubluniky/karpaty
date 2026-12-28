package rules

import (
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The extra pressure requires two people who can actually respond.
func (r *Rules) hardNight() bool {
	if r.g.World.Mode != 2 || len(r.g.Players) != 2 || r.g.Now < r.s.Night.Rescue {
		return false
	}
	for _, p := range r.g.Players {
		if !r.up(p) || r.away(p) {
			return false
		}
	}
	return true
}

// Only the ordinary attack in blow uses this multiplier.
func (r *Rules) nightDamage() float32 {
	if r.hardNight() {
		return r.d.night.Hard.Damage
	}
	return 1
}

const fxCover = 28

type coverMark struct {
	Tried bool
	Until float64
	shown bool // Fx is transient. A zero on reload differs from a cleared effect during play.
}

// watched has already checked visibility for each pair of eyes. Only a
// second flashlight pointed at the target counts, not a second onlooker.
func (r *Rules) breakCover(e *game.Entity, s sight) bool {
	if !s.lit || s.by == nil {
		return false
	}
	if s.by.Who == signal && r.using(s.by) {
		return true
	}
	for i := range r.beams {
		b := &r.beams[i]
		if !b.on || b.p == s.by || s.who&(1<<(b.p.Hero&1)) == 0 {
			continue
		}
		dx, dz := e.WX-b.x, e.WZ-b.z
		d := hyp(dx, dz)
		if d <= b.reach && (d <= 0.6 || (dx*b.sin+dz*b.cos)/d >= b.cone2) {
			return true
		}
	}
	return false
}

func (r *Rules) cover(e *game.Entity, m *Mon, s sight, dt float32) {
	c := &m.Cover
	if c.Until == 0 && (c.Tried || !s.lit || r.g.World.Mode != 2) {
		return
	}
	now, h := r.g.Now, &r.d.night.Hard
	interrupted := e.Fx != fxCover && (e.Fx != 0 || c.shown)
	expired := c.Tried && now >= c.Until
	if m.Mode != modeCome || e.Frame != 0 || m.Still || m.Wind > 0 || m.Stun > 0 ||
		interrupted || expired || !r.hardNight() || r.hush() || r.breakCover(e, s) {
		c.Until = 0
		if e.Fx == fxCover {
			e.Fx = 0
		}
		return
	}
	if !c.Tried {
		c.Tried = true
		if !r.roll(h.CoverChance) {
			return
		}
		c.Until = now + float64(h.CoverRaise) + float64(h.CoverTime)
		const key = "hint.night_cover"
		if !r.s.Fired[key] {
			r.s.Fired[key] = true
			r.emit(ev{what: proto.WhatToast, key: key})
		}
		r.log("night:cover", s.by)
	}
	e.Fx, c.shown = fxCover, true
	if now < c.Until-float64(h.CoverTime) {
		// come consumes this tick. A second beam can release the pause immediately.
		m.Stun = dt
	}
}
