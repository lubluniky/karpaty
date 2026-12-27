package rules

import (
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// How a bot plays the pass: the friend of somebody who is alone, and the pairs of the tests.

// help is the friend: they fetch the fuel, feed the fire and go to the lever while the person
// holds the brake. What the person should find out is left to them until they are stuck.
func (c *pass) help(b *bot, you *game.Player, lead bool) bool {
	if lead {
		c.play(b, true, true)
		return true
	}
	e := &c.r.s.Engine
	switch c.s.Stage {
	case stageWarned:
		if e.V == 0 && you.Frame == 1 {
			c.pullIt(b)
			return true
		}
	case stageBooth:
		if c.fuel() < c.fuelNeed || c.carries(b.p) {
			c.fetch(b)
			return true
		}
	case stageLeft, stageAway:
		return c.feed(b, 60)
	}
	return false
}

// play is a whole hero. drives: this one keeps to the cab; alone: there is nobody else.
func (c *pass) play(b *bot, drives, alone bool) {
	r, p, e := c.r, b.p, &c.r.s.Engine
	switch c.s.Stage {
	case stageWarned:
		if e.V > 0 {
			if !drives {
				return
			}
			b.pause("red", 1)
			if b.step(1, 0.4, -1.8, 0.5, false) && b.g.Now > b.think && b.g.Now > b.next && e.Brake == 0 {
				b.next = b.g.Now + 0.5
				b.do(proto.Act{Do: proto.DoBrake, Has: proto.ActHasN, N: 100})
			}
			return
		}
		if !drives || alone {
			b.pause("lever", 3)
			if b.g.Now > b.think {
				c.pullIt(b)
			}
			return
		}
		c.feed(b, 40)
	case stageMissed, stageCaught:
	case stageBooth:
		b.pause("booth", 3)
		switch {
		case b.g.Now < b.think:
		case c.fuel() < c.fuelNeed || !alone && c.carries(p) && !drives:
			c.fetch(b)
		case e.Water < c.waterNeed+5 && c.column != nil:
			if (!drives || alone) && b.step(0, c.column.X, c.column.Z, 1.6, false) {
				b.useIt(c.column)
			} else if drives && !alone {
				c.feed(b, 65)
			}
		case drives:
			c.driveOn(b, c.def.Booth.Pressure+2)
		default:
			c.ride(b)
		}
	default:
		if drives {
			c.driveOn(b, r.d.train.Boiler.DepartAt+3)
		} else {
			c.ride(b)
		}
	}
}

func (c *pass) ride(b *bot) {
	if b.p.Frame != 2 {
		b.step(2, 0, 2, 1, b.p.Frame == 0)
	}
}

// driveOn feeds the fire and opens the throttle when there is steam for it.
func (c *pass) driveOn(b *bot, steam float32) {
	r, e := c.r, &c.r.s.Engine
	if c.feed(b, 65) {
		return
	}
	if e.Throttle == 0 && e.Pressure >= steam && r.aboard() {
		if b.step(1, 0.3, -1.8, 0.4, false) {
			b.useIt(r.gauges.throttle)
		}
		return
	}
	if b.p.Frame != 1 {
		b.step(1, 0, -1.7, 0.4, b.p.Frame == 0)
	}
}

func (c *pass) pullIt(b *bot) {
	if hero(b.p).hands.on {
		return
	}
	if b.step(0, c.lever4.X, c.lever4.Z, 1.5, true) {
		c.r.look(b.p.Entity, c.lever4.WX, c.lever4.WZ)
		b.useIt(c.lever4)
	}
}

// burns: a thing worth to carry to the fire.
func (r *Rules) burns(item uint16) bool { return item != 0 && r.d.it(item).Fire >= 10 }

func (c *pass) carries(p *game.Player) bool {
	for i := range p.Self.Slots {
		if c.r.burns(p.Self.Slots[i].Item) {
			return true
		}
	}
	return false
}

// feed keeps the fire at want with what is in the bag and in the cab; false: no need or nothing there.
func (c *pass) feed(b *bot, want float32) bool {
	r := c.r
	if r.s.Engine.Fire > want {
		return false
	}
	any := c.carries(b.p)
	for _, e := range r.fix[1] {
		for _, s := range fixed(e).Slots {
			any = any || r.burns(s.Item)
		}
	}
	if !any {
		if b.g.Train.V > 0 || c.s.Stage >= stageLeft {
			return false
		}
		c.fetch(b)
		return true
	}
	if b.step(1, 0, -1.7, 0.4, b.p.Frame == 0) && b.g.Now > b.next {
		b.next = b.g.Now + 1.3 + b.rnd.Float64()
		b.do(proto.Act{Do: proto.DoStoke})
	}
	return true
}

// fetch brings fuel from around the train to the box in the cab.
func (c *pass) fetch(b *bot) {
	r, p, g := c.r, b.p, b.g
	free := 0
	for i := range p.Self.Slots {
		if p.Self.Slots[i].Item == 0 {
			free++
		}
	}
	if c.fuel() >= c.fuelNeed && c.carries(p) || free == 0 {
		if b.step(1, 0, -2.4, 0.5, p.Frame == 0) {
			for _, e := range r.fix[1] {
				if r.d.types[e.Type] == "coalbox" {
					b.useIt(e)
				}
			}
		}
		return
	}
	if hero(p).Off {
		b.do(proto.Act{Do: proto.DoLight})
	}
	if b.target < 0 || g.Objects[b.target].State != 0 || hyp(g.Objects[b.target].X-p.WX, g.Objects[b.target].Z-p.WZ) > 80 {
		b.target = -1
		best := float32(1e9)
		g.NearObjects(g.Pose[2].X, g.Pose[2].Z, 50, func(i int, o *game.Object) bool {
			d := r.kinds[o.Type]
			if o.State != 0 || d == nil || !r.burns(d.gives) {
				return true
			}
			u := r.d.it(d.gives).Fire * float32(d.N) / float32(max(d.HP, 1)) // what a blow at it brings
			if l := hyp(o.X-p.WX, o.Z-p.WZ) + 120/u + b.rnd.Float32()*6; l < best {
				b.target, best = i, l
			}
			return true
		})
		return
	}
	o := &g.Objects[b.target]
	if b.step(0, o.X, o.Z, o.R+1.3, false) {
		r.look(p.Entity, o.X, o.Z)
		if hero(p).cool <= 0 {
			b.do(proto.Act{Do: proto.DoWork, Has: proto.ActHasObj, Obj: uint16(b.target)})
		}
	}
}
