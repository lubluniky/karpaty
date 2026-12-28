package rules

import (
	"math/rand"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// A friend for somebody who plays alone: the bot of the tests with other manners. It stays close,
// holds the light, cuts wood, feeds the fire, fights and raises the fallen, and does its half of
// what takes two. The story is left to the person; only when they are stuck does it take a step.

type helper struct {
	bot
	world  *game.Map
	lead   bool    // does the step itself
	led    bool    // has done so once
	yours  float64 // when the person did something last
	yx, yz float32
	gazeAt float64
	gaze   *game.Entity // nil: where the friend looks
	stoked bool         // at the fire until it burns well
	filled float64      // when the box was filled
	follow bool
}

// company seats the helper by somebody who is alone, and lets them go when there is no need.
func (r *Rules) company(dt float32) {
	if !r.Mate {
		return
	}
	var me, you *game.Player
	people := 0
	for _, p := range r.g.Players {
		switch {
		case !p.Online:
		case p.Bot:
			me = p
		default:
			people++
			you = p
		}
	}
	if people != 1 {
		if me != nil {
			r.g.Quit(me)
		}
		r.helper, r.alone = nil, 0
		return
	}
	if me == nil {
		r.helper = nil
		if you.Loading {
			return
		}
		if r.alone += dt; float64(r.alone) < r.d.Mate.Wait {
			return
		}
		for _, o := range r.g.Players { // somebody was in it a moment ago and wants it back
			if h := hero(o); o != you && h.Human > 0 && r.g.Now-h.Human < r.d.Mate.Back {
				return
			}
		}
		r.alone = 0
		me = r.g.Enter("", 1-you.Hero&1)
		me.Bot = true
		if between(me.Entity, you.Entity) > 30 {
			r.seat(me)
		}
		r.log("mate", me)
	}
	if you.Who != 0 && me.Who == 0 {
		who := stoker
		if you.Who == who {
			who = ranger
		}
		r.g.Cast(me, who)
	}
	if h := r.helper; h == nil || h.p != me || h.world != r.g.Map {
		r.helper = &helper{world: r.g.Map, yours: r.g.Now}
		r.helper.bot = bot{g: r.g, r: r, p: me, skill: r.d.Mate.Skill, target: -1, rnd: rand.New(rand.NewSource(r.g.Rand.Int63()))}
	}
	me.Loading = false
	r.helper.guard = you
	r.helper.from()
	r.helper.help(you)
	r.helper.settle()
}

func (h *helper) help(you *game.Player) {
	b, g, r, p := &h.bot, h.g, h.r, h.p
	me, d := hero(p), &r.d.Mate
	y := hero(you)
	if y.acted > h.yours || hyp(you.X-h.yx, you.Z-h.yz) > 0.7 {
		h.yours, h.yx, h.yz = g.Now, you.X, you.Z
	}
	if me.Down > 0 {
		h.lead = false
		return
	}
	// The human chooses the moment. The helper answers without interrupting
	// work and never spends the person's ability to make a story decision.
	if p.Who != 0 && r.up(you) && r.canAnswer(you) && r.closeEnough(p, you) &&
		r.skill(p).Ready <= g.Now && !r.quietHands() && (!r.ticket(p.Self.Held) || r.shown()) {
		b.do(proto.Act{Do: proto.DoAbility})
	}
	if y.Down > 0 && (b.foe == nil || between(p.Entity, b.foe) > 3) {
		if b.step(you.Frame, you.X, you.Z, 1.2, true) && !me.hands.on {
			b.do(proto.Act{Do: proto.DoRevive, Has: proto.ActHasId, Id: you.ID})
		}
		if !me.hands.on {
			b.fight()
		}
		return
	}
	b.haste = h.lead
	if h.home(you) {
		return
	}
	if b.fight() {
		return
	}
	if it, ok := r.d.item("bandage"); ok == nil && me.HP < 50 && g.Now > b.next && count(p.Self.Slots, it) > 0 {
		b.do(proto.Act{Do: proto.DoEat, Has: proto.ActHasItem, Item: it})
		b.next = g.Now + 1
	}
	if you.Loading {
		return
	}
	q, s := r.current()
	if q == nil {
		h.beside(you)
		return
	}
	step := &q.Steps[s.Step]
	// The train goes by itself: the time on this step says nothing.
	limit := d.Stuck
	if h.led && g.Now-h.yours > 60 { // they went for tea: no need to wait so long for every step
		limit = d.Again
	}
	h.lead = s.T > limit && !r.moving() && !(step.Do == "aboard" && you.Frame == 0)
	if r.play != nil { // the story is told elsewhere, and its script knows the half of the friend
		lead := h.lead
		h.lead, b.leash = false, d.Leash
		if lead {
			b.leash = 0
		}
		if r.play.help(b, you, lead) {
			h.led = h.led || lead
			return
		}
		b.leash = d.Leash
		if !h.chore(q, s, you) {
			h.beside(you)
		}
		return
	}
	if h.lead {
		h.led = true
		b.leash, b.alone = 0, true
		b.play()
		b.alone = false
		return
	}
	b.leash = d.Leash
	if h.joint(q, s, you) || h.chore(q, s, you) {
		return
	}
	h.beside(you)
}

// home: the friend is in the train and only waits for it. There is always one more of them out
// there, so it does not finish the fight: it runs, and hits only who is in the way.
func (h *helper) home(you *game.Player) bool {
	b, r, p := &h.bot, h.r, h.p
	if p.Frame != 0 || you.Frame == 0 || you.Loading {
		return false
	}
	if q, s := r.current(); (h.lead || r.play != nil) && q != nil && q.Steps[s.Step].Do != "aboard" {
		return false // it has work out here instead of them, or the script of the chapter knows better
	}
	for _, e := range r.mons {
		if m := mon(e); m.Mode != modeFade && between(p.Entity, e) < 1.6 && r.touchable(p, e) && hero(p).cool <= 0 {
			b.weapon()
			b.do(proto.Act{Do: proto.DoAttack, Has: proto.ActHasId, Id: e.ID})
			break
		}
	}
	b.step(2, 0, 3, 0.5, true)
	return true
}

// joint is what takes two: its half of it, after or together with the friend.
func (h *helper) joint(q *quest, s *questState, you *game.Player) bool {
	b, g, r, p := &h.bot, h.g, h.r, h.p
	bit := func(o *game.Player) uint8 { return 1 << (o.Hero & 7) }
	switch {
	case q.ID == "wake" && s.Step == 0:
		mine := r.d.tickets[p.Hero&1]
		if count(p.Self.Slots, mine) > 0 {
			return false
		}
		b.pause("ticket", 4)
		for _, e := range r.items {
			if e.Type == mine {
				if g.Now > b.think && b.step(e.Frame, e.X*0.3, e.Z, 0.4, false) {
					b.useIt(e)
				}
				return true
			}
		}
	case q.ID == "wake":
		if you.State&heroTicket == 0 && s.T < 20 {
			return false
		}
		b.pause("hold", 2)
		if g.Now > b.think {
			b.hold(r.d.tickets[p.Hero&1])
		}
		if b.step(you.Frame, you.X, you.Z, 1.4, false) {
			r.look(p.Entity, you.WX, you.WZ)
		}
		return true
	case q.ID == "radio":
		used := r.s.Used["radio"]
		if used&bit(p) != 0 || used&bit(you) == 0 && s.Step == 0 {
			return false
		}
		b.pause("radio", 3)
		if g.Now > b.think && b.step(1, -0.3, -1.8, 0.4, false) {
			r.look(p.Entity, r.gauges.radio.WX, r.gauges.radio.WZ)
			b.useIt(r.gauges.radio)
		}
		return true
	case r.tree != nil && r.s.Phase == proto.PhaseStop && q.ID == "tree":
		if k := &hero(you).hands; k.on && k.id == r.tree.ID {
			side := float32(1.4)
			if you.WX > r.tree.WX {
				side = -1.4
			}
			if hero(p).hands.on {
				return true
			}
			if b.step(0, r.tree.X+side, r.tree.Z, 0.5, true) {
				r.look(p.Entity, r.tree.WX, r.tree.WZ)
				b.useIt(r.tree)
			}
			return true
		}
		if s.T > r.d.Mate.Tools && r.have(r.d.saw) == 0 {
			for _, e := range r.items {
				if e.Type == r.d.saw {
					if b.step(e.Frame, 0.2, e.Z, 0.5, false) {
						b.useIt(e)
					}
					return true
				}
			}
		}
	}
	return false
}

// chore is work that is always there: wood and fire.
func (h *helper) chore(q *quest, s *questState, you *game.Player) bool {
	b, g, r, p := &h.bot, h.g, h.r, h.p
	d := &r.d.Mate
	// It took the only axe while the friend was away: here you are.
	if r.d.axe != 0 && count(p.Self.Slots, r.d.axe) > 0 && count(you.Self.Slots, r.d.axe) == 0 && p.Frame == you.Frame && between(p.Entity, you.Entity) < 2.8 && g.Now > b.next && g.Now-h.yours < 20 {
		b.next = g.Now + 2
		b.do(proto.Act{Do: proto.DoGive, Has: proto.ActHasId | proto.ActHasItem | proto.ActHasN, Id: you.ID, Item: r.d.axe, N: 1})
	}
	wood, stands := count(p.Self.Slots, r.d.wood), r.s.Phase == proto.PhaseStop && !r.moving()
	fire := r.s.Engine.Fire
	burns := r.moving() || r.questDone("wood") && (q.ID != "steam" || s.T > 25 || s.Step > 0)
	switch {
	case stands && you.Frame == 0 && r.questDone("axe") && wood < d.Wood && (q.ID == "wood" || r.have(r.d.wood) < 14):
		b.pause("wood", 3)
		if g.Now > b.think {
			b.weapon()
			b.cut()
			return b.target >= 0
		}
		return false
	case wood >= 4 && you.Frame != 0 && g.Now-h.filled > 40:
		if p.Frame == 1 && hyp(p.X, p.Z+2.4) < 0.6 {
			h.filled = g.Now
		}
		b.fillBox()
		return true
	case burns && b.fuel() > 0 && (h.stoked || fire < d.Fire[1] || fire < d.Fire[0] && you.Frame != 1):
		h.stoked = fire < d.Fire[2] && !(you.Frame == 1 && fire > d.Fire[0])
		b.stoke(d.Fire[2])
		return true
	}
	h.stoked = false
	return false
}

// beside keeps near the friend, looks around and lights where they look.
func (h *helper) beside(you *game.Player) {
	b, g, r, p := &h.bot, h.g, h.r, h.p
	d := &r.d.Mate
	b.job = ""
	if t := p.Self.Held; t == r.d.tickets[0] || t == r.d.tickets[1] {
		b.weapon()
	}
	if off := hero(p).Off; off != hero(you).Off && g.Now > b.next || off && p.Frame == 0 && g.Now > b.next {
		if off || p.Frame != 0 {
			b.next = g.Now + 1.5
			b.do(proto.Act{Do: proto.DoLight})
		}
	}
	dist := between(p.Entity, you.Entity)
	switch {
	case p.Frame == 0 && r.moving() || p.Frame == 0 && r.s.Engine.Throttle > 0: // it leaves
		b.step(2, 0, 3, 0.5, true)
		return
	case you.Frame == 0 && p.Frame != 0 && r.moving():
		// They will come back on: jumping after them helps nobody.
	case you.Frame == 1:
		x := float32(0.72)
		if you.X > 0 {
			x = -x
		}
		if p.Frame != 1 || hyp(p.X-x, p.Z+2) > 0.9 {
			b.step(1, x, -2, 0.3, false)
			return
		}
	case you.Frame != p.Frame:
		if you.Frame != 0 {
			b.step(you.Frame, 0, you.Z, 1.6, false)
			return
		}
		b.step(0, you.X, you.Z, d.Near, dist > d.Run)
		return
	default:
		near, far := d.Near, d.Far
		if p.Frame != 0 {
			near, far = 1.5, 2.6
		}
		if dist > far {
			h.follow = true
		} else if dist < near {
			h.follow = false
		}
		if h.follow {
			x := you.X
			if p.Frame != 0 {
				x = clamp(x, -0.25, 0.25)
			}
			b.step(p.Frame, x, you.Z, near*0.9, dist > d.Run)
			return
		}
	}
	// Nothing to do: looks where the friend looks, at who stands between the trees, at the friend.
	if g.Now > h.gazeAt {
		h.gazeAt = g.Now + 2.5 + b.rnd.Float64()*4
		h.gaze = nil
		if k := b.rnd.Float64(); k < 0.35 {
			best := float32(35)
			for _, e := range r.mons {
				if l := between(p.Entity, e); l < best && mon(e).Mode != modeFade {
					h.gaze, best = e, l
				}
			}
		} else if k < 0.55 {
			h.gaze = you.Entity
		}
	}
	if h.gaze.Alive() {
		r.look(p.Entity, h.gaze.WX, h.gaze.WZ)
	} else {
		p.Yaw = you.Yaw + g.Pose[you.Frame].Yaw - g.Pose[p.Frame].Yaw
	}
}
