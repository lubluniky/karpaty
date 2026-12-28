package rules

import (
	"encoding/json"
	"flag"
	"fmt"
	"io/fs"
	"math"
	"os"
	"path/filepath"
	"testing"
	"testing/fstest"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

var ch2Seeds = flag.Int("ch2", 2, "games of TestCh2Pair and TestCh2Alone")
var ch2From = flag.Int("ch2from", 1, "the first seed of them")

// yard is the ground of the chapter as a client feels it: the boxes of the world file.
type yard struct {
	Walls []struct{ X, Z, Hx, Hz, Yaw, Y0, Y1 float32 }
	block []bool
	solid []bool // only the walls, without the train and the trees
	ways  map[int][]int32
}

const (
	yx0, yz0 = -60, 85
	yw, yh   = 480, 520 // quarters of a metre
	eyes     = 1.62
	floorY   = -0.95
)

func yCell(x, z float32) int {
	cx, cz := int((x-yx0)*4), int((z-yz0)*4)
	if x < yx0 || z < yz0 || cx >= yw || cz >= yh {
		return -1
	}
	return cz*yw + cx
}
func yAt(c int) (x, z float32) {
	return yx0 + (float32(c%yw)+0.5)/4, yz0 + (float32(c/yw)+0.5)/4
}

func loadYard(t testing.TB, g *game.Game) *yard {
	y := &yard{block: make([]bool, yw*yh), solid: make([]bool, yw*yh), ways: map[int][]int32{}}
	raw, err := os.ReadFile("../../../assets/world/ch2.json")
	if err == nil {
		err = json.Unmarshal(raw, y)
	}
	if err != nil || len(y.Walls) == 0 {
		t.Fatal("no walls: ", err)
	}
	const r = 0.31 // of a hero
	for c := range y.block {
		x, z := yAt(c)
		for i := range y.Walls {
			w := &y.Walls[i] // none of them is turned
			if w.Y0 < floorY+1.75 && w.Y1 > floorY+0.45 && x > w.X-w.Hx-r && x < w.X+w.Hx+r && z > w.Z-w.Hz-r && z < w.Z+w.Hz+r {
				y.block[c] = true
				y.solid[c] = y.solid[c] || x > w.X-w.Hx-0.1 && x < w.X+w.Hx+0.1 && z > w.Z-w.Hz-0.1 && z < w.Z+w.Hz+0.1
			}
		}
		if x > -1.9 && x < 1.9 && z < 152 || z > 200.2 || !g.Walkable(x, z) {
			y.block[c] = true
		}
	}
	for i := range g.Objects {
		o := &g.Objects[i]
		if o.R == 0 {
			continue
		}
		n := int((o.R+r)*4) + 1
		for dz := -n; dz <= n; dz++ {
			for dx := -n; dx <= n; dx++ {
				if c := yCell(o.X+float32(dx)/4, o.Z+float32(dz)/4); c >= 0 {
					if x, z := yAt(c); hyp(x-o.X, z-o.Z) < o.R+r {
						y.block[c] = true
					}
				}
			}
		}
	}
	return y
}

// ray is how far a look goes from one place in space through another before it meets a box.
func (y *yard) ray(x, h, z, tx, th, tz, most float32) (float32, int) {
	dx, dh, dz := tx-x, th-h, tz-z
	l := float32(math.Sqrt(float64(dx*dx + dh*dh + dz*dz)))
	d := [3]float32{dx / l, dh / l, dz / l}
	o := [3]float32{x, h, z}
	hit := -1
	for i := range y.Walls {
		w := &y.Walls[i]
		lo := [3]float32{w.X - w.Hx, w.Y0, w.Z - w.Hz}
		hi := [3]float32{w.X + w.Hx, w.Y1, w.Z + w.Hz}
		a, b := float32(0), most
		for k := range 3 {
			if d[k] > -1e-6 && d[k] < 1e-6 {
				if o[k] < lo[k] || o[k] > hi[k] {
					b = -1
				}
				continue
			}
			p, q := (lo[k]-o[k])/d[k], (hi[k]-o[k])/d[k]
			a, b = max(a, min(p, q)), min(b, max(p, q))
		}
		if a <= b && a < most {
			most, hit = a, i
		}
	}
	return most, hit
}

// near is the free cell closest to a place.
func (y *yard) near(x, z float32) int {
	best, bd := -1, float32(1e9)
	for dz := -10; dz <= 10; dz++ {
		for dx := -10; dx <= 10; dx++ {
			if c := yCell(x+float32(dx)/4, z+float32(dz)/4); c >= 0 && !y.block[c] {
				px, pz := yAt(c)
				if l := hyp(px-x, pz-z); l < bd {
					best, bd = c, l
				}
			}
		}
	}
	return best
}

func (y *yard) way(goal int) []int32 {
	if w := y.ways[goal]; w != nil {
		return w
	}
	if len(y.ways) > 60 {
		clear(y.ways)
	}
	w := make([]int32, yw*yh)
	for i := range w {
		w[i] = math.MaxInt32
	}
	w[goal] = 0
	ring := make([][]int32, 8)
	ring[0] = append(ring[0], int32(goal))
	for d, left := 0, 1; left > 0; d++ {
		q := ring[d%8]
		ring[d%8] = nil
		for _, c := range q {
			left--
			if int(w[c]) != d {
				continue
			}
			for _, s := range [...][3]int{{1, 0, 5}, {-1, 0, 5}, {0, 1, 5}, {0, -1, 5}, {1, 1, 7}, {1, -1, 7}, {-1, 1, 7}, {-1, -1, 7}} {
				cx, cz := int(c)%yw+s[0], int(c)/yw+s[1]
				if cx < 0 || cz < 0 || cx >= yw || cz >= yh {
					continue
				}
				n := cz*yw + cx
				if y.block[n] || s[2] == 7 && (y.block[int(c)+s[0]] || y.block[int(c)+s[1]*yw]) {
					continue
				}
				if v := int32(d + s[2]); v < w[n] {
					w[n] = v
					ring[int(v)%8] = append(ring[int(v)%8], int32(n))
					left++
				}
			}
		}
	}
	y.ways[goal] = w
	return w
}

// walker plays chapter 2 on its feet: on the ground of the yard it goes only where a client can.
type walker struct {
	*bot
	y       *yard
	trusts  bool // goes after the friend it sees
	bad     string
	brought bool
	near    bool // goes back out to the friend when somebody comes at them
	stood   float32
	asked   float64
	mx, mz  float32
}

// slide is what a client does with a step into a wall: in a fight the bot steps straight on.
func (w *walker) slide(x, z float32) {
	p := w.p
	in := func(x, z float32) bool {
		at := yCell(x, z)
		return at >= 0 && w.y.solid[at]
	}
	if !in(p.X, p.Z) || in(x, z) {
		return
	}
	switch {
	case !in(p.X, z):
		x = p.X
	case !in(x, p.Z):
		z = p.Z
	}
	w.g.Walk(p, 0, x, p.Y, z, p.Yaw)
}

// goTo walks to a place in the yard or in the train; true when there.
func (w *walker) goTo(frame uint8, x, z, near float32, run bool) bool {
	p := w.p
	if p.Frame != 0 || w.g.Train.S > 202 {
		return w.step(frame, x, z, near, run)
	}
	if frame == 0 && hyp(x-p.X, z-p.Z) <= near {
		return true
	}
	tx, tz := x, z
	if frame != 0 { // to the step of that car
		// The same step that bot.step takes, or the two lead it to and fro between two of them.
		bd, d := float32(1e9), float32(1e9)
		wx, _, wz := w.g.WorldOf(frame, x, 1, z)
		for i := range w.r.entries {
			n := &w.r.entries[i]
			if n.win != nil || n.frame != frame {
				continue
			}
			ex, _, ez := w.g.WorldOf(n.frame, n.x, n.y, n.z)
			if l := hyp(ex-p.WX, ez-p.WZ); l+hyp(ex-wx, ez-wz) < bd {
				bd, d, tx, tz = l+hyp(ex-wx, ez-wz), l, ex, ez
			}
		}
		if d < 1.2 {
			// A cached route to a nearby goal can lead back to the middle
			// of the last cell, outside boarding range. Walk the last half
			// metre towards the step itself, with normal collision checks.
			if w.combat != nil && d >= 0.7 {
				speed := min(w.r.d.Hero.Walk, p.SpeedK*game.RunSpeed)
				dx, dz := tx-p.X, tz-p.Z
				k := speed / game.Rate / d
				nx, ny, nz := w.g.PreviewStep(p.Entity, dx*k, dz*k)
				if hyp(tx-nx, tz-nz) < d && hyp(nx-p.X, nz-p.Z) <= speed/game.Rate+0.001 {
					w.g.Walk(p, 0, nx, ny, nz, float32(math.Atan2(float64(dx), float64(dz))))
					return false
				}
			}
			return w.step(frame, x, z, near, run)
		}
	}
	goal, at := w.y.near(tx, tz), w.y.near(p.X, p.Z)
	if goal < 0 || at < 0 {
		w.bad = fmt.Sprintf("no ground at %.1f %.1f or %.1f %.1f", tx, tz, p.X, p.Z)
		return false
	}
	f := w.y.way(goal)
	if f[at] == math.MaxInt32 {
		w.bad = fmt.Sprintf("no way from %.1f %.1f to %.1f %.1f", p.X, p.Z, tx, tz)
		return false
	}
	c := at
	for range 3 {
		for _, s := range [...]int{1, -1, yw, -yw, yw + 1, yw - 1, -yw + 1, -yw - 1} {
			if n := c + s; n >= 0 && n < len(f) && f[n] < f[c] && (s == 1 || s == -1 || s == yw || s == -yw || !w.y.block[c+s%yw] && !w.y.block[c+s/yw*yw]) {
				c = n
				break
			}
		}
	}
	gx, gz := yAt(c)
	if f[at] <= 10 && w.y.block[max(0, yCell(tx, tz))] == false {
		gx, gz = tx, tz
	}
	speed := w.r.d.Hero.Walk
	if run && !hero(p).Tired {
		speed = w.r.d.Hero.Run
	}
	d, l := speed/game.Rate, hyp(gx-p.X, gz-p.Z)
	if l < 0.02 {
		return f[at] <= 10 && frame == 0
	}
	k := min(1, d/l)
	w.g.Walk(p, 0, p.X+(gx-p.X)*k, p.Y, p.Z+(gz-p.Z)*k, float32(math.Atan2(float64(gx-p.X), float64(gz-p.Z))))
	return false
}

func (w *walker) toPoint(name string, near float32) bool {
	q, _ := w.g.Point(name)
	return w.goTo(0, q.X, q.Z, near, false)
}

// fetch goes for a thing that lies somewhere.
func (w *walker) fetch(item uint16) bool {
	for _, e := range w.r.items {
		if e.Type == item {
			x := e.X
			if e.Frame != 0 {
				x *= 0.3
			}
			if w.goTo(e.Frame, x, e.Z, 0.8, false) {
				w.useIt(e)
			}
			return true
		}
	}
	return false
}

func (w *walker) dig(gives uint16) bool {
	g, p, r := w.g, w.p, w.r
	best, bd := -1, float32(1e9)
	q, _ := g.Point("iron")
	g.NearObjects(q.X, q.Z, 7, func(i int, o *game.Object) bool {
		if d := r.kinds[o.Type]; o.State == 0 && d != nil && g.Map.ObjectTypes[o.Type] == "scrap" {
			if l := hyp(o.X-p.WX, o.Z-p.WZ); l < bd {
				best, bd = i, l
			}
		}
		return true
	})
	if best < 0 {
		return false
	}
	o := &g.Objects[best]
	if w.goTo(0, o.X, o.Z, o.R+0.9, false) {
		r.look(p.Entity, o.X, o.Z)
		if hero(p).cool <= 0 {
			w.do(proto.Act{Do: proto.DoWork, Has: proto.ActHasObj, Obj: uint16(best)})
		}
	}
	return true
}

func (w *walker) think() {
	g, r, p := w.g, w.r, w.p
	h := hero(p)
	if h.Down > 0 || !p.Online {
		return
	}
	c := r.play.(*ch2)
	x, z := p.X, p.Z
	if m := r.mate(p); m != nil && hero(m).Down > 0 && (w.foe == nil || between(p.Entity, w.foe) > 3) {
		if w.goTo(m.Frame, m.X, m.Z, 1.2, true) && !h.hands.on {
			w.do(proto.Act{Do: proto.DoRevive, Has: proto.ActHasId, Id: m.ID})
		}
		return
	}
	if w.fight() {
		if at := yCell(p.X, p.Z); p.Frame == 0 && (at >= 0 && w.y.block[at]) { // not through a wall
			g.Walk(p, 0, x, p.Y, z, p.Yaw)
		}
		return
	}
	if m := r.mate(p); w.near && m != nil && !m.Bot && m.Online && m.Frame == 0 && r.s.Phase == proto.PhaseStop {
		close := false // somebody comes at the friend
		for _, e := range r.mons {
			if w.combat != nil {
				close = close || e.Frame == 0 && rosterFoe(w.bot, e) && between(m.Entity, e) < 9
			} else {
				close = close || mon(e).Mode == modeCome && e.Frame == 0 && between(m.Entity, e) < 9
			}
		}
		if !close {
			w.stood = 0
		} else if w.stood < 30 {
			if w.stood += 1.0 / game.Rate; between(p.Entity, m.Entity) > 2.5 {
				if w.g.Now > w.asked { // a new way for every step of theirs would be a map a tick
					w.asked, w.mx, w.mz = w.g.Now+1, m.X, m.Z
				}
				w.goTo(0, w.mx, w.mz, 1.5, true)
				return
			} else if p.Hero == 0 && r.questDone("winch") {
				return // stands by until it is over
			}
		}
	}
	first := p.Hero == 0 || r.mate(p) == nil
	eng := &r.s.Engine
	if m := c.mavka; m != nil && m.show == showLure && m.calls == p && w.trusts {
		if d := between(p.Entity, m.e); d > 4 {
			w.goTo(0, m.e.X, m.e.Z, 3.9, false)
		}
		r.look(p.Entity, m.e.WX, m.e.WZ)
		return
	}
	switch q, st := r.current(); {
	case q == nil:
	case q.ID == "gate":
		if first {
			w.fetch(c.broken)
		} else {
			w.toPoint("canteen_in", 1.5)
		}
	case q.ID == "iron":
		if first {
			if !w.brought && !w.toPoint("canteen_out", 0.8) { // the way through the canteen
				return
			}
			w.brought = true
			w.weapon()
			w.dig(c.iron)
		} else {
			w.cut2()
		}
	case q.ID == "crank":
		switch {
		case count(p.Self.Slots, c.broken) > 0:
			for _, e := range r.fix[3] {
				if r.d.types[e.Type] == "workbench" && w.goTo(3, e.X*0.4, e.Z, 0.5, false) {
					w.useIt(e)
				}
			}
		case r.owned(c.broken) == 0:
			w.fetch(c.broken)
		default:
			w.cut2()
		}
	case q.ID == "winch":
		if r.owned(c.crank) == 0 && !c.s.Fitted {
			w.fetch(c.crank)
			return
		}
		if !c.s.Fitted && count(p.Self.Slots, c.crank) == 0 {
			w.toPoint("shed_in", 2)
			return
		}
		side := 1.1 - 2.2*float32(p.Hero&1)
		if !h.hands.on && w.goTo(0, c.winch.X+0.2, c.winch.Z-1.2+side*0.3, 0.5, false) {
			w.useIt(c.winch)
		}
	case q.ID == "steam", q.ID == "depart" && st.Step == 0 && eng.Pressure < 60 && (first || !eng.Hand):
		switch {
		case p.Frame == 0 && count(p.Self.Slots, r.d.wood) < 8 && w.fuel()+r.have(r.d.wood) < 12:
			w.cut2()
		case first:
			if count(p.Self.Slots, r.d.wood)+w.fuel() == 0 {
				w.cut2()
			} else {
				w.fire(65)
			}
		case count(p.Self.Slots, r.d.wood) > 0:
			if w.goTo(1, 0, -2.4, 0.5, false) {
				w.fillBox()
			}
		default:
			w.cut2()
		}
	case q.ID == "depart" && st.Step == 0:
		if (!first || r.mate(p) == nil) && w.goTo(3, 0, -4.8, 0.5, false) && eng.Hand {
			w.useIt(r.gauges.hand)
		}
	default:
		if !first {
			w.goTo(2, 0, 2, 1, true)
			return
		}
		if p.Frame != 1 {
			w.goTo(1, 0.3, -1.8, 0.4, true)
			return
		}
		if eng.Throttle == 0 && r.aboard() && eng.Pressure > r.d.train.Boiler.DepartAt+3 && !eng.Hand {
			if w.step(1, 0.3, -1.8, 0.4, false) {
				w.useIt(r.gauges.throttle)
			}
			return
		}
		w.fire(60)
	}
}

func (w *walker) fire(want float32) {
	if w.p.Frame != 1 {
		w.goTo(1, 0, -1.7, 0.4, false)
		return
	}
	if w.fuel() == 0 && w.g.Train.V < 0.1 {
		w.cut2()
		return
	}
	w.short = false
	if w.fuel() > 0 {
		w.stoke(want)
	}
}

// cut2: trees and logs on this side of the walls.
func (w *walker) cut2() {
	g, r, p := w.g, w.r, w.p
	if g.Train.S > 202 {
		w.cut()
		return
	}
	if w.target < 0 || g.Objects[w.target].State != 0 {
		w.target = -1
		best := float32(1e9)
		g.NearObjects(0, 145, 50, func(i int, o *game.Object) bool {
			d := r.kinds[o.Type]
			at := yCell(o.X, o.Z)
			if o.State != 0 || d == nil || d.gives != r.d.wood || at < 0 {
				return true
			}
			if l := hyp(o.X-p.WX, o.Z-p.WZ) + w.rnd.Float32()*8; l < best {
				if n := w.y.near(o.X, o.Z); n >= 0 {
					if nx, nz := yAt(n); hyp(nx-o.X, nz-o.Z) < o.R+1 {
						w.target, best = i, l
					}
				}
			}
			return true
		})
		if w.target < 0 {
			return
		}
	}
	w.weapon()
	o := &g.Objects[w.target]
	if w.goTo(0, o.X, o.Z, o.R+1, false) {
		r.look(p.Entity, o.X, o.Z)
		if hero(p).cool <= 0 {
			w.do(proto.Act{Do: proto.DoWork, Has: proto.ActHasObj, Obj: uint16(w.target)})
		}
	}
}

type pair2 struct {
	*pair
	w    []*walker
	y    *yard
	late float64 // they sit in the car until then
}

func newCh2(t testing.TB, seed int64, heroes int, save string) *pair2 {
	c := &pair2{pair: newPair(t, seed, heroes, 0.6, save)}
	if c.g.World.Chapter != 2 {
		c.g.Travel(2)
		if err := c.g.Advance(); err != nil {
			t.Fatal(err)
		}
	}
	c.y = loadYard(t, c.g)
	for i, b := range c.bots {
		b.target, b.p.Loading = -1, false // a client says so itself
		c.w = append(c.w, &walker{bot: b, y: c.y, trusts: (seed+int64(i))%2 == 0})
	}
	return c
}

func (c *pair2) play(t testing.TB, sec float64) bool {
	return c.run(t, sec, c.turns(t))
}

func (c *pair2) turns(t testing.TB) func(int, *bot) {
	return func(i int, _ *bot) {
		w := c.w[i]
		if c.g.Now < c.late {
			return
		}
		w.from()
		f, x, z := w.p.Frame, w.p.X, w.p.Z
		w.think()
		if f == 0 && w.p.Frame == 0 {
			w.slide(x, z)
		}
		if at := yCell(w.p.X, w.p.Z); w.p.Frame == 0 && at >= 0 && w.y.solid[at] {
			t.Fatalf("%s is in a wall at %.2f %.2f, %.0f s", w.p.Name, w.p.X, w.p.Z, w.g.Now)
		}
	}
}

func (c *pair2) report(t testing.TB) string {
	s := c.where()
	for _, w := range c.w {
		s += fmt.Sprintf("\n%s: target %d, short %v, %s", w.p.Name, w.target, w.short, w.bad)
	}
	return s + "\n" + c.tail(40)
}

func (c *pair2) stages() (s string) {
	for _, l := range c.log {
		var at float64
		var what string
		if _, err := fmt.Sscanf(l, "%f %s", &at, &what); err == nil {
			switch what {
			case "mavka:glimpse", "mavka:lure", "mavka:niche", "ev:stub", "ev:iron", "ev:crank", "ev:fitted", "ev:gate", "ev:lured", "ev:caught", "ev:glimpse", "done:steam", "depart", "restart", "over", "done:ride":
				s += fmt.Sprintf(" %s %.0f", what, at)
			}
		}
	}
	return
}

func TestCh2Pair(t *testing.T)  { ch2Many(t, 2) }
func TestCh2Alone(t *testing.T) { ch2Many(t, 1) }
func ch2Many(t *testing.T, heroes int) {
	for k := range *ch2Seeds {
		seed := int64(*ch2From + k)
		t.Run(fmt.Sprint(seed), func(t *testing.T) {
			t.Parallel()
			c := newCh2(t, seed, heroes, "")
			if !c.play(t, 40*60) {
				t.Fatal(c.report(t))
			}
			t.Logf("%.1f min:%s", c.g.Now/60, c.stages())
		})
	}
}

// The places the yard was built for: from there one sees her back, and through it the number on
// the timber or the winch. Eyes at 1.62 m, as the client has them.
func TestMavkaSight(t *testing.T) {
	g, _ := ch2Game(t)
	y := loadYard(t, g)
	for _, s := range []struct {
		peek, her string
		yaw       float32
		tx, tz    float32 // what is seen through her
		near      float32
	}{
		{"peek0", "glimpse2", float32(math.NaN()), 26, 185.5, 0.6},
		{"peek1", "lure2", float32(math.NaN()), 27.31, 192, 0.6},
		{"peek2", "niche", float32(math.NaN()), 4.5, 199, 1.2},
	} {
		eye, _ := g.Point(s.peek)
		m, ok := g.Point(s.her)
		if !ok || y.block[yCell(eye.X, eye.Z)] || y.block[yCell(m.X, m.Z)] {
			t.Errorf("%s, %s: nobody can stand there", s.peek, s.her)
			continue
		}
		e := &game.Entity{}
		e.WX, e.WZ, e.Yaw = m.X, m.Z, m.Yaw
		if !behind(e, eye.X, eye.Z) {
			t.Errorf("%s does not look at the back of %s", s.peek, s.her)
		}
		h, chest := float32(floorY+eyes), float32(floorY+1.3)
		full := hyp(m.X-eye.X, m.Z-eye.Z)
		if d, w := y.ray(eye.X, h, eye.Z, m.X, chest, m.Z, 200); d < full-0.05 {
			t.Errorf("%s: the look at %s ends after %.1f of %.1f m at %+v", s.peek, s.her, d, full, y.Walls[w])
		}
		// On through her, at the height of the eyes.
		dx, dz := (m.X-eye.X)/full, (m.Z-eye.Z)/full
		along := (s.tx-eye.X)*dx + (s.tz-eye.Z)*dz
		off := hyp(eye.X+dx*along-s.tx, eye.Z+dz*along-s.tz)
		d, _ := y.ray(eye.X, h, eye.Z, eye.X+dx, h-0.02, eye.Z+dz, 200)
		if off > s.near || d < along-0.7 {
			t.Errorf("%s through %s: %.2f m aside of what must be seen, the look goes %.1f m, it is %.1f m away", s.peek, s.her, off, d, along)
		}
		t.Logf("%s -> %s %.1f m, behind her at %.1f m, %.2f m aside", s.peek, s.her, full, along, off)
	}
}

func ch2Game(t testing.TB) (*game.Game, *Rules) {
	g, r := newGame(t, 3)
	g.Travel(2)
	if err := g.Advance(); err != nil {
		t.Fatal(err)
	}
	return g, r
}

func TestMavka(t *testing.T) {
	g, r := ch2Game(t)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	c := r.play.(*ch2)
	at := func(p *game.Player, name string) {
		q, ok := g.Point(name)
		if !ok {
			t.Fatal(name)
		}
		g.Put(p, 0, q.X, 0, q.Z)
	}
	hp := func() float32 { return hero(a).HP + hero(b).HP }
	until := func(sec float64, f func() bool) bool {
		for end := g.Now + sec; g.Now < end; {
			if f() {
				return true
			}
			hero(a).Food, hero(b).Food, hero(a).Warmth, hero(b).Warmth = 100, 100, 100, 100
			tick(t, g, 0.05)
		}
		return f()
	}
	here := func() bool { return c.mavka != nil }
	gone := func() bool { return c.mavka == nil }
	full := hp()

	// 1. By the canteen: a friend from the front, and the corner shows the back by itself.
	at(a, "canteen_out")
	a.Yaw = 1
	if !until(5, here) || c.mavka.calls != a || c.mavka.e.Value != uint16(b.Hero) {
		t.Fatal("she does not come to the canteen")
	}
	front, back := false, false
	if !until(40, func() bool {
		if m := c.mavka; m != nil {
			front = front || r.turn(m.e, a.WX, a.WZ) < 0.3
			back = back || behind(m.e, a.WX, a.WZ) && between(m.e, a.Entity) < backSight
		}
		return gone()
	}) || !front || !back || !r.s.Fired["ev:glimpse"] {
		t.Fatalf("the first show: front %v, back %v", front, back)
	}

	// 2. Between the stacks. The one she calls sees only the face, the friend at the gap the back.
	put(a.Self.Slots, c.iron, 1, 9)
	at(a, "shed_out")
	at(b, "shed_in")
	a.Yaw = 0
	b.Yaw = math.Pi
	if !until(6, here) || c.mavka.show != showLure || c.mavka.calls != a {
		t.Fatal("she does not call from the stacks")
	}
	if !until(20, func() bool { return c.mavka == nil || c.mavka.leg >= 1 && c.mavka.t > 0.2 }) || gone() {
		t.Fatal("she does not come up to the stacks")
	}
	if behind(c.mavka.e, a.WX, a.WZ) {
		t.Fatal("she turns her back to the one she calls")
	}
	g.Put(a, 0, c.mavka.e.X-3, 0, c.mavka.e.Z) // comes after her
	at(b, "peek1")
	if !until(20, func() bool {
		if m := c.mavka; m != nil {
			r.look(b.Entity, m.e.WX, m.e.WZ)
			if behind(m.e, a.WX, a.WZ) && m.gone == 0 {
				t.Fatal("the one she calls sees her back")
			}
		}
		return gone()
	}) || !r.s.Fired["ev:caught"] {
		t.Fatalf("the back is not seen from the gap: %v", r.s.Fired)
	}
	if c.s.Guests != 0 {
		t.Fatal("nobody must come when she is found out")
	}

	// 3. The handle is ready: she stands with her back to the wall and only the window shows it.
	at(a, "stub")
	at(b, "stub")
	c.s.Made, c.s.Kept = true, false
	at(a, "canteen_out")
	if !until(6, here) || c.mavka.show != showNiche {
		t.Fatal("she is not in the booth")
	}
	q, _ := g.Point("niche")
	if hyp(c.mavka.e.X-q.X, c.mavka.e.Z-q.Z) > 0.1 || 13.5-q.X > 1.5 {
		t.Fatal("her back is not at the wall")
	}
	at(a, "winch")
	r.look(a.Entity, q.X, q.Z)
	if until(3, gone) || behind(c.mavka.e, a.WX, a.WZ) {
		t.Fatal("the back is seen from the door")
	}
	at(b, "peek2")
	r.look(b.Entity, q.X, q.Z)
	if !until(3, gone) {
		t.Fatal("the back is not seen through the window")
	}
	if hp() < full {
		t.Fatalf("she did harm: %.1f of %.1f", hp(), full)
	}
	for _, m := range r.mons {
		if r.d.types[m.Type] == "mavka" {
			t.Fatal("the common rules lead her")
		}
	}
}

// Whoever goes after her to the end loses time: two come, and not from behind.
func TestMavkaLures(t *testing.T) {
	g, r := ch2Game(t)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	c := r.play.(*ch2)
	c.s.Kept = true
	q, _ := g.Point("shed_out")
	g.Put(a, 0, q.X, 0, q.Z)
	a.Yaw = math.Pi
	hp := hero(a).HP
	n := 0
	for g.Now < 120 && !r.s.Fired["ev:lured"] {
		if m := c.mavka; m != nil && m.leg > 1 && between(m.e, a.Entity) > 3.5 {
			k := 3 / between(m.e, a.Entity) / game.Rate
			g.Put(a, 0, a.X+(m.e.X-a.X)*k, 0, a.Z+(m.e.Z-a.Z)*k)
		}
		if m := c.mavka; m != nil {
			r.look(a.Entity, m.e.WX, m.e.WZ)
		}
		tick(t, g, 0.05)
	}
	if !r.s.Fired["ev:lured"] || hero(a).HP < hp-3 {
		t.Fatalf("not lured: %v, hp %.0f of %.0f", r.s.Fired, hero(a).HP, hp)
	}
	seen := map[*game.Entity]bool{}
	for _, m := range r.mons {
		seen[m] = true
	}
	for end := g.Now + 60; g.Now < end && c.s.Guests > 0; {
		tick(t, g, 0.05)
		for _, m := range r.mons {
			if !seen[m] && mon(m).Mode == modeCome {
				seen[m] = true
				n++
				if d := between(m, a.Entity); d < 17 || d < 45 && r.turn(a.Entity, m.WX, m.WZ) > 1.6 {
					t.Errorf("one begins %.0f m away behind the back", d)
				}
			}
		}
	}
	if n != 2 || c.s.Guests != 0 {
		t.Fatalf("%d came, %d still wait", n, c.s.Guests)
	}
	_ = b
}

// She is nobody without a friend to be, and a save in the middle does not keep her.
func TestMavkaLeaves(t *testing.T) {
	file := filepath.Join(t.TempDir(), "save.json")
	c := newCh2(t, 4, 2, file)
	s := c.r.play.(*ch2)
	a, b := c.w[0].p, c.w[1].p
	s.s.Kept, s.s.Shown = true, 1<<showGlimpse
	q, _ := c.g.Point("shed_out")
	c.g.Put(a, 0, q.X, 0, q.Z)
	a.Yaw = math.Pi
	for c.g.Now < 10 && s.mavka == nil {
		tick(t, c.g, 0.05)
	}
	if s.mavka == nil {
		t.Fatal("she does not come")
	}
	raw, err := c.g.Snapshot()
	if err == nil {
		err = os.WriteFile(file, raw, 0o600)
	}
	if err != nil {
		t.Fatal(err)
	}
	c.g.Quit(b)
	tick(t, c.g, 0.2)
	if s.mavka != nil {
		t.Fatal("she stays when the friend is gone")
	}
	d := newCh2(t, 4, 2, file)
	n := 0
	d.g.Each(proto.KindMonster, func(e *game.Entity) {
		if d.r.d.types[e.Type] == "mavka" {
			n++
		}
	})
	if n != 0 || !d.r.s.Ch2.Kept || d.r.s.Ch2.Shown&(1<<showLure) == 0 {
		t.Fatalf("after the save: %d of her, %+v", n, d.r.s.Ch2)
	}
}

// The handle cannot be lost, the winch keeps what is done, two are faster than one.
func TestCrank(t *testing.T) {
	g, r := ch2Game(t)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	c := r.play.(*ch2)
	c.s.Shown = 255
	drop := func(p *game.Player, it uint16) { // into the dark for good
		if !take(p.Self.Slots, it, 1) {
			t.Fatal("does not have it")
		}
	}
	lies := func(it uint16) (n int) {
		for _, e := range r.items {
			if e.Type == it {
				n++
			}
		}
		return
	}
	tick(t, g, 1)
	if lies(c.broken) != 1 {
		t.Fatalf("%d broken handles under the winch", lies(c.broken))
	}
	pick := func(p *game.Player, it uint16) {
		for _, e := range r.items {
			if e.Type == it {
				x := e.X
				if e.Frame != 0 {
					x *= 0.5
				}
				g.Put(p, e.Frame, x, e.Y, e.Z)
				g.Do(p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
				tick(t, g, 1)
				return
			}
		}
		t.Fatal("it lies nowhere")
	}
	pick(a, c.broken)
	if !r.s.Fired["ev:stub"] {
		t.Fatal("not picked up")
	}
	drop(a, c.broken)
	tick(t, g, 2)
	pick(a, c.broken)
	var bench *game.Entity
	for _, e := range r.fix[3] {
		if r.d.types[e.Type] == "workbench" {
			bench = e
		}
	}
	use(g, a, bench)
	if c.s.Made {
		t.Fatal("mended without iron")
	}
	put(b.Self.Slots, c.iron, 1, 9)
	tick(t, g, 1)
	if !c.s.Kept || count(b.Self.Slots, c.iron) != 0 {
		t.Fatal("the iron is not kept")
	}
	use(g, a, bench)
	if !c.s.Made || count(a.Self.Slots, c.crank) != 1 {
		t.Fatal("not mended")
	}
	drop(a, c.crank)
	tick(t, g, 2)
	pick(a, c.crank)
	if lies(c.broken)+lies(c.crank) != 0 {
		t.Fatal("there are too many of them")
	}
	if w := r.wall(); w > 151 {
		t.Fatalf("the train may go to %.0f before the gate is open", w)
	}
	turn := func(p *game.Player, dx float32) {
		g.Put(p, 0, c.winch.X+dx, 0, c.winch.Z-0.8)
		g.Do(p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: c.winch.ID})
	}
	turn(a, 0)
	tick(t, g, 5)
	one := c.s.Turn
	hero(a).hands = hands{} // a blow
	tick(t, g, 2)
	if one < 0.2 || c.s.Turn != one {
		t.Fatalf("the ratchet: %.2f, then %.2f", one, c.s.Turn)
	}
	raw, err := g.Snapshot()
	file := filepath.Join(t.TempDir(), "save.json")
	if err == nil {
		err = os.WriteFile(file, raw, 0o600)
	}
	if err != nil {
		t.Fatal(err)
	}
	r2 := New()
	g2, err := game.New(os.DirFS("../../.."), r2, 1, file)
	if err != nil {
		t.Fatal(err)
	}
	if c2 := r2.play.(*ch2); g2.World.Chapter != 2 || c2.winch == nil || c2.gate == nil || !c2.gate.Solid || c2.s.Turn != one || !c2.s.Fitted || c2.winch.State>>8 != uint16(one*100) {
		t.Fatalf("after a save: winch %v, gate %v, %+v", c2.winch, c2.gate, c2.s)
	}
	turn(a, 0)
	turn(b, 0.5)
	tick(t, g, 5)
	if two := c.s.Turn - one; two < one*1.4 {
		t.Fatalf("two turn %.2f, one %.2f", two, one)
	}
	r.restart()
	tick(t, g, 1)
	if c.s.Turn < one || !c.s.Fitted {
		t.Fatal("lost in a defeat")
	}
	g.Quit(b)
	turn(a, 0)
	tick(t, g, 20)
	if !c.s.Open || c.gate.Solid || r.wall() < 2000 || !r.s.Fired["ev:gate"] {
		t.Fatalf("the gate is shut: %+v", c.s)
	}
}

// The friend may go at any moment, the server too.
func TestCh2Broken(t *testing.T) {
	for _, k := range []string{"gone", "saves"} {
		t.Run(k, func(t *testing.T) {
			t.Parallel()
			file := filepath.Join(t.TempDir(), "save.json")
			c := newCh2(t, 6, 2, file)
			if k == "gone" {
				c.play(t, 100)
				c.g.Quit(c.w[1].p)
				if !c.play(t, 40*60) {
					t.Fatal(c.report(t))
				}
				return
			}
			for c.g.Now < 40*60 && !c.play(t, 61) {
				raw, err := c.g.Snapshot()
				if err == nil {
					err = os.WriteFile(file, raw, 0o600)
				}
				if err != nil {
					t.Fatal(err)
				}
				c = newCh2(t, 6, 2, file)
			}
			if !c.r.s.Done {
				t.Fatal(c.report(t))
			}
		})
	}
}

// The friend the server plays gets somebody through who only stands there: the steps of the yard
// are its own, on board they have to go themselves.
func TestCh2Mate(t *testing.T) {
	g, r := ch2Game(t)
	r.Mate = true
	a := g.Enter("a", 0)
	c := r.play.(*ch2)
	for g.Now < 40*60 && !c.s.Open {
		hero(a).HP, hero(a).Food, hero(a).Warmth = 100, 100, 100
		tick(t, g, 1)
	}
	if !c.s.Open {
		q, st := r.current()
		t.Fatalf("%.0f s, quest %s.%d, %+v", g.Now, q.ID, st.Step, c.s)
	}
	t.Logf("the gate is open after %.0f s", g.Now)
}

// The yard with her in it: must stay within what BenchmarkTick gives to chapter 1.
func BenchmarkCh2Tick(b *testing.B) {
	g, r := ch2Game(b)
	a, m := g.Enter("a", 0), g.Enter("b", 1)
	c := r.play.(*ch2)
	q, _ := g.Point("shed_out")
	b.ReportAllocs()
	for b.Loop() {
		if c.mavka == nil {
			c.s.Kept, c.s.Shown, c.s.Guests = true, 0, 0
		}
		g.Put(a, 0, q.X, 0, q.Z)
		a.Yaw = math.Pi
		hero(a).HP, hero(m).HP = 1e6, 1e6
		if err := g.Advance(); err != nil {
			b.Fatal(err)
		}
	}
}

// Whoever sat too long goes out into the siege, and still gets away.
func TestCh2Late(t *testing.T) {
	for _, k := range []string{"pair", "alone", "gone"} {
		for n := range *ch2Seeds {
			seed := int64(*ch2From + n)
			t.Run(fmt.Sprint(k, seed), func(t *testing.T) {
				t.Parallel()
				heroes := 2
				if k == "alone" {
					heroes = 1
				}
				c := newCh2(t, seed, heroes, "")
				c.late = 500
				if k == "gone" {
					c.play(t, 560)
					c.g.Quit(c.w[1].p)
				}
				if !c.play(t, 45*60) {
					t.Fatal(c.stages() + "\n" + c.report(t))
				}
				t.Logf("%s %.1f min:%s", k, c.g.Now/60, c.stages())
			})
		}
	}
}

// Her back does not count through a wall, a blow does nothing to her, and the helper of a lonely
// player neither finds her out nor is called.
func TestMavkaNot(t *testing.T) {
	g, r := ch2Game(t)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	c := r.play.(*ch2)
	c.s.Made, c.s.Shown = true, 1<<showGlimpse|1<<showLure
	q, _ := g.Point("canteen_out")
	g.Put(a, 0, q.X, 0, q.Z)
	for end := g.Now + 6; g.Now < end && c.mavka == nil; {
		tick(t, g, 0.05)
	}
	if c.mavka == nil || c.mavka.show != showNiche {
		t.Fatal("she is not in the booth")
	}
	her := c.mavka.e
	for _, at := range [][2]float32{{18, 198.6}, {16, 199}, {22, 198}, {30, 197.5}} { // behind her, the wall between
		g.Put(b, 0, at[0], 0, at[1])
		if !behind(her, at[0], at[1]) {
			t.Errorf("%v is not behind her", at)
		}
		for range 40 {
			r.look(b.Entity, her.WX, her.WZ)
			tick(t, g, 0.05)
		}
		if c.mavka == nil {
			t.Fatalf("her back is seen through the wall from %v", at)
		}
	}
	g.Put(b, 0, her.X-1.9, 0, her.Z)
	put(b.Self.Slots, r.d.axe, 1, 1)
	b.Self.Held = r.d.axe
	r.look(b.Entity, her.WX, her.WZ)
	hp := hero(a).HP + hero(b).HP
	for range 5 {
		g.Do(b, &proto.Act{Do: proto.DoAttack, Has: proto.ActHasId, Id: her.ID})
		tick(t, g, 1)
	}
	if c.mavka == nil || !her.Alive() || her.HP != 1 || hero(a).HP+hero(b).HP < hp-1 {
		t.Fatalf("a blow: she is %v, hp %.0f of %.0f", c.mavka, hero(a).HP+hero(b).HP, hp)
	}
	b.Bot = true
	w, _ := g.Point("peek2")
	g.Put(b, 0, w.X, 0, w.Z)
	for range 40 {
		r.look(b.Entity, her.WX, her.WZ)
		tick(t, g, 0.05)
	}
	if c.mavka == nil {
		t.Fatal("the helper found her out")
	}
	b.Bot = false
	for range 40 {
		r.look(b.Entity, her.WX, her.WZ)
		tick(t, g, 0.05)
	}
	if c.mavka != nil {
		t.Fatal("not seen through the window")
	}
}

// ready is the repository with chapter 2 a draft or not, whatever its file says today.
type ready struct {
	fs.FS
	draft bool
}

func (f ready) Open(name string) (fs.File, error) {
	if name != "data/chapters/ch2.json" {
		return f.FS.Open(name)
	}
	raw, err := fs.ReadFile(f.FS, name)
	if err != nil {
		return nil, err
	}
	var m map[string]json.RawMessage
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, err
	}
	m["draft"] = json.RawMessage(fmt.Sprint(f.draft))
	if raw, err = json.Marshal(m); err != nil {
		return nil, err
	}
	return fstest.MapFS{name: {Data: raw}}.Open(name)
}

