package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Those without a ticket. What a player can learn about them:
//   - they come closer only while no light is on them and not both of you look;
//   - the light holds one off, each time later, then it
//     tries from another side; on the way it drives one out of the car to the
//     nearest door, at once if somebody opens it; an axe needs three blows, but one blow is
//     enough to throw them off the train;
//   - a blow is seen and heard half a second before it falls;
//   - they do not finish the fallen, they drag them away into the dark.
//
// faceless_ground.go is what they do on foot, faceless_train.go on the train.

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
	monCase // in the queue, with a suitcase in hand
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
	modeDrag // pulls the fallen away from the train
)

// Mon is what the rules know of a monster, saved with it.
type Mon struct {
	Mode       int
	Call       callMark
	T          float32 // seconds in this mode
	Entry      int     // of r.entries, -1 none
	Cool, Wind float32
	Beam       float32   // how long the light was on it
	Light      lightMark // timed effects and direct beams this tick
	Nerve      int       // how many times the light drove it back
	Stun       float32
	Still      bool    // the one who stands apart and never comes
	Prey       uint16  // the hero it is after
	Knocks     int     // how many times more on the roof
	Out        float32 // on the way: seconds of light on it, at Eject.Hold it falls out
	Exit       uint16  // the door or the window it backs to, 0 not chosen
	Back       bool    // stunned by fear: steps away from Fx, Fz
	Fx, Fz     float32
	Fs         float32 // the same along the train, Aboard: a place in the world stays behind when it moves
	Aboard     bool
	Around     float32 // seconds it still goes round, the light stops them
	Fling      bool    // a door was opened behind its back: out at once
	Known      uint8   // the heroes who have seen or heard it, a bit for each
	Cover      coverMark
	Stalk      stalkMark `json:",omitzero"`

	// Keep the number of hits even when the rush has ended.
	YardContacts uint8 `json:",omitzero"`

	ring   bool    // only goes round the prey: there are enough of others
	shown  bool    // the light was on it
	gx, gz float32 // where it steps to
	step   float32 // seconds left for the step
	wait   float32
	think  float32
	turn   float32 // the side of the prey it keeps to, radians in the world
	px, pz float32 // where it was a second ago
	stuck  float32
	tries  int
}

func mon(e *game.Entity) *Mon {
	m, _ := e.Data.(*Mon)
	if m == nil {
		m = &Mon{Entry: -1}
		e.Data = m
	}
	return m
}

func (r *Rules) become(e *game.Entity, mode int) {
	m := mon(e)
	m.Mode, m.T, m.Wind, m.Beam, m.think, m.stuck, m.tries, m.step = mode, 0, 0, 0, 0, 0, 0, 0
}

func anim(e *game.Entity, a uint8) {
	if e.Anim&127 != a {
		e.Play(a)
	}
}

// appear puts a new one on the ground. nil when there are too many.
func (r *Rules) appear(mode int, x, z float32) *game.Entity {
	if len(r.mons) >= r.d.World.MaxMonsters {
		return nil
	}
	e := r.g.Spawn(proto.KindMonster, r.d.tMonster, x, z)
	d := r.d.md(e.Type)
	e.R, e.HP, e.HPMax = d.R, d.HP, d.HP
	e.Value = uint16(r.g.Rand.Intn(256))
	e.Data = &Mon{Mode: mode, Entry: -1, wait: 2 + r.g.Rand.Float32()*4}
	if p := r.nearest(e, false); p != nil {
		r.look(e, p.WX, p.WZ)
	}
	e.Play(proto.AnimStare)
	r.mons = append(r.mons, e)
	return e
}

// vanish takes one away without a trace.
func (r *Rules) vanish(e *game.Entity) {
	r.release(e)
	r.mons = without(r.mons, e)
	r.g.Remove(e)
}

// release lets go of the one it drags.
func (r *Rules) release(e *game.Entity) {
	if m := mon(e); m.Mode == modeDrag {
		if p := r.playerOf(r.g.Get(m.Prey)); p != nil {
			hero(p).Held = false
		}
	}
}

