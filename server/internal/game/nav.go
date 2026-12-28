package game

import (
	"math"

	"karpaty/internal/proto"
)

type Way uint8

const (
	Moving Way = iota
	Arrived
	Walled
)

// segment gives the ends of a wall; for a round thing both are its middle.
func (e *Entity) segment() (ax, az, bx, bz float32) {
	s, c := math.Sincos(float64(e.Yaw))
	dx, dz := float32(c)*e.Long, -float32(s)*e.Long
	return e.X - dx, e.Z - dz, e.X + dx, e.Z + dz
}

// dist is from a point of the world to the middle line of an entity.
func dist(e *Entity, x, z float32) float32 {
	if e.Long == 0 {
		return hyp(e.WX-x, e.WZ-z)
	}
	px, pz := closest(e, x, z)
	return hyp(px-x, pz-z)
}
func closest(e *Entity, x, z float32) (float32, float32) {
	if e.Long == 0 {
		return e.WX, e.WZ
	}
	ax, az, bx, bz := e.segment()
	dx, dz := bx-ax, bz-az
	t := clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz), 0, 1)
	return ax + t*dx, az + t*dz
}
func hyp(x, z float32) float32 { return float32(math.Sqrt(float64(x*x + z*z))) }

// Dist is from the skin of one to the skin of the other.
func Dist(a, b *Entity) float32 {
	if b.Long != 0 {
		return dist(b, a.WX, a.WZ) - a.R - b.R
	}
	return dist(a, b.WX, b.WZ) - a.R - b.R
}

func (g *Game) mark(x, z float32, n int) {
	i := g.Map.at(x, z)
	g.Map.solid[i] = uint8(max(0, int(g.Map.solid[i])+n))
	g.ways++
}

func (g *Game) wall(e *Entity, n int) {
	if e.Long == 0 {
		g.mark(e.X, e.Z, n)
		return
	}
	ax, az, bx, bz := e.segment()
	last, k := -1, int(e.Long*4)+1
	for i := 0; i <= k; i++ {
		t := float32(i) / float32(k)
		x, z := ax+(bx-ax)*t, az+(bz-az)*t
		if c := g.Map.at(x, z); c != last {
			last = c
			g.mark(x, z, n)
		}
	}
}

func (g *Game) Block(e *Entity) {
	if !e.Solid && !e.gone {
		e.Solid = true
		g.wall(e, 1)
	}
}
func (g *Game) Unblock(e *Entity) {
	if e.Solid {
		e.Solid = false
		g.wall(e, -1)
	}
}

// flow knows the way to one place from everywhere around it.
const (
	span = 128
	far  = math.MaxUint16
)

type flow struct {
	cx, cz int // cell of the place
	x, z   float32
	ways   uint32 // of the game when it was made
	made   uint32 // tick
	used   uint32
	dist   [span * span]uint16
}

// flowTo gives the ways to a place. Finding them anew is the dearest thing in a tick, so it is
// done once a tick at most: the next one gets an old way to somewhere near, or nil.
func (g *Game) flowTo(x, z float32) *flow {
	cx, cz := idx(x), idx(z)
	var f, old, near *flow
	nd, wall := 7, g.Map.near(x, z)
	for _, h := range g.flows {
		// Close to the goal everybody walks straight, so a goal a step away is the same goal.
		d := max(abs(h.cx-cx), abs(h.cz-cz))
		if d <= 1 && (!wall || g.Map.pass(x, z, h.x, h.z)) {
			f = h
			break
		}
		if d < nd {
			near, nd = h, d
		}
		if old == nil || h.used < old.used {
			old = h
		}
	}
	if f != nil && (f.ways == g.ways || g.Tick-f.made < Rate/4) {
		f.used = g.Tick
		return f
	}
	if g.flowAt == g.Tick && g.Tick != 0 {
		if f == nil {
			f = near
		}
		if f != nil {
			f.used = g.Tick
		}
		return f
	}
	g.flowAt = g.Tick
	if f == nil {
		if len(g.flows) < 12 {
			f = &flow{}
			g.flows = append(g.flows, f)
		} else {
			f = old
		}
	}
	f.cx, f.cz, f.x, f.z, f.ways, f.made, f.used = cx, cz, x, z, g.ways, g.Tick, g.Tick
	g.flood(f)
	return f
}

