package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Act is what a player wants. Everything is checked here.
func (r *Rules) Act(p *game.Player, a *proto.Act) {
	h := hero(p)
	if a.Do == proto.DoChoose {
		// The core sends this once, for a newly confirmed choice only. A
		// returning passenger keeps their timers. A helper lends no powers.
		if k := r.skill(p); k.Practised {
			if k.AutoLight {
				h.Off = true
			}
			// A whistle in progress belongs to the old occupant.
			for _, e := range r.mons {
				if m := mon(e); m.Call.Until != 0 && m.Call.Seat == p.Hero {
					m.Call = callMark{}
					e.Fx = 0
				}
			}
			*k = skillSeat{}
			p.Self.CoolMax = 0
			r.s.Skills.Pair, r.s.Skills.Until = 0, 0
			if m := r.mate(p); m != nil {
				r.showSkill(m)
			}
		}
		r.showSkill(p)
		return
	}
	if a.Do == proto.DoAbility {
		if h.Down > 0 {
			r.fail(p, "down")
			return
		}
		if a.Has&proto.ActHasYaw != 0 {
			p.Yaw = a.Yaw
		}
		h.acted = r.g.Now
		r.useAbility(p)
		return
	}
	if a.Do == proto.DoPause && a.N == 2 { // the picture is gone; 3: it is back
		if p.Blind == 0 {
			p.Blind = r.g.Tick + blind*game.Rate
		}
		return
	}
	if p.Blind = 0; a.Do == proto.DoPause && a.N == 3 {
		return
	}
	p.Loading = false                            // who presses a button sees the game
	p.Paused = a.Do == proto.DoPause && a.N != 0 // who does anything else is back
	if a.Do == proto.DoPause {
		return
	}
	if h.Down > 0 {
		if a.Do != proto.DoReady {
			r.fail(p, "down")
		}
		return
	}
	h.acted, h.now, h.waits = r.g.Now, *a, false
	if a.Has&proto.ActHasYaw != 0 {
		p.Yaw = a.Yaw
	}
	var e *game.Entity
	if a.Has&proto.ActHasId != 0 {
		if e = r.g.Get(a.Id); e == nil && a.Do != proto.DoAttack {
			r.fail(p, "gone")
			return
		}
	}
	obj := -1
	if a.Has&proto.ActHasObj != 0 && int(a.Obj) < len(r.g.Objects) {
		obj = int(a.Obj)
	}
	switch a.Do {
	case proto.DoAttack:
		r.strike(p, e)
	case proto.DoUse:
		r.use(p, e, obj)
	case proto.DoPick, proto.DoWork:
		switch {
		case e != nil && e.Kind == proto.KindItem:
			r.take(p, e)
		case e != nil:
			r.use(p, e, -1)
		case obj >= 0:
			r.work(p, obj)
		default:
			r.fail(p, "nothing")
		}
	case proto.DoCraft:
		r.craft(p, int(a.N))
	case proto.DoBuild:
		r.build(p, int(a.N), e, a.Key, a.At.X, a.At.Z, a.Yaw)
	case proto.DoDemolish:
		r.demolish(p, e)
	case proto.DoEquip:
		if s := int(a.N); s < len(p.Self.Slots) {
			it := p.Self.Slots[s].Item
			if it == p.Self.Held || r.d.it(it).Slot != "hand" {
				it = 0
			}
			h.hands = hands{}
			if r.ticket(it) && !r.ticket(p.Self.Held) {
				h.was = p.Self.Held
			}
			p.Self.Held = it
			p.Touch()
		} else {
			r.fail(p, "nothing")
		}
	case proto.DoDrop:
		r.drop(p, int(a.N), int(a.Item))
	case proto.DoMoveItem:
		r.moveItem(p, e, int(a.N&255), int(a.N>>8))
	case proto.DoEat:
		it := a.Item
		if a.Has&proto.ActHasItem == 0 && int(a.N) < len(p.Self.Slots) {
			it = p.Self.Slots[a.N].Item
		}
		r.eat(p, it)
	case proto.DoRevive:
		r.help(p, e)
	case proto.DoGive:
		r.gift(p, e, a.Item, int(a.N))
	case proto.DoLight:
		if count(p.Self.Slots, r.d.flashlight) > 0 {
			r.skill(p).AutoLight = false
			h.Off = !h.Off
			r.emit(ev{what: proto.WhatClick, src: p.ID})
		} else {
			r.fail(p, "nothing")
		}
	case proto.DoThrottle, proto.DoBrake:
		if e != nil && e.Type == r.d.handbrake {
			r.use(p, e, -1)
		} else {
			r.lever(p, a.Do, int(a.N))
		}
	case proto.DoStoke:
		r.stoke(p, a.Item)
	case proto.DoWhistle:
		if g := r.gauges.whistle; g != nil && r.reach(p, g) {
			r.whistle(p)
		} else {
			r.fail(p, "far")
		}
	case proto.DoDoor:
		if e != nil && e.Type == r.d.door {
			r.use(p, e, -1)
		} else {
			r.fail(p, "nothing")
		}
	case proto.DoThrow:
		r.toss(p, a.Item, a.At.X, a.At.Z)
	case proto.DoDodge:
		r.dodge(p)
	case proto.DoTalk, proto.DoAnswer:
		if e != nil && e.Type == r.d.radio {
			r.use(p, e, -1)
		} else {
			r.fail(p, "nothing")
		}
	case proto.DoEmote:
		r.emit(ev{what: proto.WhatEmote, src: p.ID, n: int(a.N)})
	}
}

