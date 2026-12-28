package rules

import (
	"flag"
	"fmt"
	"math/rand"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

var (
	passSeeds = flag.Int("pass", 1, "seeds of TestPass for every kind of a crew")
	passFrom  = flag.Int("pass-from", 1, "the first of them")
)

// trip is a game of chapter 4 with bots.
type trip struct {
	g    *game.Game
	r    *Rules
	c    *pass
	bots []*bot
	log  []string
	at   map[string]float64
}

func newTrip(t testing.TB, seed int64, heroes int, save string) *trip {
	x := &trip{r: New(), at: map[string]float64{}}
	x.r.talker.tape = true
	g, err := game.New(os.DirFS("../../.."), x.r, seed, save)
	if err != nil {
		t.Fatal(err)
	}
	x.g = g
	x.r.Log = func(what string, p *game.Player) {
		x.log = append(x.log, fmt.Sprintf("%6.1f s%4.0f %s", g.Now, x.r.s.Engine.S, what))
		if _, ok := x.at[what]; !ok {
			x.at[what] = g.Now
		}
	}
	if g.World.Chapter != 4 {
		g.Travel(4)
		if err := g.Advance(); err != nil {
			t.Fatal(err)
		}
	}
	x.r.ways()
	x.c = x.r.play.(*pass)
	for i := range heroes {
		p := g.Enter(string(rune('a'+i)), uint8(i))
		x.bots = append(x.bots, &bot{g: g, r: x.r, p: p, skill: 0.5, target: -1, rnd: rand.New(rand.NewSource(seed*7 + int64(i)))})
	}
	return x
}

func (x *trip) step(t testing.TB) {
	alone := x.r.online() < 2
	for i, b := range x.bots {
		if h := hero(b.p); h.Down > 0 || !b.p.Online {
			continue
		}
		b.from()
		if m := x.r.mate(b.p); m != nil && hero(m).Down > 0 {
			if b.step(m.Frame, m.X, m.Z, 1.2, true) && !hero(b.p).hands.on {
				b.do(proto.Act{Do: proto.DoRevive, Has: proto.ActHasId, Id: m.ID})
			}
		} else if !b.fight() {
			x.c.play(b, i == 0 || alone, alone)
		}
		b.settle()
	}
	if err := x.g.Advance(); err != nil {
		t.Fatal(err)
	}
}

// until plays on until ok, at most so many seconds.
func (x *trip) until(t testing.TB, what string, sec float64, ok func() bool) {
	t.Helper()
	for end := x.g.Now + sec; !ok(); x.step(t) {
		if x.g.Now > end {
			t.Fatalf("%s: not in %.0f s. %s\n%s", what, sec, x.state(), strings.Join(x.log[max(0, len(x.log)-40):], "\n"))
		}
	}
}

func (x *trip) state() string {
	e := x.r.s.Engine
	q, s := x.r.current()
	name := "none"
	if q != nil {
		name = fmt.Sprintf("%s.%d", q.ID, s.Step)
	}
	return fmt.Sprintf("stage %d, quest %s, S %.0f V %.1f fire %.0f P %.0f water %.0f, fuel %.0f of %.0f, water needed %.0f, gap %.0f, phase %d", x.c.s.Stage, name, e.S, e.V, e.Fire, e.Pressure, e.Water, x.c.fuel(), x.c.fuelNeed, x.c.waterNeed, x.c.s.Gap, x.r.s.Phase)
}
func (x *trip) stage(n int) func() bool { return func() bool { return x.c.s.Stage == n } }
func (x *trip) done() bool              { return x.r.s.Done }

// Two, and one, and nothing built on the train: from the tunnel to the way down.
//
//	go test ./internal/rules -run TestPass$ -pass 20
func TestPass(t *testing.T) {
	for _, heroes := range []int{2, 1} {
		var all []float64
		downs, caught := 0, 0
		for k := range *passSeeds {
			seed := int64(*passFrom + k)
			x := newTrip(t, seed, heroes, "")
			x.until(t, fmt.Sprintf("%d heroes, seed %d", heroes, seed), 30*60, x.done)
			tick(t, x.g, 1)
			for i := range x.r.s.Quests {
				if !x.r.s.Quests[i].Done {
					t.Errorf("seed %d: %s is open at the end", seed, x.r.ch.Quests[i].ID)
				}
			}
			downs += x.r.s.Stats.Downs
			caught += x.c.s.Caught + x.c.s.Miss
			all = append(all, x.g.Now)
			if k == 0 {
				for _, w := range []string{"warned", "ev:stopped", "locked", "booth", "ev:stocked", "left", "ev:behind", "away"} {
					t.Logf("%d heroes: %-10s %5.0f s", heroes, w, x.at[w])
				}
			}
		}
		slices.Sort(all)
		t.Logf("%d heroes, %d games: all came, %.1f–%.1f min, middle %.1f; fell %d, missed or caught %d", heroes, len(all), all[0]/60, all[len(all)-1]/60, all[len(all)/2]/60, downs, caught)
	}
}

// The lantern is seen in time: whoever brakes two seconds later still stops before the points.
func TestSwitchSeen(t *testing.T) {
	x := newTrip(t, 1, 2, "")
	x.c.s.Wait = false
	e := &x.r.s.Engine
	e.S, e.V, e.Fire, e.Pressure, e.Throttle, e.Brake = 480, 14, 90, 90, 100, 0
	x.r.s.Phase = proto.PhaseRide
	for x.c.s.Stage == stageRun {
		if err := x.g.Advance(); err != nil {
			t.Fatal(err)
		}
	}
	if d := x.c.def.Switch.At - e.S; d < 180 {
		t.Fatalf("warned %.0f m before the points", d)
	}
	if x.c.repeater == nil || x.c.repeater.State != pointsWrong || x.c.pointer.State != pointsWrong || x.c.man == nil || x.c.man.State != 1 {
		t.Fatal("nobody shows it")
	}
	tick(t, x.g, 2)
	g := x.bots[0].p
	x.g.Put(g, 1, 0.3, 1.05, -1.7)
	x.g.Do(g, &proto.Act{Do: proto.DoBrake, Has: proto.ActHasN, N: 100})
	tick(t, x.g, 15)
	if e.V != 0 || x.c.s.Stage != stageWarned || x.c.s.Miss != 0 {
		t.Fatal(x.state())
	}
	t.Logf("warned at %.0f m, stands %.0f m before the points", x.c.def.Switch.Warn, x.c.def.Switch.At-e.S)
}

// Nobody brakes: the train stops by itself before the dead end, and then stands at the signal
// with everything they had.
func TestSwitchMissed(t *testing.T) {
	x := newTrip(t, 2, 2, "")
	coal, _ := x.r.d.item("coal")
	put(x.bots[0].p.Self.Slots, coal, 7, 10)
	top := float32(0)
	for x.c.s.Miss == 0 {
		if err := x.g.Advance(); err != nil {
			t.Fatal(err)
		}
		x.r.s.Engine.Fire = max(x.r.s.Engine.Fire, 60)
		top = max(top, x.r.s.Engine.S)
		if x.g.Now > 400 {
			t.Fatal(x.state())
		}
	}
	if top > x.c.def.Switch.At+0.1 {
		t.Fatalf("the head went to %.1f, the points are at %.0f", top, x.c.def.Switch.At)
	}
	tick(t, x.g, 1)
	if s := x.r.s.Engine.S; s != 760 || x.r.s.Stop != 1 || count(x.bots[0].p.Self.Slots, coal) != 7 || x.c.s.Stage != stageWarned {
		t.Fatalf("back at %.0f: %s", s, x.state())
	}
	x.until(t, "after a miss", 20*60, x.done)
}

// The latch: hands off for a while and the work is still there; once down, nothing moves it.
func TestLatch(t *testing.T) {
	x := newTrip(t, 3, 2, "")
	x.until(t, "stop", 200, func() bool { return x.r.s.Fired["ev:stopped"] })
	p := x.bots[1].p
	l := x.c.lever4
	x.g.Put(p, 0, l.X, 0, l.Z-1.2)
	x.g.Do(p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: l.ID})
	tick(t, x.g, 3)
	half := x.c.s.Lever
	if half < 0.3 || half > 0.6 {
		t.Fatalf("%.2f after 3 s", half)
	}
	x.g.Put(p, 0, l.X, 0, l.Z-3)
	tick(t, x.g, 3)
	if x.c.s.Lever > half+0.05 || x.c.s.Lever < half {
		t.Fatalf("%.2f without hands, it was %.2f", x.c.s.Lever, half)
	}
	x.g.Put(p, 0, l.X, 0, l.Z-1.2)
	x.g.Do(p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: l.ID})
	tick(t, x.g, 5)
	if x.c.s.Stage != stageLocked || l.State != pointsLocked || x.c.repeater.State != pointsLocked || hero(p).hands.on {
		t.Fatal(x.state())
	}
	tick(t, x.g, 15)
	if x.c.man != nil || l.State != pointsLocked {
		t.Fatal("he is still at it")
	}
}

