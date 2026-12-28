package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func side(x float32) float32 { return float32(math.Copysign(1, float64(x))) }

// onTrain counts who holds on to the train, sits on the roof or is inside.
func (r *Rules) onTrain() (n int) {
	for _, e := range r.mons {
		if m := mon(e); m.Mode == modeHang || m.Mode == modeRoof || m.Mode == modeIn {
			n++
		}
	}
	return
}

func (r *Rules) room() bool {
	return float32(r.onTrain()) < max(2, float32(r.d.Passenger.GrabbersFar)*r.power())
}

func (r *Rules) taken(e *game.Entity, k int) bool {
	for _, o := range r.mons {
		if m := mon(o); o != e && m.Entry == k && (m.Mode == modeCome || m.Mode == modeHang) {
			return true
		}
	}
	return false
}

// entry picks where to get in: the nearest free window or step. own: only on this side.
func (r *Rules) entry(e *game.Entity, own bool) int {
	best, bs := -1, float32(1e9)
	for k := range r.entries {
		w := &r.entries[k]
		if r.taken(e, k) {
			continue
		}
		x, _, z := r.g.WorldOf(w.frame, w.x, 0, w.z)
		s := hyp(x-e.WX, z-e.WZ) + r.g.Rand.Float32()*6
		if own {
			lx, _, _ := r.g.LocalOf(w.frame, e.WX, r.g.Pose[w.frame].Y, e.WZ)
			if lx*w.x < 0 {
				continue
			}
		}
		if m := mon(e); m.Around > 0 { // away from who held the light
			s += 1.5 * max(0, 14-hyp(x-m.Fx, z-m.Fz))
		}
		switch {
		case w.frame == 1:
			s += 7 // the fire is there
		case w.win == nil:
			s += 3
		case w.win.State&buildBoarded != 0:
			s += 4
		case w.win.State&buildBroken != 0:
			s -= 4
		}
		if w.win == nil && r.stalking() && r.ordinaryBlow(e) {
			for _, p := range r.g.Players {
				if p.Frame == w.frame {
					s -= r.d.night.Stalk.Near
					break
				}
			}
		}
		if s < bs {
			best, bs = k, s
		}
	}
	return best
}

// approach: the train stands, somebody walks up to a window.
func (r *Rules) approach(e *game.Entity, m *Mon, s sight, speed, dt float32) {
	if m.Entry < 0 || m.Entry >= len(r.entries) || r.taken(e, m.Entry) && m.think > 0.19 {
		if m.Entry = r.entry(e, false); m.Entry < 0 {
			anim(e, proto.AnimStare)
			return
		}
	}
	w := &r.entries[m.Entry]
	q := &r.g.Pose[w.frame]
	lx, _, lz := q.In(e.WX, q.Y, e.WZ)
	half := r.d.train.Frames[w.frame-1].Half
	if !r.free(e, m, speed, dt) {
		return
	}
	if lx*w.x > 0 && max(lx, -lx) > half && max(lz-w.z, w.z-lz) < 9 { // along the wall of the car
		if max(lz-w.z, w.z-lz) < 0.5 && max(lx, -lx) < half+1.3 {
			if !r.room() || s.lit {
				r.look(e, q.X, q.Z)
				anim(e, proto.AnimStare)
				m.stuck = 0
				return
			}
			r.grab(e, m, m.Entry)
			return
		}
		x, _, z := q.Out(side(w.x)*(half+0.9), 0, w.z)
		anim(e, proto.AnimGallop)
		r.walk(e, x, z, speed, dt)
		r.look(e, x, z)
		return
	}
	// One point for each side of each car: the core remembers the ways to a few places only.
	x, _, z := q.Out(side(w.x)*(half+2), 0, 0)
	anim(e, proto.AnimGallop)
	r.g.Go(e, x, z, speed, dt)
}

