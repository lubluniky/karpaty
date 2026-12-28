package rules

import (
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Chapter 2, «Лісова»: the gate over the rails, its winch without a handle, and somebody in the
// jacket of your friend (mavka.go). What is done here stays done: a defeat, a lost thing or a
// friend who has left never take a step back. See docs/story/ch2.md.

func init() { scripts[2] = func(r *Rules) script { return &ch2{r: r} } }

// ch2State is saved with the game.
type ch2State struct {
	Kept   bool    // the first piece of iron lies on the workbench, for the handle
	Made   bool    // the handle is whole
	Fitted bool    // and sits on the winch
	Turn   float32 // of the winch, 0 to 1: the ratchet keeps it
	Open   bool
	Shown  uint8 // bits of the shows of the mavka that have begun
	Guests int   // how many still come because somebody followed her
	Wait   float32
}

type ch2 struct {
	plain
	r           *Rules
	s           *ch2State
	winch, gate *game.Entity
	mavka       *mavka
	broken      uint16
	crank, iron uint16
	rolls       bool // on the way: a stop now is one they did not ask for
	recipe      int
	conf        struct {
		Crank struct{ Alone, Both float32 }
	}
}

func (c *ch2) start() {
	r := c.r
	if r.s.Ch2 == nil {
		r.s.Ch2 = &ch2State{}
	}
	c.s = r.s.Ch2
	c.broken, _ = r.d.item("crank_broken")
	c.crank, _ = r.d.item("crank")
	c.iron, _ = r.d.item("iron")
	c.recipe = r.d.recipes.find("crank") + 1
	_ = r.g.Data("chapters/ch2", &c.conf)
	c.conf.Crank.Alone, c.conf.Crank.Both = max(c.conf.Crank.Alone, 5), max(c.conf.Crank.Both, 5)
	c.winch, c.gate = r.prop("winch"), r.prop("gate")
	if g := c.gate; g != nil && !c.s.Open {
		g.R, g.Long = 0.2, 2.8
		r.g.Block(g)
	}
	// She is not one of them and is not saved: one cut short by a save is over.
	r.g.Each(proto.KindMonster, func(e *game.Entity) {
		if r.d.types[e.Type] == "mavka" {
			r.g.Remove(e)
		}
	})
	c.show()
}

func (c *ch2) restart() {
	if c.mavka != nil {
		c.dismiss("")
	}
	c.s.Guests = 0
}

// hush: nobody new comes while she is there.
func (c *ch2) hush() bool { return c.mavka != nil }

// wall: the train does not move before the gate is up.
func (c *ch2) wall() float32 {
	if c.s.Open {
		return far
	}
	return c.r.ch.Track.Stops[0].S
}

// show tells how far the winch has turned: percent in the high byte of State, for both. Value
// of a prop is its number in the chapter and must stay.
func (c *ch2) show() {
	n := uint16(c.s.Turn*100) << 8
	if c.winch != nil {
		c.winch.State = n
		if c.s.Fitted {
			c.winch.State |= buildOn
		}
	}
	if c.gate != nil {
		c.gate.State = n
	}
}

func (c *ch2) tick(dt float32) {
	r := c.r
	if !c.s.Kept && !c.s.Made {
		for _, p := range r.g.Players {
			if p.Online && take(p.Self.Slots, c.iron, 1) {
				c.s.Kept = true
				p.Touch()
				r.happen("ev:iron")
				r.emit(ev{what: proto.WhatToast, key: "hint.iron_kept"})
				break
			}
		}
	}
	if r.g.Tick%10 == 0 {
		c.supply()
	}
	c.haunt(dt)
	c.guests(dt)
	c.stall()
}

// stall: they stand in the open because the steam is out, and are told so.
func (c *ch2) stall() {
	r, e := c.r, &c.r.s.Engine
	if e.V > 0.3 {
		c.rolls = r.s.Phase == proto.PhaseRide
	} else if e.V == 0 && c.rolls {
		c.rolls = false
		if r.s.Phase == proto.PhaseStop && e.Pressure < r.d.train.Boiler.DepartAt {
			r.emit(ev{what: proto.WhatToast, key: "hint.ch2.stall"})
			r.log("stall", nil)
		}
	}
}

// supply: the handle and what one needs on the way are never lost for good.
func (c *ch2) supply() {
	r := c.r
	want := c.broken
	if c.s.Made {
		want = c.crank
	}
	if !c.s.Fitted && !c.lies(want) && r.owned(want) == 0 {
		switch p, ok := r.g.Point("stub"); {
		case c.s.Made || r.s.Fired["ev:stub"] || !ok:
			c.shelf(want, 3, 0.75, 1.5, 0.6)
			if r.s.Fired["ev:stub"] {
				r.emit(ev{what: proto.WhatToast, key: "hint.crank_back"})
			}
		default:
			c.shelf(want, 0, p.X, 0.05, p.Z)
		}
	}
	if !r.s.Fired["ev:stub"] && r.owned(c.broken) > 0 {
		r.happen("ev:stub")
	}
	// Whoever begins with this chapter has no axe, and somebody has to have the tickets.
	if r.s.Phase == proto.PhaseStop && r.owned(r.d.axe) == 0 && !c.lies(r.d.axe) {
		c.shelf(r.d.axe, 1, 0.72, 1.95, -2.9)
	}
	for _, p := range r.g.Players {
		if t := r.d.tickets[p.Hero&1]; p.Online && r.have(t) == 0 && !c.lies(t) && put(p.Self.Slots, t, 1, 1) == 0 {
			p.Touch()
		}
	}
}

func (c *ch2) shelf(item uint16, frame uint8, x, y, z float32) {
	l := loot(c.r.lay(item, 1, frame, x, y, z, 0))
	l.Till, l.Still = 1e12, true
}

// lies: it is somewhere one can go and take it. The winch is far from the cars.
func (c *ch2) lies(item uint16) bool {
	for _, e := range c.r.items {
		if e.Type == item && (e.Frame != 0 || c.r.close(e) || c.winch != nil && between(e, c.winch) < 70) {
			return true
		}
	}
	return false
}

func (c *ch2) near(p *game.Player, e *game.Entity) bool { return e != nil && c.r.reach(p, e) }

func (c *ch2) use(p *game.Player, e *game.Entity, _ int) bool {
	r := c.r
	switch {
	case e == nil:
		return false
	case e == c.winch:
		switch {
		case !c.near(p, e):
			r.fail(p, "far")
		case c.s.Open:
		case c.s.Fitted:
			r.hold(p, proto.DoWork, e.ID)
		case take(p.Self.Slots, c.crank, 1):
			c.s.Fitted = true
			p.Touch()
			r.emit(ev{what: proto.WhatBuild, src: p.ID, dst: e.ID, at: e})
			r.happen("ev:fitted")
			c.show()
			r.hold(p, proto.DoWork, e.ID)
		default:
			r.fail(p, "crank")
		}
		return true
	case e == c.gate:
		if !c.s.Open {
			r.fail(p, "shut")
		}
		return true
	case r.d.types[e.Type] == "workbench" && !c.s.Made && count(p.Self.Slots, c.broken) > 0:
		return c.craft(p, c.recipe)
	}
	return false
}

// craft mends the handle: the iron for it is kept apart, so nobody can spend it on nails.
func (c *ch2) craft(p *game.Player, n int) bool {
	r, h := c.r, hero(p)
	if n != c.recipe {
		return false
	}
	switch {
	case h.cool > 0 || c.s.Made:
	case !r.nearBuild(p, "workbench"):
		r.fail(p, "near_workbench")
	case !c.s.Kept:
		r.fail(p, "iron_first")
	case !take(p.Self.Slots, c.broken, 1):
		r.fail(p, "needs")
	default:
		c.s.Made, c.s.Kept = true, false
		h.cool = r.d.recipe[n].Time
		r.gain(p, c.crank, 1)
		p.Touch()
		r.emit(ev{what: proto.WhatCraft, src: p.ID, typ: c.crank, n: 1})
		r.happen("ev:crank")
	}
	return true
}

// work: hands on the winch. A blow takes them off, the ratchet holds what is done.
func (c *ch2) work(p *game.Player, h *Hero, dt float32) bool {
	r := c.r
	if c.winch == nil || h.hands.id != c.winch.ID {
		return false
	}
	if c.s.Open || !c.s.Fitted {
		h.hands = hands{}
		return true
	}
	rate := 1 / c.conf.Crank.Alone
	if m := r.mate(p); m != nil && hero(m).hands.on && hero(m).hands.id == c.winch.ID {
		rate = 0.5 / c.conf.Crank.Both
		if r.linked(9) {
			rate *= r.duo(9).SpeedScale
		}
	}
	c.s.Turn = min(1, c.s.Turn+rate*dt)
	c.show()
	if r.g.Tick%12 == 0 {
		r.emit(ev{what: proto.WhatSound, src: p.ID, dst: c.winch.ID, at: c.winch, key: "ratchet", n: int(c.s.Turn * 100)})
	}
	if c.s.Turn < 1 {
		return true
	}
	c.s.Open = true
	for _, o := range r.g.Players {
		if hero(o).hands.id == c.winch.ID {
			hero(o).hands = hands{}
		}
	}
	if c.gate != nil {
		r.g.Unblock(c.gate)
		c.gate.R = 0
		r.emit(ev{what: proto.WhatSound, src: c.gate.ID, at: c.gate, key: "gate"})
	}
	r.happen("ev:gate")
	return true
}

// help is the friend the server plays: at the winch with the person, and the whole step for
// somebody who is stuck.
func (c *ch2) help(b *bot, you *game.Player, lead bool) bool {
	r, p := c.r, b.p
	if r.s.Phase != proto.PhaseStop || c.winch == nil {
		return false
	}
	crank := func() {
		if hero(p).hands.on {
			return
		}
		if b.step(0, c.winch.X+0.5, c.winch.Z-0.9, 0.4, false) {
			r.look(p.Entity, c.winch.WX, c.winch.WZ)
			b.useIt(c.winch)
		}
	}
	if k := &hero(you).hands; !c.s.Open && c.s.Fitted && k.on && k.id == c.winch.ID {
		crank()
		return true
	}
	if !lead {
		return false
	}
	fetch := func(item uint16) bool {
		for _, e := range r.items {
			if e.Type == item {
				if b.step(e.Frame, e.X, e.Z, 0.8, false) {
					b.useIt(e)
				}
				return true
			}
		}
		return false
	}
	switch {
	case c.s.Open: // from here on it is the same as everywhere
		b.alone = true
		b.play()
		b.alone = false
		return true
	case c.s.Fitted, count(p.Self.Slots, c.crank) > 0:
		crank()
		return true
	case c.s.Made:
		return fetch(c.crank)
	case !r.s.Fired["ev:stub"]:
		return fetch(c.broken)
	case !c.s.Kept:
		return c.dig(b)
	case count(p.Self.Slots, c.broken) > 0:
		for _, e := range r.fix[3] {
			if r.d.types[e.Type] == "workbench" && b.step(3, e.X*0.4, e.Z, 0.5, false) {
				b.useIt(e)
			}
		}
		return true
	}
	return fetch(c.broken)
}

// dig: the nearest scrap of the shed.
func (c *ch2) dig(b *bot) bool {
	r, p := c.r, b.p
	q, _ := r.g.Point("iron")
	best, bd := -1, float32(1e9)
	r.g.NearObjects(q.X, q.Z, 7, func(i int, o *game.Object) bool {
		if d := r.kinds[o.Type]; o.State == 0 && d != nil && d.gives == c.iron {
			if l := hyp(o.X-p.WX, o.Z-p.WZ); l < bd {
				best, bd = i, l
			}
		}
		return true
	})
	if best < 0 {
		return false
	}
	b.weapon()
	o := &r.g.Objects[best]
	if b.step(0, o.X, o.Z, o.R+0.9, false) {
		r.look(p.Entity, o.X, o.Z)
		if hero(p).cool <= 0 {
			b.do(proto.Act{Do: proto.DoWork, Has: proto.ActHasObj, Obj: uint16(best)})
		}
	}
	return true
}

// guests are the price of following her: some have come up meanwhile. They never begin behind
// a back, and nobody stands at the side gate of the fence.
func (c *ch2) guests(dt float32) {
	r := c.r
	if c.s.Guests == 0 || c.mavka != nil {
		return
	}
	if c.s.Wait -= dt; c.s.Wait > 0 {
		return
	}
	c.s.Wait = 1.5
	for _, k := range [...]string{"spawn_passenger_10", "spawn_passenger_9", "spawn_passenger_8", "spawn_passenger_7", "spawn_passenger_6"} {
		q, ok := r.g.Point(k)
		for _, p := range r.g.Players {
			if d := hyp(q.X-p.WX, q.Z-p.WZ); r.up(p) && p.Frame == 0 && (d < 18 || d < 45 && r.turn(p.Entity, q.X, q.Z) > 1.5) {
				ok = false
			}
		}
		if ok && !r.crowded() && r.appear(modeCome, q.X, q.Z) != nil {
			c.s.Guests--
			return
		}
	}
}