// wound is a blow of p at e.
func (r *Rules) wound(e *game.Entity, dmg float32, p *game.Player) {
	m := mon(e)
	if m.Mode == modeFade {
		return
	}
	if m.Still { // there was nobody there
		r.emit(ev{what: proto.WhatVanish, dst: e.ID, at: e})
		r.vanish(e)
		return
	}
	r.release(e)
	e.HP -= min(e.HP, uint16(dmg))
	r.emit(ev{what: proto.WhatHit, src: p.ID, dst: e.ID, at: e, n: int(dmg)})
	if e.HP == 0 {
		if m.Mode == modeHang || m.Mode == modeRoof { // it sinks on the ground, not in the air
			r.fall(e)
		}
		r.become(e, modeFade)
		e.Play(proto.AnimDie)
		r.s.Stats.Faded++
		r.emit(ev{what: proto.WhatDie, src: p.ID, dst: e.ID, at: e})
		r.log("fade", p)
		return
	}
	switch m.Mode {
	case modeHang, modeRoof: // thrown off: it lies where it fell, and only then gets up
		r.fall(e)
		r.backFrom(m, p)
		m.Back, m.Cool = false, max(m.Cool, 0.6)
		return
	case modeWatch, modeQueue, modeJump, modeDrag:
		r.become(e, modeCome)
	}
	m.Stun, m.Wind = 0.5, 0
	r.backFrom(m, p)
	m.Cool = max(m.Cool, 0.6)
	e.Play(proto.AnimStunned)
	if d := hyp(e.WX-p.WX, e.WZ-p.WZ); e.Frame == 0 && d > 0.05 {
		k := r.d.Hero.Push / d
		r.g.Step(e, (e.WX-p.WX)*k, (e.WZ-p.WZ)*k)
	}
}

// backFrom: it starts back from this one.
func (r *Rules) backFrom(m *Mon, p *game.Player) {
	m.Back, m.Fx, m.Fz, m.Aboard = true, p.WX, p.WZ, p.Frame != 0
	if m.Aboard {
		m.Fs = r.along(p.Frame, p.Z)
	}
}

// scare makes everybody within dist of a place in the world start back for some seconds.
func (r *Rules) scare(x, z, dist, sec float32) {
	for _, e := range r.mons {
		if m := mon(e); m.Mode != modeFade && !m.Still && hyp(e.WX-x, e.WZ-z) < dist {
			r.release(e)
			switch m.Mode {
			case modeHang, modeRoof:
				r.fall(e)
			case modeDrag:
				r.become(e, modeCome)
			}
			m.Stun, m.Wind, m.Back, m.Fx, m.Fz, m.Aboard = max(m.Stun, sec), 0, true, x, z, false
		}
	}
}

// sight is who sees a monster now.
type sight struct {
	lit  bool
	eyes int   // how many look its way
	who  uint8 // and which of them, a bit for each hero
	by   *game.Player
	far  float32
}

func (r *Rules) watched(e *game.Entity) (s sight) {
	m := mon(e)
	ordinary := r.lightTarget(e, m)
	m.Light.direct, m.Light.scale = 0, 1
	for i, p := range r.g.Players {
		if !r.up(p) {
			continue
		}
		dx, dz := e.WX-p.WX, e.WZ-p.WZ
		d2 := dx*dx + dz*dz
		if d2 > 45*45 {
			continue
		}
		d := sqrt(d2)
		sy, cy := math.Sincos(float64(r.facing(p.Entity)))
		c := float32(1)
		if d > 0.6 {
			c = (dx*float32(sy) + dz*float32(cy)) / d
		}
		if c < 0.86 || (d > 1.5 || p.Frame == 0 && e.Frame == 0) && !r.sees(p, e, d) { // half a radian to each side
			continue
		}
		s.eyes++
		s.who |= 1 << (p.Hero & 1)
		if i >= len(r.beams) {
			continue
		}
		b := &r.beams[i]
		if !b.on || d > b.reach || c < b.cone2 {
			continue
		}
		if !ordinary && b.scale > 1 && c < b.normal {
			continue
		}
		if ordinary && p.Who != 0 && !r.clearBeam(p, e, d) {
			continue
		}
		m.Light.direct |= 1 << (p.Hero & 1)
		if ordinary {
			m.Light.scale = max(m.Light.scale, b.scale)
		}
		if !s.lit || d < s.far {
			s.lit, s.by, s.far = true, p, d
		}
	}
	r.pairLight(e, m, &s, ordinary)
	return
}

