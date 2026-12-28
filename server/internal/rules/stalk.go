package rules

import (
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The first beam teaches this pursuer to step across it. Commit to one
// side in world space: turning a torch must not steer the pursuer.
type stalkMark struct {
	Lunge       bool
	Target      uint16
	X, Z        float32
	Turn, Until float64
}

func (r *Rules) stalkPair() bool {
	return r.g.World.Mode == 2 && r.g.World.Chapter <= 4 && len(r.g.Players) == 2 &&
		r.g.Players[0].Who != 0 && r.g.Players[1].Who != 0
}

func (r *Rules) stalking() bool {
	if !r.stalkPair() || !r.hardNight() || r.s.Done || r.hush() || r.s.Phase == proto.PhaseArrive {
		return false
	}
	for _, p := range r.g.Players {
		if h := hero(p); h.Gone || h.back > 0 || p.Paused {
			return false
		}
	}
	// Station guests are called by the lamp script during the pause
	// in scheduled waves. Never start a wave or cross into the scene.
	station := r.g.World.Chapter == 3 && r.s.Ch3 != nil && r.s.Ch3.Taken && !r.s.Ch3.Lit
	if r.s.Phase == proto.PhaseStop && (!station && r.s.T < r.stopDef().Quiet || r.s.Night.Rest > r.g.Now) {
		return false
	}
	return true
}

// Choose an existing watcher with a short route. The director still
// decides if and when there is room for someone to join the chase.
func (r *Rules) closeWatcher(typ uint16) *game.Entity {
	var best *game.Entity
	dist := float32(1e9)
	for _, e := range r.mons {
		if !r.canCall(e, typ) {
			continue
		}
		p := r.nearest(e, true)
		if p == nil {
			p = r.nearest(e, false)
		}
		if p != nil {
			d := between(e, p.Entity)
			if p.Frame == 0 && !r.sees(p, e, d) {
				d += r.d.night.Space.Clear
			}
			if d < dist {
				best, dist = e, d
			}
		}
	}
	return best
}

func (r *Rules) stalkWarn(e *game.Entity, m *Mon, p *game.Player) bool {
	for _, o := range r.mons {
		if n := mon(o); o != e && n.Prey == p.ID && n.Wind > 0 && n.Mode != modeHang {
			return false
		}
	}
	m.Stalk = stalkMark{Target: p.ID, Until: r.g.Now + r.d.night.Stalk.Rush}
	r.emit(ev{what: proto.WhatWhisper, src: e.ID, dst: p.ID, at: e})
	m.Known |= 1 << (p.Hero & 1)
	return true
}

// After the audible step, a single beam still builds fear at full rate.
// Crossed beams and the dynamo stop the rush immediately.
func (r *Rules) flank(e *game.Entity, m *Mon, d *monsterDef, p *game.Player, s sight, dt float32) bool {
	a, c := &m.Stalk, &r.d.night.Stalk
	if m.ring || m.Wind > 0 || !r.ordinaryBlow(e) || !r.stalking() || r.breakCover(m, s) {
		a.Until = 0
		return false
	}
	far := between(e, p.Entity)
	if a.Target != p.ID || a.Until <= r.g.Now {
		if !s.lit || m.Light.direct == 0 || m.Beam < c.Learn || far > c.Near || far < d.Reach || !r.sees(p, e, far) {
			return false
		}
		if !r.stalkWarn(e, m, p) {
			return false
		}
		sign := float32(1 - 2*int(e.ID&1))
		dx, dz := (e.WX-p.WX)/far, (e.WZ-p.WZ)/far
		a.X, a.Z = p.WX+dz*sign*c.Side, p.WZ-dx*sign*c.Side
		a.Turn = r.g.Now + c.Turn
		r.log("flank", p)
	}
	if (far <= c.Lunge && r.g.Now >= a.Turn) || far <= d.Reach*0.7+e.R+p.R || !r.sees(p, e, far) {
		return false
	}
	anim(e, proto.AnimGallop)
	if r.g.Now < a.Turn {
		r.walk(e, a.X, a.Z, d.Speed.Run, dt)
	} else {
		r.walk(e, p.WX, p.WZ, d.Speed.Run, dt)
	}
	return true
}

// Wait just inside the entrance and listen. No shortcut through the
// door: pass still handles the latch, obstacles and other pursuers.
func (r *Rules) threshold(e *game.Entity, m *Mon, p *game.Player, s sight) bool {
	if !r.stalking() || !r.ordinaryBlow(e) || s.lit || m.Wind > 0 || m.Stalk.Target != 0 || p.Frame != e.Frame ||
		abs32(e.Z) < r.d.train.Frames[e.Frame-1].shut || between(e, p.Entity) > r.d.night.Stalk.Near {
		return false
	}
	if !r.stalkWarn(e, m, p) {
		return false
	}
	m.Stalk.Turn = r.g.Now + r.d.night.Stalk.Listen
	r.log("threshold", p)
	return true
}

// A fresh wound draws the others only while it is visible and close.
// The normal hunter limit, help, light and escape all take precedence.
func (r *Rules) trail(e *game.Entity, p *game.Player) bool {
	h := hero(p)
	return h.HP < r.d.Hero.HP && h.calm < r.d.Hero.Calm && h.Down == 0 && h.back <= 0 &&
		between(e, p.Entity) < r.d.night.Stalk.Near && r.stalking() && r.ordinaryBlow(e) &&
		r.sees(p, e, between(e, p.Entity))
}

// Back out of reach during recovery and return from the open side.
// Time to the next swing is still the ordinary cooldown.
func (r *Rules) recoil(e *game.Entity, m *Mon, d *monsterDef, p *game.Player, dt float32) bool {
	if m.Wind > 0 || m.ring || m.Cool <= r.d.night.Stalk.Spring || !r.trail(e, p) {
		return false
	}
	dx, dz := e.WX-p.WX, e.WZ-p.WZ
	far := hyp(dx, dz)
	if far <= 0 {
		return false
	}
	sign := float32(1 - 2*int(e.ID&1))
	if far < r.d.night.Stalk.Recoil {
		sign = 0
	}
	off := r.d.night.Stalk.Side / far
	anim(e, proto.AnimFlee)
	r.walk(e, p.WX+(dx+sign*dz)*off, p.WZ+(dz-sign*dx)*off, d.Speed.Flee, dt)
	r.look(e, p.WX, p.WZ)
	return true
}

// Reserve opposite ends of the occupied passenger car. A missed
// platform is gone for good. Keep the same jump distance as leap.
func (r *Rules) platform(e *game.Entity) int {
	for _, p := range r.g.Players {
		if p.Frame < 2 {
			continue
		}
		x, _, _ := r.g.LocalOf(p.Frame, e.WX, r.g.Pose[p.Frame].Y, e.WZ)
	next:
		for k, w := range r.entries {
			if w.frame != p.Frame || w.win != nil || x*w.x <= 0 || r.taken(e, k) {
				continue
			}
			for _, o := range r.mons {
				m := mon(o)
				if o == e || (m.Mode != modeJump && m.Mode != modeHang) || m.Entry < 0 || m.Entry >= len(r.entries) {
					continue
				}
				if other := r.entries[m.Entry]; other.frame == w.frame && other.z == w.z {
					continue next
				}
			}
			return k
		}
	}
	return -1
}

// Even between waves a pursuer can decide to leave the yard.
func (r *Rules) inYard(e *game.Entity) bool {
	return r.g.World.Chapter == 2 && r.s.Phase == proto.PhaseStop && e.Frame == 0 &&
		(r.g.World.Mode != 2 || r.stalkPair()) && !r.hush() && !r.s.Done && mon(e).Mode == modeCome && r.ordinaryBlow(e)
}

func (r *Rules) yardWitness(e, o *game.Entity) bool {
	return o != e && o.Frame == 0 && mon(o).Mode == modeCome && r.ordinaryBlow(o) &&
		between(e, o) <= r.d.night.Stalk.Near && !r.g.Walled(e.WX, e.WZ, o.WX, o.WZ) &&
		r.g.Sees(e.WX, e.WZ, o.WX, o.WZ) && r.g.Clear(e, o)
}

// A clean miss is free. Keep successful contacts across rushes.
func (r *Rules) yardContact(e *game.Entity, m *Mon, s sight) {
	if !r.inYard(e) {
		return
	}
	m.YardContacts++
	limit := r.d.night.Stalk.YardContacts
	if r.g.World.Mode != 2 {
		limit = r.d.night.Stalk.CalmContacts
	}
	if m.YardContacts >= limit || s.lit && m.Light.direct > 0 {
		r.become(e, modeFlee)
		return
	}
	// Yield the chase instead of taking turns hitting the same target.
	for _, o := range r.mons {
		if mon(o).Prey == m.Prey && r.yardWitness(e, o) {
			r.become(e, modeFlee)
			return
		}
	}
}

// A foiled swing scatters the witnesses waiting close by in the yard.
// Flee uses the regular walkable route and lets them leave out of sight.
func (r *Rules) scatterYard(e *game.Entity) {
	if !r.inYard(e) {
		return
	}
	r.become(e, modeFlee)
	r.s.Night.Rest = max(r.s.Night.Rest, r.g.Now+float64(r.d.night.Pair.Recovery))
	for _, o := range r.mons {
		if mon(o).Wind <= 0 && r.yardWitness(e, o) {
			r.become(o, modeFlee)
		}
	}
}