// early: the hands still do the last thing. A press that comes a little early, as they do over
// a network or out of breath, is not lost: it is done as soon as the hands are free.
func (r *Rules) early(p *game.Player) bool {
	h := hero(p)
	if h.cool <= 0 {
		return false
	}
	if h.cool <= 0.6 {
		h.next, h.waits = h.now, true
	} else {
		r.fail(p, "busy")
	}
	return true
}

// reach: near enough to take it by hand, and not on the other side of a wall of the car. Doors and
// windows are a part of the wall themselves; the fallen are for help() to judge.
func (r *Rules) reach(p *game.Player, e *game.Entity) bool {
	if between(p.Entity, e)-e.R > r.d.Hero.UseReach {
		return false
	}
	return e.Frame == 0 || e.Kind == proto.KindPlayer || e.Type == r.d.door || e.Type == r.d.window || !r.apart(p.Entity, e)
}

// tire takes breath for an effort. Without it one still works, only slower.
func (r *Rules) tire(h *Hero, cost float32) (slow float32) {
	h.rest = 0
	if h.Stamina < cost {
		h.Stamina = 0
		return 1.7
	}
	h.Stamina -= cost
	return 1
}

// touchable: a blow goes from one to the other, no wall of the car between them.
func (r *Rules) touchable(p *game.Player, e *game.Entity) bool {
	if m := mon(e); m.Mode == modeHang && p.Frame == e.Frame && m.Entry < len(r.entries) {
		if w := r.entries[m.Entry].win; w != nil {
			return w.State&buildBoarded == 0
		}
	}
	if p.Frame == 0 && e.Frame == 0 {
		return between(p.Entity, e) > 4 || !r.g.Walled(p.WX, p.WZ, e.WX, e.WZ)
	}
	if p.Frame == 0 {
		return mon(e).Mode == modeHang
	}
	return (e.Frame != 0 || r.onEdge(p.Entity)) && !r.apart(p.Entity, e)
}

// apart: a wall of a car or a shut door of it is between two of whom one at least is aboard. The
// rails of the platforms and the low boxes of the cab stop nobody's arm. Who is on a roof is not
// asked about: up there are no walls, and from below the client offers no blow.
func (r *Rules) apart(a, b *game.Entity) bool {
	if r.onRoof(a) || r.onRoof(b) {
		return false
	}
	return a.Frame != 0 && r.parts(a.Frame, a, b) || b.Frame != 0 && b.Frame != a.Frame && r.parts(b.Frame, a, b)
}

