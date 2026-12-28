package game

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"log"
	"math"
	"math/rand"
	"slices"

	"karpaty/internal/proto"
)

const (
	cellSize = 8
	cells    = 64 // the grid is folded: things 512 m apart share a cell, distances tell them apart
	maxEnts  = 4000
)

type Game struct {
	World   proto.World
	Now     float64
	Players []*Player
	Objects []Object
	Map     *Map
	Train   proto.Train
	Cars    []Car
	Pose    [Frames]Pose
	Rand    *rand.Rand
	Seed    int64 // Rand began with it; what is chosen once for a whole night is drawn from it, so that the fights do not shift
	Tick    uint32

	fs      fs.FS
	rules   Rules
	tables  Tables
	byID    []*Entity
	ents    []*Entity
	free    []freed
	serial  uint32
	grid    [cells * cells][]*Entity
	flows   []*flow
	open    [(span + 2) * (span + 2)]uint8 // for flood
	flowAt  uint32                         // the tick of the last flood
	ring    [15][]int32                    // for flowTo: cells by distance, a queue for each remainder
	ways    uint32                         // grows when a way opens or closes
	clients []*Client
	in      chan input
	travel  uint8
	dirty   map[int]bool // objects that differ from the world file
	stats   Stats
	past    [maxLate*Rate + Rate]float32 // where the train was at the last ticks
	stood   bool                         // the train stands and is marked in the map
	stoodAt float32
	under   []int32
	saveTo  string
	saving  chan []byte
	nextSav float64
	figs    map[uint8]uint8 // the figure of each hero, see choose.go
}
type freed struct {
	id   uint16
	tick uint32
}

// New loads data and rules and either the save or a new game.
func New(files fs.FS, rules Rules, seed int64, save string) (*Game, error) {
	g := &Game{fs: files, rules: rules, Rand: rand.New(rand.NewSource(seed)), Seed: seed, byID: make([]*Entity, 1, 512), in: make(chan input, 256), saveTo: save}
	g.World.Chapter = 1
	g.Pose[0] = Pose{cy: 1, cp: 1}
	g.loadHeroes()
	if err := g.loadCars(); err != nil {
		return nil, err
	}
	var err error
	if g.tables, err = rules.Tables(g); err != nil {
		return nil, fmt.Errorf("rules: %w", err)
	}
	raw, err := g.restore()
	if err != nil {
		return nil, err
	}
	if raw == nil {
		if err := g.enter(1); err != nil {
			return nil, err
		}
	}
	return g, rules.Start(g, raw)
}

// enter loads the map of a chapter and forgets everything but the heroes.
func (g *Game) enter(chapter uint8) error {
	m, err := LoadMap(g.fs, chapter)
	if err != nil {
		return err
	}
	for i := len(g.ents) - 1; i >= 0; i-- {
		if g.ents[i].Kind != proto.KindPlayer {
			g.Remove(g.ents[i])
		}
	}
	g.Map, g.Objects, g.dirty, g.flows = m, m.objects, map[int]bool{}, nil
	g.ways++
	g.World.Chapter = chapter
	for _, c := range g.clients {
		c.objReset = true
	}
	g.Train = proto.Train{S: m.Start}
	g.stay()
	g.stood, g.under = false, g.under[:0]
	g.roll()
	for i, p := range g.Players {
		p.Loading = p.Online
		g.Put(p, 2, 0, g.Cars[1].Floor, 1-2*float32(i))
	}
	return nil
}

func (g *Game) Travel(chapter uint8) { g.travel = chapter }

// Silent: the connection is there, but nothing has come from it for two seconds. That is a tablet
// that went to sleep or a train that went into a tunnel, long before Online falls.
func (g *Game) Silent(p *Player) bool {
	return !p.Bot && p.Heard != 0 && g.Tick > p.Heard+2*Rate
}

// loadsFor is how long one who loads a chapter may be silent before the friend reads that they are gone.
// A tablet that unpacks the models says nothing for seconds: they are not lost, only busy. Nothing in
// the rules asks for this, there a silent one is not here at once.
const loadsFor = 30 * Rate

// away is what the others are told: cut off, or silent for longer than there is a reason to.
func (g *Game) away(p *Player) bool {
	return !p.Online || g.Silent(p) && !(p.Loading && g.Tick <= p.Heard+loadsFor)
}

// stands: nobody looks. Everybody who is here has it on pause, or has gone silent. Or one of them
// has lost the picture and it is on its way back, maybe through a new page: the other one waits.
// Or somebody still chooses whom to play.
func (g *Game) stands() bool {
	for _, p := range g.Players {
		if !p.Bot && p.Blind > g.Tick || g.chooses(p) {
			return true
		}
	}
	n := 0
	for _, p := range g.Players {
		if p.Online && !p.Bot {
			if !p.Paused && !g.Silent(p) {
				return false
			}
			n++
		}
	}
	return n > 0
}