// sees: neither a trunk nor the train is between a hero and one of them.
func (r *Rules) sees(p *game.Player, e *game.Entity, d float32) bool {
	if p.Frame != 0 && !r.through(p, e) {
		return false
	}
	if p.Frame == 0 && e.Frame == 0 {
		for f := 1; f < game.Frames; f++ {
			if r.crosses(f, p.WX, p.WZ, e.WX, e.WZ) {
				return false
			}
		}
	}
	if d < 3 && p.Frame == 0 && e.Frame == 0 { // a trunk does not hide one so near, a wall does
		return !r.g.Walled(p.WX, p.WZ, e.WX, e.WZ)
	}
	return e.Frame != 0 || r.g.Sees(p.WX, p.WZ, e.WX, e.WZ)
}

// crosses: a car stands between two places on the ground.
func (r *Rules) crosses(f int, x1, z1, x2, z2 float32) bool {
	c, q := &r.d.train.Frames[f-1], &r.g.Pose[f]
	if hyp((x1+x2)/2-q.X, (z1+z2)/2-q.Z) > hyp(x1-x2, z1-z2)/2+c.Len/2+c.Half {
		return false
	}
	ax, _, az := q.In(x1, q.Y, z1)
	bx, _, bz := q.In(x2, q.Y, z2)
	lo, hi := float32(0), float32(1)
	cut := func(a, b, w float32) bool {
		if b == a {
			return max(a, -a) < w
		}
		u, v := (-w-a)/(b-a), (w-a)/(b-a)
		lo, hi = max(lo, min(u, v)), min(hi, max(u, v))
		return lo < hi
	}
	return cut(ax, bx, c.Half) && cut(az, bz, c.Len/2)
}

// through: from inside a car one sees out only by the windows without boards, the open doors
// and from the platforms. The cab is open on the sides.
func (r *Rules) through(p *game.Player, e *game.Entity) bool {
	c := &r.d.train.Frames[p.Frame-1]
	if p.Y > c.Roof-0.6 {
		return true
	}
	if e.Frame != 0 && mon(e).Mode == modeRoof {
		return false
	}
	x, z := e.X, e.Z
	if e.Frame != p.Frame {
		x, _, z = r.g.LocalOf(p.Frame, e.WX, e.WY, e.WZ)
	} else if mon(e).Mode == modeIn {
		return r.doorsOpen(p.Frame, p.Z, e.Z)
	}
	if p.Frame == 1 {
		return true
	}
	if max(p.Z, -p.Z) > 4.3 { // a platform: everything but along the car
		return max(x, -x) > c.Half || z*p.Z > 0 && max(z, -z) > 4.3 || r.doorsOpen(p.Frame, p.Z, 0)
	}
	if max(x, -x) > c.Half {
		k := (float32(math.Copysign(float64(c.Half), float64(x))) - p.X) / (x - p.X)
		if at := p.Z + (z-p.Z)*k; max(at, -at) < 4.3 {
			for _, w := range r.wins {
				if w.Frame == p.Frame && w.X*x > 0 && w.State&buildBoarded == 0 && max(at-w.Z, w.Z-at) < 0.6 {
					return true
				}
			}
			for _, o := range r.doors {
				if o.Frame == p.Frame && o.X*x > 0 && o.State&buildOpen != 0 && max(at-o.Z, o.Z-at) < 0.8 {
					return true
				}
			}
			return false
		}
	}
	return r.doorsOpen(p.Frame, p.Z, z)
}

// doorsOpen: no shut door on the way along a car.
func (r *Rules) doorsOpen(frame uint8, a, b float32) bool {
	for _, o := range r.doors {
		if o.Frame == frame && o.X == 0 && (a-o.Z)*(b-o.Z) < 0 && o.State&(buildOpen|buildBroken) == 0 {
			return false
		}
	}
	return true
}

// unseen: nobody looks at a place on the ground, so somebody may appear there or be gone.
func (r *Rules) unseen(x, z float32) bool {
	for _, p := range r.g.Players {
		if r.up(p) && (hyp(x-p.WX, z-p.WZ) < 5 || hyp(x-p.WX, z-p.WZ) < 60 && r.turn(p.Entity, x, z) < 0.9) {
			return false
		}
	}
	return true
}

func (r *Rules) nearest(e *game.Entity, ground bool) (t *game.Player) {
	for _, p := range r.g.Players {
		if r.up(p) && (!ground || p.Frame == 0) && (t == nil || between(p.Entity, e) < between(t.Entity, e)) {
			t = p
		}
	}
	return
}