func (r *Rules) onRoof(e *game.Entity) bool {
	return e.Frame != 0 && e.Y > r.d.train.Frames[e.Frame-1].Roof-0.6
}

// parts: the same for the walls of one car.
func (r *Rules) parts(f uint8, a, b *game.Entity) bool {
	in := func(e *game.Entity) (float32, float32) {
		if e.Frame == f {
			return e.X, e.Z
		}
		x, _, z := r.g.LocalOf(f, e.WX, e.WY, e.WZ)
		return x, z
	}
	ax, az := in(a)
	bx, bz := in(b)
	c := &r.d.train.Frames[f-1]
	for i := range c.Walls {
		if w := &c.Walls[i]; max(abs32(w[1]), abs32(w[3])) <= c.shut && meet(ax, az, bx, bz, w[0], w[1], w[2], w[3]) {
			return true
		}
	}
	for _, o := range r.doors {
		if o.Frame != f || o.State&(buildOpen|buildBroken) != 0 {
			continue
		}
		for i := range c.Doors { // the leaf fills the gap in the wall
			if d := &c.Doors[i]; d.X == o.X && d.Z == o.Z {
				w, l := d.W/2, float32(0)
				if d.X != 0 {
					w, l = 0, w
				}
				if meet(ax, az, bx, bz, d.X-w, d.Z-l, d.X+w, d.Z+l) {
					return true
				}
			}
		}
	}
	return false
}

// meet: the way from a to b crosses the line from c to d.
func meet(ax, az, bx, bz, cx, cz, dx, dz float32) bool {
	side := func(px, pz, qx, qz, x, z float32) bool { return (qx-px)*(z-pz) > (qz-pz)*(x-px) }
	return side(ax, az, bx, bz, cx, cz) != side(ax, az, bx, bz, dx, dz) && side(cx, cz, dx, dz, ax, az) != side(cx, cz, dx, dz, bx, bz)
}

// onEdge: on a platform or a step, where one can be reached from the ground.
func (r *Rules) onEdge(e *game.Entity) bool {
	for _, s := range r.d.train.Frames[e.Frame-1].Steps {
		if hyp(e.X-s.To[0], e.Z-s.To[1]) < 1 {
			return true
		}
	}
	return false
}

// strike hits what is in front: them first, and if there is nobody, a tree.
func (r *Rules) strike(p *game.Player, want *game.Entity) {
	h := hero(p)
	h.hands = hands{}
	if r.early(p) {
		return
	}
	b := &r.d.Hero
	it := r.d.it(p.Self.Held)
	if it.ammo != 0 {
		r.shoot(p, it, want)
		return
	}
	dmg, reach := max(it.Damage, b.Fist), max(it.Reach, b.Reach)
	r.near = r.near[:0]
	for _, e := range r.mons {
		if mon(e).Mode == modeFade || !r.touchable(p, e) {
			continue
		}
		d := between(p.Entity, e) - e.R
		if d < reach && (d < 0.3 || e == want || r.turn(p.Entity, e.WX, e.WZ) < b.Arc) {
			if e == want {
				d -= 1
			}
			r.near = append(r.near, spot{e, d})
		}
	}
	if len(r.near) == 0 {
		if i := r.ahead(p); i >= 0 && p.Frame == 0 {
			r.work(p, i)
			return
		}
		h.cool = b.Swing * r.tire(h, b.SwingCost*0.5)
		r.emit(ev{what: proto.WhatMiss, src: p.ID})
		return
	}
	h.cool = b.Swing * r.tire(h, b.SwingCost)
	for range 2 { // a swing takes two at most
		k := -1
		for i := range r.near {
			if r.near[i].e != nil && (k < 0 || r.near[i].d < r.near[k].d) {
				k = i
			}
		}
		if k < 0 {
			break
		}
		e := r.near[k].e
		r.near[k].e = nil
		r.wound(e, dmg, p)
		// It reels but stays: say at once that this is not the thing for it.
		if dmg < r.d.it(r.d.axe).Damage/2 && e.HP > 0 && !mon(e).Still && (h.weak == 0 || r.g.Now-h.weak > weakEvery) {
			h.weak = r.g.Now
			r.emitTo(p, ev{what: proto.WhatToast, dst: p.ID, key: "hint.weak_blow"})
			r.log("weak blow", p)
		}
	}
}

