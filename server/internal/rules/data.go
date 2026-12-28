// Package rules decides what happens in the world: work, steam, fear, quests, monsters.
// All numbers are in data/, see data/README.md; here is only what they mean.
package rules

import (
	"bytes"
	"encoding/json"
	"fmt"
	"slices"
	"strings"

	"karpaty/internal/game"
	"karpaty/internal/proto"
)

// table is a JSON object that remembers the order of its keys: it gives the numbers of the protocol.
type table[T any] struct {
	names []string
	defs  []T
}

func (t *table[T]) UnmarshalJSON(b []byte) error {
	d := json.NewDecoder(bytes.NewReader(b))
	if _, err := d.Token(); err != nil {
		return err
	}
	for d.More() {
		k, err := d.Token()
		if err != nil {
			return err
		}
		var v T
		if err := d.Decode(&v); err != nil {
			return fmt.Errorf("%v: %w", k, err)
		}
		t.names = append(t.names, k.(string))
		t.defs = append(t.defs, v)
	}
	return nil
}

func (t *table[T]) find(name string) int {
	for i, n := range t.names {
		if n == name {
			return i
		}
	}
	return -1
}

type itemDef struct {
	Stack                        uint16
	Kind, Slot, Ammo             string
	Damage, Reach, Rate          float32
	Chop, Pry                    uint8
	Light, Cone, Fire            float32
	Scares                       bool
	Food, HP, Warmth, Cold, Time float32
	Throw, Glow, Water           float32
	ammo                         uint16
}

type buildDef struct {
	HP                  uint16
	R, Long             float32
	Solid, Fixed, Hides bool
	On, Ammo            string
	Light, Cone, Warms  float32
	Damage, Hold, Rearm float32
	Rate, Range         float32
	Slots, Seats        int
	Cooldown, Scares    float32
	Calls               int
	recipe              *recipe
	ammo                uint16
}

type recipeDef struct {
	Item, Build, Near string
	N                 uint16
	Needs             table[uint16]
	Time              float32
	Chapter           int
}
type recipe struct {
	recipeDef
	item, build uint16
	needs       []stack
}

type objectDef struct {
	Gives, Act, Tool string
	N                uint16
	HP               uint8
	Loot             table[[2]int]
	gives            uint16
	loot             []uint16
}

type monsterDef struct {
	Chapter                 uint8
	AI                      string
	HP                      uint16
	R, Damage, Reach        float32
	Speed                   struct{ Walk, Creep, Run, Chase, Climb, Roof, Flee float32 }
	Windup, Cooldown, Sight float32
	Fear, Breaks            float32
	Script                  bool // the script of its chapter leads it, not the common rules
}

type balance struct {
	Hero struct {
		HP, Stamina, Food, Warmth, R, Walk, Run      float32
		Slots                                        int
		Regen, RegenAboard, RegenFood, Calm          float32
		StaminaRegen, StaminaRest, SprintCost, Tired float32
		FoodDrain                                    float32
		Fist, Reach, Arc, Swing, SwingCost, Push     float32
		Work, WorkCost, WorkReach, UseReach          float32
		Dodge, DodgeCost, DodgeCooldown, HurtGrace   float32
		HurtBusy                                     float32 // the same for who was at work and did not look around: time to turn
	}
	Down struct {
		Revive, ReviveReach, HP, WakeAt, WakeHP float32
		SecondWind                              int
		SecondWindWait, SecondWindHP            float32
		RestartWait, RestartHP, Ease, EaseMin   float32
		Back                                    float32 // seconds nobody touches who was cut off and came back
		Missing                                 float64 // seconds after a friend was cut off without a defeat
		Breath, BreathNear                      float32 // seconds nobody strikes after one of the two fell, and how near to them
		Raised                                  float32 // seconds of protection for both players after a revive
	}
	Solo      struct{ Count, Damage float32 }
	Passenger struct {
		Think, Beam, BeamHold, Shy, Hint float32
		Watch                            [2]float32
		Grabbers, GrabbersFar            int
		Hangs, LampFear                  float32
		LoseAt, Fade, Half, Far          float32
		Away                             float32
		Detour                           int     // times the light drove it back, then it tries from another side
		Around                           float32 // seconds it goes round out of the light
		Eject                            struct{ Hold, Back, Speed, Walk float32 }
	}
	Mate struct {
		Wait, Skill         float64
		Back                float64    // seconds it leaves the hero to a person who was cut off
		Stuck, Again, Tools float32    // seconds on a step before it does it itself, the next ones, before it goes for the saw
		Near, Far, Run      float32    // metres to the friend: stops, goes after them, runs
		Leash               float32    // how far from them it works
		Fire                [3]float32 // stokes below this, below this if they are at the fire themselves, up to this
		Wood                int        // carries so much
	}
	World struct {
		MaxMonsters, MaxItems, BuildMax int
		ItemLife                        float64
	}
}