func (g *Game) Point(name string) (Point, bool) { p, ok := g.Map.Points[name]; return p, ok }

// Data reads data/<name>.json.
func (g *Game) Data(name string, v any) error {
	b, err := fs.ReadFile(g.fs, "data/"+name+".json")
	if err != nil {
		return err
	}
	if err := json.Unmarshal(b, v); err != nil {
		return fmt.Errorf("data/%s.json: %w", name, err)
	}
	return nil
}

func (g *Game) Get(id uint16) *Entity {
	if int(id) < len(g.byID) {
		return g.byID[id]
	}
	return nil
}

func (g *Game) Each(kind uint8, f func(*Entity)) {
	for i := len(g.ents) - 1; i >= 0; i-- { // f may remove the one it got
		if i < len(g.ents) && g.ents[i].Kind == kind {
			f(g.ents[i])
		}
	}
}

func clamp(v, lo, hi float32) float32 { return max(lo, min(hi, v)) }
func cellOf(v float32) int            { return int(math.Floor(float64(v) / cellSize)) }
func cellAt(cx, cz int) int           { return (cz&(cells-1))*cells + cx&(cells-1) }

// Near calls f for the entities whose middle is within r. f may move and remove them.
func (g *Game) Near(x, z, r float32, f func(*Entity) bool) {
	for cz := cellOf(z - r); cz <= cellOf(z+r); cz++ {
		for cx := cellOf(x - r); cx <= cellOf(x+r); cx++ {
			l := g.grid[cellAt(cx, cz)]
			for i := len(l) - 1; i >= 0; i-- {
				e := l[i]
				if dx, dz := e.WX-x, e.WZ-z; !e.gone && dx*dx+dz*dz <= r*r && !f(e) {
					return
				}
			}
		}
	}
}

func (g *Game) place(e *Entity) {
	e.WX, e.WY, e.WZ = g.WorldOf(e.Frame, e.X, e.Y, e.Z)
	c := int32(cellAt(cellOf(e.WX), cellOf(e.WZ)))
	if e.cell == c {
		return
	}
	g.lift(e)
	e.cell, e.slot = c, int32(len(g.grid[c]))
	g.grid[c] = append(g.grid[c], e)
}
func (g *Game) lift(e *Entity) {
	if e.cell < 0 {
		return
	}
	l := g.grid[e.cell]
	last := l[len(l)-1]
	l[e.slot], last.slot = last, e.slot
	l[len(l)-1] = nil
	g.grid[e.cell] = l[:len(l)-1]
	e.cell = -1
}

// Spawn never fails: past the limit it returns an entity that nobody sees, and says so in the log.
func (g *Game) Spawn(kind uint8, typ uint16, x, z float32) *Entity {
	g.serial++
	e := &Entity{Kind: kind, Type: typ, X: x, Z: z, HP: 1, HPMax: 1, serial: g.serial, cell: -1}
	if len(g.ents) >= maxEnts {
		log.Printf("too many entities: %d", len(g.ents))
		e.gone = true
		return e
	}
	// A number rests for a while, so nobody takes a new thing for the old one.
	if len(g.free) > 0 && g.free[0].tick+Rate*10 < g.Tick {
		e.ID = g.free[0].id
		g.free = g.free[1:]
	} else {
		e.ID = uint16(len(g.byID))
		g.byID = append(g.byID, nil)
	}
	g.byID[e.ID] = e
	e.list = int32(len(g.ents))
	g.ents = append(g.ents, e)
	e.Y = g.Floor(x, z)
	g.place(e)
	return e
}

func (g *Game) Remove(e *Entity) {
	if e.gone || g.Get(e.ID) != e {
		return
	}
	if e.Solid {
		g.Unblock(e)
	}
	g.lift(e)
	e.gone = true
	g.byID[e.ID] = nil
	g.free = append(g.free, freed{e.ID, g.Tick})
	last := g.ents[len(g.ents)-1]
	g.ents[e.list], last.list = last, e.list
	g.ents[len(g.ents)-1] = nil
	g.ents = g.ents[:len(g.ents)-1]
}

// Alive is false once an entity was removed: ask before using one kept in Data.
func (e *Entity) Alive() bool { return e != nil && !e.gone }

func (g *Game) SetObject(i int, state, hp uint8) {
	o := &g.Objects[i]
	if o.State == state && o.HP == hp {
		return
	}
	if (o.State == 0) != (state == 0) && o.R > 0 {
		g.mark(o.X, o.Z, map[bool]int{true: 1, false: -1}[state == 0])
	}
	o.State, o.HP = state, hp
	g.dirty[i] = true
	for _, c := range g.clients {
		if !c.objReset && !slices.Contains(c.objs, i) {
			c.objs = append(c.objs, i)
		}
	}
}

// Put moves a hero where the client did not lead them.
func (g *Game) Put(p *Player, frame uint8, x, y, z float32) {
	p.budget, p.led = 1, false
	p.epoch++
	g.SetFrame(p.Entity, frame, x, y, z)
}

