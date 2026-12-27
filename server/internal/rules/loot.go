package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Loot is a thing that lies somewhere.
type Loot struct {
	Till  float64 // when it is gone
	From  uint16  // who dropped it: it does not jump back at once
	Wait  float32
	Glow  float32 // seconds it still burns
	Still bool    // one has to take it by hand
	For   uint8   // only for hero For-1
}

func loot(e *game.Entity) *Loot {
	l, _ := e.Data.(*Loot)
	if l == nil {
		l = &Loot{}
		e.Data = l
	}
	return l
}

func (r *Rules) lay(item, n uint16, frame uint8, x, y, z float32, from uint16) *game.Entity {
	if len(r.items) >= r.d.World.MaxItems { // the oldest goes
		old := r.items[0]
		for _, e := range r.items {
			if loot(e).Till < loot(old).Till {
				old = e
			}
		}
		r.items = without(r.items, old)
		r.g.Remove(old)
	}
	e := r.g.Spawn(proto.KindItem, item, x, z)
	r.g.SetFrame(e, frame, x, y, z)
	e.Yaw = r.g.Rand.Float32() * 6
	e.Value = n
	*loot(e) = Loot{Till: r.g.Now + r.d.World.ItemLife, From: from, Wait: 2.5}
	r.items = append(r.items, e)
	return e
}

// shelve puts n of a thing of the chapter on its place.
func (r *Rules) shelve(i int, n uint16) {
	l := &r.ch.Loot[i]
	lt := loot(r.lay(l.item, n, l.Frame, l.At[0], l.At[1], l.At[2], 0))
	lt.Till, lt.Still = 1e12, true
	if l.Hero != nil {
		lt.For = *l.Hero + 1
	}
}

// spent is how many of an item is in the boards on the windows.
func (r *Rules) spent(item uint16) (n int) {
	c := r.d.bd(r.d.shutter).recipe
	if c == nil {
		return 0
	}
	for _, s := range c.needs {
		if s.item == item {
			for _, w := range r.wins {
				if w.State&buildBoarded != 0 {
					n += int(s.n)
				}
			}
		}
	}
	return
}

// owned is how many of an item both have: in the bags and the boxes of the train.
func (r *Rules) owned(item uint16) (n int) {
	for _, p := range r.g.Players {
		if r.expected(p) || r.online() == 0 {
			n += count(p.Self.Slots, item)
		}
	}
	if item == r.d.tickets[0] || item == r.d.tickets[1] {
		return // nobody reads a ticket in a chest
	}
	for f := range r.fix {
		for _, e := range r.fix[f] {
			n += count(fixed(e).Slots, item)
		}
	}
	return
}

// supply brings back what a quest cannot do without: dropped in the wood, burnt, torn off by them
// together with the boards. Never more than there was, so nothing is earned by it.
func (r *Rules) supply() {
	for i := range r.ch.Loot {
		l := &r.ch.Loot[i]
		if l.keep < 0 || r.s.Quests[l.keep].Done {
			continue
		}
		n := r.owned(l.item) + r.spent(l.item)
		var shelf *game.Entity
		for _, e := range r.items {
			if e.Type != l.item {
				continue
			}
			if loot(e).Still {
				shelf = e
			}
			if e.Frame != 0 || r.close(e) { // in the wood behind them it is lost
				n += int(e.Value)
			}
		}
		switch {
		case n >= int(l.N):
		case shelf != nil:
			shelf.Value += uint16(int(l.N) - n)
		default:
			r.shelve(i, uint16(int(l.N)-n))
		}
	}
}

// close: somebody can still go and pick it up.
func (r *Rules) close(e *game.Entity) bool {
	return hyp(e.WX-r.g.Pose[2].X, e.WZ-r.g.Pose[2].Z) < 60
}

// loot jumps into the bag of who comes by.
func (r *Rules) loot(dt float32) {
	for i := len(r.items) - 1; i >= 0; i-- {
		e := r.items[i]
		l := loot(e)
		l.Wait -= dt
		if l.Glow > 0 {
			if l.Glow -= dt; l.Glow <= 0 {
				l.Till = 0
			}
		}
		if r.g.Now > l.Till {
			r.items = without(r.items, e)
			r.g.Remove(e)
			continue
		}
		if l.Glow > 0 || l.Still {
			continue
		}
		for _, p := range r.g.Players {
			if r.up(p) && p.Frame == e.Frame && (l.From != p.ID || l.Wait < 0) && hyp(p.X-e.X, p.Z-e.Z) < 0.9 && r.take(p, e) {
				break
			}
		}
	}
}

