package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Bits of State of what stands in the train.
const (
	buildOn = 1 << iota
	buildOpen
	buildBroken
	buildBoarded
	buildCurtain
	buildFlicker
	buildArmed
)

// Fixed is what the rules know of a thing in the train or a build on the ground.
type Fixed struct {
	Place  string // its name in train.json
	Boards uint16 // of a window
	Slots  []proto.Slot
	Cool   float32
}

func fixed(e *game.Entity) *Fixed {
	b, _ := e.Data.(*Fixed)
	if b == nil {
		b = &Fixed{}
		e.Data = b
	}
	return b
}

// entry is a place where one gets into the train.
type entry struct {
	frame   uint8
	x, y, z float32 // where they hang or step up, in the car
	in      [2]float32
	win     *game.Entity
	name    string
}

// raise puts a thing into a car or on the ground.
func (r *Rules) raise(typ uint16, frame uint8, x, y, z, yaw float32) *game.Entity {
	d := r.d.bd(typ)
	e := r.g.Spawn(proto.KindBuild, typ, x, z)
	r.g.SetFrame(e, frame, x, y, z)
	e.Yaw, e.HP, e.HPMax = yaw, max(d.HP, 1), max(d.HP, 1)
	if frame == 0 {
		e.R, e.Long = d.R, d.Long
	}
	if d.Slots > 0 {
		fixed(e).Slots = make([]proto.Slot, d.Slots)
	}
	if typ == r.d.lamp {
		e.State |= buildOn
	}
	if d.Damage > 0 && d.On == "ground" {
		e.State |= buildArmed
	}
	fixed(e)
	r.keep(e)
	return e
}

// keep puts a thing on the lists the ticks go through.
func (r *Rules) keep(e *game.Entity) {
	if e.Frame == 0 {
		r.builds = append(r.builds, e)
		return
	}
	switch e.Type {
	case r.d.window:
		r.wins = append(r.wins, e)
		r.entries = nil
		return
	case r.d.door:
		r.doors = append(r.doors, e)
		return
	case r.d.firebox:
		r.gauges.fire = e
	case r.d.gauge:
		r.gauges.steam = e
	case r.d.tank:
		r.gauges.water = e
	case r.d.throttle:
		r.gauges.throttle = e
	case r.d.brake:
		r.gauges.brake = e
	case r.d.handbrake:
		r.gauges.hand = e
	case r.d.radio:
		r.gauges.radio = e
	case r.d.whistle:
		r.gauges.whistle = e
	case r.d.headlight:
		r.gauges.headlight = e
	}
	r.fix[e.Frame] = append(r.fix[e.Frame], e)
}

// ways lists every window and every step: the numbers are kept by those who climb.
func (r *Rules) ways() {
	r.entries = r.entries[:0]
	for f := range r.d.train.Frames {
		c := &r.d.train.Frames[f]
		for i := range c.Windows {
			p := &c.Windows[i]
			if f == 0 {
				continue // too small, and the cab is open anyway
			}
			side := float32(math.Copysign(1, float64(p.X)))
			// Its face is 1.6 m above its feet and 0.3 m from the glass, see assets/models/faceless.json.
			n := entry{frame: uint8(f + 1), x: side * (c.Half + 0.3), y: p.Y - 1.6, z: p.Z, in: [2]float32{side * 0.7, p.Z}, name: p.ID}
			for _, w := range r.wins {
				if int(w.Frame) == f+1 && fixed(w).Place == p.ID {
					n.win = w
				}
			}
			r.entries = append(r.entries, n)
		}
		for i := range c.Steps {
			p := &c.Steps[i]
			r.entries = append(r.entries, entry{frame: uint8(f + 1), x: p.X, y: 0.3, z: p.Z, in: p.To, name: p.ID})
		}
	}
}