const weakEvery = 90 // seconds between two such hints

// ahead is what one can work on right in front, -1 if nothing.
func (r *Rules) ahead(p *game.Player) int {
	best, bd := -1, float32(9)
	r.g.NearObjects(p.WX, p.WZ, r.d.Hero.WorkReach+1, func(i int, o *game.Object) bool {
		if o.State != 0 || r.kinds[o.Type] == nil {
			return true
		}
		if d := hyp(o.X-p.WX, o.Z-p.WZ) - o.R; d < r.d.Hero.WorkReach && d < bd && r.turn(p.Entity, o.X, o.Z) < 1 {
			best, bd = i, d
		}
		return true
	})
	return best
}

func (r *Rules) shoot(p *game.Player, it *itemDef, want *game.Entity) {
	h := hero(p)
	if !take(p.Self.Slots, it.ammo, 1) {
		r.fail(p, "ammo")
		h.cool = 0.4
		return
	}
	p.Touch()
	h.cool = it.Rate
	var best *game.Entity
	bs := float32(1e9)
	for _, e := range r.mons {
		d := between(p.Entity, e)
		if mon(e).Mode == modeFade || d > it.Reach {
			continue
		}
		a := r.turn(p.Entity, e.WX, e.WZ)
		if e == want {
			a *= 0.3
		}
		if s := d + a*40; a < 0.2+0.4/max(d, 1) && s < bs && (d < 3 || p.Frame != 0 || r.g.Sees(p.WX, p.WZ, e.WX, e.WZ)) {
			best, bs = e, s
		}
	}
	if best == nil {
		s, c := math.Sincos(float64(r.facing(p.Entity)))
		r.emit(ev{what: proto.WhatMiss, src: p.ID, typ: it.ammo, x: p.WX + float32(s)*it.Reach, z: p.WZ + float32(c)*it.Reach})
		return
	}
	r.emit(ev{what: proto.WhatSound, src: p.ID, dst: best.ID, typ: it.ammo, key: "nail"})
	r.wound(best, it.Damage, p)
}

// work: one blow at a tree, a crate, a pile.
func (r *Rules) work(p *game.Player, i int) {
	h := hero(p)
	o := &r.g.Objects[i]
	d := r.kinds[o.Type]
	switch {
	case d == nil:
		r.fail(p, "nothing")
		return
	case o.State != 0:
		r.fail(p, "gone")
		return
	case p.Frame != 0 || hyp(o.X-p.WX, o.Z-p.WZ)-o.R > r.d.Hero.WorkReach:
		r.fail(p, "far")
		return
	case r.early(p):
		return
	}
	it := r.d.it(p.Self.Held)
	pow, what := uint8(1), proto.WhatPick
	switch d.Act {
	case "chop":
		pow, what = max(1, it.Chop), proto.WhatChop
		if p.Who == ranger && it.Chop > 0 {
			pow += r.d.roster.person(ranger).ChopBonus
		}
	case "pry":
		pow, what = max(1, it.Pry), proto.WhatPry
	}
	h.cool = r.d.Hero.Work * r.tire(h, r.d.Hero.WorkCost)
	if d.Act == "chop" || d.Act == "pry" {
		if p.Who == signal {
			h.cool *= r.d.roster.person(signal).WorkScale
		}
		if r.linked(9) {
			h.cool *= r.duo(9).WorkScale
		}
	}
	h.hands = hands{}
	hp := o.HP
	if hp == 0 {
		hp = d.HP
	}
	if hp > pow {
		r.g.SetObject(i, 0, hp-pow)
		r.emit(ev{what: what, src: p.ID, x: o.X, z: o.Z, n: int(hp - pow)})
		return
	}
	// A cut tree has no health left: the byte says which way it was struck, so both players see the same fall.
	way := uint8(0)
	if d.Act == "chop" {
		_, f := math.Modf(math.Atan2(float64(o.X-p.WX), float64(o.Z-p.WZ))/(2*math.Pi) + 1)
		way = 1 + uint8(f*254.99)
	}
	r.g.SetObject(i, 1, way)
	r.emit(ev{what: what, src: p.ID, x: o.X, z: o.Z})
	r.s.Stats.Chopped++
	r.log("cut", p)
	r.found(p, r.g.Map.ObjectTypes[o.Type])
	if d.gives != 0 {
		r.gain(p, d.gives, d.N+r.rest(d.gives, d.N))
	}
	for k, it := range d.loot {
		n := d.Loot.defs[k]
		r.gain(p, it, uint16(n[0]+r.g.Rand.Intn(n[1]-n[0]+1)))
	}
}

