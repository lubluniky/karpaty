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
	Frame      uint8   // 0 the world, 1–3 the engine and the cars; change it with g.SetFrame
	X, Y, Z    float32 // in the frame. In the world Y is the height above the ground, in a car above the rail
	Yaw, Pitch float32 // in the frame too
	WX, WY, WZ float32 // the same place in the world, kept by the core
	Anim       uint8   // proto.Anim*
	HP, HPMax  uint16
	State      uint16 // free bits, for the look: 1 burning, 2 armed, … see docs/story/state.md
	Value      uint16 // one number for the look: fuel, size of a pile, level
	Target     uint16 // whom it looks at
	Fx         uint8  // what works on it now, for the look: 0 nothing, 1–6 an ability, 100+n the combo of pair n, the rest is up to the rules. Not saved
	Owner      uint16
	R          float32 // radius; 0: nobody bumps into it
	Long       float32 // half the length of a wall, across Yaw; 0 is a round thing of radius R
	Solid      bool    // blocks the way until removed. Turn it on and off with g.Block and g.Unblock
	Data       any     // of the rules, saved as JSON
	serial     uint32
	gone       bool
	cell, slot int32
	list       int32
	q          sent // as it goes over the wire this tick
}

// Play starts an animation, also the same one once more.
func (e *Entity) Play(anim uint8) { e.Anim = anim&127 | (e.Anim&128 ^ 128) }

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
	Hero   uint8 // the seat and the jacket: 0 mustard, 1 blue
	Fig    uint8 // the figure: 0 a man, 1 a woman
	Who    uint8 // the hero of data/heroes.json, 1–6; 0: not chosen yet, which is legal. See choose.go
	Eye    uint8 // whom their light is on while they choose; 0: the choice is over or has not begun. Not saved
	Online bool
	Self   proto.Self
	Quests []proto.Quest
	Data   any     // of the rules; saved through NewData(p.Entity)
	Paused bool    // sits in the menu, see stands()
	Blind  uint32  // their video card took the picture away: the world waits for them till this tick; 0: they see
	Heard  uint32  // tick of the last word from their client, 0 without a network; a sleeping tablet is silent long before Online falls
	Moves  uint32  // counts what came from their client: no new ones, and nobody knows where they look
	SpeedK float32 // how fast they may go now, 1 is a normal run. The core checks moves by it, the client reads Self.Speed: keep that at SpeedK·100
	Rooted bool    // must not move: down, caught
	// Loading: the client still loads the chapter and shows nothing. Keep the monsters off.
	Loading bool
	// Bot: the server plays this hero until somebody comes for them. See Enter in sim.go.
	Bot bool
	pl
}

// What Game offers to the rules (see game.go, world.go, nav.go):
//
//	g.World                          proto.World: chapter, day, phase, weather, wave, flags; sent when changed
//	g.Train                          proto.Train: s, v, fire, steam…; write it in Tick, the core moves the cars after it
//	g.Cars, g.Pose[1..3]             what the cars are (data/train.json) and where they are now
//	g.SetFrame(e, frame, x, y, z)    onto the train, along it, off it
//	g.WorldOf(frame, x, y, z)  g.LocalOf(frame, wx, wy, wz)
//	g.Map.Rail.At(s)                 a point of the rails; g.Map.Rail.Near(x, z) its s; g.CarPose(car, s) a car somewhere else
//	g.Now                            seconds of play since the new game began, stands still in a pause
//	g.Players                        []*Player, both heroes, also those offline
//	g.Get(id)                        *Entity or nil
//	g.Each(kind, f)                  every entity of a kind
//	g.Near(x, z, r, f)               entities of all frames whose middle is within r of a place in the world; f returns false to stop
//	g.NearObjects(x, z, r, f)        the same for g.Objects, gone ones too
//	g.Spawn(kind, type, x, z)        *Entity; g.Remove(e)
//	g.SetObject(i, state, hp)        cut a tree, grow it back
//	g.Block(e) / g.Unblock(e)        a wall is up / down: the ways are found anew
//	g.Height(x, z)  g.Water(x, z)    metres; depth of water, 0 on land
//	g.Walkable(x, z)  g.CanBuild(x, z, r)
//	g.Clear(e, t)                    nothing to walk around between two on the ground
//	g.Sees(x1, z1, x2, z2)           no hill, tree or wall between
//	                                 Chase, Go, Flee and Step are for the ground, t may ride the train. In a car: straight on,
//	                                 no walls, x and z are of the car.
//	g.Chase(e, t, speed, dt)         a step towards t around trees and walls. Way: Moving, Arrived (they touch),
//	                                 Walled (no way round: it goes straight and leans on what is in between)
//	g.Flee(e, x, z, speed, dt)       away from a point
//	g.Go(e, x, z, speed, dt)         the same to a point
//	g.Step(e, dx, dz)                a push in metres, slides along what it hits
//	g.PreviewStep(e, dx, dz)         where Step would put it, nothing moves; e may be a copy with the same ID
//	g.Put(p, frame, x, y, z)         moves a hero: respawn, a throw
//	g.Cast(p, who)                   whom the server's friend plays
//	g.Lead(p, frame, x, y, z)        the same, but smooth: call it every tick while something drags them; it ends by itself
//	g.Emit(ev)  g.EmitTo(p, ev)      something to see or hear, proto.What*
//	g.Note(p, topic, v)              anything rare as JSON; p nil: to both
//	g.Pause(on)                      stops time: the only player is in the menu
//	g.Travel(chapter)                loads another world after this tick, then Start
//	g.Point(name)                    a named point of the world file
//	g.Data(name, &v)                 data/<name>.json
//	g.Rand                           *rand.Rand, seeded: the same seed gives the same night
