package rules

import (
	"flag"
	"fmt"
	"testing"

	"karpaty/internal/game"
)

var stationMore = flag.Bool("stationmore", false, "include chapter 3 maps, late responses, overlaps and incomplete attempts")

// Short, rehearsed walks on the shipped maps. One passenger recognises the
// effect and calls to the other. We don't have a toast receiver in game.Enter.
// The routes assume familiarity with the rooms and the two roles in the hint.
// They do not measure discovery, legibility or a full journey.
type stationStart struct {
	frame     uint8
	x, z, yaw float32
}

type stationStop struct {
	id            uint8
	name          string
	first, second stationStart
}

var stationStops = []stationStop{
	{1, "sign", stationStart{0, 2.4, 163, 2.8}, stationStart{0, 10, 158.5, -1.4}},
	{1, "hut_stove", stationStart{0, 30.65, 90.88, .85}, stationStart{0, 26.8, 90.88, 1.57}},
	{2, "lamps", stationStart{3, 0, -3.45, 0}, stationStart{2, 0, .7, 0}},
	{5, "exchange", stationStart{0, 11.8, 174, 3}, stationStart{0, 14, 163, 0}},
	{6, "tray", stationStart{0, 14, 148.8, 0}, stationStart{0, 14, 146.2, 0}},
	{9, "keys", stationStart{0, -109.4, 973.32, -1.85}, stationStart{0, -109.15, 974.6, -1.7}},
	{10, "desk", stationStart{0, -109.4, 973.32, -1.3}, stationStart{2, 0, .7, 0}},
}

// Everything involving the saved state or placing a player ends here.
func (s stationStop) setup(t *testing.T, variant string) *Rules {
	t.Helper()
	var r *Rules
	if s.id < 9 {
		r, _, _ = earlyPair(t, s.id)
	} else {
		r = lateStation(t, s.id)
		// Settle the parked train on the new rail pose before placing people.
		r.s.Ch3.Shown = false
		if err := r.g.Advance(); err != nil {
			t.Fatal(err)
		}
		r.s.Ch3.Shown = true
		r.s.Fired["stop:station"] = true
		r.s.Fired["ev:mirror"] = true
		r.s.Quests[r.ch.quest("tunnel")].Done = true
		r.s.Quests[r.ch.quest("mirror")].Done = true
	}
	r.s.Air.Queue = nil
	r.s.Air.Free = 0
	b := r.g.Players[1]
	switch s.id {
	case 1, 2:
		// field starts at 200 s without a history of calls. Model a later
		// delivery of wood after the 80/135 s calls, or an early one where
		// starting steam jumps the clock to 150 s and both calls are due.
		r.s.T = 60
		for _, q := range []string{"wake", "radio", "axe"} {
			r.s.Quests[r.ch.quest(q)].Done = true
		}
		if s.id == 1 {
			r.s.Events.Cache = r.prop(s.name).ID
		} else {
			r.s.Quests[r.ch.quest("wood")].Done = true
			if variant == "overlap" {
				r.s.T = 79
			} else {
				r.s.T = 154
				r.s.Fired["scene:watch"], r.s.Fired["scene:speaker"] = true, true
			}
		}
	case 5, 6:
		// Arrival is over. At the far exit the first sighting can be over too.
		r.s.Quests[r.ch.quest("gate")].On = true
		r.s.Fired["start:gate"] = true
		if s.id == 5 && variant != "overlap" {
			r.s.Ch2.Shown |= 1 << showGlimpse
		}
		if s.id == 5 && variant != "empty" {
			payer := b
			if variant == "other" {
				payer = r.g.Players[0]
			}
			put(payer.Self.Slots, r.d.events.coal, 1, 10)
		}
	}
	for i, pos := range []stationStart{s.first, s.second} {
		p := r.g.Players[i]
		y := float32(1.05)
		if pos.frame == 0 {
			if !r.g.Walkable(pos.x, pos.z) {
				t.Fatalf("unwalkable start %+v", pos)
			}
			y = r.g.Floor(pos.x, pos.z)
		}
		r.g.Put(p, pos.frame, pos.x, y, pos.z)
		r.g.Look(p, pos.yaw, 0)
		h := hero(p)
		h.frame, h.px, h.pz, h.Off = p.Frame, p.X, p.Z, true
	}
	return r
}

