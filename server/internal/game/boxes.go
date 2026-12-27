package game

import "math"

// Walls and floors of a chapter: turned boxes. The same as client/src/world/collide.ts, and more:
// monsters have to find the door and the stairs by themselves.

const (
	stepUp = 0.45 // so high one steps without thinking
	tall   = 1.75
	body   = 0.32 // half the width of somebody who looks for a way
	piece  = 0.12 // of a step near walls
)

type box struct {
	X, Z, HX, HZ, Yaw float32
	Y0                float32
	Y1                *float32
	Y                 float32
	Axis              string

	s, c, far, top, end float32 // a floor rises from top to end along its axis
	floor               bool
}

func (b *box) local(x, z float32) (u, v float32) {
	x, z = x-b.X, z-b.Z
	return x*b.c - z*b.s, x*b.s + z*b.c
}

func (b *box) topAt(u, v float32) float32 {
	if b.end == b.top {
		return b.top
	}
	k := (v/b.HZ + 1) / 2
	if b.Axis == "x" {
		k = (u/b.HX + 1) / 2
	}
	return b.top + (b.end-b.top)*clamp(k, 0, 1)
}

// cut: does the way from one place to another come nearer than r, and where, 0–1.
func (b *box) cut(x1, z1, x2, z2, r float32) (from, to float32, hit bool) {
	u1, v1 := b.local(x1, z1)
	u2, v2 := b.local(x2, z2)
	from, to = 0, 1
	for _, a := range [2][3]float32{{u1, u2 - u1, b.HX + r}, {v1, v2 - v1, b.HZ + r}} {
		if a[1] > -1e-6 && a[1] < 1e-6 {
			if a[0] <= -a[2] || a[0] >= a[2] {
				return 0, 0, false
			}
			continue
		}
		p, q := (-a[2]-a[0])/a[1], (a[2]-a[0])/a[1]
		from, to = max(from, min(p, q)), min(to, max(p, q))
	}
	return from, to, from < to
}

// raise puts the boxes in and finds between which cells one can walk.
func (m *Map) raise(walls, floors []box) {
	if len(walls)+len(floors) == 0 {
		return
	}
	for _, b := range walls {
		b.top = b.Y0
		if b.Y1 != nil {
			b.top = *b.Y1
		}
		b.end = b.top
		m.boxes = append(m.boxes, b)
	}
	for _, b := range floors {
		b.floor, b.Y0, b.top, b.end = true, -1e9, b.Y, b.Y
		if b.Y1 != nil {
			b.end = *b.Y1
		}
		m.boxes = append(m.boxes, b)
	}
	m.boxAt = make([][]int32, len(m.nav)/(tile*tile))
	m.gate = make([]uint8, len(m.nav))
	around := func(b *box, by float32, f func(cx, cz int)) {
		for cz := idx(b.Z - b.far - by); cz <= idx(b.Z+b.far+by); cz++ {
			for cx := idx(b.X - b.far - by); cx <= idx(b.X+b.far+by); cx++ {
				u, v := b.local(float32(cx)+0.5, float32(cz)+0.5)
				if m.here(cx, cz) != 0 && max(u, -u) < b.HX+by && max(v, -v) < b.HZ+by {
					f(cx, cz)
				}
			}
		}
	}
	for i := range m.boxes {
		b := &m.boxes[i]
		s, c := math.Sincos(float64(b.Yaw))
		b.s, b.c, b.far = float32(s), float32(c), hyp(b.HX, b.HZ)
		last := -1
		around(b, 4, func(cx, cz int) {
			t := m.here(cx, cz)
			if t == last {
				return
			}
			last = t
			for _, k := range m.boxAt[t] {
				if k == int32(i) {
					return
				}
			}
			m.boxAt[t] = append(m.boxAt[t], int32(i))
		})
	}
	for i := range m.boxes {
		around(&m.boxes[i], 1.8, func(cx, cz int) { m.nav[m.cell(cx, cz)] |= navNear })
	}
	done := map[int]bool{}
	for i := range m.boxes {
		around(&m.boxes[i], 1.8, func(cx, cz int) {
			c := m.cell(cx, cz)
			if done[c] {
				return
			}
			done[c] = true
			x, z := m.node(cx, cz)
			for k, d := range sides {
				nx, nz := m.node(cx+d[0], cz+d[1])
				if _, _, ok := m.via(nx, nz, x, z); !ok {
					m.gate[c] |= 1 << k
				}
			}
		})
	}
}

// sides of a cell and the bits of gate, north is -z: n w e s, then across nw ne sw se.
var sides = [8][2]int{{0, -1}, {-1, 0}, {1, 0}, {0, 1}, {-1, -1}, {1, -1}, {-1, 1}, {1, 1}}

func (m *Map) near(x, z float32) bool { return m.nav[m.at(x, z)]&navNear != 0 }