// rest is what the goal would still lack after n more, if that is not worth one more tree: this one
// gives it too.
func (r *Rules) rest(item, n uint16) uint16 {
	q, s := r.current()
	if q == nil || q.Steps[s.Step].Do != "gather" || q.Steps[s.Step].item != item {
		return 0
	}
	st := &q.Steps[s.Step]
	if left := int(st.N) - r.progress(st, s) - int(n); left == 1 || left == 2 {
		return uint16(left)
	}
	return 0
}

func (r *Rules) nearBuild(p *game.Player, what string) bool {
	for f := range r.fix {
		for _, e := range r.fix[f] {
			if r.d.types[e.Type] == what && e.Frame == p.Frame && between(p.Entity, e) < 3 {
				return true
			}
		}
	}
	return false
}

func (r *Rules) craft(p *game.Player, n int) {
	if r.play != nil && r.play.craft(p, n) {
		return
	}
	h := hero(p)
	if n <= 0 || n >= len(r.d.recipe) {
		r.fail(p, "nothing")
		return
	}
	if r.early(p) {
		return
	}
	c := &r.d.recipe[n]
	switch {
	case c.item == 0 || c.Chapter > int(r.g.World.Chapter):
		r.fail(p, "later")
		return
	case !has(p.Self.Slots, c.needs):
		r.lack(p, c.needs)
		return
	case c.Near != "" && !r.nearBuild(p, c.Near):
		r.fail(p, "near_"+c.Near)
		return
	}
	h.cool, h.making = c.Time, n
}

// made: the hands are through with it, now it is there. Whoever fell or left meanwhile has the wood still.
func (r *Rules) made(p *game.Player, n int) {
	hero(p).making = 0
	c := &r.d.recipe[n]
	if !r.up(p) || !has(p.Self.Slots, c.needs) {
		return
	}
	for _, s := range c.needs {
		take(p.Self.Slots, s.item, int(s.n))
	}
	r.gain(p, c.item, max(c.N, 1))
	r.s.Crafted[c.Item]++
	p.Touch()
	r.emit(ev{what: proto.WhatCraft, src: p.ID, typ: c.item, n: int(max(c.N, 1))})
	r.log("craft", p)
}