// Of data/train.json: what the core does not need.
type place struct {
	ID      string
	X, Y, Z float32
	W, R    float32
	To, Top [2]float32
	At      [3]float32
	Yaw     float32
	For     []string
	typ     uint16
	mask    uint32
}
type carDef struct {
	ID                     string
	Len, Half, Floor, Roof float32
	Rooms                  []struct {
		ID     string
		X, Z   [2]float32
		Roofed bool
	}
	Walls                                            [][4]float32 // x1, z1, x2, z2
	Doors, Windows, Steps, Ladders, Fittings, Mounts []place
	shut                                             float32 // walls up to the roof end here, behind are the rails of the platforms; 0: an open cab
}
type trainDef struct {
	MaxSpeed, Outrun float32
	Frames           []carDef
	Boiler           boilerDef
	Board            struct{ Reach, MaxSpeed, Fall float32 }
}

type siegeStep struct {
	At, Every     float32
	Max, Watchers int
}
type stopDef struct {
	Quiet float32
	Clock string             // the time here runs once this quest is done
	Rush  map[string]float32 // once this quest begins the time here is at least so late
	Siege []siegeStep
}
type railStop struct {
	ID          string
	S, Pocket   float32
	Forced, End bool
	siege       *stopDef
}

type step struct {
	Do, Item, Build, Point, Stop, What string
	Say                                string // what Vira says to those who are stuck here
	N                                  uint16
	R                                  float32
	S                                  float32 // reach: this metre of the track instead of a stop
	Least                              float32 // seconds a scene takes, even if all of it is there at once
	Most                               float32 // and never more: a scene is not a riddle, it goes on by itself
	Tip                                *tip
	Help                               []string // what Vira says to those who get nowhere: where it is, then in other words
	item, build                        uint16
	stop                               int
}

// tip is told once to each: how it is done, to the one with the tool, and what the other one can do.
// Outside goes first to whoever is off the train while the work is on it.
type tip struct {
	Tool, With, Without, Outside string
	tool                         uint16
	// Idle is for the one who does nothing while the other works or both wait: something to do,
	// the first of these nobody has heard yet. While: only as long as this quest is open.
	Idle []struct{ Say, While string }
}