// bold is how much they dare: 0 when the train has just stopped, 1 at the end of the siege table.
func (r *Rules) bold() float32 {
	l := r.stopDef().Siege
	return clamp(r.s.T/max(1, l[len(l)-1].At), 0, 1)
}

// fear takes the light: true when it is too much and one starts back. Every time it takes longer.
func (r *Rules) fear(e *game.Entity, m *Mon, s sight, dt float32) bool {
	if !s.lit {
		m.Beam = max(0, m.Beam-dt*0.7)
		return false
	}
	b := &r.d.Passenger
	e.State |= monLit
	if m.Light.Flash > r.g.Now {
		return false // the beam must not turn a standstill into a retreat
	}
	if e.Fx == fxCover {
		dt *= r.d.night.Hard.CoverFear
	}
	m.Beam += dt * r.d.md(e.Type).Fear * m.Light.rate()
	if m.Beam < b.Beam*(1+0.35*float32(min(m.Nerve, 4))) {
		return false
	}
	m.Beam, m.Wind, m.Stun = 0, 0, b.BeamHold
	r.backFrom(m, s.by)
	m.Nerve++
	r.log("drove", s.by)
	n := b.Detour
	if m.Mode == modeIn {
		n *= 2 // inside it is held longer, there is only one way back
	}
	if m.Nerve%max(1, n) == 0 { // not this way: into the dark, round, and from another side
		m.Around, m.Entry = b.Around, -1
		r.log("detour", s.by)
	}
	return true
}

// monsters moves all of them and counts them for the others: r.count.
func (r *Rules) monsters(dt float32) {
	if len(r.entries) == 0 {
		r.ways()
	}
	r.count = tally{}
	r.line(dt)
	for i := len(r.mons) - 1; i >= 0; i-- {
		if i >= len(r.mons) {
			continue
		}
		e := r.mons[i]
		m := mon(e)
		d := r.d.md(e.Type)
		m.T += dt
		m.Cool -= dt
		m.think -= dt
		e.State = 0
		if e.HP < e.HPMax {
			e.State = monHurt
		}
		if m.Mode == modeFade {
			if m.T > r.d.Passenger.Fade {
				r.vanish(e)
			}
			continue
		}
		if r.lost(e) {
			r.vanish(e)
			continue
		}
		if c, ok := r.play.(*ch3); ok {
			c.leaveLight(e)
		}
		s := r.watched(e)
		if r.called(e, m, d, s, dt) {
			r.whereabouts(e, m)
			continue
		}
		m.Known |= s.who
		r.cover(e, m, s, dt)
		switch m.Mode {
		case modeWatch:
			r.count.watchers++
			r.watch(e, m, d, s, dt)
		case modeQueue:
			r.count.queue++
			r.wait(e, m, s)
		case modeJump:
			r.count.watchers++
			r.leap(e, m, s, dt)
		case modeFlee:
			r.flee(e, m, d, dt)
		default:
			r.count.attackers++
			if e.Frame != 0 && m.Mode == modeCome {
				m.Mode = modeIn
			}
			switch m.Mode {
			case modeCome:
				r.count.onGround++
				r.come(e, m, d, s, dt)
			case modeDrag:
				r.drag(e, m, d, s, dt)
			case modeHang:
				r.hang(e, m, d, s, dt)
			case modeRoof:
				r.count.roof++
				r.roof(e, m, d, dt)
			case modeIn:
				r.count.inside++
				r.in(e, m, d, s, dt)
			}
		}
		r.whereabouts(e, m)
	}
}

// whereabouts keeps the bits of State that say where on the train it is: the model chooses its clips by
// them, so they are true in every tick, whatever it has just done.
func (r *Rules) whereabouts(e *game.Entity, m *Mon) {
	e.State &^= monHangs | monRoof | monInside
	switch {
	case e.Frame == 0:
	case m.Mode == modeHang:
		e.State |= monHangs
	case e.Y > r.d.train.Frames[e.Frame-1].Roof-0.6:
		e.State |= monRoof
	default:
		e.State |= monInside
	}
}

// lost: so far from everybody and from the train that it is of no use.
func (r *Rules) lost(e *game.Entity) bool {
	if e.Frame != 0 {
		return false
	}
	far := r.d.Passenger.LoseAt
	if hyp(e.WX-r.g.Pose[2].X, e.WZ-r.g.Pose[2].Z) < far {
		return false
	}
	for _, p := range r.g.Players {
		if p.Online && between(p.Entity, e) < far {
			return false
		}
	}
	return true
}

