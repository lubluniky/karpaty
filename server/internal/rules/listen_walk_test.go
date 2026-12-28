package rules

import (
	"math"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// A familiar route, not a path to the server's chosen entity. The walkers
// know the layout, doors, their own pose and what the client draws/sounds.
// No Rules, deck, chosen target, timer, progress or journal in the policy.
type listener struct {
	t                                   *testing.T
	g                                   *game.Game
	p                                   *game.Player
	door, spare, radio                  uint16
	crossing, waypoint, doors, switches int
	metres                              float32
}

func (l *listener) light(on bool) {
	if (l.p.State&heroLight != 0) != on {
		l.g.Do(l.p, &proto.Act{Do: proto.DoLight})
		l.switches++
	}
}

func (l *listener) look(yaw, pitch float32) bool {
	p := l.p
	dy := float32(math.Remainder(float64(yaw-p.Yaw), 2*math.Pi))
	dp := pitch - p.Pitch
	const step = .2 // 4 radians/s
	l.g.Look(p, p.Yaw+clamp(dy, -step, step), p.Pitch+clamp(dp, -step, step))
	return abs32(dy) < .04 && abs32(dp) < .04
}

func (l *listener) angles(e *game.Entity) (float32, float32) {
	p := l.p
	dx, dz := e.X-p.X, e.Z-p.Z
	y := e.Y - p.Y
	if p.Frame == 0 {
		y = e.WY - p.WY
	}
	if e.Type == l.door {
		y += 1.1
	}
	return float32(math.Atan2(float64(dx), float64(dz))), float32(math.Atan2(float64(y-1.62), float64(hyp(dx, dz))))
}

func (l *listener) sees(e *game.Entity) bool {
	p := l.p
	if p.Frame != e.Frame || between(p.Entity, e) > 6 {
		return false
	}
	yaw, pitch := l.angles(e)
	if math.Abs(math.Remainder(float64(yaw-p.Yaw), 2*math.Pi)) > .58 || abs32(pitch-p.Pitch) > .55 {
		return false
	}
	if p.Frame == 0 {
		return !l.g.Walled(p.X, p.Z, e.X, e.Z)
	}
	// The search is from the centre of the aisle, never across an end wall.
	return abs32(p.Z) < 4.3 && abs32(e.Z) <= 4.31
}

func (l *listener) use(e *game.Entity) {
	if hyp(l.p.X-e.X, l.p.Z-e.Z) > 2.35 || !l.look(l.angles(e)) {
		return
	}
	l.g.Do(l.p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
	if e.Type == l.door {
		l.doors++
	}
}

func (l *listener) move(f uint8, x, y, z float32) {
	p := l.p
	wx, _, wz := l.g.WorldOf(f, x, y, z)
	d := hyp(wx-p.WX, wz-p.WZ)
	if p.Frame == f && d > 3.2/game.Rate+.002 || !l.g.Walk(p, f, x, y, z, p.Yaw) {
		l.t.Fatalf("invalid step %.3fm to %d (%.2f %.2f)", d, f, x, z)
	}
	l.metres += d
}

// The client crosses at the end of the aisle. Pay at least the animation
// time AND the full horizontal distance before sending a frame change.
func (l *listener) hop(f uint8, x, y, z float32, ticks int) {
	wx, _, wz := l.g.WorldOf(f, x, y, z)
	l.crossing++
	if l.crossing >= ticks && float32(l.crossing)*3.2/game.Rate >= hyp(wx-l.p.WX, wz-l.p.WZ) {
		l.move(f, x, y, z)
		l.crossing = 0
	}
}

func (l *listener) walk(x, z float32) bool {
	p := l.p
	dx, dz := x-p.X, z-p.Z
	d := hyp(dx, dz)
	if d < .01 {
		return true
	}
	if !l.look(float32(math.Atan2(float64(dx), float64(dz))), 0) {
		return false
	}
	k := min(d, 3.2/game.Rate, float32(p.Self.Speed)*game.RunSpeed/100/game.Rate) / d
	nx, ny, nz := l.g.PreviewStep(p.Entity, dx*k, dz*k)
	l.move(p.Frame, nx, ny, nz)
	return false
}

// Only x=0 through the cars, clear of seats and boxes. An end door in
// front must open by DoUse even though g.Walk by itself would let us pass.
func (l *listener) aisle(f uint8, z float32) bool {
	p := l.p
	if f != p.Frame {
		z = -5
		if f < p.Frame {
			z = 5
		} else if p.Frame == 1 {
			z = -3.1
		}
	}
	var shut *game.Entity
	l.g.Each(proto.KindBuild, func(e *game.Entity) {
		if e.Frame == p.Frame && e.Type == l.door && e.X == 0 && e.State&(buildOpen|buildBroken) == 0 && (e.Z-p.Z)*(e.Z-z) < 0 && abs32(e.Z-p.Z) < 1.25 {
			shut = e
		}
	})
	if shut != nil {
		l.use(shut)
		return false
	}
	if !l.walk(0, z) {
		return false
	}
	if p.Frame == f {
		return true
	}
	next, land := p.Frame+1, float32(4.75)
	if f < p.Frame {
		next, land = p.Frame-1, -4.75
	}
	l.hop(next, 0, l.g.Cars[next-1].Floor, land, 9)
	return false
}

// The northern route through the gallery in assets/world/ch3.json. These
// are floor waypoints, not the coordinates of a cue. Walk collision is on.
var listenGallery = [][2]float32{
	{-88, 971}, {-88, 997}, {-95.8, 998.8}, {-98.5, 998.1}, {-102, 994.5},
	{-105.8, 987}, {-108.4, 978}, {-108.9, 973.2}, {-113.4, 973.6},
}

func (l *listener) station(pick bool) {
	p := l.p
	if p.Frame == 1 {
		if l.g.Train.V == 0 && l.walk(-.75, -2) {
			x, _, z := l.g.WorldOf(1, -1.8, 0, -2)
			l.hop(0, x, l.g.Floor(x, z), z, 11)
		}
		return
	}
	if l.waypoint < len(listenGallery) {
		q := listenGallery[l.waypoint]
		if hyp(q[0]-p.X, q[1]-p.Z) < .18 {
			l.waypoint++
			return
		}
		l.walk(q[0], q[1])
		return
	}
	if !pick {
		l.look(math.Pi, -.12)
		return
	}
	// Look into the box. Even on the main errand, no pickup through walls.
	var visible *game.Entity
	l.g.Each(proto.KindItem, func(e *game.Entity) {
		if e.Type == l.spare && l.sees(e) {
			visible = e
		}
	})
	if visible != nil {
		l.use(visible)
	} else {
		l.look(-math.Pi/2, -.4)
	}
}