func stationSignal(got, want uint8) bool {
	return got == want || want == 32 && got == 78
}

// Controllers have no reference to Rules. The judge alone watches outcomes,
// including ticks when the server keeps the encounter open without an effect.
func tryStation(t *testing.T, s stationStop, variant string) string {
	r := s.setup(t, variant)
	g := r.g
	spare, _ := r.d.item("spare_lamp")
	var pair [2]stationWalker
	for i, p := range g.Players {
		pair[i] = stationWalker{g: g, p: p, doorType: r.d.door, itemType: spare}
	}
	start := -1
	var fx uint8
	// The judge only observes. In particular, "seen" is not a player's cue.
	seen, won, lost, end := 0, 0, 0, 0
	r.Log = func(key string, _ *game.Player) {
		switch key {
		case fmt.Sprintf("night:seen:%d", s.id):
			seen++
		case fmt.Sprintf("night:won:%d", s.id):
			won++
			end = int(g.Tick)
		case fmt.Sprintf("night:lost:%d", s.id):
			lost++
			end = int(g.Tick)
		}
	}

	gap, air, hush, busy := 0, 0, 0, 0
	var observed uint16
	budget := 12 * game.Rate
	// Include the complete interruption, keeping the 12 s result in the log.
	if variant == "overlap" || variant == "late" {
		budget = 90 * game.Rate
	}
	r.talker.tape = true
	readyTick := 0
	for tick := 0; tick <= budget; tick++ {
		if err := g.Advance(); err != nil {
			t.Fatal(err)
		}
		if end != 0 {
			break
		}
		// The button can change only once this mark reaches the client.
		if s.id == 5 && readyTick == 0 && g.Get(observed) != nil && g.Get(observed).Fx == 78 {
			readyTick = int(g.Tick)
		}
		if start < 0 {
			for i := range pair {
				if e := pair[i].notice(); e != nil {
					start, fx = int(g.Tick), e.Fx
					observed = e.ID
					pair[i].lampZ = e.Z
					t.Logf("first sight tick=%d seat=%d fx=%d distance=%.2f", start, i, fx, between(pair[i].p.Entity, e))
					break
				}
			}
			continue
		}
		age := int(g.Tick) - start
		if r.s.Air.Free > g.Now {
			busy++
		}
		if mark := g.Get(observed); mark == nil || !stationSignal(mark.Fx, fx) {
			gap++
			if r.hush() {
				hush++
			}
			if r.s.Air.Free > g.Now {
				air++
			}
		}
		if variant == "skip" || age == budget {
			continue
		}
		for i := range pair {
			delay := 9 + 7*i
			if variant == "late" {
				delay += 40 + 20*i
			}
			if fx == 32 && i == 1 && variant == "count" && pair[0].firstLight != 0 {
				// The light holder calls out when switching on.
				pair[1].call = pair[0].firstLight
			}
			if age >= delay {
				pair[i].respond(t, fx, i == 1, age-delay, variant)
			}
		}
	}
	state := r.s.Deck.Scene[s.id]
	if start < 0 || seen != 1 || !state.Seen || won+lost > 1 || state.Won != (won == 1) || state.Done != (won+lost == 1) || end != 0 && end <= start {
		t.Fatalf("cue=%d seen=%d won=%d lost=%d scene=%+v", start, seen, won, lost, state)
	}
	a, b := pair[0], pair[1]
	t.Logf("seen=%d won=%d lost=%d end=%d walked=%.2f/%.2f doors=%d switches=%d/%d use=%d",
		seen, won, lost, end, a.metres, b.metres, b.doors, a.switches, b.switches, b.presses)
	t.Logf("final=(%d %.2f %.2f)/(%d %.2f %.2f)", a.p.Frame, a.p.X, a.p.Z, b.p.Frame, b.p.X, b.p.Z)
	t.Logf("missing=%d ticks (air=%d hush=%d) totalAir=%d light=%d press=%d/%d readiness=%d within12=%t",
		gap, air, hush, busy, a.firstLight, b.firstPress, b.lastPress, readyTick, won == 1 && end-start <= 12*game.Rate)
	if s.id == 6 && (variant == "pace" || variant == "overlap") {
		t.Logf("walking turns=%d/%d won before stop=%t", a.leg, b.leg, won == 1 && end-start < 5*game.Rate+9)
	}
	if variant == "overlap" {
		for _, v := range r.talker.last {
			t.Logf("air %.2f-%.2f %s", v.at, v.till, v.key)
		}
		if s.id == 2 {
			if len(r.talker.last) == 0 || gap > 0 {
				t.Error("expected speech with both lights still available")
			}
		} else if hush == 0 {
			t.Error("route missed the story interruption")
		}
	}
	if s.id == 5 && variant == "late" && (gap != 0 || busy == 0 || a.switches < 3) {
		t.Error("expected a light interruption and a busy channel without losing the mark")
	}
	if variant == "main" && (lost != 1 || count(a.p.Self.Slots, spare) != 1) {
		t.Error("main objective did not close the encounter")
	}
	if variant == "skip" && (end != 0 || a.metres+b.metres != 0 || a.switches+b.switches+b.presses+b.doors != 0) {
		t.Error("unexpected action or resolution in skip control")
	}
	if variant == "short" && (a.metres < 3 || b.metres < 7 || end != 0) {
		t.Error("expected a short retreat and an open encounter")
	}
	if variant == "late" && (s.id == 1 || s.id == 10) && a.switches < 3 {
		t.Error("missing light interruption")
	}
	if s.id == 5 && variant != "skip" {
		if a.firstLight == 0 || b.presses == 0 {
			t.Error("trade never attempted")
		}
		if variant == "once" && (b.presses != 1 || b.firstPress < a.firstLight || b.firstPress-a.firstLight >= 2*game.Rate) {
			t.Error("need a genuinely early press")
		}
		if variant == "button" && (b.presses != 1 || readyTick == 0 || int(b.firstPress) < readyTick+6) {
			t.Error("need a single press after seeing the exchange button")
		}
		if variant == "count" && b.presses != 1 {
			t.Error("expected a single press after counting")
		}
		if (variant != "empty" && variant != "other") != (readyTick > 0) {
			t.Error("wrong trade readiness cue")
		}
		cost := 1
		if variant == "other" && count(a.p.Self.Slots, r.d.events.coal) != 1 {
			t.Error("took coal from the light holder")
		}
		if variant == "empty" || variant == "other" {
			cost = 0
		}
		if count(b.p.Self.Slots, r.d.events.coal) != cost-won || count(b.p.Self.Slots, r.d.events.bandage) != 2*won {
			t.Error("wrong trade cost or reward")
		}
	}
	if won == 1 {
		t.Logf("won after %.2fs", float64(end-start)/game.Rate)
		if a.metres < 1 || b.metres < 1 {
			t.Error("win without both walking")
		}
		if (s.id == 2 || s.id == 10) && (b.doors != 1 || b.p.Frame != 1) {
			t.Error("cab not reached through the door")
		}
		return "won"
	}
	if lost == 1 {
		return "closed"
	}
	switch variant {
	case "skip":
		return "ignored-open"
	case "short":
		return "short-retreat"
	case "other":
		return "wrong-pocket"
	case "empty":
		return "no-coal"
	case "once":
		return "early-use"
	}
	return "timeout"
}

func TestTryStation(t *testing.T) {
	totals := map[string]int{}
	for _, s := range stationStops {
		// Loading the third chapter dominates the cost of this test.
		if s.id >= 9 && !*stationMore {
			continue
		}
		variants := []string{"skip", "respond"}
		if *stationMore {
			variants = append(variants, "late")
			switch s.id {
			case 2:
				variants = append(variants, "overlap")
			case 5:
				variants = append(variants, "empty", "other", "once", "count", "button", "overlap")
			case 6:
				variants = append(variants, "pace", "overlap")
			case 9:
				variants = append(variants, "short", "main")
			case 10:
				variants = append(variants, "main")
			}
		}
		for _, v := range variants {
			t.Run(s.name+"/"+v, func(t *testing.T) {
				result := tryStation(t, s, v)
				totals[v+"/"+result]++
				expect := v == "respond" || v == "late" || v == "overlap" || v == "count" || v == "button" || v == "pace"
				if (result == "won") != expect {
					t.Errorf("%s: got %s, expected win=%v", v, result, expect)
				}
			})
		}
	}
	t.Log("station outcomes", totals)
}
