package rules

import (
	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Chapter 4, the pass: first they stop to save both, then they must not stop for the same
// reason. switchman.go is the first half, empty.go the second; here is what binds them.

func init() { scripts[4] = func(r *Rules) script { return &pass{r: r} } }

const (
	stageRun    = iota // out of the tunnel
	stageWarned        // the lantern, the points lie wrong
	stageMissed        // the head is at the points, it gets dark
	stageLocked        // the latch is down
	stageBooth         // they stand before the bridge
	stageLeft          // over the bridge, it comes after them
	stageCaught        // the lights go out
	stageAway          // it is behind
)

type ch4Def struct {
	Begin struct { // how the train comes out of the tunnel
		V, Fire, Pressure, Water float32
		Wood                     uint16 // so much is in the box at least
	}
	Switch switchDef
	Booth  struct {
		Pressure float32 // with less they do not go
		Warm     float32 // metres from the stove where it is warm
		Fill     float32 // water for one pull at the column
		Spare    float32 // fuel around a stand there always is, in units of the fire
		Hold     float32 // until they took the first fuel the time there does not go over this,
		Patience float32 // but only so many seconds
		Ambush   struct {
			Quiet       float32
			Side, Along [2]float32
		}
	}
	Chase chaseDef
	Relay relayDef
}

// ch4State is saved.
type ch4State struct {
	Stage  int
	T      float32 // seconds in it
	Wait   bool    // the train is held until they have loaded
	Lever  float32 // 0 to 1
	Alone  float32
	Seen   bool    // the empty one is there
	Close  bool    // and has been seen near
	Gap    float32 // metres from our tail to it
	Grace  float32
	Miss   int
	Caught int
	Relay  relayState
	Fed    bool // they took the first fuel by the booth
}

type pass struct {
	plain
	r          *Rules
	s          *ch4State
	def        ch4Def
	fuelNeed   float32
	waterNeed  float32
	lever4     *game.Entity
	pointer    *game.Entity
	repeater   *game.Entity
	column     *game.Entity
	man, empty *game.Entity
	told       map[string]float64
	had        float32 // fuel at the last look
	stoveX     float32
	stoveZ     float32
	stove      bool
}

func (c *pass) kind(name string) uint16 {
	return c.r.d.tMonster + uint16(c.r.d.monsters.find(name))
}

func (c *pass) start() {
	r := c.r
	c.told = map[string]float64{}
	if err := r.g.Data("chapters/ch4", &c.def); err != nil {
		panic(err) // it was read a moment ago by loadChapter
	}
	c.lever4, c.pointer, c.repeater, c.column = r.prop("switch"), r.prop("pointer"), r.prop("repeater"), r.prop("column")
	c.stoveX, c.stoveZ, _, c.stove = r.spotOf("hut_stove")
	c.fuelNeed, c.waterNeed = c.needs(r.ch.Track.Stops[c.stop("booth")].S)
	if c.s = r.s.Ch4; c.s == nil {
		c.s = &ch4State{Wait: true}
		r.s.Ch4 = c.s
		c.begin()
	}
	r.g.Each(proto.KindMonster, func(e *game.Entity) {
		switch e.Type {
		case c.kind("switchman"):
			c.man = e
		case c.kind("deadtrain"):
			c.empty = e
		}
	})
	if c.man == nil && c.s.Stage < stageLocked {
		x, z, yaw, _ := r.spotOf("switchman")
		c.man = r.g.Spawn(proto.KindMonster, c.kind("switchman"), x, z)
		c.man.Yaw, c.man.R = yaw, r.d.md(c.man.Type).R
	}
	c.chooseRelay()
	c.showRelay()
	c.showPoints(0)
}

func (c *pass) begin() {
	r, b := c.r, &c.def.Begin
	n := 0
	for _, e := range r.fix[1] {
		n += count(fixed(e).Slots, r.d.wood)
	}
	for _, e := range r.fix[1] {
		if r.d.types[e.Type] == "woodbox" && n < int(b.Wood) {
			put(fixed(e).Slots, r.d.wood, b.Wood-uint16(n), r.d.it(r.d.wood).Stack)
			e.Value = uint16(count(fixed(e).Slots, r.d.wood))
			n = int(b.Wood)
		}
	}
	e := &r.s.Engine
	e.Fire, e.Pressure, e.Water, e.Hand, e.Brake = max(e.Fire, b.Fire), max(e.Pressure, b.Pressure), max(e.Water, b.Water), false, 0
}

func (c *pass) enter(stage int) {
	if c.s.Stage == stageLeft {
		c.resetRelay()
	}
	c.s.Stage, c.s.T = stage, 0
	c.r.log([]string{"run", "warned", "missed", "locked", "booth", "left", "caught", "away"}[stage], nil)
}

func (c *pass) stop(id string) int {
	for i := range c.r.ch.Track.Stops {
		if c.r.ch.Track.Stops[i].ID == id {
			return i
		}
	}
	return 0
}

// stand puts the train at a stop with everybody in the car, on their feet.
func (c *pass) stand(id string) {
	r := c.r
	e := &r.s.Engine
	r.s.Stop = c.stop(id)
	e.S, e.V, e.Throttle, e.Brake = r.ch.Track.Stops[r.s.Stop].S, 0, 0, 100
	r.s.Phase, r.s.T, r.s.Calls = proto.PhaseStop, 0, 0
	for len(r.mons) > 0 {
		r.vanish(r.mons[len(r.mons)-1])
	}
	for _, p := range r.g.Players {
		if hero(p).Down > 0 {
			r.raiseHero(p, r.d.Down.RestartHP, nil)
		}
		r.seat(p)
	}
	r.happen("stop:" + id)
}

// tell is a word of Vira that may come again, not sooner than in gap seconds.
func (c *pass) tell(name, key string, gap float64) {
	r := c.r
	if t, ok := c.told[name]; ok && r.g.Now-t < gap {
		return
	}
	c.told[name] = r.g.Now
	r.talker.push(r, talk{Key: key, Name: name, Pri: 5, Till: r.g.Now + 8})
}

func (c *pass) tick(dt float32) {
	r, s, e := c.r, c.s, &c.r.s.Engine
	if s.Relay.Order[0] == 0 {
		c.chooseRelay() // a choice made after loading an older save
	}
	if s.Wait {
		e.V = 0
		if s.T += dt; !r.up1() || c.absent() && s.T < 25 {
			return
		}
		s.Wait, s.T = false, 0
		e.V, e.Throttle, e.Brake = c.def.Begin.V, 100, 0
		r.s.Phase = proto.PhaseRide
	}
	s.T += dt
	if s.Stage < stageBooth {
		r.s.Calls = 0 // by the points there is only the man with the lantern: the whistle calls nobody
	}
	switch s.Stage {
	case stageRun, stageWarned, stageMissed:
		c.points(dt)
	case stageLocked:
		c.onTheWay()
		if r.s.Phase == proto.PhaseStop && r.s.Stop >= c.stop("booth") {
			c.enter(stageBooth)
		}
	case stageBooth:
		c.settle()
		if r.g.Tick%10 == 0 && c.fuel() >= c.fuelNeed && !r.s.Fired["ev:stocked"] {
			r.happen("ev:stocked")
		}
	default:
		c.chase(dt)
	}
	if r.s.Phase == proto.PhaseStop && s.Stage <= stageBooth && r.g.Tick%20 == 0 {
		c.regrow(false)
	}
	if c.stove {
		for _, p := range r.g.Players {
			if h := hero(p); p.Online && p.Frame == 0 && hyp(p.WX-c.stoveX, p.WZ-c.stoveZ) < c.def.Booth.Warm {
				h.Warmth = min(r.d.Hero.Warmth, h.Warmth+(6+r.ch.Cold)*dt)
			}
		}
	}
	c.showPoints(dt)
	c.showEmpty()
}

// settle: one trouble at a time. They come out for coal, and only with the first of it in the
// hands the others begin to come nearer. Who does nothing has their time too, but not for ever.
func (c *pass) settle() {
	r, s, d := c.r, c.s, &c.def.Booth
	if s.Fed {
		return
	}
	f := c.fuel()
	s.Fed = c.had > 0 && f > c.had+5 || r.s.Fired["ev:stocked"] || s.T > d.Patience
	c.had = f
	if !s.Fed && r.s.T > d.Hold && r.s.T < r.stopDef().Quiet {
		r.s.T = d.Hold
	}
}

// regrow keeps fuel within reach of a train that stands: they can always go on. all: as it was
// at first, for a new try.
func (c *pass) regrow(all bool) {
	r := c.r
	left := c.fuel()
	want := c.def.Booth.Spare
	if c.s.Stage == stageBooth {
		want = c.fuelNeed
	}
	x, z := r.g.Pose[2].X, r.g.Pose[2].Z
	if all {
		p := r.g.Map.Rail.At(r.s.Engine.S - 12) // the cars get there only at the end of the tick
		x, z = p[0], p[2]
	} else if left >= want {
		return
	}
	near := func(f func(i int, o *game.Object, u float32)) {
		r.g.NearObjects(x, z, 50, func(i int, o *game.Object) bool {
			if d := r.kinds[o.Type]; d != nil && d.gives != 0 && r.d.it(d.gives).Fire >= 10 {
				f(i, o, r.d.it(d.gives).Fire*float32(d.N))
			}
			return true
		})
	}
	near(func(_ int, o *game.Object, u float32) {
		if o.State == 0 {
			left += u
		}
	})
	if !all && left >= want {
		return
	}
	near(func(i int, o *game.Object, u float32) {
		if n := r.g.Map.ObjectTypes[o.Type]; o.State != 0 && (n == "coalheap" || n == "logpile") && (all || r.unseen(o.X, o.Z)) {
			r.g.SetObject(i, 0, 0)
		}
	})
}

func (c *pass) use(p *game.Player, e *game.Entity, _ int) bool {
	r := c.r
	if e == nil || e != c.lever4 && e != c.column {
		return false
	}
	if !r.reach(p, e) {
		r.fail(p, "far")
		return true
	}
	if e == c.column {
		if r.early(p) {
			return true
		}
		b := r.d.train.Boiler.Water
		if r.s.Engine.Water > b-2 {
			r.fail(p, "full")
			return true
		}
		if hyp(r.g.Pose[1].X-e.WX, r.g.Pose[1].Z-e.WZ) > 14 {
			r.fail(p, "far")
			return true
		}
		hero(p).cool = 1.2
		r.s.Engine.Water = min(b, r.s.Engine.Water+c.def.Booth.Fill)
		r.emit(ev{what: proto.WhatSound, src: p.ID, dst: e.ID, at: e, key: "water"})
		return true
	}
	if c.s.Stage != stageWarned {
		r.emit(ev{what: proto.WhatClick, src: p.ID, dst: e.ID, at: e}) // the latch holds
		return true
	}
	r.hold(p, proto.DoWork, e.ID)
	return true
}

func (c *pass) work(p *game.Player, h *Hero, dt float32) bool {
	if c.lever4 == nil || h.hands.id != c.lever4.ID {
		return false
	}
	c.pull(p, dt)
	return true
}

// lever: before the bridge the driver is told what is missing, not on it.
func (c *pass) lever(p *game.Player, do uint8, n int) bool {
	r, e := c.r, &c.r.s.Engine
	if do != proto.DoThrottle || n == 0 {
		return false
	}
	if g := r.gauges.throttle; g == nil || !r.reach(p, g) {
		return false
	}
	switch c.s.Stage {
	case stageMissed, stageCaught:
		r.fail(p, "blocked")
		return true
	case stageBooth:
	default:
		return false
	}
	switch {
	case e.Hand:
		return false
	case !r.aboard():
		r.fail(p, "mate")
	case r.onTrain() > 0:
		r.fail(p, "guests")
	case e.Water < c.waterNeed:
		r.fail(p, "water")
	case c.fuel() < c.fuelNeed:
		r.fail(p, "fuel_low")
	case e.Pressure < c.def.Booth.Pressure:
		r.fail(p, "pressure")
	default:
		for _, m := range r.mons {
			mon(m).Mode = modeFlee
		}
		c.enter(stageLeft)
		r.happen("ev:left")
		return false
	}
	return true
}

func (c *pass) wall() float32 {
	switch {
	case c.s.Stage <= stageMissed:
		return c.def.Switch.At
	case c.s.Stage <= stageBooth:
		return c.r.ch.Track.Stops[c.stop("booth")].S
	}
	return 1e9
}

func (c *pass) hush() bool {
	return c.s.Wait || c.s.Stage == stageMissed || c.s.Stage == stageLeft || c.s.Stage == stageCaught
}

// restart: both are down. On the bridge it is the same as being caught.
func (c *pass) restart() {
	switch c.s.Stage {
	case stageLeft, stageCaught:
		c.wake()
	case stageMissed:
		c.back()
	}
}