// They braked at once and stand far from the lever: there and back on foot, slowly, and nobody
// wakes up in the car. Whom the train leaves behind the points does.
func TestLeverFar(t *testing.T) {
	x := newTrip(t, 7, 2, "")
	e := &x.r.s.Engine
	x.until(t, "warned", 200, x.stage(stageWarned))
	e.S, e.V, e.Throttle, e.Brake = 626, 0, 0, 100
	tick(t, x.g, 1)
	b, l := x.bots[1], x.c.lever4
	walk := func(what string, sec float64, frame uint8, px, pz float32, ok func() bool) {
		t.Helper()
		for end := x.g.Now + sec; !ok(); {
			if x.g.Now > end {
				t.Fatalf("%s: %.0f m from the train, %s", what, x.r.fromTrain(b.p.Entity), x.state())
			}
			b.from()
			b.step(frame, px, pz, 1.2, false)
			b.settle()
			if err := x.g.Advance(); err != nil {
				t.Fatal(err)
			}
			if x.at["lost"] != 0 {
				t.Fatalf("%s: in the car again, %s", what, x.state())
			}
		}
	}
	walk("there", 200, 0, l.X, l.Z, func() bool { return b.p.Frame == 0 && between(b.p.Entity, l) < 1.5 })
	far := x.r.fromTrain(b.p.Entity)
	if far < farAway+20 {
		t.Fatalf("the lever is only %.0f m from the train", far)
	}
	x.g.Do(b.p, &proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: l.ID})
	tick(t, x.g, 8)
	if x.c.s.Stage != stageLocked {
		t.Fatal(x.state())
	}
	tick(t, x.g, 20) // to look around
	if b.p.Frame != 0 {
		t.Fatalf("at the lever: in the car again, %s", x.state())
	}
	walk("back", 200, 2, 0, 2, func() bool { return b.p.Frame == 2 })
	if x.at["lost"] != 0 || e.S > 627 {
		t.Fatal(x.state())
	}
	t.Logf("%.0f m from the train and back, from %.0f to %.0f s", far, x.at["warned"], x.g.Now)

	x.g.Put(b.p, 0, l.X, 0, l.Z-3)
	e.S = 960
	tick(t, x.g, 18)
	if x.at["lost"] == 0 || b.p.Frame == 0 {
		t.Fatalf("left behind, %.0f m from the train", x.r.fromTrain(b.p.Entity))
	}
}