// figure is somebody who stands behind a window for one of the two, once. Nobody is there.
type figure struct {
	Stop, After, Until string // at this stop, after this quest, before this event
	Sec                float32
}
type quest struct {
	ID, After string
	Side      bool
	Loose     bool   // who did the next one already is not asked for this one
	Live      bool   // a step that was undone comes back
	Back      string // standing on the way opens everything from this quest on again
	Until     string // after this event nobody waits for it any more
	Say       string
	Steps     []step
	key       string
}
type chapter struct {
	// Reserve is laid into a box of the cab after a quest: they need not cut wood for all the way.
	Reserve struct {
		After, Box, Item string
		N                uint16
	}
	NightQuiet []quietSpan
	Chapter    int
	Track      struct {
		Len, Start float32
		Stops      []railStop
	}
	Stops map[string]*stopDef
	Ride  struct {
		Jumpers []struct {
			S float32
			N int
		}
	}
	Quests []quest
	// Echo is what each of the two hears after the second fall of both, the third and so on.
	Echo  [][2]string
	Saw   struct{ Both, Alone, CalmGrace float32 }
	Queue struct {
		From, Till, Gap float32
		N               int
	}
	Loot []struct {
		Item  string
		N     uint16
		Frame uint8
		At    [3]float32
		Hero  *uint8
		Keep  string // until this quest is done, what is lost of it comes back to its place
		item  uint16
		keep  int // index of that quest
	}
	Props []struct {
		ID, Type, Point string
		Frame           uint8
		At              [3]float32
		Yaw             float32
		typ             uint16
	}
	Points map[string]struct {
		Near string
		Dist [2]float32
	}
	Figures []figure
	Third   third
	Kindle  float32 // how much faster the first steam rises, until the quest steam is done
	Radio   string  // Vira does not speak by herself before this quest is done
	Weather string
	Next    uint8
	Draft   bool // not ready: the chapter before does not lead here
	Cold    float32
}

// data is everything from data/ with names turned into numbers.
type data struct {
	events   eventDef
	deck     deckDef
	roster   rosterDef
	night    nightDef
	items    table[itemDef]
	builds   table[buildDef]
	recipes  table[recipeDef]
	objects  table[objectDef]
	monsters table[monsterDef]
	props    table[struct{}]
	balance
	train  trainDef
	recipe []recipe // by number, 0 is empty

	types    []string // of the protocol: monsters, builds, props
	tMonster uint16   // where they begin
	tBuild   uint16
	tProp    uint16

	wood, saw, axe, half, flashlight       uint16
	tickets                                [2]uint16
	window, door, lamp, firebox, throttle  uint16
	brake, handbrake, gauge, tank, shutter uint16
	curtain, headlight, radio, whistle     uint16
	fallen                                 uint16
}

func (d *data) item(name string) (uint16, error) {
	if i := d.items.find(name); i >= 0 {
		return uint16(i + 1), nil
	}
	return 0, fmt.Errorf("no item %q", name)
}
func (d *data) build(name string) (uint16, error) {
	if i := d.builds.find(name); i >= 0 {
		return d.tBuild + uint16(i), nil
	}
	return 0, fmt.Errorf("no build %q", name)
}

// it is the definition of an item, never nil.
func (d *data) it(i uint16) *itemDef {
	if i == 0 || int(i) > len(d.items.defs) {
		return &noItem
	}
	return &d.items.defs[i-1]
}

func (d *data) bd(typ uint16) *buildDef {
	if i := int(typ) - int(d.tBuild); i >= 0 && i < len(d.builds.defs) {
		return &d.builds.defs[i]
	}
	return &noBuild
}

func (d *data) md(typ uint16) *monsterDef { return &d.monsters.defs[typ-d.tMonster] }

var (
	noItem  itemDef
	noBuild buildDef
)

