package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

func (r *Rules) moving() bool { return r.s.Engine.V > 0.4 }

// walk takes a step straight to a place in the world and looks there.
func (r *Rules) walk(e *game.Entity, x, z, speed, dt float32) {
	dx, dz := x-e.WX, z-e.WZ
	d := hyp(dx, dz)
	if d < 0.03 {
		return
	}
	k := min(speed*dt, d) / d
	r.g.Step(e, dx*k, dz*k)
}

// free: it moves as it should. If something holds it for a while, it goes round to one side,
// then to the other, and at last it is not there any more when nobody looks.
func (r *Rules) free(e *game.Entity, m *Mon, speed, dt float32) bool {
	if m.step > 0 {
		m.step -= dt
		r.walk(e, m.gx, m.gz, speed, dt)
		return false
	}
	if m.stuck += dt; m.stuck < 1 {
		return true
	}
	went := hyp(e.WX-m.px, e.WZ-m.pz)
	m.stuck, m.px, m.pz = 0, e.WX, e.WZ
	if went > 0.5 {
		m.tries = 0
		return true
	}
	if m.tries++; m.tries > 5 && r.unseen(e.WX, e.WZ) {
		m.tries = 99
	}
	a := float64(e.Yaw) + 1.7*float64(1-2*(m.tries&1))
	m.gx, m.gz, m.step = e.WX+3*float32(math.Sin(a)), e.WZ+3*float32(math.Cos(a)), 0.7
	return true
}

// crowded: as many are after them as the siege allows. Whoever only looks on, or is late, does not join in.
// It counts anew: r.count is being made while they move.
func (r *Rules) crowded() bool {
	step, _, _ := r.siegeNow()
	n := 0
	for _, e := range r.mons {
		switch mon(e).Mode {
		case modeFade, modeFlee, modeWatch, modeJump, modeQueue:
		default:
			n++
		}
	}
	return n >= max(step.Max, 3)
}

// watch: one between the trees. It steps nearer while no light is on it and not both look.
func (r *Rules) watch(e *game.Entity, m *Mon, d *monsterDef, s sight, dt float32) {
	e.State |= monStares
	p := r.nearest(e, false)
	if p == nil {
		return
	}
	e.Target = p.ID
	r.look(e, p.WX, p.WZ)
	if s.lit {
		e.State |= monLit
		m.shown = true
	}
	if m.Still {
		anim(e, proto.AnimStare)
		return
	}
	near, hush := between(p.Entity, e), r.hush()
	if near < r.d.Passenger.Shy && p.Frame == 0 {
		if !hush && r.s.T > r.stopDef().Quiet && near < r.d.Passenger.Shy*0.7 && !r.crowded() {
			r.become(e, modeCome) // too close: it was only waiting for that
			return
		}
		if near < 4 {
			r.become(e, modeFlee)
			return
		}
	}
	// A watcher can flinch without becoming an attacker, losing a
	// turn or awarding a save. Face the actual source, not the nearest seat.
	for i := range r.beams {
		b := &r.beams[i]
		if !b.on || b.p.Who != signal || !r.using(b.p) || s.who&(1<<(b.p.Hero&1)) == 0 {
			continue
		}
		if d := between(b.p.Entity, e); d <= b.reach && r.turn(b.p.Entity, e.WX, e.WZ) <= r.d.roster.person(signal).Cone && r.clearBeam(b.p, e, d) {
			e.Target = b.p.ID
			r.look(e, b.p.WX, b.p.WZ)
			anim(e, proto.AnimStunned)
			return
		}
	}
	if s.lit || s.eyes >= min(2, r.online()) {
		m.step = 0
		anim(e, proto.AnimStare)
		return
	}
	if m.shown && s.eyes == 0 && r.unseen(e.WX, e.WZ) {
		m.shown = false
		if near > 10 && r.roll(0.5) { // the beam comes back, and there is nobody
			r.vanish(e)
			return
		}
	}
	if m.step > 0 {
		m.step -= dt
		anim(e, proto.AnimWalk)
		r.walk(e, m.gx, m.gz, d.Speed.Walk*2, dt)
		r.look(e, p.WX, p.WZ)
		return
	}
	anim(e, proto.AnimStare)
	bold := r.bold()
	if m.wait -= dt; m.wait > 0 {
		return
	}
	m.wait = r.pick(r.d.Passenger.Watch) * (1 - 0.6*bold)
	keep := 24 - 15*bold
	if hush || near < keep+2 || r.s.Phase != proto.PhaseStop {
		return
	}
	// The next dark place: by the trunk nearest to a point a few steps closer.
	k := min(3+3*r.g.Rand.Float32(), near-keep) / near
	x, z := e.WX+(p.WX-e.WX)*k+r.g.Rand.Float32()*4-2, e.WZ+(p.WZ-e.WZ)*k+r.g.Rand.Float32()*4-2
	bd := float32(9)
	tx, tz := x, z
	r.g.NearObjects(x, z, 3, func(_ int, o *game.Object) bool {
		if dd := hyp(o.X-x, o.Z-z); o.State == 0 && o.R > 0 && dd < bd {
			l := max(0.1, hyp(p.WX-o.X, p.WZ-o.Z)) // beside the trunk, seen from there
			w := o.R + e.R + 0.1
			bd, tx, tz = dd, o.X+(p.WZ-o.Z)/l*w, o.Z-(p.WX-o.X)/l*w
		}
		return true
	})
	for f := 1; f < game.Frames; f++ { // not under the lamps of the train
		if x, _, z := r.g.Pose[f].In(tx, 0, tz); max(x, -x) < 6 && max(z, -z) < 9 {
			return
		}
	}
	m.gx, m.gz, m.step = tx, tz, 3
}

