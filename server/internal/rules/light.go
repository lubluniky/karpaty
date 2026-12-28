package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// beam is the flashlight of a hero this tick, in the world.
type beam struct {
	on            bool
	p             *game.Player
	x, z          float32
	sin, cos      float32 // where it points
	reach, cone2  float32 // metres, cosine of half the angle
	normal, scale float32 // original cone and how fast a direct beam works
}

// light finds where the flashlights point, once a tick, for everybody who fears them.
func (r *Rules) light() {
	r.beams = [2]beam{}
	// A fading attacker no longer passes through watched.
	for _, e := range r.mons {
		if (e.Fx == 113 || e.Fx == 114) && mon(e).Mode == modeFade {
			e.Fx = 0
		}
	}
	d := r.d.it(r.d.flashlight)
	normal := float32(math.Cos(float64(d.Cone)))
	for i, p := range r.g.Players {
		if i >= len(r.beams) || !r.up(p) || hero(p).Off || count(p.Self.Slots, r.d.flashlight) == 0 {
			continue
		}
		s, c := math.Sincos(float64(r.facing(p.Entity)))
		b := &r.beams[i]
		*b = beam{on: true, p: p, x: p.WX, z: p.WZ, sin: float32(s), cos: float32(c),
			reach: d.Light, cone2: normal, normal: normal, scale: 1}
		if p.Who == signal {
			h := r.d.roster.person(signal)
			b.scale = h.BeamScale
			if r.using(p) {
				b.cone2, b.reach, b.scale = float32(math.Cos(float64(h.Cone))), h.Radius, h.BoostScale
			}
		}
	}
}

// lit: the flashlight of somebody is on e; far is how far they are.
func (r *Rules) lit(e *game.Entity) (by *game.Player, far float32) {
	for i := range r.beams {
		b := &r.beams[i]
		if !b.on {
			continue
		}
		dx, dz := e.WX-b.x, e.WZ-b.z
		d := hyp(dx, dz)
		if d > b.reach || d > 0.6 && (dx*b.sin+dz*b.cos)/d < b.cone2 {
			continue
		}
		if e.Frame == 0 && b.p.Frame == 0 && (d > 3 && !r.g.Sees(b.x, b.z, e.WX, e.WZ) || r.g.Walled(b.x, b.z, e.WX, e.WZ)) {
			continue
		}
		if by == nil || d < far {
			by, far = b.p, d
		}
	}
	return
}

// Only the deadlines and the light's owner survive a save. Direct beams
// (one bit per seat) and their strongest rate are sampled anew by watched.
type lightMark struct {
	Flash, Until float64
	By           uint16
	direct       uint8
	scale        float32
}

func (l *lightMark) rate() float32 { return max(1, l.scale) }

func (r *Rules) lightTarget(e *game.Entity, m *Mon) bool {
	if e.Type != r.d.tMonster || m.Still {
		return false
	}
	switch m.Mode {
	case modeCome, modeIn, modeDrag, modeHang, modeRoof:
		return true
	}
	return false
}

// A sideways view from the steps can still cut across the end wall.
// Check the point where it enters the car, not just the far end of the ray.
func (r *Rules) endWall(from, to *game.Entity) bool {
	if from.Frame == 0 || from.Frame == to.Frame || r.onRoof(from) {
		return false
	}
	c := &r.d.train.Frames[from.Frame-1]
	if c.shut == 0 || abs32(from.Z) <= c.shut {
		return false
	}
	x, _, z := r.g.LocalOf(from.Frame, to.WX, to.WY, to.WZ)
	for _, door := range c.Doors {
		if door.X != 0 || door.Z*from.Z <= 0 || (from.Z-door.Z)*(z-door.Z) >= 0 {
			continue
		}
		at := abs32(from.X + (x-from.X)*(door.Z-from.Z)/(z-from.Z))
		if at >= c.Half {
			return false
		}
		return at > door.W/2 || !r.doorsOpen(from.Frame, from.Z, z)
	}
	return false
}