func load(g *game.Game) (*data, error) {
	d := &data{}
	for _, f := range []struct {
		name string
		v    any
	}{{"heroes", &d.roster}, {"night-deck", &d.deck}, {"items", &d.items}, {"builds", &d.builds}, {"recipes", &d.recipes}, {"objects", &d.objects}, {"monsters", &d.monsters}, {"props", &d.props}, {"balance", &d.balance}, {"train", &d.train}} {
		if err := g.Data(f.name, f.v); err != nil {
			return nil, err
		}
	}
	if err := g.Data("night-events", &d.events); err != nil {
		return nil, err
	}
	if err := d.deck.validate(); err != nil {
		return nil, err
	}
	if err := d.events.validate(d); err != nil {
		return nil, err
	}
	if err := d.roster.validate(); err != nil {
		return nil, err
	}
	d.types = []string{""}
	d.tMonster = 1
	if err := d.night.load(g, d); err != nil {
		return nil, err
	}
	d.types = append(d.types, d.monsters.names...)
	d.tBuild = uint16(len(d.types))
	d.types = append(d.types, d.builds.names...)
	d.tProp = uint16(len(d.types))
	d.types = append(d.types, d.props.names...)

	var err error
	keep := func(i uint16, e error) uint16 {
		if e != nil && err == nil {
			err = e
		}
		return i
	}
	item := func(name string) uint16 { return keep(d.item(name)) }
	build := func(name string) uint16 { return keep(d.build(name)) }
	d.wood, d.saw, d.axe, d.half, d.flashlight = item("wood"), item("saw"), item("axe"), item("half"), item("flashlight")
	d.tickets = [2]uint16{item("ticket_left"), item("ticket_right")}
	for _, v := range []struct {
		to   *uint16
		name string
	}{{&d.window, "window"}, {&d.door, "door"}, {&d.lamp, "lamp"}, {&d.firebox, "firebox"}, {&d.throttle, "throttle"}, {&d.brake, "brake"}, {&d.handbrake, "handbrake"}, {&d.gauge, "gauge"}, {&d.tank, "watertank"}, {&d.shutter, "shutter"}, {&d.curtain, "curtain"}, {&d.headlight, "headlight"}, {&d.radio, "radio"}, {&d.whistle, "whistle"}} {
		*v.to = build(v.name)
	}
	if i := d.props.find("fallen_tree"); i >= 0 {
		d.fallen = d.tProp + uint16(i)
	} else {
		return nil, fmt.Errorf("props.json: no fallen_tree")
	}
	for i := range d.items.defs {
		if a := d.items.defs[i].Ammo; a != "" {
			d.items.defs[i].ammo = item(a)
		}
	}
	for i := range d.builds.defs {
		if a := d.builds.defs[i].Ammo; a != "" {
			d.builds.defs[i].ammo = item(a)
		}
	}
	for i := range d.objects.defs {
		o := &d.objects.defs[i]
		if o.Gives != "" {
			o.gives = item(o.Gives)
		}
		for _, n := range o.Loot.names {
			o.loot = append(o.loot, item(n))
		}
	}
	d.recipe = make([]recipe, 1, len(d.recipes.defs)+1)
	for i := range d.recipes.defs {
		r := recipe{recipeDef: d.recipes.defs[i]}
		if r.Item != "" {
			r.item = item(r.Item)
		}
		for k, n := range r.Needs.names {
			r.needs = append(r.needs, stack{item(n), r.Needs.defs[k]})
		}
		if r.Build != "" {
			r.build = build(r.Build)
		}
		if r.Near != "" && d.builds.find(r.Near) < 0 || r.item == 0 && r.build == 0 {
			return nil, fmt.Errorf("recipes.json: %s makes nothing or needs an unknown place", d.recipes.names[i])
		}
		d.recipe = append(d.recipe, r)
	}
	for i := range d.recipe {
		if b := d.recipe[i].build; b != 0 {
			d.bd(b).recipe = &d.recipe[i]
		}
	}
	if len(d.train.Frames) != game.Frames-1 {
		return nil, fmt.Errorf("train.json: %d frames, the game has %d", len(d.train.Frames), game.Frames-1)
	}
	for i := range d.train.Frames {
		c := &d.train.Frames[i]
		for j := range c.Doors {
			if q := &c.Doors[j]; q.X == 0 {
				c.shut = max(c.shut, abs32(q.Z))
			}
		}
		for k := range c.Fittings {
			c.Fittings[k].typ = build(c.Fittings[k].ID)
		}
	}
	return d, err
}