// gallop: the train goes, they run beside it on all fours. Faster than outrun nobody keeps up.
func (r *Rules) gallop(e *game.Entity, m *Mon, d *monsterDef, s sight, dt float32) {
	if m.Entry < 0 || m.Entry >= len(r.entries) || m.think > 0.35 && r.taken(e, m.Entry) {
		if m.Entry = r.entry(e, true); m.Entry < 0 {
			r.become(e, modeFlee)
			return
		}
	}
	w := &r.entries[m.Entry]
	q := &r.g.Pose[w.frame]
	c := &r.d.train.Frames[w.frame-1]
	lx, _, lz := q.In(e.WX, q.Y, e.WZ)
	if lx*w.x < 0 && max(lx, -lx) > c.Half {
		m.Entry = -1
		return
	}
	speed := min(d.Speed.Chase, r.d.train.Outrun) * (0.86 + 0.14*float32(e.Value)/255)
	if s.lit {
		speed *= 0.55
	}
	dz := w.z - lz
	if dz > 25 && r.s.Engine.V > speed { // no, not this one. It stands and looks after them
		r.become(e, modeWatch)
		return
	}
	anim(e, proto.AnimGallop)
	if max(dz, -dz) < 0.7 && max(lx, -lx) < c.Half+1.4 && r.room() && !s.lit {
		r.grab(e, m, m.Entry)
		return
	}
	off := float32(0.8)
	if !r.room() { // no place to hold on: runs level with the windows and looks in
		off = 2 + float32(e.Value&3)*0.4
	}
	x, _, z := q.Out(side(w.x)*(c.Half+off), 0, w.z)
	sn, cs := math.Sincos(float64(q.Yaw))
	fx, fz := float32(sn), float32(cs)
	k := r.s.Engine.V * dt // where it will be by then
	r.walk(e, x+fx*k, z+fz*k, speed, dt)
	r.look(e, x+fx*4, z+fz*4)
}

// leap: by the rails before a passing train. In the light of a flashlight one does not dare.
func (r *Rules) leap(e *game.Entity, m *Mon, s sight, dt float32) {
	e.State |= monStares
	if p := r.nearest(e, false); p != nil {
		e.Target = p.ID
	}
	anim(e, proto.AnimStare)
	r.look(e, r.g.Pose[1].X, r.g.Pose[1].Z)
	if s.lit {
		e.State |= monLit
		m.Beam += dt
	}
	if r.hush() {
		return
	}
	if !r.moving() {
		if m.T > 6 {
			r.become(e, modeCome)
		}
		return
	}
	if m.Beam > 0.35 || !r.room() {
		return
	}
	if m.Entry < 0 && r.stalking() && e.Type == r.d.tMonster && !m.Still {
		m.Entry = r.platform(e)
	}
	if m.Entry < 0 { // which car: not all in one place
		m.Entry = -2 - r.g.Rand.Intn(2)
	}
	for k := range r.entries {
		w := &r.entries[k]
		if m.Entry >= 0 && k != m.Entry || m.Entry < 0 && int(w.frame) != -m.Entry {
			continue
		}
		x, _, z := r.g.LocalOf(w.frame, e.WX, r.g.Pose[w.frame].Y, e.WZ)
		if x*w.x > 0 && max(x, -x) < 4 && max(z-w.z, w.z-z) < 0.4+r.s.Engine.V*dt && !r.taken(e, k) {
			r.grab(e, m, k)
			return
		}
	}
}

func (r *Rules) grab(e *game.Entity, m *Mon, k int) {
	w := &r.entries[k]
	r.g.SetFrame(e, w.frame, w.x, w.y, w.z)
	r.become(e, modeHang)
	m.Entry, m.Prey, m.Cool = k, 0, r.d.Passenger.Hangs*(0.7+0.6*r.g.Rand.Float32())
	m.Knocks = 0
	m.Stalk = stalkMark{}
	if r.roll(0.35) && !(w.win == nil && r.stalking() && r.ordinaryBlow(e)) {
		m.Knocks = 2 + r.g.Rand.Intn(4) // this one goes up
	}
	e.Yaw = float32(math.Atan2(float64(-w.x), 0))
	e.Play(proto.AnimClimb)
	r.emit(ev{what: proto.WhatClimb, src: e.ID, at: e})
	r.log("grab", nil)
}

