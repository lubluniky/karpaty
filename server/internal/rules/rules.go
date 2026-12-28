package rules

import (
	"encoding/json"
	"math"
	"strconv"

	"karpaty/internal/game"
	"karpaty/internal/own"
	"karpaty/internal/proto"
)

// Rules of the game: one for the life of the server.
type Rules struct {
	sent int // events so far
	g    *game.Game
	d    *data
	ch   *chapter
	play script // what only this chapter has, may be nil
	s    State

	kinds   []*objectDef // by the type of g.Map.ObjectTypes, nil: only stands there
	mons    []*game.Entity
	items   []*game.Entity
	builds  []*game.Entity // what the players put on the ground
	fix     [game.Frames][]*game.Entity
	wins    []*game.Entity // all windows of the train
	doors   []*game.Entity
	entries []entry      // where one gets in, see ways()
	tree    *game.Entity // across the rails
	gauges  struct{ fire, steam, water, throttle, brake, hand, radio, whistle, headlight *game.Entity }

	beams   [2]beam
	count   tally
	near    []spot
	quest   []proto.Quest
	worked  float64 // when somebody last did a thing: cut, took, built, stoked
	turnAt  float64 // when to tell again whose turn it is
	turnFor string  // the step it was told for
	pane    uint8   // the car where the last window was broken
	paneAt  float64 // and when both were told where
	talker  talker

	// Mate: somebody who is here alone gets a friend, played by the server. Set it before the game.
	Mate   bool
	helper *helper
	alone  float32 // seconds somebody has been alone
	ticked uint32  // the last tick the world did not stand

	Log     func(what string, p *game.Player) // for bots and tests
	warning [2]func(proto.Event)              // listen to a seat's audible cues in simulations without clients

	Personal *own.File // what the owner wrote, may be nil: see own.go
}

type spot struct {
	e *game.Entity
	d float32
}

// tally is counted anew every tick.
type tally struct {
	attackers, watchers, roof, inside, queue int
	onGround                                 int // monsters after somebody on the ground
}

// State is what the save file keeps besides entities.
type State struct {
	Skills  skillState
	Night   night
	Events  eventState
	Deck    nightDeck
	Engine  Engine
	Stop    int     // the last stop we stood at
	T       float32 // seconds since the train stood still
	Spawn   float32 // seconds to the next one who comes
	Watch   float32
	Lone    int     // stops where the one who stands apart was already seen, the last of them + 1
	Ease    float32 // 1, less after every defeat
	Jumper  int     // next of ride.jumpers
	Calls   int     // how many the whistle has called
	Whistle float32
	Quests  []questState
	Stoked  int
	Used    map[string]uint8 // what was touched by whom, a bit for each hero
	Crafted map[string]int
	Regrow  []int
	Halves  int
	Wipe    float32
	Saw     float32
	Fired   map[string]bool // what is said once a chapter
	Phase   uint8
	Done    bool
	Stand   float32 // seconds since the train stopped short
	Over    float32 // seconds since the chapter ended
	Next    uint8
	Boards  map[string]uint16 `json:",omitempty"` // of the windows, on the way to the next chapter
	Air     air
	Stats   Stats
	Own     ownState  // no word of it, only how many were said
	Ch3     *ch3State `json:",omitempty"`
	Ch4     *ch4State `json:",omitempty"`
	Ch2     *ch2State `json:",omitempty"`
	Ch5     *ch5State `json:",omitempty"`
}

// Stats is for the report and the last page of the story.
type Stats struct {
	Downs, Wipes, Woke, Revives, Faded, Chopped, Built, Stoked, Broken int
	Together, Apart                                                    float64
}

func New() *Rules { return &Rules{} }

func (r *Rules) Tables(g *game.Game) (game.Tables, error) {
	r.g = g
	var err error
	if r.d, err = load(g); err != nil {
		return game.Tables{}, err
	}
	if err = r.talker.load(g); err != nil {
		return game.Tables{}, err
	}
	return game.Tables{Types: r.d.types, Items: append([]string{""}, r.d.items.names...), Recipes: append([]string{""}, r.d.recipes.names...)}, nil
}

