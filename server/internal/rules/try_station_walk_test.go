package rules

import (
	"math"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

type stationWalker struct {
	g                                       *game.Game
	p                                       *game.Player
	doorType, itemType                      uint16
	metres                                  float32
	doors, switches, presses, leg           int
	firstPress, lastPress, firstLight, call uint32
	lampZ                                   float32
}

// Local angles. The mark is on the tabletop, not on the floor at its origin.
func (w *stationWalker) angles(e *game.Entity) (float32, float32) {
	p := w.p
	h := e.WY - p.WY - 1.62
	if e.Fx == 37 && e.Frame == 0 {
		h += .8
	}
	yaw := math.Atan2(float64(e.X-p.X), float64(e.Z-p.Z))
	return float32(math.Remainder(yaw-float64(p.Yaw), 2*math.Pi)), float32(math.Atan2(float64(h), float64(between(p.Entity, e)))) - p.Pitch
}

func (w *stationWalker) visible(e *game.Entity) bool {
	p, g := w.p, w.g
	if p.Frame != e.Frame || between(p.Entity, e) > 12 {
		return false
	}
	yaw, pitch := w.angles(e)
	if abs32(yaw) > .8 || abs32(pitch) > .6 {
		return false
	}
	if p.Frame != 0 {
		// The only sightline used aboard is along the centre aisle.
		blocked := false
		g.Each(proto.KindBuild, func(d *game.Entity) {
			if d.Frame == p.Frame && d.Type == w.doorType && d.X == 0 && (p.Z-d.Z)*(e.Z-d.Z) < 0 && d.State&(buildOpen|buildBroken) == 0 {
				blocked = true
			}
		})
		return !blocked
	}
	x, z := e.X, e.Z
	if e.Fx == 20 { // The model's centre is inside the solid. Look at the near surface.
		sin, cos := math.Sincos(float64(e.Yaw))
		side := float32(.2)
		if (p.X-x)*float32(sin)+(p.Z-z)*float32(cos) < 0 {
			side = -side
		}
		x += side * float32(sin)
		z += side * float32(cos)
	}
	return g.Sees(p.X, p.Z, x, z)
}

// Return only a mark in view. No deck, saved target IDs, hold timers,
// server light tests or completion flags feed the players.
func (w *stationWalker) notice() *game.Entity {
	var mark *game.Entity
	inspect := func(e *game.Entity) {
		switch e.Fx {
		case 20, 30, 32, 33, 36, 37, 78:
			if w.visible(e) {
				mark = e
			}
		}
	}
	w.g.Each(proto.KindProp, inspect)
	w.g.Each(proto.KindBuild, inspect)
	return mark
}

func (w *stationWalker) aim(e *game.Entity) bool {
	yaw, pitch := w.angles(e)
	const turn = 4.0 / game.Rate
	w.g.Look(w.p, w.p.Yaw+clamp(yaw, -turn, turn), w.p.Pitch+clamp(pitch, -turn, turn))
	return abs32(yaw) < .04 && abs32(pitch) < .04
}

func (w *stationWalker) light(on bool) {
	if (w.p.State&heroLight != 0) != on {
		w.g.Do(w.p, &proto.Act{Do: proto.DoLight})
		w.switches++
		if on && w.firstLight == 0 {
			w.firstLight = w.g.Tick
		}
	}
}

func (w *stationWalker) use(e *game.Entity) {
	w.g.Do(w.p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
}

// One step per tick. Ground collision is a pure preview. The only train
// route is straight up the aisle, using the front door and the gangway.
func (w *stationWalker) walk(t *testing.T, x, z float32) bool {
	p, g := w.p, w.g
	d := hyp(x-p.X, z-p.Z)
	if d < .09 {
		return true
	}
	stride := min(d, min(float32(3.2), p.SpeedK*game.RunSpeed)/game.Rate)
	if stride <= 0 || p.Rooted {
		return false
	}
	dx, dz := (x-p.X)*stride/d, (z-p.Z)*stride/d
	if p.Frame == 2 {
		var door *game.Entity
		g.Each(proto.KindBuild, func(e *game.Entity) {
			if e.Frame == p.Frame && e.Type == w.doorType && e.X == 0 && e.Z > p.Z && e.Z-p.Z < 1.6 && e.State&(buildOpen|buildBroken) == 0 {
				door = e
			}
		})
		if door != nil {
			handle := *door
			handle.WY += 1.15
			if w.aim(&handle) {
				w.use(door)
				w.doors++
			}
			return false
		}
	}
	nx, ny, nz := g.PreviewStep(p.Entity, dx, dz)
	if dist := hyp(nx-p.X, nz-p.Z); dist > stride {
		nx, nz = p.X+(nx-p.X)*stride/dist, p.Z+(nz-p.Z)*stride/dist
	}
	frame := p.Frame
	// Change coordinates on the gangway without changing the world point.
	if frame == 2 && nz > 5.45 {
		wx, wy, wz := g.WorldOf(frame, nx, ny, nz)
		frame = 1
		nx, ny, nz = g.LocalOf(frame, wx, wy, wz)
	}
	ox, oz := p.WX, p.WZ
	if !g.Walk(p, frame, nx, ny, nz, p.Yaw) {
		t.Fatalf("rejected walk %d %.2f %.2f", frame, nx, nz)
	}
	moved := hyp(p.WX-ox, p.WZ-oz)
	if moved > stride+.001 {
		t.Fatalf("step %.3f > %.3f", moved, stride)
	}
	w.metres += moved
	return false
}

func (w *stationWalker) route(t *testing.T, path ...[2]float32) bool {
	for w.leg < len(path) {
		dest := path[w.leg]
		if !w.walk(t, dest[0], dest[1]) {
			return false
		}
		w.leg++
	}
	return true
}

// These are landmarks on the map, never destinations found by probing for
// which position wins. The second player reacts later to the first's call.
func (w *stationWalker) respond(t *testing.T, fx uint8, second bool, age int, variant string) {
	p := w.p
	if variant == "main" && !second {
		// Follow the main objective while the other player responds.
		w.walk(t, -113.7, 973.55)
		w.g.Each(proto.KindItem, func(e *game.Entity) {
			if e.Type == w.itemType && w.visible(e) && w.aim(e) && between(p.Entity, e) < 1.9 {
				w.g.Do(p, &proto.Act{Do: proto.DoPick, Has: proto.ActHasId, Id: e.ID})
			}
		})
		return
	}
	if second && (fx == 30 || fx == 37) {
		if p.Frame == 2 {
			w.walk(t, 0, 6)
		} else {
			w.walk(t, 0, -2.25)
		}
		return
	}
	switch fx {
	case 20:
		if p.Z > 120 {
			if second {
				w.walk(t, 6.6, 158.6)
			} else {
				w.walk(t, 2.4, 159.9)
			}
		} else if second {
			w.route(t, [2]float32{31.1, 90.88}, [2]float32{31.45, 91.46})
		} else {
			w.route(t, [2]float32{31.9, 90.91}, [2]float32{32.7, 91.53})
		}
	case 30:
		w.walk(t, 0, w.lampZ) // remember the place even when the light goes out
	case 32:
		if second {
			if !w.route(t, [2]float32{14, 168.95}, [2]float32{13.6, 169.3}) {
				return
			}
			// Turn back towards the outside wall. No use through the wall.
			if p.Yaw > -2 {
				w.g.Look(p, p.Yaw-.18, p.Pitch)
				return
			}
		} else {
			w.walk(t, 11.8, 170.8)
		}
	case 33:
		if (variant == "pace" || variant == "overlap") && age < 5*game.Rate {
			// Walk up and down the aisle for five seconds before stopping.
			near, far := float32(153.7), float32(154.9)
			if variant == "overlap" {
				near, far = 154, 156
			} // pass the next story trigger
			if second {
				near, far = 151.3, 152.8
			}
			if w.leg%2 == 0 {
				near = far
			}
			if w.walk(t, 14, near) {
				w.leg++
			}
			return
		}
		if second {
			w.walk(t, 14, 151.8)
		} else {
			w.walk(t, 14, 154.1)
		}
	case 36:
		if second {
			w.walk(t, -108.15, 982)
		} else {
			if variant == "short" {
				w.walk(t, -109.2, 970)
			} else {
				w.walk(t, -109.2, 963.3)
			}
		}
	case 37:
		w.walk(t, -111.4, 973.45)
	}
	if fx == 30 || fx == 33 || fx == 36 {
		return
	}
	e := w.notice()
	if e == nil || !stationSignal(e.Fx, fx) || !w.aim(e) {
		return
	}
	if fx == 32 && second {
		if variant == "button" {
			if e.Fx != 78 {
				w.call = 0
				return
			}
			if w.call == 0 {
				w.call = w.g.Tick
			}
			if w.presses != 0 || w.g.Tick-w.call < 6 {
				return
			}
		}
		if variant == "count" && (w.call == 0 || w.g.Tick-w.call < 48) {
			return
		}
		if between(p.Entity, e) < 2.1 && (w.presses == 0 || variant != "once" && variant != "count" && w.g.Tick-w.lastPress >= 30) {
			if w.presses == 0 {
				w.firstPress = w.g.Tick
			}
			w.lastPress = w.g.Tick
			w.use(e)
			w.presses++
		}
		return
	}
	// Finish the approach, then raise the light.
	if fx == 32 && age < 45 {
		return
	}
	elapsed := w.g.Tick - w.firstLight
	w.light(variant != "late" || second || w.firstLight == 0 || elapsed < 15 || elapsed >= 33)
}