// blow is a stroke at a hero: the arm goes up, half a second later it falls. True while it lasts.
func (r *Rules) blow(e *game.Entity, m *Mon, d *monsterDef, p *game.Player, s sight, dt float32) bool {
	if m.Wind > 0 && m.Stalk.Lunge {
		if !r.stalking() || r.breakCover(m, s) || m.Prey != p.ID || !r.sees(p, e, between(e, p.Entity)) {
			m.Wind, m.Stalk.Lunge = 0, false
			return true
		}
		if m.Wind <= r.d.night.Stalk.Spring {
			r.walk(e, m.Stalk.X, m.Stalk.Z, d.Speed.Run, dt)
		}
	}
	far := between(e, p.Entity) - e.R - p.R
	level := e.WY-p.WY < 1.6 && p.WY-e.WY < 1.6
	if far < d.Reach && (e.Frame|p.Frame != 0 && r.apart(e, p.Entity) || e.Frame|p.Frame == 0 && r.g.Walled(e.WX, e.WZ, p.WX, p.WZ)) {
		far = 1e3 // walls are thinner than an arm is long
	}
	if m.Wind > 0 {
		e.State |= monWindup
		r.look(e, p.WX, p.WZ)
		if m.Wind -= dt; m.Wind > 0 {
			if m.Wind <= d.Windup && e.Anim&127 != proto.AnimAttack { // the arm lands half a second after it goes up
				e.Play(proto.AnimAttack)
			}
			return true
		}
		m.Wind, m.Cool = 0, d.Cooldown*(0.8+0.6*r.g.Rand.Float32())
		if far > d.Reach || !level || !r.hurt(p, d.Damage*r.nightDamage(), e) {
			r.emit(ev{what: proto.WhatMiss, src: e.ID, dst: p.ID})
		} else {
			r.yardContact(e, m, s)
		}
		return true
	}
	lunge := m.Mode == modeCome && e.Frame == 0 && p.Frame == 0 && far > d.Reach*0.7 &&
		between(e, p.Entity) <= r.d.night.Stalk.Lunge && r.stalking() && r.ordinaryBlow(e) &&
		!r.breakCover(m, s) && r.sees(p, e, between(e, p.Entity))
	rush := m.Stalk.Target == p.ID && m.Stalk.Until > r.g.Now && r.stalking() && !r.breakCover(m, s)
	if m.Cool > 0 || far > d.Reach*0.7 && !lunge || !level || s.lit && m.Nerve < 3 && !rush || hero(p).Down > 0 {
		return false
	}
	for _, o := range r.mons { // one at a time: the other hand is raised when this one falls
		if n := mon(o); o != e && n.Wind > 0 && n.Prey == p.ID && n.Mode != modeHang {
			return false
		}
	}
	if bit := uint8(1) << (p.Hero & 1); m.Known&bit == 0 { // nobody is struck by one they do not know of
		m.Known |= bit
		m.Cool = r.d.Passenger.Hint
		r.emit(ev{what: proto.WhatWhisper, src: e.ID, dst: p.ID, at: e})
		return false
	}
	m.Prey, m.Wind = p.ID, d.Windup
	// Hold the stare after the cry on the first leg and in the yard.
	// Keep the arm animation and the committed step at their usual speed.
	if r.g.World.Chapter == 1 && r.stalking() || r.stalkPair() && r.inYard(e) {
		m.Wind += r.d.night.Stalk.Warning
	}
	// Fix the landing point at the warning. No steering after the step
	// starts, and the normal range and wall checks still decide the hit.
	m.Stalk.Lunge = lunge
	if lunge {
		k := (d.Reach*0.7 + e.R + p.R) / between(e, p.Entity)
		m.Stalk.X, m.Stalk.Z = p.WX+(e.WX-p.WX)*k, p.WZ+(e.WZ-p.WZ)*k
	}
	if r.turn(p.Entity, e.WX, e.WZ) > 1.2 {
		m.Wind += 0.3 // from behind: time to turn round at the cry
	}
	e.State |= monWindup
	if m.Wind > d.Windup {
		anim(e, proto.AnimStare)
	} else {
		e.Play(proto.AnimAttack)
	}
	r.emit(ev{what: proto.WhatScream, src: e.ID, dst: p.ID, at: e})
	return true
}
