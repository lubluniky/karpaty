package rules

import (
	"flag"
	"math/rand"
	"strings"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

var five5 = flag.Int("ch5", 20, "games of TestCh5Pair for every set of finds")

// guest is a bot that plays chapter 5 on its own feet: it goes where the light is, looks at what it
// passes, dawdles, wanders off and tries the wrong thing first. It knows only what a player sees.
type guest struct {
	bot
	way   []goal
	rest  float64
	since float64
	acts  int // which plan it has now
}

type goal struct {
	s, d, near float32
	use        string // a thing to use there
	wait       float64
}

func (b *guest) see(name string) *game.Entity { return b.r.prop(name) }

// plan is what comes into its head when the chapter goes on.
func (b *guest) plan(act int) {
	r, side := b.rnd, float32(b.p.Hero&1)
	b.way, b.rest, b.since = nil, b.g.Now+r.Float64()*4, b.g.Now
	add := func(g goal) { b.way = append(b.way, g) }
	maybe := func(p float64, g goal) {
		if r.Float64() < p {
			add(g)
		}
	}
	switch act {
	case actRoad:
		maybe(0.3, goal{s: 185, d: 5 + side*4, near: 1.5, wait: r.Float64() * 8}) // somebody goes to look by himself
		maybe(0.5, goal{s: 164, d: 11, near: 1.5, wait: 3})
		add(goal{s: 143.5, d: 9, near: 1})
		if b.greedy {
			add(goal{s: 148.5, d: 8.9, near: 0.8, use: "wall5", wait: 2})
			add(goal{s: 151, d: 9, near: 0.8, use: "empty5", wait: 2})
			add(goal{s: 152, d: 8, near: 0.8, use: "search5", wait: 3})
		}
		if r.Float64() < 0.25 {
			add(goal{s: 170, d: 5.2, near: 1.5, wait: 4}) // out again, back to the others
			add(goal{s: 143.5, d: 9, near: 1})
		}
		add(goal{s: 155.5 + side, d: 9.5, near: 0.8})
	case actOffer:
		add(goal{s: 155.5 + side*2.5, d: 10 + r.Float32()*2, near: 0.6, wait: 60})
	case actCheck:
		if b.greedy {
			add(goal{s: 159.3, d: 9.6, near: 0.8, use: "edges5", wait: 2})
			add(goal{s: 159.3, d: 9.3, near: 0.8, use: "cup5", wait: 2})
			add(goal{s: 154.5, d: 14, near: 0.8, use: "place5", wait: 2})
		}
		maybe(0.4, goal{s: 158, d: 6.9, near: 0.5, wait: 1}) // tries to go out alone
		maybe(0.2, goal{s: 143, d: 9, near: 1, wait: 5})
		add(goal{s: 157.5 + side, d: 9.2, near: 0.2, wait: 1e6}) // near enough to one another for the halves
	case actHat, actCoat, actHalf, actTea, actPairs:
		maybe(0.4, goal{s: 155 + side*3, d: 10.5, near: 0.7, wait: 1e6})
	}
}

func (b *guest) tick5() {
	b.from()
	b.live()
	b.settle()
}

func (b *guest) live() {
	r, g, p := b.r, b.g, b.p
	c := r.play.(*ch5)
	if !p.Online {
		return
	}
	if c.s.Act != b.acts {
		b.acts = c.s.Act
		b.plan(b.acts)
	}
	if c.s.Act >= actHome {
		b.home(c)
		return
	}
	if g.Now < b.rest {
		return
	}
	if len(b.way) == 0 {
		return
	}
	w := &b.way[0]
	x, z := r.beside(w.s, w.d)
	// The map of the core does not know that the door to the platform is held shut; a person sees it.
	in := func(s, d float32) bool { return s > 144.5 && s < 161.5 && d > 6.5 && d < 15.5 }
	if here := in(r.g.Map.Rail.Near(p.WX, p.WZ), c.side(p)); c.s.Act < actHat && p.Frame == 0 && here != in(w.s, w.d) {
		x, z = r.beside(143.8, 9)
		if !here && c.from(p, at{143.8, 9}) < 1 {
			x, z = r.beside(146, 9)
		}
		b.step(0, x, z, 0.2, false)
		return
	}
	// From one end of the house to the other it is the same: along the platform, not through that door.
	if s := r.g.Map.Rail.Near(p.WX, p.WZ); c.s.Act < actHat && p.Frame == 0 && !in(s, c.side(p)) && !in(w.s, w.d) && (s < 150) != (w.s < 150) {
		past := float32(149)
		if s < 150 {
			past = 151
		}
		x, z = r.beside(past, 5)
		b.step(0, x, z, 0.2, false)
		return
	}
	if !b.step(0, x, z, w.near, false) {
		if g.Now > b.since+40 && c.s.Act != actCheck { // no way there: something else, then
			b.way, b.since = b.way[1:], g.Now
		}
		return
	}
	if w.use != "" {
		if e := b.see(w.use); e != nil {
			r.look(p.Entity, e.WX, e.WZ)
			b.do(proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
		}
		w.use = ""
	}
	if w.wait > 1e5 {
		if c.s.Act == actCheck { // it stands there and looks what the friend does
			m := r.mate(p)
			r.look(p.Entity, m.WX, m.WZ)
			if g.Now > b.since+6 {
				b.hold(r.d.tickets[p.Hero&1])
			}
		}
		return
	}
	b.rest, b.since = g.Now+w.wait, g.Now+w.wait
	b.way = b.way[1:]
}

func (b *guest) home(c *ch5) {
	r, g, p := b.r, b.g, b.p
	eng := &r.s.Engine
	if g.Now < b.rest {
		return
	}
	if c.s.Act == actOpen {
		if b.greedy && len(b.way) == 0 && b.since >= 0 {
			if e := b.see("table"); e != nil && p.Frame == 2 && b.step(2, e.X*0.3, e.Z, 0.6, false) {
				b.do(proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
				b.since, b.rest = -1, g.Now+8
			}
			return
		}
		x, z := r.beside(eng.S-8, 4)
		b.step(0, x, z, 1, false)
		return
	}
	switch {
	case p.Hero == 0 && eng.Hand:
		if b.step(3, 0, -4.8, 0.5, false) {
			b.useIt(r.gauges.hand)
		}
	case p.Hero == 0 && eng.Throttle == 0 && c.s.Act == actHome:
		if r.aboard() && b.step(1, 0.3, -1.8, 0.4, false) {
			b.useIt(r.gauges.throttle)
		} else if !r.aboard() {
			b.step(2, 0, 1, 0.6, false)
		}
	default:
		b.step(2, 0, 1+float32(p.Hero&1), 0.5, false)
	}
}

// A pair plays the last chapter on every seed, with nothing found on the way and with all of it.
func TestCh5Pair(t *testing.T) {
	for _, set := range []struct {
		name   string
		halves int
	}{{"nothing", 0}, {"all", 20}} {
		t.Run(set.name, func(t *testing.T) {
			var long, short, sum float64
			for seed := int64(1); seed <= int64(*five5); seed++ {
				f := newFive(t, seed, set.halves)
				if set.halves > 0 {
					put(f.a.Self.Slots, f.r.d.half, uint16(set.halves/2), 20)
					put(f.b.Self.Slots, f.r.d.half, uint16(set.halves/2), 20)
				}
				bots := []*guest{}
				for i, p := range []*game.Player{f.a, f.b} {
					b := &guest{bot: bot{g: f.g, r: f.r, p: p, target: -1, greedy: set.halves > 0, rnd: rand.New(rand.NewSource(seed*7 + int64(i)))}}
					b.plan(actRoad)
					bots = append(bots, b)
				}
				from := f.g.Now
				for f.r.s.Over == 0 && !f.r.s.Fired["ev:out"] {
					for _, b := range bots {
						b.tick5()
					}
					if f.run(0.05); f.g.Now > from+1500 {
						for i, b := range bots {
							s := f.g.Map.Rail.Near(b.p.WX, b.p.WZ)
							t.Logf("%d: frame %d, %.1f %.1f, goals %+v, holds %d", i, b.p.Frame, s, f.c.side(b.p), b.way, b.p.Self.Held)
						}
						t.Fatalf("seed %d: no way on, state %+v, quests %+v, engine %+v", seed, *f.c.s, f.r.s.Quests, f.r.s.Engine)
					}
				}
				for i := range 100 {
					if f.run(0.05); f.r.s.Over > 0 && i > 60 {
						break
					}
				}
				if f.r.s.Over == 0 {
					t.Fatalf("seed %d: the last page does not come", seed)
				}
				f.one("tell clack")
				for _, k := range []string{"offer.1", "offer.2", "offer.3", "offer.4", "tea.1", "dawn.1", "dawn.2", "dawn.3", "dawn.4"} {
					f.one("tell scene.ch5." + k)
				}
				if len(f.r.talker.last) < 9 {
					t.Fatalf("only %d lines were kept", len(f.r.talker.last))
				}
				for _, l := range f.r.talker.last { // nobody else has anything to say here
					if !strings.HasPrefix(l.key, "scene.ch5.") {
						t.Errorf("seed %d: %s at %.0f", seed, l.key, l.at)
					}
				}
				if f.c.s.Wall != set.halves {
					t.Errorf("seed %d: %d halves on the wall of %d", seed, f.c.s.Wall, set.halves)
				}
				d := (f.g.Now - from) / 60
				if sum += d; short == 0 || d < short {
					short = d
				}
				long = max(long, d)
			}
			t.Logf("%s: %d of %d to the end, %.1f–%.1f min, %.1f on average", set.name, *five5, *five5, short, long, sum/float64(*five5))
		})
	}
}