// loadChapter reads a chapter and checks every name in it.
func (d *data) loadChapter(g *game.Game, n uint8) (*chapter, error) {
	name := fmt.Sprintf("chapters/ch%d", n)
	c := &chapter{}
	if err := g.Data(name, c); err != nil {
		return nil, err
	}
	bad := func(f string, a ...any) error { return fmt.Errorf("%s.json: "+f, append([]any{name}, a...)...) }
	if len(c.Track.Stops) < 2 || !c.Track.Stops[len(c.Track.Stops)-1].End {
		return nil, bad("the way needs a beginning and an end")
	}
	if n == 1 && (c.Saw.Both <= 0 || c.Saw.Alone <= 0 || c.Saw.CalmGrace <= 0) {
		return nil, bad("invalid saw timing")
	}
	for _, span := range c.NightQuiet {
		if span.From == "" || span.From == span.Until {
			return nil, bad("invalid nightQuiet interval %q..%q", span.From, span.Until)
		}
	}
	for i := range c.Track.Stops {
		s := &c.Track.Stops[i]
		if s.siege = c.Stops[s.ID]; s.siege == nil && !s.End || s.siege != nil && len(s.siege.Siege) == 0 {
			return nil, bad("stop %s has no siege", s.ID)
		}
	}
	var err error
	for i := range c.Loot {
		l := &c.Loot[i]
		if l.item, err = d.item(l.Item); err != nil {
			return nil, bad("loot: %w", err)
		}
		l.N, l.keep = max(l.N, 1), -1
		if l.Keep != "" {
			if l.keep = c.quest(l.Keep); l.keep < 0 {
				return nil, bad("loot %s: no quest %q", l.Item, l.Keep)
			}
		}
	}
	for i := range c.Props {
		p := &c.Props[i]
		k := d.props.find(p.Type)
		if k < 0 || int(p.Frame) >= game.Frames {
			return nil, bad("props: %s of type %q", p.ID, p.Type)
		}
		p.typ = d.tProp + uint16(k)
	}
	if c.Weather != "" && index(proto.WeatherNames, c.Weather) == 255 {
		return nil, bad("no weather %q", c.Weather)
	}
	for i := range c.Quests {
		q := &c.Quests[i]
		q.key = fmt.Sprintf("ch%d.%s", n, q.ID)
		if q.After != "" && c.quest(q.After) < 0 || q.Back != "" && c.quest(q.Back) < 0 || len(q.Steps) == 0 {
			return nil, bad("quest %s: wrong after or no steps", q.ID)
		}
		for k := range q.Steps {
			s := &q.Steps[k]
			if !strings.Contains(" take hold_up use gather stoke pressure aboard reach clear build craft event ", " "+s.Do+" ") {
				return nil, bad("quest %s: no step %q", q.ID, s.Do)
			}
			if s.Do == "event" && s.What == "" {
				return nil, bad("quest %s: an event without a name", q.ID)
			}
			if s.Tip != nil && s.Tip.Tool != "" {
				if s.Tip.tool, err = d.item(s.Tip.Tool); err != nil {
					return nil, err
				}
			}
			if s.Item != "" {
				if s.item, err = d.item(s.Item); err != nil {
					return nil, bad("quest %s: %w", q.ID, err)
				}
			}
			if s.Build != "" {
				if s.build, err = d.build(s.Build); err != nil {
					return nil, bad("quest %s: %w", q.ID, err)
				}
			}
			if s.Do == "use" {
				if s.build, err = d.build(s.What); err != nil {
					return nil, bad("quest %s: %w", q.ID, err)
				}
			}
			s.stop = -1
			for j := range c.Track.Stops {
				if c.Track.Stops[j].ID == s.Stop {
					s.stop = j
				}
			}
			if s.Do == "reach" && s.stop < 0 && s.S <= 0 {
				return nil, bad("quest %s: no stop %q", q.ID, s.Stop)
			}
			s.N = max(s.N, 1)
		}
	}
	for _, f := range c.Figures {
		if !slices.ContainsFunc(c.Track.Stops, func(s railStop) bool { return s.ID == f.Stop }) || f.After != "" && c.quest(f.After) < 0 || f.Sec <= 0 {
			return nil, bad("figure %+v: no such stop or quest, or no time", f)
		}
	}
	return c, nil
}

func (c *chapter) quest(id string) int {
	for i := range c.Quests {
		if c.Quests[i].ID == id {
			return i
		}
	}
	return -1
}

func index(l []string, name string) uint8 {
	for i, n := range l {
		if n == name {
			return uint8(i)
		}
	}
	return 255
}