// Before the bridge the driver is told what is missing; the paper way is enough for the true one.
func TestBoothSays(t *testing.T) {
	x := newTrip(t, 4, 2, "")
	x.until(t, "booth", 600, x.stage(stageBooth))
	a, b := x.bots[0].p, x.bots[1].p
	e := &x.r.s.Engine
	for _, h := range []*game.Player{a, b} {
		for i := range h.Self.Slots {
			if x.r.burns(h.Self.Slots[i].Item) {
				h.Self.Slots[i] = proto.Slot{}
			}
		}
	}
	for _, f := range x.r.fix[1] {
		clear(fixed(f).Slots)
	}
	x.g.Put(a, 1, 0.2, 1.05, -1.7)
	go4 := func(want string) {
		t.Helper()
		hero(a).why = ""
		hero(a).failed = 0
		x.g.Do(a, &proto.Act{Do: proto.DoThrottle, Has: proto.ActHasN, N: 100})
		if hero(a).why != want || (want == "") != (x.c.s.Stage == stageLeft) {
			t.Fatalf("said %q, not %q. %s", hero(a).why, want, x.state())
		}
	}
	e.Fire, e.Pressure, e.Water, e.Hand = 30, 90, 100, false
	x.g.Put(b, 0, x.g.Pose[2].X+5, 0, x.g.Pose[2].Z)
	go4("mate")
	x.g.Put(b, 2, 0, 1.05, 0)
	go4("fuel_low")
	coal, _ := x.r.d.item("coal")
	put(b.Self.Slots, coal, 15, 10)
	e.Water = 20
	go4("water")
	e.Water, e.Pressure = 100, 50
	go4("pressure")
	e.Pressure = 70
	go4("")
	t.Logf("the way over takes %.0f of fuel with the margin, that is %.0f coal or %.0f wood, and %.0f of water", x.c.fuelNeed, x.c.fuelNeed/32, x.c.fuelNeed/14, x.c.waterNeed)
}