func (m *Map) around(x, z float32) []int32 {
	if m.boxAt == nil {
		return nil
	}
	return m.boxAt[m.here(idx(x), idx(z))]
}

// floorAt is what feet at y stand on: a floor they can step on, or the ground.
func (m *Map) floorAt(x, z, y float32) float32 {
	top := m.ground(x, z)
	for _, i := range m.around(x, z) {
		if b := &m.boxes[i]; b.floor {
			if u, v := b.local(x, z); max(u, -u) <= b.HX && max(v, -v) <= b.HZ {
				if t := b.topAt(u, v); t > top && t <= y+stepUp {
					top = t
				}
			}
		}
	}
	return top
}

// level is where one stands here who came on foot: there are no two floors one above another.
func (m *Map) level(x, z float32) float32 { return m.floorAt(x, z, 1e6) }

// node is the place in a cell where one walks: the middle, or beside the wall if it stands there.
func (m *Map) node(cx, cz int) (float32, float32) {
	x, z := float32(cx)+0.5, float32(cz)+0.5
	if m.nav[m.cell(cx, cz)]&navNear == 0 {
		return x, z
	}
	nx, nz := x, z
	for range 3 {
		nx, nz = m.shove(nx, nz, m.level(x, z), body)
	}
	if idx(nx) != cx || idx(nz) != cz {
		return x, z // all of it is wall
	}
	return nx, nz
}

// shove moves feet at a height out of the boxes.
func (m *Map) shove(x, z, feet, r float32) (float32, float32) {
	for _, i := range m.around(x, z) {
		b := &m.boxes[i]
		if dx, dz := x-b.X, z-b.Z; dx*dx+dz*dz > (b.far+r)*(b.far+r) {
			continue
		}
		u, v := b.local(x, z)
		qu, qv := clamp(u, -b.HX, b.HX), clamp(v, -b.HZ, b.HZ)
		du, dv := u-qu, v-qv
		d2 := du*du + dv*dv
		if d2 >= r*r || b.topAt(qu, qv) <= feet+stepUp || b.Y0 >= feet+tall {
			continue
		}
		if d2 > 1e-10 {
			k := (r+0.004)/float32(math.Sqrt(float64(d2))) - 1
			du, dv = du*k, dv*k
		} else if a, e := b.HX-max(u, -u), b.HZ-max(v, -v); a < e {
			du, dv = float32(math.Copysign(float64(a+r+0.004), float64(u))), 0
		} else {
			du, dv = 0, float32(math.Copysign(float64(e+r+0.004), float64(v)))
		}
		x += du*b.c + dv*b.s
		z += dv*b.c - du*b.s
	}
	return x, z
}

// pass: who heads straight for a place close by gets there, sliding along what they touch.
// It walks as indoors does, so what is promised here is what happens then. Down is easier than up.
func (m *Map) pass(x, z, tx, tz float32) bool {
	feet := m.level(x, z)
	for i := int(hyp(tx-x, tz-z)/piece) + 4; i > 0; i-- {
		dx, dz := tx-x, tz-z
		d := hyp(dx, dz)
		if d < piece {
			return true
		}
		x, z = m.shove(x+dx/d*piece, z+dz/d*piece, feet, body)
		feet = m.floorAt(x, z, feet)
	}
	return false
}

// via is where to go first from one place to the next one: straight on, or round the post of a door.
func (m *Map) via(x1, z1, x2, z2 float32) (float32, float32, bool) {
	if m.pass(x1, z1, x2, z2) {
		return x2, z2, true
	}
	dx, dz := x2-x1, z2-z1
	d := hyp(dx, dz)
	if d < 0.05 {
		return x2, z2, false
	}
	for _, a := range [4]float32{0.3, -0.3, 0.6, -0.6} {
		if x, z := (x1+x2)/2+dz/d*a, (z1+z2)/2-dx/d*a; m.pass(x1, z1, x, z) && m.pass(x, z, x2, z2) {
			return x, z, true
		}
	}
	return x2, z2, false
}

// hides: a wall or a floor is between two eyes, heights are of the world.
func (m *Map) hides(x1, y1, z1, x2, y2, z2 float32) bool {
	if m.boxAt == nil {
		return false
	}
	n, last := int(hyp(x2-x1, z2-z1)/16)+1, -1
	for i := 0; i <= n; i++ {
		k := float32(i) / float32(n)
		t := m.here(idx(x1+(x2-x1)*k), idx(z1+(z2-z1)*k))
		if t == last {
			continue
		}
		last = t
		for _, j := range m.boxAt[t] {
			b := &m.boxes[j]
			if a, e, hit := b.cut(x1, z1, x2, z2, 0); hit {
				ya, ye := y1+(y2-y1)*a, y1+(y2-y1)*e
				if min(ya, ye) < min(b.top, b.end) && max(ya, ye) > b.Y0 {
					return true
				}
			}
		}
	}
	return false
}
