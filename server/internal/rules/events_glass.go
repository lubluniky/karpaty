package rules

import (
	"cmp"
	"slices"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func (r *Rules) glassMode() glassMode {
	if r.g.World.Mode == 2 {
		return r.d.events.Glass.Hard
	}
	return r.d.events.Glass.Calm
}

func (r *Rules) glassQuiet() bool {
	if r.s.Phase != proto.PhaseRide || !r.moving() || r.s.Night.Rescue > r.g.Now {
		return false
	}
	for _, line := range r.s.Air.Queue {
		if line.At <= r.g.Now && (line.Name == "asked" || line.Name == "answer" || line.Scene != "") {
			return false
		}
	}
	return true
}

func (r *Rules) glassLive(w *game.Entity) bool {
	return w.HP > 0 && w.State&buildBroken == 0 && r.glassQuiet() && r.earlyReady()
}

func (r *Rules) endGlass(w *game.Entity) {
	s := &r.s.Events.Glass
	s.Window, s.Done = 0, true
	if w != nil && (w.Fx == 23 || w.Fx == 24) {
		w.Fx = 0
	}
}

func (r *Rules) clearGlass(w *game.Entity, p *game.Player) {
	r.endGlass(w)
	r.nightEnd(3, true)
	r.s.Night.Rest = max(r.s.Night.Rest, r.g.Now+r.d.events.Glass.Rest)
	r.emit(ev{what: proto.WhatToast, key: "hint.night_glass", at: w})
	r.log("night:clear", p)
}

// Roll before reaching the stretch, including the choice among intact
// windows. Save the draw: a restart or a different RNG on load cannot
// move the encounter. Do not spend a draw for an old, unselected crew.
func (r *Rules) glassTick(pair bool, dt float64) {
	s, d := &r.s.Events.Glass, &r.d.events.Glass
	if s.Done {
		return
	}
	if s.Window != 0 {
		w := r.g.Get(s.Window)
		if w == nil || w.HP == 0 || w.State&buildBroken != 0 || r.s.Done || r.s.Phase != proto.PhaseRide {
			r.endGlass(w)
			r.nightEnd(3, false)
			r.log("night:cancel", nil)
			return
		}
		// Silence, a missing seat and return grace pause the same window.
		// Never carry half a beam or count the unattended time as a miss.
		if !pair || !r.glassLive(w) {
			s.Until += dt
			s.Held = 0
			if w.Fx == 23 || w.Fx == 24 {
				w.Fx = 0
			}
			return
		}
		var by *game.Player
		for i, p := range r.g.Players {
			if r.eventLight(i, w, d.Range) {
				by = p
				break
			}
		}
		if by != nil {
			s.Held += dt
			if s.Held >= d.Hold {
				r.clearGlass(w, by)
				return
			}
		} else {
			s.Held = 0
		}
		if w.Fx != 25 {
			w.Fx = 23
			if by != nil {
				w.Fx = 24
			}
		}
		if r.g.Now+1e-6 >= s.Until {
			r.endGlass(w)
			// A sound without an attacker. smash needs a non-nil source, and
			// source ID zero lets the client use the position of the glass.
			hp, boards := w.HP, fixed(w).Boards
			r.smash(w, r.glassMode().Damage, &game.Entity{})
			if w.HP < hp || fixed(w).Boards < boards {
				r.emit(ev{what: proto.WhatToast, key: "hint.night_crack", at: w})
			}
			r.nightEnd(3, false)
			r.log("night:miss", nil)
		}
		return
	}
	// As in earlyRide, speech delays the cue without extending the
	// first-fight grace period. A live window still pauses above.
	if pair && (r.s.Phase == proto.PhaseDepart || r.s.Phase == proto.PhaseRide) {
		s.Riding += dt
	}
	if !pair || !r.earlyReady() {
		return
	}
	span := d.Track[r.g.World.Chapter-1]
	// The draw sets the earliest cue. Dialogue or a rescue can delay it
	// beyond the interval, but never into a different stretch of track.
	if r.s.Deck.Legacy && r.s.Engine.S > span[1] || !r.s.Deck.Legacy && (r.s.Done || r.s.Stop != 0 || r.s.Phase == proto.PhaseArrive) {
		s.Done = true
		return
	}
	if s.At == 0 {
		rng := r.drawNight(3)
		s.At = span[0] + (span[1]-span[0])*rng.Float32()
		s.Pick = rng.Int()
	}
	if r.s.Engine.S < s.At || !r.glassQuiet() || s.Riding < d.Quiet && (r.count.attackers > 0 || r.s.Night.Contact || r.fighting()) {
		return
	}
	var intact []*game.Entity
	for _, w := range r.wins {
		if w.Frame >= 2 && w.HP > 0 && w.State&buildBroken == 0 {
			intact = append(intact, w)
		}
	}
	if len(intact) == 0 {
		s.Done = true
		return
	}
	// Start rebuilds r.wins by ID after a save. Before saving, reused
	// IDs can put the same windows in a different order.
	slices.SortFunc(intact, func(a, b *game.Entity) int { return cmp.Compare(a.ID, b.ID) })
	w := intact[s.Pick%len(intact)]
	s.Window, s.Until = w.ID, r.g.Now+r.glassMode().Time
	if w.Fx != 25 {
		w.Fx = 23
	}
	key := [2]string{"hint.night_home", "hint.night_shop"}[w.Frame-2]
	r.emit(ev{what: proto.WhatToast, key: key, at: w})
	if !r.s.Deck.Legacy {
		r.nightSeen(3)
	}
	r.log("night:glass", nil)
}
