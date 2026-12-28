package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Bits of State of a hero, see data/STATE.md.
const (
	heroLight = 1 << iota
	heroDown
	heroLow
	heroCold
	heroSits
	heroTicket
	heroHeld
)

// Bits of Self.Effects.
const (
	fxFull = 1 << iota
	fxHungry
	fxHome
	fxCold
	fxWarm
	fxTogether
	fxAlone
	fxQuiet
)

// Hero is what the rules know of a player.
type Hero struct {
	HP, Stamina, Food, Warmth float32
	Down                      float32 // seconds on the ground, 0 on their feet
	Wind                      int     // how many times one may get up alone
	Off                       bool    // the flashlight is off
	Seat                      uint16
	was                       uint16  // what was in hand before the ticket
	paper                     float32 // how long the ticket is in the hand after its scene
	sat                       float64 // since when
	Seen                      float64 // when they were here last
	Human                     float64 // when a person was in this hero last, not the helper
	Gone                      bool    // the connection is cut or silent, see gone.go
	LeftS                     float32 // where the train was then
	Tired                     bool
	Held                      bool // one of them drags the fallen away, faceless.go

	cool, dodge, dodging, grace float32 // seconds to go
	calm, rest                  float32 // seconds since the last wound, the last effort
	hands                       hands
	px, pz                      float32
	frame                       uint8
	speed                       float32
	yaw                         float32
	ax, az                      float32 // where they were when the way to them was last found
	off                         float32 // seconds with the hands off, see away
	near                        bool    // the other one is near
	back                        float32 // seconds to go in which nobody touches who came back
	hunters                     int     // who is after them
	failed                      float64
	why                         string
	acted, pulled               float64
	did                         float64 // when they last cut, took, built, stoked
	told                        float64 // when they were last given something to do
	press                       float64 // when the hand comes to the button of the radio
	making                      int     // the recipe the hands are busy with, until cool is over
	waits                       bool
	now, next                   proto.Act // what they do, and what waits for the hands
	looked, called              float64
	signAt                      float64 // when signBy last gave a sign that it is going to hit, for the journal
	signBy                      uint16
	weak                        float64 // when they were last told that a bare hand is not enough
	fetch                       float64 // when they were last told that the fire waits for what they carry
	lost                        int     // seconds far from the train
	idle                        int     // seconds on the ground without a move
}

// hands are busy with something long. They stop when one steps away, is hit or does something else.
type hands struct {
	what uint8 // proto.Do*
	on   bool
	id   uint16
	t    float32
	x, z float32
}

func hero(p *game.Player) *Hero {
	h, _ := p.Data.(*Hero)
	if h == nil {
		h = &Hero{}
		p.Data = h
	}
	return h
}

func (r *Rules) up(p *game.Player) bool { return r.plays(p) && hero(p).Down == 0 }

func (r *Rules) Join(p *game.Player, first bool) {
	b := &r.d.Hero
	h := hero(p)
	if first || h.HP == 0 && h.Down == 0 {
		h.HP, h.Stamina, h.Food, h.Warmth = b.HP, b.Stamina, b.Food*0.8, b.Warmth
		h.Wind = r.d.Down.SecondWind
		p.Self.Slots = make([]proto.Slot, b.Slots)
		p.R, p.HPMax = b.R, uint16(b.HP)
		put(p.Self.Slots, r.d.flashlight, 1, 1)
		h.Off = true
		r.seat(p)
	}
	h.frame, h.px, h.pz, h.calm = p.Frame, p.X, p.Z, 99
	p.Paused = false
	if !first { // whoever opens the page again was away, even if nobody has noticed
		if r.s.Events.Chests {
			r.closeChests()
		}
		r.leave(p, h)
		if r.shown() {
			r.pocket(p)
		}
	}
	r.show(p)
	r.showQuests()
	r.names(p)
	if r.s.Done && r.s.Over >= 100 && r.g.World.Chapter < 5 { // the last chapter ends with the letter
		r.sum(p)
	}
	p.Touch()
}

