package game

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"math"
	"math/rand"

	"karpaty/internal/proto"
)

type Point struct {
	X   float32 `json:"x"`
	Z   float32 `json:"z"`
	Yaw float32 `json:"yaw"`
	R   float32 `json:"r"`
	S   float32 `json:"s"` // where along the rails, for what the train meets
	Y   float32 `json:"y"` // height in the world if it is not on the ground; Spawn finds the floor itself
}

const tile = 64 // metres, also cells of the ways

// Map is a world file, see docs/world.md: tiles of 64 m along the rails, nothing between.
type Map struct {
	Chapter     uint8
	ObjectTypes []string
	Points      map[string]Point
	Rail        Rail
	Start       float32 // where the head of the train is at first
	min, step   float32
	tx, tz      int     // the first tile
	tw, th      int     // how many there are
	tiles       []int32 // which one is here; 0 is the void around the world
	height      []uint16
	nav         []uint8
	depth       []uint8 // the same or nil
	solid       []uint8 // how many things stand in the cell
	objects     []Object
	objAt       []int32 // where the objects of a cell of the grid begin in objIdx
	objIdx      []int32
	boxes       []box     // walls and floors, see boxes.go
	boxAt       [][]int32 // which of them are in or near a tile
	gate        []uint8   // of a cell near them: the sides one cannot pass
}

const (
	navWalk = 1 << iota
	navWater
	navDeep
	navPath
	navNoBuild
	navTrack       // rails and what a train takes
	navNear  = 64  // the core's own: walls or floors are near, ask them
	navTrain = 128 // the core's own: the train stands here
)

type section struct {
	Off, Len  int
	Min, Step float32
}

func (m *Map) layout(z0 int, rows [][2]int) (n int, err error) {
	lo, hi := math.MaxInt32, math.MinInt32
	for _, r := range rows {
		lo, hi = min(lo, r[0]), max(hi, r[0]+r[1])
	}
	m.tx, m.tz, m.tw, m.th = lo, z0, hi-lo, len(rows)
	if len(rows) == 0 || m.tw < 1 || m.tw > 1024 || m.th > 1024 {
		return 0, fmt.Errorf("%d rows of tiles, %d wide", len(rows), m.tw)
	}
	m.tiles = make([]int32, m.tw*m.th)
	for r, row := range rows {
		for c := range row[1] {
			n++
			m.tiles[r*m.tw+row[0]-lo+c] = int32(n)
		}
	}
	return n, nil
}

// LoadMap reads assets/world/chN.*. Without the files there is a plain wood to work in.
func LoadMap(files fs.FS, chapter uint8) (*Map, error) {
	name := fmt.Sprintf("assets/world/ch%d", chapter)
	raw, err := fs.ReadFile(files, name+".json")
	if errors.Is(err, fs.ErrNotExist) {
		return plain(chapter), nil
	}
	if err != nil {
		return nil, err
	}
	var h struct {
		Version     int
		ObjectTypes []string
		ObjectR     []float32
		Points      map[string]Point
		Z0          int
		Rows        [][2]int
		Sections    map[string]section
		Walls       []box
		Floors      []box
	}
	if err := json.Unmarshal(raw, &h); err != nil {
		return nil, fmt.Errorf("%s.json: %w", name, err)
	}
	if h.Version != 2 || len(h.ObjectR) != len(h.ObjectTypes) {
		return nil, fmt.Errorf("%s.json: version %d, %d types with %d radii", name, h.Version, len(h.ObjectTypes), len(h.ObjectR))
	}
	bin, err := fs.ReadFile(files, name+".bin")
	if err != nil {
		return nil, err
	}
	var bad error
	part := func(n string, size int) []byte {
		s, ok := h.Sections[n]
		if !ok || s.Off < 0 || s.Len < 0 || s.Off+s.Len > len(bin) || size > 0 && s.Len != size {
			bad = errors.Join(bad, fmt.Errorf("%s.bin: section %s: %+v, wanted %d bytes of %d", name, n, s, size, len(bin)))
			return make([]byte, size)
		}
		return bin[s.Off : s.Off+s.Len]
	}
	m := &Map{Chapter: chapter, ObjectTypes: h.ObjectTypes, Points: h.Points, min: h.Sections["height"].Min, step: h.Sections["height"].Step}
	n, err := m.layout(h.Z0, h.Rows)
	if err != nil {
		return nil, fmt.Errorf("%s.json: %w", name, err)
	}
	const hs, ns = (tile + 1) * (tile + 1), tile * tile
	hb := part("height", n*hs*2)
	m.height = make([]uint16, (n+1)*hs)
	for i := range n * hs {
		m.height[hs+i] = binary.LittleEndian.Uint16(hb[2*i:])
	}
	m.nav = append(make([]uint8, ns, (n+1)*ns), part("nav", n*ns)...)
	if _, ok := h.Sections["depth"]; ok {
		m.depth = append(make([]uint8, ns, (n+1)*ns), part("depth", n*ns)...)
	}
	m.Rail.Step = 4
	for b := part("rail", 0); len(b) >= 12; b = b[12:] {
		var p [3]float32
		for k := range p {
			p[k] = math.Float32frombits(binary.LittleEndian.Uint32(b[4*k:]))
		}
		m.Rail.P = append(m.Rail.P, p)
	}
	ob := part("objects", 0)
	if len(m.Rail.P) < 2 || len(ob)/12 > math.MaxUint16 {
		bad = errors.Join(bad, fmt.Errorf("%s.bin: %d points of rail, %d objects", name, len(m.Rail.P), len(ob)/12))
	}
	if bad != nil {
		return nil, bad
	}
	f32 := func(b []byte) float32 { return math.Float32frombits(binary.LittleEndian.Uint32(b)) }
	for o := ob; len(o) >= 12; o = o[12:] {
		if int(o[0]) >= len(h.ObjectTypes) {
			return nil, fmt.Errorf("%s.bin: object of type %d, there are %d", name, o[0], len(h.ObjectTypes))
		}
		k := float32(o[3]) / 64
		m.objects = append(m.objects, Object{Type: o[0], X: f32(o[4:]), Z: f32(o[8:]), Yaw: float32(o[2]) * math.Pi / 128, Scale: k, R: h.ObjectR[o[0]] * k})
	}
	m.Start = 60
	for _, n := range []string{"stop1", "start"} {
		if p := m.Points[n]; p.S > 0 {
			m.Start = p.S
		}
	}
	m.index()
	m.raise(h.Walls, h.Floors)
	return m, nil
}

