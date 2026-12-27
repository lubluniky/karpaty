package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The mavka has one rule: from the front she is your friend, from behind you see the world
// through her. She does no harm at all and is not on r.mons, so nobody can fight her either.
//
// While somebody looks she keeps her face to the one she calls. Her back is seen from the places
// the yard was built for: the corner of the first stack, the gap between the stacks, the small
// window of the booth. The server only finds out that somebody saw it: then she is gone.

const (
	showGlimpse = iota // by the canteen, for nothing: the corner shows her back by itself
	showLure           // between the stacks to the fence
	showNiche          // with her back to the wall
)

const (
	backAngle = 1.92 // from the direction of her face: 110 degrees
	backSight = 24
	backTime  = 0.5
)

// leg is one stretch of her way.
type leg struct {
	to     string
	speed  float32
	stay   float32 // seconds at the end of it
	follow float32 // or until the one she calls is so near; then she goes on
	face   uint8
	anim   uint8
}

const (
	faceWay   = iota // where she goes
	faceThem         // the one she calls
	facePoint        // as the point says
)

var shows = [...]struct {
	from string
	legs []leg
}{
	showGlimpse: {"hide1", []leg{
		{"glimpse1", 2.2, 0, 0, faceWay, proto.AnimWalk},
		{"glimpse2", 2.2, 3, 0, faceThem, proto.AnimBeckon},
		{"glimpse2", 2.2, 1.8, 0, facePoint, proto.AnimIdle},
		{"glimpse3", 2.2, 0, 0, faceWay, proto.AnimWalk},
		{"glimpse4", 2.2, 0, 0, faceWay, proto.AnimWalk}}},
	showLure: {"hide2", []leg{
		{"lure0", 2.6, 0, 0, faceWay, proto.AnimWalk},
		{"lure1", 2.2, 14, 7, faceThem, proto.AnimBeckon},
		{"lure2", 1.7, 9, 5, facePoint, proto.AnimBeckon},
		{"lure3", 1.7, 9, 6, faceThem, proto.AnimBeckon},
		{"lure4", 1.7, 9, 4.5, faceThem, proto.AnimBeckon},
		{"lure4", 1.7, 2.4, 0, facePoint, proto.AnimIdle}}},
	showNiche: {"niche", []leg{{"niche", 1, 90, 0, facePoint, proto.AnimBeckon}}},
}

type mavka struct {
	e     *game.Entity
	show  int
	calls *game.Player
	leg   int
	t     float32    // seconds at the end of the leg
	seen  [2]float32 // how long each hero looks at her back
	gone  float32    // seconds since she was found out
	how   string
}

func (c *ch2) haunt(dt float32) {
	if c.mavka == nil {
		if c.r.g.Tick%5 == 0 {
			c.summon()
		}
		return
	}
	m, r := c.mavka, c.r
	two := 0
	for _, p := range r.g.Players {
		if p.Online {
			two++
		}
	}
	switch {
	case two < 2 || c.s.Open || r.s.Phase != proto.PhaseStop: // there is nobody to pretend to be
		c.dismiss("")
	case m.show == showGlimpse && c.s.Kept && r.unseen(m.e.WX, m.e.WZ): // they were quick
		c.dismiss("")
	case m.gone > 0:
		if m.gone += dt; m.gone > 1 {
			c.dismiss(m.how)
		}
	default:
		c.lead(m, dt)
		if c.mavka != nil && m.show != showGlimpse {
			c.judge(m, dt)
		} else if c.mavka != nil {
			c.sawBack(m, dt)
		}
	}
}

// summon begins the next show when its time has come. Never into a fight and never for one.
func (c *ch2) summon() {
	r := c.r
	if r.online() < 2 || r.s.Phase != proto.PhaseStop || c.s.Open || r.fighting() || c.s.Guests > 0 {
		return
	}
	next := showGlimpse
	if c.s.Kept || c.s.Made { // on the way out of the shed, or later on the way to the winch
		next = showLure
		if c.s.Made && c.s.Shown&(1<<showLure) != 0 {
			next = showNiche
		}
	}
	if c.s.Shown&(1<<next) != 0 {
		return
	}
	for _, p := range r.g.Players {
		m := r.mate(p)
		if m == nil || p.Bot || !r.up(p) || !r.up(m) || p.Frame != 0 { // she calls people, not the helper
			continue
		}
		x, z, from := p.WX, p.WZ, shows[next].from
		at, ok := r.g.Point(from)
		if !ok {
			continue
		}
		switch next {
		case showGlimpse: // in the canteen or beside its windows
			ok = x > 9 && x < 26 && z > 155 && z < 171
		case showLure: // about the shed, or passing it
			ok = x > 3 && x < 26 && z > 174 && z < 197
		case showNiche: // anywhere, if the booth is not in sight
			ok = z > 130 && hyp(x-at.X, z-at.Z) > 9
		}
		if !ok || !r.unseen(at.X, at.Z) && r.g.Sees(x, z, at.X, at.Z) {
			continue
		}
		e := r.g.Spawn(proto.KindMonster, r.d.tMonster+uint16(r.d.monsters.find("mavka")), at.X, at.Z)
		e.HP, e.HPMax, e.R = 1, 1, 0
		e.Data = &Mon{Mode: modeWatch, Entry: -1}
		e.Value, e.State = uint16(m.Hero), heroLight|r.d.flashlight<<8
		e.Yaw = at.Yaw
		c.mavka = &mavka{e: e, show: next, calls: p}
		c.s.Shown |= 1 << next
		r.log([]string{"mavka:glimpse", "mavka:lure", "mavka:niche"}[next], p)
		return
	}
}

