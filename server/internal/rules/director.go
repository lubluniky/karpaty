package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Chapter scripts and monster AI share this gate. A chapter waits for
// existing attackers to leave before starting an incompatible encounter.
type quietSpan struct{ From, Until string }

func (r *Rules) hush() bool {
	if r.play != nil && r.play.hush() {
		return true
	}
	for _, span := range r.ch.NightQuiet {
		if r.s.Fired[span.From] && (span.Until == "" || !r.s.Fired[span.Until]) {
			return true
		}
	}
	return false
}

// siege runs before the first AI tick. Restore its inputs without moving any
// monster, advancing AI timers or consuming random numbers during load.
func (r *Rules) recountNight() {
	r.count = tally{}
	for _, e := range r.mons {
		switch mon(e).Mode {
		case modeFade, modeFlee:
		case modeWatch, modeJump:
			r.count.watchers++
		case modeQueue:
			r.count.queue++
		default:
			r.count.attackers++
			switch mon(e).Mode {
			case modeCome:
				r.count.onGround++
			case modeRoof:
				r.count.roof++
			case modeIn:
				r.count.inside++
			}
		}
	}
}

// Only deadlines and the current beat are saved. Everything about the pair
// is read again on the next tick. All deadlines use play time, never wall time.
type night struct {
	Stop, Wipes                int
	Platform                   float32
	Riding, Contact, Encounter bool
	Rest, Until, Knock, Rescue float64
}

func (r *Rules) nightAfter(span [2]float32) float64 {
	return r.g.Now + float64(r.pick(span))
}

// A lantern and a healthy partner let us send a larger group. A lone,
// hurt or stranded crew gets the same warning but fewer pursuers.
func (r *Rules) strength() float32 {
	p := &r.d.night.Pair
	e := &r.s.Engine
	weak := e.Fire < p.LowFire && e.Pressure < r.d.train.Boiler.DepartAt
	light := false
	for i, h := range r.g.Players {
		if !r.up(h) {
			continue
		}
		weak = weak || hero(h).HP < p.Hurt
		light = light || i < len(r.beams) && r.beams[i].on
	}
	if a := r.g.Players; len(a) == 2 && r.up(a[0]) && r.up(a[1]) && between(a[0].Entity, a[1].Entity) > p.Apart {
		weak = true
	}
	if _, q := r.current(); q != nil && q.T > p.Stalled && r.s.Phase == proto.PhaseStop {
		weak = true
	}
	if weak || !light {
		return r.power() * p.Relief
	}
	return r.power()
}

// danger is the 0..100 mix sent to music and fog. A full queue is
// anticipation. Once fighting ends, the score has to let go as well.
func (r *Rules) danger() uint8 {
	d := &r.d.night.Danger
	n := d.Crowd * float32(r.count.attackers)
	if r.s.Phase == proto.PhaseStop {
		_, i, of := r.siegeNow()
		wait := d.Waiting * float32(i) / float32(max(1, of-1))
		if r.s.Night.Rest > r.g.Now {
			wait *= d.Rest
		}
		n += wait
	}
	if r.count.inside > 0 {
		n += d.Inside
	}
	if r.count.roof > 0 {
		n += d.Roof
	}
	for _, p := range r.g.Players {
		if r.here(p) && hero(p).Down > 0 {
			n += d.Down
		}
	}
	return uint8(clamp(n, 0, 100))
}