// plain is two kilometres of rails through a wood, without a file: the same every time.
func plain(chapter uint8) *Map {
	r := rand.New(rand.NewSource(int64(chapter)))
	m := &Map{Chapter: chapter, ObjectTypes: []string{"spruce", "stump", "rock", "bush", "log"}, min: -20, step: 0.002, Points: map[string]Point{}, Start: 60}
	m.Rail.Step = 4
	x, z := 0.0, 0.0
	for i := range 501 {
		m.Rail.P = append(m.Rail.P, [3]float32{float32(x), float32(0.6 + math.Sin(float64(i)/40)), float32(z)})
		a := 0.7 * math.Sin(float64(i)*4/160)
		x, z = x+4*math.Sin(a), z+4*math.Cos(a)
	}
	var rows [][2]int
	var tiles [][2]int
	for r := -1; r <= int(z/tile)+1; r++ {
		lo, hi := math.MaxInt32, math.MinInt32
		for _, p := range m.Rail.P {
			if d := idx(p[2]/tile) - r; d >= -1 && d <= 1 {
				lo, hi = min(lo, idx(p[0]/tile)-1), max(hi, idx(p[0]/tile)+1)
			}
		}
		rows = append(rows, [2]int{lo, hi - lo + 1})
		for c := lo; c <= hi; c++ {
			tiles = append(tiles, [2]int{c, r})
		}
	}
	_, _ = m.layout(-1, rows)
	const hs, ns = (tile + 1) * (tile + 1), tile * tile
	m.height, m.nav = make([]uint16, (len(tiles)+1)*hs), make([]uint8, (len(tiles)+1)*ns)
	near := func(x, z float32) (d, y float32) {
		d = 1e9
		for i := range m.Rail.P {
			if e := hyp(m.Rail.P[i][0]-x, m.Rail.P[i][2]-z); e < d {
				d, y = e, m.Rail.P[i][1]
			}
		}
		return
	}
	for i, t := range tiles {
		ox, oz := float32(t[0]*tile), float32(t[1]*tile)
		for k := range hs {
			x, z := ox+float32(k%(tile+1)), oz+float32(k/(tile+1))
			d, y := near(x, z)
			hill := float32(1.2*math.Sin(float64(x)/23)*math.Cos(float64(z)/31)) + max(0, d-12)*0.08
			u := clamp((d-4)/10, 0, 1)
			m.height[(i+1)*hs+k] = uint16(((y-0.5)*(1-u) + hill*u + 20) / 0.002)
		}
		for k := range ns {
			m.nav[(i+1)*ns+k] = navWalk
		}
		for range 220 {
			x, z := ox+r.Float32()*tile, oz+r.Float32()*tile
			if d, _ := near(x, z); d < 6 {
				continue
			}
			k := []uint8{0, 0, 0, 0, 0, 1, 2, 3, 4}[r.Intn(9)]
			m.objects = append(m.objects, Object{Type: k, X: x, Z: z, Yaw: r.Float32() * 6, Scale: 1, R: []float32{0.35, 0.3, 0.9, 0, 0}[k]})
		}
	}
	m.index()
	return m
}

