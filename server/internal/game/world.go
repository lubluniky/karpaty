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
}

// Map is a world file, see docs/world.md.
type Map struct {
	Chapter     uint8
	ObjectTypes []string
	Points      map[string]Point
	min, step   float32
	height      []uint16 // 513×513
	nav         []uint8  // 512×512
	depth       []uint8  // the same or nil
	solid       []uint8  // how many things stand in the cell
	objects     []Object
	objAt       []int32 // where the objects of a cell of 8 m begin in objIdx
	objIdx      []int32
}

const side = 2 * half

const (
	navWalk = 1 << iota
	navWater
	navDeep
	navPath
	navNoBuild
)

type section struct {
	Off, Len  int
	Min, Step float32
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
		Size        int
		ObjectTypes []string
		ObjectR     []float32
		Points      map[string]Point
		Sections    map[string]section
	}
	if err := json.Unmarshal(raw, &h); err != nil {
		return nil, fmt.Errorf("%s.json: %w", name, err)
	}
	if h.Version != 1 || h.Size != side || len(h.ObjectR) != len(h.ObjectTypes) {
		return nil, fmt.Errorf("%s.json: version %d, size %d, %d types with %d radii", name, h.Version, h.Size, len(h.ObjectTypes), len(h.ObjectR))
	}
	bin, err := fs.ReadFile(files, name+".bin")
	if err != nil {
		return nil, err
	}
	var bad error
	part := func(n string, size int) []byte {
		s, ok := h.Sections[n]
		if !ok || s.Off < 0 || s.Len < 0 || s.Off+s.Len > len(bin) || size > 0 && s.Len != size {
			bad = errors.Join(bad, fmt.Errorf("%s.bin: section %s is missing or of a wrong size", name, n))
			return make([]byte, size)
		}
		return bin[s.Off : s.Off+s.Len]
	}
	m := &Map{Chapter: chapter, ObjectTypes: h.ObjectTypes, Points: h.Points, min: h.Sections["height"].Min, step: h.Sections["height"].Step}
	hb := part("height", (side+1)*(side+1)*2)
	m.height = make([]uint16, (side+1)*(side+1))
	for i := range m.height {
		m.height[i] = binary.LittleEndian.Uint16(hb[2*i:])
	}
	m.nav = append([]uint8(nil), part("nav", side*side)...)
	if _, ok := h.Sections["depth"]; ok {
		m.depth = append([]uint8(nil), part("depth", side*side)...)
	}
	ob := part("objects", 0)
	for ; len(ob) >= 12; ob = ob[12:] {
		t := ob[0]
		if int(t) >= len(h.ObjectTypes) {
			return nil, fmt.Errorf("%s.bin: object of type %d, there are %d", name, t, len(h.ObjectTypes))
		}
		s := float32(ob[7]) / 64
		m.objects = append(m.objects, Object{Type: t, X: float32(binary.LittleEndian.Uint16(ob[2:]))/128 - half, Z: float32(binary.LittleEndian.Uint16(ob[4:]))/128 - half,
			Yaw: float32(ob[6]) * math.Pi / 128, Scale: s, R: h.ObjectR[t] * s})
	}
	if _, ok := h.Points["start"]; !ok {
		bad = errors.Join(bad, fmt.Errorf("%s.json: no point start", name))
	}
	if bad != nil {
		return nil, bad
	}
	m.index()
	return m, nil
}