// The whistle by the points calls nobody: at the signal there is only the man with the lantern.
func TestWhistleAtSignal(t *testing.T) {
	for seed := int64(1); seed <= 6; seed++ {
		x := newTrip(t, seed, 2, "")
		x.until(t, "stop", 200, func() bool { return x.r.s.Fired["ev:stopped"] })
		p, w := x.bots[0].p, x.r.gauges.whistle
		x.g.Put(p, 1, w.X, 1.05, w.Z)
		x.g.Do(p, &proto.Act{Do: proto.DoWhistle})
		if tick(t, x.g, 0.1); x.r.s.Whistle <= 0 {
			t.Fatal("no whistle")
		}
		for range 120 {
			if tick(t, x.g, 0.5); x.r.count.attackers+x.r.count.inside > 0 {
				t.Fatalf("seed %d: one came to the whistle, %s", seed, x.state())
			}
		}
	}
}

// By the booth nobody comes until they took the first coal, however slow they are; then soon.
// Whoever only stands there meets them all the same.
func TestBoothOneTrouble(t *testing.T) {
	for _, take := range []bool{true, false} {
		x := newTrip(t, 5, 2, "")
		x.until(t, "booth", 600, x.stage(stageBooth))
		from, came := x.g.Now, 0.0
		wait := func(sec float64) {
			for end := x.g.Now + sec; x.g.Now < end && came == 0; tick(t, x.g, 0.5) {
				x.r.s.Engine.Fire = max(x.r.s.Engine.Fire, 40)
				if x.r.count.attackers+x.r.count.inside > 0 {
					came = x.g.Now - from
				}
			}
		}
		wait(110)
		if came != 0 || x.c.s.Fed {
			t.Fatalf("took %v: they came after %.0f s, nothing was taken", take, came)
		}
		if take {
			from = x.g.Now
			coal, _ := x.r.d.item("coal")
			put(x.bots[1].p.Self.Slots, coal, 1, 10)
		}
		wait(150)
		if came == 0 || take && (came < 15 || came > 60) {
			t.Fatalf("took %v: they came after %.0f s, %s", take, came, x.state())
		}
		t.Logf("took %v: they came %.0f s after", take, came)
	}
}

// chasing brings two to the climb with the empty one behind them.
func chasing(t *testing.T, seed int64, heroes int, save string) *trip {
	x := newTrip(t, seed, heroes, save)
	x.until(t, "the climb", 900, func() bool { return x.c.s.Stage == stageLeft && x.c.s.Seen && x.r.s.Engine.S > 1800 })
	return x
}

func (x *trip) brake() {
	p := x.bots[0].p
	x.g.Put(p, 1, 0.3, 1.05, -1.7)
	x.g.Do(p, &proto.Act{Do: proto.DoBrake, Has: proto.ActHasN, N: 100})
}