// fall: off the train, wherever one was.
func (r *Rules) fall(e *game.Entity) {
	if e.Frame == 0 {
		return
	}
	f := e.Frame
	x, _, z := r.g.WorldOf(f, side(e.X)*(r.d.train.Frames[f-1].Half+1.1), 0, e.Z)
	r.g.SetFrame(e, 0, x, 0, z)
	r.become(e, modeCome)
	m := mon(e)
	m.Entry, m.Prey, m.Stun, m.Back = -1, 0, 1.2, false
	e.Play(proto.AnimStunned)
	r.emit(ev{what: proto.WhatFall, src: e.ID, at: e})
	r.log("fall", nil)
}

// knock is the time from one blow at the glass to the next, palm from the start of the clip to the glass.
const knock, palm = 1.4, 0.4

// hang: outside at a window or a step. First it only looks in.
func (r *Rules) hang(e *game.Entity, m *Mon, d *monsterDef, s sight, dt float32) {
	if m.Entry < 0 || m.Entry >= len(r.entries) {
		r.fall(e)
		return
	}
	w := &r.entries[m.Entry]
	c := &r.d.train.Frames[w.frame-1]
	e.State |= monHangs
	if p := r.nearest(e, false); p != nil {
		e.Target = p.ID
	}
	if r.fear(e, m, s, dt) {
		r.fall(e) // and lies there first
		return
	}
	if m.Knocks > 0 {
		if m.Cool > 0 {
			anim(e, proto.AnimHang)
			return
		}
		anim(e, proto.AnimClimb)
		if e.Y += d.Speed.Climb * dt; e.Y >= c.Roof {
			r.g.SetFrame(e, w.frame, side(e.X)*0.6, c.Roof, e.Z)
			r.become(e, modeRoof)
			m.Entry, m.Cool = -1, 1
		}
		return
	}
	if m.Wind > 0 { // on the way in: arms, head, shoulders
		e.State |= monWindow
		anim(e, proto.AnimCrawl)
		if w.win != nil && w.win.State&buildBoarded != 0 {
			m.Wind = 0 // nailed up before its nose
			return
		}
		if m.Wind -= dt; m.Wind <= 0 {
			r.g.SetFrame(e, w.frame, w.in[0], c.Floor, w.in[1])
			r.become(e, modeIn)
			m.Entry, m.Cool = -1, 0.8
			r.log("inside", nil)
		}
		return
	}
	if m.Cool > 0 {
		if m.Cool <= knock-palm && m.Cool+dt > knock-palm && w.win != nil && e.Anim&127 == proto.AnimBang { // now the palm is at the glass
			if r.smash(w.win, d.Breaks, e) {
				m.Wind = 1.8
			}
			return
		}
		if m.T < 0.6 || e.Anim&127 != proto.AnimBang {
			anim(e, proto.AnimHang)
		}
		return
	}
	if w.win == nil {
		m.Wind = 0.9
		return
	}
	m.Cool = knock
	e.Play(proto.AnimBang)
}