func (r *Rules) ruin(e *game.Entity, by uint16) {
	for _, s := range fixed(e).Slots {
		if s.Item != 0 {
			r.lay(s.Item, s.N, e.Frame, e.X, e.Y, e.Z, 0)
		}
	}
	r.emit(ev{what: proto.WhatBroke, src: by, dst: e.ID, typ: e.Type, at: e})
	r.builds = without(r.builds, e)
	r.fix[e.Frame] = without(r.fix[e.Frame], e)
	r.g.Remove(e)
}

func (r *Rules) showWindow(w *game.Entity) {
	b := fixed(w).Boards
	if b == 0 {
		w.State &^= buildBoarded
	}
	w.Value = b * 100 / max(1, r.d.bd(r.d.shutter).HP)
}

// smash is a blow at a window or a door from outside; true when the way is open.
func (r *Rules) smash(e *game.Entity, dmg float32, by *game.Entity) bool {
	f := fixed(e)
	r.emit(ev{what: proto.WhatBang, src: by.ID, dst: e.ID, at: e})
	if r.latched(e) || r.frameGuard(e) {
		return false
	}
	if f.Boards > 0 {
		f.Boards -= min(f.Boards, uint16(dmg))
		if r.showWindow(e); f.Boards == 0 {
			r.emit(ev{what: proto.WhatBroke, src: by.ID, dst: e.ID, typ: r.d.shutter, at: e})
		}
		return false
	}
	if e.State&(buildBroken|buildOpen) != 0 {
		return true
	}
	e.HP -= min(e.HP, uint16(dmg))
	if e.HP > 0 {
		return false
	}
	e.State |= buildBroken
	if e.Type == r.d.door {
		e.State |= buildOpen
	}
	if e.Type == r.d.window {
		r.pane = e.Frame
	}
	r.s.Stats.Broken++
	r.emit(ev{what: proto.WhatBroke, src: by.ID, dst: e.ID, typ: e.Type, at: e})
	r.log("broken", nil)
	return true
}

// operate: hands on a thing of the train.
func (r *Rules) operate(p *game.Player, e *game.Entity) {
	h := hero(p)
	d := r.d.bd(e.Type)
	if e.Type == r.d.radio { // the goal changes when the hand is on the button, not before
		if h.press == 0 {
			h.press = r.g.Now + 0.6
		}
	} else {
		r.touched(e.Type, p)
	}
	r.regard(p, e)
	switch e.Type {
	case r.d.firebox:
		r.stoke(p, 0)
	case r.d.throttle:
		n := 100
		if r.s.Engine.Throttle > 0 {
			n = 0
		}
		r.lever(p, proto.DoThrottle, n)
	case r.d.brake:
		n := 100
		if r.s.Engine.Brake > 0 {
			n = 0
		}
		r.lever(p, proto.DoBrake, n)
	case r.d.handbrake:
		// It has its own time: a finger that stays on it must not turn it back and forth.
		if r.g.Now-h.pulled < 0.8 {
			r.fail(p, "busy")
			return
		}
		h.pulled = r.g.Now
		r.s.Engine.Hand = !r.s.Engine.Hand
		r.emit(ev{what: proto.WhatClick, src: p.ID, dst: e.ID, at: e})
	case r.d.whistle:
		r.whistle(p)
	case r.d.radio:
		r.emit(ev{what: proto.WhatClick, src: p.ID, dst: e.ID, at: e})
		r.vira("answer", p)
	case r.d.door:
		if e.State&buildBroken != 0 {
			if r.early(p) {
				return
			}
			if take(p.Self.Slots, r.plank(), 1) { // a board across it will do
				e.State &^= buildBroken | buildOpen
				e.HP = e.HPMax / 2
				h.cool = 1.2
				p.Touch()
				r.emit(ev{what: proto.WhatBuild, src: p.ID, dst: e.ID, typ: e.Type, at: e})
			} else {
				r.fail(p, "needs_plank")
			}
			return
		}
		e.State ^= buildOpen
		if e.State&buildOpen != 0 {
			// Both players can use the same door between simulation ticks.
			if s := &r.s.Deck.Scene[7]; s.Seen && !s.Done && s.A == e.ID {
				s.B = e.ID
			}
			r.opened(e)
		}
		r.emit(ev{what: proto.WhatDoor, src: p.ID, dst: e.ID, at: e, n: int(e.State & buildOpen)})
	case r.d.window:
		if c := r.d.bd(r.d.shutter).recipe; fixed(e).Boards == 0 && c != nil {
			for i := range r.d.recipe {
				if &r.d.recipe[i] == c {
					r.build(p, i, e, "", 0, 0, 0)
				}
			}
		}
	case r.d.lamp, r.d.headlight:
		e.State ^= buildOn
		r.emit(ev{what: proto.WhatClick, src: p.ID, dst: e.ID, at: e})
	default:
		switch {
		case r.d.types[e.Type] == "woodbox" || r.d.types[e.Type] == "coalbox":
			r.fill(p, e)
		case d.Slots > 0:
			if !r.mountPart(p, e) {
				r.showBox(p, e)
			}
		case d.Seats > 0:
			r.bench(p, e)
		}
	}
}