func (r *Rules) Start(g *game.Game, saved json.RawMessage) error {
	r.g = g
	var err error
	if r.ch, err = r.d.loadChapter(g, g.World.Chapter); err != nil {
		return err
	}
	r.kinds = r.kinds[:0]
	for _, n := range g.Map.ObjectTypes {
		var o *objectDef
		if i := r.d.objects.find(n); i >= 0 {
			o = &r.d.objects.defs[i]
		}
		r.kinds = append(r.kinds, o)
	}
	r.mons, r.items, r.builds, r.wins, r.doors, r.tree = nil, nil, nil, nil, nil, nil
	r.fix = [game.Frames][]*game.Entity{}
	if err := r.talker.chapter(g, r.ch); err != nil {
		return err
	}
	if saved != nil {
		if err := json.Unmarshal(saved, &r.s); err != nil {
			return err
		}
		if len(r.s.Quests) != len(r.ch.Quests) {
			r.s.Quests = make([]questState, len(r.ch.Quests))
		}
		if r.s.Done && r.s.Next == 0 && r.ch.Next != 0 { // there was no next chapter when they got to the end: look again
			r.s.Over = min(r.s.Over, 6)
		}
		// By number: the order of the lists must not depend on how they were read.
		for id := uint16(1); id < 65535; id++ {
			e := g.Get(id)
			if e == nil {
				if id > 6000 {
					break
				}
				continue
			}
			switch e.Kind {
			case proto.KindBuild:
				r.keep(e)
			case proto.KindMonster:
				if !r.d.md(e.Type).Script {
					r.mons = append(r.mons, e)
				}
			case proto.KindItem:
				r.items = append(r.items, e)
			case proto.KindProp:
				if e.Type == r.d.fallen && e.HP > 0 { // or it is sawn through
					r.tree = e
				}
				r.again(e)
				if e.Frame == 0 && r.nameOf(e) != "" { // older saves have the things of the hut under its floor
					g.SetFrame(e, 0, e.X, r.above(int(e.Value)-1, e.X, e.Z), e.Z)
				}
			}
		}
	} else {
		r.begin()
	}
	r.recountNight()
	if r.s.Used == nil {
		r.s.Used = map[string]uint8{}
	}
	if r.s.Crafted == nil {
		r.s.Crafted = map[string]int{}
	}
	if r.s.Fired == nil {
		r.s.Fired = map[string]bool{}
	}
	if r.s.Air.Said == nil {
		r.s.Air.Said, r.s.Air.Turn = map[string]float64{}, map[string]int{}
	}
	r.play = nil
	if f := scripts[g.World.Chapter]; f != nil {
		r.play = f(r)
		r.play.start()
	}
	r.publish()
	r.checkQuests()
	if saved != nil && r.shown() { // an older save may have it in the hand
		r.halves(false)
	}
	r.showQuests()
	return nil
}