// They stop right on the climb: it comes nearer and does not catch at once; they go on and it falls behind.
func TestStopOnClimb(t *testing.T) {
	x := chasing(t, 5, 2, "")
	x.brake()
	for x.r.s.Engine.V > 0 {
		tick(t, x.g, 0.05)
	}
	at := x.c.s.Gap
	last := at
	for range 25 {
		tick(t, x.g, 1)
		d := &x.c.def.Chase
		fast := d.Speed
		if last > d.Max {
			fast = d.Come
		}
		if x.c.s.Gap >= last || last-x.c.s.Gap > fast+0.1 {
			t.Fatalf("from %.1f to %.1f in a second", last, x.c.s.Gap)
		}
		last = x.c.s.Gap
	}
	if x.c.s.Stage != stageLeft || x.c.empty == nil || x.c.empty.State != 1 {
		t.Fatal(x.state())
	}
	if len(x.r.mons) != 0 {
		t.Fatalf("%d without a ticket on the bridge", len(x.r.mons))
	}
	low := last
	x.until(t, "off again", 60, func() bool { low = min(low, x.c.s.Gap); return x.c.s.Gap > last+3 })
	t.Logf("gap %.0f m when they stopped, %.0f after 25 s, %.0f at the least", at, last, low)
	x.until(t, "the end", 600, x.done)
	if x.c.s.Caught != 0 {
		t.Fatal("caught")
	}
}

// Caught twice in a row: each time they wake at the booth with fuel around, and get over at last.
func TestCaughtTwice(t *testing.T) {
	for _, heroes := range []int{2, 1} {
		x := chasing(t, 6, heroes, "")
		for n := 1; n <= 2; n++ {
			// all is burnt, whatever was in the bags
			for _, p := range x.g.Players {
				for i := range p.Self.Slots {
					if x.r.burns(p.Self.Slots[i].Item) {
						p.Self.Slots[i] = proto.Slot{}
					}
				}
			}
			for _, f := range x.r.fix[1] {
				clear(fixed(f).Slots)
			}
			x.r.s.Engine.Fire, x.r.s.Engine.Pressure = 0, 0
			x.until(t, "caught", 400, func() bool { return x.c.s.Caught == n })
			if e := x.r.s.Engine; e.S != 1010 || x.r.s.Stop != 2 || x.c.s.Stage != stageBooth || x.c.empty != nil {
				t.Fatal(x.state())
			}
			for _, l := range x.r.fix[3] {
				if l.Type == x.r.d.lamp && l.State&buildOn == 0 {
					t.Fatal("dark at the booth")
				}
			}
			if x.c.lever4.State != pointsLocked {
				t.Fatal("the points moved")
			}
			tick(t, x.g, 0.5)
			if q, _ := x.r.current(); q == nil || q.ID != "stock" {
				t.Fatalf("no way on: %s", x.state())
			}
			x.until(t, "over again", 900, func() bool { return x.c.s.Stage == stageLeft && x.c.s.Seen })
		}
		x.until(t, "the end", 900, x.done)
	}
}

// A dry boiler on the climb: weak, but there is always a way on.
func TestDryBoiler(t *testing.T) {
	x := chasing(t, 7, 2, "")
	e := &x.r.s.Engine
	e.Water, e.Pressure = 0, 0
	from := x.g.Now
	x.until(t, "it stands", 120, func() bool { return e.V == 0 })
	stood := x.g.Now
	if x.c.s.Stage != stageLeft {
		t.Fatalf("caught before it stood: %s", x.state())
	}
	x.until(t, "it comes", 180, func() bool { return x.c.s.Caught > 0 })
	t.Logf("stands after %.0f s, caught %.0f s later", stood-from, x.g.Now-stood)
	if x.g.Now-stood < 30 {
		t.Error("no time to see what is wrong")
	}
	if e.Water < 50 || e.S > 1100 {
		t.Fatalf("not at the booth with water: %s", x.state())
	}
	x.until(t, "the end", 25*60, x.done)
	t.Logf("caught %d times, %s", x.c.s.Caught, x.state())
}

