package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Loot is a thing on the ground.
type Loot struct {
	Till float64 // when it is gone
	From uint16  // who dropped it: it does not jump back at once
	Wait float32
	Glow float32 // seconds it still shines
}

func loot(e *game.Entity) *Loot {
	l, _ := e.Data.(*Loot)
	if l == nil {
		l = &Loot{}
		e.Data = l
	}
	return l
}

func (r *Rules) lay(item, n uint16, x, z float32, from uint16) *game.Entity {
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
	a := r.g.Rand.Float64() * 2 * math.Pi
	e := r.g.Spawn(proto.KindItem, item, x+float32(math.Sin(a))*0.5, z+float32(math.Cos(a))*0.5)
	e.Value = n
	*loot(e) = Loot{Till: r.g.Now + r.d.World.ItemLife, From: from, Wait: 2.5}
	r.items = append(r.items, e)
	return e
}

// loot jumps into the bag of who comes by.
func (r *Rules) loot(dt float32) {
	for i := len(r.items) - 1; i >= 0; i-- {
		e := r.items[i]
		l := loot(e)
		l.Glow = max(0, l.Glow-dt)
		l.Wait -= dt
		if r.g.Now > l.Till {
			r.items = without(r.items, e)
			r.g.Remove(e)
			continue
		}
		for _, p := range r.g.Players {
			if r.up(p) && (l.From != p.ID || l.Wait < 0) && l.Glow == 0 && hyp(p.X-e.X, p.Z-e.Z) < 1.3 && r.lift(p, e) {
				break
			}
		}
	}
}

// lift takes a thing from the ground; true if nothing is left of it.
func (r *Rules) lift(p *game.Player, e *game.Entity) bool {
	if e.Kind != proto.KindItem || !e.Alive() || !r.reach(p, e, r.d.Hero.UseReach) {
		return false
	}
	left := put(p.Self.Slots, e.Type, e.Value, r.d.it(e.Type).Stack)
	if left == e.Value {
		return false
	}
	r.emit(ev{what: proto.WhatPick, src: p.ID, dst: e.ID, typ: e.Type, n: int(e.Value - left)})
	if loot(e).From == 0 {
		r.count("gather", e.Type, int(e.Value-left))
	}
	p.Touch()
	if e.Value = left; left > 0 {
		return false
	}
	r.items = without(r.items, e)
	r.g.Remove(e)
	return true
}

func (r *Rules) drop(p *game.Player, slot, n int) {
	if slot >= len(p.Self.Slots) || p.Self.Slots[slot].Item == 0 {
		return
	}
	s := &p.Self.Slots[slot]
	if n <= 0 || n > int(s.N) {
		n = int(s.N)
	}
	x, z := math.Sincos(float64(p.Yaw))
	r.lay(s.Item, uint16(n), p.X+float32(x)*1.2, p.Z+float32(z)*1.2, p.ID)
	if s.N -= uint16(n); s.N == 0 {
		*s = proto.Slot{}
	}
	p.Touch()
}

// toss throws a thing: an ember scares and burns, a glowcap shines where it falls.
func (r *Rules) toss(p *game.Player, item uint16, x, z float32) {
	h := hero(p)
	d := r.d.it(item)
	if h.cool > 0 || d.Throw == 0 {
		return
	}
	if dist := hyp(x-p.X, z-p.Z); dist > 16 {
		x, z = p.X+(x-p.X)*16/dist, p.Z+(z-p.Z)*16/dist
	}
	if !take(p.Self.Slots, item, 1) {
		return
	}
	h.cool = 0.6 * r.tire(h, r.d.Hero.SwingCost)
	p.Touch()
	r.emit(ev{what: proto.WhatSound, src: p.ID, typ: item, x: x, z: z, key: "throw"})
	hit := float32(1.2)
	if d.Scares {
		hit = 3
	}
	for i := len(r.mons) - 1; i >= 0; i-- {
		if m := r.mons[i]; hyp(m.X-x, m.Z-z) < hit+m.R {
			r.wound(m, d.Throw, p, d.Scares)
			if !d.Scares {
				break
			}
		}
	}
	if d.Scares {
		r.scare(x, z, 6, 3)
	}
	if d.Light > 0 {
		e := r.lay(item, 1, x, z, p.ID)
		loot(e).Glow = 25
	}
}