// plain is a wood without a file: the same every time.
func plain(chapter uint8) *Map {
	r := rand.New(rand.NewSource(int64(chapter)))
	m := &Map{Chapter: chapter, ObjectTypes: []string{"birch", "pine", "rock", "bush", "log"}, min: -4, step: 0.001, height: make([]uint16, (side+1)*(side+1)), nav: make([]uint8, side*side),
		Points: map[string]Point{"start": {X: 0, Z: 0, R: 3}, "camp1": {X: 6, Z: 8, R: 8}, "beacon": {X: 90, Z: 60, R: 6}}}
	for i := range m.height {
		x, z := float64(i%(side+1)), float64(i/(side+1))
		m.height[i] = uint16(4000 + 900*math.Sin(x/23)*math.Cos(z/31))
	}
	for i := range m.nav {
		if x, z := i%side, i/side; x > 3 && z > 3 && x < side-4 && z < side-4 {
			m.nav[i] = navWalk
		}
	}
	for i := range 8 {
		a := float64(i) * math.Pi / 4
		m.Points[fmt.Sprintf("spawn_whisper_%d", i+1)] = Point{X: float32(40 * math.Sin(a)), Z: float32(40 * math.Cos(a)), R: 4}
	}
	for range 2600 {
		x, z := r.Float32()*480-240, r.Float32()*480-240
		if x*x+z*z < 100 {
			continue
		}
		t := []uint8{0, 0, 0, 0, 1, 2, 3, 4}[r.Intn(8)]
		m.objects = append(m.objects, Object{Type: t, X: x, Z: z, Yaw: r.Float32() * 6, Scale: 1, R: []float32{0.35, 0.4, 0.9, 0, 0}[t]})
	}
	m.index()
	return m
}

func (m *Map) index() {
	m.solid = make([]uint8, side*side)
	n := make([]int32, cells*cells+1)
	for i := range m.objects {
		o := &m.objects[i]
		n[cellOf(o.Z)*cells+cellOf(o.X)+1]++
		if o.R > 0 {
			m.solid[at(o.X, o.Z)]++
		}
	}
	for i := 1; i < len(n); i++ {
		n[i] += n[i-1]
	}
	m.objAt = append([]int32(nil), n...)
	m.objIdx = make([]int32, len(m.objects))
	for i := range m.objects {
		c := cellOf(m.objects[i].Z)*cells + cellOf(m.objects[i].X)
		m.objIdx[n[c]] = int32(i)
		n[c]++
	}
}

func idx(v float32) int   { return int(clamp(v+half, 0, side-1)) }
func at(x, z float32) int { return idx(z)*side + idx(x) }

// Height of the ground in metres.
func (g *Game) Height(x, z float32) float32 {
	m := g.Map
	fx, fz := clamp(x+half, 0, side-0.001), clamp(z+half, 0, side-0.001)
	ix, iz := int(fx), int(fz)
	fx -= float32(ix)
	fz -= float32(iz)
	i := iz*(side+1) + ix
	a := float32(m.height[i])*(1-fx) + float32(m.height[i+1])*fx
	b := float32(m.height[i+side+1])*(1-fx) + float32(m.height[i+side+2])*fx
	return m.min + m.step*(a*(1-fz)+b*fz)
}

func (g *Game) Water(x, z float32) float32 {
	if g.Map.depth == nil {
		return 0
	}
	return float32(g.Map.depth[at(x, z)]) / 20
}

// Walkable: somebody on foot can be here, trees and walls aside.
func (g *Game) Walkable(x, z float32) bool {
	return max(x, -x, z, -z) < half-1 && g.Map.nav[at(x, z)]&navWalk != 0
}

// standable is Walkable with a cell of mercy: the client looks at the same map, but rounds.
func (g *Game) standable(x, z float32) bool {
	if g.Walkable(x, z) {
		return true
	}
	return g.Walkable(x-1, z) || g.Walkable(x+1, z) || g.Walkable(x, z-1) || g.Walkable(x, z+1)
}

func (g *Game) NearObjects(x, z, r float32, f func(i int, o *Object) bool) {
	m := g.Map
	for cz := cellOf(z - r); cz <= cellOf(z+r); cz++ {
		for cx := cellOf(x - r); cx <= cellOf(x+r); cx++ {
			c := cz*cells + cx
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
		if !g.Walkable(px, pz) || g.Map.nav[at(px, pz)]&(navNoBuild|navWater) != 0 {
			return false
		}
		h := g.Height(px, pz)
		lo, hi = min(lo, h), max(hi, h)
	}
	if hi-lo > 0.4+r*0.8 {
		return false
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
