package rules

import (
	"fmt"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The offer, the ready lid (+30) and the fitted mark (+10) share one
// index. Only the base code is saved in Mounted.
var partPlaces = [...]string{"firebox", "scheme", "woodbox", "bench", "workbench", "whistle", "clock", "coalbox"}

func partBit(fx uint8) uint8 { return 1 << (fx - 40) }

func (r *Rules) hasPart(fx uint8) bool {
	return r.g.World.Chapter <= 4 && (r.s.Deck.Parts&partBit(fx) != 0 ||
		fx == 40 && r.s.Events.Upgrade == 2 || fx == 41 && r.s.Events.Upgrade == 3)
}

// In old saves only the chosen car travelled. Chests itself did not,
// so it distinguishes a choice here from one carried into chapter 2.
func (r *Rules) importPart() {
	s, d := &r.s.Events, &r.s.Deck
	if s.Upgrade != 2 && s.Upgrade != 3 {
		return
	}
	fx := 38 + s.Upgrade
	slot := 0
	if r.g.World.Chapter == 2 && s.Chests {
		slot = 1
	}
	if d.Mounted[slot] == 0 && d.Parts&partBit(fx) == 0 {
		d.Mounted[slot] = fx
		d.Parts |= partBit(fx)
	}
	if int(r.g.World.Chapter) == slot+1 {
		s.Platform, s.Taken = 1, true
		if r.s.Stop > 0 {
			s.Platform = 2
		}
	}
	s.Upgrade = 0
}

// There are two decisions at most per chapter. A stop in open country
// does not count. At the signal the driver can brake well before the sign.
func (r *Rules) partStop() uint8 {
	// The helper follows a human's gaze. It must not supply either hand
	// of a permanent choice, even if a seat changes just before use.
	crew := r.g.Players
	if len(crew) != 2 || crew[0].Bot || crew[1].Bot {
		return 0
	}
	if r.s.Phase != proto.PhaseStop || r.s.Done || r.s.Night.Rescue > r.g.Now {
		return 0
	}
	stop := r.ch.Track.Stops[r.s.Stop]
	if stop.End {
		return 0
	}
	if c := r.s.Ch4; c != nil && (c.Stage == stageWarned || c.Stage == stageLocked && stop.ID != "booth") {
		return 1
	}
	if abs32(r.s.Engine.S-stop.S) > stop.Pocket {
		return 0
	}
	switch stop.ID {
	case "forest":
		if r.questDone("wood") {
			return 1
		}
	case "lisova":
		if r.s.Ch2 != nil && r.s.Ch2.Open {
			return 1
		}
	case "portal":
		return 1
	case "fallen", "station", "booth":
		return 2
	}
	return 0
}

func (r *Rules) drawParts(stop uint8) {
	var pool [8]uint8
	n := 0
	for i := range partPlaces {
		fx := uint8(40 + i)
		if !r.hasPart(fx) {
			pool[n] = fx
			n++
		}
	}
	if n < 2 {
		return
	}
	draw := r.drawNight(40 + int(stop))
	i := draw.Intn(n)
	a := pool[i]
	pool[i] = pool[n-1]
	s := &r.s.Events
	s.Offer = [2]uint8{a, pool[draw.Intn(n-1)]}
	s.Platform, s.Chests, s.Answered, s.Taken = stop, true, false, false
	s.ChestHint = false
	r.log("night:chests", nil)
}

func (r *Rules) closeChests() {
	s := &r.s.Events
	for i, fx := range s.Offer {
		if e := r.eventChest(uint8(i + 2)); e != nil && (e.Fx == fx || fx != 0 && e.Fx == fx+30 || e.Fx == 21+uint8(i)) {
			e.Fx = 0
		}
	}
	clear(s.Aim[:])
}

func (r *Rules) chestTick(pair bool, dt float64) {
	if r.g.World.Chapter > 4 {
		return
	}
	r.importPart()
	r.partMarks()
	s := &r.s.Events
	if r.s.Deck.Parts != 0 {
		r.partRest(pair, float32(dt))
	}
	stop := r.partStop()
	if !pair || stop == 0 || stop < s.Platform || stop == s.Platform && s.Taken {
		if s.Chests && !s.Taken {
			r.closeChests()
		}
		return
	}
	if stop != s.Platform {
		r.closeChests()
		r.drawParts(stop)
	}
	if stop == s.Platform {
		r.lightChests(dt)
	}
}

// Also called with zero elapsed time at the instant of use. A movement
// or a light switch can arrive between two simulation ticks.
func (r *Rules) lightChests(dt float64) {
	s, d := &r.s.Events, &r.d.events.Chest
	boxes := [game.Frames]*game.Entity{2: r.eventChest(2), 3: r.eventChest(3)}
	for i, fx := range s.Offer {
		if e := boxes[i+2]; e != nil {
			e.Fx = fx
		}
	}
	for i, p := range r.g.Players {
		a := &s.Aim[p.Hero]
		e := boxes[p.Frame]
		if e == nil || !r.eventLight(i, e, d.Range) || r.onRoof(p.Entity) {
			a.Frame, a.Held = 0, 0
			continue
		}
		if a.Frame != p.Frame {
			a.Frame, a.Held = p.Frame, 0
		}
		a.Held += dt
		if a.Held < d.Hold {
			continue
		}
		e.Fx = s.Offer[e.Frame-2] + 30
		if !s.Answered {
			s.Answered = true
			r.emit(ev{what: proto.WhatBang, src: e.ID, at: e})
			key := "hint.night_answer"
			if r.s.Deck.Mounted[r.g.World.Chapter-1] != 0 {
				key = "hint.night_replace_ready"
			}
			r.emit(ev{what: proto.WhatToast, key: key})
		}
	}
	// Give the lid's response priority if the radio goes quiet in
	// the middle of a beam. Neither speech nor distance delays the draw.
	if dt <= 0 || s.ChestHint || s.Answered || s.Aim[0].Held > 0 || s.Aim[1].Held > 0 || !r.radioQuiet() {
		return
	}
	for _, p := range r.g.Players {
		e := boxes[p.Frame]
		if e == nil || r.onRoof(p.Entity) || between(p.Entity, e) > d.Range || !r.doorsOpen(e.Frame, p.Z, e.Z) {
			continue
		}
		key := "hint.night_chests"
		if r.s.Deck.Mounted[r.g.World.Chapter-1] != 0 {
			key = "hint.night_replace"
		}
		r.emit(ev{what: proto.WhatToast, key: key})
		s.ChestHint = true
		return
	}
}

func (r *Rules) mountPart(p *game.Player, e *game.Entity) bool {
	s, d := &r.s.Events, &r.s.Deck
	if !s.Chests || s.Taken || s.Platform == 0 || r.g.World.Chapter > 4 || e.Frame < 2 || e.Frame > 3 || e != r.eventChest(e.Frame) {
		return false
	}
	if !r.eventPair() || r.partStop() != s.Platform {
		r.closeChests()
		return false
	}
	// DoWork and DoPick also reach operate. Only the explicit open
	// action with this chest as its target can spend the offer.
	a := &hero(p).now
	if a.Do != proto.DoUse || a.Has&proto.ActHasId == 0 || a.Id != e.ID {
		return false
	}
	if p.Frame != e.Frame || r.onRoof(p.Entity) || !r.reach(p, e) {
		return false
	}
	r.light()
	r.lightChests(0)
	other := s.Aim[1-p.Hero]
	if other.Frame != e.Frame || other.Held < r.d.events.Chest.Hold {
		return false
	}
	fx := s.Offer[e.Frame-2]
	slot := &d.Mounted[r.g.World.Chapter-1]
	if *slot != 0 {
		d.Parts &^= partBit(*slot)
	}
	*slot = fx
	d.Parts |= partBit(fx)
	s.Taken = true
	r.closeChests()
	r.partMarks()
	r.guardFx()
	r.emit(ev{what: proto.WhatToast, key: fmt.Sprintf("night.up%d.name", fx), at: e})
	r.log(fmt.Sprintf("night:up%d", fx), p)
	return true
}

// Short-lived signals on the same fitting take precedence. Recheck even
// on a quiet tick: the signal may just have ended, or a save was loaded.
func (r *Rules) partMarks() {
	if r.s.Deck.Parts == 0 {
		return
	}
	for _, car := range r.fix[1:] {
		for _, e := range car {
			if e.Fx >= 50 && e.Fx <= 57 && !r.hasPart(e.Fx-10) {
				e.Fx = 0
			}
			if e.Fx != 0 {
				continue
			}
			place := fixed(e).Place
			for i, name := range partPlaces {
				if place == name && r.hasPart(uint8(40+i)) {
					e.Fx = uint8(50 + i)
					break
				}
			}
		}
	}
}

func (r *Rules) partRest(pair bool, dt float32) {
	d := &r.d.deck.Parts
	if r.hasPart(44) && !r.hush() && !r.s.Done {
		for _, p := range r.g.Players {
			k := r.skill(p)
			if p.Frame != 3 || k.Ready <= r.g.Now || !r.up(p) || p.Paused || r.onRoof(p.Entity) {
				continue
			}
			for _, e := range r.fix[3] {
				if e.Type == r.d.lamp && e.State&(buildOn|buildBroken) == buildOn && between(p.Entity, e) <= d.Range && r.doorsOpen(3, p.Z, e.Z) {
					k.Ready = max(r.g.Now, k.Ready-float64(dt*(d.Drive-1)))
					r.showSkill(p)
					break
				}
			}
		}
	}
	if !pair || !r.hasPart(43) {
		return
	}
	for _, p := range r.g.Players {
		h := hero(p)
		if p.Frame != 2 || r.onRoof(p.Entity) || h.hands.on || h.frame != p.Frame || h.px != p.X || h.pz != p.Z {
			return
		}
	}
	a, b := r.g.Players[0], r.g.Players[1]
	for _, e := range r.fix[2] {
		if fixed(e).Place != "bench" || between(a.Entity, e) > d.Range || between(b.Entity, e) > d.Range || !r.doorsOpen(2, a.Z, e.Z) || !r.doorsOpen(2, b.Z, e.Z) {
			continue
		}
		for _, p := range r.g.Players {
			h := hero(p)
			if h.HP < d.Cap {
				h.HP = min(d.Cap, h.HP+d.Bench*dt)
			}
		}
		return // overlapping benches never multiply recovery
	}
}