// begin sets up a chapter: the train with all that is on it, and what lies around.
func (r *Rules) begin() {
	g, b := r.g, &r.d.train.Boiler
	old := r.s
	r.s = State{Ease: 1, Stats: old.Stats, Halves: old.Halves, Own: old.Own, Quests: make([]questState, len(r.ch.Quests)), Used: map[string]uint8{}, Crafted: map[string]int{}, Fired: map[string]bool{}}
	r.s.Skills.First, r.s.Skills.Linked = old.Skills.First, old.Skills.Linked
	r.s.Skills.PairHint = old.Skills.PairHint
	for _, p := range g.Players {
		if old.Skills.Seats[p.Hero&1].AutoLight {
			hero(p).Off = true
		}
		p.Self.Cool, p.Self.CoolMax, p.Fx = 0, 0, 0
	}
	r.s.Engine = Engine{S: r.ch.Track.Start, Fire: b.StartFire, Water: b.StartWater, Pressure: b.StartPressure, Brake: 100, Hand: true}
	r.s.Events.Upgrade = old.Events.Upgrade
	r.s.Events.CabReady = old.Events.CabReady
	r.s.Deck = nightDeck{Seed: old.Deck.Seed, Plan: old.Deck.Plan, Parts: old.Deck.Parts, Mounted: old.Deck.Mounted}
	g.Train.S = r.s.Engine.S
	for i := range r.ch.Track.Stops {
		if r.ch.Track.Stops[i].S <= r.s.Engine.S+1 {
			r.s.Stop = i
		}
	}
	for f := range r.d.train.Frames {
		c := &r.d.train.Frames[f]
		frame := uint8(f + 1)
		for i := range c.Fittings {
			p := &c.Fittings[i]
			e := r.raise(p.typ, frame, p.At[0], p.At[1], p.At[2], p.Yaw)
			fixed(e).Place = p.ID
		}
		for i := range c.Windows {
			p := &c.Windows[i]
			yaw := float32(math.Pi / 2)
			if p.X < 0 {
				yaw = -yaw
			}
			w := r.raise(r.d.window, frame, p.X, p.Y, p.Z, yaw)
			fixed(w).Place = p.ID
			if n := old.Boards[boardKey(w)]; n > 0 && !(g.World.Chapter == 5 && frame == 2) { // the dawn is seen from there
				fixed(w).Boards = n
				w.State |= buildBoarded
				r.showWindow(w)
			}
		}
		for i := range c.Doors {
			p := &c.Doors[i]
			fixed(r.raise(r.d.door, frame, p.X, c.Floor, p.Z, p.Yaw)).Place = p.ID
		}
	}
	for i := range r.ch.Loot {
		r.shelve(i, r.ch.Loot[i].N)
	}
	for i := range r.ch.Track.Stops {
		if s := &r.ch.Track.Stops[i]; s.Forced && r.tree == nil {
			p := g.Map.Rail.At(s.S + 5)
			if q, ok := g.Point("tree"); ok { // where the trunk is seen, there it is sawn
				p[0], p[2] = q.X, q.Z
			}
			r.tree = g.Spawn(proto.KindProp, r.d.fallen, p[0], p[2])
			r.tree.R, r.tree.HP, r.tree.HPMax = 0.6, 100, 100
			a, b := g.Map.Rail.At(s.S+5), g.Map.Rail.At(s.S+6)
			r.tree.Yaw = float32(math.Atan2(float64(b[0]-a[0]), float64(b[2]-a[2])))
			r.trunk(p[0], p[2], 0)
		}
	}
	for _, p := range g.Players {
		h := hero(p)
		if h.Down > 0 {
			p.Value = 0
		}
		h.Down, h.HP, p.Rooted, h.hands = 0, max(h.HP, r.d.Hero.HP*0.8), false, hands{}
		if g.World.Chapter > 1 { // there is next to no food on the way, and with none the wounds do not close
			h.Food = max(h.Food, r.d.Hero.Food*0.6)
		}
		h.Wind = r.d.Down.SecondWind
		r.seat(p)
		r.show(p)
	}
	r.dress()
	r.emit(ev{what: proto.WhatChapter, n: int(g.World.Chapter)})
}

// boardKey is the name of a window: the cars have l1 and r1 each.
func boardKey(w *game.Entity) string { return strconv.Itoa(int(w.Frame)) + fixed(w).Place }

// pack takes the boards along: the next chapter puts the cars there anew, and people have worked on these.
func (r *Rules) pack() {
	r.s.Boards = map[string]uint16{}
	for _, w := range r.wins {
		if n := fixed(w).Boards; n > 0 {
			r.s.Boards[boardKey(w)] = n
		}
	}
}

func (r *Rules) Save() any {
	// A host can save immediately after the choice, before the next Tick.
	r.dealNight()
	return &r.s
}

func (r *Rules) NewData(e *game.Entity) any {
	switch e.Kind {
	case proto.KindPlayer:
		return &Hero{}
	case proto.KindMonster:
		return &Mon{}
	case proto.KindBuild:
		return &Fixed{}
	case proto.KindItem:
		return &Loot{}
	}
	return nil
}

func without(l []*game.Entity, e *game.Entity) []*game.Entity {
	for i := range l {
		if l[i] == e {
			copy(l[i:], l[i+1:])
			l[len(l)-1] = nil
			return l[:len(l)-1]
		}
	}
	return l
}

// ev is an event with only what matters; zero fields are not sent.
type ev struct {
	what     uint8
	src, dst uint16
	typ      uint16
	at       *game.Entity // where it happens, if not at src
	x, z     float32
	n        int
	key      string
}

func (v ev) proto() proto.Event {
	e := proto.Event{What: v.what, Src: v.src, Dst: v.dst, Type: v.typ, N: int16(v.n), Key: v.key}
	if v.src != 0 {
		e.Has |= proto.EventHasSrc
	}
	if v.dst != 0 {
		e.Has |= proto.EventHasDst
	}
	if v.typ != 0 {
		e.Has |= proto.EventHasType
	}
	if v.at != nil {
		e.At, e.Frame, e.Y = proto.Vec{X: v.at.X, Z: v.at.Z}, v.at.Frame, v.at.Y
		e.Has |= proto.EventHasAt | proto.EventHasFrame | proto.EventHasY
	} else if v.x != 0 || v.z != 0 {
		e.At = proto.Vec{X: v.x, Z: v.z}
		e.Has |= proto.EventHasAt
	}
	if v.n != 0 {
		e.Has |= proto.EventHasN
	}
	if v.key != "" {
		e.Has |= proto.EventHasKey
	}
	return e
}