func (m *Map) index() {
	m.solid = make([]uint8, len(m.nav))
	n := make([]int32, cells*cells+1)
	cell := func(o *Object) int { return cellAt(cellOf(o.X), cellOf(o.Z)) }
	for i := range m.objects {
		o := &m.objects[i]
		n[cell(o)+1]++
		if o.R > 0 {
			m.solid[m.at(o.X, o.Z)]++
		}
	}
	for i := 1; i < len(n); i++ {
		n[i] += n[i-1]
	}
	m.objAt = append([]int32(nil), n...)
	m.objIdx = make([]int32, len(m.objects))
	for i := range m.objects {
		c := cell(&m.objects[i])
		m.objIdx[n[c]] = int32(i)
		n[c]++
	}
}

func idx(v float32) int { return int(math.Floor(float64(v))) }

// here gives the number of the tile with a cell, 0 past the edge.
func (m *Map) here(cx, cz int) int {
	x, z := cx>>6-m.tx, cz>>6-m.tz
	if x < 0 || z < 0 || x >= m.tw || z >= m.th {
		return 0
	}
	return int(m.tiles[z*m.tw+x])
}

// cell is the index of a cell in nav and solid.
func (m *Map) cell(cx, cz int) int {
	return m.here(cx, cz)*tile*tile + (cz&(tile-1))*tile + cx&(tile-1)
}
func (m *Map) at(x, z float32) int { return m.cell(idx(x), idx(z)) }

// Height of the ground in metres.
func (g *Game) Height(x, z float32) float32 { return g.Map.ground(x, z) }

// Floor is how high above the ground one stands here: 0, or on a platform.
func (g *Game) Floor(x, z float32) float32 {
	if !g.Map.near(x, z) {
		return 0
	}
	return g.Map.level(x, z) - g.Map.ground(x, z)
}

func (m *Map) ground(x, z float32) float32 {
	ix, iz := idx(x), idx(z)
	fx, fz := x-float32(ix), z-float32(iz)
	i := m.here(ix, iz)*(tile+1)*(tile+1) + (iz&(tile-1))*(tile+1) + ix&(tile-1)
	a := float32(m.height[i])*(1-fx) + float32(m.height[i+1])*fx
	b := float32(m.height[i+tile+1])*(1-fx) + float32(m.height[i+tile+2])*fx
	return m.min + m.step*(a*(1-fz)+b*fz)
}

func (g *Game) Water(x, z float32) float32 {
	if g.Map.depth == nil {
		return 0
	}
	return float32(g.Map.depth[g.Map.at(x, z)]) / 20
}

// Walkable: somebody on foot can be here, trees, walls and the train aside.
func (g *Game) Walkable(x, z float32) bool { return g.Map.nav[g.Map.at(x, z)]&navWalk != 0 }

// standable is Walkable with a cell of mercy: the client looks at the same map, but rounds.
func (g *Game) standable(x, z float32) bool {
	return g.Walkable(x, z) || g.Walkable(x-1, z) || g.Walkable(x+1, z) || g.Walkable(x, z-1) || g.Walkable(x, z+1)
}

func (g *Game) NearObjects(x, z, r float32, f func(i int, o *Object) bool) {
	m := g.Map
	for cz := cellOf(z - r); cz <= cellOf(z+r); cz++ {
		for cx := cellOf(x - r); cx <= cellOf(x+r); cx++ {
			c := cellAt(cx, cz)
			for _, i := range m.objIdx[m.objAt[c]:m.objAt[c+1]] {
				o := &g.Objects[i]
				if dx, dz := o.X-x, o.Z-z; dx*dx+dz*dz <= r*r && !f(int(i), o) {
					return
				}
			}
		}
	}
}

// CanBuild: level dry ground with nothing on it.
func (g *Game) CanBuild(x, z, r float32) bool {
	lo, hi := g.Height(x, z), g.Height(x, z)
	for _, d := range [][2]float32{{0, 0}, {r, 0}, {-r, 0}, {0, r}, {0, -r}} {
		px, pz := x+d[0], z+d[1]
		if g.Map.nav[g.Map.at(px, pz)]&(navWalk|navTrain|navNoBuild|navWater) != navWalk {
			return false
		}
		h := g.Height(px, pz)
		lo, hi = min(lo, h), max(hi, h)
	}
	if hi-lo > 0.4+r*0.8 {
		return false
	}
	if g.Map.near(x, z) {
		if nx, nz := g.Map.shove(x, z, lo, r); nx != x || nz != z {
			return false
		}
	}
	ok := true
	g.NearObjects(x, z, r+2, func(_ int, o *Object) bool {
		dx, dz := o.X-x, o.Z-z
		ok = o.State != 0 || o.R == 0 || dx*dx+dz*dz > (r+o.R)*(r+o.R)
		return ok
	})
	if ok {
		g.Near(x, z, r+3, func(e *Entity) bool {
			ok = !(e.Kind == proto.KindBuild && dist(e, x, z) < r+e.R*0.8)
			return ok
		})
	}
	return ok
}
