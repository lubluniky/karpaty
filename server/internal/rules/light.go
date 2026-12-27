package rules

import (
	"math"

	"karpaty/internal/game"
)

// beam is the flashlight of a hero this tick, in the world.
type beam struct {
	on           bool
	p            *game.Player
	x, z         float32
	sin, cos     float32 // where it points
	reach, cone2 float32 // metres, cosine of half the angle
}

// light finds where the flashlights point, once a tick, for everybody who fears them.
func (r *Rules) light() {
	r.beams = [2]beam{}
	d := r.d.it(r.d.flashlight)
	for i, p := range r.g.Players {
		if i >= len(r.beams) || !r.up(p) || hero(p).Off || count(p.Self.Slots, r.d.flashlight) == 0 {
			continue
		}
		s, c := math.Sincos(float64(r.facing(p.Entity)))
		r.beams[i] = beam{true, p, p.WX, p.WZ, float32(s), float32(c), d.Light, float32(math.Cos(float64(d.Cone)))}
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