func (r *Rules) emit(v ev) {
	r.sent++
	event := v.proto()
	switch v.what {
	case proto.WhatChop, proto.WhatPick, proto.WhatCraft, proto.WhatBuild, proto.WhatStoke, proto.WhatRevive:
		r.worked = r.g.Now
		if p := r.playerOf(r.g.Get(v.src)); p != nil {
			hero(p).did = r.g.Now
		}
	case proto.WhatScream, proto.WhatWhisper:
		if p := r.playerOf(r.g.Get(v.dst)); p != nil {
			if h := hero(p); h.signBy != v.src || r.g.Now-h.signAt > 4 { // the first sign before this blow
				h.signBy, h.signAt = v.src, r.g.Now
			}
			if hear := r.warning[p.Hero]; hear != nil {
				hear(event)
			}
		}
	}
	r.g.Emit(event)
}
func (r *Rules) emitTo(p *game.Player, v ev) { r.sent++; r.g.EmitTo(p, v.proto()) }

// fail tells a player why nothing happened: fail.<why>.
func (r *Rules) fail(p *game.Player, why string) {
	h := hero(p)
	if r.g.Now-h.failed < 0.8 && h.why == why {
		return
	}
	h.failed, h.why = r.g.Now, why
	r.emitTo(p, ev{what: proto.WhatFail, dst: p.ID, key: "fail." + why})
}

// blame names on the black screen why the night begins again when nobody fell: ui.end.why.<why>.
func (r *Rules) blame(why string) {
	r.emit(ev{what: proto.WhatToast, key: "ui.end.why." + why})
}

// lack says which of the things is not there, for each lies somewhere else.
func (r *Rules) lack(p *game.Player, needs []stack) {
	for _, s := range needs {
		if count(p.Self.Slots, s.item) >= int(s.n) {
			continue
		}
		switch nails, _ := r.d.item("nails"); s.item {
		case r.d.wood:
			r.fail(p, "needs_wood")
		case r.plank():
			r.fail(p, "needs_plank")
		case nails:
			r.fail(p, "needs_nails")
		default:
			break
		}
		if h := hero(p); h.failed == r.g.Now {
			return
		}
	}
	r.fail(p, "needs")
}

func (r *Rules) log(what string, p *game.Player) {
	if r.Log != nil {
		r.Log(what, p)
	}
}

// Tick of the whole world, 20 times a second.
func (r *Rules) Tick(dt float32) {
	r.resume()
	r.company(dt)
	r.skillTick()
	r.light()
	r.careTick(dt)
	r.callTick(dt)
	r.eventTick(dt)
	r.earlyTick(dt)
	r.lateTick(dt)
	for _, p := range r.g.Players {
		r.heatRest(p, dt)
	}
	r.heroes(dt)
	r.sitting()
	r.drive(dt)
	r.siege(dt)
	r.monsters(dt)
	r.loot(dt)
	if r.play != nil {
		r.play.tick(dt)
	}
	if r.g.Tick%5 == 0 {
		r.supply()
		r.checkQuests()
		r.listen(dt * 5)
	}
	r.publish()
}

func between(a, b *game.Entity) float32 { return hyp(a.WX-b.WX, a.WZ-b.WZ) }

// facing is where an entity looks in the world.
func (r *Rules) facing(e *game.Entity) float32 { return e.Yaw + r.g.Pose[e.Frame].Yaw }

// turn is how far the look of e is from the direction to a place in the world; 0 to Pi.
func (r *Rules) turn(e *game.Entity, wx, wz float32) float32 {
	want := math.Atan2(float64(wx-e.WX), float64(wz-e.WZ))
	return float32(math.Abs(math.Remainder(want-float64(r.facing(e)), 2*math.Pi)))
}

// look turns e to a place in the world.
func (r *Rules) look(e *game.Entity, wx, wz float32) {
	if hyp(wx-e.WX, wz-e.WZ) > 0.05 {
		e.Yaw = float32(math.Atan2(float64(wx-e.WX), float64(wz-e.WZ))) - r.g.Pose[e.Frame].Yaw
	}
}

func (r *Rules) roll(p float32) bool       { return r.g.Rand.Float32() < p }
func (r *Rules) pick(a [2]float32) float32 { return a[0] + (a[1]-a[0])*r.g.Rand.Float32() }
