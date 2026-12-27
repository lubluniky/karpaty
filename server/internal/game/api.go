// Package game is the core of the server: one goroutine that owns the world and ticks 20
// times a second. What happens in the world is decided by Rules (package rules).
package game

import (
	"encoding/json"

	"karpaty/internal/proto"
)

const Rate = 20 // ticks a second

// Tables gives names to the numbers that go over the wire. The order is free, it is sent to
// every client on entry; an empty name at 0 means nothing.
type Tables struct{ Types, Items, Recipes []string }

// Rules is everything that makes the world a game. The core calls it from one goroutine,
// never twice at once, so it needs no locks and must not start goroutines that touch g.
type Rules interface {
	// Tables is called once, first of all.
	Tables(g *Game) (Tables, error)
	// Start is called when the world of g.World.Chapter is loaded: at launch and after every
	// g.Travel. saved is what Save returned, nil in a new game and after Travel. With saved
	// the entities and objects are back already, with Data filled in.
	Start(g *Game, saved json.RawMessage) error
	// Join: a player is in the world and can be seen. first: never seen before in this save.
	Join(p *Player, first bool)
	// Leave: the connection is gone. The hero stays in g.Players with Online false until they
	// are back; the world stands still while nobody is online.
	Leave(p *Player)
	// Act is what a player wants. Check everything: distance, time since the last one, cost.
	Act(p *Player, a *proto.Act)
	// Tick comes after all the acts and moves of this tick.
	Tick(dt float32)
	// Save returns the state of the rules for the save file.
	Save() any
	// NewData returns an empty value for e.Data before a save is read, nil if e has none.
	NewData(e *Entity) any
}

// Entity is anything that can appear, move or change. Fields up to Owner go to the clients by
// themselves once they differ from what was sent.
type Entity struct {
	ID         uint16
	Kind       uint8 // proto.Kind*
	Type       uint16
	X, Z       float32
	Lift       float32 // metres above the ground: a jump, a bridge, a boat
	Yaw        float32
	Anim       uint8 // proto.Anim*
	HP, HPMax  uint16
	State      uint16 // free bits, for the look: 1 burning, 2 armed, … see docs/story/state.md
	Value      uint16 // one number for the look: fuel, size of a pile, level
	Target     uint16 // whom it looks at
	Owner      uint16
	R          float32 // radius; 0: nobody bumps into it
	Solid      bool    // stands still and blocks the way: walls. Set it before Spawn returns to the tick: g.Block(e)
	Data       any     // of the rules, saved as JSON
	gone       bool
	cell, slot int32
}

// Object is a tree or a stone of the world file. It never moves and has no ID of an entity:
// clients know it by its index in g.Objects.
type Object struct {
	Type  uint8 // index in g.Map.ObjectTypes
	State uint8 // 0 as the world file has it, 1 gone (stump), others are up to the rules
	HP    uint8
	X, Z  float32
	Yaw   float32
	Scale float32
	R     float32 // radius of the trunk
}

// Player is a hero and what only they see. Change Self and Quests freely and call Touch.
type Player struct {
	*Entity
	Name   string
	Hero   uint8 // 0 lad, 1 lass
	Online bool
	Self   proto.Self
	Quests []proto.Quest
	Data   any // of the rules; saved through NewData(p.Entity)
	SpeedK float32 // how fast they may go now, 1 is a normal run. The core checks moves by it
	Rooted bool    // must not move: down, caught
	pl
}

// What Game offers to the rules (see game.go, world.go, nav.go):
//
//	g.World                          proto.World: chapter, day, phase, weather, wave, flags; sent when changed
//	g.Now                            seconds of play since the new game began, stands still in a pause
//	g.Players                        []*Player, both heroes, also those offline
//	g.Get(id)                        *Entity or nil
//	g.Each(kind, f)                  every entity of a kind
//	g.Near(x, z, r, f)               entities whose middle is within r, no allocation; f returns false to stop
//	g.NearObjects(x, z, r, f)        the same for g.Objects, gone ones too
//	g.Spawn(kind, type, x, z)        *Entity; g.Remove(e)
//	g.SetObject(i, state, hp)        cut a tree, grow it back
//	g.Block(e) / g.Unblock(e)        a wall is up / down: the ways are found anew
//	g.Height(x, z)  g.Water(x, z)    metres; depth of water, 0 on land
//	g.Walkable(x, z)  g.CanBuild(x, z, r)
//	g.Sees(x1, z1, x2, z2)           no hill, tree or wall between
//	g.Chase(e, t, speed, dt)         a step towards t around everything; false: no way or there already
//	g.Go(e, x, z, speed, dt)         the same to a point
//	g.Step(e, dx, dz)                a push in metres, slides along what it hits
//	g.Put(p, x, z)                   moves a hero: respawn, a throw
//	g.Emit(ev)  g.EmitTo(p, ev)      something to see or hear, proto.What*
//	g.Note(p, topic, v)              anything rare as JSON; p nil: to both
//	g.Travel(chapter)                loads another world after this tick, then Start
//	g.Point(name)                    a named point of the world file
//	g.Data(name, &v)                 data/<name>.json
//	g.Rand                           *rand.Rand, seeded: the same seed gives the same night
