package rules

import (
	"fmt"
	"slices"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The first two chapters have at most one stop and one ride encounter.
// Timed threats wait for the radio. Optional fittings at a stop remain
// usable during speech. Leaving the stop closes the offer for good.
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
	case 2:
		for _, id := range r.s.Deck.Plan[1] {
			switch id {
			case 5, 6:
				r.earlyStop(id, float64(dt))
			case 7, 8:
				r.earlyRide(id, float64(dt))
			}
		}
	}
}

func (r *Rules) pairReady() bool {
	if !r.eventPair() || r.s.Night.Rescue > r.g.Now || r.s.Wipe > 0 {
		return false
	}
	for _, p := range r.g.Players {
		// Join marks Gone before heroes starts the return grace period.
		if h := hero(p); h.Gone || h.back > 0 {
			return false
		}
	}
	return true
}

func (r *Rules) earlyReady() bool {
	return r.pairReady() && r.radioQuiet()
}

// Speech defers new timed tasks and penalties. A mark already on screen
// can still be answered, including with a personal item.
func (r *Rules) radioQuiet() bool {
	if r.s.Air.Free > r.g.Now {
		return false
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
		} else if !show && (e.Fx == fx || id == 5 && e.Fx == tradeReady) {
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
	if !r.earlyReady() {
		r.s.Deck.Scene[id].Pending = true
		return
	}
	r.earlyHint(id)
}

func draftHint(frame uint8, open bool) string {
	if frame == 3 {
		if open {
			return "hint.night_7_open_shop"
		}
		return "hint.night_7_shop"
	}
	if open {
		return "hint.night_7_open"
	}
	return "hint.night_7"
}

func (r *Rules) earlyHint(id uint8) {
	e := r.g.Get(r.s.Deck.Scene[id].A)
	key := fmt.Sprintf("hint.night_%d", id)
	if id == 4 && e != nil && e.Frame == 3 {
		key = "hint.night_4_shop"
	}
	if id == 7 && e != nil {
		key = draftHint(e.Frame, e.State&buildOpen != 0)
	}
	r.emit(ev{what: proto.WhatToast, key: key, at: e})
}

func (r *Rules) earlyEnd(id uint8, won bool) {
	r.earlyMark(id, false)
	if won && id != 2 { // the two lamps already click together
		s := r.s.Deck.Scene[id]
		if e := r.g.Get(s.A); e != nil {
			r.emit(ev{what: proto.WhatClick, src: e.ID, at: e})
		}
		if id == 8 {
			if e := r.g.Get(s.B); e != nil {
				r.emit(ev{what: proto.WhatClick, src: e.ID, at: e})
			}
		}
	}
	r.nightEnd(id, won)
	switch {
	case id == 4 && won:
		r.emit(ev{what: proto.WhatToast, key: "hint.night_palm_rest"})
	case id == 4:
		r.emit(ev{what: proto.WhatToast, key: "hint.night_palm_miss"})
	case id == 7 && !won: // warmHands already tells them about a win
		r.emit(ev{what: proto.WhatToast, key: "hint.night_draft_miss"})
	}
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
	if !r.pairReady() {
		if s.Seen {
			r.earlyMark(id, false)
		}
		return
	}
	if id == 2 {
		r.earlyLamps(dt)
	} else {
		r.earlyGround(id, dt)
	}
	// A solved trade or a departed train must never replay an invitation.
	if s.Pending && !s.Done && r.earlyReady() {
		s.Pending = false
		r.earlyHint(id)
	}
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
		if p.Frame != l.Frame || r.onRoof(p.Entity) || hyp(p.X-l.X, p.Z-l.Z) > d.Range {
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

// Halt runs after the event hooks. Finish live cues here because the
// host can travel to the next chapter without another tick of this one.
func (r *Rules) endRideSignals() {
	if r.s.Events.Glass.Window != 0 {
		r.glassTick(false, 0)
	}
	for _, id := range [...]uint8{4, 7, 8} {
		if s := &r.s.Deck.Scene[id]; s.Seen && !s.Done {
			r.earlyEnd(id, false)
		}
	}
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
	// Remember a draft opened on the way to a marked, initially closed
	// door. A real close counts even if the radio delayed the response.
	if id == 7 && s.Seen && s.B == 0 {
		if door := r.g.Get(s.A); door != nil && door.State&buildOpen != 0 {
			s.B = door.ID
		}
	}
	// The grace period for the first fight starts at departure, even
	// when the radio is busy. The response clock starts at the cue.
	if !s.Seen && r.eventPair() && (r.s.Phase == proto.PhaseRide || r.s.Phase == proto.PhaseDepart) {
		s.Left += dt
	}
	if !r.pairReady() || !s.Seen && !r.radioQuiet() {
		if s.Seen {
			r.earlyMark(id, false)
		}
		return
	}
	if !s.Seen {
		if s.At == 0 {
			s.At = span[0] + (span[1]-span[0])*r.drawNight(int(id)).Float32()
		}
		if r.s.Engine.S < s.At || !r.glassMoving() || s.Left < r.d.events.Glass.Quiet && (r.count.attackers > 0 || r.s.Night.Contact || r.fighting()) {
			return
		}
		if !r.earlyTargets(id) {
			return
		}
		s.Left = d.Time
		r.earlyStart(id)
		return
	}
	if !r.glassMoving() {
		r.earlyMark(id, false)
		return
	}
	r.earlyRespond(id, dt)
}
