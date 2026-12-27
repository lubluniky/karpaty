package game

import (
	"encoding/json"
	"math"

	"karpaty/internal/proto"
)

// Rail is the way of the train: points every Step metres of its length, a Catmull-Rom curve
// through them. client/src/net/rail.ts is the same to the letter.
type Rail struct {
	Step float32
	P    [][3]float32
}

func (r *Rail) Len() float32 { return float32(len(r.P)-1) * r.Step }

// At gives the point at s metres. Before the beginning and past the end it goes on straight.
func (r *Rail) At(s float32) (p [3]float32) {
	n := len(r.P)
	f := float64(s) / float64(r.Step)
	i := int(math.Max(0, math.Min(float64(n-2), math.Floor(f))))
	t := f - float64(i)
	a, b := &r.P[i], &r.P[i+1]
	var o, c [3]float64
	for k := range 3 {
		o[k], c[k] = 2*float64(a[k])-float64(b[k]), 2*float64(b[k])-float64(a[k])
		if i > 0 {
			o[k] = float64(r.P[i-1][k])
		}
		if i+2 < n {
			c[k] = float64(r.P[i+2][k])
		}
		A, B := float64(a[k]), float64(b[k])
		m0, m1 := (B-o[k])/2, (c[k]-A)/2
		switch {
		case t < 0:
			p[k] = float32(A + m0*t)
		case t > 1:
			p[k] = float32(B + m1*(t-1))
		default:
			p[k] = float32(A + t*(m0+t*(3*(B-A)-2*m0-m1+t*(m0+m1-2*(B-A)))))
		}
	}
	return
}

// Near gives s of the place on the rails next to a point. The way only goes to +Z.
func (r *Rail) Near(x, z float32) float32 {
	a, b := 0, len(r.P)-1
	for b-a > 1 {
		if m := (a + b) / 2; r.P[m][2] <= z {
			a = m
		} else {
			b = m
		}
	}
	s := float32(a) * r.Step
	for range 8 {
		p, q := r.At(s), r.At(s+0.1)
		d := ((x-p[0])*(q[0]-p[0]) + (z-p[2])*(q[2]-p[2])) * 10
		s = clamp(s+d, 0, r.Len())
		if max(d, -d) < 0.005 {
			break
		}
	}
	return s
}

// Car is one part of the train, from data/train.json. Its middle is at s + Offset.
type Car struct {
	ID     string  `json:"id"`
	Len    float32 `json:"len"`
	Half   float32 `json:"half"` // half the width
	Offset float32 `json:"offset"`
	Bogies float32 `json:"bogies"` // between the two points that hold the rail
	Floor  float32 `json:"floor"`
	Roof   float32 `json:"roof"`
}

// Pose is where a frame is in the world. Pitch: the nose goes up.
type Pose struct {
	X, Y, Z, Yaw, Pitch float32
	sy, cy, sp, cp      float32
}

const Frames = 4 // the world, the engine and two cars

var defaultCars = []Car{{"loco", 8.6, 1.1, -4.3, 3.2, 1, 3.2}, {"home", 10.4, 1.15, -14.5, 6.6, 1, 3.3}, {"shop", 9.2, 1.15, -25, 5.6, 1, 3.2}}

func (g *Game) loadCars() error {
	var f struct{ Frames []Car }
	g.Cars = defaultCars
	if err := g.Data("train", &f); err == nil {
		g.Cars = f.Frames
	} else if _, ok := err.(*json.SyntaxError); ok {
		return err
	}
	return nil
}

// CarPose is where a car would be with the head of the train at s.
func (g *Game) CarPose(car int, s float32) Pose {
	c := &g.Cars[car]
	a, b := g.Map.Rail.At(s+c.Offset+c.Bogies/2), g.Map.Rail.At(s+c.Offset-c.Bogies/2)
	dx, dy, dz := float64(a[0]-b[0]), float64(a[1]-b[1]), float64(a[2]-b[2])
	flat := math.Hypot(dx, dz)
	p := Pose{X: (a[0] + b[0]) / 2, Y: (a[1] + b[1]) / 2, Z: (a[2] + b[2]) / 2, Yaw: float32(math.Atan2(dx, dz)), Pitch: float32(math.Atan2(dy, flat))}
	l := math.Hypot(flat, dy)
	p.sy, p.cy, p.sp, p.cp = float32(dx/flat), float32(dz/flat), float32(dy/l), float32(flat/l)
	return p
}

// Out turns a place in the frame into one in the world, In the other way.
func (p *Pose) Out(x, y, z float32) (float32, float32, float32) {
	f, u := z*p.cp-y*p.sp, z*p.sp+y*p.cp
	return p.X + x*p.cy + f*p.sy, p.Y + u, p.Z + f*p.cy - x*p.sy
}
func (p *Pose) In(x, y, z float32) (float32, float32, float32) {
	x, y, z = x-p.X, y-p.Y, z-p.Z
	f := x*p.sy + z*p.cy
	return x*p.cy - z*p.sy, y*p.cp - f*p.sp, f*p.cp + y*p.sp
}