// roof: goes to where somebody is below and knocks. Sometimes that is all it wants.
func (r *Rules) roof(e *game.Entity, m *Mon, d *monsterDef, dt float32) {
	c := &r.d.train.Frames[e.Frame-1]
	e.State |= monRoof
	e.Y = c.Roof
	if m.Stun > 0 {
		m.Stun -= dt
		return
	}
	p := r.nearest(e, false)
	if m.Wind > 0 && r.stalkPair() {
		p = r.playerOf(r.g.Get(m.Prey))
		if p == nil || !r.up(p) || p.Frame != e.Frame || !r.onRoof(p.Entity) {
			m.Wind = 0
			return
		}
	}
	x, z := float32(0), float32(0)
	if p != nil {
		e.Target = p.ID
		if p.Frame == e.Frame {
			x, z = p.X*0.6, p.Z
			if p.Y > c.Roof-0.6 && r.blow(e, m, d, p, sight{}, dt) {
				return
			}
		}
	}
	z = clamp(z, 0.5-c.Len/2, c.Len/2-0.5)
	if e.Frame == 1 {
		z = clamp(z, -3, -1.2) // the roof of the cab
	}
	if l := hyp(x-e.X, z-e.Z); l > 0.5 && m.Wind <= 0 {
		k := min(d.Speed.Roof*dt, l) / l
		e.Yaw = float32(math.Atan2(float64(x-e.X), float64(z-e.Z)))
		anim(e, proto.AnimCrawl)
		r.g.Step(e, (x-e.X)*k, (z-e.Z)*k)
		if m.T < 6 {
			return
		}
	}
	if m.Cool > 0 {
		return
	}
	if m.Knocks > 0 {
		m.Knocks--
		m.Cool = 0.7 + r.g.Rand.Float32()*2.2
		e.Play(proto.AnimBang)
		r.emit(ev{what: proto.WhatBang, src: e.ID, at: e, key: "roof"})
		return
	}
	if r.roll(0.45) { // and it is quiet
		r.fall(e)
		r.become(e, modeFlee)
		return
	}
	best, bd := -1, float32(9)
	for k := range r.entries {
		if w := &r.entries[k]; w.frame == e.Frame && !r.taken(e, k) {
			if dd := hyp(w.x-e.X, w.z-e.Z); dd < bd {
				best, bd = k, dd
			}
		}
	}
	if best < 0 {
		m.Knocks, m.Cool = 1, 2
		return
	}
	r.grab(e, m, best)
	m.Knocks = 0
}

// The train inside is one long corridor: a place in it is metres along the train.

func (r *Rules) along(frame uint8, z float32) float32 { return r.g.Cars[frame-1].Offset + z }

// carAt gives the car and z in it for a place in the corridor.
func (r *Rules) carAt(a float32) (uint8, float32) {
	best, bd := 0, float32(1e9)
	for i := range r.g.Cars {
		c := &r.g.Cars[i]
		if d := max(a-c.Offset, c.Offset-a) - c.Len/2; d < bd {
			best, bd = i, d
		}
	}
	return uint8(best + 1), a - r.g.Cars[best].Offset
}

// pass takes a step along the corridor to a place; a shut door is broken first.
func (r *Rules) pass(e *game.Entity, m *Mon, d *monsterDef, x, to, speed, dt float32) {
	a := r.along(e.Frame, e.Z)
	dir := side(to - a)
	left := (to - a) * dir
	for _, o := range r.doors {
		if o.X != 0 {
			continue
		}
		if at := r.along(o.Frame, o.Z); (at-a)*dir > 0 && (at-a)*dir < 0.8 && (to-at)*dir > 0 {
			if o.State&buildOpen != 0 { // through the doorway, not through the wall beside it
				if x = clamp(x, -0.2, 0.2); abs32(e.X) > 0.3 {
					left = max(0, min(left, (at-a)*dir-0.2))
				}
				continue
			}
			if m.Cool <= 0 {
				m.Cool = 1.4
				e.Play(proto.AnimBang)
				r.smash(o, d.Breaks, e)
			}
			return
		}
	}
	for _, o := range r.mons { // one behind the other, there is no room for two
		if o != e && o.Frame != 0 && mon(o).Mode == modeIn {
			if at := (r.along(o.Frame, o.Z) - a) * dir; at >= 0 && at < 0.8 && (at > 0 || o.ID < e.ID) && (to-a)*dir > 1.3 {
				anim(e, proto.AnimIdle)
				return
			}
		}
	}
	if (to-a)*dir > 1.2 {
		x = clamp(x, -0.25, 0.25) // by the aisle between the benches
	}
	dx := clamp(x-e.X, -speed*dt, speed*dt)
	f, z := r.carAt(a + dir*min(speed*dt, left))
	e.Yaw = float32(math.Atan2(float64(dx), float64(dir*speed*dt)))
	anim(e, proto.AnimWalk)
	r.g.SetFrame(e, f, e.X+dx, r.d.train.Frames[f-1].Floor, z)
}

