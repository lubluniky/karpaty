package rules

import (
	"strconv"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The chase is itself a hush span. Use the same protection for both chapters,
// but let each script decide which part of the story is open.
func (r *Rules) lateReady() bool {
	if len(r.g.Players) != 2 || r.s.Done || r.s.Wipe > 0 || r.s.Phase == proto.PhaseArrive || r.s.Night.Rescue > r.g.Now || r.s.Air.Free > r.g.Now {
		return false
	}
	for _, p := range r.g.Players {
		// Join sets Gone before heroes starts the return grace period.
		if !r.up(p) || p.Paused || hero(p).Gone || hero(p).back > 0 || r.lacks(p) {
			return false
		}
	}
	for _, line := range r.s.Air.Queue {
		if line.At <= r.g.Now && (line.Scene != "" || line.Name == "asked" || line.Name == "answer") {
			return false
		}
	}
	return true
}

func (r *Rules) lateHint(id uint8) {
	r.emit(ev{what: proto.WhatToast, key: "hint.night_" + strconv.Itoa(int(id))})
}

// Use the lowest entity ID so rebuilding the list on load cannot move a signal.
func (r *Rules) lateFitting(frame uint8, name string) *game.Entity {
	var best *game.Entity
	list := r.fix[frame]
	if name == "window" {
		list = r.wins
	}
	for _, e := range list {
		if e.Frame != frame || r.d.types[e.Type] != name || e.State&buildBroken != 0 || e.Type == r.d.window && e.HP == 0 {
			continue
		}
		if best == nil || e.ID < best.ID {
			best = e
		}
	}
	return best
}

func (r *Rules) lateTargets(id uint8) (*game.Entity, *game.Entity) {
	switch id {
	case 9:
		return r.prop("guard_keys"), nil
	case 10:
		return r.lateFitting(1, "lamp"), r.prop("guard_table")
	case 11:
		return r.lateFitting(2, "bench"), nil
	case 12:
		return r.lateFitting(2, "window"), r.prop("guard_keys")
	}
	return nil, nil
}

func (r *Rules) lateCab(p *game.Player) bool {
	cab := r.d.train.Frames[0].Rooms[0]
	return p.Frame == 1 && !r.onRoof(p.Entity) && p.X >= cab.X[0] && p.X <= cab.X[1] && p.Z >= cab.Z[0] && p.Z <= cab.Z[1]
}

func (r *Rules) lateStill(p *game.Player, e *game.Entity, radius float32) bool {
	return r.nearRelay(p, e, radius) && hero(p).speed == 0 && !hero(p).hands.on
}

func (r *Rules) lateHolding(id uint8, a, b *game.Entity) *game.Player {
	d := &r.d.deck.Scene[id]
	p, q := r.g.Players[0], r.g.Players[1]
	switch id {
	case 9:
		if between(p.Entity, a) > d.Range && between(q.Entity, a) > d.Range {
			return p
		}
	case 10:
		for i, other := range r.g.Players {
			driver := r.g.Players[1-i]
			if r.lateCab(driver) && r.nearRelay(driver, a, d.Near) && r.eventLight(i, b, d.Range) {
				return other
			}
		}
	case 11:
		if r.lateStill(p, a, d.Range) && r.lateStill(q, a, d.Range) {
			return p
		}
	case 12:
		for i, other := range r.g.Players {
			visitor := r.g.Players[1-i]
			if visitor.Frame == 0 && between(visitor.Entity, b) <= d.Near && !r.onRoof(other.Entity) && r.eventLight(i, a, d.Range) {
				return visitor
			}
		}
	}
	return nil
}

func (r *Rules) lateTick(dt float32) {
	id := r.s.Deck.Plan[2][0]
	script, ok := r.play.(*ch3)
	if !ok || id < 9 || id > 12 || !r.dealt(id) {
		return
	}
	c, s := script.s, &r.s.Deck.Scene[id]
	if s.Done {
		return
	}
	a, b := r.g.Get(s.A), r.g.Get(s.B)
	fx := 27 + id
	clearSignal := func() {
		if a != nil && a.Fx == fx {
			a.Fx = 0
		}
		if b != nil && b.Fx == fx {
			b.Fx = 0
		}
	}
	// The script marks Taken after eventTick. Check the bags too so that
	// picking up the required item on the last tick wins the race.
	if c.Taken || c.Lit || c.Passed || r.s.Done || c.Shown && r.have(script.item) > 0 {
		clearSignal()
		r.nightEnd(id, false)
		return
	}
	if !c.Shown || r.s.Phase != proto.PhaseStop || r.ch.Track.Stops[r.s.Stop].ID != "station" || !r.eventPair() || !r.lateReady() {
		clearSignal()
		return
	}
	if a == nil && !s.Seen {
		a, b = r.lateTargets(id)
		if a == nil || (id == 10 || id == 12) && b == nil {
			return
		}
		s.A = a.ID
		if b != nil {
			s.B = b.ID
		}
	}
	if !s.Seen {
		if id == 9 {
			near := r.d.deck.Scene[id].Near
			p, q := r.g.Players[0], r.g.Players[1]
			if (p.Frame != 0 || between(p.Entity, a) > near) && (q.Frame != 0 || between(q.Entity, a) > near) {
				return
			}
		}
		r.nightSeen(id)
		r.lateHint(id)
	}
	if a == nil || s.B != 0 && b == nil || a.State&buildBroken != 0 && a.Kind == proto.KindBuild {
		clearSignal()
		r.nightEnd(id, false)
		return
	}
	if a.Fx != 25 {
		a.Fx = fx
	}
	if b != nil {
		b.Fx = fx
	}
	p := r.lateHolding(id, a, b)
	if p == nil {
		s.Held = 0
		return
	}
	d := &r.d.deck.Scene[id]
	s.Held += float64(dt)
	if s.Held < d.Hold {
		return
	}
	clearSignal()
	r.nightEnd(id, true)
	r.emit(ev{what: proto.WhatClick, src: a.ID, at: a})
	switch id {
	case 9:
		r.s.Night.Rest = max(r.s.Night.Rest, r.g.Now+d.Rest)
	case 10:
		r.s.Engine.Pressure = min(r.d.train.Boiler.Pressure, r.s.Engine.Pressure+d.Reward)
	case 11:
		for _, u := range r.g.Players {
			h := hero(u)
			h.Warmth = min(r.d.Hero.Warmth, h.Warmth+d.Reward)
		}
	case 12:
		r.gain(p, r.d.events.bandage, uint16(d.Reward))
	}
}
