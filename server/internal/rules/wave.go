package rules

import (
	"math"

	"karpaty/internal/proto"
)

// The longer the train stands, the more of them there are: watchers between the trees, then a
// queue at the tail, then those who climb. On the way others wait by the rails and jump.

// siegeNow is the step of the siege for the time we stand.
func (r *Rules) siegeNow() (s siegeStep, i int, of int) {
	l := r.stopDef().Siege
	for k := range l {
		if r.s.T >= l[k].At {
			s, i = l[k], k
		}
	}
	return s, i, len(l)
}

// danger from 0 to 100, for the music and the fog.
func (r *Rules) danger() uint8 {
	n := float32(r.count.attackers) * 6
	if r.s.Phase == proto.PhaseStop {
		_, i, of := r.siegeNow()
		n += 70 * float32(i) / float32(max(1, of-1))
	}
	if r.count.inside > 0 {
		n += 20
	}
	return uint8(clamp(n, 0, 100))
}

func (r *Rules) siege(dt float32) {
	pow := r.power()
	switch r.s.Phase {
	case proto.PhaseStop:
		s, i, _ := r.siegeNow()
		if r.s.Watch -= dt; r.s.Watch <= 0 {
			r.s.Watch = 2.5
			if r.count.watchers+r.count.queue < s.Watchers {
				if x, z, ok := r.place(0, 27, 42); ok {
					r.appear(modeWatch, x, z)
				}
			}
		}
		if s.Max == 0 && r.s.Calls == 0 {
			return
		}
		if r.play != nil && r.play.hush() {
			return
		}
		r.s.Spawn -= dt
		most := int(math.Ceil(float64(float32(s.Max) * pow)))
		if r.s.Calls > 0 && r.s.Spawn > 3 {
			r.s.Spawn = 3
		}
		if r.s.Spawn > 0 || r.count.attackers >= max(most, min(r.s.Calls, 3)) {
			return
		}
		r.s.Spawn = max(4, s.Every/max(0.5, pow))
		r.s.Calls = max(0, r.s.Calls-1)
		if !r.rouse() { // nobody who stands and waits: a new one comes out of the dark
			if x, z, ok := r.place(0, 28, 40); ok {
				r.appear(modeCome, x, z)
			}
		}
		if i >= 2 {
			r.vira("long_stop", nil)
		}
	case proto.PhaseDepart, proto.PhaseRide:
		l := r.ch.Ride.Jumpers
		if r.s.Jumper < len(l) && r.s.Engine.S > l[r.s.Jumper].S-45 {
			n := int(math.Ceil(float64(float32(l[r.s.Jumper].N) * pow)))
			r.s.Jumper++
			for k := range n { // they stand by the rails and wait for a car to pass
				if x, z, ok := r.place(50+float32(k)*4, 2.6, 3.4); ok {
					r.appear(modeJump, x, z)
				}
			}
		}
	}
}

// place finds a place on the ground beside the rails: ahead of the head of the train by so many
// metres, or anywhere along it with 0.
func (r *Rules) place(ahead, from, to float32) (x, z float32, ok bool) {
	for range 8 {
		s := r.s.Engine.S + ahead
		if ahead == 0 {
			s -= r.g.Rand.Float32() * 32
		}
		a, b := r.g.Map.Rail.At(s), r.g.Map.Rail.At(s+1)
		off := r.pick([2]float32{from, to})
		if r.roll(0.5) {
			off = -off
		}
		x, z = a[0]+(b[2]-a[2])*off, a[2]-(b[0]-a[0])*off
		ok = r.g.Walkable(x, z)
		for _, p := range r.g.Players {
			ok = ok && (!p.Online || ahead != 0 || hyp(p.WX-x, p.WZ-z) > 16)
		}
		if ok {
			return
		}
	}
	return
}