// in: inside. If nobody is aboard, it takes a seat and waits.
func (r *Rules) in(e *game.Entity, m *Mon, d *monsterDef, s sight, dt float32) {
	e.State |= monInside
	if m.Stun <= 0 && r.driven(e, m, d, s, dt) {
		return
	}
	if !r.driving() {
		r.fear(e, m, s, dt)
	}
	if m.Around > 0 && !r.moving() { // out by itself, to come in from another side
		if r.slip(e, m, d, dt) {
			return
		}
	}
	if m.Stun > 0 {
		m.Stun -= dt
		anim(e, proto.AnimStunned)
		if m.Back && m.Stun < r.d.Passenger.BeamHold && r.g.Tick%2 == 0 { // back along the car; on a platform there is nowhere to go
			_, _, z := r.g.LocalOf(e.Frame, m.Fx, r.g.Pose[e.Frame].Y, m.Fz)
			if m.Aboard {
				z = m.Fs - r.g.Cars[e.Frame-1].Offset
			}
			c := &r.d.train.Frames[e.Frame-1]
			lim := c.Len/2 - 1.2
			if e.Frame == 1 { // the cab is small: only towards the back door, and between the lockers
				if to := max(e.Z-0.1, -3); e.Z <= z && to < e.Z {
					x := e.X
					if to < -2.4 {
						x = clamp(x, -0.3, 0.3)
					}
					r.g.SetFrame(e, 1, x, e.Y, to)
				}
			} else if to := clamp(e.Z+side(e.Z-z)*0.1, -lim, lim); abs32(e.Z) <= c.shut && r.doorsOpen(e.Frame, e.Z, to) {
				r.g.SetFrame(e, e.Frame, clamp(e.X, -0.6, 0.6), e.Y, to)
			}
		}
		return
	}
	var p *game.Player
	bd := float32(1e9)
	me := r.along(e.Frame, e.Z)
	for _, o := range r.g.Players {
		if m.Wind > 0 && r.stalkPair() && m.Prey != o.ID {
			continue
		}
		if !r.prey(o) || o.Frame == 0 || o.Y > r.d.train.Frames[o.Frame-1].Roof-0.6 {
			continue
		}
		l := abs32(r.along(o.Frame, o.Z) - me)
		if r.away(o) { // nobody to play with here
			continue
		}
		if hero(o).Down > 0 {
			if _, _, drag := r.hunters(e, o.ID); drag > 0 || r.moving() {
				continue
			}
			l += 4
		}
		if l < bd {
			p, bd = o, l
		}
	}
	if p == nil {
		m.Prey, m.Wind = 0, 0
		r.sit(e, m, d, dt)
		return
	}
	if e.Anim&127 == proto.AnimSit { // a passenger too many gets up
		if m.Cool <= 0 {
			m.Cool = 1
		} else if m.Cool < 0.1 {
			anim(e, proto.AnimIdle)
		}
		return
	}
	m.Prey, e.Target = p.ID, p.ID
	if hero(p).Down > 0 && between(e, p.Entity) < 1.1 {
		m.Wind = 0
		if !r.guarded(p) && !s.lit {
			r.become(e, modeDrag)
			hero(p).Held = true
		}
		return
	}
	if r.threshold(e, m, p, s) || m.Stalk.Target == p.ID && r.g.Now < m.Stalk.Turn && r.stalking() {
		r.look(e, p.WX, p.WZ)
		anim(e, proto.AnimStare)
		return
	}
	if (e.Frame == p.Frame || m.Wind > 0) && r.blow(e, m, d, p, s, dt) {
		return
	}
	speed := d.Speed.Walk * 1.5
	if s.lit {
		speed *= 0.3
	} else if r.stalking() && r.ordinaryBlow(e) && bd < r.d.night.Stalk.Near {
		speed = d.Speed.Run
	} else if r.lampNear(e) {
		speed *= 0.7
	}
	if e.Frame == p.Frame && between(e, p.Entity) < 0.95 && !r.apart(e, p.Entity) {
		r.look(e, p.WX, p.WZ)
		return
	}
	r.pass(e, m, d, p.X, r.along(p.Frame, p.Z), speed, dt)
}