func (c *ch2) dismiss(how string) {
	r, m := c.r, c.mavka
	c.mavka = nil
	r.emit(ev{what: proto.WhatVanish, dst: m.e.ID, at: m.e})
	r.g.Remove(m.e)
	r.log("mavka:gone "+how, m.calls)
	if m.show == showGlimpse {
		r.happen("ev:glimpse")
	}
	if how == "" {
		return
	}
	r.happen("ev:" + how)
	if how == "lured" {
		c.s.Guests, c.s.Wait = 2, 4
	}
}

// lead takes her along her way.
func (c *ch2) lead(m *mavka, dt float32) {
	r, e := c.r, m.e
	l := &shows[m.show].legs[m.leg]
	q, _ := r.g.Point(l.to)
	face := func(f uint8) {
		switch f {
		case facePoint:
			e.Yaw = q.Yaw
		case faceThem:
			r.look(e, m.calls.WX, m.calls.WZ)
		default:
			r.look(e, q.X, q.Z)
		}
	}
	dx, dz := q.X-e.X, q.Z-e.Z
	if d := hyp(dx, dz); d > 0.05 {
		k := min(l.speed*dt, d) / d
		face(l.face)
		r.g.SetFrame(e, 0, e.X+dx*k, 0, e.Z+dz*k)
		anim(e, proto.AnimWalk)
		return
	}
	face(l.face)
	anim(e, l.anim)
	m.t += dt
	near := between(e, m.calls.Entity)
	if m.t < l.stay && !(l.follow > 0 && m.t > 2 && near < l.follow) {
		return
	}
	if m.show == showLure && l.follow > 0 && near > l.follow { // nobody comes: she gives up
		c.dismiss("")
		return
	}
	m.t = 0
	if m.leg++; m.leg < len(shows[m.show].legs) {
		return
	}
	if m.show == showLure {
		c.dismiss("lured")
	} else {
		c.dismiss("")
	}
}

// sawBack: somebody has looked at her back long enough to understand.
func (c *ch2) sawBack(m *mavka, dt float32) *game.Player {
	r := c.r
	for i, p := range r.g.Players {
		if i > 1 {
			break
		}
		if p.Bot || !r.up(p) || p.Frame != 0 || !behind(m.e, p.WX, p.WZ) || between(m.e, p.Entity) > backSight ||
			r.turn(p.Entity, m.e.WX, m.e.WZ) > 0.55 || !r.g.Sees(p.WX, p.WZ, m.e.WX, m.e.WZ) {
			m.seen[i] = 0
			continue
		}
		before := m.seen[i]
		if m.seen[i] += dt; m.seen[i] >= backTime {
			if before < backTime {
				r.log("mavka:back", p)
			}
			return p
		}
	}
	return nil
}

// behind: from there one looks at her back.
func behind(e *game.Entity, x, z float32) bool {
	want := math.Atan2(float64(x-e.WX), float64(z-e.WZ))
	return math.Abs(math.Remainder(want-float64(e.Yaw), 2*math.Pi)) > backAngle
}

// judge ends a show: her back was seen, or somebody came so close that she turns away herself.
func (c *ch2) judge(m *mavka, dt float32) {
	r := c.r
	last := m.show == showLure && m.leg == len(shows[showLure].legs)-1
	if last {
		return // she shows it herself, that is what one has come here for
	}
	if c.sawBack(m, dt) != nil {
		m.gone, m.how = dt, "caught"
		return
	}
	for _, p := range r.g.Players {
		if !p.Bot && r.up(p) && p.Frame == 0 && between(m.e, p.Entity) < 1.7 {
			m.gone, m.how = dt, "caught"
			m.e.Yaw = float32(math.Atan2(float64(m.e.WX-p.WX), float64(m.e.WZ-p.WZ)))
			anim(m.e, proto.AnimIdle)
			return
		}
	}
}