// flood fills f.dist: 10 for a step, 14 across, from the goal outwards.
func (g *Game) flood(f *flow) {
	const wide = span + 2 // a rim of closed cells all around, so nobody asks where the edge is
	x0, z0 := f.cx-span/2, f.cz-span/2
	m, open := g.Map, &g.open
	for lz := range span {
		row := open[(lz+1)*wide+1:][:span]
		for lx := 0; lx < span; { // a piece of a row that lies in one tile
			n := min(span-lx, tile-(x0+lx)&(tile-1))
			at := m.cell(x0+lx, z0+lz)
			nav, solid := m.nav[at:at+n], m.solid[at:at+n]
			for k, v := range nav {
				row[lx+k] = 0
				if v&(navWalk|navTrain) == navWalk && solid[k] == 0 {
					row[lx+k] = 1 + v&navNear
				}
			}
			lx += n
		}
	}
	for i := range f.dist {
		f.dist[i] = far
	}
	left := 0
	seed := func(dx, dz, d int) {
		c := (span/2+dz)*span + span/2 + dx
		f.dist[c] = uint16(d)
		g.ring[d] = append(g.ring[d], int32(c))
		left++
	}
	// The one we go to may stand behind the wall that runs through this very cell: begin on their side.
	if open[(span/2+1)*wide+span/2+1] > 1 {
		for dz := -1; dz <= 1; dz++ {
			for dx := -1; dx <= 1; dx++ {
				if open[(span/2+dz+1)*wide+span/2+dx+1] == 0 {
					continue
				}
				x, z := m.node(f.cx+dx, f.cz+dz)
				if _, _, ok := m.via(x, z, f.x, f.z); ok {
					seed(dx, dz, [3]int{0, 10, 14}[dx*dx+dz*dz])
				}
			}
		}
	}
	if left == 0 {
		seed(0, 0, 0)
	}
	for d := 0; left > 0; d++ {
		q := &g.ring[d%15]
		for k := 0; k < len(*q); k++ {
			c := int((*q)[k])
			left--
			if int(f.dist[c]) != d {
				continue
			}
			o := (c/span+1)*wide + c%span + 1
			put := func(to, w int) {
				if d+w < int(f.dist[to]) {
					f.dist[to] = uint16(d + w)
					g.ring[(d+w)%15] = append(g.ring[(d+w)%15], int32(to))
					left++
				}
			}
			n, s, w, e := open[o-wide] > 0, open[o+wide] > 0, open[o-1] > 0, open[o+1] > 0
			nw, ne, sw, se := open[o-wide-1] > 0, open[o-wide+1] > 0, open[o+wide-1] > 0, open[o+wide+1] > 0
			if open[o] > 1 {
				if b := m.gate[m.cell(x0+c%span, z0+c/span)]; b != 0 {
					n, w, e, s = n && b&1 == 0, w && b&2 == 0, e && b&4 == 0, s && b&8 == 0
					nw, ne, sw, se = nw && b&16 == 0, ne && b&32 == 0, sw && b&64 == 0, se && b&128 == 0
				}
			}
			if n {
				put(c-span, 10)
			}
			if w {
				put(c-1, 10)
			}
			if e {
				put(c+1, 10)
			}
			if s {
				put(c+span, 10)
			}
			// Across only with both sides free: no cutting of corners.
			if n && w && nw {
				put(c-span-1, 14)
			}
			if n && e && ne {
				put(c-span+1, 14)
			}
			if s && w && sw {
				put(c+span-1, 14)
			}
			if s && e && se {
				put(c+span+1, 14)
			}
		}
		*q = (*q)[:0]
	}
}
func abs(v int) int { return max(v, -v) }