// slip: out of a standing car by the nearest way that is not past the light, still after them.
func (r *Rules) slip(e *game.Entity, m *Mon, d *monsterDef, dt float32) bool {
	var o *game.Entity
	c, ok := r.play.(*ch3)
	lit := ok && c.safeLight() && m.Mode == modeFlee
	x, z, porch := r.porch(e)
	if porch {
		m.Exit = 0
	} else {
		if lit {
			o = c.litDoor(e)
			if o == nil {
				return false
			}
		} else if o = r.g.Get(m.Exit); o == nil || o.Frame != e.Frame || r.latchOwner(o) != nil {
			_, _, at := r.g.LocalOf(e.Frame, m.Fx, r.g.Pose[e.Frame].Y, m.Fz)
			if m.Exit = r.exit(e, at); m.Exit == 0 {
				return false
			}
			o = r.g.Get(m.Exit)
		}
		if x, z = clamp(o.X, -0.75, 0.75), o.Z; o.X != 0 {
		} else if o.State&(buildOpen|buildBroken) != 0 {
			z += side(o.Z) * 0.3 // out to the steps, and whoever looks sees where it went
		} else {
			z -= side(o.Z) * 0.35 // before the door, not in it
		}
	}
	if lit && o != nil {
		m.Around = r.d.Passenger.Around
		r.look(e, o.WX, o.WZ)
		if hyp(x-e.X, z-e.Z) > .15 {
			if abs32(z-e.Z) > .15 {
				x = c.aisle(e, 0, z)
			}
			step := d.Speed.Walk * dt
			r.g.SetFrame(e, e.Frame, e.X+clamp(x-e.X, -step, step), e.Y, e.Z+clamp(z-e.Z, -step, step))
			anim(e, proto.AnimWalk)
			return true
		}
		if r.latchOwner(o) != nil {
			anim(e, proto.AnimIdle)
			return true
		}
	} else if l := hyp(x-e.X, z-e.Z); l > 0.15 {
		k := min(d.Speed.Walk*dt, l) / l
		r.g.SetFrame(e, e.Frame, e.X+(x-e.X)*k, e.Y, e.Z+(z-e.Z)*k)
		r.look(e, m.Fx, m.Fz)
		anim(e, proto.AnimPeek)
		return true
	}
	if o != nil {
		if r.open(o, e); o.X == 0 {
			return true
		}
	}
	left := m.Around
	r.fall(e)
	e.Play(proto.AnimClimb)
	m.Around, m.Stun, m.Exit = left, 0.4, 0
	return true
}

// open: it goes out by a door or a window that is shut.
func (r *Rules) open(o, e *game.Entity) {
	if o.State&(buildOpen|buildBroken) != 0 {
		return
	}
	if o.Type == r.d.window { // with its back through the glass
		o.HP, o.State = 0, o.State|buildBroken
		r.s.Stats.Broken++
		r.emit(ev{what: proto.WhatBroke, src: e.ID, dst: o.ID, typ: o.Type, at: o})
	} else {
		o.State |= buildOpen
		r.emit(ev{what: proto.WhatDoor, src: e.ID, dst: o.ID, at: o, n: buildOpen})
	}
}

// opened: a hero threw a door open. Who stands in the light and can get to it flies out at once.
// A door that one of them opens or breaks is not that.
func (r *Rules) opened(o *game.Entity) {
	if !r.driving() {
		return
	}
	for _, e := range r.mons {
		if m := mon(e); m.Mode == modeIn && e.Frame == o.Frame && m.Out > 0 && r.watched(e).lit && r.doorsOpen(e.Frame, e.Z, o.Z) {
			m.Exit, m.Fling = o.ID, true
		}
	}
}

