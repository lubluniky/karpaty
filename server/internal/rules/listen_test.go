package rules

import (
	"flag"
	"fmt"
	"math"
	"testing"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

var listenAll = flag.Bool("listenall", false, "both seats reacting, missing or delaying on all ten travel cues")

// The draw and the journey up to the cue are fixtures. From the first tick
// on, even the clock, script, boiler and position of the train run normally.
func listenStart(t *testing.T, id uint8, seed int64, open bool) *Rules {
	g, r := newGame(t, seed)
	ch := (id-1)/4 + 1
	if ch > 1 {
		g.Travel(ch)
		advance(t, g, 1)
	}
	a, b := g.Enter("a", 0), g.Enter("b", 1)
	g.Do(a, &proto.Act{Do: proto.DoMode, Has: proto.ActHasN, N: 2})
	for i, p := range g.Players {
		g.Do(p, &proto.Act{Do: proto.DoChoose, Has: proto.ActHasItem | proto.ActHasN, Item: 1, N: uint16(i + 1)})
	}
	g.Do(a, &proto.Act{Do: proto.DoChoose, Has: proto.ActHasItem, Item: 3})
	r.dealNight()
	r.s.Deck.Plan[ch-1] = [2]uint8{id}
	r.s.Air.Queue = nil
	r.s.Air.Free = 0
	// End the preceding quests, including the departure dialogue.
	goal := [...]string{"", "ride", "ride", "lamp", "chase"}[ch]
	for i, q := range r.ch.Quests {
		if q.ID == goal {
			r.s.Quests[i] = questState{On: true}
			break
		}
		r.s.Quests[i] = questState{Done: true}
	}
	switch ch {
	case 1, 2:
		r.s.Deck.Plan[ch-1] = [2]uint8{0, id}
		rideAt(r, 10)
		r.s.Engine.S = r.d.events.Glass.Track[ch-1][1]
		for _, j := range r.ch.Ride.Jumpers {
			if j.S <= r.s.Engine.S {
				r.s.Jumper++
			}
		}
		r.s.Fired["depart"] = true
		if ch == 2 {
			r.s.Ch2.Open = true
		}
		if open {
			for _, e := range r.doors {
				if e.Frame == 3 && e.X < 0 {
					e.State |= buildOpen
				}
			}
		}
	case 3:
		r.s.Stop, r.s.Phase = 1, proto.PhaseStop
		r.s.Engine.S = r.ch.Track.Stops[1].S
		r.s.Ch3.Shown = true
		r.s.Fired["ev:mirror"] = true
	case 4:
		c := r.play.(*pass)
		c.s.Wait = false
		c.enter(stageLeft)
		r.s.Stop = c.stop("booth")
		rideAt(r, 10)
		r.s.Engine.S, r.s.Engine.Pressure = 1500, 75
		c.s.T = c.def.Chase.Quiet
	}
	// The train has already passed these distance cues.
	for _, line := range r.talker.scenes {
		if line.kind == "ride" && line.num <= r.s.Engine.S || line.kind == "at" && line.at == r.ch.Track.Stops[r.s.Stop].ID && line.num == 0 {
			r.s.Fired["scene:"+line.id] = true
		}
	}
	r.talker.tape = true
	g.Put(a, 1, 0, 1.05, -2)
	g.Put(b, 2, 0, 1.05, -2.8)
	g.Look(a, 0, 0)
	g.Look(b, math.Pi, 0)
	g.Do(b, &proto.Act{Do: proto.DoLight})
	return r
}

// These are the recurring sounds in client/src/audio/heroes.ts. Assume
// one partner can hear that something started within 14m. A sound alone
// gives neither the direction nor the action. No network client in Advance:
// in particular we cannot claim to have received a toast here.
func listenSound(g *game.Game) bool {
	heard := false
	g.Each(proto.KindBuild, func(e *game.Entity) {
		if listenMark(e.Fx) && (between(g.Players[0].Entity, e) < 14 || between(g.Players[1].Entity, e) < 14) {
			heard = true
		}
	})
	return heard
}

func listenMark(fx uint8) bool {
	switch fx {
	case 23, 24, 26, 31, 34, 35, 38, 39, 60, 61, 62:
		return true
	}
	return false
}

// Scan a whole turn from the aisle before trying the next car. Only
// remember a fitting after seeing it, and keep aiming at that static spot.
type listenSearch struct {
	car    uint8
	target *game.Entity
	turns  int
	stay   bool
}

func (s *listenSearch) find(l *listener) bool {
	if s.target != nil {
		return true
	}
	if !l.aisle(s.car, 0) {
		return false
	}
	l.g.Each(proto.KindBuild, func(e *game.Entity) {
		if l.sees(e) && listenMark(e.Fx) {
			s.target = &game.Entity{ID: e.ID, Type: e.Type, Frame: e.Frame, X: e.X, Y: e.Y, Z: e.Z, Fx: e.Fx, State: e.State}
		}
	})
	if s.target != nil {
		return false
	}
	l.look(l.p.Yaw+.16, -.12)
	if s.turns++; s.turns == 41 {
		if !s.stay {
			s.car = 5 - s.car
		}
		s.turns = 0
	}
	return false
}

// A rehearsed interpretation of the visible effects and instructions.
// No personal ability shortcut. The default is to hold a beam.
func (l *listener) answer(e *game.Entity) {
	switch e.Fx {
	case 31:
		l.light(false)
	case 34:
		if e.State&buildOpen != 0 {
			if abs32(e.Z-l.p.Z) > 1.5 {
				l.aisle(e.Frame, e.Z*.72)
				return
			}
			l.use(e)
			return
		}
		l.light(true)
	case 26, 60, 38, 62:
		z := clamp(e.Z, -3.2, 3.2)
		if l.p.Hero == 0 {
			z += .6
		}
		if !l.aisle(e.Frame, z) {
			return
		}
		if e.Fx == 26 || e.Fx == 60 {
			l.light(e.Fx == 26)
		}
		return
	default:
		l.light(true)
	}
	l.look(l.angles(e))
}

type listenCrew struct {
	driver, scout                      listener
	search, other                      listenSearch
	active                             bool
	signals, started, firstView, views int
	called                             bool
	lastViewed                         int
}

func (c *listenCrew) tick(style string) {
	a, b := &c.driver, &c.scout
	g := b.g
	now := int(g.Tick)
	if g.World.Chapter == 3 && style == "skip" {
		a.station(true)
		return
	}
	if style == "skip" {
		return
	}
	// Keep the job during a radio interruption. In the last chapter
	// silence between contacts means it is time to wait for another cue.
	if !listenSound(g) && (!c.active || g.World.Chapter == 4) {
		if c.active && c.search.target != nil && c.search.target.Fx == 60 {
			b.light(true)
		}
		c.active = false
		return
	}
	if !c.active {
		c.active = true
		c.started = now
		c.signals++
		c.search = listenSearch{car: b.p.Frame}
		// One in each car: a missing mark during speech calls for another
		// look in the same car, never a second beam on the first window.
		c.other = listenSearch{car: 3, stay: true}
	}
	delay := 12
	if style == "late" {
		delay = 15 * game.Rate
	}
	if now-c.started < delay || style == "first-only" && c.signals > 1 {
		return
	}
	if style == "dark" {
		b.light(false)
		return
	}
	if style == "radio" && !c.called {
		a.g.Each(proto.KindBuild, func(e *game.Entity) {
			if e.Type == a.radio && e.Frame == a.p.Frame {
				if a.look(a.angles(e)) && a.sees(e) {
					a.use(e)
					c.called = true
				}
			}
		})
	}
	if !c.search.find(b) {
		return
	}
	e := c.search.target
	if c.lastViewed != c.signals {
		c.views++
		c.lastViewed = c.signals
	}
	if c.firstView == 0 {
		c.firstView = now
	}
	if e.Fx == 35 && c.other.target == nil {
		c.other.car = 5 - e.Frame
	}
	if e.Fx == 34 {
		// A passage door may have changed state on the way here. Look
		// again before touching the latch. A closed door can need light too.
		if door := g.Get(e.ID); door != nil && b.sees(door) {
			e.State = door.State
		}
		if style == "close-only" {
			b.light(false)
			if e.State&buildOpen == 0 {
				return
			}
		}
	}
	b.answer(e)
	switch e.Fx {
	case 35:
		if style != "solo" && c.other.find(a) {
			a.answer(c.other.target)
		}
	case 38:
		a.answer(e) // partner calls out the bench
	case 39:
		a.station(style == "rush")
	}
}

// Only the scorer reads the journal and internal outcomes. In particular,
// one paid contact, an effect fading or a drawn scene is never a win.
func listenRun(t *testing.T, id uint8, seed int64, open bool, style string) string {
	r := listenStart(t, id, seed, open)
	g := r.g
	spare, _ := r.d.item("spare_lamp")
	c := listenCrew{
		driver: listener{t: t, g: g, p: g.Players[0], door: r.d.door, spare: spare, radio: r.d.radio},
		scout:  listener{t: t, g: g, p: g.Players[1], door: r.d.door},
	}
	m := rosterMeter{Night: map[string]int{}}
	r.Log = m.record
	first, blocked, masked := 0, 0, 0
	var left float64
	var marks []uint8
	var last uint16
	for range 125 * game.Rate {
		advance(t, g, 1)
		if first == 0 && listenSound(g) {
			first = int(g.Tick)
		}
		if r.s.Deck.Scene[id].Done {
			break
		}
		if id >= 13 {
			left = r.s.Ch4.Relay.Left
		}
		if first > 0 && r.s.Air.Free > g.Now {
			blocked++
			if id <= 12 && !listenSound(g) {
				masked++
			}
		}
		c.tick(style)
		if seen := c.search.target; seen != nil && last != seen.ID {
			marks = append(marks, seen.Frame)
			last = seen.ID
		}
	}
	a, b := c.driver, c.scout
	out := r.s.Deck.Scene[id]
	countLog := func(kind string) int { return m.Night[fmt.Sprintf("night:%s:%d", kind, id)] }
	won, lost := countLog("won"), countLog("lost")
	solved := 0
	if id >= 13 {
		solved = r.s.Ch4.Relay.Solved
	}
	reason := "unresolved"
	switch {
	case won == 1:
		reason = "won"
	case lost == 0:
	case id >= 13:
		reason = fmt.Sprintf("expired-%d/2", solved)
		if r.s.Ch4.Stage == stageAway {
			reason = fmt.Sprintf("end-of-chase-%d/2", solved)
		}
	case id == 11 || id == 12:
		if count(a.p.Self.Slots, spare) > 0 {
			reason = "picked-up"
		}
	case m.Night["night:cancel"] > 0 || r.s.Phase != proto.PhaseRide:
		reason = "interrupted"
	case id == 4 && !out.Witness:
		reason = "no-witness"
	case id != 3 && out.Left > 0:
		reason = "ended-early"
	default:
		reason = "expired"
	}
	t.Logf("id=%d %s open=%t seed=%d seen=%d won=%d lost=%d reason=%s cue=%d view=%d cars=%v age=%.2f radio=%.2f masked=%.2f m=%.1f/%.1f doors=%d switches=%d contacts=%d/%d leftBeforeEnd=%.2f",
		id, style, open, seed, countLog("seen"), won, lost, reason, first, c.firstView, marks, float64(int(g.Tick)-first)/game.Rate, float64(blocked)/game.Rate, float64(masked)/game.Rate, a.metres, b.metres, a.doors+b.doors, a.switches+b.switches, solved, m.Night["night:relay"], left)
	expect := style == "quick" || style == "radio" || style == "close-only"
	if first == 0 || !out.Done || countLog("seen") != 1 || won+lost != 1 || (won == 1) != out.Won || reason == "unresolved" || style != "late" && expect != out.Won {
		t.Errorf("wrong outcome %+v. driver=%d %.2f %.2f leg=%d scout=%d %.2f %.2f phase=%d S=%.0f journal=%v", out, a.p.Frame, a.p.X, a.p.Z, a.waypoint, b.p.Frame, b.p.X, b.p.Z, r.s.Phase, g.Train.S, m.Night)
	}
	if expect && (b.metres == 0 || c.views == 0 ||
		id >= 13 && (solved != 2 || c.views != 2) ||
		id == 8 && (a.switches == 0 || a.p.Frame == b.p.Frame) ||
		id == 14 && b.switches < 3) {
		t.Errorf("missing active response, signs=%d views=%d", c.signals, c.views)
	}
	if style == "radio" {
		answered := false
		for _, line := range r.talker.last {
			if line.name == "answer" || line.name == "asked" {
				answered = true
				t.Logf("radio answer %.2f-%.2f", line.at, line.till)
			}
		}
		if !answered || !c.called || blocked == 0 {
			t.Error("expected a radio reply during the encounter")
		}
	}
	if style == "close-only" && (b.doors != 3 || b.p.State&heroLight != 0 || g.Get(out.A) == nil || g.Get(out.A).State&buildOpen != 0) {
		t.Error("expected passage then close")
	}
	if style == "first-only" && solved != 1 {
		t.Error("expected exactly one answer")
	}
	return reason
}

func TestListenRoad(t *testing.T) {
	ids := []uint8{3, 8, 12, 16}
	styles := []string{"skip", "quick"}
	if *listenAll {
		ids = []uint8{3, 4, 7, 8, 11, 12, 13, 14, 15, 16}
		styles = append(styles, "late")
	}
	for _, style := range styles {
		results := map[string]int{}
		for _, id := range ids {
			results[listenRun(t, id, 11, id == 7, style)]++
		}
		t.Logf("%s: %d/%d won, %v", style, results["won"], len(ids), results)
	}
	// This signal starts on a closed door that the scout must open
	// on the way. A subsequent real close must work even in the dark.
	listenRun(t, 7, 11, false, "close-only")
	if *listenAll {
		for _, style := range styles {
			listenRun(t, 7, 11, false, style)
		}
		listenRun(t, 7, 17, false, "quick")
		listenRun(t, 3, 11, false, "radio")
		listenRun(t, 4, 11, false, "dark")
		listenRun(t, 8, 11, false, "solo")
		listenRun(t, 12, 11, false, "rush")
		listenRun(t, 16, 11, false, "first-only")
		for _, id := range []uint8{3, 4, 8, 13, 14, 15} {
			listenRun(t, id, 17, false, "quick")
		}
	}
}

var listenRange = flag.Bool("listenrange", false, "try variable targets over -runsfrom and -runsn seeds")

func TestRoadDiversity(t *testing.T) {
	if !*listenRange {
		t.Skip("use -listenrange to vary the fittings")
	}
	for i := range *runsN {
		seed := int64(*runsBy + i)
		for _, id := range []uint8{3, 4, 7, 8, 13, 14, 15, 16} {
			t.Run(fmt.Sprintf("%d-%d", seed, id), func(t *testing.T) {
				listenRun(t, id, seed, id == 7 && seed%2 == 0, "quick")
			})
		}
	}
}