// build puts a thing on a window, on its place in the car, or on the ground.
func (r *Rules) build(p *game.Player, n int, on *game.Entity, key string, x, z, yaw float32) {
	h := hero(p)
	if n <= 0 || n >= len(r.d.recipe) {
		r.fail(p, "nothing")
		return
	}
	if r.early(p) {
		return
	}
	c := &r.d.recipe[n]
	if c.build == 0 || c.Chapter > int(r.g.World.Chapter) {
		r.fail(p, "later")
		return
	}
	d := r.d.bd(c.build)
	if !has(p.Self.Slots, c.needs) {
		r.lack(p, c.needs)
		return
	}
	var made *game.Entity
	switch d.On {
	case "window":
		if on == nil || on.Type != r.d.window {
			on = r.nearWindow(p)
		}
		if on == nil || !r.reach(p, on) {
			r.fail(p, "far")
			return
		}
		f := fixed(on)
		switch {
		case d.Hides && on.State&buildCurtain == 0:
			on.State |= buildCurtain
		case !d.Hides && f.Boards < d.HP*3/4:
			f.Boards = d.HP
			on.State |= buildBoarded
			r.showWindow(on)
		default:
			r.fail(p, "place")
			return
		}
		made = on
	case "mount":
		if made = r.mount(p, c, d, key); made == nil {
			r.fail(p, "place")
			return
		}
	default:
		if p.Frame != 0 || hyp(x-p.WX, z-p.WZ) > 5 {
			r.fail(p, "far")
			return
		}
		if len(r.builds) >= r.d.World.BuildMax || !r.g.CanBuild(x, z, max(d.R, d.Long*0.65)) {
			r.fail(p, "place")
			return
		}
		made = r.raise(c.build, 0, x, 0, z, yaw)
		made.Owner = p.ID
		if d.Solid {
			r.g.Block(made)
		}
	}
	for _, s := range c.needs {
		take(p.Self.Slots, s.item, int(s.n))
	}
	h.cool = c.Time
	p.Touch()
	r.s.Stats.Built++
	r.emit(ev{what: proto.WhatBuild, src: p.ID, dst: made.ID, typ: c.build, at: made})
	r.log("build", p)
}

func (r *Rules) nearWindow(p *game.Player) (best *game.Entity) {
	bd := r.d.Hero.UseReach
	for _, w := range r.wins {
		if w.Frame != p.Frame || w.State&buildBoarded != 0 {
			continue
		}
		if d := between(p.Entity, w) + r.turn(p.Entity, w.WX, w.WZ)*0.5; d < bd {
			best, bd = w, d
		}
	}
	return
}

func (r *Rules) mount(p *game.Player, c *recipe, d *buildDef, key string) *game.Entity {
	for f := range r.d.train.Frames {
		car := &r.d.train.Frames[f]
		for i := range car.Mounts {
			m := &car.Mounts[i]
			if key != "" && key != car.ID+":"+m.ID && key != string(rune('1'+f))+":"+m.ID || int(p.Frame) != f+1 {
				continue
			}
			ok := false
			for _, w := range m.For {
				ok = ok || w == c.Build
			}
			for _, e := range r.fix[f+1] {
				ok = ok && fixed(e).Place != m.ID
			}
			if ok {
				e := r.raise(c.build, uint8(f+1), m.At[0], m.At[1], m.At[2], m.Yaw)
				fixed(e).Place = m.ID
				if d.Light > 0 || d.Warms > 0 {
					e.State |= buildOn
				}
				return e
			}
		}
	}
	return nil
}

func (r *Rules) demolish(p *game.Player, e *game.Entity) {
	if e == nil || e.Kind != proto.KindBuild {
		r.fail(p, "nothing")
		return
	}
	if !r.reach(p, e) {
		r.fail(p, "far")
		return
	}
	c := r.d.bd(e.Type).recipe
	if e.Type == r.d.window && e.State&buildBoarded != 0 {
		c = r.d.bd(r.d.shutter).recipe
		fixed(e).Boards = 0
		r.showWindow(e)
	} else if r.d.bd(e.Type).Fixed {
		r.fail(p, "nothing")
		return
	}
	if c != nil {
		for _, s := range c.needs {
			r.gain(p, s.item, s.n/2)
		}
	}
	if e.Type != r.d.window {
		r.ruin(e, p.ID)
	}
}

