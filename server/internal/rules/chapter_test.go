package rules

import (
	"encoding/json"
	"flag"
	"fmt"
	"math"
	"math/rand"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync/atomic"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

var fools = flag.Int("fools", 24, "games of TestFools")

// pair is two bots in one game of chapter 1.
type pair struct {
	g    *game.Game
	r    *Rules
	bots []*bot
	log  []string
	rnd  *rand.Rand
	mood [2]mood
}

// mood is what a fool is busy with.
type mood struct {
	what string
	till float64
	x, z float32
}

func newPair(t testing.TB, seed int64, heroes int, skill float64, save string) *pair {
	c := &pair{r: New(), rnd: rand.New(rand.NewSource(seed * 31))}
	c.r.talker.tape = true
	g, err := game.New(os.DirFS("../../.."), c.r, seed, save)
	if err != nil {
		t.Fatal(err)
	}
	c.g = g
	c.r.Log = func(what string, p *game.Player) {
		who := ""
		if p != nil {
			who = " " + p.Name
		}
		c.log = append(c.log, fmt.Sprintf("%6.1f %s%s", g.Now, what, who))
	}
	c.r.ways()
	for i := range heroes {
		p := g.Enter(string(rune('a'+i)), uint8(i))
		c.bots = append(c.bots, &bot{g: g, r: c.r, p: p, skill: skill, target: -1, rnd: rand.New(rand.NewSource(seed*7 + int64(i)))})
	}
	return c
}

func (c *pair) tick(t testing.TB, think func(i int, b *bot)) {
	for i, b := range c.bots {
		if think == nil {
			b.sane()
		} else {
			think(i, b)
		}
	}
	if err := c.g.Advance(); err != nil {
		t.Fatal(err)
	}
}

// sane is the bot that also goes for wood when a step needs it and there is none.
func (b *bot) sane() {
	r := b.r
	coal, _ := r.d.item("coal")
	need := b.on("windows", -1) && count(b.p.Self.Slots, r.plank()) < 2 && count(b.p.Self.Slots, r.d.wood) == 0 ||
		!b.on("windows", -1) && r.questDone("axe") && r.s.Phase == proto.PhaseStop && r.have(r.d.wood)+r.have(coal) < 6 && r.s.Engine.Fire < 45
	_, st := r.current()
	eng := &r.s.Engine
	if m := r.mate(b.p); st != nil && b.p.Online && hero(b.p).Down == 0 && (m == nil || hero(m).Down == 0) {
		// The one at the fire counts what they can burn, not what the other one carries: or they would
		// go aboard for the wood of both and out again for their own, for ever.
		wood, stoker := r.have(r.d.wood), b.p.Hero == 0 || m == nil
		if stoker {
			wood = b.fuel()
		}
		enough, leave := eng.Pressure > 48 || wood > 5, b.on("depart", -1) || b.on("go_on", -1)
		if stoker && enough && leave {
			b.short = false
		}
		if b.p.Frame == 0 && r.s.Phase == proto.PhaseStop && enough && (b.on("depart", 1) || b.on("depart", 2) || b.on("go_on", 0)) {
			if b.rnd.Intn(12) == 0 { // on board first, whoever is in the way gets the axe
				b.do(proto.Act{Do: proto.DoAttack})
			}
			b.step(2, 0, 2, 1, true)
			return
		}
		if f := b.foe; st.T > 200 && f != nil && f.Alive() && mon(f).Mode != modeFade && f.Frame == b.p.Frame && between(b.p.Entity, f) < 6 {
			if !hero(b.p).Off { // the light only drives them round and round
				b.do(proto.Act{Do: proto.DoLight})
			}
			b.weapon()
			b.step(f.Frame, clamp(f.X, f.X-9, f.X+9), f.Z, 1, true)
			r.look(b.p.Entity, f.WX, f.WZ)
			b.do(proto.Act{Do: proto.DoAttack, Has: proto.ActHasId, Id: f.ID})
			if b.rnd.Intn(100) == 0 {
				b.foe = nil
			}
			return
		}
		if b.fight() {
			return
		}
		switch {
		case b.on("depart", 0) && st.T > 60, // the other one sleeps
			b.on("go_on", -1) && eng.Hand && b.p.Hero == 1: // somebody put it on again
			if b.step(3, 0, -4.8, 0.5, false) && eng.Hand {
				b.useIt(r.gauges.hand)
			}
			return
		case r.questDone("axe") && eng.Fire < 20 && (st.T > 40 || leave) && r.s.Phase == proto.PhaseStop && count(b.p.Self.Slots, r.d.wood) > 0 && b.p.Hero == 1:
			b.fillBox() // the wood is in the wrong bag
			return
		}
	}
	if !need || !(b.p.Hero == 0 || r.mate(b.p) != nil) || hero(b.p).Down > 0 || r.s.Done || b.on("tree", -1) {
		b.tick()
		return
	}
	if m := r.mate(b.p); m != nil && hero(m).Down > 0 {
		b.tick()
		return
	}
	b.weapon()
	b.cut()
}

// run plays until the end of the chapter or so many seconds.
func (c *pair) run(t testing.TB, sec float64, think func(i int, b *bot)) bool {
	for end := c.g.Now + sec; c.g.Now < end && !c.r.s.Done; {
		c.tick(t, think)
	}
	return c.r.s.Done
}

func (c *pair) where() string {
	r := c.r
	s := fmt.Sprintf("%.0f s, phase %d, S %.0f V %.1f fire %.0f steam %.0f water %.0f hand %v wood %d tree %v;", c.g.Now, r.s.Phase, r.s.Engine.S, r.s.Engine.V, r.s.Engine.Fire, r.s.Engine.Pressure, r.s.Engine.Water, r.s.Engine.Hand, r.have(r.d.wood), r.tree != nil)
	if q, st := r.current(); q != nil {
		s += fmt.Sprintf(" quest %s.%d n %d t %.0f;", q.ID, st.Step, st.N, st.T)
	}
	for _, p := range c.g.Players {
		s += fmt.Sprintf(" %s frame %d (%.1f %.1f) hp %d down %.0f online %v from the train %.0f;", p.Name, p.Frame, p.X, p.Z, p.HP, hero(p).Down, p.Online, r.fromTrain(p.Entity))
	}
	for i, b := range c.bots {
		if f := b.foe; f != nil {
			s += fmt.Sprintf(" bot %d sees one for %.0f s: mode %d, frame %d (%.1f %.1f), state %d;", i, c.g.Now-b.seen, mon(f).Mode, f.Frame, f.X, f.Z, f.State)
		}
	}
	return s
}

func (c *pair) tail(n int) string { return strings.Join(c.log[max(0, len(c.log)-n):], "\n") }

// The air: one voice at a time, the story to the end and in its order, no talk in a fight.
func TestAir(t *testing.T) {
	c := newPair(t, 3, 2, 0.4, "")
	// The roof conversation needs a visitor between its milepost and
	// the stop. Check the actual journey independently of the radio.
	roof := c.r.talker.byID["roof"]
	visited := false
	if !c.run(t, 40*60, func(i int, b *bot) {
		b.sane()
		if i == 0 && !visited && c.r.s.Engine.S >= roof.num && !c.r.past(roof.Until) {
			for _, e := range c.r.mons {
				if e.State&monRoof != 0 && e.HP > 0 {
					visited = true
				}
			}
		}
	}) {
		t.Fatalf("not at the end: %s", c.where())
	}
	c.r.ch.Next = 0 // this is about chapter 1: the next one would empty the train under the bots
	for range game.Rate * 60 {
		c.tick(t, nil)
	}
	r := c.r
	keys := map[string]int{}
	for i, s := range r.talker.last {
		if i > 0 && s.at < r.talker.last[i-1].till-0.01 {
			t.Errorf("%s cuts into %s", s.key, r.talker.last[i-1].key)
		}
		if _, ok := r.talker.who[s.key]; !ok {
			t.Errorf("%s has no voice in data/voice.json", s.key)
		}
		if s.fight && s.pri < alarm && !strings.HasPrefix(s.key, "scene.") {
			t.Errorf("%s in a fight", s.key)
		}
		keys[s.key]++
		who := ""
		if s.to != 0 {
			who = fmt.Sprintf(" only for %d", s.to)
		}
		t.Logf("%6.1f %4.1f %s%s", s.at, s.till-s.at, s.key, who)
	}
	for i := range r.talker.scenes {
		s := &r.talker.scenes[i]
		n := 0
		for _, l := range s.Lines {
			if keys[l.Key] > 0 {
				n++
			}
		}
		if s.id == "roof" && !visited {
			if n != 0 {
				t.Errorf("heard %d lines about an empty roof", n)
			}
			continue
		}
		if n < len(s.Lines) {
			t.Logf("scene %s: %d of %d lines", s.id, n, len(s.Lines))
		}
		if n == 0 && !slices.Contains([]string{"alone", "not_me", "axe", "saw", "watch", "board" /* not when they leave at once */}, s.id) {
			t.Errorf("scene %s was not played", s.id)
		}
	}
	if r.s.Over < 100 {
		t.Errorf("the chapter has no last page: %.0f", r.s.Over)
	}
	if testing.Verbose() {
		for _, l := range c.log {
			t.Log(l)
		}
	}
}

// fool does something stupid for a while, or plays on.
func (c *pair) fool(i int, b *bot) {
	g, r, p, m := c.g, c.r, b.p, &c.mood[i]
	if g.Now > m.till {
		if !p.Online {
			g.Enter(p.Name, p.Hero)
		}
		all := []string{"play", "play", "play", "afk", "quit", "forest", "drop", "levers", "whistle", "jump", "run", "swap", "box", "read"}
		m.what, m.till = all[c.rnd.Intn(len(all))], g.Now+5+c.rnd.Float64()*50
		c.log = append(c.log, fmt.Sprintf("%6.1f %s: %s", g.Now, p.Name, m.what))
		m.x, m.z = p.WX+c.rnd.Float32()*160-80, p.WZ+c.rnd.Float32()*160-80
		switch m.what {
		case "quit":
			g.Quit(p)
			m.till += c.rnd.Float64() * 60
		case "drop":
			for k := range p.Self.Slots {
				g.Do(p, &proto.Act{Do: proto.DoDrop, N: uint16(k), Has: proto.ActHasN})
			}
		}
	}
	if !p.Online || hero(p).Down > 0 {
		return
	}
	act := c.rnd.Intn(30) == 0
	switch m.what {
	case "play", "drop":
		b.sane()
	case "forest":
		if b.step(0, p.WX+(m.x-p.WX)*0.2, p.WZ+(m.z-p.WZ)*0.2, 1, false) && act {
			b.useIt(p.Entity)
		}
	case "levers":
		if act {
			for _, e := range []*game.Entity{r.gauges.throttle, r.gauges.brake, r.gauges.hand} {
				if between(p.Entity, e) < 12 && b.step(e.Frame, 0, e.Z, 1, false) || c.rnd.Intn(3) == 0 {
					g.Do(p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
				}
			}
		} else {
			b.step([]uint8{1, 3}[i], 0, []float32{-1.7, -4.8}[i], 0.4, false)
		}
	case "whistle":
		if b.step(1, 0, -1.7, 0.5, false) && act {
			g.Do(p, &proto.Act{Do: proto.DoWhistle})
		}
	case "jump":
		if p.Frame != 0 {
			g.Walk(p, 0, p.WX+2.2, 0, p.WZ, 0)
		}
	case "run":
		b.step(0, m.x, m.z, 1, true)
	case "swap":
		if o := r.mate(p); o != nil && act {
			s := p.Self.Slots[c.rnd.Intn(len(p.Self.Slots))]
			g.Do(p, &proto.Act{Do: proto.DoGive, Has: proto.ActHasId | proto.ActHasItem | proto.ActHasN, Id: o.ID, Item: s.Item, N: 5})
		}
	case "box":
		for _, e := range r.fix[2] {
			if r.d.types[e.Type] == "chest" && b.step(2, 0, e.Z, 0.4, false) && act {
				g.Do(p, &proto.Act{Do: proto.DoMoveItem, Has: proto.ActHasId | proto.ActHasN, Id: e.ID, N: uint16(c.rnd.Intn(10)) + uint16(128+c.rnd.Intn(12))<<8})
			}
		}
	case "read":
		g.Each(proto.KindProp, func(e *game.Entity) {
			if act && e != r.tree && between(p.Entity, e) < 2.5 {
				g.Do(p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
			}
		})
		b.step(2, 0, 3.8, 0.5, false)
	}
}

// Whatever two fools have done in twelve minutes, two sane people can still get to the end.
func TestFools(t *testing.T) {
	var bad atomic.Int32
	var worst atomic.Int64
	t.Run("all", func(t *testing.T) {
		for seed := range int64(*fools) {
			t.Run(fmt.Sprint(seed+1), func(t *testing.T) {
				t.Parallel()
				c := newPair(t, seed+1, 2, 0.5, "")
				c.run(t, 60*(2+float64(seed%12)), c.fool)
				for i, b := range c.bots {
					if !b.p.Online {
						c.g.Enter(b.p.Name, b.p.Hero)
					}
					b.target, c.mood[i] = -1, mood{}
				}
				from, state := c.g.Now, c.where()
				if !c.run(t, 40*60, nil) {
					bad.Add(1)
					t.Logf("stuck.\nfools left: %s\nnow: %s\n%s", state, c.where(), c.tail(14))
				}
				for d := int64(c.g.Now - from); ; {
					if w := worst.Load(); d <= w || worst.CompareAndSwap(w, d) {
						break
					}
				}
			})
		}
	})
	t.Logf("%d of %d pairs got out, the longest way out %.0f min", *fools-int(bad.Load()), *fools, float64(worst.Load())/60)
	if n := int(bad.Load()); n > 0 {
		t.Errorf("%d pairs are stuck", n)
	}
}

// One of them does nothing at all, or has gone home, or came alone.
func TestOneIsMissing(t *testing.T) {
	for _, k := range []string{"asleep", "asleep outside", "gone at once", "gone on the way", "alone"} {
		t.Run(k, func(t *testing.T) {
			t.Parallel()
			n := 2
			if k == "alone" {
				n = 1
			}
			for seed := range int64(4) {
				c := newPair(t, seed+1, n, 0.6, "")
				done := c.run(t, 45*60, func(i int, b *bot) {
					switch {
					case i == 0:
						b.sane()
					case k == "asleep outside" && !c.r.questDone("wood") && b.p.Frame != 0:
						b.step(0, b.p.WX+3, b.p.WZ, 1, false)
					case k == "gone at once" && c.g.Now > 30 && b.p.Online, k == "gone on the way" && c.r.s.Engine.S > 700 && b.p.Online:
						c.g.Quit(b.p)
					case k == "gone on the way" && b.p.Online:
						b.sane()
					}
				})
				if !done {
					t.Fatalf("seed %d: %s\n%s", seed+1, c.where(), c.tail(25))
				}
				t.Logf("%.1f min", c.g.Now/60)
			}
		})
	}
}

// They never hold the tickets up. Either they do the next thing, or time goes by.
func TestTicketInThePocket(t *testing.T) {
	for _, radio := range []bool{false, true} {
		c := newPair(t, 3, 2, 0.5, "")
		wake, end := 0.0, 0.0
		for end == 0 && c.g.Now < 600 {
			c.tick(t, func(i int, b *bot) {
				b.sane()
				if st := &c.r.s.Quests[0]; !st.Done {
					b.p.Self.Held = 0
					b.p.State &^= heroTicket
					if radio && st.Step == 1 {
						use(c.g, b.p, c.r.gauges.radio)
					}
				}
			})
			if wake == 0 && c.r.s.Quests[0].Step == 1 {
				wake = c.g.Now
			}
			if c.r.questDone("wake") {
				end = c.g.Now
			}
		}
		if t.Logf("radio %v: %.0f s after the tickets", radio, end-wake); end == 0 || radio && end-wake > 5 || end-wake > 10 {
			t.Errorf("radio %v: the chapter waits for the tickets, %s", radio, c.where())
		}
	}
}

// Nobody comes before the hand brake is off, and not before the queue was seen.
func TestSiegeWaits(t *testing.T) {
	for _, early := range []bool{false, true} {
		c := newPair(t, 2, 2, 0.5, "")
		if early {
			c.r.s.Engine.Hand = false
		}
		for !c.r.s.Fired["siege:forest"] && c.g.Now < 1200 {
			c.tick(t, nil)
			if n := c.r.count.attackers; n > 0 {
				t.Fatalf("early %v: %d came at %.0f s", early, n, c.g.Now)
			}
			if !c.r.questDone("radio") && c.r.s.T > 0 {
				t.Fatal("the clock runs before the radio")
			}
		}
		if !c.r.s.Fired["after:queue"] || c.r.s.Engine.Hand || !c.r.s.Fired["siege:forest"] {
			t.Fatalf("early %v: %s\n%s", early, c.where(), c.tail(20))
		}
		t.Logf("early %v: the siege at %.0f s", early, c.g.Now)
	}
}

// The server is switched off at any moment and goes on from the file.
func TestSaveAnywhere(t *testing.T) {
	file := filepath.Join(t.TempDir(), "save.json")
	c := newPair(t, 5, 2, 0.5, file)
	parts := 0
	for ; !c.r.s.Done && c.g.Now < 40*60; parts++ {
		c.run(t, 47, nil)
		b, err := c.g.Snapshot()
		if err == nil {
			err = os.WriteFile(file, b, 0o600)
		}
		if err != nil {
			t.Fatal(err)
		}
		before := c.where()
		q := fmt.Sprint(c.r.s.Quests)
		c = newPair(t, 5, 2, 0.5, file)
		if fmt.Sprint(c.r.s.Quests) != q {
			t.Fatalf("the quests changed: %s\n%v\n%v", before, q, c.r.s.Quests)
		}
	}
	if !c.r.s.Done {
		t.Fatal(c.where())
	}
	t.Logf("%d pieces, %.1f min", parts, c.g.Now/60)
}

// Whatever one presses, something comes back: an event, a note, or a reason why not.
func TestNothingIsSilent(t *testing.T) {
	g, r := newGame(t, 5)
	p := g.Enter("a", 0)
	g.Enter("b", 1)
	tick(t, g, 1)
	h := hero(p)
	acts := []proto.Act{}
	for do := uint8(0); int(do) < len(proto.DoNames); do++ {
		if do == proto.DoReady || do == proto.DoEmote || do == proto.DoPause ||
			do == proto.DoChoose || do == proto.DoMode { // answered by the core
			continue
		}
		acts = append(acts, proto.Act{Do: do}, proto.Act{Do: do, Has: proto.ActHasId, Id: 64000}, proto.Act{Do: do, Has: proto.ActHasId, Id: g.Players[1].ID},
			proto.Act{Do: do, Has: proto.ActHasObj, Obj: 1}, proto.Act{Do: do, N: 200, Item: 3})
	}
	for _, down := range []float32{0, 5} {
		for _, a := range acts {
			h.Down, h.failed, h.why, h.cool, h.dodge, h.waits = down, -9, "", 0, 0, false
			slots, held, off, n := fmt.Sprint(p.Self.Slots), p.Self.Held, h.Off, r.sent
			g.Do(p, &a)
			if h.why == "" && r.sent == n && fmt.Sprint(p.Self.Slots) == slots && p.Self.Held == held && h.Off == off && !h.hands.on &&
				h.dodge <= 0 && (a.Do != proto.DoMoveItem || a.N != 0) { // a dodge is seen, and from a pocket to the same one is nothing
				t.Errorf("down %v: %s %+v is silent", down, proto.DoNames[a.Do], a)
			}
		}
	}
}

// A page that never says it is ready, and fingers faster than the hands.
func TestRealClient(t *testing.T) {
	g, r := newGame(t, 6)
	p := g.Enter("a", 0)
	g.Enter("b", 1)
	p.Loading = true
	tick(t, g, 1)
	put(p.Self.Slots, r.d.wood, 9, 10)
	g.Put(p, 1, 0, 1.05, -1.9)
	r.s.Engine.Fire = 0
	for range 12 { // the client rests 0.6 s after a log, the hands need 1.1
		g.Do(p, &proto.Act{Do: proto.DoStoke, Has: proto.ActHasId, Id: r.gauges.fire.ID})
		tick(t, g, 0.6)
	}
	if r.s.Stoked < 6 {
		t.Errorf("only %d logs in 7 seconds", r.s.Stoked)
	}
	use(g, p, r.gauges.hand)
	if r.s.Engine.Hand {
		t.Error("the hand brake did not hear it")
	}
}

// What the gauge shows is what there is: at 45 the throttle works.
func TestGaugeIsHonest(t *testing.T) {
	g, r := newGame(t, 7)
	g.Enter("a", 0)
	tick(t, g, 0.1)
	at := r.d.train.Boiler.DepartAt
	for _, p := range []float32{at - 1, at - 0.5, at - 0.01, at, at + 0.4} {
		r.s.Engine.Pressure = p
		r.publish()
		if shown := float32(g.Train.Pressure) >= at; shown != (p >= at) {
			t.Errorf("%.2f is shown as %d", p, g.Train.Pressure)
		}
	}
}

// Somebody behind the window: for one of them, once, and never twice for the same one.
func TestFigure(t *testing.T) {
	g, r := newGame(t, 8)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	tick(t, g, 1)
	seen := []string{}
	r.Log = func(what string, p *game.Player) {
		if strings.HasPrefix(what, "figure:") {
			seen = append(seen, what+p.Name)
		}
	}
	look := func(p *game.Player, sec float64) {
		for end := g.Now + sec; g.Now < end; {
			w := r.wins[slices.IndexFunc(r.wins, func(e *game.Entity) bool { return e.Frame == 2 && fixed(e).Place == "r3" })]
			g.Put(p, 2, -0.4, 1.05, w.Z)
			r.look(p.Entity, w.WX, w.WZ)
			r.s.Air.Queue, r.s.Air.Free = nil, min(r.s.Air.Free, g.Now-2)
			hero(p).calm = 99
			tick(t, g, 0.25)
		}
	}
	if look(a, 20); len(seen) > 0 {
		t.Fatal("too early: ", seen)
	}
	for i := range 3 {
		r.s.Quests[i].On, r.s.Quests[i].Done = true, true
	}
	g.Put(b, 2, 0, 1.05, 3)
	b.Yaw = 0 // along the car, not at a window
	look(a, 30)
	look(b, 30)
	if len(seen) != 1 || seen[0] != "figure:0a" {
		t.Fatal("at the first stop: ", seen)
	}
	r.s.Stop = 1
	for i := range r.ch.quest("ride") + 1 {
		r.s.Quests[i].On, r.s.Quests[i].Done = true, true
	}
	look(a, 30)
	look(b, 60)
	if len(seen) != 2 || seen[1] != "figure:1b" {
		t.Fatal("at the second stop: ", seen)
	}
}

// Each wakes up by their own ticket with the other one not in between, and two in the narrow cab
// need only one hand on the radio.
func TestFirstMinute(t *testing.T) {
	g, r := newGame(t, 9)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	tick(t, g, 0.5)
	for _, p := range []*game.Player{a, b} {
		m := r.mate(p)
		for _, e := range r.items {
			if e.Type != r.d.tickets[p.Hero] {
				continue
			}
			d := between(p.Entity, e)
			if side := float32(math.Sin(float64(r.turn(p.Entity, m.WX, m.WZ)))) * between(p.Entity, m.Entity); d > 1.2 || r.turn(p.Entity, e.WX, e.WZ) > 0.2 || r.turn(p.Entity, m.WX, m.WZ) < 1 && side < 0.4 {
				t.Errorf("%s: the ticket is %.1f m away, turn %.1f, the other one is %.1f aside", p.Name, d, r.turn(p.Entity, e.WX, e.WZ), side)
			}
		}
	}
	r.s.Quests[0].On, r.s.Quests[0].Done = true, true
	g.Put(a, 1, -0.4, 1.05, -1.9)
	g.Put(b, 1, 0.4, 1.05, -2.4)
	tick(t, g, 1)
	g.Do(a, &proto.Act{Do: proto.DoTalk, Has: proto.ActHasId, Id: r.gauges.radio.ID})
	if tick(t, g, 5); r.questDone("radio") {
		t.Error("the other one had no time to press it")
	}
	if tick(t, g, 10); !r.questDone("radio") {
		t.Error("the one behind cannot reach the radio and nothing goes on")
	}
}

// In the wood both are told once what to do: the one with the axe and the one without.
func TestTips(t *testing.T) {
	c := newPair(t, 4, 2, 0.5, "")
	for !c.r.questDone("windows") && c.g.Now < 900 {
		c.tick(t, nil)
	}
	log := strings.Join(c.log, "\n") + "\n"
	if !strings.Contains(log, "tip:hint.to_train") {
		t.Error("nobody was sent back to the train:\n", c.tail(30))
	}
	log = strings.ReplaceAll(log, "tip:hint.to_train", "")
	if strings.Count(log, "tip:hint.chop0 a\n") != 1 || strings.Count(log, "tip:hint.gather1 b\n") != 1 || strings.Count(log, "tip:") != 2 {
		t.Error("the tips:\n", c.tail(30))
	}
	cut := 0
	for _, o := range c.g.Objects {
		if o.State == 1 && c.g.Map.ObjectTypes[o.Type] == "spruce" {
			if cut++; o.HP == 0 {
				t.Error("a tree fell, but nobody knows which way")
			}
		}
	}
	if cut == 0 {
		t.Error("the first minutes went by without a single tree cut")
	}
}

// On the way with half a fire the steam runs out. Vira says so before the train crawls.
func TestSteamRunsOut(t *testing.T) {
	c := newPair(t, 4, 2, 0.5, "")
	for !c.r.questDone("depart") && c.g.Now < 900 {
		c.tick(t, nil)
	}
	e := &c.r.s.Engine
	delete(c.r.s.Air.Said, "low_fire")
	e.Pressure = 30 // it falls by a quarter a second
	low := 0
	for i := 0; i < 20*60 && c.r.s.Air.Said["low_fire"] == 0; i++ {
		e.Fire, e.Throttle, e.V = 45, 100, max(e.V, 6)
		c.tick(t, nil)
		if e.Pressure < 1 {
			low++
		}
	}
	if c.r.s.Air.Said["low_fire"] == 0 || low > 0 {
		t.Errorf("said %v, %d ticks without steam:\n%s", c.r.s.Air.Said["low_fire"], low, c.tail(20))
	}
}

// Two brakes: who opens the one in the cab while the hand brake holds is told where that one is.
func TestWrongBrake(t *testing.T) {
	g, r := newGame(t, 7)
	p := g.Enter("a", 0)
	tick(t, g, 1)
	var log []string
	r.Log = func(what string, _ *game.Player) { log = append(log, what) }
	press := func() bool {
		log = nil
		r.s.Engine.Brake = 100
		g.Put(p, 1, 0.3, 1.05, -1.9)
		use(g, p, r.gauges.brake)
		tick(t, g, 1)
		return strings.Contains(strings.Join(log, " "), "wrong_brake")
	}
	if r.s.Engine.Pressure = 0; press() {
		t.Error("told without steam: it is not the hand brake that holds them")
	}
	if r.s.Engine.Pressure = 60; !press() {
		t.Error("not told where the hand brake is")
	}
	r.s.Engine.Hand, r.s.Engine.Pressure = false, 60
	if press() {
		t.Error("told with the hand brake off")
	}
}

// "Do not open" is not said while the work leads them through the doors.
func TestKnockOnTheWay(t *testing.T) {
	c := newPair(t, 4, 2, 0.5, "")
	said := func() bool {
		if len(c.r.mons) == 0 {
			return false
		}
		delete(c.r.s.Air.Said, "knock")
		c.r.count.roof, c.r.count.attackers = 0, 0
		m := mon(c.r.mons[0])
		mode, at := m.Mode, m.T
		m.Mode, m.T = modeHang, 2
		// The rest of what holds her tongue is not looked at here: only whether she is asked.
		c.r.s.Air.Queue = nil
		for _, p := range c.g.Players {
			hero(p).calm = 99
		}
		c.r.notice(0, false)
		m.Mode, m.T = mode, at
		_, ok := c.r.s.Air.Said["knock"]
		for _, k := range c.r.s.Air.Queue {
			ok = ok || k.Name == "knock"
		}
		return ok
	}
	way, other := 0, 0
	for !c.r.questDone("go_on") && c.g.Now < 1500 {
		c.tick(t, nil)
		if c.g.Tick%20 != 0 {
			continue
		}
		q, _ := c.r.current()
		on, heard := c.r.onWay() || q != nil && q.ID == "depart", said()
		if on && heard {
			t.Fatalf("%.1f: do not open, and the way is through the door", c.g.Now)
		}
		if on && len(c.r.mons) > 0 {
			way++
		} else if heard {
			other++
		}
	}
	if way == 0 || other == 0 {
		t.Errorf("looked %d times on the way, heard %d times elsewhere", way, other)
	}
}

// The tree is sawn where it is seen, and nobody is told to go on while it lies there.
func TestTreeIsWhereItIsSeen(t *testing.T) {
	c := newPair(t, 4, 2, 0.5, "")
	x, seen := c.r.tree, false
	c.g.NearObjects(x.WX, x.WZ, 1, func(_ int, o *game.Object) bool {
		seen = seen || c.g.Map.ObjectTypes[o.Type] == "fallen"
		return true
	})
	if !seen {
		t.Errorf("no trunk within a metre of %.1f, %.1f", x.WX, x.WZ)
	}
	for c.r.s.Phase != proto.PhaseStop || c.r.s.Stop != 1 {
		if c.tick(t, nil); c.g.Now > 1500 {
			t.Fatal("never came to the tree")
		}
	}
	hurried := func(shut bool) bool {
		n := 0
		for i := 0; i < 20*240 && (c.r.tree != nil) == shut; i++ {
			for _, p := range c.g.Players {
				hero(p).HP, hero(p).calm = 1e6, 99
			}
			for len(c.r.mons) > 0 { // in a fight she says nothing of the kind
				c.r.vanish(c.r.mons[0])
			}
			c.r.s.Saw = 0
			delete(c.r.s.Air.Said, "long_stop")
			if c.tick(t, func(int, *bot) {}); c.r.s.Air.Said["long_stop"] != 0 {
				n++
			}
		}
		return n > 0
	}
	if hurried(true) {
		t.Error("told to go on, and the tree lies on the rails")
	}
	c.r.tree = nil
	if !hurried(false) {
		t.Error("not hurried with the way open: the check looks at nothing")
	}
}

// What one has to take lies on top of things, not inside them: the seats and the bench of the
// models assets/models/src/wagon, car.py and shop.py.
func TestLootIsOnTop(t *testing.T) {
	_, r := newGame(t, 1)
	seen := 0
	for _, l := range r.ch.Loot {
		c := &r.d.train.Frames[l.Frame-1]
		for _, f := range c.Fittings {
			dx, dz := abs32(l.At[0]-f.At[0]), abs32(l.At[2]-f.At[2])
			y := l.At[1] - c.Floor
			switch {
			case f.ID == "bench" && dx < 0.45 && dz < 0.5:
				if seen++; dz < 0.15 || y < 0.46 || y > 0.6 {
					t.Errorf("%s: %.2f m from the back of the bench, %.2f m above the floor", l.Item, dz, y)
				}
			case f.ID == "workbench" && dx < 0.5 && dz < 0.95:
				if seen++; y < 0.84 || y > 1.1 {
					t.Errorf("%s: %.2f m above the floor, the bench is 0.84", l.Item, y)
				}
			}
		}
	}
	if seen < 4 {
		t.Errorf("only %d things on something", seen)
	}
}

// The two halves are read together for some seconds: with both in hand it must not flash by.
func TestTicketIsRead(t *testing.T) {
	g, r := newGame(t, 9)
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	tick(t, g, 1)
	for _, e := range append([]*game.Entity{}, r.items...) {
		for _, p := range []*game.Player{a, b} {
			if e.Type == r.d.tickets[p.Hero] {
				g.Do(p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
			}
		}
	}
	tick(t, g, 0.5)
	if count(a.Self.Slots, r.d.tickets[0]) == 0 || count(b.Self.Slots, r.d.tickets[1]) == 0 {
		t.Fatal("they have no tickets")
	}
	g.Put(a, 2, 0, 1.05, 0.9)
	g.Put(b, 2, 0, 1.05, 1.6)
	a.State |= heroTicket
	b.State |= heroTicket
	from := g.Now
	for !r.questDone("wake") && g.Now < from+30 {
		tick(t, g, 0.1)
	}
	if d := g.Now - from; d < 3 || d > 6 {
		t.Errorf("read in %.1f s", d)
	}
}

// The rule of the chapter: there is a goal on the screen at every moment, and every goal of the
// main line has two different words of help.
func TestGoalAlways(t *testing.T) {
	c := newPair(t, 4, 2, 0.5, "")
	coal, _ := c.r.d.item(c.r.ch.Reserve.Item)
	helps, laid := 0, false
	for c.g.Now < 1500 && !c.r.s.Done {
		c.tick(t, nil)
		q, _ := c.r.current()
		if c.r.s.Done {
			break
		}
		if c.g.Now < 0.3 {
			continue // the quests are looked at four times a second
		}
		if q == nil || len(c.g.Players[0].Quests) == 0 {
			t.Fatalf("%.1f s: no goal", c.g.Now)
		}
		if first := c.g.Players[0].Quests[0].Id; first != q.key {
			t.Fatalf("%.1f s: the first on the screen is %s, not %s", c.g.Now, first, q.key)
		}
		if !laid && c.r.questDone("steam") {
			if laid = true; c.r.have(coal) < int(c.r.ch.Reserve.N) {
				t.Errorf("the reserve is not there: %d coal", c.r.have(coal))
			}
		}
	}
	if !c.r.s.Done {
		t.Fatal("never came to the end:\n", c.tail(20))
	}
	depart := 0.0
	for _, l := range c.log {
		if strings.Contains(l, " help:") {
			helps++
			t.Log(l)
		}
		if strings.HasSuffix(strings.TrimSpace(l), " depart") && depart == 0 {
			fmt.Sscanf(strings.TrimSpace(l), "%f", &depart)
		}
	}
	t.Logf("left at %.0f s, %d helps on the whole way", depart, helps)
	if helps > 4 {
		t.Errorf("%d helps for those who are about it all the time", helps)
	}
	seen := map[string]bool{}
	for i := range c.r.ch.Quests {
		q := &c.r.ch.Quests[i]
		for k := range q.Steps {
			h := q.Steps[k].Help
			if q.Side {
				continue
			}
			if k > 0 && q.Steps[k-1].S > 0 && len(h) == 0 && q.Steps[k].Say != "" {
				continue // to brake is a matter of seconds: whoever stands is sent on by the quest before
			}
			if len(h) != 2 || seen[h[0]] || seen[h[1]] || h[0] == h[1] {
				t.Errorf("%s.%d: help %v", q.ID, k, h)
				continue
			}
			seen[h[0]], seen[h[1]] = true, true
			if voice := strings.HasPrefix(h[0], "vira."); voice == (q.ID == "wake") {
				t.Errorf("%s.%d: %s, and Vira is not heard before the radio", q.ID, k, h[0])
			}
		}
	}
}

// Who gets nowhere hears of it after 40 seconds, once more after 40 more, and no third time.
func TestHelpWhenStuck(t *testing.T) {
	at := map[string][]float64{}
	c := newPair(t, 4, 2, 0.5, "")
	for i := range c.r.ch.Quests {
		q := &c.r.ch.Quests[i]
		if q.Side || q.ID == "wake" || q.ID == "ride" || q.ID == "go_on" {
			continue // the first lets one go on alone, on the way the train itself goes
		}
		for !c.r.s.Quests[i].On && c.g.Now < 1500 {
			c.tick(t, nil)
		}
		step, from, n := c.r.s.Quests[i].Step, c.g.Now, len(c.log)
		// Both stand and look, nobody is after them.
		for c.g.Now < from+200 {
			for len(c.r.mons) > 0 {
				c.r.vanish(c.r.mons[0])
			}
			for _, p := range c.g.Players {
				hero(p).HP, hero(p).calm = 1e6, 99
			}
			c.r.s.Quests[i].T = min(c.r.s.Quests[i].T, 60) // a second one is not let off here
			c.tick(t, func(int, *bot) {})
			if c.r.s.Quests[i].Done || c.r.s.Quests[i].Step != step {
				break
			}
		}
		for _, l := range c.log[n:] {
			var now float64
			if k := strings.Index(l, " help:"); k > 0 {
				fmt.Sscanf(strings.TrimSpace(l), "%f", &now)
				at[q.ID] = append(at[q.ID], now-from)
			}
		}
		if c.r.s.Quests[i].Done || c.r.s.Quests[i].Step != step {
			continue // it went on by itself
		}
		v := at[q.ID]
		if len(v) != 2 || v[0] < 39 || v[0] > 60 || v[1]-v[0] < 39 {
			t.Errorf("%s: help at %.0f", q.ID, v)
		}
	}
	t.Log(at)
	if len(at) < 5 {
		t.Errorf("looked only at %d goals", len(at))
	}
}

// Every refusal of the chapter that asks for a thing says where that thing is.
func TestRefusalSaysWhere(t *testing.T) {
	where := map[string][2]string{
		"handbrake": {"останньому вагоні", "последнем вагоне"}, "saw": {"верстаку", "верстаке"}, "saw_mate": {"напарника", "напарника"}, "saw_box": {"скрині", "сундуке"}, "needs_nails": {"верстаку", "верстаке"},
		"needs_plank": {"верстаку", "верстаке"}, "near_workbench": {"останньому вагоні", "последнем вагоне"}, "needs_wood": {"лісі", "лесу"},
		"fuel": {"лісі", "лесу"}, "pressure": {"топку", "топку"}, "not_yours": {"лавці", "лавке"}, "place": {"раму", "раму"},
		"bag": {"скриню", "сундук"}, "blocked": {"перед паровозом", "перед паровозом"}, "ammo": {"верстаку", "верстаке"},
	}
	for i, l := range []string{"uk", "ru"} {
		raw, err := os.ReadFile("../../../data/i18n/" + l + "/names.json")
		if err != nil {
			t.Fatal(err)
		}
		var names map[string]string
		if err := json.Unmarshal(raw, &names); err != nil {
			t.Fatal(err)
		}
		for k, w := range where {
			if s := names["fail."+k]; !strings.Contains(s, w[i]) {
				t.Errorf("%s fail.%s: no %q in %q", l, k, w[i], s)
			}
		}
	}
}

// Who stands in the queue has a suitcase; the bit goes out in the tick the suitcase falls.
func TestQueueHasCases(t *testing.T) {
	c := newPair(t, 3, 2, 0.5, "")
	stood, fell := 0, 0
	for c.g.Now < 600 && fell == 0 {
		c.tick(t, nil)
		for _, e := range c.r.mons {
			if q := mon(e).Mode == modeQueue; q != (e.State&monCase != 0) {
				t.Fatalf("%.1f: mode %d, state %d", c.g.Now, mon(e).Mode, e.State)
			} else if q {
				stood++
			} else if stood > 0 && mon(e).Mode == modeCome {
				fell++
			}
		}
	}
	if stood == 0 || fell == 0 {
		t.Fatalf("stood %d, went %d", stood, fell)
	}
}

// Who falls inside the moving train is still on it: the goal does not send them to look for the train.
func TestDownOnTheTrain(t *testing.T) {
	c := newPair(t, 4, 2, 0.8, "")
	i := c.r.ch.quest("go_on")
	q := &c.r.s.Quests[i]
	for c.g.Now < 900 && !(q.On && q.Step == 1 && c.r.moving()) {
		c.tick(t, nil)
	}
	b := c.g.Players[1]
	hero(b).Down, b.Rooted = 0.01, true
	idle := func(int, *bot) {}
	for range 2 * game.Rate {
		c.tick(t, idle)
	}
	if hero(b).Down == 0 || b.Frame == 0 {
		t.Fatal("does not lie on the train")
	}
	if q.Step != 1 {
		t.Fatalf("one is down, and the goal is go_on.%d", q.Step)
	}
	c.g.Put(b, 0, b.WX+3, c.g.Floor(b.WX+3, b.WZ), b.WZ)
	for range game.Rate {
		c.tick(t, idle)
	}
	if q.Step != 0 {
		t.Error("one is out in the snow, and the goal does not call them back")
	}
}

// The tree is for the saw only: the axe is refused with the place of the saw, the goal leads to it,
// and once there is one the goal is the trunk and nobody speaks of the workbench again.
func TestTreeNeedsTheSaw(t *testing.T) {
	c := newPair(t, 4, 2, 0.8, "")
	i := c.r.ch.quest("tree")
	q := &c.r.s.Quests[i]
	for c.g.Now < 900 && !q.On {
		c.tick(t, nil)
	}
	r, a, b := c.r, c.g.Players[0], c.g.Players[1]
	step := func(sec float64) {
		for end := c.g.Now + sec; c.g.Now < end; {
			for len(r.mons) > 0 {
				r.vanish(r.mons[0])
			}
			hero(a).HP, hero(b).HP = 1e6, 1e6
			c.tick(t, func(int, *bot) {})
		}
	}
	for _, p := range c.g.Players {
		take(p.Self.Slots, r.d.saw, count(p.Self.Slots, r.d.saw))
	}
	take(a.Self.Slots, r.d.axe, 1)
	put(a.Self.Slots, r.d.axe, 1, 1)
	stand := func(p *game.Player, side float32) {
		c.g.Put(p, 0, r.tree.X+side, c.g.Floor(r.tree.X+side, r.tree.Z), r.tree.Z)
	}
	press := func(p *game.Player) {
		hero(p).cool = 0
		c.g.Do(p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: r.tree.ID})
	}
	stand(a, 1.4)
	stand(b, -1.4)
	step(1)
	if q.Step != 0 {
		t.Fatalf("no saw, and the goal is tree.%d", q.Step)
	}
	if press(a); hero(a).hands.on {
		t.Fatal("sawn with an axe")
	}
	put(b.Self.Slots, r.d.saw, 1, 1)
	if step(1); q.Step != 1 {
		t.Fatalf("they have the saw, and the goal is tree.%d", q.Step)
	}
	c.g.Put(b, 0, b.X, b.Y, b.Z-12)
	if press(a); hero(a).hands.on {
		t.Fatal("sawn with a saw that is far away")
	}
	stand(b, -1.4)
	press(a)
	press(b)
	n := len(c.log)
	if step(10); !hero(a).hands.on || !hero(b).hands.on || r.s.Saw < 0.3 || r.s.Saw > 0.6 {
		t.Fatalf("%.2f in ten seconds by two", r.s.Saw)
	}
	hero(b).hands = hands{}
	c.g.Put(b, 0, b.X, b.Y, b.Z+3)
	r.s.Saw = 0 // the whole trunk alone takes longer than Vira waits
	if step(41.5); !hero(a).hands.on {
		t.Fatal("one alone does not go on")
	}
	for _, l := range c.log[n:] {
		if strings.Contains(l, "help:") {
			t.Error("helped while they saw: ", l)
		}
	}
}

// The ticket is a moment, not a riddle: the halves are in hand by themselves, and whatever the two do
// the step is over in ten seconds.
func TestTicketIsNoRiddle(t *testing.T) {
	stay := func(*pair, *game.Player) {}
	for name, do := range map[string]func(c *pair, p *game.Player){
		"stand": stay,
		"apart": func(c *pair, p *game.Player) { c.g.Put(p, 2, 0, 1.05, 6*float32(p.Hero)-3) },
		"away":  func(c *pair, p *game.Player) { c.g.Put(p, 1+2*p.Hero, 0, c.r.d.train.Frames[2*p.Hero].Floor, 0) },
		"hide":  func(c *pair, p *game.Player) { p.Self.Held = 0 },
		"drop":  func(c *pair, p *game.Player) { take(p.Self.Slots, c.r.d.tickets[p.Hero&1], 1) },
		"one off": func(c *pair, p *game.Player) {
			if p.Hero == 1 && p.Online {
				c.g.Quit(p)
			}
		},
	} {
		c := newPair(t, 5, 2, 0.5, "")
		q := &c.r.s.Quests[0]
		for c.g.Now < 60 && q.Step == 0 {
			c.tick(t, nil)
		}
		for _, p := range c.g.Players {
			if p.Self.Held != c.r.d.tickets[p.Hero&1] {
				t.Errorf("%s: %s has no ticket in hand", name, p.Name)
			}
		}
		from := c.g.Now
		for c.g.Now < from+30 && !q.Done {
			for _, p := range c.g.Players {
				do(c, p)
			}
			c.tick(t, func(int, *bot) {})
		}
		if d := c.g.Now - from; d < 3.9 || d > 10 {
			t.Errorf("%s: %.1f s", name, d)
		}
		for _, p := range c.g.Players {
			if c.r.ticket(p.Self.Held) {
				t.Errorf("%s: %s still has the ticket before their eyes", name, p.Name)
			}
		}
	}
}

// After the scene the hand is what it was, and never the ticket: also for whoever took it with an
// empty hand, or finds it when it is over.
func TestTicketGoesAway(t *testing.T) {
	c := newPair(t, 5, 2, 0.5, "")
	r, a, b := c.r, c.g.Players[0], c.g.Players[1]
	half := func(p *game.Player) uint16 { return r.d.tickets[p.Hero&1] }
	for _, p := range c.g.Players {
		put(p.Self.Slots, half(p), 1, 1)
		put(p.Self.Slots, r.d.axe, 1, 1)
		put(p.Self.Slots, r.d.flashlight, 1, 1)
	}
	for _, w := range []struct {
		name            string
		was, held, want uint16
	}{
		{"had the axe", r.d.axe, half(a), r.d.axe},
		{"empty hand", 0, half(a), r.d.flashlight},
		{"it was the ticket", half(a), half(a), r.d.flashlight},
		{"gave it away", r.d.saw, half(a), r.d.flashlight},
		{"took the axe itself", r.d.flashlight, r.d.axe, r.d.axe},
	} {
		hero(a).was, a.Self.Held = w.was, w.held
		r.halves(false)
		if a.Self.Held != w.want {
			t.Errorf("%s: %d in hand, want %d", w.name, a.Self.Held, w.want)
		}
	}
	take(a.Self.Slots, r.d.flashlight, count(a.Self.Slots, r.d.flashlight))
	hero(a).was, a.Self.Held = 0, half(a)
	if r.halves(false); a.Self.Held != 0 {
		t.Errorf("no lamp: %d in hand", a.Self.Held)
	}
	take(b.Self.Slots, half(b), count(b.Self.Slots, half(b)))
	r.s.Quests[0].On, r.s.Quests[0].Done = true, true
	r.s.Quests[1].On = true
	b.Self.Held = 0
	e := r.lay(half(b), 1, b.Frame, b.X, b.Y, b.Z, 0)
	if !r.take(b, e) || b.Self.Held != 0 {
		t.Errorf("found late: %d in hand", b.Self.Held)
	}
}

// A hint of one step is not shown on the next one: where a quest has several, each has its own or none.
func TestStepHints(t *testing.T) {
	raw, err := os.ReadFile("../../../data/i18n/uk/story.json")
	if err != nil {
		t.Fatal(err)
	}
	var words map[string]string
	if err := json.Unmarshal(raw, &words); err != nil {
		t.Fatal(err)
	}
	if h, ok := words["quest.ch1.wake.1.hint"]; !ok || h == words["quest.ch1.wake.hint"] || strings.Contains(h, "лавці") {
		t.Errorf("the second step of the ticket says %q", h)
	}
	if h, ok := words["quest.ch1.windows.2.hint"]; !ok || h != "" {
		t.Errorf("with the boards in hand they are sent to the workbench: %q", h)
	}
}

// What Vira says to those who are stuck is for one step: it is not heard once the step is done,
// nor while they are about it, even if it already waited for the air.
func TestHelpIsNotLate(t *testing.T) {
	c := newPair(t, 4, 2, 0.5, "")
	for c.g.Now < 3 {
		c.tick(t, nil)
	}
	r, a, n := c.r, &c.r.s.Air, 0
	ask := talk{}
	for i := range r.ch.Quests {
		q := &r.ch.Quests[i]
		for k := range q.Steps {
			for h, key := range q.Steps[k].Help {
				if !strings.HasPrefix(key, "vira.") {
					continue
				}
				n++
				// heard: the help waits for the end of another word, something happens, the air is free.
				heard := func(asked bool, then func(s *questState)) bool {
					for j := range r.s.Quests {
						r.s.Quests[j] = questState{On: j <= i, Done: j < i}
					}
					s := &r.s.Quests[i]
					s.Step, s.Told, s.Idle, s.Near = k, h, helpAt, 0.01
					clear(a.Said)
					a.Queue, a.Free, r.worked, r.talker.last = nil, r.g.Now+5, -99, nil
					if asked {
						a.Said["answer"], a.Said["asked"] = -99, -99
						r.vira("answer", nil)
					} else {
						r.stuck(q, s)
					}
					if len(a.Queue) != 1 || a.Queue[0].Key != key {
						t.Fatalf("%s: asked %v, in the queue %+v", key, asked, a.Queue)
					}
					ask = a.Queue[0]
					then(s)
					r.speak(false)
					a.Free = r.g.Now - 5
					r.speak(false)
					return len(r.talker.last) > 0
				}
				next := func(s *questState) {
					if s.Step++; s.Step == len(q.Steps) {
						s.Step, s.Done = k, true
					}
				}
				for _, asked := range []bool{false, true} {
					if asked && i <= r.ch.quest(r.ch.Radio) {
						continue // there is nobody to ask yet
					}
					if !heard(asked, func(*questState) {}) {
						t.Errorf("%s (asked %v) is never heard", key, asked)
					}
					if heard(asked, next) {
						t.Errorf("%s (asked %v) is heard after its step: %+v", key, asked, ask)
					}
				}
				if heard(false, func(*questState) { r.worked = r.g.Now }) {
					t.Errorf("%s is heard while they are about it", key)
				}
			}
		}
	}
	if t.Logf("%d words", n); n < 20 {
		t.Errorf("only %d words", n)
	}
}

// A line that sends them for the axe is left out when there is one; the scene still comes to its end.
func TestLateLineIsLeftOut(t *testing.T) {
	for _, late := range []bool{false, true} {
		c := newPair(t, 4, 2, 0.5, "")
		for c.g.Now < 3 {
			c.tick(t, nil)
		}
		r, a := c.r, &c.r.s.Air
		s := r.talker.byID["second"]
		a.Queue, a.Free, r.talker.last = nil, 0, nil
		r.s.Fired["done:axe"] = late
		r.begins(s, nil)
		for range 40 {
			r.g.Now++
			r.speak(false)
		}
		said := false
		for _, l := range r.talker.last {
			said = said || l.key == "scene.ch1.second.6"
		}
		if said == late {
			t.Errorf("axe in hand %v, sent for it %v", late, said)
		}
		if !r.s.Fired["after:second"] {
			t.Errorf("axe in hand %v: the scene has no end", late)
		}
	}
}

// The goal counts what the needle shows: the dial in the cab ends with 16, not with 100.
func TestPressureOnTheDial(t *testing.T) {
	c := newPair(t, 4, 2, 0.5, "")
	r := c.r
	i := r.ch.quest("steam")
	for j := range r.s.Quests {
		r.s.Quests[j] = questState{On: j <= i, Done: j < i}
	}
	s := &r.s.Quests[i]
	s.Step = 1
	for _, w := range [][2]int{{0, 0}, {20, 3}, {44, 6}, {45, 7}, {90, 7}} {
		s.N = w[0]
		r.showQuests()
		for _, q := range r.quest {
			if q.Id == "ch1.steam" && (q.Need != 7 || int(q.N) != w[1]) {
				t.Errorf("at %d%% the goal says %d of %d", w[0], q.N, q.Need)
			}
		}
		if len(r.quest) == 0 {
			t.Fatal("no goal")
		}
	}
}

// Whoever pressed the button of the radio hears at once that the other one is waited for, and
// again as long as it takes; with both hands on it the goal is another one at once.
func TestRadioWaitsForTheOther(t *testing.T) {
	c := newPair(t, 4, 2, 0.5, "")
	i := c.r.ch.quest("radio")
	q := &c.r.s.Quests[i]
	idle := func(int, *bot) {}
	for c.g.Now < 300 && !q.On {
		c.tick(t, nil)
	}
	if !q.On {
		t.Fatal("no radio")
	}
	turns := func() (n int) {
		for _, l := range c.log {
			if strings.Contains(l, " turn") {
				n++
			}
		}
		return
	}
	was := turns()
	c.r.touched(c.r.gauges.radio.Type, c.g.Players[0])
	for range game.Rate {
		c.tick(t, idle)
	}
	if q.Step != 1 || turns() != was+1 {
		t.Fatalf("a second after the first one: step %d, told %d times", q.Step, turns()-was)
	}
	for range 13 * game.Rate {
		c.tick(t, idle)
	}
	if !q.Done && turns() < was+2 {
		t.Error("they are told once and never again")
	}
	c.r.touched(c.r.gauges.radio.Type, c.g.Players[1])
	for range game.Rate / 2 {
		c.tick(t, idle)
	}
	if !q.Done {
		t.Error("both pressed and the goal is the same")
	}
	if _, s := c.r.current(); s == q {
		t.Error("no next goal")
	}
}

// Nobody fells a whole tree for the last one or two logs: the tree before gives them too.
func TestNoTreeForOneLog(t *testing.T) {
	for _, w := range [][3]int{{8, 3, 12}, {7, 3, 12}, {6, 3, 9}, {9, 3, 12}, {10, 3, 13}, {9, 2, 12}, {4, 6, 12}, {0, 3, 3}} {
		c := newPair(t, 4, 2, 0.5, "")
		for c.g.Now < 300 && !c.r.s.Quests[c.r.ch.quest("wood")].On {
			c.tick(t, nil)
		}
		r, p := c.r, c.g.Players[0]
		for _, o := range c.g.Players {
			take(o.Self.Slots, r.d.wood, count(o.Self.Slots, r.d.wood))
		}
		for i := range r.fix {
			for _, e := range r.fix[i] {
				take(fixed(e).Slots, r.d.wood, count(fixed(e).Slots, r.d.wood))
			}
		}
		r.s.Stoked = 0
		put(p.Self.Slots, r.d.wood, uint16(w[0]), 10)
		i := slices.IndexFunc(c.g.Objects, func(o game.Object) bool {
			d := r.kinds[o.Type]
			return o.State == 0 && d != nil && d.gives == r.d.wood && int(d.N) == w[1]
		})
		if i < 0 {
			t.Fatalf("nothing gives %d", w[1])
		}
		o := &c.g.Objects[i]
		c.g.Put(p, 0, o.X+o.R+0.3, 0, o.Z)
		c.g.SetObject(i, 0, 1)
		hero(p).cool = 0
		r.work(p, i)
		if n := r.have(r.d.wood); n != w[2] {
			t.Errorf("%d in the bag and a tree of %d: %d, want %d", w[0], w[1], n, w[2])
		}
	}
}

// One log is two planks, that is a shield: with them in hand nobody is asked to saw more.
func TestPlanksInHand(t *testing.T) {
	for _, own := range []bool{true, false} {
		c := newPair(t, 4, 2, 0.5, "")
		r, p := c.r, c.g.Players[0]
		i := r.ch.quest("windows")
		st, s := &r.ch.Quests[i].Steps[1], &questState{On: true, Step: 1}
		if n := r.progress(st, s); n >= int(st.N) {
			t.Fatalf("done with nothing: %d", n)
		}
		if own {
			r.s.Crafted["plank"] = 1
		} else {
			put(p.Self.Slots, r.plank(), 2, 10)
		}
		if n := r.progress(st, s); n < int(st.N) {
			t.Errorf("sawn %v, two planks and still %d of %d", own, n, st.N)
		}
	}
}

// What is said to a train that stands is not said to one that goes: not from the queue, nor to who asks.
func TestNoStopWordsOnTheWay(t *testing.T) {
	c := newPair(t, 4, 2, 0.5, "")
	for c.g.Now < 10 {
		c.tick(t, nil)
	}
	r, a := c.r, &c.r.s.Air
	for _, w := range []struct {
		id   string
		step int
	}{{"ride", 0}, {"go_on", 1}} {
		i := r.ch.quest(w.id)
		for j := range r.s.Quests {
			r.s.Quests[j] = questState{On: j <= i, Done: j < i}
		}
		q, s := &r.ch.Quests[i], &r.s.Quests[i]
		s.Step = w.step
		for _, going := range []bool{false, true} {
			for _, how := range []string{"remind", "long_stop", "ask"} {
				clear(a.Said)
				a.Said["answer"], a.Said["asked"] = -99, -99
				a.Queue, a.Free, r.worked, r.talker.last, r.s.Engine.V = nil, 0, -99, nil, 0
				switch how {
				case "remind":
					s.Told, s.Idle, s.Near = 0, helpAt, 0.01
					r.stuck(q, s)
				case "long_stop":
					r.vira("long_stop", nil)
				}
				if going {
					r.s.Engine.V = 5
				}
				if how == "ask" {
					r.vira("answer", nil)
				}
				if len(a.Queue) != 1 {
					t.Fatalf("%s, %s: %+v", w.id, how, a.Queue)
				}
				a.Free = r.g.Now - 5
				r.speak(false)
				key := ""
				if l := r.talker.last; len(l) > 0 {
					key = l[0].key
				}
				stands := strings.HasPrefix(key, "vira.help.") || strings.HasPrefix(key, "vira.long_stop")
				if stands == going || how == "ask" && key == "" {
					t.Errorf("%s, %s, going %v: %q", w.id, how, going, key)
				}
			}
		}
	}
}

// The rule of the night is told when they first see who comes, not after they have left; who left
// before that hears it on the way, and nobody hears it twice.
func TestRuleComesFirst(t *testing.T) {
	c := newPair(t, 4, 2, 0.5, "")
	when := map[string]float64{}
	n := map[string]int{}
	left := 0.0
	for c.g.Now < 900 && !c.r.s.Fired["stop:fallen"] {
		c.tick(t, nil)
		for _, l := range c.r.talker.last {
			if when[l.key] == 0 {
				when[l.key] = l.at
			}
		}
		if left == 0 && c.r.s.Fired["depart"] {
			left = c.g.Now
		}
	}
	for _, l := range c.r.talker.last {
		n[l.key]++
	}
	t.Logf("queue %.0f, rule %.0f %.0f, left %.0f, red %.0f", when["scene.ch1.queue.4"], when["scene.ch1.go.2"], when["scene.ch1.go.3"], left, when["scene.ch1.red.1"])
	if n["scene.ch1.go.2"] != 1 || n["scene.ch1.go.3"] != 1 || n["scene.ch1.red.1"] != 1 {
		t.Errorf("said %d, %d and %d times", n["scene.ch1.go.2"], n["scene.ch1.go.3"], n["scene.ch1.red.1"])
	}
	if d := when["scene.ch1.go.1"] - left; d < 0 || d > 6 {
		t.Errorf("they left, and Vira is glad %.0f s later", d)
	}
	c.r.s.Engine.S = 329
	if c.r.past("ride:330") || !c.r.past("ride:320") || c.r.past("") {
		t.Error("the words for the signal do not end at the signal")
	}
	if c.r.s.Fired["after:rule"] && when["scene.ch1.go.3"] > left {
		t.Error("the rule is told after they left")
	}
}
