package rules

import (
	"fmt"
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The two values of Upgrade are the frames of the chests. Only Upgrade
// travels. A spent guard retains the window ID even after the shake ends.
type eventState struct {
	Upgrade uint8
	Guards  [2]struct {
		Window uint16
		Until  float64
	}
	Cache            uint16
	Noticed, Found   bool
	Light, Gap       float64
	Chests, Answered bool
	Aim              [2]struct {
		Frame uint8
		Held  float64
	}
	Glass struct {
		At                  float32
		Pick                int
		Riding, Held, Until float64
		Window              uint16
		Done                bool
	}
}

type glassMode struct {
	Time   float64
	Damage float32
}

type eventDef struct {
	Cache struct {
		Spots         [3][2]string
		Face, Range   float32
		Hold, Grace   float64
		Coal, Bandage uint16
	}
	Chest struct {
		Range float32
		Hold  float64
	}
	Heat  struct{ Fire, Range, Stamina, Warmth float32 }
	Guard float64
	Glass struct {
		Track             [2][2]float32
		Quiet, Hold, Rest float64
		Range, Answer     float32
		Calm, Hard        glassMode
	}
	coal, bandage uint16
}

func (d *eventDef) validate(all *data) error {
	c, h, g := d.Cache, d.Heat, d.Glass
	if c.Face <= 0 || c.Range <= 0 || c.Hold <= 0 || c.Grace < 0 || c.Coal == 0 || c.Bandage == 0 || d.Chest.Range <= 0 || d.Chest.Hold <= 0 ||
		h.Fire <= 0 || h.Range <= 0 || h.Stamina <= 0 || h.Warmth <= 0 || d.Guard <= 0 || g.Quiet <= 0 || g.Hold <= 0 || g.Rest <= 0 || g.Range <= 0 || g.Answer <= 0 ||
		g.Calm.Time <= g.Hold || g.Hard.Time <= g.Hold || g.Calm.Damage < 1 || g.Hard.Damage < 1 {
		return fmt.Errorf("night-events.json: missing or invalid event settings")
	}
	for i, pair := range c.Spots {
		if pair[0] == "" || pair[1] == "" || pair[0] == pair[1] {
			return fmt.Errorf("night-events.json: need two spots for chapter %d", i+1)
		}
	}
	for i, span := range g.Track {
		if span[0] <= 0 || span[1] <= span[0] {
			return fmt.Errorf("night-events.json: invalid track interval for chapter %d", i+1)
		}
	}
	var err error
	if d.coal, err = all.item("coal"); err != nil {
		return err
	}
	d.bandage, err = all.item("bandage")
	return err
}

func (r *Rules) eventPair() bool {
	p := r.g.Players
	return len(p) == 2 && (p[0].Who != 0 || p[1].Who != 0) &&
		!r.s.Done && r.s.Phase != proto.PhaseArrive && !r.hush() &&
		r.up(p[0]) && r.up(p[1]) && !p[0].Paused && !p[1].Paused
}

// A direct beam, not a lingering effect or a lit car. through() is for
// monsters only. Looking at a fitting must never replace its Fixed data.
func (r *Rules) eventLight(i int, e *game.Entity, reach float32) bool {
	b := &r.beams[i]
	if !b.on || b.p.Frame != e.Frame {
		return false
	}
	dx, dz := e.WX-b.x, e.WZ-b.z
	d := hyp(dx, dz)
	if d > min(reach, b.reach) || dx*b.sin+dz*b.cos < d*b.cone2 {
		return false
	}
	if e.Frame == 0 {
		// The map points are inside the solid model (2.5 cm for the
		// stove). Trace to its front face, keeping aim and range on the prop.
		sy, cy := math.Sincos(float64(e.Yaw))
		face := game.Entity{WX: e.WX + r.d.events.Cache.Face*float32(sy), WZ: e.WZ + r.d.events.Cache.Face*float32(cy)}
		return r.sees(b.p, &face, d)
	}
	return b.p.Y < r.d.train.Frames[e.Frame-1].Roof && r.doorsOpen(e.Frame, b.p.Z, e.Z)
}

func (r *Rules) eventTick(dt float32) {
	r.dealNight()
	r.guardFx()
	if r.g.World.Chapter > 4 {
		return
	}
	pair := r.eventPair()
	if r.dealt(1) || r.s.Deck.Legacy && r.g.World.Chapter <= 3 {
		r.cacheTick(pair, float64(dt))
	}
	r.chestTick(pair, float64(dt))
	if r.dealt(3) || r.s.Deck.Legacy && r.g.World.Chapter <= 2 {
		r.glassTick(pair, float64(dt))
	}
}

func (r *Rules) cacheOpen() bool {
	switch r.g.World.Chapter {
	case 1:
		return r.questDone("axe") && !r.s.Fired["depart"] && r.s.Phase == proto.PhaseStop
	case 2:
		return !r.s.Fired["depart"] && r.s.Phase == proto.PhaseStop
	case 3:
		return r.s.Ch3 != nil && r.s.Ch3.Shown && !r.s.Ch3.Taken
	}
	return false
}

func (r *Rules) cacheTick(pair bool, dt float64) {
	s, d := &r.s.Events, &r.d.events
	if s.Found {
		return
	}
	// Save the draw as soon as the pair starts playing, even if they
	// save before they have the tool. A restored RNG starts at a new seed.
	ids := d.Cache.Spots[r.g.World.Chapter-1]
	if pair && s.Cache == 0 {
		i := r.drawNight(1).Intn(len(ids))
		e := r.prop(ids[i])
		if e == nil {
			e = r.prop(ids[1-i])
		}
		if e == nil {
			s.Found = true
			return
		}
		s.Cache = e.ID
	}
	e := r.g.Get(s.Cache)
	if e == nil {
		return
	}
	if !pair || !r.cacheOpen() {
		if r.s.Fired["depart"] {
			r.nightEnd(1, false)
		}
		s.Light, s.Gap = 0, 0
		if e.Fx == 20 {
			e.Fx = 0
		}
		return
	}
	if !s.Noticed {
		s.Noticed = true
		if !r.s.Deck.Legacy {
			r.nightSeen(1)
		}
		key := "hint.night_together"
		if r.g.World.Chapter == 1 {
			key = "hint.night_sign"
			if r.nameOf(e) == ids[1] {
				key = "hint.night_stove"
			}
		}
		r.emit(ev{what: proto.WhatToast, key: key})
		r.log("night:cache", nil)
	}
	// The older chapter and its saves use an offset from the platform,
	// metres from the sign built into the model. Reattach only the chosen
	// prop, leaving the neighbouring note and the loot where they were.
	if e.Fx != 20 && r.g.World.Chapter == 1 && r.nameOf(e) == "sign" {
		if q, ok := r.g.Point("sign"); ok {
			r.g.SetFrame(e, 0, q.X, q.Y-r.g.Height(q.X, q.Z), q.Z)
			e.Yaw = q.Yaw
		}
	}
	e.Fx = 20
	a, b := r.eventLight(0, e, d.Cache.Range), r.eventLight(1, e, d.Cache.Range)
	if !a || !b {
		s.Gap += dt
		if !a && !b || r.g.World.Mode == 2 || s.Gap > d.Cache.Grace+1e-6 {
			s.Light = 0
		}
		return
	}
	s.Gap = 0
	s.Light += dt
	if s.Light < d.Cache.Hold {
		return
	}
	s.Found, e.Fx = true, 0
	r.nightEnd(1, true)
	for _, p := range r.g.Players {
		if p.Hero == 0 {
			r.gain(p, d.coal, d.Cache.Coal)
		} else {
			r.gain(p, d.bandage, d.Cache.Bandage)
		}
	}
	r.emit(ev{what: proto.WhatToast, key: "hint.night_cache", at: e})
	r.log("night:found", nil)
}

func (r *Rules) offerChests() bool {
	return r.s.Events.Upgrade == 0 && (r.g.World.Chapter == 1 && r.questDone("wood") ||
		r.g.World.Chapter == 2 && r.s.Ch2 != nil && r.s.Ch2.Open && r.s.Phase == proto.PhaseStop && !r.s.Fired["depart"])
}

func (r *Rules) eventChest(frame uint8) *game.Entity {
	for _, e := range r.fix[frame] {
		if fixed(e).Place == "chest" {
			return e
		}
	}
	return nil
}

func (r *Rules) closeChests() {
	for frame := uint8(2); frame <= 3; frame++ {
		if e := r.eventChest(frame); e != nil && e.Fx == 19+frame {
			e.Fx = 0
		}
	}
	for i := range r.s.Events.Aim {
		a := &r.s.Events.Aim[i]
		a.Frame, a.Held = 0, 0
	}
}

func (r *Rules) chestTick(pair bool, dt float64) {
	s := &r.s.Events
	if s.Upgrade != 0 {
		return
	}
	if !pair || !r.offerChests() {
		if s.Chests {
			r.closeChests()
		}
		return
	}
	if !s.Chests {
		s.Chests = true
		r.emit(ev{what: proto.WhatToast, key: "hint.night_chests"})
		r.log("night:chests", nil)
	}
	var boxes [game.Frames]*game.Entity
	for f := uint8(2); f <= 3; f++ {
		if e := r.eventChest(f); e != nil {
			boxes[f], e.Fx = e, 19+f
		}
	}
	for i, p := range r.g.Players {
		a := &s.Aim[p.Hero]
		e := boxes[p.Frame]
		if e == nil || !r.eventLight(i, e, r.d.events.Chest.Range) {
			a.Frame, a.Held = 0, 0
			continue
		}
		if a.Frame != p.Frame {
			a.Frame, a.Held = p.Frame, 0
		}
		a.Held += dt
		if a.Held >= r.d.events.Chest.Hold && !s.Answered {
			s.Answered = true
			r.emit(ev{what: proto.WhatBang, src: e.ID, at: e})
			r.emit(ev{what: proto.WhatToast, key: "hint.night_answer"})
		}
	}
}

func (r *Rules) eventAbility(p *game.Player) {
	if p.Frame == 0 || r.g.World.Chapter > 2 || !r.eventPair() {
		return
	}
	s := &r.s.Events
	if w := r.g.Get(s.Glass.Window); w != nil && w.Frame == p.Frame && between(p.Entity, w) <= r.d.events.Glass.Answer && r.glassLive(w) {
		r.clearGlass(w, p)
	}
	if !s.Chests || !r.offerChests() {
		return
	}
	for i, other := range r.g.Players {
		a := s.Aim[other.Hero]
		if other == p || a.Frame != other.Frame || a.Held < r.d.events.Chest.Hold {
			continue
		}
		// Input can move or switch off the other light between two server ticks.
		r.light()
		e := r.eventChest(a.Frame)
		if e == nil || !r.eventLight(i, e, r.d.events.Chest.Range) {
			continue
		}
		s.Upgrade = a.Frame
		r.closeChests()
		r.emit(ev{what: proto.WhatToast, key: [2]string{"hint.night_heat", "hint.night_frames"}[a.Frame-2]})
		r.log([2]string{"night:heat", "night:frames"}[a.Frame-2], p)
		return
	}
}

func (r *Rules) heatRest(p *game.Player, dt float32) {
	d := &r.d.events.Heat
	if r.s.Events.Upgrade != 2 || p.Frame != 1 || !r.up(p) || r.s.Engine.Fire < d.Fire || r.gauges.fire == nil ||
		p.Y >= r.d.train.Frames[0].Roof || between(p.Entity, r.gauges.fire) > d.Range {
		return
	}
	h := hero(p)
	h.Stamina = min(r.d.Hero.Stamina, h.Stamina+dt*d.Stamina)
	h.Warmth = min(r.d.Hero.Warmth, h.Warmth+dt*d.Warmth)
}

func (r *Rules) frameGuard(e *game.Entity) bool {
	s := &r.s.Events
	if s.Upgrade != 3 || e == nil || e.Frame < 2 || e.Frame > 3 || e.Type != r.d.window || e.HP == 0 || e.State&(buildBroken|buildOpen) != 0 {
		return false
	}
	g := &s.Guards[e.Frame-2]
	if g.Window != 0 {
		return false
	}
	g.Window, g.Until = e.ID, r.g.Now+r.d.events.Guard
	e.Fx = 25
	r.log("night:guard", nil)
	return true
}

func (r *Rules) guardFx() {
	if r.s.Events.Upgrade != 3 {
		return
	}
	for _, g := range r.s.Events.Guards {
		if e := r.g.Get(g.Window); e != nil {
			if r.g.Now+1e-6 < g.Until {
				e.Fx = 25
			} else if e.Fx == 25 {
				e.Fx = 0
			}
		}
	}
}