// A hot fire is seen in the window behind: with a good pressure it falls back into the fog, with
// a bad one it is there again, and from there on it takes as long as ever.
func TestPressureWinsDistance(t *testing.T) {
	x := newTrip(t, 6, 2, "")
	d, e := &x.c.def.Chase, &x.r.s.Engine
	x.until(t, "it is near", 900, func() bool { return x.c.s.Close })
	if x.c.s.Gap > d.Max {
		t.Fatalf("not seen near: %s", x.state())
	}
	hold := func(p float32, sec float64, ok func() bool) float64 {
		from := x.g.Now
		for !ok() {
			e.S, e.V, e.Pressure = 1500, 8, p
			tick(t, x.g, 0.05)
			if x.g.Now-from > sec {
				t.Fatalf("pressure %.0f, not in %.0f s: %s", p, sec, x.state())
			}
		}
		return x.g.Now - from
	}
	away := hold(d.Good+10, 40, func() bool { return x.c.s.Gap >= d.Far-0.1 })
	if x.c.empty.State != 0 {
		t.Error("it falls back and says it comes nearer")
	}
	back := hold(d.Good-10, 20, func() bool { return x.c.s.Gap <= d.Max+0.1 })
	e.V, e.Throttle, e.Brake = 0, 0, 100
	from := x.g.Now
	for x.c.s.Stage == stageLeft {
		e.V = 0
		tick(t, x.g, 0.05)
	}
	t.Logf("%.0f s to %.0f m, %.0f s back to %.0f, caught %.0f s after they stood", away, d.Far, back, d.Max, x.g.Now-from)
	if s := x.g.Now - from; s < 45 || s > 55 {
		t.Error("the time to put it right has changed")
	}
}

// The connection breaks on the bridge while the train stands: nothing comes nearer until both are
// back, and for a while after.
func TestLostInChase(t *testing.T) {
	x := chasing(t, 8, 2, "")
	x.brake()
	tick(t, x.g, 14)
	b := x.bots[1].p
	x.g.Quit(b)
	at := x.c.s.Gap
	tick(t, x.g, 90)
	if x.c.s.Gap != at || x.c.s.Stage != stageLeft {
		t.Fatalf("from %.1f to %.1f without one of them", at, x.c.s.Gap)
	}
	x.g.Enter("b", 1)
	if !b.Online || len(x.g.Players) != 2 {
		t.Fatal("b is not back")
	}
	tick(t, x.g, float64(x.c.def.Chase.Grace)-1)
	if x.c.s.Gap != at {
		t.Fatalf("no time to look around: %.1f, was %.1f", x.c.s.Gap, at)
	}
	tick(t, x.g, 5)
	if x.c.s.Gap >= at {
		t.Fatal("it waits for ever")
	}
	x.until(t, "the end", 900, x.done)
}

// Out of the door on the bridge there is only the car again.
func TestNoWayOut(t *testing.T) {
	x := chasing(t, 9, 2, "")
	p := x.bots[1].p
	s := x.g.Map.Rail.At(x.r.s.Engine.S - 10)
	x.g.Put(p, 0, s[0], 0, s[2])
	tick(t, x.g, 0.2)
	if p.Frame == 0 {
		t.Fatal("left on the bridge")
	}
}

// Two voices: the false one says «ти» and the true one «ви», and nothing but that tells them apart in words.
func TestTwoVoices(t *testing.T) {
	x := newTrip(t, 10, 2, "")
	var f struct {
		Lines []struct{ ID, Who, Text string }
	}
	if err := x.g.Data("voice", &f); err != nil {
		t.Fatal(err)
	}
	text := map[string]string{}
	for _, l := range f.Lines {
		text[l.ID] = l.Who + "|" + l.Text
	}
	n := 0
	for _, s := range x.r.talker.scenes {
		for _, l := range s.Lines {
			v, ok := text[l.Key]
			if !ok || !strings.HasPrefix(v, l.Who+"|") {
				t.Errorf("%s: %s in the scene, %q in voice.json", l.Key, l.Who, v)
			}
			if l.Who == "voice" {
				n++
			}
		}
	}
	if n < 4 {
		t.Errorf("only %d false lines", n)
	}
	x.until(t, "the end", 20*60, x.done)
	heard := map[string]bool{}
	for i, s := range x.r.talker.last {
		heard[s.key] = true
		if i > 0 && s.at < x.r.talker.last[i-1].till-0.06 {
			t.Errorf("%s begins over %s", s.key, x.r.talker.last[i-1].key)
		}
	}
	for _, k := range []string{"warned.1", "stopped.1", "stay.1", "stay.3", "booth.2", "behind.1", "behind.3", "empty.1", "empty.3", "away.1"} {
		if !heard["scene.ch4."+k] {
			t.Errorf("nobody heard %s", k)
		}
	}
}