func (r *Rules) plank() uint16 { i, _ := r.d.item("plank"); return i }

func (r *Rules) touched(typ uint16, p *game.Player) {
	r.s.Used[r.d.types[typ]] |= 1 << (p.Hero & 7)
}

// fill lays all the fuel of a bag into the box by the fire.
func (r *Rules) fill(p *game.Player, e *game.Entity) {
	n := 0
	for i := range p.Self.Slots {
		s := &p.Self.Slots[i]
		if f := r.d.it(s.Item).Fire; s.Item != 0 && f >= 10 {
			left := put(fixed(e).Slots, s.Item, s.N, r.d.it(s.Item).Stack)
			n += int(s.N - left)
			if s.N = left; left == 0 {
				*s = proto.Slot{}
			}
		}
	}
	if n == 0 {
		r.fail(p, "fuel")
		return
	}
	e.Value += uint16(n)
	p.Touch()
	r.emit(ev{what: proto.WhatPick, src: p.ID, dst: e.ID, n: n})
}

// full: the fire takes no more.
func (r *Rules) full() bool { return r.s.Engine.Fire > r.d.train.Boiler.Fire-6 }

// stoke puts one piece into the fire: from the bag, and if there is none, from the boxes in the cab.
func (r *Rules) stoke(p *game.Player, item uint16) {
	h := hero(p)
	g := r.gauges.fire
	if g == nil || !r.reach(p, g) {
		r.fail(p, "far")
		return
	}
	if r.early(p) {
		return
	}
	if r.full() {
		r.fail(p, "full")
		return
	}
	bag := func(l []proto.Slot) uint16 {
		if item != 0 && count(l, item) > 0 {
			return item
		}
		if item == 0 {
			if count(l, r.d.wood) > 0 {
				return r.d.wood
			}
			for i := range l {
				if l[i].Item != 0 && r.d.it(l[i].Item).Fire >= 10 {
					return l[i].Item
				}
			}
		}
		return 0
	}
	it := bag(p.Self.Slots)
	if it != 0 {
		take(p.Self.Slots, it, 1)
		p.Touch()
	} else {
		for _, e := range r.fix[1] {
			if l := fixed(e).Slots; len(l) > 0 && it == 0 {
				if it = bag(l); it != 0 {
					take(l, it, 1)
					e.Value = max(e.Value, 1) - 1
				}
			}
		}
	}
	if it == 0 {
		// Say whose it is, or that nobody has any: on the way there is nowhere to cut wood.
		switch m := r.mate(p); {
		case m != nil && bag(m.Self.Slots) != 0:
			r.fail(p, "fuel_mate")
			if o := hero(m); o.fetch == 0 || r.g.Now-o.fetch > 12 {
				o.fetch = r.g.Now
				r.emitTo(m, ev{what: proto.WhatToast, dst: m.ID, key: "hint.fuel_you"})
			}
		case r.s.Phase != proto.PhaseStop:
			r.fail(p, "fuel_out")
		default:
			r.fail(p, "fuel")
		}
		return
	}
	h.cool = 1.1
	fuel := r.d.it(it).Fire
	if p.Who == stoker && (it == r.d.wood || r.d.items.names[it-1] == "coal") {
		fuel *= r.d.roster.person(stoker).FuelScale
	}
	if it == r.d.wood && r.hasPart(42) {
		fuel *= r.d.deck.Parts.Wood
	}
	if it == r.d.events.coal && r.hasPart(47) && r.s.Engine.Pressure < r.d.train.Boiler.Pressure/2 {
		r.s.Engine.Pressure = min(r.d.train.Boiler.Pressure, r.s.Engine.Pressure+r.d.deck.Parts.Pressure)
	}
	r.s.Engine.Fire = min(r.d.train.Boiler.Fire, r.s.Engine.Fire+fuel)
	r.s.Stoked++
	r.s.Stats.Stoked++
	r.emit(ev{what: proto.WhatStoke, src: p.ID, dst: g.ID, typ: it})
	r.log("stoke", p)
}

