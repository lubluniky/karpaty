package rules

import "karpaty/internal/game"

// help is the bot friend in the tunnel: it has its ticket ready, sits down by the person, holds
// the ticket and looks at it. The rest it does only for somebody who is stuck.
func (c *ch3) help(b *bot, you *game.Player, lead bool) bool {
	r, g, p := c.r, b.g, b.p
	h := hero(p)
	sit := b.on("sit", -1) && c.s.Lit
	if h.Seat != 0 && !sit {
		b.useIt(g.Get(h.Seat))
		return true
	}
	switch {
	case sit:
		return c.company(b, you, lead)
	case b.on("tunnel", 0) && lead, b.on("leave", 1) && lead:
		if b.step(1, 0.3, -1.8, 0.4, false) && r.aboard() {
			if e := &r.s.Engine; e.Pressure <= r.d.train.Boiler.DepartAt {
				b.stoke(r.d.Mate.Fire[2])
			} else if e.Throttle == 0 {
				b.useIt(r.gauges.throttle)
			}
		}
		return true
	case b.on("mirror", 0) && lead && c.mirror != nil:
		if b.step(0, c.mirror.X, c.mirror.Z, 4, false) {
			r.look(p.Entity, c.mirror.WX, c.mirror.WZ)
		}
		return true
	case b.on("lamp", 0) && lead:
		for _, e := range r.items {
			if e.Type == c.item && b.step(0, e.X, e.Z, 1, false) {
				b.useIt(e)
				break
			}
		}
		return true
	case b.on("lamp", 1) && count(p.Self.Slots, c.item) > 0: // it has the lamp, nobody else can
		if b.step(2, 0, 1.6, 0.4, false) {
			for _, e := range r.fix[2] {
				if e.Type == r.d.lamp && e.Z > 0 {
					b.useIt(e)
				}
			}
		}
		return true
	}
	return false
}

// company: the ticket first, then the place by the person, or by the table until they sit.
func (c *ch3) company(b *bot, you *game.Player, lead bool) bool {
	r, p := c.r, b.p
	h, y := hero(p), hero(you)
	mine := r.d.tickets[p.Hero&1]
	if count(p.Self.Slots, mine) == 0 {
		for _, e := range r.items {
			if e.Type != mine {
				continue
			}
			if h.Seat != 0 && !r.reach(p, e) {
				b.useIt(b.g.Get(h.Seat))
			} else if h.Seat != 0 || b.step(e.Frame, e.X*0.3, e.Z, 0.5, false) {
				b.useIt(e)
			}
			return true
		}
	}
	if y.Seat == 0 && c.s.In.Phase == inWait && !lead && h.Seat == 0 {
		return false // the person has things to do, there is time
	}
	var bench *game.Entity
	if y.Seat != 0 {
		bench = r.g.Get(y.Seat)
	} else if h.Seat != 0 {
		bench = r.g.Get(h.Seat)
	} else {
		best := float32(1e9)
		for _, e := range r.fix[2] {
			if d := hyp(e.X+0.72, e.Z-1.4); r.d.types[e.Type] == "bench" && d < best {
				bench, best = e, d
			}
		}
	}
	switch {
	case bench == nil:
		return false
	case h.Seat == bench.ID:
		b.hold(mine)
		p.Pitch = -0.7 // on the ticket, not on him
	case h.Seat != 0:
		b.useIt(r.g.Get(h.Seat))
	case b.step(2, bench.X*0.3, bench.Z, 0.5, false):
		b.useIt(bench)
	}
	return true
}
