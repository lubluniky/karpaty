package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Those without a ticket. Owned by forge-ai: what is here is the simplest that lives, the names
// and what they mean to the others are the contract.

// Bits of State of a monster, see data/STATE.md.
const (
	monStares = 1 << iota
	monLit
	monWindup
	monHangs
	monRoof
	monInside
	monWindow
	monHurt
	monTrapped
	monHalf
)

// What one of them is doing.
const (
	modeWatch = iota // stands between the trees
	modeQueue        // stands in the line at the tail
	modeCome         // on the ground, to the train or to somebody
	modeJump         // waits by the rails for the train to pass
	modeHang         // outside on a car, at entries[Entry]
	modeRoof
	modeIn // inside a car
	modeFlee
	modeFade // beaten, sinks into a wet coat
)

// Mon is what the rules know of a monster, saved with it.
type Mon struct {
	Mode       int
	T          float32 // seconds in this mode
	Entry      int     // of r.entries
	Cool, Wind float32
	Beam       float32 // how long the light was on it
	Nerve      int     // how many times it came back
	Stun       float32
	Still      bool // the one who stands apart and never comes
}

func mon(e *game.Entity) *Mon {
	m, _ := e.Data.(*Mon)
	if m == nil {
		m = &Mon{}
		e.Data = m
	}
	return m
}

func (r *Rules) become(e *game.Entity, mode int) { m := mon(e); m.Mode, m.T, m.Wind = mode, 0, 0 }

// appear puts a new one on the ground. nil when there are too many.
func (r *Rules) appear(mode int, x, z float32) *game.Entity {
	if len(r.mons) >= r.d.World.MaxMonsters {
		return nil
	}
	e := r.g.Spawn(proto.KindMonster, r.d.tMonster, x, z)
	d := r.d.md(e.Type)
	e.R, e.HP, e.HPMax = d.R, d.HP, d.HP
	e.Value = uint16(r.g.Rand.Intn(256))
	e.Data = &Mon{Mode: mode}
	r.mons = append(r.mons, e)
	return e
}

// vanish takes one away without a trace.
func (r *Rules) vanish(e *game.Entity) {
	r.mons = without(r.mons, e)
	r.g.Remove(e)
}

// rouse makes one who stands and waits come: from the queue first. false: nobody stands.
func (r *Rules) rouse() bool {
	for _, want := range []int{modeQueue, modeWatch} {
		for _, e := range r.mons {
			if m := mon(e); m.Mode == want && !m.Still {
				r.become(e, modeCome)
				return true
			}
		}
	}
	return false
}

// wound is a blow of p at e.
func (r *Rules) wound(e *game.Entity, dmg float32, p *game.Player) {
	m := mon(e)
	if m.Mode == modeFade {
		return
	}
	e.HP -= min(e.HP, uint16(dmg))
	m.Stun, m.Wind = 0.4, 0
	r.emit(ev{what: proto.WhatHit, src: p.ID, dst: e.ID, at: e, n: int(dmg)})
	if e.HP > 0 {
		return
	}
	r.become(e, modeFade)
	e.Play(proto.AnimDie)
	r.s.Stats.Faded++
	r.emit(ev{what: proto.WhatDie, src: p.ID, dst: e.ID, at: e})
	r.log("fade", p)
}

// scare makes everybody within dist of a place in the world start back for some seconds.
func (r *Rules) scare(x, z, dist, sec float32) {
	for _, e := range r.mons {
		if m := mon(e); m.Mode != modeFade && hyp(e.WX-x, e.WZ-z) < dist {
			m.Stun = max(m.Stun, sec)
		}
	}
}

// monsters moves all of them and counts them for the others: r.count.
func (r *Rules) monsters(dt float32) {
	if len(r.entries) == 0 {
		r.ways()
	}
	r.count = tally{}
	for i := len(r.mons) - 1; i >= 0; i-- {
		e := r.mons[i]
		m := mon(e)
		d := r.d.md(e.Type)
		m.T += dt
		m.Cool -= dt
		switch m.Mode {
		case modeFade:
			if m.T > r.d.Passenger.Fade {
				r.vanish(e)
			}
			continue
		case modeWatch, modeQueue, modeJump:
			r.count.watchers++
			e.State = monStares
			if m.T > 1 && between(e, r.g.Players[0].Entity) > 90 {
				r.vanish(e)
			}
			continue
		case modeFlee:
			r.vanish(e)
			continue
		}
		r.count.attackers++
		if m.Stun > 0 {
			m.Stun -= dt
			continue
		}
		var t *game.Player
		for _, p := range r.g.Players {
			if r.up(p) && (t == nil || between(p.Entity, e) < between(t.Entity, e)) {
				t = p
			}
		}
		if t == nil {
			continue
		}
		e.Target = t.ID
		if e.Frame != 0 {
			r.count.inside++
		}
		if e.Frame == t.Frame || e.Frame == 0 && t.Frame == 0 {
			if r.g.Chase(e, t.Entity, d.Speed.Run, dt) == game.Arrived && m.Cool <= 0 {
				m.Cool = d.Cooldown
				r.hurt(t, d.Damage, e)
			}
			continue
		}
		if e.Frame == 0 { // straight to the nearest step
			k, bd := 0, float32(1e9)
			for n := range r.entries {
				w := &r.entries[n]
				x, _, z := r.g.WorldOf(w.frame, w.x, w.y, w.z)
				if dd := hyp(x-e.WX, z-e.WZ); dd < bd && (w.win == nil || w.win.State&buildBroken != 0) {
					k, bd = n, dd
				}
			}
			w := &r.entries[k]
			x, _, z := r.g.WorldOf(w.frame, w.x, w.y, w.z)
			r.g.Go(e, x, z, d.Speed.Run, dt)
			if bd < 1.2 {
				r.g.SetFrame(e, w.frame, w.in[0], r.d.train.Frames[w.frame-1].Floor, w.in[1])
				r.become(e, modeIn)
			} else if bd > r.d.Passenger.LoseAt {
				r.vanish(e)
			}
			continue
		}
		r.g.SetFrame(e, 0, e.WX+2.5*float32(math.Copysign(1, float64(e.X))), 0, e.WZ)
		r.become(e, modeCome)
	}
}