func (r *Rules) siege(dt float32) {
	if r.s.Phase == proto.PhaseArrive || r.s.Done {
		return
	}
	a, d, now := &r.s.Night, &r.d.night, r.g.Now
	ride := r.s.Phase != proto.PhaseStop
	if a.Wipes != r.s.Stats.Wipes {
		*a = night{Stop: r.s.Stop, Wipes: r.s.Stats.Wipes, Rest: now + float64(d.Pair.Recovery)}
	}
	if a.Stop != r.s.Stop {
		a.Stop, a.Encounter = r.s.Stop, false
		a.Until, a.Knock = 0, 0
	}
	// Crossing the threshold with the throttle isn't a departure. Until
	// the train clears the platform, a false start preserves wave and calls.
	if !ride {
		a.Platform = r.s.Engine.S
	} else if !a.Riding {
		if a.Platform == 0 {
			a.Platform = r.ch.Track.Stops[r.s.Stop].S
		}
		if r.s.Engine.S-a.Platform < d.Ride.Clear {
			return
		}
	}
	if ride != a.Riding {
		a.Riding, a.Until = ride, 0
		if ride {
			a.Rest = max(a.Rest, r.nightAfter(d.Ride.Release))
			r.s.Calls = 0
		}
	}
	if r.count.attackers > 0 {
		a.Contact = true
	} else if a.Contact {
		a.Contact = false
		if ride {
			a.Rest = max(a.Rest, r.nightAfter(d.Ride.Rest))
		} else {
			a.Rest = max(a.Rest, r.nightAfter(d.Stop.Rest))
			a.Until = 0
		}
	}
	ready := false
	for _, p := range r.g.Players {
		if !r.here(p) {
			continue
		}
		h := hero(p)
		if h.Down > 0 || p.Loading {
			a.Rescue = now + float64(d.Pair.Rescue)
			continue
		}
		ready = true
	}
	if !ready || r.hush() {
		// Crossed markers expire even if the script, rather than a fight,
		// is responsible for a silent stretch of track.
		if ride {
			for l := r.ch.Ride.Jumpers; r.s.Jumper < len(l) && l[r.s.Jumper].S <= r.s.Engine.S+d.Space.Ahead; {
				r.s.Jumper++
			}
		}
		return
	}
	if ride {
		r.passing()
		return
	}
	if !r.clock() {
		return
	}
	rush := r.boothRush()
	step, i, _ := r.siegeNow()
	if r.s.Watch -= dt; r.s.Watch <= 0 {
		r.s.Watch = r.pick(d.Stop.WatchEvery)
		if r.count.watchers+r.count.queue < step.Watchers {
			r.entrance(modeWatch, 0, d.Space.Watch)
		}
	}
	if r.s.T < r.stopDef().Quiet {
		// A single knock from the last door. Nothing tries to enter yet.
		if r.count.queue > 0 && r.gauges.hand != nil {
			if a.Knock == 0 {
				a.Knock = r.nightAfter(d.Stop.KnockEvery)
			}
			if now >= a.Knock {
				r.emit(ev{what: proto.WhatBang, at: r.gauges.hand, src: r.gauges.hand.ID})
				a.Knock = r.nightAfter(d.Stop.KnockEvery)
				r.log("queue knock", nil)
			}
		}
		if r.s.Calls == 0 {
			return
		}
	}
	if r.s.Calls > 0 {
		r.s.Spawn = min(r.s.Spawn, d.Stop.Call)
	}
	if r.s.Spawn -= dt; r.s.Spawn > 0 || now < a.Rescue || now < a.Rest {
		return
	}
	// Limit the whole wave too: continuously replacing the first casualty
	// can otherwise pin both players at a door forever.
	if a.Until > 0 && now >= a.Until {
		// If the last attacker is still circling, the pause hasn't started.
		// A whistle can still call for more, with its usual delay.
		if a.Contact && r.s.Calls == 0 {
			return
		}
		a.Until, a.Rest = 0, r.nightAfter(d.Stop.Rest)
		return
	}
	pow := r.strength()
	most := int(math.Ceil(float64(float32(step.Max) * pow)))
	if r.s.T < r.stopDef().Quiet {
		most = 0
	}
	if r.count.attackers >= max(most, min(r.s.Calls, r.d.bd(r.d.whistle).Calls)) {
		return
	}
	typ := r.chooseRole(modeCome)
	called := rush && typ != 0 && r.callByBooth(typ, most-r.count.attackers)
	if typ == 0 || !called && !r.callFromWood(typ) {
		r.s.Spawn = d.Stop.Retry
		return
	}
	if a.Until == 0 {
		a.Until = r.nightAfter(d.Stop.Wave)
	}
	r.s.Spawn = max(d.Stop.Call, step.Every*r.pick(d.Stop.Cadence)/pow)
	if r.hardNight() {
		r.s.Spawn *= d.Hard.Cadence
		// Only the brief first-chapter stop opens in pairs. Keep the cap,
		// whistle, end of wave and rests even if the lead is driven off.
		if r.g.World.Chapter == 1 && r.count.attackers == 0 && r.s.Calls == 0 && r.stalking() && r.closeWatcher(typ) != nil {
			r.s.Spawn = min(r.s.Spawn, d.Stalk.Follow)
		}
	}
	r.s.Calls = max(0, r.s.Calls-1)
	// Nobody is hurried on while the way is closed.
	shut := r.tree != nil && r.ch.Track.Stops[r.s.Stop].Forced
	if i > 0 && r.s.Calls == 0 && r.s.T >= r.stopDef().Quiet && !shut {
		r.vira("long_stop", nil)
	}
}

