package rules

import (
	"slices"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Chapter 3, the tunnel: a mirror that shows what is to come, a lamp to fetch, and the Controller.
// The rule itself is in inspector.go, the numbers are in data/chapters/ch3.json.

func init() { scripts[3] = func(r *Rules) script { return &ch3{r: r} } }

// ch3State is what the save keeps of it.
type ch3State struct {
	Shown   bool    // the mirror was seen to the end
	Taken   bool    // the lamp was taken once: they came for it
	Lit     bool    // and is in its place
	Calm    float32 // seconds of silence in the car before the first check
	Passed  bool
	In      inspector
	Gallery []uint16 `json:",omitempty"` // only those who came for the lamp
}

type ch3Def struct {
	Inspector inspectorDef
	Calm      float32 // seconds with both in the car before anything begins
	Flee      float32 // after so many of them whoever is still outside lets go
	Mirror    struct {
		Point       string
		Near, Turn  float32
		Lost, Again float32   // seconds without a look that begin it anew, seconds of rest after the end
		Steps       []float32 // when each of its pictures begins; the last one is the end
	}
	Lamp struct {
		Item, Point string
		Y           float32
		Sconce      [2]float32 // where it goes: the dead one by the table, x and z in car 2
		Guests      []string   // points where they come from
		After       float64    // seconds between them: both at once is too much for one who carries it alone
		Ambush      struct {
			Offset [2]float32
			Gap    float64
			Chase  float32
		}
	}
}

// What the mirror shows, State of the prop: 0 only the car as it is.
// 1 two sit down side by side, 2 the halves on the knees and heads down, 3 the third one stands
// in the aisle, 4 one raises the head and the cap turns, 5 the eyes are down again, 6 he goes by.

// Bits of State of the Controller; Target is whom he looks at, Value how much of the pause is over, 0–100.
const (
	ctlDoor   = 1 << iota // stands in the door
	ctlWalks              // walks, clicks
	ctlTurned             // silent, the head is turned to Target
	ctlRaised             // the arm is up: the blow comes now
	ctlLeaves             // goes back with nothing
	ctlPassed             // goes by
)

type ch3 struct {
	plain
	r       *Rules
	d       ch3Def
	s       *ch3State
	item    uint16
	guests  []string // still to come for the lamp
	guestAt float64
	warned  uint16 // who got the first direction at the fork
	typ     uint16
	him     *game.Entity
	mirror  *game.Entity
	show    float32 // seconds of the picture
	blind   float32 // since somebody looked
	step    float32 // since his last step and click
	click   float32
	seen    []seen
	glow    float32 // seconds since he is gone: the light comes back
	right   uint16  // 1: those he passed by sat at his right, x < 0
}

func (c *ch3) start() {
	r := c.r
	if err := r.g.Data("chapters/ch3", &c.d); err != nil {
		panic(err) // loadChapter has read this very file a moment ago
	}
	c.item, _ = r.d.item(c.d.Lamp.Item)
	c.typ = r.d.tMonster + uint16(r.d.monsters.find("controller"))
	c.mirror = r.prop("mirror")
	r.g.Each(proto.KindMonster, func(e *game.Entity) { // he is made anew from the state
		if e.Type == c.typ {
			r.g.Remove(e)
		}
	})
	fresh := r.s.Ch3 == nil
	if fresh {
		r.s.Ch3 = &ch3State{}
		e, b := &r.s.Engine, &r.d.train.Boiler
		e.Fire, e.Pressure, e.Water, e.Hand = 60, b.DepartAt+15, max(e.Water, 70), false
		for i := len(r.items) - 1; i >= 0; i-- { // the tickets came with them
			if t := r.items[i]; loot(t).Still && (t.Type == r.d.tickets[0] || t.Type == r.d.tickets[1]) && c.carried(t.Type) {
				r.items = without(r.items, t)
				r.g.Remove(t)
			}
		}
	}
	c.s = r.s.Ch3
	c.s.In.begin(&c.d.Inspector)
	if c.s.Passed { // he was on his way out
		c.s.In.Phase = inDone
		c.happen("pass")
	}
}

func (c *ch3) carried(item uint16) bool {
	for _, p := range c.r.g.Players {
		if count(p.Self.Slots, item) > 0 {
			return true
		}
	}
	return false
}

func (c *ch3) happen(what string) {
	if !c.r.s.Fired["ev:"+what] {
		c.r.happen("ev:" + what)
	}
}

// wall: the train does not go on before the check. There is no current for the signal either.
func (c *ch3) wall() float32 {
	if !c.r.s.Fired["ev:pass"] {
		for i := range c.r.ch.Track.Stops {
			if s := &c.r.ch.Track.Stops[i]; s.ID == "station" {
				return s.S
			}
		}
	}
	return 1e9
}

// hush: from the moment they sit with the lamp on until he is out nobody else comes.
func (c *ch3) hush() bool { return c.s.Lit && c.s.In.Phase != inDone }

// restart: they wake up in the car, the lamps are on, everything they did is done.
func (c *ch3) restart() {
	c.s.In.begin(&c.d.Inspector)
	if c.s.Passed {
		c.s.In.Phase = inDone
	}
	c.drop()
	c.lamps(9)
	c.guests = nil
}

func (c *ch3) tick(dt float32) {
	c.look(dt)
	c.lamp()
	if c.s.Lit && c.s.In.Phase != inDone {
		c.check(dt)
	} else if c.s.In.Phase == inDone && c.glow < 9 {
		c.glow += dt * 1.2
		c.back(int(c.glow))
	}
}

// ---- a bench has two places

func (c *ch3) use(p *game.Player, e *game.Entity, _ int) bool {
	r := c.r
	if e == nil || e.Kind != proto.KindBuild || e.Type == r.d.lamp && c.fix(p, e) {
		return e != nil && e.Kind == proto.KindBuild
	}
	h := hero(p)
	if r.d.types[e.Type] != "bench" {
		return false
	}
	if h.Seat != e.ID && !r.reach(p, e) {
		return false
	}
	r.bench(p, e)
	return true
}

// ---- the mirror

func (c *ch3) look(dt float32) {
	r, m := c.r, &c.d.Mirror
	if c.mirror == nil || len(m.Steps) == 0 {
		c.s.Shown = true
		c.happen("mirror")
		return
	}
	eyes := false
	for _, p := range r.g.Players {
		d := between(p.Entity, c.mirror)
		eyes = eyes || r.up(p) && d < m.Near && (d < 1 || r.turn(p.Entity, c.mirror.WX, c.mirror.WZ) < m.Turn)
	}
	if c.hush() {
		eyes = false // he is not in the glass now, he is here
	}
	if end := m.Steps[len(m.Steps)-1]; c.show >= end { // it rests, and then shows it once more
		if c.show += dt; c.show > end+m.Again && eyes {
			c.show = 0
		}
		return
	}
	if !eyes {
		if c.blind += dt; c.blind > m.Lost && c.show > 0 {
			c.show, c.mirror.State = 0, 0
		}
		if c.show == 0 {
			return
		}
	} else {
		c.blind = 0
	}
	c.show += dt
	n := 0
	for n < len(m.Steps) && c.show >= m.Steps[n] {
		n++
	}
	if n == len(m.Steps) {
		n, c.s.Shown = 0, true
		c.happen("mirror")
	}
	if uint16(n) != c.mirror.State {
		c.mirror.State = uint16(n)
		if n == 3 || n == 6 {
			r.emit(ev{what: proto.WhatSound, src: c.mirror.ID, at: c.mirror, key: "ctl.click"})
		}
	}
}

// ---- the spare lamp

func (c *ch3) lamp() {
	r := c.r
	if c.s.Lit {
		return
	}
	n, lies := r.have(c.item), false
	for _, e := range r.items {
		lies = lies || e.Type == c.item && (loot(e).Still || e.Frame != 0 || r.close(e))
	}
	if n == 0 && !lies && r.g.Tick%game.Rate == 0 {
		if x, z, _, ok := r.spotOf(c.d.Lamp.Point); ok {
			l := loot(r.lay(c.item, 1, 0, x, c.d.Lamp.Y, z, 0))
			l.Till, l.Still = 1e12, true
		}
	}
	if n > 0 && !c.s.Taken {
		c.s.Taken = true
		c.happen("taken")
		n := len(c.d.Lamp.Guests)
		if r.power() < 0.75 {
			n = (n + 1) / 2
		}
		c.guests = c.d.Lamp.Guests[:n]
	}
	if len(c.s.Gallery) > 0 {
		c.endPursuit()
	}
	if len(c.guests) > 0 && r.g.Now >= c.guestAt && !c.s.Lit {
		// The quiet earned at the keys also applies to the scripted guests.
		if r.s.Deck.Scene[9].Won && r.g.Now < r.s.Night.Rest {
			return
		}
		if r.chosenNight() {
			c.gallery()
			return
		}
		if x, z, _, ok := r.spotOf(c.guests[0]); ok {
			r.appear(modeCome, x, z)
		}
		c.guests, c.guestAt = c.guests[1:], r.g.Now+c.d.Lamp.After
	}
}

// fix puts the spare lamp in; false: they only wanted the switch.
func (c *ch3) fix(p *game.Player, e *game.Entity) bool {
	r := c.r
	if c.s.Lit || e.Frame != 2 || p.Frame != 2 || count(p.Self.Slots, c.item) == 0 ||
		!r.reach(p, e) && hyp(p.X-c.d.Lamp.Sconce[0], p.Z-c.d.Lamp.Sconce[1]) > r.d.Hero.UseReach {
		return false
	}
	take(p.Self.Slots, c.item, 1)
	p.Touch()
	c.s.Lit = true
	c.lamps(9)
	r.emit(ev{what: proto.WhatBuild, src: p.ID, dst: e.ID, typ: e.Type, at: e})
	c.happen("lamp")
	return true
}

// ---- the Controller

// The quest asks both to sit and locks their items as soon as the lamp is lit.
func (c *ch3) safeLight() bool { return c.r.g.World.Mode != 2 && c.hush() }

// Stop ordinary pursuers before the next swing, including on reload.
func (c *ch3) leaveLight(e *game.Entity) {
	r := c.r
	if !c.safeLight() || !r.ordinaryBlow(e) {
		return
	}
	m := mon(e)
	r.release(e)
	if m.Mode == modeIn && e.Frame != 0 {
		m.Around, m.Entry, m.Exit = r.d.Passenger.Around, -1, 0
	}
	m.Prey, e.Target = 0, 0
	r.become(e, modeFlee)
}

// A clear aisle comes first, then an unlocked door, then distance.
// A latch delays opening the door, never the walk away from the pair.
func (c *ch3) litDoor(e *game.Entity) *game.Entity {
	var best *game.Entity
	var cost float32
	for _, door := range c.r.doors {
		if door.Frame != e.Frame {
			continue
		}
		d := hyp(door.X-e.X, door.Z-e.Z)
		if c.r.latchOwner(door) != nil {
			d += 10
		}
		for _, p := range c.r.g.Players {
			if p.Frame == e.Frame && !c.r.onRoof(p.Entity) && abs32(p.X) < .45 && (door.Z-p.Z)*(p.Z-e.Z) > 0 {
				d += 20
			}
		}
		if best == nil || d < cost {
			best, cost = door, d
		}
	}
	return best
}

// When both ends are occupied, pass on the free side of the aisle.
func (c *ch3) aisle(e *game.Entity, x, z float32) float32 {
	nearest := float32(1)
	for _, p := range c.r.g.Players {
		if p.Frame == e.Frame && !c.r.onRoof(p.Entity) && abs32(p.X) < .45 && abs32(p.Z-e.Z) < nearest && (p.Z-e.Z)*side(z-e.Z) > -.35 {
			x, nearest = -side(p.X)*.28, abs32(p.Z-e.Z)
		}
	}
	return x
}

// clear: nobody is after them. Those who still hang about let go after a while.
func (c *ch3) clear() bool {
	r := c.r
	n := 0
	for _, e := range r.mons {
		switch m := mon(e); m.Mode {
		case modeFade, modeFlee, modeWatch, modeQueue:
		default:
			n++
			if m.T > c.d.Flee && m.Mode != modeIn && m.Mode != modeDrag || m.T > 3*c.d.Flee {
				r.release(e)
				r.become(e, modeFlee)
			}
		}
	}
	return n == 0 && !r.fighting()
}

func (c *ch3) check(dt float32) {
	r, n, d := c.r, &c.s.In, &c.d.Inspector
	en := &r.s.Engine // nobody has to run to the fire now
	en.Fire, en.Pressure = max(en.Fire, 30), max(en.Pressure, r.d.train.Boiler.DepartAt+8)

	a := &r.s.Air // nobody knocks and whispers: it is he whom they listen to
	a.Whisp = max(a.Whisp, r.g.Now+5)
	for i := range a.Hear {
		a.Hear[i] = max(a.Hear[i], r.g.Now+5)
	}

	c.seen = c.seen[:0]
	floor := r.d.train.Frames[1].Floor
	row, all := float32(2.02), len(r.g.Players) > 0
	for _, p := range r.g.Players {
		h := hero(p)
		if p.Bot && r.g.Tick%2 == 0 { // the friend has no client to report where it looks
			r.g.Look(p, p.Yaw, p.Pitch)
		}
		s := seen{here: r.up(p) && p.Frame == 2, seat: h.Seat, moves: p.Moves, epoch: p.Epoch(), frame: p.Frame, yaw: p.Yaw, pitch: p.Pitch}
		s.ticket = p.Self.Held != 0 && slices.Contains(r.d.tickets[:], p.Self.Held)
		s.eye = [3]float32{p.X, p.Y + 1.62, p.Z}
		if e := r.g.Get(h.Seat); h.Seat != 0 && e != nil {
			s.eye[1] = p.Y + d.Eye
			row = e.Z + d.Beside
			if e.Yaw > 1 {
				row = e.Z - d.Beside
			}
		}
		all = all && s.here
		c.seen = append(c.seen, s)
	}
	row = clamp(row, -3.8, 3.8)
	quiet := c.clear()
	if n.Phase == inWait {
		if !quiet || !all {
			n.t = 0
			if !quiet {
				c.s.Calm = 0
				return
			}
		} else if c.s.Calm < c.d.Calm {
			c.s.Calm += dt
			n.t = 0
			return
		}
	}
	x := n.step(d, c.seen, row, floor, r.g.Now, dt)
	c.act(x)
	if n.Phase == inWait && all { // the lamps go out from the tail one by one
		c.lamps(4 - int(4*n.t/d.Lead))
	} else if !n.away() {
		c.lamps(1)
	}
	c.body(dt, floor)
}

func (c *ch3) act(x did) {
	r := c.r
	var p *game.Player
	if x.what == didWarn || x.what == didHit {
		p = r.g.Players[x.who]
	}
	switch x.what {
	case didCome:
		floor := r.d.train.Frames[1].Floor
		e := r.g.Spawn(proto.KindMonster, c.typ, 0, 0)
		r.g.SetFrame(e, 2, 0, floor, c.s.In.z)
		c.him, c.step, c.click = e, 0, 0
		c.door(true)
		c.sound("ctl.click")
		r.emit(ev{what: proto.WhatSay, src: e.ID, at: e, key: "scene.ch3.controller.1", n: 20})
		r.log("controller", nil)
	case didWarn:
		c.sound("ctl.half")
		r.log([]string{"", "warn:seat", "warn:ticket", "warn:look"}[x.why], p)
		r.emitTo(p, ev{what: proto.WhatToast, dst: p.ID, key: []string{"", "hint.ch3.seat", "hint.ch3.ticket", "hint.ch3.look"}[x.why]})
	case didCalm:
		c.sound("ctl.click")
		r.log("calm", nil)
	case didHit:
		c.sound("ctl.punch")
		anim(c.him, proto.AnimAttack) // it has begun while the hand was up
		r.log([]string{"", "hit:seat", "hit:ticket", "hit:look"}[x.why], p)
		hero(p).grace, hero(p).dodging = 0, 0
		r.hurt(p, r.d.md(c.typ).Damage, c.him)
		for i := range p.Self.Slots { // one hole more in the ticket
			if s := &p.Self.Slots[i]; s.Item == r.d.tickets[0] || s.Item == r.d.tickets[1] {
				s.Wear = min(s.Wear+1, 9)
			}
		}
		p.Touch()
	case didLeave:
		r.log("leaves", nil)
	case didPass:
		c.s.Passed, c.right = true, 0
		for _, p := range r.g.Players {
			if hero(p).Seat != 0 && p.X < 0 {
				c.right = 1
			}
		}
		c.sound("ctl.click")
		r.emit(ev{what: proto.WhatSay, src: c.him.ID, at: c.him, key: "scene.ch3.controller.2", n: 20})
		r.log("passed", nil)
	case didDone:
		c.sound("ctl.breath")
		c.drop()
		c.glow = 0
		c.happen("pass")
	}
}

func (c *ch3) sound(key string) {
	c.r.emit(ev{what: proto.WhatSound, src: c.him.ID, at: c.him, key: key})
}

func (c *ch3) drop() {
	if c.him != nil {
		c.r.g.Remove(c.him)
		c.him = nil
	}
	c.door(false)
}

func (c *ch3) door(open bool) {
	for _, e := range c.r.doors {
		if e.Frame == 2 && e.State&buildBroken == 0 {
			if e.State &^= buildOpen; open {
				e.State |= buildOpen
			}
		}
	}
}

// ctlSwing is from the hand going up to the blow: the same in the model.
const ctlSwing = 0.4

// body shows what he does.
func (c *ch3) body(dt, floor float32) {
	n, d, e := &c.s.In, &c.d.Inspector, c.him
	if e == nil {
		return
	}
	if n.Phase == inWait || n.Phase == inDone {
		c.drop()
		return
	}
	c.r.g.SetFrame(e, 2, 0, floor, n.z)
	e.State, e.Target, e.Value, e.Yaw = 0, 0, 0, 0
	walks := n.Phase == inWalk || n.Phase == inPass || n.Phase == inBack && n.t >= ctlTurn
	switch n.Phase {
	case inDoor:
		e.State = ctlDoor
	case inWalk:
		e.State = ctlWalks
	case inPass:
		e.State, e.Value = ctlWalks|ctlPassed, c.right // the face to them, not to the wall
	case inBack:
		e.State, e.Yaw = ctlLeaves, 3.1416*clamp(n.t/ctlTurn, 0, 1)
	case inHit:
		e.State, e.Target, e.Value = ctlTurned|ctlRaised, c.r.g.Players[n.struck].ID, 100
	case inCheck:
		if f := n.fault; f.why != faultNone {
			p, t := c.r.g.Players[f.who], n.left
			if f.why == faultLook {
				t = n.gazes[f.who].held - n.left
			}
			e.State, e.Target, e.Value = ctlTurned, p.ID, uint16(clamp(100*t/n.pause(d), 0, 100))
			if n.pause(d)-t < ctlSwing {
				e.State |= ctlRaised
			}
		}
	}
	if c.step += dt; walks {
		anim(e, proto.AnimWalk)
		if c.step > 0.75 {
			c.step = 0
			c.sound("ctl.step")
		}
	} else if e.State&ctlRaised != 0 {
		anim(e, proto.AnimAttack) // the blow lands ctlSwing later
	} else {
		anim(e, proto.AnimIdle)
	}
	if c.click += dt; c.click > 2.4 && n.Phase != inBack && e.State&ctlTurned == 0 && !n.stopped {
		c.click = 0
		c.sound("ctl.click")
	}
}

// lamps leaves so many of them on, from the table back to the tail: the first one is by the table.
func (c *ch3) lamps(on int) {
	k := 0
	for f := 2; f < game.Frames; f++ {
		for _, e := range c.r.fix[f] {
			if e.Type == c.r.d.lamp {
				if e.State &^= buildOn; k < on {
					e.State |= buildOn
				}
				k++
			}
		}
	}
}

// back: the light returns from the other side, first where he came from.
func (c *ch3) back(on int) {
	k := 0
	for f := game.Frames - 1; f > 1; f-- {
		for i := len(c.r.fix[f]) - 1; i >= 0; i-- {
			if e := c.r.fix[f][i]; e.Type == c.r.d.lamp {
				if k < on {
					e.State |= buildOn
				}
				k++
			}
		}
	}
}
