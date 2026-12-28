package rules

import (
	"flag"
	"fmt"
	"math"
	"math/bits"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

var partRoads = flag.Int("partroads", 0, "continuous journeys choosing parts at each stop, starting at -road-from")

// Interrupt the usual chapter crew only when both lids signal a choice.
// All navigation, including doors and changes of frame, uses the crew's
// own step routine. Nobody is placed beside a chest or given a light.
type partTrip struct {
	*road
	bots      []*bot
	frame     uint8
	started   float64
	held      int
	installed [4]uint8
	visits    [4]int
}

func (x *partTrip) choosePart() bool {
	ch := x.g.World.Chapter
	if ch > 4 {
		return false
	}
	e := x.r.eventChest(x.frame)
	if e == nil || !(e.Fx >= 40 && e.Fx <= 47 || e.Fx >= 70 && e.Fx <= 77) {
		x.held = 0
		return false
	}
	if x.started == 0 {
		x.started = x.g.Now
	}
	if x.g.Now-x.started > 90 {
		x.t.Fatalf("could not approach chest %d at %.1f (fx=%d): %s", e.Frame, x.g.Now, e.Fx, x.state())
	}
	ready := true
	for i, b := range x.bots {
		p := b.p
		b.from()
		// Separate spots in the aisle on the inside of the vestibule.
		if b.step(e.Frame, 0, e.Z+1.85-float32(i)*.95, .16, true) {
			x.r.look(p.Entity, e.WX, e.WZ)
			if hero(p).Off == (i == 0) {
				b.do(proto.Act{Do: proto.DoLight})
			}
		} else {
			ready = false
		}
		b.settle()
		if p.Frame == e.Frame {
			pitch := math.Atan2(float64(e.Y-p.Y-1.62), float64(between(p.Entity, e)))
			x.g.Look(p, p.Yaw, float32(pitch))
		}
		if x.r.turn(p.Entity, e.WX, e.WZ) > .15 || hero(p).hands.on || x.g.Now < b.next {
			ready = false
		}
	}
	if !ready || hero(x.ps[0]).Off || !hero(x.ps[1]).Off {
		x.held = 0
		return true
	}
	x.held++
	if x.held <= 14 || e.Fx < 70 {
		return true
	}
	want := e.Fx - 30
	a, b := x.ps[0], x.ps[1]
	da, db := between(a.Entity, e), between(b.Entity, e)
	if da > 3 || db > x.r.d.Hero.UseReach || a.Frame != e.Frame || b.Frame != e.Frame {
		x.t.Fatalf("bad approach: distances %.2f/%.2f", da, db)
	}
	x.bots[1].useIt(e)
	x.installed[ch-1] = want
	x.visits[ch-1]++
	x.t.Logf("installed ch%d stop=%d S=%.0f frame=%d part=%d distances=%.2f/%.2f held=%d ticks approach=%.1fs", ch, x.g.World.Stop, x.g.Train.S, e.Frame, want, da, db, x.held-1, x.g.Now-x.started)
	if e.Fx != 0 || x.r.eventChest(5-e.Frame).Fx != 0 {
		x.t.Fatal("open did not consume both offers")
	}
	x.checkParts("open")
	x.started, x.held = 0, 0
	x.frame = 5 - x.frame
	return true
}

func (x *partTrip) checkParts(where string) {
	x.t.Helper()
	var mask uint8
	for _, fx := range x.installed {
		if fx == 0 {
			continue
		}
		mask |= 1 << (fx - 40)
	}
	d := x.r.s.Deck
	if d.Mounted != x.installed || d.Parts != mask {
		x.t.Fatalf("%s ch%d: got %v/%08b, want %v/%08b", where, x.g.World.Chapter, d.Mounted, d.Parts, x.installed, mask)
	}
	var marks uint8
	for _, car := range x.r.fix[1:] {
		for _, e := range car {
			if e.Fx < 50 || e.Fx > 57 {
				continue
			}
			if fixed(e).Place != partPlaces[e.Fx-50] {
				x.t.Fatalf("%s: wrong fitting for %d", where, e.Fx)
			}
			marks |= 1 << (e.Fx - 50)
		}
	}
	// The last chapter retains the record but has no active night effects.
	if x.g.World.Chapter == 5 {
		mask = 0
	}
	if marks != mask {
		x.t.Fatalf("%s ch%d: marks %08b, want %08b", where, x.g.World.Chapter, marks, mask)
	}
}

func TestPartsRoad(t *testing.T) {
	if *partRoads <= 0 {
		t.Skip("no -partroads")
	}
	if *roadFull || *roadOne {
		t.Fatal("requires two players and normal inventory")
	}
	for i := range *partRoads {
		seed := *roadFrom + i
		t.Run(fmt.Sprintf("seed-%d", seed), func(t *testing.T) {
			t.Parallel()
			x := &partTrip{road: &road{t: t, seed: int64(seed), heroes: 2}, frame: 2 + uint8(i%2)}
			x.onCrew = func(bots []*bot) { x.bots = bots }
			x.open("")
			o := rosterRow{Ch: 1, Pair: 1 + i%15, Seed: seed, Mode: 1 + i%2, Ability: true, React: true, Skill: [2]float64{.6, .6}}
			o.choose(t, x.g, x.r)
			for ch := uint8(1); ch <= 5; ch++ {
				x.crew()
				o.Ch = int(ch)
				for ticks := 0; !x.r.s.Done && !(ch == 5 && x.r.s.Fired["ev:out"]); ticks++ {
					if ticks >= 40*60*game.Rate {
						t.Fatalf("timeout: %s", x.state())
					}
					if !x.choosePart() {
						o.press(x.g, x.r)
						x.drive()
					}
					x.tick()
				}
				if ch == 5 {
					break
				}
				x.over(2) // write and read a real save just after the chapter boundary
				x.checkParts("reload")
				t.Logf("reload ch%d: mounted=%v mask=%08b", ch+1, x.installed, x.r.s.Deck.Parts)
			}
			for _, issue := range x.bad {
				t.Error(issue)
			}
			t.Logf("journey seed=%d mode=%d visits=%v installed=%v falls=%d restarts=%d", seed, o.Mode, x.visits, x.installed, x.r.s.Stats.Downs, x.r.s.Stats.Wipes)
			if x.visits != [4]int{2, 1, 2, 2} || bits.OnesCount8(x.r.s.Deck.Parts) != 4 {
				t.Fatalf("missing choice: visits=%v", x.visits)
			}
		})
	}
}
