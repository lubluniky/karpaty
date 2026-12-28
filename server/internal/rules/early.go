package rules

import (
	"slices"
	"strconv"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The first two chapters have at most one stop and one ride encounter.
// Their clocks are play time: a call, a rescue or a missing seat suspends
// the effect and the countdown. Leaving the stop closes the offer for good.
func (r *Rules) earlyTick(dt float32) {
	if r.s.Deck.Legacy {
		return
	}
	switch r.g.World.Chapter {
	case 1:
		if r.dealt(2) {
			r.earlyStop(2, float64(dt))
		}
		if r.dealt(4) {
			r.earlyRide(4, float64(dt))
		}
	}
}

func (r *Rules) earlyReady() bool {
	if !r.eventPair() || r.s.Night.Rescue > r.g.Now || r.s.Air.Free > r.g.Now || r.s.Wipe > 0 {
		return false
	}
	for _, p := range r.g.Players {
		if hero(p).back > 0 {
			return false
		}
	}
	for _, q := range r.s.Air.Queue {
		if q.At <= r.g.Now && (q.Scene != "" || q.Name == "asked" || q.Name == "answer") {
			return false
		}
	}
	return true
}

func (r *Rules) earlyMark(id uint8, show bool) {
	s := &r.s.Deck.Scene[id]
	fx := id + 27
	if id == 2 {
		fx = 30
	}
	mark := func(e *game.Entity) {
		if e == nil {
			return
		}
		if show && e.Fx != 25 {
			e.Fx = fx
		} else if !show && e.Fx == fx {
			e.Fx = 0
		}
	}
	mark(r.g.Get(s.A))
	if id == 2 || id == 8 {
		mark(r.g.Get(s.B))
	}
}

func (r *Rules) earlyStart(id uint8) {
	r.nightSeen(id)
	r.earlyMark(id, true)
	r.emit(ev{what: proto.WhatToast, key: "hint.night_" + strconv.Itoa(int(id)), at: r.g.Get(r.s.Deck.Scene[id].A)})
}

func (r *Rules) earlyEnd(id uint8, won bool) {
	r.earlyMark(id, false)
	r.nightEnd(id, won)
}

func (r *Rules) earlyStop(id uint8, dt float64) {
	s := &r.s.Deck.Scene[id]
	if s.Done {
		return
	}
	if r.s.Stop != 0 || r.s.Fired["depart"] || r.s.Phase != proto.PhaseStop || r.s.Done {
		if s.Seen {
			r.earlyEnd(id, false)
		}
		return
	}
	if !r.earlyReady() {
		if s.Seen {
			r.earlyMark(id, false)
		}
		return
	}
	r.earlyLamps(dt)
}

func (r *Rules) earlyLamps(dt float64) {
	const id = 2
	s, d := &r.s.Deck.Scene[id], &r.d.deck.Scene[id]
	if !s.Seen {
		if !r.questDone("wood") {
			return
		}
		// Stable across a load even when the fittings are stored out of order.
		for _, frame := range []uint8{1, 3} {
			var lamp uint16
			for _, e := range r.fix[frame] {
				if e.Type == r.d.lamp && e.State&buildBroken == 0 && (lamp == 0 || e.ID < lamp) {
					lamp = e.ID
				}
			}
			if lamp == 0 {
				return
			}
			if frame == 1 {
				s.A = lamp
			} else {
				s.B = lamp
			}
		}
		r.earlyStart(id)
	}
	a, b := r.g.Get(s.A), r.g.Get(s.B)
	if a == nil || b == nil || (a.State|b.State)&buildBroken != 0 {
		r.earlyEnd(id, false)
		return
	}
	r.earlyMark(id, true)
	under := func(p *game.Player, l *game.Entity) bool {
		if !r.nearRelay(p, l, d.Range) {
			return false
		}
		for _, room := range r.d.train.Frames[p.Frame-1].Rooms {
			if p.X >= room.X[0] && p.X <= room.X[1] && p.Z >= room.Z[0] && p.Z <= room.Z[1] && l.Z >= room.Z[0] && l.Z <= room.Z[1] {
				return true
			}
		}
		return false
	}
	p, q := r.g.Players[0], r.g.Players[1]
	if !(under(p, a) && under(q, b) || under(p, b) && under(q, a)) {
		s.Held = 0
		return
	}
	s.Held += dt
	if s.Held >= d.Hold {
		for _, player := range r.g.Players {
			h := hero(player)
			h.Stamina = min(r.d.Hero.Stamina, h.Stamina+d.Reward)
		}
		for _, l := range []*game.Entity{a, b} {
			r.emit(ev{what: proto.WhatClick, src: l.ID, at: l})
		}
		r.earlyEnd(id, true)
	}
}

// Select only once, from stable IDs. The deck stream is independent of AI
// and loot, even if a save was made just before the train reached the mark.
func (r *Rules) earlyWindow(id, frame uint8) uint16 {
	var pool []uint16
	for _, w := range r.wins {
		if w.Frame >= 2 && (frame == 0 || w.Frame == frame) && w.HP > 0 && w.State&(buildBroken|buildOpen) == 0 && w.Fx == 0 {
			pool = append(pool, w.ID)
		}
	}
	if len(pool) == 0 {
		return 0
	}
	slices.Sort(pool)
	return pool[r.drawNight(int(id)*10+int(frame)).Intn(len(pool))]
}

func (r *Rules) earlyRide(id uint8, dt float64) {
	s, d := &r.s.Deck.Scene[id], &r.d.deck.Scene[id]
	if s.Done {
		return
	}
	span := r.d.events.Glass.Track[r.g.World.Chapter-1]
	if r.s.Done || r.s.Stop != 0 || r.s.Phase == proto.PhaseArrive || s.Seen && r.s.Phase == proto.PhaseStop {
		if s.Seen {
			r.earlyEnd(id, false)
		}
		return
	}
	if !r.earlyReady() {
		if s.Seen {
			r.earlyMark(id, false)
		}
		return
	}
	if !s.Seen {
		if r.s.Engine.S > span[1] {
			return
		}
		if s.At == 0 {
			s.At = span[0] + (span[1]-span[0])*r.drawNight(int(id)).Float32()
		}
		// As for the existing glass event, avoid the first fight. Left counts
		// motion before the signal, then time remaining until it expires.
		if r.s.Phase == proto.PhaseRide || r.s.Phase == proto.PhaseDepart {
			s.Left += dt
		}
		if r.s.Engine.S < s.At || !r.glassQuiet() || s.Left < r.d.events.Glass.Quiet && (r.count.attackers > 0 || r.s.Night.Contact || r.fighting()) {
			return
		}
		s.A = r.earlyWindow(id, 0)
		if s.A == 0 {
			return
		}
		s.Left = d.Time
		r.earlyStart(id)
		return
	}
	if !r.glassQuiet() {
		r.earlyMark(id, false)
		return
	}
	a := r.g.Get(s.A)
	if a == nil || a.HP == 0 || a.State&buildBroken != 0 {
		r.earlyEnd(id, false)
		return
	}
	r.earlyMark(id, true)
	if r.eventLight(0, a, d.Range) || r.eventLight(1, a, d.Range) {
		s.Held = 0
	} else {
		s.Held += dt
	}
	if s.Held >= d.Hold {
		r.s.Night.Rest = max(r.s.Night.Rest, r.g.Now+d.Rest)
		r.earlyEnd(id, true)
		return
	}
	s.Left -= dt
	if s.Left <= 1e-6 {
		r.earlyEnd(id, false)
		r.emit(ev{what: proto.WhatBang, dst: a.ID, at: a})
	}
}