// line keeps the queue at the tail and the one who stands apart.
func (r *Rules) line(dt float32) {
	if r.s.Phase != proto.PhaseStop || r.g.Tick%10 != 0 || r.moving() || r.hush() {
		return
	}
	q := &r.ch.Queue
	n := 0
	for _, e := range r.mons {
		if m := mon(e); m.Mode == modeQueue {
			n++
		}
	}
	tail := r.tail()
	if r.s.T > 4 && r.s.Lone <= r.s.Stop {
		x, z := r.beside(tail-25, 4)
		if p, ok := r.g.Point("apart"); ok && r.s.Stop == 0 {
			x, z = p.X, p.Z
		}
		if e := r.appear(modeWatch, x, z); e != nil {
			mon(e).Still = true
			r.s.Lone = r.s.Stop + 1
		}
	}
	if r.s.Stop != 0 || q.N == 0 || r.s.T < q.From || r.boarding() {
		return
	}
	// One more every time nobody looks, and not more often than they could come up.
	want := int(float32(q.N)*clamp((r.s.T-q.From)/max(1, q.Till-q.From), 0, 1)) + 1
	if n >= min(want, q.N) || r.g.Tick%60 != 0 {
		return
	}
	if x, z := r.beside(tail-1.2-float32(n)*q.Gap, 0); r.unseen(x, z) {
		if e := r.appear(modeQueue, x, z); e != nil {
			mon(e).Entry = n
		}
	}
}

// tail is where the train ends, metres of the rails.
func (r *Rules) tail() float32 {
	l := r.d.train.Frames
	return r.s.Engine.S + r.g.Cars[len(l)-1].Offset - l[len(l)-1].Len/2
}

// beside is a place on the ground at s metres of the rails and so many to the left.
func (r *Rules) beside(s, off float32) (x, z float32) {
	a, b := r.g.Map.Rail.At(s), r.g.Map.Rail.At(s+1)
	return a[0] + (b[2]-a[2])*off, a[2] - (b[0]-a[0])*off
}

// wait: in the queue. The body faces the door, the head follows who goes by. When
// the boarding begins, all the suitcases fall at once.
func (r *Rules) wait(e *game.Entity, m *Mon, s sight) {
	e.State |= monStares | monCase
	if s.lit {
		e.State |= monLit
	}
	anim(e, proto.AnimStare)
	if p := r.nearest(e, false); p != nil {
		e.Target = p.ID
	}
	r.look(e, r.g.Pose[3].X, r.g.Pose[3].Z)
	if (r.boarding() || r.s.Phase != proto.PhaseStop) && !r.hush() {
		if m.wait -= 1.0 / game.Rate; m.wait > 0 && m.wait < 1.2 {
			return
		}
		if m.wait > 0 {
			m.wait = 1.2
			return
		}
		r.become(e, modeCome)
		e.State &^= monCase
		e.Play(proto.AnimGallop)
		r.emit(ev{what: proto.WhatFall, src: e.ID, at: e, key: "suitcase"})
	} else {
		m.wait = 9
	}
}

