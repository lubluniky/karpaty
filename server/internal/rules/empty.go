package rules

import (
	"karpaty/internal/proto"
)

// The empty one goes after them on the same rails, without a light. It is a distance behind the
// tail and nothing else: stand, and it comes nearer before your eyes; roll, and it falls back.
// It never catches at once, and it waits while somebody has lost the connection.

type chaseDef struct {
	Quiet  float32 // seconds on the way before it is heard
	Gap    float32 // metres behind the tail at first, still in the fog
	Come   float32 // out of the fog it comes this fast, m/s, whatever the train does
	Max    float32 // and then no more than this: it stays in sight
	Far    float32 // with a good pressure they win this much, and it melts into the fog
	Good   float32 // the pressure that is good, %
	Speed  float32 // how fast it comes to those who stand, m/s
	Slow   float32 // from this speed on it falls behind
	Back   float32 // m/s it loses for every m/s above Slow
	Grace  float32 // seconds it waits after a connection is back
	Near   float32 // metres: Vira gets loud
	Away   float32 // here it is behind for good, metres of the way
	Dark   float32 // seconds between the last light and the booth
	Margin float32 // how much more fuel than the way takes
}

// closing is how the distance changes in a second with the train at speed v; below 0 it comes nearer.
func (d *chaseDef) closing(v float32) float32 {
	if v < d.Slow {
		return -d.Speed * (1 - v/d.Slow)
	}
	return (v - d.Slow) * d.Back
}

// pace is how the distance changes in a second now. It must be seen once before they can get away.
func (c *pass) pace() (v, most float32) {
	d, e := &c.def.Chase, &c.r.s.Engine
	most = d.Max
	if c.s.Close && e.V >= d.Slow && e.Pressure >= d.Good {
		most = d.Far
	}
	v = d.closing(e.V)
	if c.s.Gap > most {
		v = min(v, -d.Come)
	}
	return v, max(most, c.s.Gap)
}

// tail is how long our train is.
func (c *pass) tail() float32 {
	l := &c.r.g.Cars[len(c.r.g.Cars)-1]
	return l.Len/2 - l.Offset
}

func (c *pass) chase(dt float32) {
	r, s, d, e := c.r, c.s, &c.def.Chase, &c.r.s.Engine
	switch s.Stage {
	case stageLeft:
		for _, p := range r.g.Players { // no way out: the door leads back into the car
			if p.Online && p.Frame == 0 {
				r.seat(p)
				c.tell("ch4.inside", "scene.ch4.inside.1", 15)
			}
		}
		if s.T > 8 {
			for len(r.mons) > 0 {
				r.vanish(r.mons[len(r.mons)-1])
			}
		}
		if e.S >= d.Away {
			c.enter(stageAway)
			r.happen("ev:away")
			return
		}
		if !s.Seen {
			if s.T < d.Quiet {
				return
			}
			s.Seen, s.Gap = true, d.Gap
			r.happen("ev:behind")
		}
		if c.absent() {
			s.Grace = d.Grace
			return
		}
		v, most := c.pace()
		grace := s.Grace > 0
		if grace {
			s.Grace -= dt
			v = max(v, 0)
		}
		s.Gap = min(s.Gap+v*dt, most)
		s.Close = s.Close || s.Gap <= d.Max
		if s.Gap <= 0 {
			s.Gap = 0
			c.enter(stageCaught)
			r.log("caught", nil)
			return
		}
		if !grace {
			c.relayTick(dt)
		}
		if s.Gap < d.Near && v < 0 {
			c.tell("ch4.near", "scene.ch4.near.1", 12)
		} else if e.Fire < 22 {
			c.tell("ch4.low", "scene.ch4.low.1", 20)
		}
	case stageCaught:
		e.V, e.Throttle = 0, 0
		n := len(r.fix) - 1 - int(s.T) // the lights go out from the tail to the cab
		if n >= 1 {
			c.lights(n, false)
		}
		if s.T > float32(len(r.fix)-1)+d.Dark {
			c.wake()
		}
	case stageAway:
		if s.T > 20 && c.empty != nil {
			r.g.Remove(c.empty)
			c.empty = nil
		}
	}
}

// absent: somebody who plays is not here now.
func (c *pass) absent() bool {
	for _, p := range c.r.g.Players {
		if !p.Bot && (!p.Online || p.Loading || c.s.Relay.Order[0] != 0 && !c.r.plays(p)) {
			return true
		}
	}
	return false
}