// take a thing into the bag; true if nothing is left of it.
func (r *Rules) take(p *game.Player, e *game.Entity) bool {
	if e.Kind != proto.KindItem || !e.Alive() || loot(e).Glow > 0 {
		r.fail(p, "nothing")
		return false
	}
	if between(p.Entity, e) > r.d.Hero.UseReach {
		r.fail(p, "far")
		return false
	}
	if f := loot(e).For; f != 0 && f != p.Hero+1 && r.crew() > 1 && len(r.g.Players) > 1 {
		r.fail(p, "not_yours")
		return false
	}
	left := put(p.Self.Slots, e.Type, e.Value, r.d.it(e.Type).Stack)
	if left == e.Value {
		r.fail(p, "bag")
		return false
	}
	r.emit(ev{what: proto.WhatPick, src: p.ID, dst: e.ID, typ: e.Type, n: int(e.Value - left)})
	r.log("pick", p)
	p.Touch()
	r.hand(p, e.Type)
	if e.Value = left; left > 0 {
		return false
	}
	r.items = without(r.items, e)
	r.g.Remove(e)
	return true
}

// hand: what was just got and is for the hand is in the hand at once, if there is nothing in it or
// just a lamp: that one shines from the bag as well. Another tool, or the ticket, stays where it is.
func (r *Rules) hand(p *game.Player, item uint16) {
	d, held := r.d.it(item), p.Self.Held
	if d.Slot != "hand" || held == item || held != 0 && r.d.it(held).Light == 0 && count(p.Self.Slots, held) > 0 && !(r.ticket(held) && r.shown()) || held != 0 && item == r.d.flashlight {
		return
	}
	if r.ticket(item) { // it is held up only while that is the goal
		if q, _ := r.current(); held != 0 || q == nil || q.Steps[len(q.Steps)-1].Do != "hold_up" {
			return
		}
	}
	p.Self.Held = item
	p.Touch()
}

// gain puts things in the bag; what does not fit falls at the feet.
func (r *Rules) gain(p *game.Player, item, n uint16) {
	if n == 0 {
		return
	}
	left := put(p.Self.Slots, item, n, r.d.it(item).Stack)
	if n > left {
		r.emit(ev{what: proto.WhatPick, src: p.ID, typ: item, n: int(n - left)})
		p.Touch()
		r.hand(p, item)
	}
	if left > 0 {
		r.fail(p, "bag")
		r.lay(item, left, p.Frame, p.X, p.Y, p.Z, p.ID)
	}
}

func (r *Rules) drop(p *game.Player, slot, n int) {
	if slot < 0 || slot >= len(p.Self.Slots) || p.Self.Slots[slot].Item == 0 {
		r.fail(p, "nothing")
		return
	}
	s := &p.Self.Slots[slot]
	if n <= 0 || n > int(s.N) {
		n = int(s.N)
	}
	x, z := math.Sincos(float64(p.Yaw))
	k := float32(1)
	if p.Frame != 0 {
		k = 0.4
	}
	r.lay(s.Item, uint16(n), p.Frame, p.X+float32(x)*k, p.Y, p.Z+float32(z)*k, p.ID)
	if s.N -= uint16(n); s.N == 0 {
		*s = proto.Slot{}
	}
	p.Touch()
}

// toss throws a thing: a flare burns where it falls and keeps them off.
func (r *Rules) toss(p *game.Player, item uint16, x, z float32) {
	h := hero(p)
	d := r.d.it(item)
	if d.Throw == 0 || count(p.Self.Slots, item) == 0 {
		r.fail(p, "nothing")
		return
	}
	if r.early(p) {
		return
	}
	take(p.Self.Slots, item, 1)
	if d := hyp(x-p.WX, z-p.WZ); d > 18 {
		x, z = p.WX+(x-p.WX)*18/d, p.WZ+(z-p.WZ)*18/d
	}
	h.cool = 0.7 * r.tire(h, r.d.Hero.SwingCost)
	p.Touch()
	r.emit(ev{what: proto.WhatSound, src: p.ID, typ: item, x: x, z: z, key: "throw"})
	if d.Glow > 0 {
		loot(r.lay(item, 1, 0, x, 0, z, p.ID)).Glow = d.Glow
	}
	if d.Scares {
		r.scare(x, z, 7, 3)
	}
}