// disperse: a new stop begins with silence, whoever came along with the train goes away.
func (r *Rules) disperse() {
	for _, e := range r.mons {
		m := mon(e)
		switch m.Mode {
		case modeCome, modeJump, modeHang, modeRoof, modeIn, modeDrag:
			if m.Still {
				continue
			}
			r.release(e)
			if m.Mode != modeHang {
				m.Entry = -1
			}
			r.become(e, modeFlee)
			m.Around, m.Exit = 8, 0
			if p := r.nearest(e, false); p != nil {
				m.Fx, m.Fz, m.Aboard = p.WX, p.WZ, false
			}
		}
	}
}

func (r *Rules) flee(e *game.Entity, m *Mon, d *monsterDef, dt float32) {
	if e.Frame != 0 {
		// From inside it walks out by a door or a window, from the roof and the wall it lets go.
		if m.Around -= dt; m.Around > 0 && m.Entry < 0 && !r.moving() && e.Y < r.d.train.Frames[e.Frame-1].Roof-0.6 && r.slip(e, m, d, dt) && e.Frame != 0 {
			return
		}
		r.fall(e)
		r.become(e, modeFlee)
		return
	}
	if m.Mode != modeFlee { // slip has just put it on the ground
		r.become(e, modeFlee)
	}
	anim(e, proto.AnimFlee)
	p := r.nearest(e, false)
	if p == nil || m.T > 1.5 && (r.unseen(e.WX, e.WZ) || m.T > 8 || between(p.Entity, e) > 28) {
		r.vanish(e)
		return
	}
	r.g.Flee(e, p.WX, p.WZ, d.Speed.Flee, dt)
}

// hunters counts who is after a hero besides e.
func (r *Rules) hunters(e *game.Entity, id uint16) (hunt, ring, drag int) {
	for _, o := range r.mons {
		if m := mon(o); o != e && m.Prey == id {
			switch {
			case m.Mode == modeDrag:
				drag++
			case m.Mode != modeCome:
			case m.ring:
				ring++
			default:
				hunt++
			}
		}
	}
	return
}

// choose finds what one on the ground goes for: a hero with too few around, the fallen, the train.
func (r *Rules) choose(e *game.Entity, m *Mon) {
	b := &r.d.Passenger
	var best *game.Player
	bs, ring := float32(1e9), false
	for _, p := range r.g.Players {
		if !r.prey(p) || p.Frame != 0 {
			continue
		}
		h := hero(p)
		hunt, round, drag := r.hunters(e, p.ID)
		s := between(p.Entity, e) + float32(hunt)*8
		if s > r.d.md(e.Type).Sight+20 {
			continue
		}
		if r.trail(e, p) {
			s -= r.d.night.Stalk.Trail
		} else if h.hands.on && h.hands.what == proto.DoWork && r.stalking() && r.ordinaryBlow(e) {
			s -= r.d.night.Stalk.Noise
		}
		if p.ID == m.Prey {
			s -= 5
		}
		if h.Down > 0 {
			if drag+hunt+round > 0 {
				continue
			}
			s -= 4
		}
		most := b.Grabbers // further from the train there are more of them on one
		if r.trainFar(p.WX, p.WZ) > b.Far {
			most = b.GrabbersFar
		}
		if between(p.Entity, e) < 20 && r.g.Walled(e.WX, e.WZ, p.WX, p.WZ) { // by the only door they go in one by one
			most = 1
		}
		only := hunt >= most
		if only {
			if round >= 2 {
				continue
			}
			s += 15
		}
		if s < bs {
			best, bs, ring = p, s, only
		}
	}
	if best == nil {
		if m.Prey != 0 {
			m.Prey, m.Entry = 0, -1
		}
		return
	}
	m.Prey, m.Entry, m.ring = best.ID, -1, ring
	// Its own side of the prey, not where another one stands.
	m.turn = float32(math.Atan2(float64(e.WX-best.WX), float64(e.WZ-best.WZ)))
	gap := float64(2.1)
	if ring {
		gap = 1.2
	}
	for _, o := range r.mons {
		if n := mon(o); o != e && n.Prey == best.ID && n.Mode == modeCome && n.ring == ring {
			if a := math.Remainder(float64(m.turn-n.turn), 2*math.Pi); math.Abs(a) < gap {
				if a > 0 || a == 0 && e.ID > o.ID {
					m.turn += float32((gap - a) / 2)
				} else {
					m.turn -= float32((gap + a) / 2)
				}
			}
		}
	}
}

