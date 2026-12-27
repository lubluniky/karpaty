package rules

import (
	"encoding/json"
	"flag"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

var (
	tunnels = flag.Int("tunnels", 4, "games of TestTunnel, 20 before a merge")
	from    = flag.Int64("from", 1, "first seed of TestTunnel")
)

// rider is a bot in the tunnel. It does everything the Controller wants, but late, and is curious.
type rider struct {
	*bot
	deaf    float64 // how often it does not care for a warning
	react   float64
	saw     float64 // when it noticed the warning, 0: none
	cares   bool
	stare   bool
	mind    float64
	eager   bool // sits down and takes the ticket only when he comes
	prompts int
	bench   float32 // x of the bench they like
}

func newTunnel(t testing.TB, seed int64, heroes int, deaf float64, save string) (*pair, []*rider) {
	c := newPair(t, seed, heroes, 0.6, save)
	if c.g.World.Chapter != 3 {
		c.g.Travel(3)
		if err := c.g.Advance(); err != nil {
			t.Fatal(err)
		}
	}
	var l []*rider
	for i, b := range c.bots {
		b.p.Loading = false
		l = append(l, &rider{bot: b, bench: -0.72, deaf: deaf, react: 0.4 + 0.2*b.rnd.Float64(), eager: (seed+int64(i))%3 == 0})
	}
	return c, l
}

func (b *rider) eyes(yaw, pitch float32) {
	b.p.Yaw, b.p.Pitch = proto.UnQA(proto.QA(yaw)), proto.UnQA(proto.QA(pitch)) // goes out with the next report
}

func (b *rider) ride() {
	g, r, p := b.g, b.r, b.p
	h := hero(p)
	if !p.Online {
		return
	}
	// The client reports ten times a second from a bench and once a second from their feet.
	if h.Seat != 0 && g.Tick%2 == 0 || g.Tick%20 == 0 {
		g.Look(p, p.Yaw, p.Pitch)
	}
	if h.Down > 0 {
		return
	}
	c := r.play.(*ch3)
	m := r.mate(p)
	if m != nil && hero(m).Down > 0 && (b.foe == nil || between(p.Entity, b.foe) > 3) {
		if b.step(m.Frame, m.X, m.Z, 1.2, true) && !h.hands.on {
			b.do(proto.Act{Do: proto.DoRevive, Has: proto.ActHasId, Id: m.ID})
		}
		b.fight()
		return
	}
	if b.fight() {
		return
	}
	first := p.Hero == 0 || m == nil
	switch {
	case b.on("tunnel", -1), b.on("leave", -1):
		b.pause("go", 4)
		if h.Seat != 0 {
			b.useIt(g.Get(h.Seat))
			return
		}
		if !first {
			b.step(2, 0, 1, 0.5, p.Frame == 0)
		} else if b.step(1, 0.3, -1.8, 0.4, false) && r.aboard() && g.Now > b.think {
			if e := &r.s.Engine; e.Throttle == 0 && e.Pressure > r.d.train.Boiler.DepartAt {
				b.useIt(r.gauges.throttle)
			} else if e.Fire < 45 {
				b.useIt(r.gauges.fire)
			}
		}
	case b.on("mirror", 0):
		if b.step(0, c.mirror.X+1.5*float32(1-2*int(p.Hero&1)), c.mirror.Z, 4, false) {
			r.look(p.Entity, c.mirror.WX, c.mirror.WZ)
		}
	case b.on("lamp", 0):
		for _, e := range r.items {
			if e.Type == c.item && b.step(0, e.X, e.Z, 1+1.5*float32(p.Hero&1), false) && first {
				b.useIt(e)
				break
			}
		}
	case b.on("lamp", 1):
		if count(p.Self.Slots, c.item) == 0 {
			b.step(2, 0, 0.5, 0.5, false)
		} else if b.step(2, 0, 1.6, 0.4, false) {
			for _, e := range r.fix[2] {
				if e.Type == r.d.lamp && e.Z > 0 {
					b.useIt(e)
				}
			}
		}
	case b.on("sit", 0):
		b.sitDown(c)
	}
}

func (b *rider) sitDown(c *ch3) {
	g, r, p := b.g, b.r, b.p
	h := hero(p)
	if p.Frame != 2 {
		b.step(2, 0, 1.2, 0.5, p.Frame == 0)
		return
	}
	warned := c.him != nil && c.him.State&ctlTurned != 0 && c.him.Target == p.ID
	if !warned {
		b.saw = 0
	} else if b.saw == 0 {
		b.saw, b.cares = g.Now, b.rnd.Float64() >= b.deaf
		b.prompts++
	}
	now := warned && b.cares && g.Now-b.saw > b.react
	if warned && !now {
		if b.stare && h.Seat != 0 {
			b.at(c)
		}
		return
	}
	late := b.eager && !now && (c.s.In.Phase == inWait || c.s.In.Phase == inDoor || c.s.In.Phase == inWalk || c.s.In.Phase == inCheck) && c.s.In.Tries == 0
	var bench *game.Entity // by the table, or where the friend sits
	near := func(e *game.Entity) float32 { return hyp(e.X-b.bench, e.Z-1.4) }
	for _, e := range r.fix[2] {
		if r.d.types[e.Type] == "bench" && (bench == nil || near(e) < near(bench)) {
			bench = e
		}
	}
	if m := r.mate(p); m != nil && p.Hero != 0 && hero(m).Seat != 0 {
		bench = r.g.Get(hero(m).Seat)
	}
	if h.Seat != bench.ID && !(h.Seat != 0 && p.Hero == 0) {
		if late || h.Seat == 0 && c.s.In.Phase == inBack && hero(p).calm < 2 {
			b.step(2, 0, 1.3, 0.3, false)
			return
		}
		if b.step(2, bench.X*0.3, bench.Z, 0.5, false) && (now || g.Now > b.next) {
			b.next = 0
			b.useIt(bench)
			b.saw = g.Now
		}
		return
	}
	t := r.d.tickets[p.Hero&1]
	if count(p.Self.Slots, t) == 0 && g.Now > b.next { // it lies on the bench by the window
		for _, e := range r.items {
			if e.Type == t {
				if h.Seat != 0 && !r.reach(p, e) {
					b.useIt(g.Get(h.Seat))
				} else if h.Seat != 0 || b.step(2, e.X*0.3, e.Z, 0.5, false) {
					b.useIt(e)
				}
				return
			}
		}
	}
	if p.Self.Held != t {
		if !late {
			b.next = 0
			b.hold(t)
			b.saw = g.Now
		}
		return
	}
	if now {
		b.stare = false
	}
	if g.Now > b.mind {
		b.mind = g.Now + 0.6 + 2*b.rnd.Float64()
		b.stare = c.him != nil && b.rnd.Float64() < 0.4
	}
	if b.stare && !now {
		b.at(c)
	} else {
		b.eyes(p.Yaw+float32(b.rnd.Float64()-0.5)*0.1, -0.7)
	}
}

func (b *rider) at(c *ch3) {
	f, e := c.s.In.face(&c.d.Inspector, 1.05), b.p.Entity
	dx, dy, dz := f[0]-e.X, f[1]-e.Y-c.d.Inspector.Eye, f[2]-e.Z
	b.eyes(float32(math.Atan2(float64(dx), float64(dz))), float32(math.Atan2(float64(dy), float64(hyp(dx, dz)))))
}

func (c *pair) through(t testing.TB, l []*rider, sec float64, each func()) bool {
	for end := c.g.Now + sec; c.g.Now < end && !c.r.s.Done; {
		if each != nil {
			each()
		}
		for _, b := range l {
			b.ride()
		}
		if err := c.g.Advance(); err != nil {
			t.Fatal(err)
		}
	}
	return c.r.s.Done
}

func hits(c *pair) (n int) {
	for _, l := range c.log {
		if strings.Contains(l, " hit:") {
			n++
		}
	}
	return
}

func (c *pair) since(what string) string {
	for _, l := range c.log {
		if strings.Contains(l, " "+what) {
			return strings.TrimSpace(l[:6])
		}
	}
	return "-"
}

// Two of them, and one alone, from the lever to the snow. Those who heed the warnings are never hit.
func TestTunnel(t *testing.T) {
	for _, k := range []struct {
		name   string
		heroes int
		deaf   float64
	}{{"pair", 2, 0}, {"careless", 2, 0.5}, {"alone", 1, 0}} {
		for i := range int64(*tunnels) {
			seed := *from + i
			t.Run(fmt.Sprintf("%s/%d", k.name, seed), func(t *testing.T) {
				t.Parallel()
				c, l := newTunnel(t, seed, k.heroes, k.deaf, "")
				if !c.through(t, l, 13*60, nil) {
					t.Fatalf("stuck: %s\n%+v\n%s", c.where(), c.r.s.Ch3, c.tail(30))
				}
				n := hits(c)
				if k.deaf == 0 && n > 0 {
					t.Errorf("%d blows for those who heed\n%s", n, c.tail(40))
				}
				w := 0
				for _, b := range l {
					w += b.prompts
				}
				t.Logf("%.1f min: station %s, mirror %s, lamp %s, he comes %s, passed %s; %d warnings, %d blows, downs %d, wipes %d", c.g.Now/60,
					c.since("stop:station"), c.since("ev:mirror"), c.since("ev:lamp"), c.since("controller"), c.since("passed"), w, n, c.r.s.Stats.Downs, c.r.s.Stats.Wipes)
			})
		}
	}
}

// The line breaks at any moment of the check: nobody is hit, nothing is passed, all that was done stays.
func TestTunnelBreaks(t *testing.T) {
	for _, phase := range []int{inDoor, inWalk, inCheck, inPass} {
		t.Run(fmt.Sprint(phase), func(t *testing.T) {
			t.Parallel()
			c, l := newTunnel(t, 5, 2, 0, "")
			gone, done := 0.0, false
			p := c.g.Players[1]
			ok := c.through(t, l, 13*60, func() {
				in := &c.r.s.Ch3.In
				if !done && in.Phase == phase && in.t > 0.5 {
					done, gone = true, c.g.Now
					c.g.Quit(p)
				}
				if gone > 0 && c.g.Now-gone > 40 {
					if phase != inPass && (hits(c) > 0 || c.r.s.Ch3.Passed || !c.r.s.Ch3.Lit) {
						t.Fatalf("while one is away: %+v", c.r.s.Ch3)
					}
					gone = 0
					c.g.Enter(p.Name, p.Hero)
					p.Loading = false
				}
			})
			if !ok || !done {
				t.Fatalf("%s\n%s", c.where(), c.tail(30))
			}
		})
	}
}

// The server is switched off every 23 seconds.
func TestTunnelSaves(t *testing.T) {
	file := filepath.Join(t.TempDir(), "save.json")
	c, l := newTunnel(t, 7, 2, 0, "")
	parts := 0
	for ; !c.through(t, l, 53, nil) && parts < 40; parts++ {
		b, err := c.g.Snapshot()
		if err == nil {
			err = os.WriteFile(file, b, 0o600)
		}
		if err != nil {
			t.Fatal(err)
		}
		was := *c.r.s.Ch3
		log := c.log
		c, l = newTunnel(t, 7, 2, 0, file)
		c.log = append(log, c.log...)
		if is := c.r.s.Ch3; is.Lit != was.Lit || is.Shown != was.Shown || is.Passed != was.Passed {
			t.Fatalf("%+v became %+v", was, is)
		}
		for _, e := range c.r.mons {
			if c.r.d.types[e.Type] == "controller" {
				t.Fatal("he is among the others")
			}
		}
	}
	if !c.r.s.Done {
		t.Fatalf("%d parts: %s\n%s", parts, c.where(), c.tail(30))
	}
	t.Logf("%d parts, %.1f min", parts, c.g.Now/60)
}

// He goes by with his face to them, whichever side they sit on.
func TestTunnelSide(t *testing.T) {
	for want, x := range []float32{0.72, -0.72} {
		c, l := newTunnel(t, 1, 2, 0, "")
		for _, b := range l {
			b.bench = x
		}
		seen, sat := 0, float32(0)
		c.through(t, l, 13*60, func() {
			if c.r.s.Ch3.In.Phase == inCheck {
				sat = c.g.Players[0].X
			}
			if e := c.r.play.(*ch3).him; e != nil && e.State&ctlPassed != 0 {
				if seen++; int(e.Value) != want {
					t.Fatalf("Value %d, they sat at x %.2f", e.Value, sat)
				}
			}
		})
		if seen == 0 || sat*x <= 0 {
			t.Fatalf("passed for %d ticks, they sat at x %.2f, not on the side of %.2f", seen, sat, x)
		}
	}
}

// Both fall under his blows: they wake up with the lamps on, both halves and the lamp in its place.
func TestTunnelDefeat(t *testing.T) {
	c, l := newTunnel(t, 9, 2, 0, "")
	n := 0
	var had [2]int
	ok := c.through(t, l, 13*60, func() {
		if n == 0 && c.r.s.Ch3.In.Phase == inCheck {
			n++
			for i, p := range c.g.Players {
				had[i] = count(p.Self.Slots, c.r.d.tickets[i])
			}
			for _, p := range c.g.Players {
				hero(p).grace = 0
				c.r.hurt(p, 999, c.r.play.(*ch3).him)
			}
		}
		if n == 1 && c.r.s.Stats.Wipes == 1 {
			n++
			s := c.r.s.Ch3
			if !s.Lit || !s.Shown || s.Passed || s.In.Phase != inWait || c.r.play.(*ch3).him != nil {
				t.Errorf("after both fell: %+v", s)
			}
			for i, p := range c.g.Players { // in the bag as it was, or still on the bench: one of each
				bag, all := count(p.Self.Slots, c.r.d.tickets[i]), c.r.owned(c.r.d.tickets[i])
				for _, e := range c.r.items {
					if e.Type == c.r.d.tickets[i] {
						all += int(e.Value)
					}
				}
				if bag != had[i] || all != 1 {
					t.Errorf("half %d: %d in the bag, was %d, %d in all", i, bag, had[i], all)
				}
			}
		}
	})
	if !ok || n != 2 {
		t.Fatalf("%d %s\n%s", n, c.where(), c.tail(30))
	}
}

// Alone with the bot friend: who plays gets there, and so does who only sits down when told to.
func TestTunnelMate(t *testing.T) {
	for _, idle := range []bool{false, true} {
		for seed := int64(1); seed <= 3; seed++ {
			t.Run(fmt.Sprintf("idle=%v/%d", idle, seed), func(t *testing.T) {
				t.Parallel()
				c, l := newTunnel(t, seed, 1, 0, "")
				c.r.Mate = true
				you := l[0]
				l[0].eager = false
				for c.g.Now < 25*60 && !c.r.s.Done {
					if !idle || c.r.s.Ch3.Lit && you.on("sit", -1) || you.on("leave", 0) {
						you.ride()
					} else if c.g.Tick%20 == 0 {
						c.g.Look(you.p, you.p.Yaw, you.p.Pitch)
					}
					if err := c.g.Advance(); err != nil {
						t.Fatal(err)
					}
				}
				if !c.r.s.Done || helperOf(c.g) == nil {
					t.Fatalf("stuck: %s\n%+v\n%s", c.where(), c.r.s.Ch3, c.tail(40))
				}
				if n := hits(c); n > 0 {
					t.Errorf("%d blows\n%s", n, c.tail(40))
				}
				t.Logf("%.1f min, he comes %s, passed %s", c.g.Now/60, c.since("controller"), c.since("passed"))
			})
		}
	}
}

// The other chapters pay nothing for this one, and here a tick stays as cheap.
func BenchmarkTunnel(b *testing.B) {
	c, l := newTunnel(b, 1, 2, 0, "")
	for c.r.s.Ch3.In.Phase != inCheck && c.g.Now < 1500 {
		c.through(b, l, 1, nil)
	}
	b.ReportAllocs()
	for b.Loop() {
		if err := c.g.Advance(); err != nil {
			b.Fatal(err)
		}
	}
}

// Everything the chapter can say is written in both languages, and what is said aloud has a voice.
func TestTunnelWords(t *testing.T) {
	c, _ := newTunnel(t, 1, 2, 0, "")
	words := map[string]map[string]string{}
	for _, l := range []string{"uk", "ru"} {
		words[l] = map[string]string{}
		files, _ := filepath.Glob("../../../data/i18n/" + l + "/*.json")
		for _, f := range files {
			b, err := os.ReadFile(f)
			if err == nil {
				err = json.Unmarshal(b, &tmpWords)
			}
			if err != nil {
				t.Fatal(f, err)
			}
			for k, v := range tmpWords {
				words[l][k] = v
			}
		}
	}
	keys := []string{"chapter.3", "hint.ch3.seat", "hint.ch3.ticket", "hint.ch3.look", "item.spare_lamp", "prop.mirror", "monster.controller", "note.ch3.guard", "note.ch3.guard.title", "look.ch3.keys", "look.ch3.mirror", "place.ch3"}
	said := []string{"scene.ch3.controller.1", "scene.ch3.controller.2"}
	for i := range c.r.talker.scenes {
		for _, l := range c.r.talker.scenes[i].Lines {
			said = append(said, l.Key)
		}
	}
	for i := range c.r.ch.Quests {
		q := &c.r.ch.Quests[i]
		keys = append(keys, "quest.ch3."+q.ID, "quest.ch3."+q.ID+".hint")
		for n := range q.Steps {
			if len(q.Steps) > 1 {
				keys = append(keys, fmt.Sprintf("quest.ch3.%s.%d", q.ID, n))
			}
		}
	}
	for _, k := range said {
		if _, ok := c.r.talker.who[k]; !ok {
			t.Errorf("%s has no voice", k)
		}
		keys = append(keys, "ui.radio."+c.r.talker.who[k]) // the name over the line
	}
	for l, w := range words {
		for _, k := range append(keys, said...) {
			if w[k] == "" {
				t.Errorf("%s: no %s", l, k)
			}
		}
	}
	if len(said) < 15 {
		t.Errorf("only %d lines", len(said))
	}
}

var tmpWords map[string]string