// The end of chapter 1 leads here with everything in the bags once the draft is off, and
// nowhere while it is on.
func TestFromCh1(t *testing.T) {
	for _, draft := range []bool{true, false} {
		r := New()
		g, err := game.New(ready{os.DirFS("../../.."), draft}, r, 1, "")
		if err != nil {
			t.Fatal(err)
		}
		a, b := g.Enter("a", 0), g.Enter("b", 1)
		put(a.Self.Slots, r.d.axe, 1, 1)
		put(b.Self.Slots, r.d.wood, 5, 9)
		r.s.Done = true
		tick(t, g, 170)
		want := uint8(2)
		if draft {
			want = 1
		}
		if g.World.Chapter != want {
			t.Fatalf("draft %v: chapter %d", draft, g.World.Chapter)
		}
		if draft {
			continue
		}
		a.Loading, b.Loading = false, false
		tick(t, g, 5)
		if q, _ := r.current(); q == nil || q.ID != "gate" || count(a.Self.Slots, r.d.axe) != 1 || count(b.Self.Slots, r.d.wood) != 5 || r.owned(r.d.tickets[0]) != 1 {
			t.Fatalf("quest %v, bags %v %v", q, a.Self.Slots, b.Self.Slots)
		}
	}
}

// The steam is out on the way: they are told why they stand. Who brakes knows it already.
func TestCh2Stall(t *testing.T) {
	for _, cold := range []bool{true, false} {
		g, r := ch2Game(t)
		a := g.Enter("a", 0)
		c := r.play.(*ch2)
		c.s.Shown = 255
		tick(t, g, 1)
		g.Put(a, 1, 0, r.d.train.Frames[0].Floor, -1.75)
		c.s.Open = true
		e := &r.s.Engine
		e.Hand, e.Brake, e.Throttle, e.V, e.S, e.Fire, e.Pressure = false, 0, 100, 5, e.S+300, 0, 3
		if !cold {
			e.Fire, e.Pressure = 80, 80
		}
		r.s.Phase = proto.PhaseRide
		told := 0
		r.Log = func(what string, _ *game.Player) {
			if what == "stall" {
				told++
			}
		}
		tick(t, g, 2)
		if !cold {
			e.Throttle, e.Brake = 0, 100
		}
		for i := 0; i < 240 && e.V > 0; i++ {
			hero(a).HP = 100
			tick(t, g, 1)
		}
		tick(t, g, 3)
		if want := map[bool]int{true: 1}[cold]; e.V > 0 || told != want {
			t.Errorf("cold %t: V %.1f, pressure %.0f, told %d times", cold, e.V, e.Pressure, told)
		}
	}
}

// A post separates the fallen passenger from the one pulling them.
// These are the last positions before the blocked cell on seed 416.
func TestYardDragPastPost(t *testing.T) {
	c := newCh2(t, 416, 2, "")
	g, r, a := c.g, c.r, c.w[0].p
	g.Put(a, 0, 5.00441, 0, 138.49542)
	g.Put(c.w[1].p, 0, -6, 0, 138)
	hero(a).HP, hero(a).Down, hero(a).back = 0, .31, 0
	e := r.appear(modeDrag, 5.238506, 139.271515)
	mon(e).Prey = a.ID
	if c.y.solid[yCell(a.X, a.Z)] {
		t.Fatal("expected to start outside the post")
	}
	r.drag(e, mon(e), r.d.md(e.Type), sight{}, 0)
	if !hero(a).Held || c.y.solid[yCell(a.X, a.Z)] {
		t.Fatalf("drag at %.5f %.5f held=%t", a.X, a.Z, hero(a).Held)
	}
}