// trainFar is how far a place is from the nearest car.
func (r *Rules) trainFar(x, z float32) float32 {
	best := float32(1e9)
	for f := 1; f < game.Frames; f++ {
		c, q := &r.d.train.Frames[f-1], &r.g.Pose[f]
		lx, _, lz := q.In(x, q.Y, z)
		best = min(best, hyp(max(0, max(lx, -lx)-c.Half), max(0, max(lz, -lz)-c.Len/2)))
	}
	return best
}

// come: on foot, after somebody or to the train.
func (r *Rules) come(e *game.Entity, m *Mon, d *monsterDef, s sight, dt float32) {
	r.fear(e, m, s, dt)
	if m.Stun > 0 {
		if m.Stun -= dt; m.Back && m.Stun < r.d.Passenger.BeamHold {
			anim(e, proto.AnimFlee)
			r.g.Flee(e, m.Fx, m.Fz, d.Speed.Walk*1.8, dt)
			r.look(e, m.Fx, m.Fz) // goes back with the face to the light
		} else {
			anim(e, proto.AnimStunned)
		}
		if m.Stun <= 0 {
			m.Back = false
		}
		return
	}
	if m.think <= 0 && (m.Wind <= 0 || !r.stalkPair()) {
		m.think = r.d.Passenger.Think * (1 + r.g.Rand.Float32())
		r.choose(e, m)
	}
	if m.tries == 99 {
		r.vanish(e)
		return
	}
	if !s.lit {
		m.Around -= dt
	}
	speed := d.Speed.Run * (0.9 + 0.1*float32(e.Value)/255)
	if s.lit && e.Fx != 28 {
		speed *= 0.35
	}
	p := r.playerOf(r.g.Get(m.Prey))
	if p == nil || p.Frame != 0 || !r.prey(p) {
		if r.stalkPair() {
			m.Wind = 0
		}
		if m.Prey = 0; r.moving() {
			r.gallop(e, m, d, s, dt)
		} else {
			r.approach(e, m, s, speed, dt)
		}
		return
	}
	e.Target = p.ID
	if m.Around > 0 && hero(p).Down == 0 { // behind the back, and waits till the beam turns away
		m.ring, m.turn = true, r.facing(p.Entity)+math.Pi
	}
	if hero(p).Down > 0 {
		m.Wind = 0
		if between(e, p.Entity) < 1.1 {
			if !r.guarded(p) && !s.lit {
				r.become(e, modeDrag)
				hero(p).Held = true
			} else {
				r.look(e, p.WX, p.WZ)
				anim(e, proto.AnimStare)
			}
			return
		}
		if r.free(e, m, speed, dt) {
			anim(e, proto.AnimGallop)
			r.after(e, p, speed, dt)
		}
		return
	}
	if r.recoil(e, m, d, p, dt) || r.flank(e, m, d, p, s, dt) {
		return
	}
	if !m.ring && r.blow(e, m, d, p, s, dt) {
		return
	}
	far := between(e, p.Entity)
	keep := float32(1.5)
	if m.ring {
		keep = 6.5
	} else if m.Cool <= 0.2 && !s.lit { // rested: up to where the arm reaches, not just to look
		keep = 1
	}
	if far > keep+3.5 || !m.ring && r.g.Walled(e.WX, e.WZ, p.WX, p.WZ) { // near, but the way is by the door
		if r.free(e, m, speed, dt) {
			anim(e, proto.AnimGallop)
			r.after(e, p, speed, dt)
		}
		return
	}
	sy, cy := math.Sincos(float64(m.turn))
	x, z := p.WX+float32(sy)*keep, p.WZ+float32(cy)*keep
	if off := hyp(x-e.WX, z-e.WZ); off < 0.35 {
		r.look(e, p.WX, p.WZ)
		anim(e, proto.AnimStare)
		if m.ring {
			m.turn += 0.25 * dt * float32(1-2*int(e.Value&1))
		}
		m.stuck = 0
		return
	}
	if r.free(e, m, speed, dt) {
		if far < keep+1 && !m.ring && m.Cool > 0.3 {
			speed = min(speed, d.Speed.Walk*2)
			anim(e, proto.AnimWalk)
		} else {
			anim(e, proto.AnimGallop)
		}
		r.walk(e, x, z, speed, dt)
	}
	r.look(e, p.WX, p.WZ)
}

