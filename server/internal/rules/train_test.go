package rules

import (
	"math"
	"testing"
)

// cross: two segments on the floor of a car meet.
func cross(ax, az, bx, bz, cx, cz, dx, dz float32) bool {
	side := func(px, pz, qx, qz, x, z float32) bool { return (qx-px)*(z-pz) > (qz-pz)*(x-px) }
	return side(ax, az, bx, bz, cx, cz) != side(ax, az, bx, bz, dx, dz) && side(cx, cz, dx, dz, ax, az) != side(cx, cz, dx, dz, bx, bz)
}

// Everything one takes by hand is within an arm of somebody who stands in the same room, and no
// wall is between: eyes at 1.62 m, as the client has them.
func TestHandsReach(t *testing.T) {
	const eyes, arm, body = 1.62, 1.35, 0.25
	_, r := newGame(t, 1)
	hands := map[string]bool{"firebox": true, "throttle": true, "brake": true, "whistle": true, "radio": true, "handbrake": true, "workbench": true, "chest": true, "woodbox": true, "coalbox": true}
	seen := 0
	for f := range r.d.train.Frames {
		c := &r.d.train.Frames[f]
		for _, q := range c.Fittings {
			if !hands[q.ID] {
				continue
			}
			seen++
			best := float32(9)
			var bx, bz float32
			for _, m := range c.Rooms {
				for x := m.X[0] + body; x <= m.X[1]-body; x += 0.05 {
				next:
					for z := m.Z[0] + body; z <= m.Z[1]-body; z += 0.05 {
						for i, w := range c.Walls {
							dx, dz := w[2]-w[0], w[3]-w[1]
							k := clamp(((x-w[0])*dx+(z-w[1])*dz)/(dx*dx+dz*dz), 0, 1)
							if hyp(w[0]+k*dx-x, w[1]+k*dz-z) < body-0.01 {
								continue next // no room to stand
							}
							if cross(0, z, x, z, w[0], w[1], w[2], w[3]) {
								continue next // one cannot get there from the aisle
							}
							if c.ID == "loco" && i == 0 {
								continue // it only keeps the head off the front glass: the levers are on the boiler behind it
							}
							if cross(x, z, q.At[0], q.At[2], w[0], w[1], w[2], w[3]) && q.ID != "woodbox" && q.ID != "coalbox" { // those are low boxes, open at the top
								continue next
							}
						}
						dy := q.At[1] - c.Floor - eyes
						if d := float32(math.Sqrt(float64((x-q.At[0])*(x-q.At[0]) + dy*dy + (z-q.At[2])*(z-q.At[2])))); d < best {
							best, bx, bz = d, x, z
						}
					}
				}
			}
			if best > arm {
				t.Errorf("%s of %s: %.2f m from the eyes at the nearest place [%.2f %.2f]", q.ID, c.ID, best, bx, bz)
			} else {
				t.Logf("%s of %s: %.2f m from [%.2f %.2f]", q.ID, c.ID, best, bx, bz)
			}
		}
	}
	if seen < 9 {
		t.Errorf("only %d things to take by hand", seen)
	}
}
