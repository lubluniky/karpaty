package rules

import (
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

const (
	relayDim = 26
	relayOn  = 27
)

type relayDef struct {
	Delay, Interval, Window, Hold, Glow float64
	Under, Reach, Reward, Loss          float32
}

// Both countdowns stop with the chase. Wait runs from the start of one
// contact to the next, regardless of how quickly the first was answered.
type relayState struct {
	Kind             uint8
	Solved           int
	Order            [2]uint8 // both zero for a game without a choice
	Count            int
	Lamp             uint16
	Wait, Left, Glow float64
	Lit              [2]float64 // continuous light, separately for each seat
}

func (c *pass) chooseRelay() {
	r, s := c.r, &c.s.Relay
	r.dealNight()
	if s.Order[0] != 0 {
		if s.Kind == 0 {
			// Old saves only knew the two lamps. Preserve even a partly lit one.
			s.Kind = 13
			r.s.Deck.Plan[3] = [2]uint8{13}
			if s.Count > 0 {
				old := &r.s.Deck.Scene[13]
				old.Seen = true
				old.Done = s.Count == len(s.Order) && s.Left <= 0
				if s.Glow > 0 {
					s.Solved = 1
				}
			}
		}
		return
	}
	id := r.s.Deck.Plan[3][0]
	if id < 13 || id > 16 {
		return
	}
	s.Kind, s.Order = id, [2]uint8{2, 3}
	if id == 16 || r.drawNight(int(id)).Intn(2) != 0 {
		s.Order = [2]uint8{3, 2}
	}
	s.Wait = c.def.Relay.Delay
}

// Fx is not in the snapshot. Restoring it must not replay a hint or a reward.
func (c *pass) showRelay() {
	s := &c.s.Relay
	l := c.r.g.Get(s.Lamp)
	if l == nil || l.Fx == 25 {
		return
	}
	fx := uint8(relayDim)
	if s.Kind >= 14 {
		fx = 60 + s.Kind - 14
	}
	switch {
	case s.Left > 0:
		l.Fx = fx
	case s.Glow > 0:
		l.Fx = relayOn
	case l.Fx == fx || l.Fx == relayOn:
		l.Fx = 0
	}
}

func (c *pass) resetRelay() {
	s := &c.s.Relay
	// Keep paid or expired contacts across retries. A blackout interrupts
	// the current one without charging for it or replaying an earlier reward.
	if c.r.s.Engine.S >= c.def.Chase.Away {
		c.r.nightEnd(s.Kind, false)
	} else if s.Left > 0 {
		s.Count--
	}
	s.Left, s.Glow = 0, 0
	c.showRelay()
	s.Lamp, s.Wait, s.Lit = 0, c.def.Relay.Delay, [2]float64{}
}

func (c *pass) relayFitting(frame uint8) *game.Entity {
	switch c.s.Relay.Kind {
	case 15:
		if e := c.r.lateFitting(frame, "window"); e != nil {
			return e
		}
		return c.r.lateFitting(5-frame, "window")
	case 16:
		if frame == 3 {
			return c.r.lateFitting(frame, "workbench")
		}
		return c.r.lateFitting(frame, "bench")
	default:
		return c.r.lateFitting(frame, "lamp")
	}
}

// Each contact is a new task. Name the actual car even if all the
// windows on the intended side have already broken.
func relayKey(kind, frame uint8) string {
	keys := [4][2]string{
		{"hint.night_relay_home", "hint.night_relay_shop"},
		{"hint.night_14", "hint.night_14_shop"},
		{"hint.night_15", "hint.night_15_shop"},
		{"hint.night_16", "hint.night_16_shop"},
	}
	return keys[kind-13][frame-2]
}

func (c *pass) relayHint(l *game.Entity) {
	c.r.emit(ev{what: proto.WhatToast, key: relayKey(c.s.Relay.Kind, l.Frame), at: l})
}

func (c *pass) startRelay() {
	r, s, d := c.r, &c.s.Relay, &c.def.Relay
	frame := s.Order[s.Count]
	s.Count++
	s.Wait = d.Interval
	l := c.relayFitting(frame)
	if l == nil {
		if s.Count == len(s.Order) {
			r.nightEnd(s.Kind, false)
		}
		return
	}
	r.s.Deck.Scene[s.Kind].Pending = false
	s.Lamp, s.Left, s.Lit = l.ID, d.Window, [2]float64{}
	c.showRelay()
	c.relayHint(l)
	r.nightSeen(s.Kind)
	r.log("night:relay", nil)
}

func (c *pass) relayTick(dt float32) {
	r, s, d := c.r, &c.s.Relay, &c.def.Relay
	if s.Order[0] == 0 || c.s.Stage != stageLeft || c.s.Grace > 0 || !r.lateReady() {
		return
	}
	if s.Glow > 0 {
		if s.Glow -= float64(dt); s.Glow <= 0 {
			c.showRelay()
			s.Lamp = 0
		}
	}
	if r.s.Deck.Scene[s.Kind].Done {
		return
	}
	quiet := r.radioQuiet()
	if quiet && s.Count < len(s.Order) {
		s.Wait -= float64(dt)
		if s.Wait <= 0 && r.moving() {
			c.startRelay()
			return
		}
	}
	if s.Left <= 0 {
		return
	}
	l := r.g.Get(s.Lamp)
	if l == nil || l.State&buildBroken != 0 || s.Kind == 15 && l.HP == 0 {
		if l != nil && l.Fx != 25 {
			l.Fx = 0
		}
		previous := l
		l = c.relayFitting(s.Order[s.Count-1])
		s.Lit = [2]float64{}
		if l == nil {
			s.Left, s.Lamp = 0, 0
			if s.Count == len(s.Order) {
				r.nightEnd(s.Kind, false)
			}
			return
		}
		s.Lamp = l.ID
		changedCar := previous == nil || previous.Frame != l.Frame
		if s.Kind == 15 {
			// A new window needs time to aim and hold. Allow the full trip
			// across cars and keep the next contact from cutting it short.
			if changedCar {
				s.Left = d.Window
			} else {
				s.Left = max(s.Left, 2*r.d.deck.Scene[s.Kind].Hold)
			}
			s.Wait = max(s.Wait, s.Left+d.Glow)
		}
		if changedCar {
			r.s.Deck.Scene[s.Kind].Pending = true
		}
	}
	if scene := &r.s.Deck.Scene[s.Kind]; scene.Pending && quiet {
		scene.Pending = false
		c.relayHint(l)
	}
	c.showRelay()
	var lit [2]float64
	spec := r.d.deck.Scene[s.Kind]
	for i, p := range r.g.Players {
		var ok bool
		hold := spec.Hold
		switch s.Kind {
		case 13:
			ok = r.beams[i].on && r.nearRelay(p, l, d.Under)
			hold = d.Hold
		case 14:
			ok = hero(p).Off && r.nearRelay(p, l, spec.Range)
		case 15:
			ok = !r.onRoof(p.Entity) && r.eventLight(i, l, spec.Range)
		case 16:
			ok = r.lateStill(p, l, spec.Range)
		}
		if ok {
			seat := p.Hero & 1
			lit[seat] = s.Lit[seat] + float64(dt)
			if lit[seat] >= hold {
				c.answerRelay(p)
				return
			}
		}
	}
	s.Lit = lit
	if !quiet {
		return
	}
	if s.Left -= float64(dt); s.Left <= 0 {
		e := &r.s.Engine
		if r.g.World.Mode == 2 && e.Pressure > c.def.Booth.Pressure {
			e.Pressure = max(c.def.Booth.Pressure, e.Pressure-d.Loss)
		}
		c.showRelay()
		s.Lamp = 0
		if s.Count == len(s.Order) {
			r.nightEnd(s.Kind, false)
		}
		r.emit(ev{what: proto.WhatToast, key: "hint.night_relay_miss"})
	}
}

func (r *Rules) nearRelay(p *game.Player, l *game.Entity, radius float32) bool {
	return l != nil && p.Frame == l.Frame && r.up(p) && !r.onRoof(p.Entity) && hyp(p.X-l.X, p.Z-l.Z) <= radius && r.doorsOpen(l.Frame, p.Z, l.Z)
}

func (r *Rules) relayAbility(p *game.Player) {
	c, ok := r.play.(*pass)
	if !ok || c.s.Stage != stageLeft || c.s.Relay.Kind != 13 || c.s.Relay.Left <= 0 || c.s.Grace > 0 || c.absent() || !r.lateReady() {
		return
	}
	l := r.g.Get(c.s.Relay.Lamp)
	if r.nearRelay(p, l, c.def.Relay.Reach) && l.State&buildBroken == 0 {
		c.answerRelay(p)
	}
}

func (c *pass) answerRelay(p *game.Player) {
	r, s := c.r, &c.s.Relay
	s.Left = 0
	if s.Kind == 13 {
		s.Glow = c.def.Relay.Glow
	} else if e := r.g.Get(s.Lamp); e != nil {
		r.emit(ev{what: proto.WhatClick, src: e.ID, at: e})
	}
	r.s.Deck.Scene[s.Kind].Pending = false
	s.Solved++
	reward := c.def.Relay.Reward
	if s.Count == len(s.Order) {
		if s.Kind == 14 || s.Kind == 16 {
			if other := r.mate(p); other != nil && r.lateCab(other) {
				reward += r.d.deck.Scene[s.Kind].Reward
				r.log("night:driver", other)
			}
		}
		r.nightEnd(s.Kind, s.Solved == len(s.Order))
	}
	e := &r.s.Engine
	e.Pressure = min(r.d.train.Boiler.Pressure, e.Pressure+reward)
	c.showRelay()
	if s.Glow <= 0 {
		s.Lamp = 0
	}
	r.emit(ev{what: proto.WhatToast, key: "hint.night_relay_ok"})
}