func (r *Rules) lever(p *game.Player, do uint8, n int) {
	if r.play != nil && r.play.lever(p, do, n) {
		return
	}
	g := r.gauges.throttle
	if do == proto.DoBrake {
		g = r.gauges.brake
	}
	if g == nil || !r.reach(p, g) {
		r.fail(p, "far")
		return
	}
	v := clamp(float32(n), 0, 100)
	e := &r.s.Engine
	if do == proto.DoBrake {
		e.Brake = v
		if v > 0 {
			e.Throttle = 0
		} else if e.Hand && e.V < 0.1 && e.Pressure >= r.d.train.Boiler.DepartAt {
			// They look for the hand brake and find this one: say where the other is.
			r.emitTo(p, ev{what: proto.WhatToast, dst: p.ID, key: "fail.handbrake"})
			r.log("wrong_brake", p)
		}
		r.touched(r.d.brake, p)
	} else {
		if v > 0 {
			switch {
			case e.V < 0.1 && e.Pressure < r.d.train.Boiler.DepartAt:
				r.fail(p, "pressure")
				return
			case r.barred(3):
				why := "blocked"
				if r.s.Ch3 != nil { // nothing lies there: the signal is dead
					why = "signal"
				}
				r.fail(p, why)
				return
			case e.Hand:
				r.fail(p, "handbrake")
				return
			}
			e.Brake = 0
		}
		e.Throttle = v
		r.touched(r.d.throttle, p)
	}
	r.emit(ev{what: proto.WhatClick, src: p.ID, dst: g.ID, at: g, n: int(v)})
}

// whistle makes them start back, and then more of them know where we are.
func (r *Rules) whistle(p *game.Player) {
	d := r.d.bd(r.d.whistle)
	if r.s.Whistle > 0 || r.s.Engine.Pressure < 10 {
		r.fail(p, "pressure")
		return
	}
	r.s.Whistle = d.Cooldown
	r.s.Engine.Pressure -= 4
	r.emit(ev{what: proto.WhatWhistle, src: p.ID, at: r.gauges.whistle})
	r.scare(p.WX, p.WZ, 60, d.Scares)
	if r.s.Phase == proto.PhaseStop {
		r.s.Calls += d.Calls
	}
	if r.hasPart(45) && r.g.Now >= r.s.Events.CabReady && !r.hush() && !r.s.Done {
		r.s.Night.Rest = max(r.s.Night.Rest, r.g.Now+float64(r.d.deck.Parts.Cab))
		r.s.Events.CabReady = r.g.Now + float64(r.d.deck.Parts.Interval)
	}
	r.vira("whistle", p)
}