// porch is the place over the steps for who is in the cab or at the end of a car, behind its
// door: from there one gets off without a door.
func (r *Rules) porch(e *game.Entity) (x, z float32, ok bool) {
	ok = e.Frame == 1
	for _, o := range r.doors {
		ok = ok || o.Frame == e.Frame && o.X == 0 && abs32(e.Z) > abs32(o.Z) && e.Z*o.Z > 0
	}
	if !ok {
		return
	}
	best := float32(1e9)
	l := r.d.train.Frames[e.Frame-1].Steps
	for i := range l {
		if d := hyp(l[i].To[0]-e.X, l[i].To[1]-e.Z); d < best {
			best, x, z = d, l[i].To[0], l[i].To[1]
		}
	}
	return
}

func (r *Rules) driving() bool { return r.s.Engine.V >= r.d.Passenger.Eject.Speed }

// exit picks where the light drives one out: an open door or a broken window first, then a shut
// door, and only then whole glass. Not past the one who holds the light, not through boards.
func (r *Rules) exit(e *game.Entity, lightZ float32) uint16 {
	best, bs := uint16(0), float32(1e9)
	try := func(o *game.Entity, cost float32) {
		if o.Frame != e.Frame || r.latchOwner(o) != nil {
			return
		}
		s := abs32(o.Z-e.Z) + cost
		if (o.Z-lightZ)*(e.Z-lightZ) < 0 {
			s += 20
		}
		if s < bs {
			best, bs = o.ID, s
		}
	}
	for _, o := range r.doors {
		if o.State&buildOpen != 0 {
			try(o, 0)
		} else {
			try(o, 1)
		}
	}
	for _, w := range r.wins {
		if w.State&buildBroken != 0 && w.State&buildBoarded == 0 {
			try(w, 0.5)
		} else if w.State&buildBoarded == 0 {
			try(w, 4)
		}
	}
	return best
}

// driven: on the way the light makes one back to a door or a window; after some seconds of light
// it falls out. Without the light the count goes back, but slowly. True while it does only that.
func (r *Rules) driven(e *game.Entity, m *Mon, d *monsterDef, s sight, dt float32) bool {
	b := &r.d.Passenger.Eject
	if !r.driving() {
		m.Out, m.Exit, m.Fling = 0, 0, false
		return false
	}
	if !s.lit && !m.Fling {
		if m.Out = max(0, m.Out-dt*b.Back); m.Out == 0 {
			m.Exit = 0
		}
		return false
	}
	m.Wind, m.Beam = 0, 0
	m.Out += dt * m.Light.rate()
	if s.lit {
		e.State |= monLit
	}
	x, z, porch := r.porch(e)
	o := r.g.Get(m.Exit)
	if porch {
		o, m.Exit = nil, 0
	} else if o == nil || o.Frame != e.Frame || o.State&buildBoarded != 0 || r.latchOwner(o) != nil {
		at := float32(1e6)
		if s.by != nil {
			_, _, at = r.g.LocalOf(e.Frame, s.by.WX, s.by.WY, s.by.WZ)
		}
		if m.Exit = r.exit(e, at); m.Exit == 0 { // all is nailed up: it can only cower
			anim(e, proto.AnimStunned)
			return true
		}
		o = r.g.Get(m.Exit)
	}
	through := false
	if o != nil {
		x, z = clamp(o.X, -0.75, 0.75), o.Z
		if through = o.X == 0 && o.State&buildOpen != 0 && (m.Fling || m.Out >= b.Hold); through {
			z += side(o.Z) * 0.3 // out to the steps
		} else if o.X == 0 {
			z -= side(o.Z) * 0.35 // before the door, not in it
		}
		e.Target = o.ID // the eyes go there again and again
	}
	speed := b.Walk * m.Light.rate()
	if m.Fling {
		speed = d.Speed.Run
	}
	l := hyp(x-e.X, z-e.Z)
	if l > 0.15 {
		k := min(speed*dt, l) / l
		r.g.SetFrame(e, e.Frame, e.X+(x-e.X)*k, r.d.train.Frames[e.Frame-1].Floor, e.Z+(z-e.Z)*k)
		anim(e, proto.AnimPeek)
	} else {
		anim(e, proto.AnimHang)
	}
	if s.by != nil {
		r.look(e, s.by.WX, s.by.WZ)
	}
	if l > 0.3 || through || m.Out < b.Hold && !m.Fling {
		return true
	}
	if o != nil {
		if r.open(o, e); o.X == 0 { // and on to the steps
			m.Fling = true
			return true
		}
	}
	r.fall(e)
	r.become(e, modeFlee)
	m.Out, m.Exit, m.Fling = 0, 0, false
	r.log("ejected", s.by)
	return true
}

