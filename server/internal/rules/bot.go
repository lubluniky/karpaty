package rules

import (
	"math"
	"math/rand"
	"slices"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// The one who plays without a screen: both heroes in the tests, the second one for somebody who
// is here alone (mate.go). It sees and does no more than a client can: Walk and Act.

// bot plays like a person who is not in a hurry: it reads the quests, walks on its feet, looks
// where it goes, thinks between two things and is late with every answer.
type bot struct {
	g             *game.Game
	r             *Rules
	p             *game.Player
	rnd           *rand.Rand
	timid, greedy bool
	bonusUntil    float64
	skill         float64 // 0 a beginner, 1 at home here
	bare          bool    // boards no window
	runs          bool    // to the cab at once, the friend may follow as they can
	eyes          bool    // knows only of those it saw, heard or felt, as people do
	dark          bool    // never lights the lamp
	knows         map[uint16]float64
	combat        func() bool // optional perception policy for simulated players

	think  float64 // until then it stands and thinks
	job    string
	next   float64 // the next act
	foe    *game.Entity
	seen   float64 // when it saw the foe
	calm   float64 // the last time a foe was near enough to matter
	hp     float32
	target int     // object to cut
	bored  float64 // seconds when nothing happened around
	alone  bool    // the friend is here but does nothing: all the work is its own
	dodged bool
	short  bool // went for more wood

	blow    float64      // when somebody was last hit in this fight, or nobody was around
	haste   bool         // the work does not wait until everybody around is gone
	guard   *game.Player // whom it looks after
	leash   float32      // how far from them it goes to work, 0: as far as it likes
	act     uint8        // what the hands show, until busy
	busy    float64
	yaw     float32 // before this tick
	frame   uint8
	ox, oz  float32
	sx, sz  float32 // where it was a second ago, to see that it is stuck
	still   float64
	around  float64 // until then it goes around what is in the way
	ax, az  float32
	stepped uint32  // the tick of its last step
	went    float32 // seconds on the way to the tree it has chosen
	shun    []int   // trees it could not get to
	cover   float32 // seconds it has stayed outside with the friend
}

const (
	botTurn = 5.5 // radians a second: a head does not turn at once
	botHand = 0.45
)

func (b *bot) do(a proto.Act) {
	b.g.Do(b.p, &a)
	show, sec := uint8(0), botHand
	switch a.Do {
	case proto.DoAttack:
		show = proto.AnimAttack
	case proto.DoWork:
		show, sec = proto.AnimChop, 0.6
	case proto.DoStoke:
		show, sec = proto.AnimStoke, 1
	case proto.DoCraft, proto.DoBuild:
		show, sec = proto.AnimBuild, 1.2
	case proto.DoUse, proto.DoPick, proto.DoGive:
		show = proto.AnimGather
	case proto.DoThrottle, proto.DoBrake, proto.DoWhistle:
		show = proto.AnimPull
	}
	if show != 0 && (b.act != show || b.g.Now > b.busy) {
		b.act, b.busy = show, b.g.Now+sec
		b.p.Play(show)
	}
}

// tick is a twentieth of a second of a whole life: the bot plays the chapter by itself.
func (b *bot) tick() {
	b.from()
	b.play()
	b.settle()
}

func (b *bot) from() { b.yaw, b.frame, b.ox, b.oz = b.p.Yaw, b.p.Frame, b.p.X, b.p.Z }

// settle turns the head no faster than a neck can and shows what the body does.
func (b *bot) settle() {
	p, g := b.p, b.g
	if p.Frame != b.frame {
		b.yaw += g.Pose[b.frame].Yaw - g.Pose[p.Frame].Yaw
	}
	const most = botTurn / game.Rate
	d := math.Remainder(float64(p.Yaw-b.yaw), 2*math.Pi)
	p.Yaw = float32(math.Remainder(float64(b.yaw)+max(-most, min(most, d)), 2*math.Pi))
	h := hero(p)
	if h.Down > 0 {
		return
	}
	v := float32(0)
	if p.Frame == b.frame {
		v = hyp(p.X-b.ox, p.Z-b.oz) * game.Rate
	}
	a := uint8(proto.AnimIdle)
	switch {
	case h.hands.on && h.hands.what == proto.DoRevive:
		a = proto.AnimRevive
	case h.hands.on:
		a = proto.AnimChop
	case g.Now < b.busy && v < 0.3:
		a = b.act
	case v > (b.r.d.Hero.Walk+b.r.d.Hero.Run)/2:
		a = proto.AnimRun
	case v > 0.3:
		a = proto.AnimWalk
	}
	if p.Anim&127 != a {
		p.Anim = a
	}
}

// free: no wall of the car and no shut door on a short way.
func (b *bot) free(frame uint8, x1, z1, x2, z2 float32) bool {
	c := &b.r.d.train.Frames[frame-1]
	side := func(px, pz, qx, qz, x, z float32) bool { return (qx-px)*(z-pz) > (qz-pz)*(x-px) }
	for i := range c.Walls {
		w := &c.Walls[i]
		if side(x1, z1, x2, z2, w[0], w[1]) != side(x1, z1, x2, z2, w[2], w[3]) && side(w[0], w[1], w[2], w[3], x1, z1) != side(w[0], w[1], w[2], w[3], x2, z2) {
			return false
		}
	}
	return b.r.doorsOpen(frame, z1, z2)
}

// walk goes straight in a car and around everything on the ground; true when there.
func (b *bot) walk(tx, tz, d float32) bool {
	p, g := b.p, b.g
	dx, dz := tx-p.X, tz-p.Z
	l := hyp(dx, dz)
	if l < 0.05 {
		return true
	}
	if b.stepped == g.Tick {
		return false // two wishes in one tick are not two steps
	}
	b.stepped = g.Tick
	if p.Frame != 0 {
		k := min(1, d/l)
		if x, z := p.X+dx*k, p.Z+dz*k; b.free(p.Frame, p.X, p.Z, x, z) {
			g.Walk(p, p.Frame, x, p.Y, z, float32(math.Atan2(float64(dx), float64(dz))))
			return l <= d
		}
		return false
	}
	if g.Now > b.still { // a second later in the same place: something is in the way
		if hyp(p.X-b.sx, p.Z-b.sz) < 0.3 && g.Now < b.still+0.2 {
			s, c := math.Sincos(b.rnd.Float64() * 2 * math.Pi)
			b.around, b.ax, b.az = g.Now+0.8, p.X+float32(s)*4, p.Z+float32(c)*4
		}
		b.still, b.sx, b.sz = g.Now+1, p.X, p.Z
	}
	if g.Now < b.around {
		tx, tz = b.ax, b.az
	} else if l > 2.4 && g.Straight(p.X, p.Z, tx, tz) { // nobody has to look for a way that is seen
		tx, tz = p.X+dx/l*2.4, p.Z+dz/l*2.4
	}
	// The core knows the way around trees and cars; the step itself goes through the same check
	// as that of a client.
	x, y, z := p.X, p.Y, p.Z
	g.Go(p.Entity, tx, tz, d*game.Rate, 1.0/game.Rate)
	nx, ny, nz := p.X, p.Y, p.Z // on a platform the feet are above the ground
	g.SetFrame(p.Entity, 0, x, y, z)
	if hyp(nx-x, nz-z) > d { // pushed aside by somebody
		k := d / hyp(nx-x, nz-z)
		nx, nz = x+(nx-x)*k, z+(nz-z)*k
	}
	g.Walk(p, 0, nx, ny, nz, p.Yaw)
	return l <= d
}

func (b *bot) useIt(e *game.Entity) {
	if b.g.Now < b.next {
		return
	}
	b.next = b.g.Now + 0.45 + b.rnd.Float64()*0.4
	b.do(proto.Act{Do: proto.DoUse, Has: proto.ActHasId, Id: e.ID})
}

// step walks towards a place in a frame; true when there.
func (b *bot) step(frame uint8, x, z, near float32, run bool) bool {
	p, r := b.p, b.r
	speed := r.d.Hero.Walk
	if run && !hero(p).Tired {
		speed = r.d.Hero.Run
	}
	d := min(speed, p.SpeedK*game.RunSpeed) / game.Rate
	walk := func(tx, tz float32) bool { return b.walk(tx, tz, d) }
	if p.Frame == frame {
		if hyp(x-p.X, z-p.Z) <= near {
			return true
		}
		if frame != 0 && max(z-p.Z, p.Z-z) > 0.6 && max(p.X, -p.X) > 0.25 {
			walk(0, p.Z) // to the aisle first
			return false
		}
		if frame != 0 {
			b.openAhead(z)
			if max(z-p.Z, p.Z-z) > 0.3 {
				walk(0, z)
				return false
			}
		}
		walk(x, z)
		return false
	}
	if p.Frame != 0 && frame != 0 { // along the train
		sign := float32(1)
		if frame > p.Frame {
			sign = -1
		}
		end := r.d.train.Frames[p.Frame-1].Len/2 - 0.3
		if p.Frame == 1 {
			end = 3.2
		}
		b.openAhead(sign * end)
		if max(p.X, -p.X) > 0.25 {
			walk(0, p.Z)
			return false
		}
		if walk(0, sign*end) {
			n := uint8(int(p.Frame) - int(sign))
			z := -sign * (r.d.train.Frames[n-1].Len/2 - 0.3)
			if n == 1 {
				z = -3.2
			}
			b.g.Walk(p, n, 0, r.d.train.Frames[n-1].Floor, z, p.Yaw)
		}
		return false
	}
	// On or off by the nearest step.
	best, bd := 0, float32(1e9)
	wx, wz := x, z
	if frame != 0 {
		wx, _, wz = b.g.WorldOf(frame, x, 1, z)
	}
	for i := range r.entries {
		n := &r.entries[i]
		if n.win != nil || p.Frame != 0 && n.frame != p.Frame || frame != 0 && n.frame != frame && p.Frame == 0 && frame != 1 {
			continue
		}
		if frame == 1 && n.frame != 1 {
			continue
		}
		ex, _, ez := b.g.WorldOf(n.frame, n.x, n.y, n.z)
		if l := hyp(ex-p.WX, ez-p.WZ) + hyp(ex-wx, ez-wz); l < bd {
			best, bd = i, l
		}
	}
	n := &r.entries[best]
	ex, _, ez := b.g.WorldOf(n.frame, n.x, n.y, n.z)
	if p.Frame == 0 {
		if hyp(ex-p.X, ez-p.Z) < 0.7 {
			if b.shut(n) {
				return false
			}
			b.g.Walk(p, n.frame, n.in[0], r.d.train.Frames[n.frame-1].Floor, n.in[1], p.Yaw)
			return false
		}
		// Half a metre before the step: the way to a point right at the wall may end next to it.
		ox, oz := n.x-n.in[0], n.z-n.in[1]
		if l := hyp(ox, oz); l > 0 {
			ex, _, ez = b.g.WorldOf(n.frame, n.x+ox/l*0.5, n.y, n.z+oz/l*0.5)
		}
		walk(ex, ez)
		return false
	}
	if hyp(n.in[0]-p.X, n.in[1]-p.Z) < 0.5 {
		if b.g.Train.V < 1 && !b.shut(n) {
			b.g.Walk(p, 0, ex, b.g.Floor(ex, ez), ez, p.Yaw)
		}
		return false
	}
	if max(n.in[1]-p.Z, p.Z-n.in[1]) > 0.3 {
		b.openAhead(n.in[1])
		if max(p.X, -p.X) > 0.25 {
			walk(0, p.Z)
		} else {
			walk(0, n.in[1])
		}
	} else {
		walk(n.in[0], n.in[1])
	}
	return false
}

// shut: the side door at this step is closed yet; opens it.
func (b *bot) shut(n *entry) bool {
	for _, d := range b.r.doors {
		if d.Frame == n.frame && d.X*n.x > 0 && max(d.Z-n.z, n.z-d.Z) < 0.8 && d.State&(buildOpen|buildBroken) == 0 {
			b.useIt(d)
			return true
		}
	}
	return false
}

// openAhead opens the door between here and z of the car.
func (b *bot) openAhead(z float32) {
	for _, d := range b.r.doors {
		if d.Frame == b.p.Frame && d.State&(buildOpen|buildBroken) == 0 && max(d.X, -d.X) < 0.5 && (d.Z-b.p.Z)*(d.Z-z) < 0 && max(d.Z-b.p.Z, b.p.Z-d.Z) < 1.2 {
			b.useIt(d)
		}
	}
}

func (b *bot) hold(item uint16) {
	if b.p.Self.Held == item || b.g.Now < b.next {
		return
	}
	for i, s := range b.p.Self.Slots {
		if s.Item == item {
			b.do(proto.Act{Do: proto.DoEquip, Has: proto.ActHasN, N: uint16(i)})
			b.next = b.g.Now + 0.3
			return
		}
	}
}

func (b *bot) weapon() {
	if count(b.p.Self.Slots, b.r.d.axe) > 0 {
		b.hold(b.r.d.axe)
	} else {
		b.hold(b.r.d.flashlight)
	}
}

type fightSigns struct {
	inside, windup, lit, stunned bool
}

// fight answers whoever is close. true while it is busy with it.
func (b *bot) fight() bool {
	if b.combat != nil {
		return b.combat()
	}
	p, r := b.p, b.r
	var foe *game.Entity
	bd := float32(7)
	for _, e := range r.mons {
		m := mon(e)
		if m.Mode == modeWatch || m.Mode == modeQueue || m.Mode == modeFade || m.Mode == modeFlee || m.Mode == modeJump {
			continue
		}
		if b.eyes && !b.aware(e) {
			continue
		}
		d := between(p.Entity, e)
		if e.Frame != p.Frame {
			d *= 1.8
		} else if b.guard != nil && e.Frame == b.guard.Frame { // who comes at the friend is a foe too
			d = min(d, between(b.guard.Entity, e)+1.5)
		}
		if d < bd {
			foe, bd = e, d
		}
	}
	var signs fightSigns
	if foe != nil {
		m := mon(foe)
		signs = fightSigns{inside: m.Mode == modeIn, windup: m.Wind > 0, lit: m.Beam != 0, stunned: m.Stun > 0}
	}
	return b.engage(foe, bd, signs)
}

// Movement, aim, action checks and odds are shared by both policies.
func (b *bot) engage(foe *game.Entity, bd float32, signs fightSigns) bool {
	p, r := b.p, b.r
	if foe == nil {
		b.foe, b.calm, b.blow = nil, b.g.Now, b.g.Now
		return false
	}
	if foe.Frame == p.Frame || hero(p).HP < b.hp {
		b.calm = b.g.Now
	}
	if hero(p).HP < b.hp {
		b.blow = b.g.Now
	}
	b.hp = hero(p).HP
	if b.foe != foe {
		b.foe, b.seen, b.dodged = foe, b.g.Now, false
	}
	if foe.Frame != p.Frame && b.g.Now-b.calm > 6 {
		return false // it is out there and we are here: there is work to do
	}
	// Timid players keep a beam on anything inside the moving train
	// and wait for it to leave before risking a close approach.
	if b.timid && p.Frame != 0 && r.moving() && signs.inside && b.g.Now-b.seen < 10 {
		if hero(p).Off {
			b.do(proto.Act{Do: proto.DoLight})
		}
		b.aim(foe)
		return true
	}
	late := 0.75 - 0.4*b.skill
	if b.g.Now-b.seen < late {
		return true
	}
	if h := hero(p); h.Off && !b.dark {
		b.do(proto.Act{Do: proto.DoLight})
	}
	b.aim(foe)
	b.weapon()
	reach := max(r.d.it(p.Self.Held).Reach, r.d.Hero.Reach) + foe.R
	if signs.windup && !b.dodged && bd < 2.4 {
		b.dodged = true
		if b.rnd.Float64() < 0.2+0.5*b.skill {
			b.do(proto.Act{Do: proto.DoDodge})
		}
	}
	if !signs.windup {
		b.dodged = false
	}
	if between(p.Entity, foe) < reach-0.2 && r.touchable(p, foe) {
		if hero(p).cool <= 0 && b.rnd.Float64() < 0.25+0.3*b.skill {
			b.do(proto.Act{Do: proto.DoAttack, Has: proto.ActHasId, Id: foe.ID})
			b.blow = b.g.Now
		}
		return true
	}
	// They cling outside and fall off again, or stand in the light: this may go on till morning.
	if b.g.Now-b.blow > 8 {
		return false
	}
	// Go to them only in the same car or if they are near on the ground.
	if behind := p.Frame != 0 && b.r.apart(p.Entity, foe); foe.Frame == p.Frame && (bd > 1.4 || behind) && (p.Frame != 0 || bd < 5) && (!signs.lit || signs.stunned && p.Frame != 0 || b.g.Now-b.seen > 6) { // the light holds it: come and hit, or they stand so till morning
		x, z := foe.X, foe.Z
		if p.Frame != 0 {
			x = clamp(x, -0.8, 0.8)
		}
		yaw := p.Yaw
		near := float32(1.3)
		if behind { // round the wall, by the door
			near = 0.3
		}
		b.step(p.Frame, x, z, near, false)
		p.Yaw = yaw
	}
	if b.haste && p.Frame == 0 {
		return bd < 2.5
	}
	return foe.Frame == p.Frame && p.Frame != 0 || bd < 4
}

// aware: e is before the eyes, or gave a sign or a blow just now. It is remembered for a while.
func (b *bot) aware(e *game.Entity) bool {
	p, h, now := b.p, hero(b.p), b.g.Now
	if b.knows == nil {
		b.knows = map[uint16]float64{}
	}
	to := math.Atan2(float64(e.WX-p.WX), float64(e.WZ-p.WZ)) - float64(b.g.Pose[p.Frame].Yaw) - float64(p.Yaw)
	if math.Abs(math.Remainder(to, 2*math.Pi)) < 0.8 && between(p.Entity, e) < 7 || h.signBy == e.ID && now-h.signAt < 1 {
		b.knows[e.ID] = now
	}
	t, ok := b.knows[e.ID]
	return ok && now-t < 4
}

// aim turns to somebody like a thumb on the glass does: not at once and never quite there.
func (b *bot) aim(e *game.Entity) {
	p := b.p
	want := math.Atan2(float64(e.WX-p.WX), float64(e.WZ-p.WZ)) - float64(b.g.Pose[p.Frame].Yaw)
	want += (0.34 - 0.2*b.skill) * math.Sin(b.g.Now*2.3+float64(p.ID)) // the hand wanders
	most := (2.5 + 5*b.skill) / game.Rate
	p.Yaw += float32(max(-most, min(most, math.Remainder(want-float64(p.Yaw), 2*math.Pi))))
}

func (b *bot) quest(id string) (int, bool) {
	i := b.r.ch.quest(id)
	if i < 0 {
		return 0, false // another chapter
	}
	return b.r.s.Quests[i].Step, b.r.s.Quests[i].On && !b.r.s.Quests[i].Done
}

func (b *bot) pause(job string, sec float64) {
	if b.job != job {
		b.job = job
		if b.timid && (job == "tree" || job == "brake" || job == "wood") {
			sec *= 2
		}
		b.think = b.g.Now + sec*(4-3*b.skill)*(0.5+b.rnd.Float64())
	}
}

// play does whatever the chapter asks for.
func (b *bot) play() {
	g, r, p := b.g, b.r, b.p
	h := hero(p)
	if h.Down > 0 || !p.Online {
		return
	}
	m := r.mate(p)
	if m != nil && hero(m).Down > 0 && (b.foe == nil || between(p.Entity, b.foe) > 3) { // first of all
		if b.step(m.Frame, m.X, m.Z, 1.2, true) && !h.hands.on {
			b.do(proto.Act{Do: proto.DoRevive, Has: proto.ActHasId, Id: m.ID})
		}
		b.fight()
		return
	}
	if b.fight() {
		b.bored = g.Now
		return
	}
	if h.HP < 55 {
		if it, _ := r.d.item("bandage"); count(p.Self.Slots, it) > 0 && b.g.Now > b.next {
			b.do(proto.Act{Do: proto.DoEat, Has: proto.ActHasItem, Item: it})
			b.next = g.Now + 1
		}
	}
	if b.alone {
		m = nil
	}
	first := p.Hero == 0 || m == nil
	ga := &r.gauges
	eng := &r.s.Engine
	switch {
	case b.on("wake", 0):
		b.pause("ticket", 6)
		for _, e := range r.items {
			if e.Type == r.d.tickets[p.Hero&1] && g.Now > b.think && b.step(e.Frame, e.X*0.3, e.Z, 0.4, false) {
				b.useIt(e)
				break
			}
		}
		if m == nil { // alone: both halves
			for _, e := range r.items {
				if e.Type == r.d.tickets[1] && count(p.Self.Slots, r.d.tickets[0]) > 0 && b.step(e.Frame, e.X*0.3, e.Z, 0.4, false) {
					b.useIt(e)
					break
				}
			}
		}
	case b.on("wake", 1):
		b.pause("hold", 5)
		if g.Now > b.think {
			b.hold(r.d.tickets[p.Hero&1])
			if m == nil || b.step(m.Frame, m.X, m.Z, 1.2, false) {
				if m != nil {
					r.look(p.Entity, m.WX, m.WZ)
				}
			}
		}
	case b.on("radio", -1):
		b.pause("radio", 9)
		if g.Now > b.think && r.s.Used["radio"]&(1<<p.Hero) == 0 && b.step(1, -0.3*float32(1-2*int(p.Hero&1)), -1.7, 0.5, false) {
			b.useIt(ga.radio)
		}
	case b.on("axe", 0):
		b.pause("axe", 5)
		for _, e := range r.items {
			if first && e.Type == r.d.axe && g.Now > b.think && b.step(e.Frame, 0, -2.2, 0.5, false) {
				b.useIt(e)
				break
			}
		}
	case b.on("wood", 0):
		b.pause("wood", 6)
		if g.Now > b.think {
			b.weapon()
			b.cut()
		}
	case !b.bare && b.on("windows", -1):
		if b.greedy {
			if b.bonusUntil == 0 {
				b.bonusUntil = g.Now + 60
			}
			if g.Now < b.bonusUntil && count(p.Self.Slots, r.d.wood) < 28 {
				b.cut()
				return
			}
		}
		b.windows(first)
	case b.on("steam", -1):
		b.pause("steam", 4)
		b.think = 0
		if first {
			b.stoke(65)
		} else if count(p.Self.Slots, r.d.wood) > 0 {
			b.fillBox()
		}
	case b.on("depart", 0):
		b.pause("brake", 5)
		if first && (m != nil || eng.Pressure < 60) {
			b.stoke(65)
			return
		}
		if g.Now > b.think && (!first || m == nil) && b.step(3, 0, -4.8, 0.5, false) && eng.Hand {
			b.useIt(ga.hand)
		}
	case b.on("depart", -1), b.on("ride", -1), b.on("go_on", -1), r.tree == nil && !r.s.Done && r.ch.quest("tree") >= 0:
		b.pause("go", 4)
		if p.Frame != 0 {
			b.cover = 0
		}
		if first && !b.runs && m != nil && m.Online && m.Frame == 0 && p.Frame == 0 && r.s.Phase == proto.PhaseStop && b.cover < 30 {
			// Nobody runs to the cab and leaves the friend out there with them: to the train together.
			if b.cover += 1.0 / game.Rate; between(p.Entity, m.Entity) > 2.5 {
				b.step(0, m.X, m.Z, 2, true)
				return
			}
		}
		if first {
			if eng.Throttle == 0 && r.aboard() && eng.Pressure > r.d.train.Boiler.DepartAt+3 && !eng.Hand && g.Now > b.think {
				if b.step(1, 0.3, -1.8, 0.4, false) {
					b.useIt(ga.throttle)
				}
				return
			}
			b.stoke(60)
		} else if p.Frame != 2 {
			b.step(2, 0, 2, 1, p.Frame == 0)
		} else {
			b.step(2, 0, 3*float32(math.Sin(g.Now/9)), 0.6, false) // up and down the car
		}
	case b.on("tree", -1):
		b.pause("tree", 7)
		if g.Now < b.think {
			return
		}
		if first && count(p.Self.Slots, r.d.saw) == 0 && (m == nil || count(m.Self.Slots, r.d.saw) == 0) {
			for _, e := range r.items {
				if e.Type == r.d.saw && b.step(e.Frame, 0.2, e.Z, 0.5, false) {
					b.useIt(e)
					break
				}
			}
			return
		}
		side := 1.4 - 2.8*float32(p.Hero&1)
		if b.step(0, r.tree.X+side, r.tree.Z, 0.5, true) && !h.hands.on {
			b.useIt(r.tree)
		}
	}
}

func (b *bot) on(id string, step int) bool {
	s, ok := b.quest(id)
	return ok && (step < 0 || s == step)
}

// cut finds wood around the train, and brings it to the fire when the bag is heavy.
func (b *bot) cut() {
	p, r, g := b.p, b.r, b.g
	if hero(p).Off {
		b.do(proto.Act{Do: proto.DoLight})
	}
	if b.target >= 0 && hyp(g.Objects[b.target].X-p.WX, g.Objects[b.target].Z-p.WZ) > 80 {
		b.target = -1 // that was at another stop
	}
	if b.target < 0 || g.Objects[b.target].State != 0 {
		b.target = -1
		best := float32(1e9)
		tx, _, tz := g.WorldOf(2, 0, 0, 0)
		far := float32(55)
		if b.leash > 0 {
			tx, tz, far = b.guard.WX, b.guard.WZ, b.leash
		}
		g.NearObjects(tx, tz, far, func(i int, o *game.Object) bool {
			d := r.kinds[o.Type]
			if o.State != 0 || d == nil || d.gives != r.d.wood || slices.Contains(b.shun, i) {
				return true
			}
			side := float32(0)
			if (i&1 == 0) == (p.Hero == 0) {
				side = 4 // not the same one as the friend
			}
			if l := hyp(o.X-p.WX, o.Z-p.WZ) + side + b.rnd.Float32()*8; l < best {
				b.target, best = i, l
			}
			return true
		})
		b.think, b.went = g.Now+1.5*(1.5-b.skill), 0
		return
	}
	if b.went += 1.0 / game.Rate; b.went > 40 { // it stands behind water or a bank: another one
		b.shun, b.target = append(b.shun, b.target), -1
		return
	}
	o := &g.Objects[b.target]
	if b.step(0, o.X, o.Z, o.R+1.3, false) {
		b.went = 0
		r.look(p.Entity, o.X, o.Z)
		if hero(p).cool <= 0 {
			b.do(proto.Act{Do: proto.DoWork, Has: proto.ActHasObj, Obj: uint16(b.target)})
		}
	}
}

// windows: nails from the shop, planks at the bench, boards on two windows of the living car.
func (b *bot) windows(first bool) {
	r, p := b.r, b.p
	if !first {
		if count(p.Self.Slots, r.d.wood) > 0 {
			b.fillBox()
		}
		return
	}
	b.pause("windows", 6)
	step, _ := b.quest("windows")
	nails, _ := r.d.item("nails")
	switch {
	case b.g.Now < b.think:
	case step == 0:
		for _, e := range r.items {
			if e.Type == nails && b.step(e.Frame, 0.2, e.Z, 0.5, false) {
				b.useIt(e)
				return
			}
		}
	case count(p.Self.Slots, r.plank()) < 2:
		if b.step(3, 0.2, 1.6, 0.4, false) && b.g.Now > b.next {
			b.next = b.g.Now + 1.5
			b.do(proto.Act{Do: proto.DoCraft, Has: proto.ActHasN, N: uint16(r.d.recipes.find("plank") + 1)})
		}
	default:
		for _, w := range r.wins {
			if w.Frame == 2 && w.State&buildBoarded == 0 {
				if b.step(2, w.X*0.5, w.Z, 0.4, false) {
					b.useIt(w)
				}
				return
			}
		}
	}
}

func (b *bot) fillBox() {
	if b.step(1, 0, -2.4, 0.5, false) {
		for _, e := range b.r.fix[1] {
			if b.r.d.types[e.Type] == "woodbox" {
				b.useIt(e)
			}
		}
	}
}

// fuel is all that burns at hand: in the bag and in the boxes by the fire, as DoStoke takes it.
func (b *bot) fuel() (n int) {
	add := func(l []proto.Slot) {
		for i := range l {
			if it := l[i].Item; it != 0 && (it == b.r.d.wood || b.r.d.it(it).Fire >= 10) {
				n += int(l[i].N)
			}
		}
	}
	add(b.p.Self.Slots)
	for _, e := range b.r.fix[1] {
		add(fixed(e).Slots)
	}
	return
}

func (b *bot) stoke(want float32) {
	r := b.r
	if b.g.Train.V < 0.1 && (b.short || b.fuel() == 0) { // out of wood: go and get some
		b.short = count(b.p.Self.Slots, r.d.wood) < 10 && b.fuel() < 10 // the friend may have filled the box
		if b.short {
			b.weapon()
			b.cut()
			return
		}
	}
	if r.s.Engine.Fire > want && b.p.Frame == 1 {
		return
	}
	if b.step(1, 0, -1.7, 0.4, b.p.Frame == 0) && r.s.Engine.Fire <= want && b.g.Now > b.next {
		b.next = b.g.Now + 1.3 + b.rnd.Float64()*1.2
		b.do(proto.Act{Do: proto.DoStoke})
	}
}