// Epoch changes when the hero was put somewhere, led or let go: what the client showed before is no more.
func (p *Player) Epoch() uint8 { return p.epoch }

// Lead moves a hero step by step: somebody drags or carries them. The client follows as it
// follows everybody else and sends no moves until a tick passes without Lead.
func (g *Game) Lead(p *Player, frame uint8, x, y, z float32) {
	if !p.led {
		p.led = true
		p.epoch++
	}
	p.ledAt = g.Tick
	g.SetFrame(p.Entity, frame, x, y, z)
}

func (g *Game) Emit(ev proto.Event) {
	for _, c := range g.clients {
		c.event(ev)
	}
}
func (g *Game) EmitTo(p *Player, ev proto.Event) {
	for _, c := range g.clients {
		if c.p == p {
			c.event(ev)
		}
	}
}

func (g *Game) Note(p *Player, topic string, v any) {
	b, err := json.Marshal(v)
	if err != nil {
		log.Printf("note %s: %v", topic, err)
		return
	}
	for _, c := range g.clients {
		if p == nil || c.p == p {
			c.notes = append(c.notes, proto.Note{Topic: topic, Json: string(b)})
		}
	}
}

// Touch sends Self and Quests of the player anew after this tick.
func (p *Player) Touch() { p.rev++ }

type pl struct {
	fig      uint8 // the figure they came with
	choosing bool  // has the choice open and has not taken anybody
	settled  bool  // Who is theirs for good
	quiet    bool  // away, as the others were told
	token    string
	rev      uint32
	epoch    uint8
	budget   float32 // metres they may still go
	moved    uint32  // tick when the last move came
	late     float32 // seconds of silence before the moves that come now: the Wi-Fi held them
	strikes  int
	led      bool
	ledAt    uint32
}

// RunSpeed is what SpeedK 1 means, m/s, from GAME.md.
const RunSpeed = 5.4

const maxLate = 5 // seconds: the client gives a silent connection up after four

// silence is how many seconds no move has come from the player.
func (g *Game) silence(p *Player) float32 { return min(float32(g.Tick-p.moved)/Rate, maxLate) }

// move takes a step of a client after a look at whether it is possible.
func (g *Game) move(p *Player, m *proto.Move) {
	// After a hiccup of the Wi-Fi the moves of all that time come at once.
	p.late = max(p.late, g.silence(p))
	p.moved = g.Tick
	if m.Epoch != p.epoch || p.led {
		return // sent before they heard where they are now
	}
	ok := g.walk(p, m.Frame, m.X, m.Y, m.Z)
	p.Yaw, p.Pitch, p.Anim = m.Yaw, m.Pitch, m.Anim
	p.Moves++
	if !ok {
		p.strikes++
		g.Put(p, p.Frame, p.X, p.Y, p.Z)
	}
}

// walk moves a hero if they could have got there on foot.
func (g *Game) walk(p *Player, frame uint8, x, y, z float32) bool {
	d, dy := hyp(x-p.X, z-p.Z), y-p.Y
	if !g.inside(frame, x, y, z) {
		return false
	}
	if frame != p.Frame {
		// On or off. The client sees the train where it was a moment ago.
		if d, dy = g.hop(p, frame, x, y, z); d > 2.5 || dy > 3 {
			return false
		}
		d = min(d, max(p.budget, 0))
	} else if d > maxStep {
		return false // however long the silence was, the steps of it come one by one
	}
	if p.Rooted && (d > 0.3 || frame != p.Frame) || d > p.budget || dy > 2.5 {
		return false
	}
	p.budget -= d
	g.SetFrame(p.Entity, frame, x, y, z)
	return true
}

// Advance is one tick without the network. See sim.go for a game without a network.
func (g *Game) Advance() error {
	const dt = float32(1) / Rate
	g.Tick++
	for _, p := range g.Players {
		// A second of running may come at once after the Wi-Fi hiccuped.
		k := max(p.SpeedK, 0)
		p.budget = min(p.budget+RunSpeed*k*1.15*dt, max(RunSpeed*k*(1.2+max(p.late, g.silence(p))), 1))
		p.late = max(0, p.late-dt)
	}
	for _, p := range g.Players {
		if q := p.Online && g.away(p); q != p.quiet {
			p.quiet = q
			g.roster()
		}
	}
	g.World.Paused = g.stands()
	if !g.World.Paused {
		g.Now += float64(dt)
		g.rules.Tick(dt)
		g.roll()
		for _, p := range g.Players {
			if p.led && p.ledAt != g.Tick {
				p.led = false
				p.budget = 1
				p.epoch++
			}
		}
	}
	g.past[g.Tick%uint32(len(g.past))] = g.Train.S
	if g.travel != 0 {
		c := g.travel
		g.travel = 0
		if err := g.enter(c); err != nil {
			return err
		}
		if err := g.rules.Start(g, nil); err != nil {
			return err
		}
	}
	return nil
}
