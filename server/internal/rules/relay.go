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
	Order            [2]uint8 // both zero for a game without a choice
	Count            int
	Lamp             uint16
	Wait, Left, Glow float64
	Lit              [2]float64 // continuous light, separately for each seat
}

func (c *pass) chooseRelay() {
	s := &c.s.Relay
	if s.Order[0] != 0 {
		return
	}
	for _, p := range c.r.g.Players {
		if p.Who != 0 {
			s.Order = [2]uint8{2, 3}
			if c.r.g.Rand.Intn(2) != 0 {
				s.Order = [2]uint8{3, 2}
			}
			s.Wait = c.def.Relay.Delay
			return
		}
	}
}

// Fx is not in the snapshot. Restoring it must not replay a hint or a reward.
func (c *pass) showRelay() {
	s := &c.s.Relay
	if l := c.r.g.Get(s.Lamp); l != nil && l.Type == c.r.d.lamp {
		switch {
		case s.Left > 0:
			l.Fx = relayDim
		case s.Glow > 0:
			l.Fx = relayOn
		case l.Fx == relayDim || l.Fx == relayOn:
			l.Fx = 0
		}
	}
}

func (c *pass) resetRelay() {
	s := &c.s.Relay
	s.Left, s.Glow = 0, 0
	c.showRelay()
	*s = relayState{Order: s.Order, Wait: c.def.Relay.Delay}
}

func (c *pass) startRelay() {
	r, s, d := c.r, &c.s.Relay, &c.def.Relay
	frame := s.Order[s.Count]
	s.Count++
	s.Wait = d.Interval
	for _, l := range r.fix[frame] {
		if l.Type != r.d.lamp || l.State&buildBroken != 0 {
			continue
		}
		s.Lamp, s.Left, s.Lit = l.ID, d.Window, [2]float64{}
		c.showRelay()
		key := "hint.night_relay_home"
		if frame == 3 {
			key = "hint.night_relay_shop"
		}
		r.emit(ev{what: proto.WhatToast, key: key})
		r.log("night:relay", nil)
		return
	}
}

func (c *pass) relayTick(dt float32) {
	r, s, d := c.r, &c.s.Relay, &c.def.Relay
	if s.Order[0] == 0 {
		return
	}
	if s.Glow > 0 {
		if s.Glow -= float64(dt); s.Glow <= 0 {
			c.showRelay()
			s.Lamp = 0
		}
	}
	if s.Count < len(s.Order) {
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
	var lit [2]float64
	for _, b := range r.beams {
		if b.on && r.nearRelay(b.p, l, d.Under) {
			i := b.p.Hero & 1
			lit[i] = s.Lit[i] + float64(dt)
			if lit[i] >= d.Hold {
				c.answerRelay()
				return
			}
		}
	}
	s.Lit = lit
	if s.Left -= float64(dt); s.Left <= 0 {
		e := &r.s.Engine
		if r.g.World.Mode == 2 && e.Pressure > c.def.Booth.Pressure {
			e.Pressure = max(c.def.Booth.Pressure, e.Pressure-d.Loss)
		}
		c.showRelay()
		s.Lamp = 0
		r.emit(ev{what: proto.WhatToast, key: "hint.night_relay_miss"})
	}
}

func (r *Rules) nearRelay(p *game.Player, l *game.Entity, radius float32) bool {
	return l != nil && p.Frame == l.Frame && r.up(p) && !r.onRoof(p.Entity) && hyp(p.X-l.X, p.Z-l.Z) <= radius
}

func (r *Rules) relayAbility(p *game.Player) {
	c, ok := r.play.(*pass)
	if !ok || c.s.Stage != stageLeft || c.s.Relay.Left <= 0 || c.s.Grace > 0 || c.absent() {
		return
	}
	if r.nearRelay(p, r.g.Get(c.s.Relay.Lamp), c.def.Relay.Reach) {
		c.answerRelay()
	}
}

func (c *pass) answerRelay() {
	r, s := c.r, &c.s.Relay
	s.Left, s.Glow = 0, c.def.Relay.Glow
	e := &r.s.Engine
	e.Pressure = min(r.d.train.Boiler.Pressure, e.Pressure+c.def.Relay.Reward)
	c.showRelay()
	r.emit(ev{what: proto.WhatToast, key: "hint.night_relay_ok"})
}