func (r *Rules) Leave(p *game.Player) {
	if r.s.Events.Chests {
		r.closeChests()
	}
	if h := hero(p); !h.Gone {
		r.seen(p)
		r.leave(p, h)
	}
	p.Paused = false
	for _, o := range r.g.Players {
		if o.Online && !o.Bot {
			return
		}
	}
	for _, o := range r.g.Players { // the helper does not play alone: the world stands still
		if o.Bot && o.Online {
			r.g.Quit(o)
		}
	}
}

// seat puts a hero where they wake up: in the living car, each by their bench.
func (r *Rules) seat(p *game.Player) {
	// Each by the bench with their own half of the ticket and turned to it: nobody stands in the way.
	side := 2*float32(p.Hero&1) - 1
	x, z := 0.72*side, 1.4+0.25*side
	for i := range r.ch.Loot {
		if l := &r.ch.Loot[i]; l.Hero != nil && *l.Hero == p.Hero && l.Frame == 2 {
			x, z = l.At[0], l.At[2]
		}
	}
	r.g.Put(p, 2, 0.2*side, r.d.train.Frames[1].Floor, z+0.6*side) // a step away: closer it is under their chin
	p.Yaw = float32(math.Atan2(float64(x-0.2*side), float64(-0.6*side)))
	h := hero(p)
	h.frame, h.px, h.pz = p.Frame, p.X, p.Z
}

// mate is the other hero, if they are here.
func (r *Rules) mate(p *game.Player) *game.Player {
	for _, o := range r.g.Players {
		if o != p && r.here(o) {
			return o
		}
	}
	return nil
}

func (r *Rules) online() (n int) {
	for _, p := range r.g.Players {
		if p.Online {
			n++
		}
	}
	return
}

// away: the hands are off for so long that nobody is there. Those without a ticket sit down by
// them and wait too, and the other one plays as if alone.
func (r *Rules) away(p *game.Player) bool { return hero(p).off > r.d.Passenger.Away }

// active counts the heroes somebody plays with now.
func (r *Rules) active() (n int) {
	for _, p := range r.g.Players {
		if r.here(p) && !r.away(p) {
			n++
		}
	}
	return
}

// power is how strong the night is: less for one, less after a defeat.
func (r *Rules) power() float32 {
	if r.active() < 2 {
		return r.d.Solo.Count * r.s.Ease
	}
	return r.s.Ease
}

// aboard: everybody who plays is on the train and on their feet.
func (r *Rules) aboard() bool {
	n := 0
	for _, p := range r.g.Players {
		if r.expected(p) {
			if p.Frame == 0 || hero(p).Down > 0 {
				return false
			}
			n++
		}
	}
	return n > 0
}

// inside: everybody who plays is on the train, also who is down.
func (r *Rules) inside() bool {
	for _, p := range r.g.Players {
		if r.expected(p) && p.Frame == 0 {
			return false
		}
	}
	return true
}

func (r *Rules) heroes(dt float32) {
	standing, down, safe := 0, 0, false
	for _, p := range r.g.Players {
		h := hero(p)
		if !r.here(p) {
			r.leave(p, h)
			r.show(p)
			continue
		}
		if h.Gone {
			r.comeBack(p, h)
		}
		if h.back -= dt; p.Loading {
			h.back = r.d.Down.Back // it is counted from when they see something
		}
		h.cool, h.dodge, h.dodging, h.grace = h.cool-dt, h.dodge-dt, h.dodging-dt, h.grace-dt
		if !r.ticket(p.Self.Held) || !r.shown() {
			h.paper = 0
		} else if h.paper += dt; h.paper > reading {
			r.pocket(p)
		}
		if h.making > 0 && h.cool <= 0 {
			r.made(p, h.making)
		}
		if h.press > 0 && r.g.Now >= h.press {
			h.press = 0
			r.touched(r.d.radio, p)
		}
		if h.waits && h.cool <= 0 {
			h.waits = false
			if a := h.next; r.up(p) {
				seen := h.acted // the hands go on, but nobody touched a button
				r.Act(p, &a)
				h.acted = seen
			}
		}
		h.calm += dt
		h.rest += dt
		h.speed = 0
		if h.frame == p.Frame {
			if v := hyp(p.X-h.px, p.Z-h.pz) / dt; v < 12 {
				h.speed = v
			}
		}
		h.frame, h.px, h.pz = p.Frame, p.X, p.Z
		if h.Down == 0 {
			if h.off += dt; h.speed > 0.15 || h.yaw != p.Yaw || h.hands.on || r.g.Now-h.acted < 0.2 {
				h.off = 0
			}
			h.yaw = p.Yaw
		}
		m := r.mate(p)
		h.near = m != nil && between(p.Entity, m.Entity) < 7
		if m != nil && p.Hero == 0 {
			if h.near {
				r.s.Stats.Together += float64(dt)
			} else {
				r.s.Stats.Apart += float64(dt)
			}
		}
		if h.Down > 0 {
			if p.Loading {
				p.Rooted = true
			} else {
				down++
				lacks := r.lacks(p)
				safe = safe || h.Wind > 0 && m == nil || lacks
				r.lie(p, h, m, lacks, dt)
			}
		} else {
			standing++
			r.body(p, h, dt)
			r.busy(p, h, dt)
		}
		r.show(p)
	}
	if standing > 0 || down == 0 || safe {
		r.s.Wipe = 0
	} else if r.s.Wipe += dt; r.s.Wipe > r.d.Down.RestartWait {
		r.restart()
	}
}