// wall is how far the head of the train may go.
func (r *Rules) wall() float32 {
	st := r.ch.Track.Stops
	w := st[len(st)-1].S
	if r.play != nil {
		w = min(w, r.play.wall())
	}
	if r.tree != nil {
		for i := range st {
			if st[i].Forced {
				return min(w, st[i].S)
			}
		}
	}
	return w
}

func (r *Rules) stopDef() *stopDef {
	for i := r.s.Stop; i >= 0; i-- {
		if s := r.ch.Track.Stops[i].siege; s != nil {
			return s
		}
	}
	for _, s := range r.ch.Track.Stops {
		if s.siege != nil {
			return s.siege
		}
	}
	return nil
}

func (r *Rules) drive(dt float32) {
	e := &r.s.Engine
	r.s.Whistle -= dt
	a, b := r.g.Map.Rail.At(e.S+2), r.g.Map.Rail.At(e.S-2)
	boiler := r.d.train.Boiler
	if k := r.ch.Kindle; k > 0 && !r.questDone("steam") { // the first steam: nobody stands by the fire for a minute
		boiler.Heat *= k
	}
	e.step(&boiler, r.d.train.MaxSpeed, clamp((a[1]-b[1])/4, -0.03, 0.03), r.wall(), dt)
	if e.V > 0.3 {
		for _, p := range r.g.Players { // nobody is left behind
			if r.here(p) && p.Frame == 0 && hyp(p.WX-r.g.Pose[2].X, p.WZ-r.g.Pose[2].Z) > 35 {
				e.Throttle, e.Brake = 0, 100
				r.vira("left_one", p)
			}
		}
	}
	switch r.s.Phase {
	case proto.PhaseStop:
		if r.clock() {
			r.s.T += dt
		}
		if t := r.rush(); t > r.s.T {
			if r.s.T = t; t >= r.stopDef().Quiet {
				r.s.Spawn = 6
			}
		}
		if e.V > 0.2 {
			r.s.Phase = proto.PhaseDepart
			r.emit(ev{what: proto.WhatDepart})
			r.happen("depart")
			r.log("depart", nil)
		}
	case proto.PhaseDepart, proto.PhaseRide:
		if e.V > r.d.train.Board.MaxSpeed {
			r.s.Phase = proto.PhaseRide
		}
		if e.V == 0 {
			r.halt()
		}
	}
	if r.s.Phase != proto.PhaseArrive {
		// On the way with the throttle open the steam holds only from a fire of 65: say so before they crawl.
		spent := e.V > 0.5 && e.Throttle > 0 && e.Pressure < 25 && e.Fire < 60
		if spent || e.Fire < 12 && (e.V > 0.5 || r.s.Stoked > 0) {
			r.vira("low_fire", nil)
		}
		if e.Water < 15 {
			r.vira("low_water", nil)
		}
	}
	r.lamps()
}

// halt: the train stands. A new stop begins its own count, an old one goes on with it.
func (r *Rules) halt() {
	e := &r.s.Engine
	r.s.Phase = proto.PhaseStop
	r.endRideSignals()
	for i := range r.ch.Track.Stops {
		if s := &r.ch.Track.Stops[i]; i > r.s.Stop && e.S > s.S-25 {
			r.s.Stop, r.s.T, r.s.Spawn = i, 0, 0
			if s.End {
				r.s.Phase, r.s.Done = proto.PhaseArrive, true
				for _, m := range r.mons {
					mon(m).Mode = modeFlee
				}
			}
			if s.Forced && r.tree != nil { // why they stand comes before what to do about it
				r.emit(ev{what: proto.WhatToast, key: "fail.blocked"})
			}
			r.happen("stop:" + s.ID)
		}
	}
	if q, s := r.current(); q != nil && s.Step > 0 && q.Steps[s.Step].Do == "reach" && q.Steps[s.Step-1].S > 0 && q.Steps[s.Step].stop > r.s.Stop {
		r.emit(ev{what: proto.WhatToast, key: "hint.closer"}) // they braked as they were told, but too early
		r.log("closer", nil)
	}
	if s := r.ch.Track.Stops[r.s.Stop].S; e.S > s+25 && r.s.Phase == proto.PhaseStop {
		r.s.T = max(r.s.T, r.stopDef().Quiet) // in the open they come at once
	}
	if r.s.Phase == proto.PhaseStop && r.s.T < r.stopDef().Quiet {
		r.disperse()
	}
	e.Throttle, e.Brake = 0, 100
	r.emit(ev{what: proto.WhatArrive, n: r.s.Stop})
	r.log("halt", nil)
}