// lead moves a hero who does not walk by themselves.
func (r *Rules) lead(p *game.Player, frame uint8, x, y, z float32) { r.g.Lead(p, frame, x, y, z) }

// after runs to a hero on the ground: straight if nothing is between, or by the way the core
// knows to where the hero was some steps ago: that way is not found anew at every step of theirs.
func (r *Rules) after(e *game.Entity, p *game.Player, speed, dt float32) {
	h := hero(p)
	if between(e, p.Entity) < 12 && r.g.Clear(e, p.Entity) {
		r.look(e, p.WX, p.WZ)
		r.walk(e, p.WX, p.WZ, speed, dt)
		return
	}
	if hyp(h.ax-p.WX, h.az-p.WZ) > 4 {
		h.ax, h.az = p.WX, p.WZ
	}
	if hyp(h.ax-e.WX, h.az-e.WZ) < 1 { // it stands where the hero was, and they are behind something
		h.ax, h.az = p.WX, p.WZ
	}
	r.g.Go(e, h.ax, h.az, speed, dt)
}

// guarded: somebody on their feet is with the fallen, or raises them already.
func (r *Rules) guarded(p *game.Player) bool {
	if r.linked(11) {
		return true
	}
	m := r.mate(p)
	return m != nil && r.up(m) && (hero(m).hands.on && hero(m).hands.id == p.ID || between(m.Entity, p.Entity) < 2.5)
}

// drag: takes the fallen by the collar and goes backwards into the dark, slowly. The light or
// a friend beside them is enough to let go.
func (r *Rules) drag(e *game.Entity, m *Mon, d *monsterDef, s sight, dt float32) {
	p := r.playerOf(r.g.Get(m.Prey))
	if p == nil || !r.prey(p) || hero(p).Down == 0 || p.Frame != e.Frame || r.guarded(p) || s.lit || m.Stun > 0 || e.Frame != 0 && r.moving() {
		r.release(e)
		mode := modeCome
		if e.Frame != 0 {
			mode = modeIn
		}
		r.become(e, mode)
		if p != nil && m.Stun <= 0 && (s.lit || r.guarded(p)) {
			m.Stun = r.d.Passenger.BeamHold
			r.backFrom(m, p)
		}
		return
	}
	hero(p).Held = true
	e.Target = p.ID
	anim(e, proto.AnimPull)
	if e.Frame != 0 {
		r.dragOut(e, m, p, d.Speed.Creep, dt)
		return
	}
	if r.trainFar(e.WX, e.WZ) < 30 {
		q := &r.g.Pose[2]
		x, _, _ := q.In(e.WX, q.Y, e.WZ)
		out := float32(math.Copysign(1, float64(x)))
		tx, _, tz := q.Out(out*60, 0, 0)
		dx, dz := tx-q.X, tz-q.Z
		if r.free(e, m, d.Speed.Creep, dt) {
			r.walk(e, e.WX+dx, e.WZ+dz, d.Speed.Creep, dt)
		}
	}
	l := between(e, p.Entity)
	r.look(e, p.WX, p.WZ)
	if l > 0.8 {
		k := (l - 0.8) / l
		// The puller's route may skirt a post while the passenger cuts
		// the corner. Slide the passenger's own body along the ground.
		x, y, z := r.g.PreviewStep(p.Entity, (e.WX-p.WX)*k, (e.WZ-p.WZ)*k)
		r.lead(p, 0, x, y, z)
	}
}