// body: breath, hunger, warmth, wounds.
func (r *Rules) body(p *game.Player, h *Hero, dt float32) {
	b := &r.d.Hero
	d := r.d.roster.person(p.Who)
	rest := b.StaminaRest
	if p.Who == traveller {
		rest = d.RestDelay
	}
	if h.speed > (b.Walk+b.Run)/2 && h.dodging <= 0 {
		cost := b.SprintCost
		if p.Who == stoker {
			cost *= d.SprintScale
		}
		h.Stamina -= cost * (dt - r.careTime(5, dt))
		h.rest = 0
	} else if h.rest > rest {
		k := float32(1)
		if h.Food < b.RegenFood {
			k = 0.6
		}
		if p.Who == ranger && p.Frame != 0 || p.Who == attendant && p.Frame == 0 {
			k *= d.RestScale
		}
		h.Stamina += b.StaminaRegen * k * dt
	}
	h.Stamina = clamp(h.Stamina, 0, b.Stamina)
	if h.Stamina == 0 {
		h.Tired = true
	} else if h.Stamina > b.Stamina*b.Tired {
		h.Tired = false
	}
	h.Food = max(0, h.Food-b.FoodDrain*dt)
	if h.calm > b.Calm && h.HP < b.HP {
		heal := float32(0)
		if h.Food > b.RegenFood {
			heal = b.Regen
		}
		if p.Frame != 0 {
			heal = max(heal, b.RegenAboard)
		}
		if p.Who == medic || p.Who == attendant && p.Frame != 0 {
			heal *= d.RegenScale
		}
		h.HP = min(b.HP, h.HP+heal*dt)
	}
	cold := r.ch.Cold
	if p.Frame != 0 {
		cold *= 0.4
	}
	if cold > 0 && !r.warmAt(p.Entity) {
		for i := range p.Self.Slots {
			if c := r.d.it(p.Self.Slots[i].Item).Cold; c > 0 {
				cold *= c
				break
			}
		}
		h.Warmth -= cold * dt
	} else {
		h.Warmth += 6 * dt
	}
	h.Warmth = clamp(h.Warmth, 0, b.Warmth)
	if h.Warmth == 0 && h.HP > 25 {
		h.HP -= 1.2 * dt
	}
	run := b.Run / game.RunSpeed
	p.SpeedK = run
	switch {
	case h.dodging > 0:
		p.SpeedK = run * 1.7
	case h.Tired:
		p.SpeedK = run * 0.62
	case h.Warmth == 0 || h.HP < 20:
		p.SpeedK = run * 0.8
	}
	p.Rooted = false
}

func (r *Rules) warmAt(e *game.Entity) bool {
	for f := range r.fix {
		for _, o := range r.fix[f] {
			if w := r.d.bd(o.Type).Warms; w > 0 && o.State&buildOn != 0 && o.Frame == e.Frame && between(o, e) < w {
				return true
			}
		}
	}
	return e.Frame == 1 && hyp(e.X, e.Z+1) < 2.5 && r.s.Engine.Fire > 5 // by the firebox
}