func abs32(v float32) float32 { return max(v, -v) }

func (r *Rules) lampNear(e *game.Entity) bool {
	for _, o := range r.fix[e.Frame] {
		if o.Type == r.d.lamp && o.State&buildOn != 0 && abs32(o.Z-e.Z) < r.d.Passenger.LampFear {
			return true
		}
	}
	return false
}

// sit: nobody is here. It looks for a seat of its own.
func (r *Rules) sit(e *game.Entity, m *Mon, d *monsterDef, dt float32) {
	if e.Frame == 1 { // not in the cab
		r.pass(e, m, d, 0, r.along(2, 4), d.Speed.Walk, dt)
		return
	}
	x, z := 0.72*float32(1-2*int(e.ID&1)), float32(1.35)
	if e.ID&2 != 0 {
		z = 2.7
	}
	if abs32(e.Z-z) > 0.1 || abs32(e.X-x) > 0.1 {
		r.pass(e, m, d, x, r.along(e.Frame, z), d.Speed.Walk, dt)
		return
	}
	e.Yaw = -float32(math.Pi) / 2 * side(x)
	anim(e, proto.AnimSit)
}

// dragOut: from inside a standing train to the platform and down the step.
func (r *Rules) dragOut(e *game.Entity, m *Mon, p *game.Player, speed, dt float32) {
	c := &r.d.train.Frames[e.Frame-1]
	k := -1
	for i := range c.Steps {
		if k < 0 || abs32(c.Steps[i].To[1]-e.Z)+abs32(c.Steps[i].To[0]-e.X)*0.1 < abs32(c.Steps[k].To[1]-e.Z)+abs32(c.Steps[k].To[0]-e.X)*0.1 {
			k = i
		}
	}
	s := &c.Steps[k]
	if abs32(e.Z-s.To[1]) < 0.15 {
		x, _, z := r.g.WorldOf(e.Frame, side(s.X)*(c.Half+0.7), 0, s.Z)
		hx, _, hz := r.g.WorldOf(e.Frame, side(s.X)*(c.Half+0.5), 0, s.Z)
		r.g.SetFrame(e, 0, x, 0, z)
		r.lead(p, 0, hx, 0, hz)
		r.emit(ev{what: proto.WhatFall, src: e.ID, dst: p.ID, at: p.Entity})
		return
	}
	for _, o := range r.doors { // it opens the door like anybody would
		if o.Frame == e.Frame && o.X == 0 && abs32(o.Z-e.Z) < 0.6 {
			o.State |= buildOpen
		}
	}
	to := e.Z + clamp(s.To[1]-e.Z, -speed*dt, speed*dt)
	x := e.X * 0.9
	r.g.SetFrame(e, e.Frame, x, c.Floor, to)
	r.look(e, p.WX, p.WZ)
	if l := hyp(p.X-e.X, p.Z-e.Z); l > 0.8 {
		q := (l - 0.8) / l
		r.lead(p, e.Frame, p.X+(e.X-p.X)*q, c.Floor, p.Z+(e.Z-p.Z)*q)
	}
}