// Opportunities have a location. Never bank skipped attacks and deliver
// them all at once. Even a quiet run can have someone far outside the glass.
func (r *Rules) passing() {
	a, d, now := &r.s.Night, &r.d.night, r.g.Now
	l := r.ch.Ride.Jumpers
	if r.s.Jumper >= len(l) || r.s.Engine.S+d.Space.Ahead < l[r.s.Jumper].S {
		return
	}
	j := l[r.s.Jumper]
	r.s.Jumper++
	// This marker exists only for a chosen pair. A protected crossing
	// expires silently, without even drawing a watcher from the old stream.
	if r.g.World.Chapter == 3 && (!r.canAmbush() || a.Contact || !r.aboard()) {
		return
	}
	if j.S <= r.s.Engine.S {
		return
	}
	last := r.s.Jumper == len(l) || l[r.s.Jumper].S >= r.wall()
	skip := d.Ride.Skip
	if r.hardNight() {
		skip *= d.Hard.Skip
	}
	if now < a.Rest || now < a.Rescue || a.Contact || (!last || a.Encounter) && r.roll(skip) {
		if !a.Encounter && last || now >= a.Rest && !a.Contact {
			r.entrance(modeWatch, d.Space.Ahead, d.Ride.Distant)
		}
		return
	}
	n := int(math.Ceil(float64(float32(j.N) * r.strength())))
	for k := range n {
		if r.entrance(modeJump, d.Space.Ahead+float32(k)*d.Space.Spacing, d.Space.Rail) {
			a.Encounter = true
			r.log("jumper", nil)
		}
	}
	if a.Encounter {
		a.Rest = r.nightAfter(d.Ride.Rest)
	}
}

// No cut into the queue. A watcher previously seen between the trees can
// move first, but not one already at arm's length or the one standing apart.
func (r *Rules) canCall(e *game.Entity, typ uint16) bool {
	if m := mon(e); e.Type != typ || m.Mode != modeWatch || m.Still {
		return false
	}
	p := r.nearest(e, false)
	return p == nil || between(e, p.Entity) >= r.d.Passenger.Shy
}

func (r *Rules) callFromWood(typ uint16) bool {
	if r.g.World.Chapter <= 2 && r.stalking() {
		if e := r.closeWatcher(typ); e != nil {
			r.become(e, modeCome)
			return true
		}
	}
	who := -1
	n := 0
	for i, e := range r.mons {
		if !r.canCall(e, typ) {
			continue
		}
		n++
		if r.g.Rand.Intn(n) == 0 {
			who = i
		}
	}
	if who >= 0 {
		r.become(r.mons[who], modeCome)
		return true
	}
	return r.castAt(typ, modeCome, 0, r.d.night.Space.Stop)
}

func (r *Rules) entrance(mode int, ahead float32, off [2]float32) bool {
	return r.castAt(r.chooseRole(mode), mode, ahead, off)
}

func (r *Rules) castAt(typ uint16, mode int, ahead float32, off [2]float32) bool {
	if typ == 0 {
		return false
	}
	var x, z float32
	var ok bool
	if mode == modeWatch && ahead == 0 {
		x, z, ok = r.boothPost()
	}
	if !ok {
		x, z, ok = r.place(ahead, off[0], off[1])
	}
	if !ok {
		return false
	}
	e := r.appear(mode, x, z)
	if e == nil {
		return false
	}
	d := r.d.md(typ)
	e.Type, e.R, e.HP, e.HPMax = typ, d.R, d.HP, d.HP
	return true
}

// On foot, appear out of sight of both heroes. By a moving train they
// are already standing in the mist ahead, never next to a player.
func (r *Rules) place(ahead, from, to float32) (x, z float32, ok bool) {
	d := &r.d.night.Space
	for range d.Tries {
		s := r.s.Engine.S + ahead
		if ahead == 0 {
			s = r.pick([2]float32{r.tail(), r.s.Engine.S})
		}
		off := r.pick([2]float32{from, to})
		if r.g.Rand.Intn(2) == 0 {
			off = -off
		}
		x, z = r.beside(s, off)
		if !r.g.Walkable(x, z) || ahead == 0 && !r.unseen(x, z) {
			continue
		}
		ok = true
		for _, p := range r.g.Players {
			if p.Online && hyp(p.WX-x, p.WZ-z) < d.Clear {
				ok = false
				break
			}
		}
		if ok {
			return
		}
	}
	return 0, 0, false
}