// reading is how long the ticket stays in the hand after its scene; the page shows the paper for seven.
const reading = 8

// show copies the state of a hero to what the clients see, touching only what changed.
func (r *Rules) show(p *game.Player) {
	h := hero(p)
	s := &p.Self
	if s.Held != 0 && count(s.Slots, s.Held) == 0 {
		s.Held = 0
		p.Touch()
	}
	hp := uint16(math.Ceil(float64(h.HP)))
	p.HP = hp
	st := uint16(0)
	set := func(on bool, bit uint16) {
		if on {
			st |= bit
		}
	}
	set(!h.Off, heroLight)
	set(h.Down > 0, heroDown)
	set(p.Anim&127 == proto.AnimCrouch, heroLow)
	set(h.Warmth < 25, heroCold)
	set(h.Seat != 0, heroSits)
	set(s.Held != 0 && (s.Held == r.d.tickets[0] || s.Held == r.d.tickets[1]), heroTicket)
	set(h.Held && h.Down > 0, heroHeld)
	p.State = st | s.Held<<8
	if h.Down > 0 { // for who sits it is the place on the bench; seconds till they come round in the car; it stands still while somebody helps
		p.Value = uint16(math.Ceil(float64(max(0, r.d.Down.WakeAt-h.Down))))
	}

	fx := uint32(0)
	add := func(on bool, bit uint32) {
		if on {
			fx |= bit
		}
	}
	add(h.Food > r.d.Hero.Food*0.7, fxFull)
	add(h.Food < r.d.Hero.RegenFood, fxHungry)
	add(p.Frame != 0, fxHome)
	add(h.Warmth < 25, fxCold)
	add(h.near, fxTogether)
	add(!h.near && p.Frame == 0, fxAlone)
	add(r.abilityQuiet(p), fxQuiet)
	if r.ch.Cold > 0 {
		for i := range s.Slots {
			if it := s.Slots[i].Item; it != 0 && r.d.it(it).Cold > 0 {
				fx |= fxWarm
			}
		}
	}
	st16, food, warm, speed := uint16(h.Stamina), uint16(math.Ceil(float64(h.Food))), uint16(math.Ceil(float64(h.Warmth))), uint8(p.SpeedK*100+0.5)
	if s.Hp != hp || s.HpMax != p.HPMax || s.Stamina != st16 || s.Food != food || s.Warmth != warm || s.Effects != fx || s.Speed != speed {
		s.Hp, s.HpMax, s.Stamina, s.Food, s.Warmth, s.Effects, s.Speed = hp, p.HPMax, st16, food, warm, fx, speed
		p.Touch()
	}
}

// hurt is a wound from e. It returns false if it missed.
func (r *Rules) hurt(p *game.Player, dmg float32, e *game.Entity) bool {
	h := hero(p)
	if h.Down > 0 || !r.plays(p) {
		return false
	}
	if h.dodging > 0 || h.grace > 0 || h.back > 0 {
		r.emit(ev{what: proto.WhatMiss, src: e.ID, dst: p.ID})
		return false
	}
	if r.active() < 2 {
		dmg *= r.d.Solo.Damage
	}
	dmg *= 0.6 + 0.4*r.s.Ease
	ordinary := r.ordinaryBlow(e)
	if ordinary {
		var avoided bool
		dmg, avoided = r.guardImpact(p, dmg, e)
		if avoided {
			return false // blow reports the miss
		}
	}
	h.HP -= dmg
	h.calm, h.grace = 0, r.d.Hero.HurtGrace
	if h.hands.on {
		h.grace = r.d.Hero.HurtBusy
		if r.calmAtTree() {
			h.grace = max(h.grace, r.ch.Saw.CalmGrace)
		}
	}
	if ordinary && h.HP <= 0 && r.linked(12) && !r.skill(p).PulseUsed {
		d := r.duo(12)
		r.skill(p).PulseUsed = true
		h.HP, h.grace = d.MinHP, max(h.grace, d.Grace)
		r.emit(ev{what: proto.WhatCombo, key: "held", n: int(d.ID), dst: p.ID, at: p.Entity})
	}
	working := h.hands.on && (h.hands.what == proto.DoWork || h.hands.what == proto.DoRevive)
	if !working || !ordinary || !r.linked(15) || h.HP <= 0 {
		h.hands = hands{}
	}
	h.Seat = 0
	r.emit(ev{what: proto.WhatHit, src: e.ID, dst: p.ID, at: p.Entity, n: int(dmg + 0.5)})
	if ordinary {
		r.log("ordinary", p)
	}
	r.log("hurt", p)
	if r.Log != nil {
		r.log(r.blowLine(p, h, e, dmg), p)
	}
	r.callMate(p)
	if h.HP <= 0 {
		h.HP, h.Down = 0, 0.01
		r.skill(p).Answer = 0
		p.Rooted = true
		p.Play(proto.AnimDown)
		r.s.Stats.Downs++
		r.emit(ev{what: proto.WhatDown, src: p.ID, at: p.Entity})
		r.log("down", p)
		if m := r.mate(p); m != nil {
			r.vira("down", p)
			if d := &r.d.Down; d.Breath > 0 && r.up(m) { // those around start back: the friend has a moment to come and help
				r.startBack(p, d.BreathNear, d.Breath)
			}
		}
	}
	return true
}