// watched already checked the view from the holder except at arm's length.
// Also test the wall of the destination car, looking out towards the source.
func (r *Rules) clearBeam(p *game.Player, e *game.Entity, d float32) bool {
	if r.endWall(p.Entity, e) || r.endWall(e, p.Entity) {
		return false
	}
	if d <= 1.5 && p.Frame != 0 && !r.sees(p, e, d) {
		return false
	}
	if e.Frame == 0 {
		return true
	}
	m := mon(e)
	if m.Mode == modeIn || m.Mode == modeDrag {
		if r.onRoof(p.Entity) {
			return false
		}
		if e.Frame != p.Frame {
			at := game.Player{Entity: e}
			towards := game.Entity{WX: p.WX, WY: p.WY, WZ: p.WZ}
			if !r.through(&at, &towards) {
				return false
			}
		}
	}
	if p.Frame == 0 && m.Mode == modeHang && r.crosses(int(e.Frame), p.WX, p.WZ, e.WX, e.WZ) {
		return false
	}
	return p.Frame != 0 || !r.g.Walled(p.WX, p.WZ, e.WX, e.WZ)
}

func (r *Rules) pairLight(e *game.Entity, m *Mon, s *sight, ordinary bool) {
	if e.Fx == 113 || e.Fx == 114 {
		e.Fx = 0
	}
	if !ordinary {
		return
	}
	var by *game.Player
	var fx uint8
	switch {
	case r.linked(13):
		by = r.sharedLight(e, m)
		fx = 113
	case r.linked(14):
		if s.lit {
			m.Light.By = s.by.ID
			m.Light.Until = min(r.s.Skills.Until, r.g.Now+float64(r.duo(14).Linger))
		} else if m.Light.Until > r.g.Now {
			by = r.playerOf(r.g.Get(m.Light.By))
			fx = 114
		}
	}
	if by == nil {
		return
	}
	if e.Fx == 0 || e.Fx == 28 {
		e.Fx = fx
	}
	if !s.lit {
		s.lit, s.by, s.far = true, by, between(by.Entity, e)
	}
}

// A working lamp lights its own occupied car. On foot the light spreads
// around a lit flashlight, independently of where the holder looks.
func (r *Rules) sharedLight(e *game.Entity, m *Mon) *game.Player {
	if e.Frame != 0 {
		if m.Mode != modeIn && m.Mode != modeDrag {
			return nil
		}
		for _, p := range r.g.Players {
			if p.Frame != e.Frame || !r.up(p) {
				continue
			}
			for _, o := range r.fix[e.Frame] {
				if o.Type == r.d.lamp && o.State&buildOn != 0 && r.doorsOpen(e.Frame, o.Z, e.Z) {
					return p
				}
			}
		}
		return nil
	}
	for i := range r.beams {
		b := &r.beams[i]
		if !b.on {
			continue
		}
		if d := between(b.p.Entity, e); d <= r.duo(13).Radius && r.sees(b.p, e, d) {
			return b.p
		}
	}
	return nil
}

// flashPair is an instant exposure. Walking into a beam afterwards does
// not restart it. All affected attackers keep their remaining time on load.
func (r *Rules) flashPair(a, b *game.Player) {
	d := r.duo(3)
	for _, e := range r.mons {
		m := mon(e)
		if !r.lightTarget(e, m) {
			continue
		}
		s := r.watched(e)
		if m.Light.direct == 0 || s.far > d.Radius || s.by != a && s.by != b {
			continue
		}
		switch m.Mode {
		case modeHang:
			r.fall(e)
		case modeDrag:
			r.release(e)
			if e.Frame == 0 {
				r.become(e, modeCome)
			} else {
				r.become(e, modeIn)
			}
		}
		if e.Fx == 28 {
			e.Fx = 0
		}
		m.Light.Flash = r.g.Now + float64(d.Duration)
		m.Stun, m.Wind, m.Back, m.Around = max(m.Stun, d.Duration), 0, false, 0
		anim(e, proto.AnimStunned)
	}
}