func (r *Rules) eat(p *game.Player, item uint16) {
	h := hero(p)
	d := r.d.it(item)
	b := &r.d.Hero
	if d.Kind != "food" || count(p.Self.Slots, item) == 0 {
		r.fail(p, "nothing")
		return
	}
	if r.early(p) {
		return
	}
	if (d.Food == 0 || h.Food > b.Food-3) && (d.HP == 0 || h.HP > b.HP-3) && (d.Warmth == 0 || h.Warmth > b.Warmth-3) {
		r.fail(p, "full")
		return
	}
	if !take(p.Self.Slots, item, 1) {
		return
	}
	h.Food, h.HP, h.Warmth = min(b.Food, h.Food+d.Food), min(b.HP, h.HP+d.HP), min(b.Warmth, h.Warmth+d.Warmth)
	h.cool = max(d.Time, 0.5)
	what := proto.WhatEat
	if d.Food == 0 {
		what = proto.WhatHeal
	}
	r.emit(ev{what: what, src: p.ID, typ: item})
	p.Touch()
}

func (r *Rules) moveItem(p *game.Player, box *game.Entity, from, to int) {
	if box != nil && (box.Kind != proto.KindBuild || !r.reach(p, box)) {
		r.fail(p, "far")
		return
	}
	get := func(i int) ([]proto.Slot, int) {
		if i >= 128 && box != nil {
			return fixed(box).Slots, i - 128
		}
		return p.Self.Slots, i
	}
	a, i := get(from)
	b, k := get(to)
	if i >= len(a) || k >= len(b) {
		r.fail(p, "nothing")
		return
	}
	it := a[i].Item
	shift(a, i, b, k, r.d.it(it).Stack)
	p.Touch()
	if box != nil && from >= 128 && to < 128 && b[k].Item == it {
		r.hand(p, it)
	}
	if box != nil {
		r.showBox(p, box)
	}
}

// showBox opens a chest: the slots go as a note, Value is how much is inside.
func (r *Rules) showBox(p *game.Player, e *game.Entity) {
	n := 0
	for _, s := range fixed(e).Slots {
		n += int(s.N)
	}
	e.Value = uint16(n)
	r.g.Note(p, "crate", map[string]any{"id": e.ID, "slots": fixed(e).Slots})
}

func (r *Rules) gift(p *game.Player, e *game.Entity, item uint16, n int) {
	o := r.playerOf(e)
	if o == nil || o == p || !o.Online {
		r.fail(p, "nothing")
		return
	}
	if between(p.Entity, e) > 3 {
		r.fail(p, "far")
		return
	}
	n = min(max(n, 1), count(p.Self.Slots, item))
	if n == 0 || item == 0 {
		r.fail(p, "nothing")
		return
	}
	left := put(o.Self.Slots, item, uint16(n), r.d.it(item).Stack)
	if int(left) == n {
		r.fail(p, "bag")
		return
	}
	take(p.Self.Slots, item, n-int(left))
	r.emit(ev{what: proto.WhatGift, src: p.ID, dst: o.ID, typ: item, n: n - int(left)})
	p.Touch()
	o.Touch()
	r.hand(o, item)
}

func (r *Rules) dodge(p *game.Player) {
	h := hero(p)
	b := &r.d.Hero
	if h.dodge > 0 {
		r.fail(p, "busy")
		return
	}
	if h.Stamina < b.DodgeCost {
		r.fail(p, "tired")
		return
	}
	h.Stamina -= b.DodgeCost
	h.rest = 0
	h.dodging, h.dodge = b.Dodge, b.DodgeCooldown
	h.hands, h.Seat = hands{}, 0
}

// use is the one button: the natural thing with what one looks at.
func (r *Rules) use(p *game.Player, e *game.Entity, obj int) {
	if r.play != nil && r.play.use(p, e, obj) {
		return
	}
	if e == nil {
		if obj < 0 {
			obj = r.ahead(p)
		}
		if obj >= 0 {
			r.work(p, obj)
		} else {
			r.fail(p, "nothing")
		}
		return
	}
	if !r.reach(p, e) {
		r.fail(p, "far")
		return
	}
	switch e.Kind {
	case proto.KindPlayer:
		r.help(p, e)
	case proto.KindItem:
		r.take(p, e)
	case proto.KindProp:
		if r.nameOf(e) == "lift_scheme" && r.earlyAnswer(p) {
			return
		}
		if e == r.tree {
			switch m := r.mate(p); {
			case r.hasSaw(p):
				r.hold(p, proto.DoWork, e.ID)
			case m != nil && count(m.Self.Slots, r.d.saw) > 0:
				r.fail(p, "saw_mate")
			case r.have(r.d.saw) > 0:
				r.fail(p, "saw_box")
			default:
				r.fail(p, "saw")
			}
		} else {
			r.read(p, e)
		}
	case proto.KindBuild:
		r.operate(p, e)
	default:
		r.fail(p, "nothing")
	}
}

