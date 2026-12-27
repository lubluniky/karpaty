package rules

import (
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Bits of State of a build.
const (
	buildLit = 1 << iota
	buildArmed
	buildReady
	buildRising
)

// Build is what the rules know of a build.
type Build struct {
	Fuel  float32
	Dry   float32 // seconds water cannot put it out
	Cool  float32 // until it is armed again
	Slots []proto.Slot
	Lit   float32 // the beacon: how bright, 0–1
	Turn  float32
}

func fuel(e *game.Entity) *Build {
	b, _ := e.Data.(*Build)
	if b == nil {
		b = &Build{}
		e.Data = b
	}
	return b
}

// light is a circle of light. strong keeps the night away, weak is only to see.
type light struct {
	x, z, r float32
	strong  float32 // 1 a fire, 0.6 a torch, 0.25 the lantern
	src     *game.Entity
	fire    bool
}

// shine finds every light there is: few, so everybody else just goes through them.
func (r *Rules) shine() {
	r.lights = r.lights[:0]
	for _, e := range r.builds {
		d := r.d.bd(e.Type)
		if d.Light[1] == 0 || e.State&(buildLit|buildRising) == 0 {
			continue
		}
		b := fuel(e)
		k := b.Lit
		if d.Fuel > 0 {
			k = b.Fuel / d.Fuel
		}
		r.lights = append(r.lights, light{e.X, e.Z, lerp(d.Light[0], d.Light[1], k), 1, e, d.Fuel > 0})
	}
	for _, e := range r.items {
		if l := r.d.it(e.Type).Light; l > 0 && loot(e).Glow > 0 {
			r.lights = append(r.lights, light{e.X, e.Z, l, 0.6, e, false})
		}
	}
	n := len(r.lights)
	b := &r.d.Light
	for _, p := range r.g.Players {
		if !p.Online {
			continue
		}
		h := hero(p)
		m := r.mate(p)
		h.near = m != nil && h.Down == 0 && hero(m).Down == 0 && between(p.Entity, m.Entity) < b.Near
		h.light = b.Alone
		if h.near {
			h.light = b.Together
		}
		strong := float32(0.25)
		if h.torch {
			h.light = max(h.light, r.d.it(p.Self.Held).Light)
			if h.near {
				h.light += 1.5
			}
			strong = 0.6
		}
		if h.Glow > 0 {
			h.light += 2
			strong = max(strong, 0.6)
		}
		if h.Down > 0 {
			h.light = 1.5
		}
		h.fire = false
		for i := range r.lights[:n] {
			if l := &r.lights[i]; hyp(l.x-p.X, l.z-p.Z) < l.r {
				h.fire = true
			}
		}
		r.lights = append(r.lights, light{p.X, p.Z, h.light, strong, p.Entity, false})
	}
}

// lightAt is the strongest light that reaches a place, and nil in the dark.
func (r *Rules) lightAt(x, z float32) (best *light) {
	for i := range r.lights {
		l := &r.lights[i]
		if (best == nil || l.strong > best.strong) && hyp(l.x-x, l.z-z) < l.r {
			best = l
		}
	}
	return
}

func (r *Rules) warmAt(x, z float32) bool {
	for _, e := range r.builds {
		if d := r.d.bd(e.Type); d.Warms > 0 && (e.State&buildLit != 0 || d.Shelter) && hyp(e.X-x, e.Z-z) < d.Warms {
			return true
		}
	}
	return false
}

func (r *Rules) night() bool { return r.s.Phase == proto.PhaseNight || r.s.Finale && !r.s.Done }

// fires burn down, traps rise again, the beacon takes fire.
func (r *Rules) fires(dt float32) {
	burn := float32(0.35) // by day nobody feeds the fire for fear
	if r.night() {
		burn = 1
	}
	for _, e := range r.builds {
		d := r.d.bd(e.Type)
		if d.Fuel > 0 {
			b := fuel(e)
			b.Dry = max(0, b.Dry-dt)
			if e.State&buildLit != 0 {
				if b.Fuel -= d.Burn * burn * dt; b.Fuel <= 0 {
					r.douse(e, nil)
				} else if b.Fuel < d.Fuel*0.22 && r.night() && d.Camp {
					r.say("low_wood", nil, 40)
				}
			}
			v := uint16(b.Fuel/d.Fuel*100 + 0.99)
			if e.Value != v {
				e.Value = v
			}
		} else if d.Rearm > 0 && e.State&buildArmed == 0 {
			if b := fuel(e); b.Cool > 0 {
				b.Cool -= dt
			} else {
				e.State |= buildArmed
			}
		}
	}
	r.kindle(dt)
}

func (r *Rules) douse(e, by *game.Entity) {
	b := fuel(e)
	if by == nil || r.d.bd(e.Type).Fuel > 0 {
		b.Fuel = 0
	}
	e.State &^= buildLit
	v := ev{what: proto.WhatDouse, dst: e.ID, x: e.X, z: e.Z}
	if by != nil {
		v.src = by.ID
	}
	r.emit(v)
	r.log("douse", nil)
	if r.d.bd(e.Type).Camp {
		r.say("fire_out", nil, 20)
	}
}

// feed puts one piece of fuel in; item 0 lets the rules choose: wood first, the dear things last.
func (r *Rules) feed(p *game.Player, e *game.Entity, item uint16) bool {
	d := r.d.bd(e.Type)
	b := fuel(e)
	if d.Fuel == 0 {
		return false
	}
	if item == 0 {
		best := float32(1e9)
		for i := range p.Self.Slots {
			it := p.Self.Slots[i].Item
			k := r.d.it(it).Fuel
			if it != r.d.wood {
				k += 100
			}
			if it != 0 && r.d.it(it).Fuel > 0 && k < best {
				item, best = it, k
			}
		}
	}
	f := r.d.it(item).Fuel
	if item == 0 || f == 0 || count(p.Self.Slots, item) == 0 {
		r.fail(p, "fuel")
		return false
	}
	if e.State&buildLit != 0 && b.Fuel > d.Fuel-f*0.35 {
		r.fail(p, "full")
		return false
	}
	take(p.Self.Slots, item, 1)
	b.Fuel = min(d.Fuel, b.Fuel+f)
	b.Dry = max(b.Dry, r.d.it(item).Dry)
	if e.State&buildLit == 0 {
		e.State |= buildLit
		r.emit(ev{what: proto.WhatIgnite, src: p.ID, dst: e.ID, x: e.X, z: e.Z})
	}
	r.s.Stats.Fed++
	r.emit(ev{what: proto.WhatFeed, src: p.ID, dst: e.ID, typ: item, n: 1})
	r.log("feed", p)
	if d.Camp {
		r.camp(e)
	}
	p.Touch()
	return true
}

// camp: this is where they come back to.
func (r *Rules) camp(e *game.Entity) { r.s.CampX, r.s.CampZ, r.s.HasCamp = e.X, e.Z, true }

// give brings the beacon what it needs from the bag.
func (r *Rules) give(p *game.Player) bool {
	any := false
	for i, s := range r.ch.Beacon.needs {
		n := min(int(s.n-r.s.Fed[i]), count(p.Self.Slots, s.item))
		if n > 0 {
			take(p.Self.Slots, s.item, n)
			r.s.Fed[i] += uint16(n)
			any = true
			r.emit(ev{what: proto.WhatFeed, src: p.ID, dst: r.beacon.ID, typ: s.item, n: n})
		}
	}
	if any {
		p.Touch()
	}
	r.showBeacon()
	return any
}

func (r *Rules) fed() bool {
	for i, s := range r.ch.Beacon.needs {
		if r.s.Fed[i] < s.n {
			return false
		}
	}
	return true
}

func (r *Rules) showBeacon() {
	e := r.beacon
	if e == nil {
		return
	}
	switch {
	case r.s.Done:
		e.State, e.Value = buildLit|buildReady, 100
		fuel(e).Lit = 1
	case r.s.Finale:
		k := r.s.Kindle / r.ch.Beacon.Kindle
		e.State, e.Value = buildLit|buildReady|buildRising, uint16(k*100)
		fuel(e).Lit = 0.2 + 0.4*k
	default:
		n, m := 0, 0
		for i, s := range r.ch.Beacon.needs {
			n += int(r.s.Fed[i])
			m += int(s.n)
		}
		e.State, e.Value = 0, uint16(100*n/max(m, 1))
		if n == m {
			e.State = buildReady
		}
	}
}

// kindle: the beacon was lit and rises, everybody who is cold comes to it.
func (r *Rules) kindle(dt float32) {
	if r.beacon == nil {
		return
	}
	if r.s.Finale && !r.s.Done {
		r.s.Kindle += dt * max(0.25, 1-0.12*float32(r.touching))
		if r.s.Kindle >= r.ch.Beacon.Kindle {
			r.triumph()
		}
	}
	if r.tick%10 == 0 {
		r.showBeacon()
	}
}

// ignite lights the beacon: the last night of the chapter falls at once.
func (r *Rules) ignite(p *game.Player) {
	r.s.Finale, r.s.Kindle, r.s.Hands = true, 0, 0
	r.s.Flags |= flagFinale
	r.camp(r.beacon)
	r.emit(ev{what: proto.WhatIgnite, src: p.ID, dst: r.beacon.ID, x: r.beacon.X, z: r.beacon.Z})
	r.s.Queue = r.s.Queue[:0]
	r.enter(proto.PhaseNight)
	r.showBeacon()
	r.log("beacon", p)
}

func (r *Rules) triumph() {
	r.s.Done, r.s.Finale = true, false
	r.s.Flags = r.s.Flags&^flagFinale | flagDone | 1<<(r.g.World.Chapter-1)
	r.s.Queue = r.s.Queue[:0]
	for _, m := range r.mons { // they got what they came for
		mon(m).Mode = modeLeave
		mon(m).T = 0
	}
	r.showBeacon()
	r.enter(proto.PhaseDawn)
	r.say("beacon_lit", nil, 0)
	r.log("done", nil)
}

const (
	flagFinale = 1 << (iota + 8)
	flagDone
	flagCold
)