func BenchmarkTickPass(b *testing.B) {
	x := newTrip(b, 1, 2, "")
	x.c.s.Wait = false
	x.r.s.Engine.S = 1800
	x.c.enter(stageLeft)
	x.c.s.Seen, x.c.s.Gap = true, 25
	for b.Loop() {
		x.r.s.Engine.S, x.c.s.Gap = 1800, 25
		if err := x.g.Advance(); err != nil {
			b.Fatal(err)
		}
	}
}

// The server is started again in the middle of the chase: the same distance, one empty train, no
// second man with a lantern, and the way goes on.
func TestSaveInChase(t *testing.T) {
	for _, stage := range []int{stageWarned, stageLeft} {
		x := newTrip(t, 11, 2, "")
		x.until(t, "the place", 900, func() bool {
			return x.c.s.Stage == stage && (stage == stageLeft && x.c.s.Seen || x.r.s.Engine.V == 0)
		})
		tick(t, x.g, 3)
		raw, err := x.g.Snapshot()
		if err != nil {
			t.Fatal(err)
		}
		path := filepath.Join(t.TempDir(), "save.json")
		if err := os.WriteFile(path, raw, 0o644); err != nil {
			t.Fatal(err)
		}
		y := newTrip(t, 11, 2, path)
		n := 0
		y.g.Each(proto.KindMonster, func(e *game.Entity) {
			if y.r.d.types[e.Type] != "passenger" {
				n++
			}
		})
		if *y.c.s != *x.c.s || n != 1 {
			t.Fatalf("%+v came back as %+v, %d of them", *x.c.s, *y.c.s, n)
		}
		y.until(t, "the end", 20*60, y.done)
	}
}

// An empty hand at the fire: they are told that the other one has the fuel, and the other one
// that the fire waits; with nothing at all it is another word, on the way not "go and cut wood".
func TestFuelMate(t *testing.T) {
	x := newTrip(t, 3, 2, "")
	x.until(t, "stop", 200, func() bool { return x.r.s.Fired["ev:stopped"] })
	p, m, f := x.bots[0].p, x.bots[1].p, x.r.gauges.fire
	for _, o := range x.g.Players {
		clear(o.Self.Slots)
	}
	for _, e := range x.r.fix[1] {
		clear(fixed(e).Slots)
	}
	ask := func() (string, float64) {
		x.g.Put(p, 1, f.X, 1.05, f.Z+1)
		x.g.Do(p, &proto.Act{Do: proto.DoStoke})
		return hero(p).why, hero(m).fetch
	}
	if why, _ := ask(); why != "fuel" {
		t.Errorf("nobody has any at a stop: %q", why)
	}
	x.r.s.Phase = proto.PhaseRide
	if why, _ := ask(); why != "fuel_out" {
		t.Errorf("nobody has any on the way: %q", why)
	}
	put(m.Self.Slots, x.r.d.wood, 2, 10)
	if why, at := ask(); why != "fuel_mate" || at == 0 {
		t.Errorf("the other one has it: %q, told at %v", why, at)
	}
}

// The first reminder calls the pair back. Asking again from the cab
// after boarding must not send both players back outside.
func TestBoardReminder(t *testing.T) {
	r := newTrip(t, 10, 2, "").r
	q := &r.ch.Quests[r.ch.quest("board")]
	for step, want := range []string{"scene.ch4.stay.4", "vira.aboard.2"} {
		if got := r.reminder(q, &questState{Step: step}); got != want {
			t.Errorf("board.%d: got %q, want %q", step, got, want)
		}
	}
}