// help begins to raise a friend; the hands go on by themselves while one stands still.
func (r *Rules) help(p *game.Player, e *game.Entity) {
	o := r.playerOf(e)
	if o == nil || o == p || hero(o).Down == 0 {
		r.fail(p, "nothing")
		return
	}
	if between(p.Entity, e) > r.d.Down.ReviveReach {
		r.fail(p, "far")
		return
	}
	r.hold(p, proto.DoRevive, e.ID)
}

// hasSaw: one saw is for both. Who has gone with it in the bag has left it by the tree.
func (r *Rules) hasSaw(p *game.Player) bool {
	for _, o := range r.g.Players {
		if count(o.Self.Slots, r.d.saw) > 0 && (o == p || !r.here(o) || between(p.Entity, o.Entity) < 6) {
			return true
		}
	}
	return false
}

// trunk shows or hides the tree across the rails: it is drawn by the world, ours is what one saws.
func (r *Rules) trunk(x, z float32, state uint8) {
	r.g.NearObjects(x, z, 8, func(i int, o *game.Object) bool {
		if r.g.Map.ObjectTypes[o.Type] == "fallen" && o.State != state {
			r.g.SetObject(i, state, 0)
		}
		return true
	})
}

// Even after the cut, the pair can still be helping one another back to the train.
func (r *Rules) calmAtTree() bool {
	return r.g.World.Mode != 2 && r.g.World.Chapter == 1 && r.s.Phase == proto.PhaseStop &&
		r.ch.Track.Stops[r.s.Stop].Forced
}

// sawing: two at the ends of one saw are almost twice as fast (saw in the chapter).
func (r *Rules) sawing(p *game.Player, k *hands, dt float32) {
	if r.tree == nil || k.id != r.tree.ID {
		*k = hands{}
		return
	}
	if !r.hasSaw(p) { // it was given away or carried off
		*k = hands{}
		return
	}
	rate := 1 / r.ch.Saw.Alone
	if m := r.mate(p); m != nil && hero(m).hands.on && hero(m).hands.id == k.id {
		rate = 0.5 / r.ch.Saw.Both
		if r.linked(9) {
			rate *= r.duo(9).SpeedScale
		}
	}
	r.s.Saw += rate * dt
	r.tree.Value = uint16(r.s.Saw * 100)
	if r.g.Tick%16 == 0 {
		r.emit(ev{what: proto.WhatChop, src: p.ID, dst: r.tree.ID, n: int(r.s.Saw * 100)})
	}
	if r.s.Saw < 1 {
		return
	}
	r.emit(ev{what: proto.WhatBroke, src: p.ID, dst: r.tree.ID, typ: r.tree.Type, x: r.tree.WX, z: r.tree.WZ})
	r.trunk(r.tree.WX, r.tree.WZ, 1)
	r.tree.HP, r.tree.R = 0, 0 // two halves lie on both sides of the rails
	r.tree = nil
	if r.calmAtTree() {
		near, grace := r.d.Down.BreathNear, r.ch.Saw.CalmGrace
		// A longer stun would freeze them before the first step back.
		r.startBack(p, near, min(grace, r.d.Passenger.BeamHold))
		for _, other := range r.g.Players {
			if r.up(other) && between(p.Entity, other.Entity) < near {
				h := hero(other)
				h.grace = max(h.grace, grace)
			}
		}
	}
	for _, o := range r.g.Players {
		if r.here(o) && hero(o).hands.what == proto.DoWork {
			hero(o).hands = hands{}
			r.gain(o, r.d.wood, 4)
		}
	}
	r.log("clear", p)
}