// roll puts the cars where the train is now, with everybody on them.
func (g *Game) roll() {
	for i := range g.Cars {
		g.Pose[i+1] = g.CarPose(i, g.Train.S)
	}
	for _, e := range g.ents {
		if e.Frame != 0 {
			g.place(e)
		}
	}
	// A standing train is a wall for those who look for a way.
	still := math.Abs(float64(g.Train.V)) < 0.05
	if g.stood && (!still || g.stoodAt != g.Train.S) {
		for _, c := range g.under {
			g.Map.nav[c] &^= navTrain
		}
		g.under, g.stood = g.under[:0], false
		g.ways++
	}
	if still && !g.stood {
		g.stood, g.stoodAt = true, g.Train.S
		for i := range g.Cars {
			c := &g.Cars[i]
			for z := -c.Len / 2; z <= c.Len/2; z += 0.5 {
				for x := -c.Half; x <= c.Half; x += c.Half / 2 {
					wx, _, wz := g.Pose[i+1].Out(x, 0, z)
					if k := g.Map.at(wx, wz); g.Map.nav[k]&navTrain == 0 {
						g.Map.nav[k] |= navTrain
						g.under = append(g.under, int32(k))
					}
				}
			}
		}
		g.ways++
	}
}

// stay forgets where the train was: it did not come here by rail.
func (g *Game) stay() {
	for i := range g.past {
		g.past[i] = g.Train.S
	}
}

const maxStep = 4 // metres in one move; twenty come in a second

// hop is how far a jump between frames was, for one who saw the train where it was some time
// ago: the lag of the smoothing, the way there and back, and a silence of the Wi-Fi on top.
func (g *Game) hop(p *Player, frame uint8, x, y, z float32) (d, dy float32) {
	at := func(s float32, f uint8, x, y, z float32) (float32, float32, float32) {
		if f == 0 {
			return x, g.Height(x, z) + y, z
		}
		o := g.CarPose(int(f)-1, s)
		return o.Out(x, y, z)
	}
	d = float32(math.Inf(1))
	seen := float32(math.NaN())
	for i := range uint32((0.8 + p.late) * Rate) {
		s := g.past[(g.Tick-min(i, g.Tick))%uint32(len(g.past))]
		if i == 0 {
			s = g.Train.S
		}
		if s == seen {
			continue
		}
		seen = s
		ax, ay, az := at(s, p.Frame, p.X, p.Y, p.Z)
		bx, by, bz := at(s, frame, x, y, z)
		if e := hyp(ax-bx, az-bz); e < d {
			d, dy = e, by-ay
		}
	}
	return
}

// aside pushes somebody on the ground out from under the train.
func (g *Game) aside(x, z, r float32) (float32, float32) {
	for i := range g.Cars {
		c, p := &g.Cars[i], &g.Pose[i+1]
		if hyp(x-p.X, z-p.Z) > c.Len/2+2+r {
			continue
		}
		lx, _, lz := p.In(x, p.Y, z)
		ox, oz := c.Half+r-max(lx, -lx), c.Len/2+r-max(lz, -lz)
		if ox <= 0 || oz <= 0 {
			continue
		}
		if ox < oz {
			lx += float32(math.Copysign(float64(ox), float64(lx)))
		} else {
			lz += float32(math.Copysign(float64(oz), float64(lz)))
		}
		x, _, z = p.Out(lx, 0, lz)
	}
	return x, z
}

// WorldOf gives the place in the world of a point of any frame.
func (g *Game) WorldOf(frame uint8, x, y, z float32) (float32, float32, float32) {
	if frame == 0 {
		return x, g.Height(x, z) + y, z
	}
	return g.Pose[frame].Out(x, y, z)
}

// LocalOf is the other way round: a place in the world as it is in a frame. In the world y is
// the height above the ground again.
func (g *Game) LocalOf(frame uint8, wx, wy, wz float32) (float32, float32, float32) {
	if frame == 0 {
		return wx, wy - g.Height(wx, wz), wz
	}
	return g.Pose[frame].In(wx, wy, wz)
}

// SetFrame moves an entity to a place in a frame: a jump on the step, a fall from the roof.
func (g *Game) SetFrame(e *Entity, frame uint8, x, y, z float32) {
	if e.Frame != frame {
		// The look stays where it was in the world.
		e.Yaw += g.Pose[e.Frame].Yaw - g.Pose[frame].Yaw
	}
	e.Frame, e.X, e.Y, e.Z = frame, x, y, z
	g.place(e)
}

// inside: a hero can be here. The client knows the walls, this only keeps the lies small.
func (g *Game) inside(frame uint8, x, y, z float32) bool {
	if frame == 0 {
		return g.standable(x, z) && y > -4 && y < 8
	}
	if int(frame) > len(g.Cars) {
		return false
	}
	c := &g.Cars[frame-1]
	return max(x, -x) <= c.Half+0.9 && max(z, -z) <= c.Len/2+1 && y > -1 && y < c.Roof+3
}

func (g *Game) sendTrain(c *Client, w *proto.W) {
	if c.train != g.Train || !c.trained {
		c.train, c.trained = g.Train, true
		(&proto.Rail{Train: g.Train}).Write(w)
	}
}