func (c *pass) lights(frame int, on bool) {
	for _, e := range c.r.fix[frame] {
		if e.Type == c.r.d.lamp || e.Type == c.r.d.headlight {
			if on {
				e.State |= buildOn
			} else {
				e.State &^= buildOn
			}
		}
	}
}

// wake: it was here. They come round at the booth, the points lie right, the fuel is there again.
func (c *pass) wake() {
	r, s := c.r, c.s
	s.Caught++
	s.Seen, s.Close, s.Gap, s.Grace = false, false, 0, 0
	if c.empty != nil {
		r.g.Remove(c.empty)
		c.empty = nil
	}
	c.stand("booth")
	r.blame("caught")
	c.enter(stageBooth)
	s.Fed = true
	e := &r.s.Engine
	e.Fire, e.Pressure, e.Water = max(e.Fire, 30), max(e.Pressure, 20), max(e.Water, 80)
	st := r.stopDef().Siege
	r.s.T = st[len(st)-1].At // the ones by the booth have been here already
	for f := 1; f < len(r.fix); f++ {
		c.lights(f, true)
	}
	c.regrow(true)
	for _, n := range []string{"ev:stocked", "ev:left", "ev:behind", "ev:away"} {
		delete(r.s.Fired, n)
	}
	for i := r.ch.quest("stock"); i >= 0 && i < len(r.s.Quests); i++ {
		r.s.Quests[i] = questState{Again: true}
	}
	c.tell("ch4.caught", "scene.ch4.caught.1", 4)
}

// showEmpty puts it on the rails so many metres behind our tail.
func (c *pass) showEmpty() {
	r, s := c.r, c.s
	if s.Stage != stageLeft && s.Stage != stageCaught || !s.Seen {
		return
	}
	at := r.s.Engine.S - c.tail() - s.Gap
	p, q := r.g.Map.Rail.At(at), r.g.Map.Rail.At(at+1)
	if c.empty == nil {
		c.empty = r.g.Spawn(proto.KindMonster, c.kind("deadtrain"), p[0], p[2])
		c.empty.R = r.d.md(c.empty.Type).R
	}
	e := c.empty
	r.g.SetFrame(e, 0, p[0], p[1]-r.g.Height(p[0], p[2]), p[2]) // on the bridge the ground is far below
	r.look(e, q[0], q[2])
	e.Value = uint16(s.Gap + 0.5)
	e.State = 0
	if v, _ := c.pace(); v < 0 && s.Grace <= 0 && !c.absent() {
		e.State = 1 // it comes nearer
	}
}

// fuel is what the fire can still eat, in its own units: in the boxes of the cab, in the bags
// of those aboard and in the fire itself.
func (c *pass) fuel() float32 {
	r := c.r
	n := r.s.Engine.Fire
	add := func(l []proto.Slot) {
		for i := range l {
			if f := r.d.it(l[i].Item).Fire; l[i].Item != 0 && f >= 10 {
				n += f * float32(l[i].N)
			}
		}
	}
	for _, p := range r.g.Players {
		if p.Online {
			add(p.Self.Slots)
		}
	}
	for _, e := range r.fix[1] {
		add(fixed(e).Slots)
	}
	return n
}

// needs drives the way over the pass once on paper, from a cold boiler, and tells the fuel and
// the water it took, with the margin.
func (c *pass) needs(from float32) (fuel, water float32) {
	r := c.r
	b := &r.d.train.Boiler
	e := Engine{S: from, Water: b.Water}
	piece := r.d.it(r.d.wood).Fire
	const dt = 0.1
	for t := 0; t < 20000 && e.S < c.def.Chase.Away; t++ {
		if e.Fire < 65 {
			e.Fire += piece
			fuel += piece
		}
		if e.Pressure > c.def.Booth.Pressure {
			e.Throttle = 100
		}
		e.step(b, r.d.train.MaxSpeed, r.grade(e.S), 1e9, dt)
	}
	k := c.def.Chase.Margin
	return fuel * k, (b.Water-e.Water)*k + b.Dry
}

func (r *Rules) grade(s float32) float32 {
	a, b := r.g.Map.Rail.At(s+2), r.g.Map.Rail.At(s-2)
	return clamp((a[1]-b[1])/4, -0.03, 0.03)
}
