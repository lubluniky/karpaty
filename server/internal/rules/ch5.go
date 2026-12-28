package rules

import (
	"math"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// Chapter 5. A line of acts, each with its own clock. The clock runs only while two living people
// see the same thing, so whoever loses the connection comes back to the last moment both had.
// Where everybody stands follows from the act and its clock alone: nothing else has to be saved.
// Nobody here is on the list of monsters, so nobody can be hit, called or driven to attack.
// See docs/story/ch5.md.

func init() { scripts[5] = func(r *Rules) script { return &ch5{r: r} } }

// The acts, in the order of cast.acts in data/chapters/ch5.json.
const (
	actRoad  = iota // from the train to the lamp behind the glass
	actOffer        // both are in the room
	actCheck        // until the halves meet; the only act that ends by a gesture
	actHat          // from here on nothing asks for a decision
	actCoat
	actHalf
	actTea
	actPairs
	actHome // to their own car and away
	actMinute
	actDawn
	actOpen // as long as the two of them like
)

var actNames = [...]string{"road", "offer", "check", "hat", "coat", "half", "tea", "pairs", "home", "minute", "dawn", "open"}

// ch5State is saved with the game. No private word of anybody ever gets here.
type ch5State struct {
	Act   int
	T     float32 // seconds of the act that both have seen
	Line  int     // the next line of the act
	Fold  float32 // how far the halves have come together, 0 to 1
	Wall  int     // halves of others put in their places
	Phone float32 // see phoneTime
	Off   float32 // seconds both stand outside at the end of the way
	Apart bool
	Whom  uint16 // whom the heads follow
}

// Bits of State of the three who are not in the queue.
const (
	veraSits = 1 << iota
	veraPhone
	veraHolds
	veraCup
)
const ( // above those of the Controller of chapter 3
	doorBar = 64 << iota
	doorBare
	doorAside
)
const (
	lonerHolds = 1 << iota
	lonerGives
)
const riseTime = 1.2 // seconds Vira gets up from the chair

// The telephone of Vira. Phone counts down from phoneTime while it is at her ear, then below zero
// while she puts it back; 0 is rest. The moments are those of her clips.
const (
	phoneTime = 7
	phoneTake = 0.46 // after she began, it is in her hand
	phoneDrop = 0.68 // after she stopped, it lies again
	phoneMove = 1.1  // either way as a whole
)
const gazeTime = 2.5 // seconds Vira looks at one of them at least

var ahead = at{1, 0} // the way the chair stands: to the desk, along the rails

const wallWhole = 256 // two strange edges on the wall have met

type at [2]float32 // metres of the rails, metres to the left of them

type ch5Def struct {
	Scene string // the stop where all this is
	Queue struct {
		Line               []at
		N                  int
		Gap                float32
		Part, Meet         float32 // metres: heads turn beyond Part, turn back within Meet
		PartWait, MeetWait float32 // seconds it has to last
		Wave               float32 // seconds from one head to the next
		Leave              []at
		LeaveSpeed         float32
		LeaveGap           float32
	}
	Vera struct{ Sit, Stand, Cup at }
	Door struct {
		At, Aside at
		S         [2]float32 // the doorway along the rails
		D         float32    // the line of the wall
		Near      float32    // how close to him the halves are shown
		Hand      float32    // from how far one sees the hand across the door
	}
	Loner struct {
		Way   []at
		Speed float32
	}
	Room struct {
		At   at
		R    float32
		Hear float32 // from here one sees and hears what happens there
	}
	Glass at
	Fold  struct{ Near, Keep, Turn, Time float32 }
	Acts  map[string]float32           // seconds of each
	Dawn  struct{ From, Sure float32 } // the minute moves after From if both sit together, after Sure anyway
	Back  float32                      // seconds after a return before anything goes on
}

type act5 struct {
	Lines []struct {
		At       float32
		Who, Key string
	}
}

// cue is what was said or heard a moment ago: whoever lost it gets it again, alone.
type cue struct {
	till float64 // when it has been said to the end
	v    ev
}

type watcher struct {
	ok   bool    // here, living, looking
	t    float32 // seconds since then
	lost float64 // when they were heard last before they went; 0: they did not
	x    game.Entity
	in   bool
	last at // of the doorway: the last place on this side
	had  bool
	told bool // of the doorway: heard it since they came up to it
}

type ch5 struct {
	plain
	r     *Rules
	d     ch5Def
	acts  [len(actNames)]act5
	s     *ch5State
	base  float32 // where the stop is
	vera  *game.Entity
	man   *game.Entity
	loner *game.Entity
	queue []*game.Entity
	heads []float32 // seconds until each of them looks where all do
	see   [2]watcher
	cues  []cue
	part  float32
	bar   float32
	gaze  float32 // seconds until she may look at another
	pics  [2]bool // has read the letter, the pictures are to come
}

func (c *ch5) start() {
	r := c.r
	if err := r.g.Data("chapters/ch5", &struct{ Cast *ch5Def }{&c.d}); err != nil {
		panic(err) // loadChapter has read this very file a moment ago
	}
	var f struct{ Acts map[string]act5 }
	if err := r.g.Data("dialogs/ch5", &f); err != nil {
		panic(err)
	}
	for i, n := range actNames {
		c.acts[i] = f.Acts[n]
	}
	if r.s.Ch5 == nil {
		r.s.Ch5 = &ch5State{}
		e, b := &r.s.Engine, &r.d.train.Boiler
		e.Hand, e.Fire, e.Pressure, e.Water = false, 60, b.DepartAt+20, 100
	}
	c.s = r.s.Ch5
	c.s.Act = min(max(c.s.Act, 0), actOpen)
	for i := range r.ch.Track.Stops {
		if r.ch.Track.Stops[i].ID == c.d.Scene {
			c.base = r.ch.Track.Stops[i].S
		}
	}
	r.g.Each(proto.KindMonster, func(e *game.Entity) { r.g.Remove(e) }) // all are made anew from the state
	r.mons = r.mons[:0]
	if c.s.Act <= actHome {
		c.vera = c.raise("vira", c.d.Vera.Sit)
		c.man = c.raise("controller", c.d.Door.At)
		c.loner = c.raise("loner", c.d.Loner.Way[0])
		for i := range c.d.Queue.N {
			e := c.raise("passenger", c.d.Queue.Line[0])
			e.Value = uint16(i*37+11) & 255
			c.queue = append(c.queue, e)
		}
		c.heads = make([]float32, len(c.queue))
	}
	for i := c.s.Act; i > 0; i-- { // the quests of a save made between two ticks
		r.s.Fired["ev:"+actNames[i-1]] = true
	}
	c.show()
}

// raise makes one of the cast; -1 in the queue has no body to bump into, the way is free.
func (c *ch5) raise(kind string, p at) *game.Entity {
	x, z := c.r.beside(p[0], p[1])
	e := c.r.g.Spawn(proto.KindMonster, c.r.d.tMonster+uint16(max(0, c.r.d.monsters.find(kind))), x, z)
	e.Play(proto.AnimStare)
	return e
}

// hush: after the click nobody is reminded of anything until the way home is free.
func (c *ch5) hush() bool { return c.s.Act >= actHat && c.s.Act != actHome }

// silent: the page has not said a word for two seconds. A standing one speaks once a second.
func silent(g *game.Game, p *game.Player) bool {
	return p.Heard != 0 && g.Tick > p.Heard+2*game.Rate
}

// heard is when that was.
func heard(g *game.Game, p *game.Player) float64 {
	if p.Heard == 0 || p.Heard > g.Tick {
		return g.Now
	}
	return max(0.001, g.Now-float64(g.Tick-p.Heard)/game.Rate)
}

func (c *ch5) wall() float32 {
	if c.s.Act < actHome {
		return c.base
	}
	return far
}

func (c *ch5) tick(dt float32) {
	r := c.r
	for len(r.mons) > 0 { // nobody comes in this chapter, whoever calls them
		r.vanish(r.mons[len(r.mons)-1])
	}
	c.look(dt)
	if r.g.Tick%game.Rate == 0 {
		c.tickets()
	}
	c.ring(dt)
	c.watch(dt)
	c.doorway(dt)
	c.heed(dt)
	c.play(dt)
	if c.s.Act >= actHome { // nobody has to work any more
		e := &r.s.Engine
		e.Fire, e.Water, e.Pressure = max(e.Fire, 55), 100, max(e.Pressure, r.d.train.Boiler.DepartAt+10)
	}
	c.end(dt)
	c.photos()
	c.show()
}

// alive: a person with a page that answers. A helper in an empty seat decides nothing.
func (c *ch5) alive(p *game.Player) bool {
	return p.Online && !p.Loading && !p.Bot && !silent(c.r.g, p)
}

// look keeps who is here, and gives those who come back what they have missed.
func (c *ch5) look(dt float32) {
	r := c.r
	for _, p := range r.g.Players {
		w := &c.see[p.Hero&1]
		if !c.alive(p) {
			if w.ok {
				w.ok, w.x, w.in = false, *p.Entity, true
			}
			if w.lost == 0 && w.in && (!p.Online || p.Loading || p.Bot) { // the line is cut, not only quiet
				w.lost = heard(r.g, p)
			}
			w.t = 0
			continue
		}
		if !w.ok {
			w.ok, w.t = true, 0
			if x := &w.x; w.lost != 0 && w.in && x.Frame == 0 && p.Frame == 0 && hyp(p.X-x.X, p.Z-x.Z) > 1 {
				r.g.Put(p, 0, x.X, x.Y, x.Z) // somebody else walked with their feet meanwhile
			}
		}
		if w.t += dt; w.t >= c.d.Back && w.lost != 0 {
			for _, q := range c.cues {
				if q.till > w.lost {
					r.emitTo(p, q.v)
					r.s.Air.Free = max(r.s.Air.Free, r.g.Now+float64(q.v.n)/10) // the next line waits for it
					r.log("again "+q.v.key, p)
				}
			}
			w.lost, w.in = 0, false
		}
	}
}

// both are here and have been for a moment, so neither misses what comes now.
func (c *ch5) both() (a, b *game.Player, ok bool) {
	for _, p := range c.r.g.Players {
		if w := &c.see[p.Hero&1]; !w.ok || w.lost != 0 && w.t < c.d.Back {
			return nil, nil, false
		}
		if p.Hero&1 == 0 {
			a = p
		} else {
			b = p
		}
	}
	return a, b, a != nil && b != nil && hero(a).Down == 0 && hero(b).Down == 0
}

func (c *ch5) from(p *game.Player, q at) float32 {
	x, z := c.r.beside(q[0], q[1])
	return hyp(p.WX-x, p.WZ-z)
}

// tell is said or heard once by both, and remembered for the one who loses it on the way.
func (c *ch5) tell(v ev) {
	c.r.emit(v)
	c.r.log("tell "+v.key, nil)
	if len(c.cues) == 8 {
		c.cues = append(c.cues[:0], c.cues[1:]...)
	}
	c.cues = append(c.cues, cue{c.r.g.Now + max(1, float64(v.n)/10), v})
}

func (c *ch5) next() {
	name := actNames[c.s.Act]
	c.s.Act, c.s.T, c.s.Line = c.s.Act+1, 0, 0
	c.r.happen("ev:" + name)
}

// play moves the acts on.
func (c *ch5) play(dt float32) {
	r, s := c.r, c.s
	a, b, ok := c.both()
	if !r.s.Fired["ev:glass"] {
		for _, p := range r.g.Players {
			if p.Online && p.Frame == 0 && c.from(p, c.d.Glass) < 5 {
				r.happen("ev:glass")
				break
			}
		}
	}
	if s.Act == actCheck {
		c.fold(a, b, ok, dt)
		return
	}
	if !ok {
		return
	}
	near := func(m float32) bool {
		return a.Frame == 0 && b.Frame == 0 && c.from(a, c.d.Room.At) < m && c.from(b, c.d.Room.At) < m
	}
	switch s.Act {
	case actRoad:
		// Beyond the wall is not in the room, however near it is.
		if near(c.d.Room.R) && min(c.side(a), c.side(b)) > c.d.Door.D && r.talker.idle(r) && s.Phone == 0 {
			c.next()
		}
		return
	case actOffer, actHat, actCoat, actHalf, actTea:
		if !near(c.d.Room.Hear) {
			return // it waits for the one who went out
		}
	case actHome:
		s.T += dt
		if r.s.Engine.S < c.base+c.d.Dawn.From || a.Frame == 0 || b.Frame == 0 {
			return
		}
		if a.Frame == 2 && b.Frame == 2 || r.s.Engine.S > c.base+c.d.Dawn.Sure {
			c.next()
			c.tell(ev{what: proto.WhatSound, key: "minute", src: c.fit("clock")})
		}
		return
	case actMinute, actDawn, actOpen:
		// At the last stop they may step out before the sun is up: it rises for them outside as well.
		if (a.Frame == 0 || b.Frame == 0) && !r.s.Done {
			return
		}
	}
	l := c.acts[s.Act].Lines
	if s.Line < len(l) && s.T >= l[s.Line].At {
		if r.g.Now < r.s.Air.Free {
			return
		}
		c.say(l[s.Line].Who, l[s.Line].Key)
		s.Line++
	}
	s.T += dt
	if s.Act < actOpen && s.T >= c.long(s.Act) && s.Line >= len(l) && r.g.Now >= r.s.Air.Free {
		c.next()
	}
}

// long is how many seconds an act takes; the walks take as long as the way is.
func (c *ch5) long(act int) float32 {
	switch act {
	case actCoat:
		return c.length(c.d.Loner.Way)/c.d.Loner.Speed + 0.5
	}
	return c.d.Acts[actNames[act]]
}

// host is Vira while they are in the room with her: she needs no radio there.
func (c *ch5) host() *game.Entity {
	if c.s.Act > actRoad && c.s.Act < actHome {
		return c.vera
	}
	return nil
}

func (c *ch5) say(who, key string) {
	r := c.r
	long := r.talker.long[key] + 0.4
	r.s.Air.Free = r.g.Now + float64(max(long, 1.5))
	if r.talker.tape {
		r.talker.last = append(r.talker.last, spoken{at: r.g.Now, till: r.s.Air.Free, key: key, pri: 3})
	}
	c.tell(r.aired(who, key, long))
}

// fold: each holds a half of their own, both stand by the door and look at one another. The hands
// do the rest. Whoever steps back has their half again; one alone cannot do it for two.
func (c *ch5) fold(a, b *game.Player, ok bool, dt float32) {
	r, s, f := c.r, c.s, &c.d.Fold
	near := f.Near
	if s.Fold > 0 {
		near = f.Keep
	}
	ok = ok && a.Frame == 0 && b.Frame == 0 && min(c.side(a), c.side(b)) > c.d.Door.D && // he stands inside
		a.Self.Held == r.d.tickets[0] && b.Self.Held == r.d.tickets[1] &&
		c.from(a, c.d.Door.At) < c.d.Door.Near && c.from(b, c.d.Door.At) < c.d.Door.Near
	if ok {
		d := between(a.Entity, b.Entity)
		ok = d < near && (d < 0.5 || r.turn(a.Entity, b.WX, b.WZ) < f.Turn && r.turn(b.Entity, a.WX, a.WZ) < f.Turn)
	}
	if !ok {
		if s.Fold = max(0, s.Fold-dt*2); !c.see[0].ok || !c.see[1].ok {
			s.Fold = 0 // the one who comes back begins with a half
		}
		return
	}
	if s.Fold += dt / f.Time; s.Fold < 1 {
		return
	}
	s.Fold = 1
	c.next()
	c.tell(ev{what: proto.WhatSound, key: "clack", src: c.man.ID, at: c.man})
}

// ring lets the telephone go its way.
func (c *ch5) ring(dt float32) {
	s := c.s
	if s.Phone == 0 {
		return
	}
	if s.Phone -= dt; s.Phone == 0 {
		s.Phone = -0.001 // she has yet to put it back
	} else if s.Phone <= -phoneMove {
		s.Phone = 0
	}
}

// lifted: the telephone is in her hand, not on the hook.
func (c *ch5) lifted() bool {
	return c.s.Phone != 0 && c.s.Phone <= phoneTime-phoneTake && c.s.Phone > -phoneDrop
}

// watch: Vira looks at the nearest of those who are in the room; from her chair also at one behind
// the glass or in the doorway. With a half or a cup in her hands she looks where her clip does.
func (c *ch5) watch(dt float32) {
	if c.vera == nil {
		return
	}
	c.gaze = max(0, c.gaze-dt)
	d, whom, best := &c.d, uint16(0), float32(far)
	if c.vera.State&(veraHolds|veraCup) == 0 {
		for _, p := range c.r.g.Players {
			if !p.Online || p.Loading || p.Frame != 0 {
				continue
			}
			here := c.from(p, d.Room.At) < d.Room.R && c.side(p) > d.Door.D
			if c.s.Act == actRoad {
				here = here || c.from(p, d.Glass) < 3 || c.from(p, d.Door.At) < d.Door.Hand
			}
			if m := between(p.Entity, c.vera); here && m < best {
				whom, best = p.ID, m
			}
		}
	} else {
		c.gaze = 0
	}
	if whom != c.vera.Target && c.gaze == 0 {
		c.vera.Target, c.gaze = whom, gazeTime
	}
}

// doorway: before the click one does not go through. After it the way is free for everybody.
func (c *ch5) doorway(dt float32) {
	r, d := c.r, &c.d.Door
	c.bar = max(0, c.bar-dt)
	if c.s.Act >= actHat {
		return
	}
	for _, p := range r.g.Players {
		w := &c.see[p.Hero&1]
		if !p.Online || p.Frame != 0 {
			w.had = false
			continue
		}
		if c.s.Act == actCheck && c.from(p, d.At) < d.Hand && c.s.Fold == 0 {
			c.bar = 0.6
		}
		s, side := r.g.Map.Rail.Near(p.WX, p.WZ), c.side(p)
		off := max(side-d.D, d.D-side)
		if s < d.S[0]-0.3 || s > d.S[1]+0.3 || off > 0.85 {
			w.last, w.had, w.told = at{p.X, p.Z}, true, false
			continue
		}
		// The client stops them 5 cm before he would (game/passage.ts), so he bars the way and speaks a
		// little earlier than he puts anybody back.
		c.bar = 2
		if h := hero(p); w.had && !w.told && r.g.Now-h.looked > 3 {
			w.told, h.looked = true, r.g.Now
			r.emitTo(p, ev{what: proto.WhatSay, src: c.man.ID, dst: p.ID, key: "look.ch5.door", n: 30})
		}
		if off > 0.7 {
			w.last, w.had = at{p.X, p.Z}, true
		} else if w.had {
			r.g.Put(p, 0, w.last[0], 0, w.last[1])
		}
	}
}

// side is how far to the left of the rails somebody is.
func (c *ch5) side(p *game.Player) float32 {
	s := c.r.g.Map.Rail.Near(p.WX, p.WZ)
	a, b := c.r.g.Map.Rail.At(s), c.r.g.Map.Rail.At(s+1)
	return (p.WX-a[0])*(b[2]-a[2]) - (p.WZ-a[2])*(b[0]-a[0])
}

// heed: the two part, and every head turns to the one who is left behind. A cut line is not
// parting: they look ahead again and wait.
func (c *ch5) heed(dt float32) {
	r, s, q := c.r, c.s, &c.d.Queue
	if len(c.queue) == 0 {
		return
	}
	var a, b *game.Player
	for _, p := range r.g.Players {
		if c.see[p.Hero&1].ok {
			a, b = b, p
		}
	}
	switch {
	case s.Act >= actHat || a == nil || b == nil || a.Frame != 0 && b.Frame != 0:
		s.Apart, c.part = false, 0
	default:
		d := between(a.Entity, b.Entity)
		if s.Apart {
			if d > q.Meet {
				c.part = 0
			} else if c.part += dt; c.part >= q.MeetWait {
				s.Apart, c.part = false, 0
			}
		} else if d < q.Part {
			c.part = 0
		} else if c.part += dt; c.part >= q.PartWait {
			s.Apart, c.part = true, 0
			s.Whom = a.ID
			if a.Frame != 0 || b.Frame == 0 && c.from(b, c.d.Room.At) > c.from(a, c.d.Room.At) {
				s.Whom = b.ID
			}
		}
		if e := r.g.Get(s.Whom); s.Apart && (e == nil || e.Frame != 0) { // went inside: the other one, then
			s.Whom = a.ID + b.ID - s.Whom
		}
	}
	whom := uint16(0)
	if s.Apart {
		whom = s.Whom
	}
	for i, e := range c.queue {
		if e.Target == whom {
			c.heads[i] = q.Wave * float32(i+1)
		} else if c.heads[i] -= dt; c.heads[i] <= 0 {
			e.Target = whom
		}
	}
}

// tickets: a half cannot be lost, given away for good or left in a box. Each has their own.
func (c *ch5) tickets() {
	r := c.r
	for _, p := range r.g.Players {
		t := r.d.tickets[p.Hero&1]
		if !p.Online || count(p.Self.Slots, t) > 0 {
			continue
		}
		for _, o := range r.g.Players {
			if take(o.Self.Slots, t, 1) {
				o.Touch()
			}
		}
		for f := range r.fix {
			for _, e := range r.fix[f] {
				take(fixed(e).Slots, t, 1)
			}
		}
		for i := len(r.items) - 1; i >= 0; i-- {
			if e := r.items[i]; e.Type == t {
				r.items = without(r.items, e)
				r.g.Remove(e)
			}
		}
		if put(p.Self.Slots, t, 1, 1) > 0 { // no room: the last thing goes to the floor
			s := &p.Self.Slots[len(p.Self.Slots)-1]
			r.lay(s.Item, s.N, p.Frame, p.X, p.Y, p.Z, p.ID)
			*s = proto.Slot{Item: t, N: 1}
		}
		p.Touch()
	}
}

func (c *ch5) use(p *game.Player, e *game.Entity, obj int) bool {
	r := c.r
	if e == nil {
		if obj < 0 && c.s.Act >= actDawn && r.ticket(p.Self.Held) {
			c.letter(p)
			return true
		}
		return false
	}
	if !r.reach(p, e) {
		return false
	}
	line := func(key string) {
		if h := hero(p); r.g.Now-h.looked > 1.5 {
			h.looked = r.g.Now
			r.emit(ev{what: proto.WhatSay, src: e.ID, dst: p.ID, key: key, n: 35})
		}
	}
	switch what, name := r.d.types[e.Type], r.nameOf(e); {
	case name == "wall5":
		if n := count(p.Self.Slots, r.d.half); n > 0 {
			take(p.Self.Slots, r.d.half, n)
			c.s.Wall += n
			p.Touch()
			r.emit(ev{what: proto.WhatSound, src: p.ID, dst: e.ID, at: e, key: "half", n: n})
			line("look.ch5.fits")
			return true
		}
	case name == "table" && c.s.Act >= actDawn:
		c.letter(p)
		return true
	case e.Type == r.d.radio && c.s.Act < actOffer:
		if c.lifted() {
			c.s.Phone = phoneTime - phoneMove // it is in her hand already
		} else {
			c.s.Phone = phoneTime
		}
		if !r.s.Fired["ev:phone"] {
			r.happen("ev:phone")
		}
	case e.Type == r.d.radio && c.s.Act >= actMinute: // nobody answers any more, so the button does
		if r.s.Done {
			r.fail(p, "arrived")
		} else {
			r.fail(p, "ride")
		}
		return true
	case what == "clock" && c.s.Act >= actMinute:
		line("look.ch5.clock")
		return true
	case what == "scheme" && c.s.Act >= actMinute:
		line("look.ch5.scheme")
		return true
	}
	return false
}

// letter opens the back of the ticket for one of them, as often as they like. The words go straight
// to their page: not into the state, the log or what is repeated after a lost connection.
func (c *ch5) letter(p *game.Player) {
	l := c.r.Personal.Book().Letter
	if l.Text == nil {
		l.Text = []string{}
	}
	c.r.g.Note(p, "letter", l)
	c.pics[p.Hero&1] = true
	c.r.log("letter", p)
}

// photos come after the letter, when the train stands in the sun, to the one who has read it.
func (c *ch5) photos() {
	r := c.r
	if c.s.Act != actOpen || !r.s.Done || r.moving() {
		return
	}
	for _, p := range r.g.Players {
		if !c.pics[p.Hero&1] || !c.alive(p) {
			continue
		}
		c.pics[p.Hero&1] = false
		type pic struct {
			URL     string `json:"url"`
			Caption string `json:"caption"`
		}
		var l []pic
		for _, f := range r.Personal.Book().Photos {
			if u := r.Personal.Show(f.File); u != "" {
				l = append(l, pic{u, f.Caption})
			}
		}
		if len(l) > 0 {
			r.g.Note(p, "photos", l)
			r.log("photos", p)
		}
	}
}

func (r *Rules) ticket(item uint16) bool {
	return item != 0 && (item == r.d.tickets[0] || item == r.d.tickets[1])
}

// lever: after the last stop there is nowhere to go, and the lever says so.
func (c *ch5) lever(p *game.Player, do uint8, n int) bool {
	g := c.r.gauges.throttle
	if do != proto.DoThrottle || n == 0 || !c.r.s.Done || g == nil || !c.r.reach(p, g) {
		return false
	}
	c.r.fail(p, "arrived")
	return true
}

// end: there is no last page by itself. It comes when both have stepped out into the light.
func (c *ch5) end(dt float32) {
	r := c.r
	if !r.s.Done || r.s.Over >= 100 {
		return
	}
	if !r.s.Fired["ev:arrive"] { // the train has stopped by itself in the woods: say that this is it
		r.happen("ev:arrive")
	}
	a, b, ok := c.both()
	if ok && c.s.Act == actOpen && a.Frame == 0 && b.Frame == 0 {
		if c.s.Off += dt; c.s.Off > 4 {
			if !r.s.Fired["ev:out"] {
				r.happen("ev:out")
			}
			return
		}
	} else {
		c.s.Off = 0
	}
	r.s.Over = 0
}

func (c *ch5) fit(what string) uint16 {
	for f := range c.r.fix {
		for _, e := range c.r.fix[f] {
			if c.r.d.types[e.Type] == what {
				return e.ID
			}
		}
	}
	return 0
}

func (c *ch5) length(l []at) (n float32) {
	for i := 1; i < len(l); i++ {
		n += hyp(l[i][0]-l[i-1][0], l[i][1]-l[i-1][1])
	}
	return
}

// along is a place m metres from the beginning of a line, and which way it goes there.
func along(l []at, m float32) (p at, dir at) {
	for i := 1; i < len(l); i++ {
		a, b := l[i-1], l[i]
		n := hyp(b[0]-a[0], b[1]-a[1])
		if n == 0 {
			continue
		}
		dir = at{(b[0] - a[0]) / n, (b[1] - a[1]) / n}
		if m <= n || i == len(l)-1 {
			m = clamp(m, 0, n)
			return at{a[0] + dir[0]*m, a[1] + dir[1]*m}, dir
		}
		m -= n
	}
	return l[0], dir
}

// set puts one of the cast on their place, with the face along dir.
func (c *ch5) set(e *game.Entity, p, dir at, walks bool) {
	x, z := c.r.beside(p[0], p[1])
	if y := c.r.g.Floor(x, z); e.X != x || e.Z != z || e.Y != y {
		c.r.g.SetFrame(e, 0, x, y, z)
	}
	if dir != (at{}) {
		u, v := c.r.beside(p[0]+dir[0], p[1]+dir[1])
		e.Yaw = float32(math.Atan2(float64(u-x), float64(v-z)))
	}
	if walks {
		anim(e, proto.AnimWalk)
	} else {
		anim(e, proto.AnimStare)
	}
}

// turned is a look on its way from a to b, k from 0 to 1.
func turned(a, b at, k float32) at {
	k = clamp(k, 0, 1)
	w := math.Atan2(float64(b[1]), float64(b[0])) - math.Atan2(float64(a[1]), float64(a[0]))
	sin, cos := math.Sincos(math.Remainder(w, 2*math.Pi) * float64(k))
	return at{a[0]*float32(cos) - a[1]*float32(sin), a[0]*float32(sin) + a[1]*float32(cos)}
}

func to(a, b at) at {
	if n := hyp(b[0]-a[0], b[1]-a[1]); n > 0 {
		return at{(b[0] - a[0]) / n, (b[1] - a[1]) / n}
	}
	return at{}
}

// show puts everybody where the act and its clock say.
func (c *ch5) show() {
	r, s, d := c.r, c.s, &c.d
	if s.Act > actHome || c.vera != nil && r.s.Engine.S > c.base+250 {
		for _, e := range append(c.queue, c.vera, c.man, c.loner) {
			if e != nil && e.Alive() {
				r.g.Remove(e)
			}
		}
		c.vera, c.man, c.loner, c.queue = nil, nil, nil, nil
	}
	if c.vera != nil {
		c.stage()
	}
	if e := r.prop("wall5"); e != nil {
		e.State = uint16(min(s.Wall, 255))
		if s.Act > actTea {
			e.State |= wallWhole
		}
	}
	if e := r.prop("handset5"); e != nil {
		e.State = 0
		if c.lifted() {
			e.State = 1
		}
	}
	if e := r.prop("dawn"); e != nil {
		switch {
		case s.Act > actDawn:
			e.State = 100
		case s.Act == actDawn:
			e.State = uint16(100 * clamp(s.T/d.Acts["dawn"], 0, 1))
		}
	}
	if s.Act >= actMinute && r.g.Tick%game.Rate == 0 || r.g.Tick == 0 {
		for _, e := range r.fix[2] {
			if w := r.d.types[e.Type]; s.Act >= actMinute && (w == "clock" || w == "scheme") {
				e.Value = 1
			}
		}
	}
}

func (c *ch5) stage() {
	s, d := c.s, &c.d
	room := c.d.Room.At

	v, st, walks := d.Vera.Stand, uint16(0), false
	face := to(v, room)
	switch {
	case s.Act == actRoad:
		v, st = d.Vera.Sit, veraSits
		face = ahead // the knees are under the desk; the head turns by itself
		if s.Phone > 0 {
			st |= veraPhone
		}
	case s.Act == actOffer: // they are looking: she gets up where she sat and only then comes nearer
		way := []at{d.Vera.Sit, d.Vera.Stand}
		if m := s.T - riseTime; m <= 0 {
			v, face = d.Vera.Sit, ahead // turns when she is up
		} else if m < c.length(way) { // a metre a second
			v, face = along(way, m)
			walks = true
		}
	case s.Act == actHalf || s.Act == actTea && s.T < 2:
		face = to(v, d.Loner.Way[len(d.Loner.Way)-1])
		if s.Act == actTea || s.T > 2 {
			st = veraHolds
		}
	case s.Act >= actTea:
		st = veraHolds | veraCup
		face = to(v, d.Vera.Cup)
	}
	c.set(c.vera, v, face, walks)
	c.vera.State = st

	st, v, face = 0, d.Door.At, to(d.Door.At, room)
	switch {
	case s.Act < actHat:
		if c.bar > 0 {
			st = doorBar
		}
	case s.Act == actHat:
		st = doorBare
		if k := s.T - (c.long(actHat) - 2); k > 0 {
			st |= doorAside
			v[0] += (d.Door.Aside[0] - v[0]) * min(1, k/2)
			v[1] += (d.Door.Aside[1] - v[1]) * min(1, k/2)
			face = turned(face, to(d.Door.At, d.Door.Aside), k/0.3) // he goes the way he looks
		}
	default:
		st, v, face = doorBare|doorAside, d.Door.Aside, to(d.Door.Aside, room)
		if s.Act == actCoat { // he has come, and only now turns to the room
			face = turned(to(d.Door.At, d.Door.Aside), face, s.T/0.55)
		}
	}
	c.set(c.man, v, face, s.Act == actHat && st&doorAside != 0 && v != d.Door.Aside)
	c.man.State, c.man.Value = st, uint16(100*s.Fold)

	switch way := d.Loner.Way; {
	case s.Act < actCoat:
		c.set(c.loner, way[0], to(way[0], d.Vera.Sit), false)
		c.loner.State = 0
	case s.Act == actCoat:
		p, dir := along(way, s.T*d.Loner.Speed)
		c.set(c.loner, p, dir, s.T*d.Loner.Speed < c.length(way))
		c.loner.State = lonerHolds
	default:
		p := way[len(way)-1]
		c.set(c.loner, p, to(p, d.Vera.Stand), false)
		if c.loner.State = 0; s.Act == actHalf && s.T < 2 {
			c.loner.State = lonerHolds | lonerGives
		}
	}

	// The queue: one behind the other to the door; at the end by two, side by side, into the dark.
	for i, e := range c.queue {
		q := &d.Queue
		m := c.length(q.Line) - float32(i)*q.Gap
		p, dir := along(q.Line, m)
		if s.Act < actPairs {
			c.set(e, p, dir, false)
			e.State = monStares
			continue
		}
		t := s.T - float32(i/2)*q.LeaveGap
		if s.Act > actPairs {
			t += c.long(actPairs)
		}
		if t < 0 {
			c.set(e, p, dir, false)
			continue
		}
		e.State = 0
		way := c.length(q.Leave)
		if t*q.LeaveSpeed >= way {
			c.gone(i)
			continue
		}
		p2, dir2 := along(q.Leave, t*q.LeaveSpeed)
		side := float32(0.38) * float32(1-2*(i&1))
		p2 = at{p2[0] - dir2[1]*side, p2[1] + dir2[0]*side}
		k := clamp(t/2, 0, 1) // two seconds to find the other one
		c.set(e, at{p[0] + (p2[0]-p[0])*k, p[1] + (p2[1]-p[1])*k}, dir2, true)
	}
}

func (c *ch5) gone(i int) {
	if e := c.queue[i]; e.Y > -50 { // out of sight; the number stays until the train has left
		c.r.g.SetFrame(e, 0, e.X, -60, e.Z)
	}
}

func (c *ch5) restart() { c.s.Fold = 0 }