// ahead gives the point to walk to from x, z; ok is false without a way.
func (g *Game) ahead(f *flow, x, z float32) (float32, float32, bool) {
	lx, lz := idx(x)-f.cx+span/2, idx(z)-f.cz+span/2
	if lx < 1 || lz < 1 || lx >= span-1 || lz >= span-1 {
		return float32(f.cx) + 0.5, float32(f.cz) + 0.5, true // too far to know: straight on
	}
	best := f.dist[lz*span+lx]
	if g.Map.near(x, z) {
		return g.beside(f, x, z)
	}
	lost := best == far // leaning on a wall, in its own cell: do not go through to the other side
	moved := false
	var ox, oz int
	for n := range 2 {
		bx, bz := lx, lz
		for dz := -1; dz <= 1; dz++ {
			for dx := -1; dx <= 1; dx++ {
				nx, nz := lx+dx, lz+dz
				if nx < 0 || nz < 0 || nx >= span || nz >= span {
					continue
				}
				if d := f.dist[nz*span+nx]; d < best && !(lost && n == 0 && g.crosses(x, z, float32(nx+f.cx-span/2)+0.5, float32(nz+f.cz-span/2)+0.5)) {
					best, bx, bz = d, nx, nz
				}
			}
		}
		// Two cells ahead only on a straight way: across a turn stands the corner itself.
		if bx == lx && bz == lz || n > 0 && (bx-lx != ox || bz-lz != oz) {
			break
		}
		ox, oz = bx-lx, bz-lz
		lx, lz, moved = bx, bz, true
	}
	x, z = g.Map.node(lx+f.cx-span/2, lz+f.cz-span/2)
	return x, z, moved || best < 20
}

// beside is ahead near walls: the nearest to the goal of the cells one can really get to.
func (g *Game) beside(f *flow, x, z float32) (float32, float32, bool) {
	cx, cz := idx(x), idx(z)
	lx, lz := cx-f.cx+span/2, cz-f.cz+span/2
	ox, oz := g.Map.node(cx, cz)
	best := f.dist[lz*span+lx]
	wx, wz, ok := g.Map.via(x, z, ox, oz)
	if !ok {
		best = far
	}
	for tried := 0; ; {
		d, k := best, -1
		for i, s := range sides {
			if c := f.dist[(lz+s[1])*span+lx+s[0]]; c < d && tried&(1<<i) == 0 {
				d, k = c, i
			}
		}
		if k < 0 {
			// Not from here, then from the middle of the cell: the field was made from there.
			return wx, wz, best < 20 || best != far && hyp(ox-x, oz-z) > piece
		}
		tried |= 1 << k
		nx, nz := g.Map.node(cx+sides[k][0], cz+sides[k][1])
		if best == far && g.crosses(x, z, nx, nz) {
			continue
		}
		if px, pz, ok := g.Map.via(x, z, nx, nz); ok {
			return px, pz, true
		}
		if px, pz, ok := g.Map.via(ox, oz, nx, nz); ok && hyp(px-x, pz-z) > piece && g.Map.pass(x, z, px, pz) {
			return px, pz, true
		}
	}
}

// crosses: a wall is between two places close to each other.
func (g *Game) crosses(x1, z1, x2, z2 float32) (hit bool) {
	g.Near(x1, z1, 6, func(e *Entity) bool {
		if e.Solid && e.Long > 0 {
			ax, az, bx, bz := e.segment()
			side := func(px, pz, qx, qz, x, z float32) bool { return (qx-px)*(z-pz) > (qz-pz)*(x-px) }
			hit = side(ax, az, bx, bz, x1, z1) != side(ax, az, bx, bz, x2, z2) && side(x1, z1, x2, z2, ax, az) != side(x1, z1, x2, z2, bx, bz)
		}
		return !hit
	})
	return
}

// Chase takes a step towards t.
func (g *Game) Chase(e, t *Entity, speed, dt float32) Way {
	if Dist(e, t) <= 0.1 && (e.Frame != 0 || t.Frame != 0 || !g.Map.near(e.X, e.Z) || g.Map.pass(e.X, e.Z, t.X, t.Z)) {
		if e.Frame == t.Frame {
			g.face(e, t.X, t.Z)
		} else {
			x, _, z := g.LocalOf(e.Frame, t.WX, t.WY, t.WZ)
			g.face(e, x, z)
		}
		return Arrived
	}
	if e.Frame != 0 {
		if e.Frame != t.Frame {
			return Walled
		}
		return g.go_(e, t.X, t.Z, speed, dt, t)
	}
	x, z := closest(t, e.X, e.Z)
	return g.go_(e, x, z, speed, dt, t)
}