// callMate tells the other one at the first blow, not when it is too late: at the fire one
// neither sees the wood nor hears it.
func (r *Rules) callMate(p *game.Player) {
	h, m := hero(p), r.mate(p)
	if m == nil || !r.up(m) || h.called > 0 && r.g.Now-h.called < 30 || p.Frame == m.Frame && between(p.Entity, m.Entity) < 10 {
		return
	}
	h.called = r.g.Now
	r.emitTo(m, ev{what: proto.WhatToast, dst: p.ID, key: "hint.mate_hurt"})
	r.log("called", m)
}

// lie: on the ground. A friend raises them; if nobody can, they come round in the car.
func (r *Rules) lie(p *game.Player, h *Hero, m *game.Player, lacks bool, dt float32) {
	h.Down += dt
	p.Rooted, p.SpeedK = true, 0.2
	b := &r.d.Down
	if m != nil && !r.plays(m) {
		m = nil
	}
	switch {
	case m == nil && h.Wind > 0:
		if h.Down > b.SecondWindWait {
			h.Wind--
			r.raiseHero(p, b.SecondWindHP, nil)
			r.scare(p.WX, p.WZ, 9, 4)
		}
	case (m == nil || hero(m).Down > 0) && lacks && h.Down > b.SecondWindWait, // see lacks
		m != nil && hero(m).Down == 0 && h.Down > b.WakeAt:
		r.seat(p)
		r.raiseHero(p, b.WakeHP, nil)
		r.s.Stats.Woke++
		h.grace = 4 // whoever is in the car already would strike before they have looked round
		r.startBack(p, 9, 4)
		r.vira("wake_again", p)
	}
}

// startBack: those around p leave them alone for so many seconds and go away from them.
func (r *Rules) startBack(p *game.Player, near, sec float32) {
	r.scare(p.WX, p.WZ, near, sec)
	for _, e := range r.mons {
		if m := mon(e); m.Back && e.Frame != 0 && between(e, p.Entity) < near { // the place goes with the train
			r.backFrom(m, p)
		}
	}
}

func (r *Rules) raiseHero(p *game.Player, hp float32, by *game.Player) {
	h := hero(p)
	h.HP, h.Down, h.grace, h.calm, h.Held = hp, 0, 2, 0, false
	p.Value = 0
	h.Food, h.Warmth, h.Stamina = max(h.Food, 30), max(h.Warmth, 50), max(h.Stamina, 50)
	p.Rooted, p.SpeedK = false, 0.8
	p.Play(proto.AnimIdle)
	v := ev{what: proto.WhatRevive, dst: p.ID, at: p.Entity}
	if by != nil {
		v.src = by.ID
		r.s.Stats.Revives++
		if d := &r.d.Down; d.Raised > 0 {
			// A late arrival outside the retreat radius can reach either player.
			h.grace = max(h.grace, d.Raised)
			helper := hero(by)
			helper.grace = max(helper.grace, d.Raised)
			r.startBack(p, d.BreathNear, d.Raised)
		}
		r.vira("revived", p)
	}
	r.emit(v)
	r.log("up", p)
}