// lamps flicker when one of them is in the car.
func (r *Rules) lamps() {
	if r.g.Tick%10 != 0 {
		return
	}
	for f := 1; f < len(r.fix); f++ {
		in := false
		for _, m := range r.mons {
			in = in || int(m.Frame) == f && mon(m).Mode == modeIn
		}
		for _, e := range r.fix[f] {
			if e.Type == r.d.lamp {
				if in {
					e.State |= buildFlicker
				} else {
					e.State &^= buildFlicker
				}
			}
		}
	}
}

// publish writes down for the clients how it goes.
func (r *Rules) publish() {
	e := &r.s.Engine
	t := &r.g.Train
	pc := func(v float32) uint8 { return uint8(clamp(v, 0, 100) + 0.5) }
	t.S, t.V = e.S, e.V
	t.Fire, t.Water, t.Pressure, t.Throttle, t.Brake = pc(e.Fire), pc(e.Water), uint8(clamp(e.Pressure, 0, 100)), pc(e.Throttle), pc(e.Brake)
	// Not rounded up: 45 on the gauge has to be enough for the throttle.
	t.Flags = 0
	flag := func(on bool, bit uint8) {
		if on {
			t.Flags |= bit
		}
	}
	flag(r.s.Whistle > r.d.bd(r.d.whistle).Cooldown-1.5, 1)
	flag(r.gauges.headlight != nil && r.gauges.headlight.State&buildOn != 0, 2)
	flag(r.barred(60), 4)
	flag(e.Vent, 8)
	flag(e.Pressure >= r.d.train.Boiler.DepartAt && !e.Hand, 16)
	val := func(g *game.Entity, v uint8) {
		if g != nil {
			g.Value = uint16(v)
		}
	}
	val(r.gauges.fire, t.Fire)
	val(r.gauges.steam, t.Pressure)
	val(r.gauges.water, t.Water)
	val(r.gauges.throttle, t.Throttle)
	val(r.gauges.brake, t.Brake)
	if g := r.gauges.hand; g != nil {
		if g.State &^= buildOn; e.Hand {
			g.State |= buildOn
		}
	}

	w := &r.g.World
	w.Phase, w.Stop, w.Power = r.s.Phase, uint8(r.s.Stop), uint8(100*r.power())
	if r.g.Tick%20 == 0 {
		w.T = r.s.T
	}
	next := r.wall()
	for i := range r.ch.Track.Stops {
		if s := r.ch.Track.Stops[i].S; s > e.S+1 {
			next = min(next, s)
			break
		}
	}
	if d := next - e.S; d < w.Next-4 || d > w.Next+4 || d < 4 {
		w.Next = max(0, d)
	}
	w.Danger = r.danger()
	w.Flags = 0
	on := func(v bool, bit uint32) {
		if v {
			w.Flags |= bit
		}
	}
	on(r.s.Phase == proto.PhaseStop && r.s.T > r.stopDef().Quiet, 1)
	on(r.count.roof > 0, 2)
	on(r.count.inside > 0, 4)
	on(r.barred(60), 8)
	on(r.aboard(), 16)
	on(r.s.Done, 32)
	if r.ch.Weather != "" {
		w.Weather = index(proto.WeatherNames, r.ch.Weather)
	}
}