// Go takes a step towards a point.
func (g *Game) Go(e *Entity, x, z, speed, dt float32) Way {
	if hyp(x-e.X, z-e.Z) <= max(e.R, 0.3) {
		return Arrived
	}
	return g.go_(e, x, z, speed, dt, nil)
}

func (g *Game) go_(e *Entity, x, z, speed, dt float32, t *Entity) Way {
	way, tx, tz := Moving, x, z
	if d := hyp(x-e.X, z-e.Z); e.Frame == 0 && (d > 2.5 || !g.clear(e.X, e.Z, x, z, t)) {
		f := g.flowTo(x, z)
		if f == nil { // the way is found in the next tick
			g.face(e, x, z)
			return Moving
		}
		ax, az, ok := g.ahead(f, e.X, e.Z)
		here := idx(e.X) == f.cx && idx(e.Z) == f.cz
		if (here || ok && idx(ax) == f.cx && idx(az) == f.cz && g.Map.nav[g.Map.at(x, z)]&navTrain != 0) && !g.Map.near(e.X, e.Z) {
			// The ways end in the middle of a cell, and may have been made for a goal next to this one:
			// the last cell is walked to the goal itself, or one stands at the side of the train for good.
		} else if ok {
			tx, tz = ax, az
		} else {
			way = Walled
		}
	}
	dx, dz := tx-e.X, tz-e.Z
	d := hyp(dx, dz)
	if d < 0.01 {
		return way
	}
	s := min(speed*dt, max(d, 0.02))
	g.face(e, tx, tz)
	g.Step(e, dx/d*s, dz/d*s)
	return way
}

func (g *Game) Flee(e *Entity, x, z, speed, dt float32) {
	dx, dz := e.X-x, e.Z-z
	d := max(hyp(dx, dz), 0.01)
	g.face(e, e.X+dx, e.Z+dz)
	bx, bz := e.X, e.Z
	g.Step(e, dx/d*speed*dt, dz/d*speed*dt)
	if hyp(e.X-bx, e.Z-bz) < speed*dt*0.3 { // against something: along it
		g.Step(e, dz/d*speed*dt, -dx/d*speed*dt)
	}
}

// face turns towards a point, not faster than one can.
func (g *Game) face(e *Entity, x, z float32) {
	if want := math.Atan2(float64(x-e.X), float64(z-e.Z)); hyp(x-e.X, z-e.Z) > 0.02 {
		d := math.Remainder(want-float64(e.Yaw), 2*math.Pi)
		e.Yaw += float32(max(-0.45, min(0.45, d)))
	}
}

// Step moves by dx, dz, slides along what it hits and keeps out of others.
func (g *Game) Step(e *Entity, dx, dz float32) {
	e.X, e.Y, e.Z = g.PreviewStep(e, dx, dz)
	g.place(e)
}

// PreviewStep is where Step would put e, in the frame of e. Nothing moves. e may be a copy that is led on for
// some ticks: keep its ID, by it the one it was taken from is not in its way.
func (g *Game) PreviewStep(e *Entity, dx, dz float32) (float32, float32, float32) {
	x, y, z := e.X+dx, e.Y, e.Z+dz
	if e.Frame != 0 {
		return x, y, z
	}
	if !g.Walkable(x, z) && g.Walkable(e.X, e.Z) {
		switch {
		case g.Walkable(e.X+dx, e.Z):
			z = e.Z
		case g.Walkable(e.X, e.Z+dz):
			x = e.X
		default:
			x, z = e.X, e.Z
		}
	}
	wx, wz := x, z
	if e.R > 0 {
		g.NearObjects(x, z, e.R+1.6, func(_ int, o *Object) bool {
			if o.State == 0 && o.R > 0 {
				x, z = push(x, z, o.X, o.Z, e.R+o.R, 1)
			}
			return true
		})
		g.Near(x, z, e.R+3, func(o *Entity) bool {
			if o.ID == e.ID || o.R == 0 || o.Frame != 0 {
				return true
			}
			if o.Solid {
				px, pz := closest(o, x, z)
				x, z = push(x, z, px, pz, e.R+o.R, 1)
			} else if o.Kind == proto.KindMonster || o.Kind == proto.KindPlayer {
				x, z = push(x, z, o.X, o.Z, e.R+o.R, 0.35)
			}
			return true
		})
		x, z = g.aside(x, z, e.R)
	}
	if g.Map.near(x, z) {
		x, y, z = g.indoors(e, x, z)
	}
	if (x != wx || z != wz) && !g.Walkable(x, z) {
		x, z = e.X, e.Z
	}
	return x, y, z
}