// restart: nobody stands. They wake up in the car at the last stop with all they had; it is
// quiet again for a while, and the night is a bit weaker.
func (r *Rules) restart() {
	b := &r.d.Down
	r.s.Wipe = 0
	r.s.Stats.Wipes++
	r.s.Stats.Woke++
	r.s.Ease = max(b.EaseMin, r.s.Ease*b.Ease)
	for len(r.mons) > 0 {
		r.vanish(r.mons[len(r.mons)-1])
	}
	e := &r.s.Engine
	if r.s.Phase != proto.PhaseStop { // it was on the way: back to where they left
		e.S = r.ch.Track.Stops[r.s.Stop].S
		r.s.Jumper = 0
		for r.s.Jumper < len(r.ch.Ride.Jumpers) && r.ch.Ride.Jumpers[r.s.Jumper].S < e.S {
			r.s.Jumper++
		}
	}
	e.V, e.Throttle, e.Brake = 0, 0, 100
	e.Fire, e.Pressure, e.Water = max(e.Fire, 30), max(e.Pressure, 20), max(e.Water, 60)
	r.s.Phase = proto.PhaseStop
	st := r.stopDef()
	e.Hand = e.Hand || st.Rush["handbrake"] > 0 // where taking it off calls them, it is on again
	r.s.T, r.s.Spawn, r.s.Calls = min(r.s.T, st.Quiet*0.6), 0, 0
	for _, p := range r.g.Players { // also those who are away: they come back to the car, not to the snow
		r.seat(p)
		r.raiseHero(p, b.RestartHP, nil)
		hero(p).Wind = b.SecondWind
	}
	for _, d := range r.doors {
		d.State &^= buildOpen | buildBroken // broken and shut at once nobody could pass it
		d.HP = max(d.HP, d.HPMax/2)
	}
	if r.play != nil {
		r.play.restart()
	}
	r.vira("wake_again", nil)
	r.s.Air.Echo = r.g.Now
	r.log("restart", nil)
}

// busy goes on with what the hands do.
func (r *Rules) busy(p *game.Player, h *Hero, dt float32) {
	k := &h.hands
	p.Target = k.id
	if !k.on {
		return
	}
	if hyp(p.X-k.x, p.Z-k.z) > 0.7 {
		*k = hands{}
		return
	}
	k.t += dt
	switch k.what {
	case proto.DoRevive:
		o := r.playerOf(r.g.Get(k.id))
		if o == nil || hero(o).Down == 0 {
			*k = hands{}
			return
		}
		hero(o).Down = max(0.01, hero(o).Down-dt) // the time stops while somebody helps
		seconds, hp := r.d.Down.Revive, r.d.Down.HP
		if r.linked(11) {
			d := r.duo(11)
			seconds, hp = d.Revive, d.ReviveHP
		} else if p.Who == medic {
			seconds = r.d.roster.person(medic).Revive
		}
		if r.hasPart(46) && p.Frame >= 2 && p.Frame == o.Frame && !r.onRoof(p.Entity) && !r.onRoof(o.Entity) && r.doorsOpen(p.Frame, p.Z, o.Z) {
			seconds /= r.d.deck.Parts.Raise
		}
		// 36 float32 ticks fall just short of 1.8 s. Keep the old unassisted timing.
		if k.t >= seconds || seconds != r.d.Down.Revive && seconds-k.t < 1e-6 {
			*k = hands{}
			r.raiseHero(o, hp, p)
		}
	case proto.DoWork:
		if r.play == nil || !r.play.work(p, h, dt) {
			r.sawing(p, k, dt)
		}
	}
}

func (r *Rules) hold(p *game.Player, what uint8, id uint16) *hands {
	h := hero(p)
	if !h.hands.on || h.hands.what != what || h.hands.id != id {
		h.hands = hands{what: what, on: true, id: id, x: p.X, z: p.Z}
	}
	return &h.hands
}

func (r *Rules) playerOf(e *game.Entity) *game.Player {
	if e == nil || e.Kind != proto.KindPlayer {
		return nil
	}
	for _, p := range r.g.Players {
		if p.Entity == e {
			return p
		}
	}
	return nil
}