// indoors is a step near walls and floors. The way is cut in pieces: walls are thin.
func (g *Game) indoors(e *Entity, tx, tz float32) (float32, float32, float32) {
	x, up, z, feet := e.X, e.Y, e.Z, g.Height(e.X, e.Z)+e.Y
	n := int(hyp(tx-x, tz-z)/piece) + 1
	for i := n; i > 0; i-- {
		x, z = g.Map.shove(x+(tx-x)/float32(i), z+(tz-z)/float32(i), feet, clamp(e.R, 0.1, body)) // no wider than the way was looked for
	}
	// Who falls or climbs higher up is led by the rules, not by the floor.
	if y := g.Map.floorAt(x, z, feet) - g.Height(x, z); up-y < 1.7 {
		up = max(y, up-0.4)
	}
	return x, up, z
}

// push moves x, z out of a circle, k is how much of the way.
func push(x, z, ox, oz, r, k float32) (float32, float32) {
	dx, dz := x-ox, z-oz
	d2 := dx*dx + dz*dz
	if d2 >= r*r {
		return x, z
	}
	d := float32(math.Sqrt(float64(d2)))
	if d < 0.001 {
		return x + r*k, z
	}
	s := (r - d) / d * k
	return x + dx*s, z + dz*s
}

// Clear: nothing stands on the straight way from one on the ground to another.
func (g *Game) Clear(e, t *Entity) bool { return g.clear(e.WX, e.WZ, t.WX, t.WZ, t) }

// clear: nothing stands on the straight way. t itself does not count.
func (g *Game) clear(x1, z1, x2, z2 float32, t *Entity) bool {
	d := hyp(x2-x1, z2-z1)
	n := int(d*2) + 1
	end, wall := -1, g.Map.near(x1, z1)
	if t != nil {
		end = g.Map.at(x2, z2)
	}
	for i := 1; i <= n; i++ {
		k := float32(i) / float32(n)
		c := g.Map.at(x1+(x2-x1)*k, z1+(z2-z1)*k)
		if c != end && (g.Map.solid[c] != 0 || g.Map.nav[c]&(navWalk|navTrain) != navWalk) {
			return false
		}
		wall = wall || g.Map.nav[c]&navNear != 0
	}
	return !wall || g.Map.pass(x1, z1, x2, z2)
}

// Straight: one can walk straight from place to place on the ground.
func (g *Game) Straight(x1, z1, x2, z2 float32) bool { return g.clear(x1, z1, x2, z2, nil) }

// Sees: eyes at 1.5 m, no hill, trunk or wall between.
func (g *Game) Sees(x1, z1, x2, z2 float32) bool {
	d := hyp(x2-x1, z2-z1)
	h1, h2 := g.Height(x1, z1)+1.5, g.Height(x2, z2)+1.5
	n := int(d) + 1
	from, to := g.Map.at(x1, z1), g.Map.at(x2, z2)
	for i := 1; i < n; i++ {
		k := float32(i) / float32(n)
		x, z := x1+(x2-x1)*k, z1+(z2-z1)*k
		c := g.Map.at(x, z)
		if c != from && c != to && g.Map.solid[c] != 0 || g.Height(x, z) > h1+(h2-h1)*k {
			return false
		}
	}
	return !g.Walled(x1, z1, x2, z2)
}

// Walled: a wall is between the eyes of two who stand here. Trunks and hills do not count.
func (g *Game) Walled(x1, z1, x2, z2 float32) bool {
	return g.Map.hides(x1, g.Map.level(x1, z1)+1.5, z1, x2, g.Map.level(x2, z2)+1.5, z2)
}
